/**
 * Role-Based Access Control (RBAC) Management Routes (backend/routes/rbac.js)
 *
 * Manages per-organization role permissions for the Faculty Adviser and
 * Officer Hierarchy tiers (Ranks 0–7), including Presidential delegation
 * (granting/revoking President-level authority to specific tier-based roles).
 */
const express = require('express');
const router = express.Router();
const db = require('../db');
const { resolvePositiveInt } = require('../utils');
const { requireAuth } = require('../auth');
const {
  CONFIGURABLE_ROLE_CODES,
  PRESIDENTIAL_DELEGABLE_PERMISSIONS,
  PRESIDENT_LOCKED_PERMISSIONS,
  PERMISSION_CATALOG,
  POSITION_TITLES,
  normalizePositionCode,
  sanitizePermissionOverrides,
  getOrganizationRbacMatrix,
  extractActorUserId,
  resolveActorContext,
  requireOfficerPermission,
} = require('../officerPermissions');
const {
  notifyUser,
  notifyAdvisersForOrg,
  recordAuditLog,
} = require('../notificationsHelper');

// GET /api/rbac/catalog — Return canonical RBAC permission catalog & configurable role codes
router.get('/catalog', requireAuth, (req, res) => {
  res.json({
    roles: CONFIGURABLE_ROLE_CODES.map((code) => ({
      roleCode: code,
      title: POSITION_TITLES[code],
    })),
    permissionCatalog: PERMISSION_CATALOG,
    presidentialDelegablePermissions: PRESIDENTIAL_DELEGABLE_PERMISSIONS,
    presidentLockedPermissions: PRESIDENT_LOCKED_PERMISSIONS,
  });
});

// GET /api/rbac/organizations — Return RBAC matrices for organizations relevant to the signed-in user
router.get('/organizations', requireAuth, async (req, res) => {
  try {
    const actor = req.actor;
    let orgIds = [];

    if (actor.isAdminOrCoordinator) {
      const allRes = await db.query('SELECT id FROM organizations ORDER BY id ASC');
      orgIds = allRes.rows.map((r) => r.id);
    } else {
      const idSet = new Set();
      if (actor.adviserId) {
        const advOrgs = await db.query(
          'SELECT organization_id FROM organization_advisers WHERE adviser_id = $1 AND ended_at IS NULL',
          [actor.adviserId]
        );
        for (const r of advOrgs.rows) idSet.add(r.organization_id);
      }
      if (actor.studentId) {
        const memOrgs = await db.query(
          "SELECT organization_id FROM organization_members WHERE student_id = $1 AND status = 'ACTIVE' AND position != 'MEMBER'",
          [actor.studentId]
        );
        for (const r of memOrgs.rows) idSet.add(r.organization_id);
      }
      orgIds = Array.from(idSet);
    }

    if (orgIds.length === 0) {
      return res.json({ byOrganization: {}, permissionCatalog: PERMISSION_CATALOG });
    }

    const byOrganization = {};
    for (const orgId of orgIds) {
      byOrganization[String(orgId)] = await getOrganizationRbacMatrix(orgId);
    }

    res.json({
      byOrganization,
      permissionCatalog: PERMISSION_CATALOG,
    });
  } catch (err) {
    console.error('[RBAC LIST ERROR]', err);
    res.status(500).json({ error: 'Unable to load organization RBAC configurations.' });
  }
});

// GET /api/rbac/organization/:organizationId — Return full RBAC matrix & actor scope for one organization
router.get('/organization/:organizationId', requireAuth, async (req, res) => {
  try {
    const orgId = resolvePositiveInt(req.params.organizationId);
    if (!orgId) {
      return res.status(400).json({ error: 'Valid organizationId is required.' });
    }

    const orgCheck = await db.query('SELECT id, name FROM organizations WHERE id = $1', [orgId]);
    if (orgCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Organization not found.' });
    }

    const actor = await resolveActorContext(extractActorUserId(req), orgId);
    if (!actor || actor.inactive) {
      return res.status(403).json({ error: 'Active account required.' });
    }

    const canView =
      actor.isAdmin ||
      (actor.isAdviser && actor.isAssignedAdviser) ||
      (actor.membership && actor.positionCode && actor.positionCode !== 'MEMBER');

    if (!canView) {
      return res.status(403).json({
        error: 'Action restricted: Only active organization officers, the assigned Faculty Adviser, or Student Affairs Admin can view organization RBAC configurations.',
      });
    }

    const matrix = await getOrganizationRbacMatrix(orgId);
    res.json({
      ...matrix,
      organizationName: orgCheck.rows[0].name,
      actorRole: actor.effectiveRoleCode,
      actorPermissions: actor.effectivePermissions,
      actorPresidentialGrant: Boolean(actor.presidentialGrant),
      canManageRbac: Boolean(actor.isAdmin || actor.effectivePermissions?.manageRolePermissions),
    });
  } catch (err) {
    console.error('[RBAC ORG FETCH ERROR]', err);
    res.status(500).json({ error: 'Unable to load organization RBAC permissions.' });
  }
});

// PUT /api/rbac/organization/:organizationId/roles/:roleCode — Grant, restrict, revoke, or reset role permissions
router.put('/organization/:organizationId/roles/:roleCode', requireAuth, async (req, res) => {
  try {
    const orgId = resolvePositiveInt(req.params.organizationId);
    if (!orgId) {
      return res.status(400).json({ error: 'Valid organizationId is required.' });
    }

    const roleCode = normalizePositionCode(req.params.roleCode);
    if (!CONFIGURABLE_ROLE_CODES.includes(roleCode)) {
      return res.status(400).json({
        error: `Invalid role_code "${req.params.roleCode}". Must be one of: ${CONFIGURABLE_ROLE_CODES.join(', ')}.`,
      });
    }

    const orgCheck = await db.query('SELECT id, name FROM organizations WHERE id = $1', [orgId]);
    if (orgCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Organization not found.' });
    }
    const orgName = orgCheck.rows[0].name;

    const actorUserId = extractActorUserId(req);
    const permCheck = await requireOfficerPermission({
      actorUserId,
      organizationId: orgId,
      permission: 'manageRolePermissions',
      allowAdviser: true,
    });
    if (!permCheck.allowed) {
      return res.status(permCheck.status).json({ error: permCheck.error });
    }

    const actor = permCheck.actor;
    const {
      permissions,
      presidential_grant,
      presidentialGrant,
      reset_to_default,
      resetToDefault,
    } = req.body || {};

    const isReset = Boolean(reset_to_default ?? resetToDefault);
    const requestedGrant = presidential_grant !== undefined
      ? Boolean(presidential_grant)
      : presidentialGrant !== undefined
        ? Boolean(presidentialGrant)
        : undefined;

    // Safeguard: non-Admin/non-President cannot modify PRESIDENT role or grant manageRolePermissions
    if (roleCode === 'PRESIDENT' && !actor.isAdmin && actor.positionCode !== 'PRESIDENT') {
      return res.status(403).json({
        error: 'Only the Organization President or Student Affairs Admin can configure President permissions.',
      });
    }

    if (isReset) {
      await db.query(
        'DELETE FROM organization_role_permissions WHERE organization_id = $1 AND role_code = $2',
        [orgId, roleCode]
      );
    } else {
      const existingRes = await db.query(
        'SELECT permissions, presidential_grant FROM organization_role_permissions WHERE organization_id = $1 AND role_code = $2',
        [orgId, roleCode]
      );
      const existing = existingRes.rows[0] || null;
      const nextPresidentialGrant =
        roleCode === 'PRESIDENT'
          ? false
          : (requestedGrant !== undefined ? requestedGrant : Boolean(existing?.presidential_grant));

      // Only Admin or the President can delegate Presidential authority or manageRolePermissions
      if (
        nextPresidentialGrant &&
        !existing?.presidential_grant &&
        !actor.isAdmin &&
        actor.positionCode !== 'PRESIDENT'
      ) {
        return res.status(403).json({
          error: 'Only the Organization President or Student Affairs Admin can grant President-level authority to another role.',
        });
      }

      let nextOverrides = {};
      if (permissions && typeof permissions === 'object') {
        const sanitized = sanitizePermissionOverrides(permissions, roleCode);
        if (
          sanitized.manageRolePermissions === true &&
          !actor.isAdmin &&
          actor.positionCode !== 'PRESIDENT'
        ) {
          return res.status(403).json({
            error: 'Only the Organization President or Student Affairs Admin can delegate RBAC administration.',
          });
        }
        nextOverrides = sanitized;
      } else if (existing?.permissions && typeof existing.permissions === 'object') {
        // When toggling presidential_grant without explicit permissions map:
        // granting sets all Presidential actions true; revoking resets overrides cleanly.
        if (requestedGrant === true) {
          nextOverrides = Object.fromEntries(
            PRESIDENTIAL_DELEGABLE_PERMISSIONS.map((k) => [k, true])
          );
        } else if (requestedGrant === false) {
          nextOverrides = {};
        } else {
          nextOverrides = sanitizePermissionOverrides(existing.permissions, roleCode);
        }
      } else if (requestedGrant === true) {
        nextOverrides = Object.fromEntries(
          PRESIDENTIAL_DELEGABLE_PERMISSIONS.map((k) => [k, true])
        );
      }

      // Preserve locked executive permissions on President
      if (roleCode === 'PRESIDENT') {
        for (const lockedKey of PRESIDENT_LOCKED_PERMISSIONS) {
          nextOverrides[lockedKey] = true;
        }
      }

      await db.query(
        `INSERT INTO organization_role_permissions (organization_id, role_code, permissions, presidential_grant, updated_by)
         VALUES ($1, $2, $3::jsonb, $4, $5)
         ON CONFLICT (organization_id, role_code)
         DO UPDATE SET permissions = EXCLUDED.permissions,
                       presidential_grant = EXCLUDED.presidential_grant,
                       updated_by = EXCLUDED.updated_by,
                       updated_at = now()`,
        [orgId, roleCode, JSON.stringify(nextOverrides), nextPresidentialGrant, actorUserId]
      );
    }

    const updatedMatrix = await getOrganizationRbacMatrix(orgId);
    const updatedRole = updatedMatrix.roles.find((r) => r.roleCode === roleCode);

    // Notify affected role holders about permission changes
    const roleTitle = POSITION_TITLES[roleCode] || roleCode;
    const actionVerb = isReset
      ? 'reset to defaults'
      : requestedGrant === true
        ? 'granted Presidential authority'
        : requestedGrant === false
          ? 'revoked Presidential authority / updated permissions'
          : 'updated permissions';

    if (roleCode === 'ADVISER') {
      await notifyAdvisersForOrg(orgId, {
        type: 'ROLE_PERMISSIONS',
        title: `RBAC Permissions Updated: ${orgName}`,
        message: `Your Faculty Adviser permissions for "${orgName}" were ${actionVerb}.`,
      });
    } else {
      const holdersRes = await db.query(
        `SELECT DISTINCT s.user_id
           FROM organization_members om
           JOIN students s ON s.id = om.student_id
          WHERE om.organization_id = $1
            AND om.position = $2::member_position
            AND om.status = 'ACTIVE'`,
        [orgId, roleCode]
      );
      for (const holder of holdersRes.rows || []) {
        if (holder.user_id && Number(holder.user_id) !== Number(actorUserId)) {
          await notifyUser(holder.user_id, {
            type: 'ROLE_PERMISSIONS',
            title: `Role Permissions Updated: ${orgName}`,
            message: `Permissions for your ${roleTitle} role in "${orgName}" were ${actionVerb}.`,
          });
        }
      }
    }

    await recordAuditLog({
      userId: actorUserId,
      action: isReset ? 'RESET_ORG_RBAC_PERMISSIONS' : 'UPDATE_ORG_RBAC_PERMISSIONS',
      entity: 'organization_role_permissions',
      entityId: orgId,
      metadata: {
        organization_id: orgId,
        organization_name: orgName,
        role_code: roleCode,
        presidential_grant: Boolean(updatedRole?.presidentialGrant),
        reset_to_default: isReset,
        description: `Updated RBAC permissions for ${roleTitle} in "${orgName}" (${actionVerb})`,
      },
      req,
    });

    res.json({
      ok: true,
      role: updatedRole,
      matrix: updatedMatrix,
    });
  } catch (err) {
    console.error('[RBAC UPDATE ERROR]', err);
    res.status(500).json({ error: 'Unable to update organization RBAC permissions.' });
  }
});

module.exports = router;
