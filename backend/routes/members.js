/**
 * Organization Members & Applications Routes (backend/routes/members.js)
 *
 * Links to `organization_members` and `organization_applications` tables
 * and respects the `trg_members_eligibility` / `trg_applications_eligibility`
 * database triggers in ../database/student_org_db.sql.
 */
const crypto = require('node:crypto');
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const db = require('../db');
const { resolvePositiveInt } = require('../utils');
const {
  extractActorUserId,
  resolveActorContext,
  requireOfficerPermission,
  resolveEffectiveRolePermissions,
  loadOrganizationRoleOverrides,
  computeEffectivePermissions,
  getPositionTitle,
} = require('../officerPermissions');
const { requireAuth } = require('../auth');
const {
  notifyUser,
  notifyAdvisersForOrg,
  recordAuditLog,
} = require('../notificationsHelper');
const {
  isMailerConfigured,
  sendStudentAccountProvisionedEmail,
} = require('../mailer');
const {
  isWmsuEmail,
  parseStrictYearLevel,
  resolveStrictAcademicProfile,
  checkDirectEnrollmentEligibility,
} = require('../memberEligibility');

const VALID_POSITIONS = [
  'PRESIDENT',
  'VICE_PRESIDENT',
  'SECRETARY',
  'TREASURER',
  'AUDITOR',
  'PRO',
  'OTHER_OFFICER',
  'MEMBER',
];

const SINGLE_SEAT_ROLES = [
  'PRESIDENT',
  'VICE_PRESIDENT',
  'SECRETARY',
  'TREASURER',
  'AUDITOR',
  'PRO',
];

const DEFAULT_POSITION_COMMITTEES = {
  PRESIDENT: 'Executive Committee',
  VICE_PRESIDENT: 'Internal & External Affairs Committee',
  SECRETARY: 'Documentation & Secretariat Committee',
  TREASURER: 'Finance & Budget Committee',
  AUDITOR: 'Audit & Compliance Committee',
  PRO: 'Publicity & Media Committee',
  OTHER_OFFICER: 'Programs & Events Committee',
  MEMBER: 'General Membership',
};

const OFFICER_ONLY_POSITIONS = [
  'PRESIDENT',
  'VICE_PRESIDENT',
  'SECRETARY',
  'TREASURER',
  'AUDITOR',
  'PRO',
  'OTHER_OFFICER',
];

/**
 * Synchronizes `users.role` between 'STUDENT' and 'OFFICER' strictly according
 * to whether the student currently holds at least one ACTIVE officer seat
 * (position != 'MEMBER'). Regular members stay 'STUDENT'.
 */
async function syncUserOfficerRole(studentId, queryable = db) {
  const safeStudentId = resolvePositiveInt(studentId);
  if (!safeStudentId) return null;

  const stdRes = await queryable.query(
    `SELECT s.user_id, u.role
       FROM students s
       JOIN users u ON u.id = s.user_id
      WHERE s.id = $1
      LIMIT 1`,
    [safeStudentId]
  );
  if (stdRes.rows.length === 0) return null;
  const { user_id: userId, role: currentRole } = stdRes.rows[0];
  if (!['STUDENT', 'OFFICER'].includes(currentRole)) {
    return currentRole;
  }

  const officerRes = await queryable.query(
    `SELECT 1
       FROM organization_members
      WHERE student_id = $1
        AND status = 'ACTIVE'
        AND position != 'MEMBER'
      LIMIT 1`,
    [safeStudentId]
  );
  const nextRole = officerRes.rows.length > 0 ? 'OFFICER' : 'STUDENT';
  if (nextRole !== currentRole) {
    await queryable.query(
      `UPDATE users SET role = $2::user_role, updated_at = now() WHERE id = $1`,
      [userId, nextRole]
    );
  }
  return nextRole;
}

async function notifyReviewersForOrg(organizationId, payload, excludeUserId = null) {
  try {
    const officersRes = await db.query(
      `SELECT om.position, s.user_id
         FROM organization_members om
         JOIN students s ON s.id = om.student_id
        WHERE om.organization_id = $1
          AND om.status = 'ACTIVE'
          AND om.position != 'MEMBER'`,
      [organizationId]
    );
    const overrides = await loadOrganizationRoleOverrides(organizationId);
    const notified = new Set();
    for (const row of officersRes.rows || []) {
      const uid = Number(row.user_id);
      if (!uid || (excludeUserId && uid === Number(excludeUserId)) || notified.has(uid)) continue;
      const computed = computeEffectivePermissions(row.position, overrides.get(row.position) || null);
      if (computed.permissions?.reviewApplications) {
        notified.add(uid);
        await notifyUser(uid, payload);
      }
    }
  } catch (err) {
    console.error('[NOTIFY REVIEWERS ERROR]', err.message);
  }
}

function normalizePositionAndTitle(positionInput, customTitleInput) {
  const lowered = String(positionInput || '').trim().toLowerCase();
  if (!positionInput || lowered === 'member' || lowered === 'none' || lowered === 'general member' || lowered === 'regular member') {
    return { position: 'MEMBER', custom_title: null };
  }
  const raw = String(positionInput).trim();
  const upper = raw.toUpperCase().replace(/[\s.-]+/g, '_');
  if (upper === 'PUBLIC_RELATIONS_OFFICER' || upper === 'P_R_O_' || upper === 'P_R_O' || upper === 'PIO' || upper === 'PUBLIC_INFORMATION_OFFICER' || upper === 'P_I_O') {
    return { position: 'PRO', custom_title: customTitleInput || null };
  }
  if (VALID_POSITIONS.includes(upper)) {
    return {
      position: upper,
      custom_title: customTitleInput
        ? String(customTitleInput).trim()
        : (upper === 'OTHER_OFFICER' && raw.toUpperCase() !== 'OTHER_OFFICER' ? raw : null),
    };
  }
  if (upper === 'VICE_PRES' || upper === 'VP') {
    return { position: 'VICE_PRESIDENT', custom_title: customTitleInput || null };
  }
  return {
    position: 'OTHER_OFFICER',
    custom_title: customTitleInput ? String(customTitleInput).trim() : raw,
  };
}

async function resolveStudentDbId(identifier) {
  if (!identifier) return null;
  const num = resolvePositiveInt(identifier);
  if (num) {
    const byId = await db.query(
      'SELECT id FROM students WHERE id = $1 OR user_id = $1 ORDER BY CASE WHEN id = $1 THEN 0 ELSE 1 END LIMIT 1',
      [num]
    );
    if (byId.rows.length > 0) return byId.rows[0].id;

    // If identifier is a valid user ID with role STUDENT/OFFICER, ensure they have a students row
    const userCheck = await db.query(
      "SELECT id, role, email FROM users WHERE id = $1 AND role IN ('STUDENT', 'OFFICER')",
      [num]
    );
    if (userCheck.rows.length > 0) {
      let progRes = await db.query('SELECT id FROM programs ORDER BY id ASC LIMIT 1');
      let progId = progRes.rows[0]?.id;
      if (!progId) {
        const col = await db.query(
          "INSERT INTO colleges (name, acronym) VALUES ('College of Computing Studies', 'CCS') ON CONFLICT (acronym) DO UPDATE SET name = EXCLUDED.name RETURNING id"
        );
        const dept = await db.query(
          "INSERT INTO departments (college_id, name, acronym) VALUES ($1, 'Department of Computer Science', 'DCS') ON CONFLICT (college_id, name) DO UPDATE SET acronym = EXCLUDED.acronym RETURNING id",
          [col.rows[0].id]
        );
        const prog = await db.query(
          "INSERT INTO programs (department_id, name, acronym) VALUES ($1, 'Bachelor of Science in Computer Science', 'BSCS') ON CONFLICT (acronym) DO UPDATE SET name = EXCLUDED.name RETURNING id",
          [dept.rows[0].id]
        );
        progId = prog.rows[0].id;
      }
      const newStd = await db.query(
        `INSERT INTO students (user_id, student_number, program_id, year_level)
         VALUES ($1, $2, $3, 1)
         ON CONFLICT (user_id) DO UPDATE SET student_number = students.student_number
         RETURNING id`,
        [num, `STD-${num}`, progId]
      );
      return newStd.rows[0].id;
    }
  }

  const str = String(identifier).trim();
  const byNumber = await db.query('SELECT id FROM students WHERE lower(student_number) = lower($1) LIMIT 1', [str]);
  if (byNumber.rows.length > 0) return byNumber.rows[0].id;

  const byEmail = await db.query(
    'SELECT s.id FROM students s JOIN users u ON u.id = s.user_id WHERE lower(u.email) = lower($1) LIMIT 1',
    [str]
  );
  if (byEmail.rows.length > 0) return byEmail.rows[0].id;

  return null;
}

const MEMBER_SELECT_QUERY = `
  SELECT om.id,
         om.organization_id,
         om.student_id,
         om.position,
         (om.position != 'MEMBER') AS is_officer,
         om.custom_title,
         om.committee,
         om.status,
         om.joined_at,
         om.left_at,
         o.name AS organization_name,
         o.acronym AS organization_acronym,
         o.logo AS organization_logo,
         o.scope AS organization_scope,
         o.org_type AS organization_type,
         o.membership_type AS organization_membership_type,
         s.user_id,
         s.student_number,
         s.program_id,
         s.year_level,
         s.cor_file_name,
         (s.cor_file_data IS NOT NULL AND s.cor_file_data != '') AS has_cor,
         u.first_name,
         u.middle_name,
         u.last_name,
         u.suffix,
         u.status AS user_status,
         (u.last_name || ', ' || u.first_name || COALESCE(' ' || u.suffix, '')) AS name,
         u.email,
         p.name AS program_name,
         p.acronym AS program_acronym,
         d.id AS department_id,
         d.name AS department_name,
         c.id AS college_id,
         c.name AS college_name,
         c.acronym AS college_acronym
    FROM organization_members om
    JOIN organizations o ON o.id = om.organization_id
    JOIN students s ON s.id = om.student_id
    JOIN users u ON u.id = s.user_id
    JOIN programs p ON p.id = s.program_id
    JOIN departments d ON d.id = p.department_id
    JOIN colleges c ON c.id = d.college_id
`;

// GET /api/members — List all organization members with optional filters
router.get('/', async (req, res) => {
  try {
    const { organization_id, student_id, status } = req.query;
    let queryText = `${MEMBER_SELECT_QUERY} WHERE 1=1`;
    const params = [];

    if (organization_id) {
      params.push(organization_id);
      queryText += ` AND om.organization_id = $${params.length}`;
    }
    if (student_id) {
      const resolvedId = await resolveStudentDbId(student_id);
      params.push(resolvedId || -1);
      queryText += ` AND om.student_id = $${params.length}`;
    }
    if (status) {
      params.push(String(status).toUpperCase());
      queryText += ` AND om.status = $${params.length}`;
    }

    queryText += `
      ORDER BY
        CASE om.position
          WHEN 'PRESIDENT' THEN 1
          WHEN 'VICE_PRESIDENT' THEN 2
          WHEN 'SECRETARY' THEN 3
          WHEN 'TREASURER' THEN 4
          WHEN 'AUDITOR' THEN 5
          WHEN 'PRO' THEN 6
          WHEN 'OTHER_OFFICER' THEN 7
          ELSE 8
        END,
        u.last_name ASC
    `;

    const result = await db.query(queryText, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/members/org/:organization_id — List members and officers for an organization ordered by position hierarchy
router.get('/org/:organization_id', async (req, res) => {
  try {
    const organizationId = resolvePositiveInt(req.params.organization_id);
    if (!organizationId) {
      return res.status(400).json({ error: 'Valid organization_id is required' });
    }
    const { status } = req.query;
    let queryText = `${MEMBER_SELECT_QUERY} WHERE om.organization_id = $1`;
    const params = [organizationId];

    if (status) {
      params.push(String(status).toUpperCase());
      queryText += ` AND om.status = $${params.length}`;
    }

    queryText += `
      ORDER BY
        CASE om.position
          WHEN 'PRESIDENT' THEN 1
          WHEN 'VICE_PRESIDENT' THEN 2
          WHEN 'SECRETARY' THEN 3
          WHEN 'TREASURER' THEN 4
          WHEN 'AUDITOR' THEN 5
          WHEN 'PRO' THEN 6
          WHEN 'OTHER_OFFICER' THEN 7
          ELSE 8
        END,
        u.last_name ASC
    `;

    const result = await db.query(queryText, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/members/student/:student_id — List all organization memberships for a student
router.get('/student/:student_id', async (req, res) => {
  try {
    const resolvedStudentId = await resolveStudentDbId(req.params.student_id);
    if (!resolvedStudentId) return res.json([]);

    const result = await db.query(
      `${MEMBER_SELECT_QUERY}
        WHERE om.student_id = $1
        ORDER BY om.joined_at DESC`,
      [resolvedStudentId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/members — Add an officer/member to an organization (enforces trg_members_eligibility trigger)
router.post('/', async (req, res) => {
  const client = await db.pool.connect();
  try {
    const { organization_id, student_id, user_id, position, custom_title, committee } = req.body;
    const resolvedStudentId = await resolveStudentDbId(student_id || user_id);

    const orgIdNum = resolvePositiveInt(organization_id);
    if (!orgIdNum || !resolvedStudentId) {
      return res.status(400).json({ error: 'Valid organization_id and student_id are required' });
    }

    const { position: memberPosition, custom_title: customTitle } = normalizePositionAndTitle(position, custom_title);
    const actorUserId = extractActorUserId(req);

    await client.query('BEGIN');

    const permCheck = await requireOfficerPermission({
      actorUserId,
      organizationId: orgIdNum,
      permission: 'enrollOfficers',
      allowAdviser: true,
      targetAssignPosition: memberPosition,
      queryable: client,
    });
    if (!permCheck.allowed) {
      await client.query('ROLLBACK');
      return res.status(permCheck.status).json({ error: permCheck.error });
    }

    await client.query('SELECT id FROM organizations WHERE id = $1 FOR UPDATE', [orgIdNum]);

    const displacedStudentIds = [];
    if (SINGLE_SEAT_ROLES.includes(memberPosition)) {
      const displacedRes = await client.query(
        `UPDATE organization_members
            SET position = 'MEMBER',
                custom_title = NULL
          WHERE organization_id = $1
            AND position = $2
            AND student_id != $3
            AND status = 'ACTIVE'
          RETURNING student_id`,
        [orgIdNum, memberPosition, resolvedStudentId]
      );
      for (const r of displacedRes.rows || []) {
        displacedStudentIds.push(r.student_id);
      }
    }

    const resolvedCommittee = committee !== undefined
      ? (committee ? String(committee).trim() : null)
      : (DEFAULT_POSITION_COMMITTEES[memberPosition] || null);

    const insertRes = await client.query(
      `INSERT INTO organization_members (organization_id, student_id, position, custom_title, committee, status)
       VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
       ON CONFLICT (organization_id, student_id)
       DO UPDATE SET position = EXCLUDED.position,
                     custom_title = EXCLUDED.custom_title,
                     committee = COALESCE(EXCLUDED.committee, organization_members.committee),
                     status = 'ACTIVE',
                     left_at = NULL
       RETURNING id`,
      [orgIdNum, resolvedStudentId, memberPosition, customTitle, resolvedCommittee]
    );

    // Sync users.role based on actual active officer seats (regular MEMBER stays STUDENT)
    await syncUserOfficerRole(resolvedStudentId, client);
    for (const displacedId of displacedStudentIds) {
      await syncUserOfficerRole(displacedId, client);
    }

    const fullRow = await client.query(`${MEMBER_SELECT_QUERY} WHERE om.id = $1`, [insertRes.rows[0].id]);
    const memberRow = fullRow.rows[0];

    await client.query('COMMIT');

    await recordAuditLog({
      userId: actorUserId || resolvePositiveInt(req.body?.added_by || req.body?.officer_id || req.body?.user_id),
      action: 'ADD_ORGANIZATION_MEMBER',
      entity: 'organization_members',
      entityId: insertRes.rows[0].id,
      metadata: {
        organization_id: orgIdNum,
        student_id: resolvedStudentId,
        position: memberPosition,
        committee: resolvedCommittee,
        description: `Added "${memberRow?.name || 'member'}" as ${getPositionTitle(memberPosition)}${resolvedCommittee ? ` (${resolvedCommittee})` : ''} to ${memberRow?.organization_name || 'organization'}`,
      },
      req,
    });

    res.status(201).json(memberRow);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    if (err.message && err.message.includes('Student is not eligible')) {
      return res.status(403).json({ error: err.message });
    }
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// PUT /api/members/:id/position — Update an officer's position, committee, custom title, or status (including Demote)
router.put('/:id/position', async (req, res) => {
  const id = resolvePositiveInt(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Valid membership ID is required.' });
  }
  const client = await db.pool.connect();
  try {
    const { position, custom_title, committee, status, action_type } = req.body || {};

    await client.query('BEGIN');

    const existingRes = await client.query('SELECT * FROM organization_members WHERE id = $1 FOR UPDATE', [id]);
    if (existingRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Membership record not found' });
    }
    const current = existingRes.rows[0];

    let nextPosition = current.position;
    let nextCustomTitle = current.custom_title;

    if (position !== undefined || custom_title !== undefined) {
      const normalized = normalizePositionAndTitle(
        position !== undefined ? position : current.position,
        custom_title !== undefined ? custom_title : current.custom_title
      );
      nextPosition = normalized.position;
      nextCustomTitle = normalized.custom_title;
    }

    const actorUserId = extractActorUserId(req);
    const permCheck = await requireOfficerPermission({
      actorUserId,
      organizationId: current.organization_id,
      permission: 'manageOfficerHierarchy',
      allowAdviser: true,
      targetMember: current,
      targetAssignPosition: nextPosition !== current.position ? nextPosition : null,
      queryable: client,
    });
    if (!permCheck.allowed) {
      await client.query('ROLLBACK');
      return res.status(permCheck.status).json({ error: permCheck.error });
    }

    // Lock parent organization row so concurrent single-seat promotions serialize cleanly
    await client.query('SELECT id FROM organizations WHERE id = $1 FOR UPDATE', [current.organization_id]);

    let nextCommittee = current.committee;
    if (committee !== undefined) {
      nextCommittee = committee ? String(committee).trim() : null;
    } else if (!nextCommittee && nextPosition !== current.position) {
      nextCommittee = DEFAULT_POSITION_COMMITTEES[nextPosition] || null;
    }

    const nextStatus = status && ['ACTIVE', 'INACTIVE', 'SUSPENDED'].includes(String(status).toUpperCase())
      ? String(status).toUpperCase()
      : current.status;

    // If assigning a single-seat officer position, reassign previous active holder to Regular Member
    const displacedStudentIds = [];
    if (nextStatus === 'ACTIVE' && SINGLE_SEAT_ROLES.includes(nextPosition)) {
      const displacedRes = await client.query(
        `UPDATE organization_members
            SET position = 'MEMBER',
                custom_title = NULL
          WHERE organization_id = $1
            AND position = $2
            AND id != $3
            AND status = 'ACTIVE'
          RETURNING student_id`,
        [current.organization_id, nextPosition, id]
      );
      for (const r of displacedRes.rows || []) {
        displacedStudentIds.push(r.student_id);
      }
    }

    const nextLeftAt = nextStatus === 'INACTIVE' ? new Date() : (nextStatus === 'ACTIVE' ? null : current.left_at);

    await client.query(
      `UPDATE organization_members
          SET position = $2,
              custom_title = $3,
              committee = $4,
              status = $5,
              left_at = $6
        WHERE id = $1`,
      [id, nextPosition, nextCustomTitle, nextCommittee, nextStatus, nextLeftAt]
    );

    // Sync users.role cleanly for updated student and any displaced single-seat holder
    await syncUserOfficerRole(current.student_id, client);
    for (const displacedId of displacedStudentIds) {
      await syncUserOfficerRole(displacedId, client);
    }

    const fullRow = await client.query(`${MEMBER_SELECT_QUERY} WHERE om.id = $1`, [id]);
    const memRow = fullRow.rows[0];

    await client.query('COMMIT');

    const isDemotion = action_type === 'DEMOTE' || (current.position !== 'MEMBER' && nextPosition === 'MEMBER');
    if (memRow) {
      await notifyAdvisersForOrg(current.organization_id, {
        type: 'MEMBERSHIP',
        title: `${isDemotion ? 'Officer Demoted' : 'Officer Role Updated'}: ${memRow.name || 'Officer'}`,
        message: `Officer role for "${memRow.name}" in ${memRow.organization_name || 'organization'} was updated to ${nextCustomTitle || nextPosition}${nextCommittee ? ` (${nextCommittee})` : ''} [${nextStatus}].`,
      });
      await recordAuditLog({
        userId: resolvePositiveInt(req.body?.user_id || req.body?.updated_by),
        action: isDemotion ? 'DEMOTE_OFFICER' : 'UPDATE_MEMBER_ROLE',
        entity: 'organization_members',
        entityId: id,
        metadata: {
          student_id: current.student_id,
          organization_id: current.organization_id,
          previous_position: current.position,
          position: nextPosition,
          committee: nextCommittee,
          status: nextStatus,
          description: `${isDemotion ? 'Demoted officer' : 'Updated officer role for'} "${memRow.name}" to ${nextCustomTitle || nextPosition}${nextCommittee ? ` (${nextCommittee})` : ''} (${nextStatus}) in ${memRow.organization_name || 'organization'}`,
        },
        req,
      });
    }

    res.json(memRow);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// DELETE /api/members/:id — Remove an officer/member from the organization and set left_at timestamp
router.delete('/:id', async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid membership ID is required.' });
    }
    const fullBefore = await db.query(`${MEMBER_SELECT_QUERY} WHERE om.id = $1`, [id]);
    const memRow = fullBefore.rows[0];
    if (!memRow) {
      return res.status(404).json({ error: 'Membership record not found' });
    }

    const permCheck = await requireOfficerPermission({
      actorUserId: extractActorUserId(req, [req.body?.removed_by, req.body?.actor_user_id]),
      organizationId: memRow.organization_id,
      permission: 'manageOfficerHierarchy',
      allowAdviser: true,
      targetMember: memRow,
    });
    if (!permCheck.allowed) {
      return res.status(permCheck.status).json({ error: permCheck.error });
    }

    const result = await db.query(
      `UPDATE organization_members
          SET status = 'INACTIVE',
              position = 'MEMBER',
              custom_title = NULL,
              left_at = now()
        WHERE id = $1
        RETURNING *`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Membership record not found' });
    }

    await syncUserOfficerRole(memRow.student_id);

    await recordAuditLog({
      userId: extractActorUserId(req) || resolvePositiveInt(req.body?.user_id || req.body?.removed_by || req.query?.user_id),
      action: 'REMOVE_OFFICER',
      entity: 'organization_members',
      entityId: id,
      metadata: {
        organization_id: memRow?.organization_id,
        student_id: memRow?.student_id,
        previous_position: memRow?.position,
        description: `Removed officer "${memRow?.name || 'officer'}" (${memRow?.position || 'MEMBER'}) from ${memRow?.organization_name || 'organization'}`,
      },
      req,
    });

    res.json({ message: 'Officer removed successfully', member: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

const APPLICATION_SELECT_QUERY = `
  SELECT oa.id,
         oa.organization_id,
         oa.applicant_id,
         COALESCE(oa.application_type, 'MEMBER') AS application_type,
         COALESCE(oa.desired_position, 'MEMBER'::member_position) AS desired_position,
         oa.desired_committee,
         oa.message,
         COALESCE(oa.cor_file_name, s.cor_file_name) AS cor_file_name,
         (oa.cor_file_data IS NOT NULL OR s.cor_file_data IS NOT NULL) AS has_cor,
         oa.status,
         oa.reviewed_by,
         oa.review_remarks,
         oa.created_at,
         oa.reviewed_at,
         o.name AS organization_name,
         o.acronym AS organization_acronym,
         o.membership_type AS organization_membership_type,
         o.private_access_mode AS organization_private_access_mode,
         s.user_id,
         s.student_number,
         s.year_level,
         u.first_name,
         u.middle_name,
         u.last_name,
         u.suffix,
         u.status AS user_status,
         (u.last_name || ', ' || u.first_name || COALESCE(' ' || u.suffix, '')) AS name,
         u.email,
         p.name AS program_name,
         p.acronym AS program_acronym,
         d.name AS department_name,
         c.name AS college_name,
         CASE WHEN ru.id IS NOT NULL THEN (ru.last_name || ', ' || ru.first_name || COALESCE(' ' || ru.suffix, '')) ELSE NULL END AS reviewer_name
    FROM organization_applications oa
    JOIN organizations o ON o.id = oa.organization_id
    JOIN students s ON s.id = oa.applicant_id
    JOIN users u ON u.id = s.user_id
    JOIN programs p ON p.id = s.program_id
    JOIN departments d ON d.id = p.department_id
    JOIN colleges c ON c.id = d.college_id
    LEFT JOIN users ru ON ru.id = oa.reviewed_by
`;

// GET /api/members/applications — List applications scoped strictly by RBAC reviewer permissions or own applicant ID
router.get('/applications', requireAuth, async (req, res) => {
  try {
    const actorUserId = extractActorUserId(req);
    const actor = await resolveActorContext(actorUserId, null);
    if (!actor || actor.inactive) {
      return res.status(403).json({ error: 'Active signed-in account is required.' });
    }

    const { status, student_id, organization_id, application_type } = req.query;
    let queryText = `${APPLICATION_SELECT_QUERY} WHERE 1=1`;
    const params = [];

    if (!actor.isAdmin) {
      const allowedOrgIds = new Set();
      if (actor.isAdviser && actor.user.adviser_id) {
        const advOrgs = await db.query(
          `SELECT organization_id FROM organization_advisers WHERE adviser_id = $1 AND ended_at IS NULL`,
          [actor.user.adviser_id]
        );
        for (const row of advOrgs.rows || []) {
          const eff = await resolveEffectiveRolePermissions(row.organization_id, 'ADVISER');
          if (eff.permissions?.reviewApplications) {
            allowedOrgIds.add(Number(row.organization_id));
          }
        }
      }
      if (actor.user.student_id) {
        const offOrgs = await db.query(
          `SELECT organization_id, position
             FROM organization_members
            WHERE student_id = $1 AND status = 'ACTIVE' AND position != 'MEMBER'`,
          [actor.user.student_id]
        );
        for (const row of offOrgs.rows || []) {
          const eff = await resolveEffectiveRolePermissions(row.organization_id, row.position);
          if (eff.permissions?.reviewApplications) {
            allowedOrgIds.add(Number(row.organization_id));
          }
        }
      }

      const reviewerOrgList = Array.from(allowedOrgIds);
      const selfStudentId = actor.user.student_id ? Number(actor.user.student_id) : null;

      if (reviewerOrgList.length > 0 && selfStudentId) {
        params.push(reviewerOrgList, selfStudentId);
        queryText += ` AND (oa.organization_id = ANY($${params.length - 1}::int[]) OR oa.applicant_id = $${params.length})`;
      } else if (reviewerOrgList.length > 0) {
        params.push(reviewerOrgList);
        queryText += ` AND oa.organization_id = ANY($${params.length}::int[])`;
      } else if (selfStudentId) {
        params.push(selfStudentId);
        queryText += ` AND oa.applicant_id = $${params.length}`;
      } else {
        return res.json([]);
      }
    }

    if (status) {
      params.push(String(status).toUpperCase());
      queryText += ` AND oa.status = $${params.length}`;
    }
    if (application_type) {
      params.push(String(application_type).toUpperCase());
      queryText += ` AND oa.application_type = $${params.length}`;
    }
    if (student_id) {
      const resolvedId = await resolveStudentDbId(student_id);
      params.push(resolvedId || -1);
      queryText += ` AND oa.applicant_id = $${params.length}`;
    }
    if (organization_id !== undefined && organization_id !== '') {
      const orgId = resolvePositiveInt(organization_id);
      if (!orgId) {
        return res.status(400).json({ error: 'Valid organization ID is required.' });
      }
      params.push(orgId);
      queryText += ` AND oa.organization_id = $${params.length}`;
    }

    queryText += ' ORDER BY oa.created_at DESC';

    const result = await db.query(queryText, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/members/applications/org/:organization_id — List membership applications for an organization (RBAC enforced)
router.get('/applications/org/:organization_id', requireAuth, async (req, res) => {
  try {
    const organizationId = resolvePositiveInt(req.params.organization_id);
    if (!organizationId) {
      return res.status(400).json({ error: 'Valid organization ID is required.' });
    }
    const permCheck = await requireOfficerPermission({
      actorUserId: extractActorUserId(req),
      organizationId,
      permission: 'reviewApplications',
      allowAdviser: true,
    });
    if (!permCheck.allowed) {
      return res.status(permCheck.status).json({ error: permCheck.error });
    }

    const result = await db.query(
      `${APPLICATION_SELECT_QUERY}
        WHERE oa.organization_id = $1
        ORDER BY oa.created_at DESC`,
      [organizationId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/members/applications — Submit a regular member or officer application enforcing organization membership_type rules
router.post('/applications', requireAuth, async (req, res) => {
  try {
    const {
      organization_id,
      applicant_id,
      student_id,
      message,
      reason,
      application_type,
      applicationType,
      desired_position,
      desiredPosition,
      desired_role,
      desiredRole,
      desired_committee,
      desiredCommittee,
      committee,
      position,
      access_code,
      accessCode,
    } = req.body || {};

    const rawOrgId = typeof organization_id === 'object' && organization_id !== null
      ? (organization_id.id || organization_id.organization_id || organization_id.organizationId)
      : organization_id;
    const orgIdNum = resolvePositiveInt(rawOrgId);
    if (!orgIdNum) {
      return res.status(400).json({ error: 'A valid organization ID is required.' });
    }

    const actorUserId = extractActorUserId(req);
    const actor = await resolveActorContext(actorUserId, orgIdNum);
    if (!actor || actor.inactive) {
      return res.status(403).json({ error: 'An active signed-in student account is required to apply.' });
    }

    // Bind applicant to the signed-in student unless Admin explicitly submits on behalf of a student
    let resolvedApplicantId = null;
    if (actor.isAdmin && (applicant_id || student_id)) {
      resolvedApplicantId = await resolveStudentDbId(applicant_id || student_id);
    } else if (actor.user.student_id) {
      resolvedApplicantId = Number(actor.user.student_id);
    } else if (actor.user.role === 'STUDENT' || actor.user.role === 'OFFICER') {
      resolvedApplicantId = await resolveStudentDbId(actorUserId);
    }

    if (!resolvedApplicantId) {
      return res.status(403).json({
        error: 'Only student accounts can submit organization membership applications.',
      });
    }

    const orgRes = await db.query(
      `SELECT id, name, status, scope, college_id, department_id,
              eligible_level, min_year_level, max_year_level,
              COALESCE(membership_type, 'WIDE') AS membership_type,
              COALESCE(private_access_mode, 'INVITE_ONLY') AS private_access_mode,
              private_access_code,
              private_access_notes
         FROM organizations
        WHERE id = $1
        LIMIT 1`,
      [orgIdNum]
    );
    if (orgRes.rows.length === 0) {
      return res.status(404).json({ error: 'Organization not found.' });
    }
    const org = orgRes.rows[0];
    if (org.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'Applications are only accepted for active organizations.' });
    }

    const rawAppType = String(application_type || applicationType || '').trim().toUpperCase();
    const rawDesiredPosInput = desired_position ?? desiredPosition ?? desired_role ?? desiredRole ?? position ?? '';
    const hasExplicitOfficerRequest =
      rawAppType === 'OFFICER' ||
      (rawDesiredPosInput && normalizePositionAndTitle(rawDesiredPosInput).position !== 'MEMBER');

    let finalAppType = 'MEMBER';
    let finalDesiredPosition = 'MEMBER';
    let finalDesiredCommittee = null;

    const orgMembershipType = String(org.membership_type || 'WIDE').toUpperCase();

    if (orgMembershipType === 'WIDE') {
      if (hasExplicitOfficerRequest) {
        return res.status(403).json({
          error: 'This is a Wide Organization. Students can only apply as regular members; officer roles are assigned by organization leadership.',
        });
      }
      finalAppType = 'MEMBER';
      finalDesiredPosition = 'MEMBER';
      finalDesiredCommittee = null;
    } else if (orgMembershipType === 'PRIVATE') {
      if (hasExplicitOfficerRequest) {
        return res.status(403).json({
          error: "Private Organizations do not accept direct officer applications. Membership is managed under the organization's private access policy.",
        });
      }
      const mode = String(org.private_access_mode || 'INVITE_ONLY').toUpperCase();
      if (mode === 'INVITE_ONLY') {
        return res.status(403).json({
          error: 'This is a Private Organization (Invite-Only). Students cannot submit open applications; membership is by officer or adviser invitation only.',
        });
      }
      if (mode === 'ACCESS_CODE') {
        const providedCode = String(access_code ?? accessCode ?? '').trim();
        const expectedCode = String(org.private_access_code || '').trim();
        if (!expectedCode || !providedCode || providedCode !== expectedCode) {
          return res.status(403).json({
            error: 'A valid organization access code is required to apply to this Private Organization.',
          });
        }
      } else if (mode === 'ELIGIBLE_ONLY') {
        const stuRes = await db.query(
          `SELECT s.year_level, p.level AS program_level, d.id AS department_id, c.id AS college_id
             FROM students s
             JOIN programs p ON p.id = s.program_id
             JOIN departments d ON d.id = p.department_id
             JOIN colleges c ON c.id = d.college_id
            WHERE s.id = $1
            LIMIT 1`,
          [resolvedApplicantId]
        );
        const stu = stuRes.rows[0];
        if (!stu) {
          return res.status(403).json({ error: 'Student academic profile is required to verify eligibility for this Private Organization.' });
        }
        if ((org.scope === 'COLLEGE' || org.scope === 'DEPARTMENT') && org.college_id && Number(stu.college_id) !== Number(org.college_id)) {
          return res.status(403).json({ error: 'Access restricted: This Private Organization only accepts eligible students from its designated college.' });
        }
        if (org.scope === 'DEPARTMENT' && org.department_id && Number(stu.department_id) !== Number(org.department_id)) {
          return res.status(403).json({ error: 'Access restricted: This Private Organization only accepts eligible students from its designated department.' });
        }
        if (org.eligible_level && String(stu.program_level || '').toUpperCase() !== String(org.eligible_level).toUpperCase()) {
          return res.status(403).json({ error: `Access restricted: This Private Organization is restricted to ${org.eligible_level.toLowerCase()} students.` });
        }
        if (org.min_year_level && Number(stu.year_level) < Number(org.min_year_level)) {
          return res.status(403).json({ error: `Access restricted: Applicants must be at least Year ${org.min_year_level} to apply to this Private Organization.` });
        }
        if (org.max_year_level && Number(stu.year_level) > Number(org.max_year_level)) {
          return res.status(403).json({ error: `Access restricted: Applicants must be Year ${org.max_year_level} or below to apply to this Private Organization.` });
        }
      }
      finalAppType = 'MEMBER';
      finalDesiredPosition = 'MEMBER';
      finalDesiredCommittee = null;
    } else if (orgMembershipType === 'OFFICER_ONLY') {
      if (rawAppType === 'MEMBER') {
        return res.status(403).json({
          error: 'This is an Officer-Accepting-Only Organization. Regular membership applications are not accepted; students may only apply for officer positions.',
        });
      }
      if (!rawDesiredPosInput || String(rawDesiredPosInput).trim() === '') {
        return res.status(400).json({
          error: 'Please select a target officer position (Ranks 1–7) when applying to an Officer-Accepting-Only organization.',
        });
      }
      const normDesired = normalizePositionAndTitle(rawDesiredPosInput);
      if (!OFFICER_ONLY_POSITIONS.includes(normDesired.position)) {
        return res.status(403).json({
          error: 'This is an Officer-Accepting-Only Organization. Regular member applications are not allowed; select an officer hierarchy position (Ranks 1–7).',
        });
      }
      if (normDesired.position === 'PRESIDENT') {
        const presCheck = await db.query(
          `SELECT om.id, u.first_name, u.last_name
             FROM organization_members om
             JOIN students s ON s.id = om.student_id
             JOIN users u ON u.id = s.user_id
            WHERE om.organization_id = $1
              AND om.position = 'PRESIDENT'
              AND om.status = 'ACTIVE'
              AND om.student_id != $2`,
          [orgIdNum, resolvedApplicantId]
        );
        if (presCheck.rows.length > 0) {
          const pres = presCheck.rows[0];
          return res.status(400).json({
            error: `This organization already has an active President (${pres.first_name} ${pres.last_name}). You cannot apply as President.`,
          });
        }
      }
      finalAppType = 'OFFICER';
      finalDesiredPosition = normDesired.position;
      const rawComm = String(desired_committee ?? desiredCommittee ?? committee ?? '').trim();
      finalDesiredCommittee = rawComm || DEFAULT_POSITION_COMMITTEES[finalDesiredPosition] || null;
    }

    // Prevent duplicate active membership / officer enrollment
    const activeMembershipRes = await db.query(
      `SELECT id, position FROM organization_members
        WHERE organization_id = $1 AND student_id = $2 AND status = 'ACTIVE'
        LIMIT 1`,
      [orgIdNum, resolvedApplicantId]
    );
    if (activeMembershipRes.rows.length > 0) {
      const existingPos = activeMembershipRes.rows[0].position;
      if (finalAppType === 'MEMBER') {
        return res.status(409).json({ error: 'You are already an active member of this organization.' });
      }
      if (finalAppType === 'OFFICER' && existingPos !== 'MEMBER') {
        return res.status(409).json({ error: 'You already hold an active officer position in this organization.' });
      }
    }

    const appMsg = message || reason || null;
    const corFileName = req.body.cor_file_name || req.body.corFileName || null;
    const corFileData = req.body.cor_file_data || req.body.corFileData || null;

    const insertRes = await db.query(
      `INSERT INTO organization_applications (
         organization_id, applicant_id, application_type, desired_position, desired_committee,
         message, cor_file_name, cor_file_data, status
       )
       VALUES ($1, $2, $3, $4::member_position, $5, $6, $7, $8, 'PENDING')
       RETURNING id`,
      [
        orgIdNum,
        resolvedApplicantId,
        finalAppType,
        finalDesiredPosition,
        finalDesiredCommittee,
        appMsg,
        corFileName,
        corFileData,
      ]
    );

    const fullRow = await db.query(`${APPLICATION_SELECT_QUERY} WHERE oa.id = $1`, [insertRes.rows[0].id]);
    const appRow = fullRow.rows[0];
    const appLabel = finalAppType === 'OFFICER'
      ? `officer position application (${getPositionTitle(finalDesiredPosition)})`
      : 'regular membership application';

    // 1. Dispatch confirmation notification to the applicant
    if (appRow?.user_id) {
      await notifyUser(appRow.user_id, {
        type: 'MEMBERSHIP',
        title: `Application Submitted: ${appRow.organization_name || 'Organization'}`,
        message: `Your ${appLabel} to ${appRow.organization_name} has been received and is pending review by authorized organization officers.`,
      });
    }

    // 2. Notify assigned faculty adviser and authorized reviewing officers (President, VP, delegated officers)
    const reviewerNotif = {
      type: 'MEMBERSHIP',
      title: finalAppType === 'OFFICER'
        ? `Officer Application: ${appRow.organization_name || 'Organization'}`
        : `Membership Application: ${appRow.organization_name || 'Organization'}`,
      message: `${appRow.name || 'A student'} submitted a ${appLabel} for ${appRow.organization_name || 'your organization'}.`,
    };
    await notifyAdvisersForOrg(orgIdNum, reviewerNotif);
    await notifyReviewersForOrg(orgIdNum, reviewerNotif, appRow?.user_id);

    // 3. Record audit log
    await recordAuditLog({
      userId: actorUserId || appRow?.user_id || null,
      action: finalAppType === 'OFFICER' ? 'SUBMIT_OFFICER_APPLICATION' : 'SUBMIT_MEMBERSHIP_APPLICATION',
      entity: 'organization_applications',
      entityId: appRow.id,
      metadata: {
        organization_id: orgIdNum,
        applicant_id: resolvedApplicantId,
        application_type: finalAppType,
        desired_position: finalDesiredPosition,
        organization_membership_type: orgMembershipType,
        description: `${appRow.name || 'Student'} submitted ${appLabel} to ${appRow.organization_name || 'organization'}`,
      },
      req,
    });

    res.status(201).json(appRow);
  } catch (err) {
    console.error(err);
    if (err.message && err.message.includes('Student is not eligible')) {
      return res.status(403).json({ error: err.message });
    }
    if (err.code === '23505') {
      return res.status(409).json({ error: 'You already have a pending application for this organization.' });
    }
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/members/applications/:id/review — Approve, reject, or cancel a membership/officer application
router.put('/applications/:id/review', requireAuth, async (req, res) => {
  const id = resolvePositiveInt(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Valid application ID is required.' });
  }
  const { status, review_remarks, reason, position, custom_title } = req.body || {};
  const normalizedStatus = String(status || '').toUpperCase();

  if (!['APPROVED', 'REJECTED', 'CANCELLED'].includes(normalizedStatus)) {
    return res.status(400).json({ error: "status must be 'APPROVED', 'REJECTED', or 'CANCELLED'" });
  }

  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const existingAppRes = await client.query(
      `SELECT oa.*, s.user_id AS applicant_user_id
         FROM organization_applications oa
         JOIN students s ON s.id = oa.applicant_id
        WHERE oa.id = $1
        FOR UPDATE OF oa`,
      [id]
    );
    if (existingAppRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Application not found' });
    }
    const existingApp = existingAppRes.rows[0];

    if (existingApp.status !== 'PENDING') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: `This application has already been marked as ${existingApp.status}.`,
      });
    }

    const actorUserId = extractActorUserId(req);
    const isApplicantSelfCancel =
      normalizedStatus === 'CANCELLED' &&
      actorUserId &&
      Number(existingApp.applicant_user_id) === Number(actorUserId);

    const appType = String(existingApp.application_type || 'MEMBER').toUpperCase() === 'OFFICER'
      ? 'OFFICER'
      : 'MEMBER';

    let assignedPos = null;
    if (normalizedStatus === 'APPROVED') {
      if (appType === 'MEMBER') {
        // Strict rule: Regular membership applications MUST register as Regular Member (MEMBER), NEVER Officer
        if (position !== undefined && position !== null && String(position).trim() !== '') {
          const requestedNorm = normalizePositionAndTitle(position, custom_title);
          if (requestedNorm.position !== 'MEMBER') {
            await client.query('ROLLBACK');
            return res.status(400).json({
              error: 'Regular membership applications must be approved as Regular Member (MEMBER) and cannot directly assign an officer position.',
            });
          }
        }
        assignedPos = { position: 'MEMBER', custom_title: null };
      } else {
        // OFFICER application: assign an officer hierarchy seat (Ranks 1–7)
        const targetPosInput = position || existingApp.desired_position || 'OTHER_OFFICER';
        assignedPos = normalizePositionAndTitle(targetPosInput, custom_title);
        if (!OFFICER_ONLY_POSITIONS.includes(assignedPos.position)) {
          await client.query('ROLLBACK');
          return res.status(400).json({
            error: 'Officer applications must be approved with an officer hierarchy position (Ranks 1–7).',
          });
        }
      }
    }

    if (!isApplicantSelfCancel) {
      if (actorUserId && Number(existingApp.applicant_user_id) === Number(actorUserId)) {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: 'You cannot review or approve your own membership application.' });
      }
      const permCheck = await requireOfficerPermission({
        actorUserId,
        organizationId: existingApp.organization_id,
        permission: 'reviewApplications',
        allowAdviser: true,
        targetAssignPosition: assignedPos && assignedPos.position !== 'MEMBER' ? assignedPos.position : null,
        queryable: client,
      });
      if (!permCheck.allowed) {
        await client.query('ROLLBACK');
        return res.status(permCheck.status).json({ error: permCheck.error });
      }
    }

    let reviewerId = null;
    if (actorUserId) {
      const u = await client.query('SELECT id FROM users WHERE id = $1', [actorUserId]);
      if (u.rows.length > 0) reviewerId = actorUserId;
    }
    const remarks = review_remarks || reason || null;

    const appResult = await client.query(
      `UPDATE organization_applications
          SET status = $2,
              reviewed_by = $3,
              review_remarks = $4,
              reviewed_at = now()
        WHERE id = $1
        RETURNING *`,
      [id, normalizedStatus, reviewerId, remarks]
    );

    const app = appResult.rows[0];
    await client.query('SELECT id FROM organizations WHERE id = $1 FOR UPDATE', [app.organization_id]);

    let memberRecord = null;
    const displacedStudentIds = [];

    if (normalizedStatus === 'APPROVED' && assignedPos) {
      const assignedCommittee = appType === 'MEMBER'
        ? 'General Membership'
        : (req.body.committee
            ? String(req.body.committee).trim()
            : (existingApp.desired_committee || DEFAULT_POSITION_COMMITTEES[assignedPos.position] || null));

      if (SINGLE_SEAT_ROLES.includes(assignedPos.position)) {
        const displacedRes = await client.query(
          `UPDATE organization_members
              SET position = 'MEMBER',
                  custom_title = NULL
            WHERE organization_id = $1
              AND position = $2
              AND student_id != $3
              AND status = 'ACTIVE'
            RETURNING student_id`,
          [app.organization_id, assignedPos.position, app.applicant_id]
        );
        for (const r of displacedRes.rows || []) {
          displacedStudentIds.push(r.student_id);
        }
      }

      const memRes = await client.query(
        `INSERT INTO organization_members (organization_id, student_id, position, custom_title, committee, status)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
         ON CONFLICT (organization_id, student_id)
         DO UPDATE SET status = 'ACTIVE',
                       position = EXCLUDED.position,
                       custom_title = EXCLUDED.custom_title,
                       committee = COALESCE(EXCLUDED.committee, organization_members.committee),
                       left_at = NULL
         RETURNING id`,
        [app.organization_id, app.applicant_id, assignedPos.position, assignedPos.custom_title, assignedCommittee]
      );
      const fullMem = await client.query(`${MEMBER_SELECT_QUERY} WHERE om.id = $1`, [memRes.rows[0].id]);
      memberRecord = fullMem.rows[0] || null;

      // Strictly synchronize users.role: regular MEMBER stays 'STUDENT', officer position becomes 'OFFICER'
      await syncUserOfficerRole(app.applicant_id, client);
      for (const displacedId of displacedStudentIds) {
        await syncUserOfficerRole(displacedId, client);
      }
    }

    const fullApp = await client.query(`${APPLICATION_SELECT_QUERY} WHERE oa.id = $1`, [id]);
    const reviewedApp = fullApp.rows[0];

    await client.query('COMMIT');

    // 1. Dispatch notification to the applicant regarding application decision
    if (reviewedApp?.user_id) {
      const isApproved = normalizedStatus === 'APPROVED';
      const approvedRoleLabel = assignedPos?.position === 'MEMBER'
        ? 'Regular Member'
        : (assignedPos?.custom_title || getPositionTitle(assignedPos?.position));
      const notifTitle = isApproved
        ? `${appType === 'OFFICER' ? 'Officer Application' : 'Membership'} Approved: ${reviewedApp.organization_name || 'Organization'}`
        : `Application Update: ${reviewedApp.organization_name || 'Organization'}`;
      const notifMessage = isApproved
        ? `Congratulations! Your application to ${reviewedApp.organization_name} has been approved as ${approvedRoleLabel}.`
        : `Your application to ${reviewedApp.organization_name} was ${normalizedStatus.toLowerCase()}.${remarks ? ` Remarks: ${remarks}` : ''}`;

      await notifyUser(reviewedApp.user_id, {
        type: 'MEMBERSHIP',
        title: notifTitle,
        message: notifMessage,
      });
    }

    // 2. Notify assigned faculty adviser of membership review decision
    await notifyAdvisersForOrg(reviewedApp.organization_id, {
      type: 'MEMBERSHIP',
      title: `Application ${normalizedStatus}: ${reviewedApp.name || 'Student'}`,
      message: `Reviewed ${appType === 'OFFICER' ? 'officer' : 'membership'} application for ${reviewedApp.name || 'Student'} in ${reviewedApp.organization_name}: ${normalizedStatus}.${remarks ? ` Remarks: ${remarks}` : ''}`,
    });

    // 3. Send confirmation notification to the reviewer
    if (reviewerId && !isApplicantSelfCancel) {
      await notifyUser(reviewerId, {
        type: 'CONFIRMATION',
        title: `Application Review Recorded: ${reviewedApp.name || 'Applicant'}`,
        message: `You marked ${reviewedApp.name || 'applicant'}'s application for ${reviewedApp.organization_name} as ${normalizedStatus}.`,
      });
    }

    // 4. Record audit log
    await recordAuditLog({
      userId: reviewerId || null,
      action: `REVIEW_APPLICATION_${normalizedStatus}`,
      entity: 'organization_applications',
      entityId: id,
      metadata: {
        organization_id: reviewedApp.organization_id,
        applicant_id: reviewedApp.applicant_id,
        application_type: appType,
        assigned_position: assignedPos?.position || null,
        status: normalizedStatus,
        description: `Reviewed ${appType === 'OFFICER' ? 'officer' : 'regular membership'} application for "${reviewedApp.name || 'student'}" in ${reviewedApp.organization_name || 'organization'}: ${normalizedStatus}`,
      },
      req,
    });

    res.json({
      message: `Application ${normalizedStatus.toLowerCase()} successfully`,
      application: reviewedApp,
      member: memberRecord,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    if (err.message && err.message.includes('Student is not eligible')) {
      return res.status(403).json({ error: err.message });
    }
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// GET /api/members/applications/:id/cor — Retrieve uploaded COR file for a membership application
router.get('/applications/:id/cor', requireAuth, async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid application ID is required.' });
    }
    const result = await db.query(
      `SELECT oa.id,
              COALESCE(oa.cor_file_name, s.cor_file_name) AS cor_file_name,
              COALESCE(oa.cor_file_data, s.cor_file_data) AS cor_file_data
         FROM organization_applications oa
         JOIN students s ON s.id = oa.applicant_id
        WHERE oa.id = $1`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Application not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

const BULK_PREVIEW_MAX_ROWS = 200;
const BULK_COMMIT_MAX_ROWS = 25;
const TEMP_PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

function generateTempPassword(length = 10) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += TEMP_PASSWORD_ALPHABET[bytes[i] % TEMP_PASSWORD_ALPHABET.length];
  }
  return out;
}

async function loadOrganizationForBulk(organizationId, queryable = db, forUpdate = false) {
  const sql = `
    SELECT o.id, o.name, o.acronym, o.status, o.scope, o.college_id, o.department_id,
           o.eligible_level, o.min_year_level, o.max_year_level,
           COALESCE(o.membership_type, 'WIDE') AS membership_type,
           c.name AS college_name,
           d.name AS department_name
      FROM organizations o
 LEFT JOIN colleges c ON c.id = o.college_id
 LEFT JOIN departments d ON d.id = o.department_id
     WHERE o.id = $1
     LIMIT 1
     ${forUpdate ? 'FOR UPDATE OF o' : ''}
  `;
  const res = await queryable.query(sql, [organizationId]);
  return res.rows[0] || null;
}

async function evaluateBulkRows({ org, rows, queryable = db }) {
  const holdersRes = await queryable.query(
    `SELECT om.position, om.student_id,
            (u.last_name || ', ' || u.first_name || COALESCE(' ' || u.suffix, '')) AS name
       FROM organization_members om
       JOIN students s ON s.id = om.student_id
       JOIN users u ON u.id = s.user_id
      WHERE om.organization_id = $1
        AND om.status = 'ACTIVE'
        AND om.position = ANY($2::member_position[])`,
    [org.id, SINGLE_SEAT_ROLES]
  );
  const currentHolders = new Map();
  for (const h of holdersRes.rows || []) {
    currentHolders.set(h.position, { studentId: Number(h.student_id), name: h.name });
  }

  const seenStudentNumbers = new Set();
  const seenEmails = new Set();
  const seenSingleSeats = new Map();
  const evaluated = [];

  for (let idx = 0; idx < rows.length; idx += 1) {
    const raw = rows[idx] || {};
    const rowNumber = idx + 1;
    const studentNumber = String(raw.student_number ?? raw.studentNumber ?? raw.studentId ?? '').trim();
    const email = String(raw.email ?? '').trim().toLowerCase();
    const firstName = String(raw.first_name ?? raw.firstName ?? '').trim();
    const middleName = String(raw.middle_name ?? raw.middleName ?? '').trim() || null;
    const lastName = String(raw.last_name ?? raw.lastName ?? '').trim();
    const suffix = String(raw.suffix ?? '').trim() || null;

    const rawPosition = raw.position ?? raw.role ?? 'MEMBER';
    const rawCustomTitle = raw.custom_title ?? raw.customTitle ?? null;
    const { position, custom_title: customTitle } = normalizePositionAndTitle(rawPosition, rawCustomTitle);
    const committee = String(raw.committee ?? '').trim() || DEFAULT_POSITION_COMMITTEES[position] || 'General Membership';

    const baseResult = {
      rowIndex: idx,
      rowNumber,
      studentNumber,
      email,
      firstName,
      middleName,
      lastName,
      suffix,
      position,
      positionTitle: customTitle || getPositionTitle(position),
      customTitle,
      committee,
      action: 'ERROR',
      error: null,
      warnings: [],
    };

    if (String(org.status || '').toUpperCase() !== 'ACTIVE') {
      baseResult.error = 'Cannot enroll students into an inactive organization.';
      evaluated.push(baseResult);
      continue;
    }

    if (!studentNumber || !/^\d+$/.test(studentNumber)) {
      baseResult.error = 'Student number is required and must contain digits only.';
      evaluated.push(baseResult);
      continue;
    }

    if (seenStudentNumbers.has(studentNumber)) {
      baseResult.error = `Duplicate student number "${studentNumber}" inside this batch.`;
      evaluated.push(baseResult);
      continue;
    }
    seenStudentNumbers.add(studentNumber);

    if (email) {
      if (seenEmails.has(email)) {
        baseResult.error = `Duplicate email "${email}" inside this batch.`;
        evaluated.push(baseResult);
        continue;
      }
      seenEmails.add(email);
    }

    if (SINGLE_SEAT_ROLES.includes(position)) {
      if (seenSingleSeats.has(position)) {
        baseResult.error = `Multiple rows in this batch assign the single-seat role ${getPositionTitle(position)} (first assigned on row ${seenSingleSeats.get(position)}).`;
        evaluated.push(baseResult);
        continue;
      }
      seenSingleSeats.set(position, rowNumber);
    }

    // Exact lookup by student_number and by lower(email) separately
    const byStudentNumRes = await queryable.query(
      `SELECT u.id AS user_id, u.email, u.role, u.status, u.first_name, u.middle_name, u.last_name, u.suffix,
              s.id AS student_id, s.student_number, s.program_id, s.year_level,
              p.name AS program_name, p.acronym AS program_acronym, p.level AS program_level,
              d.id AS department_id, d.name AS department_name,
              c.id AS college_id, c.name AS college_name, c.acronym AS college_acronym
         FROM students s
         JOIN users u ON u.id = s.user_id
         JOIN programs p ON p.id = s.program_id
         JOIN departments d ON d.id = p.department_id
         JOIN colleges c ON c.id = d.college_id
        WHERE lower(s.student_number) = lower($1)
        LIMIT 1`,
      [studentNumber]
    );
    const byEmailRes = email
      ? await queryable.query(
          `SELECT u.id AS user_id, u.email, u.role, u.status, u.first_name, u.middle_name, u.last_name, u.suffix,
                  s.id AS student_id, s.student_number, s.program_id, s.year_level,
                  p.name AS program_name, p.acronym AS program_acronym, p.level AS program_level,
                  d.id AS department_id, d.name AS department_name,
                  c.id AS college_id, c.name AS college_name, c.acronym AS college_acronym
             FROM users u
        LEFT JOIN students s ON s.user_id = u.id
        LEFT JOIN programs p ON p.id = s.program_id
        LEFT JOIN departments d ON d.id = p.department_id
        LEFT JOIN colleges c ON c.id = d.college_id
            WHERE lower(u.email) = lower($1)
            LIMIT 1`,
          [email]
        )
      : { rows: [] };

    const matchByNum = byStudentNumRes.rows[0] || null;
    const matchByEmail = byEmailRes.rows[0] || null;

    if (matchByNum && matchByEmail && Number(matchByNum.user_id) !== Number(matchByEmail.user_id)) {
      baseResult.error = 'Student number and email belong to two different existing accounts.';
      evaluated.push(baseResult);
      continue;
    }

    const existing = matchByNum || matchByEmail;
    if (existing) {
      if (!['STUDENT', 'OFFICER'].includes(String(existing.role || '').toUpperCase())) {
        baseResult.error = `Email "${existing.email}" belongs to a ${existing.role} account and cannot be enrolled as a student.`;
        evaluated.push(baseResult);
        continue;
      }
      if (!existing.student_id) {
        baseResult.error = 'Existing user record has no linked student academic profile.';
        evaluated.push(baseResult);
        continue;
      }
      const existingStatus = String(existing.status || '').toUpperCase();
      if (existingStatus !== 'ACTIVE') {
        baseResult.error = `Existing student account is ${existingStatus} and cannot be linked until verified and active.`;
        evaluated.push(baseResult);
        continue;
      }

      const existingProfile = {
        collegeId: Number(existing.college_id),
        collegeName: existing.college_name,
        departmentId: Number(existing.department_id),
        departmentName: existing.department_name,
        programId: Number(existing.program_id),
        programName: existing.program_name,
        programAcronym: existing.program_acronym,
        programLevel: String(existing.program_level || 'UNDERGRADUATE').toUpperCase(),
        yearLevel: Number(existing.year_level),
      };
      const elig = checkDirectEnrollmentEligibility(org, existingProfile, position);
      if (!elig.ok) {
        baseResult.error = elig.error;
        evaluated.push(baseResult);
        continue;
      }

      const existingMemRes = await queryable.query(
        `SELECT id, position, status FROM organization_members WHERE organization_id = $1 AND student_id = $2 LIMIT 1`,
        [org.id, existing.student_id]
      );
      const existingMem = existingMemRes.rows[0] || null;

      if (SINGLE_SEAT_ROLES.includes(position)) {
        const holder = currentHolders.get(position);
        if (holder && Number(holder.studentId) !== Number(existing.student_id)) {
          baseResult.warnings.push(`Replaces current ${getPositionTitle(position)}: ${holder.name}`);
        }
      }

      evaluated.push({
        ...baseResult,
        email: existing.email,
        firstName: existing.first_name,
        middleName: existing.middle_name,
        lastName: existing.last_name,
        suffix: existing.suffix,
        studentNumber: existing.student_number,
        existingUserId: Number(existing.user_id),
        existingStudentId: Number(existing.student_id),
        academic: existingProfile,
        action: existingMem && existingMem.status === 'ACTIVE' ? 'UPDATE_ROLE' : 'LINK_EXISTING',
        previousPosition: existingMem?.position || null,
        error: null,
      });
      continue;
    }

    // New student account creation path — strict validation
    if (!firstName || !lastName) {
      baseResult.error = 'First name and last name are required to create a new student account.';
      evaluated.push(baseResult);
      continue;
    }
    if (!email || !isWmsuEmail(email)) {
      baseResult.error = 'A valid @wmsu.edu.ph email address is required for new student accounts.';
      evaluated.push(baseResult);
      continue;
    }

    const parsedYear = parseStrictYearLevel(raw.year_level ?? raw.yearLevel);
    if (!parsedYear) {
      baseResult.error = 'Year level must be a valid number from 1 to 6.';
      evaluated.push(baseResult);
      continue;
    }

    const academic = await resolveStrictAcademicProfile(raw, queryable);
    if (!academic.ok) {
      baseResult.error = academic.error;
      evaluated.push(baseResult);
      continue;
    }

    const newProfile = { ...academic, yearLevel: parsedYear };
    const elig = checkDirectEnrollmentEligibility(org, newProfile, position);
    if (!elig.ok) {
      baseResult.error = elig.error;
      evaluated.push(baseResult);
      continue;
    }

    if (SINGLE_SEAT_ROLES.includes(position)) {
      const holder = currentHolders.get(position);
      if (holder) {
        baseResult.warnings.push(`Replaces current ${getPositionTitle(position)}: ${holder.name}`);
      }
    }

    evaluated.push({
      ...baseResult,
      academic: newProfile,
      yearLevel: parsedYear,
      action: 'CREATE_ACCOUNT',
      error: null,
    });
  }

  return evaluated;
}

// POST /api/members/bulk-enroll/preview — Dry-run validation for adviser/officer bulk student enrollment
router.post('/bulk-enroll/preview', requireAuth, async (req, res) => {
  try {
    const orgId = resolvePositiveInt(req.body?.organization_id ?? req.body?.organizationId);
    const rows = Array.isArray(req.body?.students) ? req.body.students : [];

    if (!orgId) {
      return res.status(400).json({ error: 'Valid organization_id is required.' });
    }
    if (rows.length === 0) {
      return res.status(400).json({ error: 'Provide at least one student row to preview.' });
    }
    if (rows.length > BULK_PREVIEW_MAX_ROWS) {
      return res.status(400).json({ error: `Preview supports up to ${BULK_PREVIEW_MAX_ROWS} rows at a time.` });
    }

    const actorUserId = extractActorUserId(req);
    const permCheck = await requireOfficerPermission({
      actorUserId,
      organizationId: orgId,
      permission: 'enrollOfficers',
      allowAdviser: true,
    });
    if (!permCheck.allowed) {
      return res.status(permCheck.status).json({ error: permCheck.error });
    }

    const org = await loadOrganizationForBulk(orgId, db, false);
    if (!org) {
      return res.status(404).json({ error: 'Organization not found.' });
    }

    const evaluated = await evaluateBulkRows({ org, rows, queryable: db });
    const summary = {
      total: evaluated.length,
      createCount: evaluated.filter((r) => r.action === 'CREATE_ACCOUNT').length,
      linkCount: evaluated.filter((r) => r.action === 'LINK_EXISTING').length,
      updateCount: evaluated.filter((r) => r.action === 'UPDATE_ROLE').length,
      errorCount: evaluated.filter((r) => r.action === 'ERROR').length,
      warningCount: evaluated.filter((r) => r.warnings.length > 0).length,
    };

    return res.json({
      ok: true,
      mailerConfigured: isMailerConfigured(),
      organization: {
        id: org.id,
        name: org.name,
        acronym: org.acronym,
        membershipType: org.membership_type,
        scope: org.scope,
      },
      summary,
      rows: evaluated,
    });
  } catch (err) {
    console.error('[BULK ENROLL PREVIEW ERROR]', err);
    return res.status(500).json({ error: 'Server error while previewing bulk enrollment.' });
  }
});

// POST /api/members/bulk-enroll — Transactional batch creation (INACTIVE) & linking of students/officers
router.post('/bulk-enroll', requireAuth, async (req, res) => {
  const orgId = resolvePositiveInt(req.body?.organization_id ?? req.body?.organizationId);
  const rows = Array.isArray(req.body?.students) ? req.body.students : [];
  const sendEmails = req.body?.send_emails !== false && req.body?.sendEmails !== false;

  if (!orgId) {
    return res.status(400).json({ error: 'Valid organization_id is required.' });
  }
  if (rows.length === 0) {
    return res.status(400).json({ error: 'Provide at least one student row to enroll.' });
  }
  if (rows.length > BULK_COMMIT_MAX_ROWS) {
    return res.status(400).json({
      error: `Please submit at most ${BULK_COMMIT_MAX_ROWS} rows per batch request.`,
    });
  }

  const actorUserId = extractActorUserId(req);
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const permCheck = await requireOfficerPermission({
      actorUserId,
      organizationId: orgId,
      permission: 'enrollOfficers',
      allowAdviser: true,
      queryable: client,
    });
    if (!permCheck.allowed) {
      await client.query('ROLLBACK');
      return res.status(permCheck.status).json({ error: permCheck.error });
    }

    const org = await loadOrganizationForBulk(orgId, client, true);
    if (!org) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Organization not found.' });
    }

    const evaluated = await evaluateBulkRows({ org, rows, queryable: client });

    const created = [];
    const linked = [];
    const updated = [];
    const failed = [];

    for (const item of evaluated) {
      if (item.action === 'ERROR') {
        failed.push({
          rowIndex: item.rowIndex,
          rowNumber: item.rowNumber,
          studentNumber: item.studentNumber,
          email: item.email,
          name: [item.firstName, item.lastName].filter(Boolean).join(' '),
          error: item.error,
        });
        continue;
      }

      const spName = `sp_bulk_row_${item.rowIndex}`;
      await client.query(`SAVEPOINT ${spName}`);
      try {
        let targetStudentId = item.existingStudentId || null;
        let targetUserId = item.existingUserId || null;
        let tempPassword = null;

        if (item.action === 'CREATE_ACCOUNT') {
          tempPassword = generateTempPassword(10);
          const passwordHash = await bcrypt.hash(tempPassword, 10);
          const initialRole = item.position === 'MEMBER' ? 'STUDENT' : 'OFFICER';

          const userInsert = await client.query(
            `INSERT INTO users (
               email, password_hash, first_name, middle_name, last_name, suffix,
               role, status, must_change_password, created_by
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7::user_role, 'INACTIVE'::user_status, true, $8)
             RETURNING id`,
            [
              item.email,
              passwordHash,
              item.firstName,
              item.middleName,
              item.lastName,
              item.suffix,
              initialRole,
              actorUserId || null,
            ]
          );
          targetUserId = userInsert.rows[0].id;

          const studentInsert = await client.query(
            `INSERT INTO students (user_id, student_number, program_id, year_level)
             VALUES ($1, $2, $3, $4)
             RETURNING id`,
            [targetUserId, item.studentNumber, item.academic.programId, item.yearLevel]
          );
          targetStudentId = studentInsert.rows[0].id;
        }

        const displacedStudentIds = [];
        if (SINGLE_SEAT_ROLES.includes(item.position)) {
          const displacedRes = await client.query(
            `UPDATE organization_members
                SET position = 'MEMBER'::member_position,
                    custom_title = NULL
              WHERE organization_id = $1
                AND position = $2::member_position
                AND student_id != $3
                AND status = 'ACTIVE'
              RETURNING student_id`,
            [org.id, item.position, targetStudentId]
          );
          for (const d of displacedRes.rows || []) {
            if (d.student_id) displacedStudentIds.push(d.student_id);
          }
        }

        await client.query(
          `INSERT INTO organization_members (organization_id, student_id, position, custom_title, committee, status)
           VALUES ($1, $2, $3::member_position, $4, $5, 'ACTIVE')
           ON CONFLICT (organization_id, student_id)
           DO UPDATE SET position = EXCLUDED.position,
                         custom_title = EXCLUDED.custom_title,
                         committee = COALESCE(EXCLUDED.committee, organization_members.committee),
                         status = 'ACTIVE',
                         left_at = NULL`,
          [org.id, targetStudentId, item.position, item.customTitle, item.committee]
        );

        await syncUserOfficerRole(targetStudentId, client);
        for (const displacedId of displacedStudentIds) {
          await syncUserOfficerRole(displacedId, client);
        }

        await client.query(`RELEASE SAVEPOINT ${spName}`);

        const entry = {
          rowIndex: item.rowIndex,
          rowNumber: item.rowNumber,
          userId: targetUserId,
          studentId: targetStudentId,
          studentNumber: item.studentNumber,
          email: item.email,
          name: `${item.lastName}, ${item.firstName}${item.suffix ? ` ${item.suffix}` : ''}`,
          position: item.position,
          positionTitle: item.positionTitle,
          committee: item.committee,
          accountStatus: item.action === 'CREATE_ACCOUNT' ? 'INACTIVE' : 'ACTIVE',
          ...(tempPassword ? { tempPassword } : {}),
        };

        if (item.action === 'CREATE_ACCOUNT') created.push(entry);
        else if (item.action === 'UPDATE_ROLE') updated.push(entry);
        else linked.push(entry);
      } catch (rowErr) {
        await client.query(`ROLLBACK TO SAVEPOINT ${spName}`).catch(() => {});
        failed.push({
          rowIndex: item.rowIndex,
          rowNumber: item.rowNumber,
          studentNumber: item.studentNumber,
          email: item.email,
          name: [item.firstName, item.lastName].filter(Boolean).join(' '),
          error: rowErr.message || 'Database error while enrolling row.',
        });
      }
    }

    await client.query('COMMIT');

    // Option B: Automatically email temporary credentials for newly created accounts when SMTP is configured
    const mailerReady = isMailerConfigured();
    if (sendEmails && mailerReady && created.length > 0) {
      for (const acc of created) {
        const mailRes = await sendStudentAccountProvisionedEmail({
          to: acc.email,
          recipientName: acc.name,
          studentNumber: acc.studentNumber,
          tempPassword: acc.tempPassword,
          organizationName: org.name,
          positionTitle: acc.positionTitle,
        });
        acc.emailSent = Boolean(mailRes?.sent);
        if (!mailRes?.sent && mailRes?.error) {
          acc.emailError = mailRes.error;
        }
      }
    } else {
      for (const acc of created) {
        acc.emailSent = false;
      }
    }

    // Notify linked / updated existing students
    for (const acc of [...linked, ...updated]) {
      if (acc.userId) {
        await notifyUser(acc.userId, {
          type: 'MEMBERSHIP',
          title: `Organization Enrollment: ${org.name}`,
          message: `You have been ${updated.includes(acc) ? 'updated' : 'enrolled'} in "${org.name}" as ${acc.positionTitle}${acc.committee ? ` (${acc.committee})` : ''}.`,
        });
      }
    }

    await recordAuditLog({
      userId: actorUserId || null,
      action: 'BULK_ENROLL_MEMBERS',
      entity: 'organization_members',
      entityId: org.id,
      metadata: {
        organization_id: org.id,
        created_count: created.length,
        linked_count: linked.length,
        updated_count: updated.length,
        failed_count: failed.length,
        student_numbers: [...created, ...linked, ...updated].map((x) => x.studentNumber),
        description: `Bulk enrolled ${created.length + linked.length + updated.length} student(s) into "${org.name}" (${created.length} new INACTIVE accounts, ${linked.length} linked, ${updated.length} updated, ${failed.length} failed).`,
      },
      req,
    });

    return res.status(201).json({
      ok: true,
      mailerConfigured: mailerReady,
      summary: {
        total: evaluated.length,
        createdCount: created.length,
        linkedCount: linked.length,
        updatedCount: updated.length,
        failedCount: failed.length,
      },
      created,
      linked,
      updated,
      failed,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[BULK ENROLL COMMIT ERROR]', err);
    return res.status(500).json({ error: 'Server error while committing bulk enrollment.' });
  } finally {
    client.release();
  }
});

// GET /api/members/:id/cor — Retrieve stored COR file for an organization member
router.get('/:id/cor', requireAuth, async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid membership ID is required.' });
    }
    const result = await db.query(
      `SELECT om.id, s.cor_file_name, s.cor_file_data
         FROM organization_members om
         JOIN students s ON s.id = om.student_id
        WHERE om.id = $1 OR om.student_id = $1
        ORDER BY CASE WHEN om.id = $1 THEN 0 ELSE 1 END
        LIMIT 1`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Member record not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
