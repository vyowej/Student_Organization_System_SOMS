const db = require('./db');
const { resolvePositiveInt } = require('./utils');

const POSITION_RANKS = {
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
  PRESIDENT: 'President',
  VICE_PRESIDENT: 'Vice President',
  SECRETARY: 'Secretary',
  TREASURER: 'Treasurer',
  AUDITOR: 'Auditor',
  PRO: 'Public Information Officer (PIO)',
  OTHER_OFFICER: 'Committee Chairperson',
  MEMBER: 'Committee Member',
};

const POSITION_PERMISSIONS = {
  PRESIDENT: {
    manageOfficerHierarchy: true,
    editOrgProfile: true,
    editOrgContact: false,
    manageOrgSettings: true,
    requestGovernanceChanges: true,
    reviewApplications: false,
    enrollOfficers: false,
    draftEvents: false,
    submitEvents: false,
    deleteEvents: false,
    editEventBudget: false,
    manageAttendanceSession: false,
    recordAttendance: false,
    exportAttendance: false,
    uploadSecretariatDocs: false,
    uploadFinancialDocs: false,
    submitReports: false,
    manageAnnouncements: false,
  },
  VICE_PRESIDENT: {
    manageOfficerHierarchy: false,
    editOrgProfile: false,
    editOrgContact: false,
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
    manageAnnouncements: false,
  },
  SECRETARY: {
    manageOfficerHierarchy: false,
    editOrgProfile: false,
    editOrgContact: false,
    manageOrgSettings: false,
    requestGovernanceChanges: false,
    reviewApplications: false,
    enrollOfficers: false,
    draftEvents: false,
    submitEvents: false,
    deleteEvents: false,
    editEventBudget: false,
    manageAttendanceSession: true,
    recordAttendance: true,
    exportAttendance: true,
    uploadSecretariatDocs: true,
    uploadFinancialDocs: false,
    submitReports: false,
    manageAnnouncements: false,
  },
  TREASURER: {
    manageOfficerHierarchy: false,
    editOrgProfile: false,
    editOrgContact: false,
    manageOrgSettings: false,
    requestGovernanceChanges: false,
    reviewApplications: false,
    enrollOfficers: false,
    draftEvents: false,
    submitEvents: false,
    deleteEvents: false,
    editEventBudget: true,
    manageAttendanceSession: false,
    recordAttendance: false,
    exportAttendance: false,
    uploadSecretariatDocs: false,
    uploadFinancialDocs: true,
    submitReports: false,
    manageAnnouncements: false,
  },
  AUDITOR: {
    manageOfficerHierarchy: false,
    editOrgProfile: false,
    editOrgContact: false,
    manageOrgSettings: false,
    requestGovernanceChanges: false,
    reviewApplications: false,
    enrollOfficers: false,
    draftEvents: false,
    submitEvents: false,
    deleteEvents: false,
    editEventBudget: false,
    manageAttendanceSession: false,
    recordAttendance: false,
    exportAttendance: true,
    uploadSecretariatDocs: false,
    uploadFinancialDocs: false,
    submitReports: true,
    manageAnnouncements: false,
  },
  PRO: {
    manageOfficerHierarchy: false,
    editOrgProfile: false,
    editOrgContact: true,
    manageOrgSettings: false,
    requestGovernanceChanges: false,
    reviewApplications: false,
    enrollOfficers: false,
    draftEvents: false,
    submitEvents: false,
    deleteEvents: false,
    editEventBudget: false,
    manageAttendanceSession: false,
    recordAttendance: false,
    exportAttendance: false,
    uploadSecretariatDocs: false,
    uploadFinancialDocs: false,
    submitReports: false,
    manageAnnouncements: true,
  },
  OTHER_OFFICER: {
    manageOfficerHierarchy: false,
    editOrgProfile: false,
    editOrgContact: false,
    manageOrgSettings: false,
    requestGovernanceChanges: false,
    reviewApplications: false,
    enrollOfficers: false,
    draftEvents: true,
    submitEvents: false,
    deleteEvents: false,
    editEventBudget: false,
    manageAttendanceSession: false,
    recordAttendance: true,
    exportAttendance: false,
    uploadSecretariatDocs: false,
    uploadFinancialDocs: false,
    submitReports: false,
    manageAnnouncements: false,
  },
  MEMBER: {
    manageOfficerHierarchy: false,
    editOrgProfile: false,
    editOrgContact: false,
    manageOrgSettings: false,
    requestGovernanceChanges: false,
    reviewApplications: false,
    enrollOfficers: false,
    draftEvents: false,
    submitEvents: false,
    deleteEvents: false,
    editEventBudget: false,
    manageAttendanceSession: false,
    recordAttendance: false,
    exportAttendance: false,
    uploadSecretariatDocs: false,
    uploadFinancialDocs: false,
    submitReports: false,
    manageAnnouncements: false,
  },
};

const PERMISSION_META = {
  manageOfficerHierarchy: {
    action: 'manage officer hierarchy seats, roles, demotions, or removals',
    owners: 'President',
  },
  editOrgProfile: {
    action: 'edit the official organization profile, mission/vision, eligibility, or logo',
    owners: 'President',
  },
  editOrgContact: {
    action: 'update organization contact details and social media channels',
    owners: 'Public Information Officer (PIO)',
  },
  manageOrgSettings: {
    action: 'change organization notification preferences',
    owners: 'President',
  },
  requestGovernanceChanges: {
    action: 'submit faculty adviser change or organization deactivation requests',
    owners: 'President',
  },
  reviewApplications: {
    action: 'approve or reject officer membership applications',
    owners: 'Vice President',
  },
  enrollOfficers: {
    action: 'directly enroll new officers into the organization',
    owners: 'Vice President',
  },
  draftEvents: {
    action: 'create or edit draft event proposals',
    owners: 'Vice President or Committee Chairperson',
  },
  submitEvents: {
    action: 'submit event proposals for faculty adviser review',
    owners: 'Vice President',
  },
  deleteEvents: {
    action: 'delete event proposals',
    owners: 'Vice President',
  },
  editEventBudget: {
    action: 'update proposed event budgets',
    owners: 'Treasurer or Vice President',
  },
  manageAttendanceSession: {
    action: 'generate attendance codes or pause/resume attendance sessions',
    owners: 'Secretary',
  },
  recordAttendance: {
    action: 'record, scan, or toggle student event attendance',
    owners: 'Secretary or Committee Chairperson',
  },
  exportAttendance: {
    action: 'export attendance rosters',
    owners: 'Secretary or Auditor',
  },
  uploadSecretariatDocs: {
    action: 'upload official secretariat and compliance documents',
    owners: 'Secretary',
  },
  uploadFinancialDocs: {
    action: 'upload or manage financial statements',
    owners: 'Treasurer',
  },
  submitReports: {
    action: 'submit accomplishment and audit reports',
    owners: 'Auditor',
  },
  manageAnnouncements: {
    action: 'create, edit, publish, archive, or delete organization announcements',
    owners: 'Public Information Officer (PIO)',
  },
};

function normalizePositionCode(raw) {
  const code = String(raw || '').trim().toUpperCase().replace(/[\s.-]+/g, '_');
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
  return POSITION_RANKS[normalizePositionCode(code)] || 8;
}

function getPositionTitle(code) {
  return POSITION_TITLES[normalizePositionCode(code)] || 'Committee Member';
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

function extractActorUserId(req, extraCandidates = []) {
  const body = req?.body || {};
  const query = req?.query || {};
  const headers = req?.headers || {};
  const candidates = [
    ...extraCandidates,
    body.actor_user_id,
    body.actorUserId,
    body.updated_by,
    body.reviewed_by,
    body.recorded_by,
    body.uploaded_by,
    body.requested_by,
    body.removed_by,
    body.enrolled_by,
    body.added_by,
    body.created_by,
    body.approved_by,
    body.user_id,
    body.userId,
    query.actor_user_id,
    query.user_id,
    headers['x-actor-user-id'],
    headers['x-user-id'],
  ];

  for (const candidate of candidates) {
    const id = resolvePositiveInt(candidate);
    if (id) return id;
  }
  return null;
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

  return {
    user,
    inactive: false,
    isAdmin: user.role === 'ADMIN',
    isCoordinator: Boolean(
      user.is_coordinator ||
      String(user.email || '').trim().toLowerCase() === 'marjorie.rojas@wmsu.edu.ph'
    ),
    isAdviser: user.role === 'ADVISER',
    isAssignedAdviser,
    membership,
    positionCode: membership ? normalizePositionCode(membership.position) : null,
  };
}

/**
 * Verifies whether the acting user holds the required officer position permission
 * for `organizationId`, while preserving Global Admin and permitted Adviser workflows.
 */
async function requireOfficerPermission({
  actorUserId,
  organizationId,
  permission,
  allowAdviser = false,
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
      error: 'Valid signed-in user identity is required to verify officer position permissions.',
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

  if (allowAdviser && actor.isAdviser && (actor.isAssignedAdviser || actor.isCoordinator)) {
    return { allowed: true, actor, via: 'ADVISER' };
  }

  if (!actor.membership || !actor.positionCode) {
    return {
      allowed: false,
      status: 403,
      error: 'You must hold an active officer position in this organization to perform this action.',
    };
  }

  const perms = POSITION_PERMISSIONS[actor.positionCode] || POSITION_PERMISSIONS.MEMBER;
  const actorTitle = getPositionTitle(actor.positionCode);

  if (!perms[permission]) {
    const meta = PERMISSION_META[permission] || { action: 'perform this action', owners: 'authorized officers' };
    return {
      allowed: false,
      status: 403,
      error: `Action restricted: Only the ${meta.owners} can ${meta.action}. Your current position is ${actorTitle}.`,
    };
  }

  // Enforce hierarchy rank safeguards on officer onboarding and seat assignments
  const actorRank = getPositionRank(actor.positionCode);

  if (targetAssignPosition) {
    const assignCode = normalizePositionCode(targetAssignPosition);
    const assignRank = getPositionRank(assignCode);
    // Vice President onboarding can only assign Ranks 3–8 (below VP)
    if (actor.positionCode !== 'PRESIDENT' && assignRank <= actorRank) {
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

    if (actor.positionCode !== 'PRESIDENT' && targetRank <= actorRank) {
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
  POSITION_PERMISSIONS,
  PERMISSION_META,
  normalizePositionCode,
  getPositionRank,
  getPositionTitle,
  classifyDocumentPermission,
  extractActorUserId,
  resolveActorContext,
  requireOfficerPermission,
};
