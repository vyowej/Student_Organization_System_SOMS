const db = require('./db');
const { resolvePositiveInt } = require('./utils');

const POSITION_RANKS = {
  ADVISER: 0,
  PRESIDENT: 1,
  VICE_PRESIDENT: 2,
  SECRETARY: 3,
  TREASURER: 4,
  AUDITOR: 5,
  PRO: 6,
  OTHER_OFFICER: 7,
  MEMBER: 8,
};

const POSITION_TITLES = {
  ADVISER: 'Faculty Adviser',
  PRESIDENT: 'President',
  VICE_PRESIDENT: 'Vice President',
  SECRETARY: 'Secretary',
  TREASURER: 'Treasurer',
  AUDITOR: 'Auditor',
  PRO: 'Public Information Officer (PIO)',
  OTHER_OFFICER: 'Committee Chairperson',
  MEMBER: 'Regular Member',
};

const CONFIGURABLE_ROLE_CODES = [
  'ADVISER',
  'PRESIDENT',
  'VICE_PRESIDENT',
  'SECRETARY',
  'TREASURER',
  'AUDITOR',
  'PRO',
  'OTHER_OFFICER',
];

const OFFICER_TIER_CODES = [
  'PRESIDENT',
  'VICE_PRESIDENT',
  'SECRETARY',
  'TREASURER',
  'AUDITOR',
  'PRO',
  'OTHER_OFFICER',
];

const ALL_PERMISSION_KEYS = [
  'manageOfficerHierarchy',
  'manageRolePermissions',
  'editOrgProfile',
  'editOrgContact',
  'manageOrgSettings',
  'requestGovernanceChanges',
  'reviewApplications',
  'enrollOfficers',
  'draftEvents',
  'submitEvents',
  'deleteEvents',
  'editEventBudget',
  'manageAttendanceSession',
  'recordAttendance',
  'exportAttendance',
  'uploadSecretariatDocs',
  'uploadFinancialDocs',
  'submitReports',
  'manageAnnouncements',
  'reviewEvents',
  'reviewDocuments',
];

// Permissions that represent President-level actions & responsibilities
// and can be granted to (or revoked from) specific tier-based roles by the President.
const PRESIDENTIAL_DELEGABLE_PERMISSIONS = [
  'manageOfficerHierarchy',
  'editOrgProfile',
  'editOrgContact',
  'manageOrgSettings',
  'requestGovernanceChanges',
  'reviewApplications',
  'enrollOfficers',
  'draftEvents',
  'submitEvents',
  'deleteEvents',
  'editEventBudget',
  'manageAttendanceSession',
  'recordAttendance',
  'exportAttendance',
  'uploadSecretariatDocs',
  'uploadFinancialDocs',
  'submitReports',
  'manageAnnouncements',
];

// Core executive permissions preserved on the President seat so the President
// cannot be locked out of organization governance or RBAC administration.
const PRESIDENT_LOCKED_PERMISSIONS = [
  'manageOfficerHierarchy',
  'manageRolePermissions',
  'editOrgProfile',
  'manageOrgSettings',
  'requestGovernanceChanges',
  'reviewApplications',
  'draftEvents',
  'submitEvents',
];

const PERMISSION_CATALOG = [
  {
    key: 'manageOfficerHierarchy',
    label: 'Manage Officer Hierarchy',
    group: 'Governance & Organization',
    description: 'Assign, promote, reassign, demote, or remove organization officers and committees.',
  },
  {
    key: 'manageRolePermissions',
    label: 'Configure RBAC Permissions',
    group: 'Governance & Organization',
    description: 'Grant, restrict, or revoke role-based permissions and Presidential delegation.',
  },
  {
    key: 'editOrgProfile',
    label: 'Edit Organization Profile & Logo',
    group: 'Governance & Organization',
    description: 'Edit organization name, acronym, category, mission, vision, eligibility, and logo.',
  },
  {
    key: 'editOrgContact',
    label: 'Edit Contact & Social Channels',
    group: 'Governance & Organization',
    description: 'Update official organization email, contact number, and public social links.',
  },
  {
    key: 'manageOrgSettings',
    label: 'Manage Organization Settings',
    group: 'Governance & Organization',
    description: 'Configure organization notification preferences and private access details.',
  },
  {
    key: 'requestGovernanceChanges',
    label: 'Submit Governance Requests',
    group: 'Governance & Organization',
    description: 'Submit faculty adviser change or organization deactivation requests to Student Affairs.',
  },
  {
    key: 'reviewApplications',
    label: 'Review Membership Applications',
    group: 'Membership & Onboarding',
    description: 'View, approve, or reject student membership and officer applications.',
  },
  {
    key: 'enrollOfficers',
    label: 'Direct Member / Officer Enrollment',
    group: 'Membership & Onboarding',
    description: 'Directly enroll students or officers into the organization roster.',
  },
  {
    key: 'draftEvents',
    label: 'Create & Edit Event Drafts',
    group: 'Events & Proposals',
    description: 'Create and edit draft or returned event proposals within the organization.',
  },
  {
    key: 'submitEvents',
    label: 'Submit Event Proposals',
    group: 'Events & Proposals',
    description: 'Formally submit or resubmit event proposals for faculty adviser review.',
  },
  {
    key: 'deleteEvents',
    label: 'Delete Event Proposals',
    group: 'Events & Proposals',
    description: 'Delete draft, returned, or cancelled event proposals.',
  },
  {
    key: 'editEventBudget',
    label: 'Edit Proposed Event Budgets',
    group: 'Events & Proposals',
    description: 'Update proposed financial budgets on draft and returned events.',
  },
  {
    key: 'manageAttendanceSession',
    label: 'Manage Attendance Sessions',
    group: 'Attendance & Turnout',
    description: 'Generate event attendance codes and pause or resume live check-in sessions.',
  },
  {
    key: 'recordAttendance',
    label: 'Record & Scan Attendance',
    group: 'Attendance & Turnout',
    description: 'Scan QR passes, record manual check-ins, and toggle attendee presence.',
  },
  {
    key: 'exportAttendance',
    label: 'Export Attendance Rosters',
    group: 'Attendance & Turnout',
    description: 'Export event attendance rosters as CSV sheets.',
  },
  {
    key: 'uploadSecretariatDocs',
    label: 'Upload Secretariat Documents',
    group: 'Documents & Communications',
    description: 'Upload and manage official compliance, constitution, and secretariat filings.',
  },
  {
    key: 'uploadFinancialDocs',
    label: 'Upload Financial Statements',
    group: 'Documents & Communications',
    description: 'Upload and manage financial statements and budget liquidation documents.',
  },
  {
    key: 'submitReports',
    label: 'Submit Accomplishment Reports',
    group: 'Documents & Communications',
    description: 'Submit official activity accomplishment and audit reports.',
  },
  {
    key: 'manageAnnouncements',
    label: 'Manage Announcements & Drafts',
    group: 'Documents & Communications',
    description: 'Create, draft, edit, publish, pin, archive, or delete organization announcements.',
  },
  {
    key: 'reviewEvents',
    label: 'Endorse / Review Event Proposals',
    group: 'Adviser Oversight',
    description: 'Endorse, return for revision, or reject organization event proposals (Faculty Adviser).',
    adviserScope: true,
  },
  {
    key: 'reviewDocuments',
    label: 'Review Documents & Reports',
    group: 'Adviser Oversight',
    description: 'Approve, verify, return, or reject compliance documents and accomplishment reports (Faculty Adviser).',
    adviserScope: true,
  },
];

function buildPermissionMap(overrides = {}) {
  const base = {};
  for (const key of ALL_PERMISSION_KEYS) {
    base[key] = Boolean(overrides[key]);
  }
  return base;
}

const POSITION_PERMISSIONS = {
  ADVISER: buildPermissionMap({
    manageOfficerHierarchy: true,
    manageRolePermissions: false,
    editOrgProfile: false,
    editOrgContact: false,
    manageOrgSettings: false,
    requestGovernanceChanges: false,
    reviewApplications: true,
    enrollOfficers: true,
    draftEvents: false,
    submitEvents: false,
    deleteEvents: false,
    editEventBudget: false,
    manageAttendanceSession: false,
    recordAttendance: false,
    exportAttendance: true,
    uploadSecretariatDocs: false,
    uploadFinancialDocs: false,
    submitReports: false,
    manageAnnouncements: false,
    reviewEvents: true,
    reviewDocuments: true,
  }),
  PRESIDENT: buildPermissionMap({
    manageOfficerHierarchy: true,
    manageRolePermissions: true,
    editOrgProfile: true,
    editOrgContact: true,
    manageOrgSettings: true,
    requestGovernanceChanges: true,
    reviewApplications: true,
    enrollOfficers: true,
    draftEvents: true,
    submitEvents: true,
    deleteEvents: true,
    editEventBudget: true,
    manageAttendanceSession: true,
    recordAttendance: true,
    exportAttendance: true,
    uploadSecretariatDocs: true,
    uploadFinancialDocs: true,
    submitReports: true,
    manageAnnouncements: true,
    reviewEvents: false,
    reviewDocuments: false,
  }),
  VICE_PRESIDENT: buildPermissionMap({
    manageOfficerHierarchy: false,
    manageRolePermissions: false,
    editOrgProfile: true,
    editOrgContact: true,
    manageOrgSettings: false,
    requestGovernanceChanges: false,
    reviewApplications: true,
    enrollOfficers: true,
    draftEvents: true,
    submitEvents: true,
    deleteEvents: true,
    editEventBudget: true,
    manageAttendanceSession: false,
    recordAttendance: false,
    exportAttendance: false,
    uploadSecretariatDocs: false,
    uploadFinancialDocs: false,
    submitReports: false,
    manageAnnouncements: true,
    reviewEvents: false,
    reviewDocuments: false,
  }),
  SECRETARY: buildPermissionMap({
    manageAttendanceSession: true,
    recordAttendance: true,
    exportAttendance: true,
    uploadSecretariatDocs: true,
  }),
  TREASURER: buildPermissionMap({
    editEventBudget: true,
    uploadFinancialDocs: true,
  }),
  AUDITOR: buildPermissionMap({
    exportAttendance: true,
    submitReports: true,
  }),
  PRO: buildPermissionMap({
    editOrgContact: true,
    manageAnnouncements: true,
  }),
  OTHER_OFFICER: buildPermissionMap({
    draftEvents: true,
    recordAttendance: true,
  }),
  MEMBER: buildPermissionMap({}),
};

const PERMISSION_META = {
  manageOfficerHierarchy: {
    action: 'manage officer hierarchy seats, roles, demotions, or removals',
    owners: 'President or an authorized officer/adviser',
  },
  manageRolePermissions: {
    action: 'configure role-based access control (RBAC) permissions',
    owners: 'President or Student Affairs Admin',
  },
  editOrgProfile: {
    action: 'edit the official organization profile, mission/vision, eligibility, or logo',
    owners: 'President, Vice President, or an authorized officer',
  },
  editOrgContact: {
    action: 'update organization contact details and social media channels',
    owners: 'President, Vice President, PIO, or an authorized officer',
  },
  manageOrgSettings: {
    action: 'change organization settings and notification preferences',
    owners: 'President or an authorized officer',
  },
  requestGovernanceChanges: {
    action: 'submit faculty adviser change or organization deactivation requests',
    owners: 'President or an authorized officer',
  },
  reviewApplications: {
    action: 'view, approve, or reject membership and officer applications',
    owners: 'President, Vice President, Faculty Adviser, or an authorized officer',
  },
  enrollOfficers: {
    action: 'directly enroll new members or officers into the organization',
    owners: 'President, Vice President, Faculty Adviser, or an authorized officer',
  },
  draftEvents: {
    action: 'create or edit draft event proposals',
    owners: 'President, Vice President, Committee Chairperson, or an authorized officer',
  },
  submitEvents: {
    action: 'submit event proposals for faculty adviser review',
    owners: 'President, Vice President, or an authorized officer',
  },
  deleteEvents: {
    action: 'delete event proposals',
    owners: 'President, Vice President, or an authorized officer',
  },
  editEventBudget: {
    action: 'update proposed event budgets',
    owners: 'President, Vice President, Treasurer, or an authorized officer',
  },
  manageAttendanceSession: {
    action: 'generate attendance codes or pause/resume attendance sessions',
    owners: 'President, Secretary, or an authorized officer',
  },
  recordAttendance: {
    action: 'record, scan, or toggle student event attendance',
    owners: 'President, Secretary, Committee Chairperson, or an authorized officer',
  },
  exportAttendance: {
    action: 'export attendance rosters',
    owners: 'President, Secretary, Auditor, Adviser, or an authorized officer',
  },
  uploadSecretariatDocs: {
    action: 'upload official secretariat and compliance documents',
    owners: 'President, Secretary, or an authorized officer',
  },
  uploadFinancialDocs: {
    action: 'upload or manage financial statements',
    owners: 'President, Treasurer, or an authorized officer',
  },
  submitReports: {
    action: 'submit accomplishment and audit reports',
    owners: 'President, Auditor, or an authorized officer',
  },
  manageAnnouncements: {
    action: 'create, draft, edit, publish, archive, or delete organization announcements',
    owners: 'President, Vice President, PIO, or an authorized officer',
  },
  reviewEvents: {
    action: 'endorse, return, or reject organization event proposals',
    owners: 'authorized Faculty Adviser or Student Affairs Admin',
  },
  reviewDocuments: {
    action: 'approve, verify, or reject organization compliance documents and reports',
    owners: 'authorized Faculty Adviser or Student Affairs Admin',
  },
};

function normalizePositionCode(raw) {
  const code = String(raw || '').trim().toUpperCase().replace(/[\s.-]+/g, '_');
  if (code === 'ADVISER' || code === 'FACULTY_ADVISER' || code === 'ORGANIZATION_ADVISER') {
    return 'ADVISER';
  }
  if (code === 'PIO' || code === 'PUBLIC_INFORMATION_OFFICER' || code === 'PUBLIC_RELATIONS_OFFICER') {
    return 'PRO';
  }
  if (POSITION_PERMISSIONS[code]) return code;
  if (code.includes('VICE') && code.includes('PRESIDENT')) return 'VICE_PRESIDENT';
  if (code.includes('PRESIDENT')) return 'PRESIDENT';
  if (code.includes('SECRETARY')) return 'SECRETARY';
  if (code.includes('TREASURER')) return 'TREASURER';
  if (code.includes('AUDITOR')) return 'AUDITOR';
  if (code.includes('MEMBER') && !code.includes('CHAIR')) return 'MEMBER';
  return 'OTHER_OFFICER';
}

function getPositionRank(code) {
  const normalized = normalizePositionCode(code);
  return POSITION_RANKS[normalized] !== undefined ? POSITION_RANKS[normalized] : 8;
}

function getPositionTitle(code) {
  return POSITION_TITLES[normalizePositionCode(code)] || 'Regular Member';
}

function sanitizePermissionOverrides(rawPermissions = {}, roleCode = null) {
  const clean = {};
  if (!rawPermissions || typeof rawPermissions !== 'object') return clean;
  for (const key of ALL_PERMISSION_KEYS) {
    if (typeof rawPermissions[key] === 'boolean') {
      // Student officer roles cannot be granted Adviser-only institutional review rights
      if (roleCode && roleCode !== 'ADVISER' && (key === 'reviewEvents' || key === 'reviewDocuments')) {
        continue;
      }
      clean[key] = rawPermissions[key];
    }
  }
  return clean;
}

function computeEffectivePermissions(roleCode, overrideRow = null) {
  const normalizedRole = normalizePositionCode(roleCode);
  const defaults = { ...(POSITION_PERMISSIONS[normalizedRole] || POSITION_PERMISSIONS.MEMBER) };

  if (normalizedRole === 'MEMBER') {
    return {
      permissions: buildPermissionMap({}),
      presidentialGrant: false,
      overrides: {},
    };
  }

  const presidentialGrant = Boolean(overrideRow?.presidential_grant);
  const effective = { ...defaults };

  if (presidentialGrant) {
    for (const key of PRESIDENTIAL_DELEGABLE_PERMISSIONS) {
      effective[key] = true;
    }
  }

  const savedOverrides = sanitizePermissionOverrides(overrideRow?.permissions || {}, normalizedRole);
  for (const [key, val] of Object.entries(savedOverrides)) {
    effective[key] = val;
  }

  // President always retains core executive & RBAC authority
  if (normalizedRole === 'PRESIDENT') {
    for (const key of PRESIDENT_LOCKED_PERMISSIONS) {
      effective[key] = true;
    }
  }

  return {
    permissions: effective,
    presidentialGrant,
    overrides: savedOverrides,
  };
}

async function loadOrganizationRoleOverrides(organizationId, queryable = db) {
  const safeOrgId = resolvePositiveInt(organizationId);
  if (!safeOrgId) return new Map();

  try {
    const res = await queryable.query(
      `SELECT orp.id,
              orp.organization_id,
              orp.role_code,
              orp.permissions,
              orp.presidential_grant,
              orp.updated_by,
              orp.updated_at,
              CASE WHEN u.id IS NOT NULL
                   THEN (u.last_name || ', ' || u.first_name || COALESCE(' ' || u.suffix, ''))
                   ELSE NULL
              END AS updated_by_name
         FROM organization_role_permissions orp
    LEFT JOIN users u ON u.id = orp.updated_by
        WHERE orp.organization_id = $1`,
      [safeOrgId]
    );
    const map = new Map();
    for (const row of res.rows || []) {
      map.set(normalizePositionCode(row.role_code), row);
    }
    return map;
  } catch (err) {
    // Graceful fallback if table has not yet been created in an older environment or unit-test mock
    if (err && (err.code === '42P01' || err.code === '42703')) {
      return new Map();
    }
    throw err;
  }
}

async function resolveEffectiveRolePermissions(organizationId, roleCode, queryable = db) {
  const normalizedRole = normalizePositionCode(roleCode);
  if (normalizedRole === 'MEMBER') {
    return computeEffectivePermissions('MEMBER', null);
  }
  const overridesMap = await loadOrganizationRoleOverrides(organizationId, queryable);
  const overrideRow = overridesMap.get(normalizedRole) || null;
  return computeEffectivePermissions(normalizedRole, overrideRow);
}

async function getOrganizationRbacMatrix(organizationId, queryable = db) {
  const safeOrgId = resolvePositiveInt(organizationId);
  const overridesMap = await loadOrganizationRoleOverrides(safeOrgId, queryable);

  const roles = CONFIGURABLE_ROLE_CODES.map((roleCode) => {
    const row = overridesMap.get(roleCode) || null;
    const computed = computeEffectivePermissions(roleCode, row);
    const defaults = POSITION_PERMISSIONS[roleCode] || POSITION_PERMISSIONS.MEMBER;
    const isCustomized = Boolean(
      computed.presidentialGrant ||
      ALL_PERMISSION_KEYS.some((k) => computed.permissions[k] !== defaults[k])
    );
    return {
      roleCode,
      title: POSITION_TITLES[roleCode],
      rank: POSITION_RANKS[roleCode],
      isAdviser: roleCode === 'ADVISER',
      isPresident: roleCode === 'PRESIDENT',
      defaultPermissions: defaults,
      effectivePermissions: computed.permissions,
      overrides: computed.overrides,
      presidentialGrant: computed.presidentialGrant,
      isCustomized,
      updatedAt: row?.updated_at || null,
      updatedBy: row?.updated_by || null,
      updatedByName: row?.updated_by_name || null,
    };
  });

  return {
    organizationId: safeOrgId,
    roles,
    permissionCatalog: PERMISSION_CATALOG,
    presidentialDelegablePermissions: PRESIDENTIAL_DELEGABLE_PERMISSIONS,
    presidentLockedPermissions: PRESIDENT_LOCKED_PERMISSIONS,
  };
}

function classifyDocumentPermission({ rawType, docType, hasAccomplishmentFields = false }) {
  if (hasAccomplishmentFields) return 'submitReports';

  const rawUpper = String(rawType || '').trim().toUpperCase();
  const normalizedUpper = String(docType || '').trim().toUpperCase();

  if (
    normalizedUpper === 'FINANCIAL' ||
    rawUpper.includes('FINANCIAL') ||
    rawUpper.includes('BUDGET') ||
    rawUpper.includes('LIQUIDATION')
  ) {
    return 'uploadFinancialDocs';
  }

  if (
    rawUpper === 'REPORT' ||
    rawUpper.includes('ACCOMPLISHMENT') ||
    rawUpper.includes('AUDIT') ||
    (!rawUpper && normalizedUpper === 'REPORT')
  ) {
    return 'submitReports';
  }

  return 'uploadSecretariatDocs';
}

function extractActorUserId(req) {
  return resolvePositiveInt(req?.auth?.userId);
}

async function resolveActorContext(actorUserId, organizationId, queryable = db) {
  const safeUserId = resolvePositiveInt(actorUserId);
  if (!safeUserId) return null;

  const userRes = await queryable.query(
    `SELECT u.id, u.role, u.status, u.email,
            a.id AS adviser_id, COALESCE(a.is_coordinator, false) AS is_coordinator,
            s.id AS student_id
       FROM users u
  LEFT JOIN advisers a ON a.user_id = u.id
  LEFT JOIN students s ON s.user_id = u.id
      WHERE u.id = $1
      LIMIT 1`,
    [safeUserId]
  );

  if (userRes.rows.length === 0) return null;
  const user = userRes.rows[0];
  if (user.status !== 'ACTIVE') {
    return { user, inactive: true };
  }

  const orgId = resolvePositiveInt(organizationId);
  let isAssignedAdviser = false;
  let membership = null;

  if (user.adviser_id && orgId) {
    const advRes = await queryable.query(
      `SELECT id FROM organization_advisers
        WHERE adviser_id = $1 AND organization_id = $2 AND ended_at IS NULL
        LIMIT 1`,
      [user.adviser_id, orgId]
    );
    isAssignedAdviser = advRes.rows.length > 0;
  }

  if (user.student_id && orgId) {
    const memRes = await queryable.query(
      `SELECT id, organization_id, student_id, position, custom_title, committee, status
         FROM organization_members
        WHERE student_id = $1 AND organization_id = $2 AND status = 'ACTIVE'
        LIMIT 1`,
      [user.student_id, orgId]
    );
    membership = memRes.rows[0] || null;
  }

  const isAdmin = user.role === 'ADMIN' || Boolean(user.is_coordinator);
  const isAdviser = user.role === 'ADVISER';
  const positionCode = membership ? normalizePositionCode(membership.position) : null;
  const effectiveRoleCode = isAdmin
    ? 'ADMIN'
    : (isAdviser && isAssignedAdviser)
      ? 'ADVISER'
      : positionCode;

  let effectivePermissions = buildPermissionMap({});
  let presidentialGrant = false;

  if (isAdmin) {
    effectivePermissions = Object.fromEntries(ALL_PERMISSION_KEYS.map((k) => [k, true]));
    presidentialGrant = true;
  } else if (orgId && effectiveRoleCode && effectiveRoleCode !== 'MEMBER') {
    const resolved = await resolveEffectiveRolePermissions(orgId, effectiveRoleCode, queryable);
    effectivePermissions = resolved.permissions;
    presidentialGrant = resolved.presidentialGrant;
  }

  return {
    user,
    inactive: false,
    isAdmin,
    isCoordinator: Boolean(user.is_coordinator),
    isAdviser,
    isAssignedAdviser,
    membership,
    positionCode,
    effectiveRoleCode,
    effectivePermissions,
    presidentialGrant,
  };
}

/**
 * Verifies whether the acting user holds the required RBAC permission
 * for `organizationId` (evaluating Global Admin, configured Adviser permissions,
 * and configured Officer hierarchy permissions including Presidential delegation).
 */
async function requireOfficerPermission({
  actorUserId,
  organizationId,
  permission,
  allowAdviser = true,
  targetAssignPosition = null,
  targetMember = null,
  queryable = db,
}) {
  const safeOrgId = resolvePositiveInt(organizationId);
  const actor = await resolveActorContext(actorUserId, safeOrgId, queryable);

  if (!actor) {
    return {
      allowed: false,
      status: 403,
      error: 'Valid signed-in user identity is required to verify organization permissions.',
    };
  }

  if (actor.inactive) {
    return {
      allowed: false,
      status: 403,
      error: 'Your account is not active and cannot perform organization actions.',
    };
  }

  if (actor.isAdmin) {
    return { allowed: true, actor, via: 'ADMIN' };
  }

  // Evaluate assigned Faculty Adviser against their configured RBAC permissions
  if (actor.isAdviser) {
    if (!actor.isAssignedAdviser) {
      return {
        allowed: false,
        status: 403,
        error: 'You are not the assigned Faculty Adviser for this organization.',
      };
    }
    if (!allowAdviser || !actor.effectivePermissions?.[permission]) {
      const meta = PERMISSION_META[permission] || { action: 'perform this action', owners: 'authorized officers or advisers' };
      return {
        allowed: false,
        status: 403,
        error: `Action restricted: Your Faculty Adviser role does not currently have permission to ${meta.action} for this organization.`,
      };
    }
    return { allowed: true, actor, via: 'ADVISER' };
  }

  // Must hold an active officer position (not regular MEMBER)
  if (!actor.membership || !actor.positionCode || actor.positionCode === 'MEMBER') {
    return {
      allowed: false,
      status: 403,
      error: 'You must hold an active officer position in this organization to perform this action.',
    };
  }

  const perms = actor.effectivePermissions || POSITION_PERMISSIONS.MEMBER;
  const actorTitle = getPositionTitle(actor.positionCode);

  if (!perms[permission]) {
    const meta = PERMISSION_META[permission] || { action: 'perform this action', owners: 'authorized officers' };
    return {
      allowed: false,
      status: 403,
      error: `Action restricted: You do not have RBAC permission to ${meta.action}. Authorized roles: ${meta.owners}. Your current role is ${actorTitle}.`,
    };
  }

  const actorRank = getPositionRank(actor.positionCode);
  const hasPresidentialScope = actor.positionCode === 'PRESIDENT' || Boolean(actor.presidentialGrant);

  if (targetAssignPosition) {
    const assignCode = normalizePositionCode(targetAssignPosition);
    const assignRank = getPositionRank(assignCode);

    if (assignCode === 'ADVISER') {
      return {
        allowed: false,
        status: 403,
        error: 'Faculty Adviser assignments are managed by Student Affairs Administration.',
      };
    }

    if (assignCode === 'PRESIDENT' && actor.positionCode !== 'PRESIDENT') {
      return {
        allowed: false,
        status: 403,
        error: 'Hierarchy restriction: Only the current President or Student Affairs Admin can assign or transfer the President seat.',
      };
    }

    // Without President seat or Presidential delegation, officers can only assign ranks strictly below themselves
    if (!hasPresidentialScope && assignRank <= actorRank) {
      return {
        allowed: false,
        status: 403,
        error: `Hierarchy restriction: As ${actorTitle}, you can only assign positions below your rank (cannot assign ${getPositionTitle(assignCode)}).`,
      };
    }
  }

  if (targetMember && permission === 'manageOfficerHierarchy') {
    const isSelf = Number(targetMember.student_id) === Number(actor.user.student_id);
    const targetCode = normalizePositionCode(targetMember.position);
    const targetRank = getPositionRank(targetCode);

    if (isSelf && targetCode === 'PRESIDENT') {
      return {
        allowed: false,
        status: 403,
        error: 'To step down as President, transfer the President seat to another active officer first.',
      };
    }

    if (targetCode === 'PRESIDENT' && actor.positionCode !== 'PRESIDENT') {
      return {
        allowed: false,
        status: 403,
        error: 'Hierarchy restriction: Only the President or Student Affairs Admin can modify the President seat.',
      };
    }

    if (!hasPresidentialScope && targetRank <= actorRank) {
      return {
        allowed: false,
        status: 403,
        error: `Hierarchy restriction: As ${actorTitle}, you cannot modify an officer of equal or higher rank (${getPositionTitle(targetCode)}).`,
      };
    }
  }

  return { allowed: true, actor, via: actor.positionCode };
}

module.exports = {
  POSITION_RANKS,
  POSITION_TITLES,
  CONFIGURABLE_ROLE_CODES,
  OFFICER_TIER_CODES,
  ALL_PERMISSION_KEYS,
  PRESIDENTIAL_DELEGABLE_PERMISSIONS,
  PRESIDENT_LOCKED_PERMISSIONS,
  PERMISSION_CATALOG,
  POSITION_PERMISSIONS,
  PERMISSION_META,
  normalizePositionCode,
  getPositionRank,
  getPositionTitle,
  sanitizePermissionOverrides,
  computeEffectivePermissions,
  loadOrganizationRoleOverrides,
  resolveEffectiveRolePermissions,
  getOrganizationRbacMatrix,
  classifyDocumentPermission,
  extractActorUserId,
  resolveActorContext,
  requireOfficerPermission,
};
