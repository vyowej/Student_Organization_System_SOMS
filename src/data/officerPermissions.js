/**
 * Officer & Adviser Role-Based Access Control (RBAC) Engine (`src/data/officerPermissions.js`)
 *
 * Mirrors `backend/officerPermissions.js` on the client:
 *   - Supports Faculty Adviser (Tier 0) + Officer Hierarchy Ranks 1–7 + Regular Member (Rank 8)
 *   - Evaluates live per-organization RBAC overrides & Presidential delegation from `/api/rbac`
 *   - Drives dynamic Officer Navigation Bar, Sidebar filtering, route guards, and action buttons
 */
import {
  ADVISER_HIERARCHY_ENTRY,
  OFFICER_HIERARCHY,
  getHierarchyEntry,
} from './officerHierarchy.js'

export const SECRETARIAT_DOCUMENT_TYPES = [
  'Constitution & By-Laws',
  'Accreditation Document',
  'Officer Roster',
  'Event Proposal',
  'Safety Plan',
  'Other',
]

export const FINANCIAL_DOCUMENT_TYPES = ['Financial Statement']

export const AUDIT_DOCUMENT_TYPES = ['Accomplishment Report']

export const ALL_DOCUMENT_TYPES = [
  ...SECRETARIAT_DOCUMENT_TYPES.slice(0, 5),
  ...FINANCIAL_DOCUMENT_TYPES,
  ...AUDIT_DOCUMENT_TYPES,
  'Other',
]

export const PERMISSION_CATALOG = [
  {
    key: 'manageOfficerHierarchy',
    label: 'Manage Officer Hierarchy',
    group: 'Governance & Organization',
    description: 'Assign, edit, promote, demote, and remove officers and members.',
  },
  {
    key: 'manageRolePermissions',
    label: 'Manage Role Permissions',
    group: 'Governance & Organization',
    description: 'Grant, restrict, or revoke role-based permissions and Presidential delegation.',
  },
  {
    key: 'editOrgProfile',
    label: 'Edit Organization Profile',
    group: 'Governance & Organization',
    description: 'Update organization details, mission, vision, logo, and eligibility.',
  },
  {
    key: 'editOrgContact',
    label: 'Edit Contact & Social Channels',
    group: 'Governance & Organization',
    description: 'Update official email, contact number, and social media links.',
  },
  {
    key: 'manageOrgSettings',
    label: 'Manage Organization Settings',
    group: 'Governance & Organization',
    description: 'Configure notification preferences and private organization access settings.',
  },
  {
    key: 'requestGovernanceChanges',
    label: 'Submit Governance Requests',
    group: 'Governance & Organization',
    description: 'Request faculty adviser changes or organization deactivation.',
  },
  {
    key: 'reviewApplications',
    label: 'Review Membership & Officer Applications',
    group: 'Membership & Onboarding',
    description: 'View, approve, and reject incoming student member and officer applications.',
  },
  {
    key: 'enrollOfficers',
    label: 'Direct Member & Officer Enrollment',
    group: 'Membership & Onboarding',
    description: 'Directly enroll eligible students as regular members or officers.',
  },
  {
    key: 'draftEvents',
    label: 'Create & Edit Event Drafts',
    group: 'Events & Proposals',
    description: 'Create and edit draft event proposals.',
  },
  {
    key: 'submitEvents',
    label: 'Submit Event Proposals',
    group: 'Events & Proposals',
    description: 'Submit event proposals for Faculty Adviser review.',
  },
  {
    key: 'deleteEvents',
    label: 'Delete Event Proposals',
    group: 'Events & Proposals',
    description: 'Delete draft, returned, or cancelled event proposals.',
  },
  {
    key: 'editEventBudget',
    label: 'Edit Event Budgets',
    group: 'Events & Proposals',
    description: 'Set or revise proposed budgets on draft and returned events.',
  },
  {
    key: 'manageAttendanceSession',
    label: 'Manage Attendance Sessions',
    group: 'Attendance & Turnout',
    description: 'Generate attendance codes and open or close check-in sessions.',
  },
  {
    key: 'recordAttendance',
    label: 'Record Student Attendance',
    group: 'Attendance & Turnout',
    description: 'Scan QR passes, record manual check-ins, and toggle attendance status.',
  },
  {
    key: 'exportAttendance',
    label: 'Export Attendance Rosters',
    group: 'Attendance & Turnout',
    description: 'Export CSV attendance rosters and turnout summaries.',
  },
  {
    key: 'uploadSecretariatDocs',
    label: 'Upload Secretariat & Compliance Docs',
    group: 'Documents & Communications',
    description: 'Upload constitutions, accreditation forms, rosters, and compliance files.',
  },
  {
    key: 'uploadFinancialDocs',
    label: 'Upload Financial Statements',
    group: 'Documents & Communications',
    description: 'Upload financial statements and liquidation reports.',
  },
  {
    key: 'submitReports',
    label: 'Submit Accomplishment & Audit Reports',
    group: 'Documents & Communications',
    description: 'File accomplishment reports and compliance audit submissions.',
  },
  {
    key: 'manageAnnouncements',
    label: 'Create, Draft & Publish Announcements',
    group: 'Documents & Communications',
    description: 'Draft, publish, edit, pin, archive, and delete announcements.',
  },
  {
    key: 'reviewEvents',
    label: 'Endorse / Return Event Proposals',
    group: 'Adviser Oversight',
    adviserOnly: true,
    description: 'Endorse, return for revision, or reject organization event proposals.',
  },
  {
    key: 'reviewDocuments',
    label: 'Verify / Reject Documents & Reports',
    group: 'Adviser Oversight',
    adviserOnly: true,
    description: 'Approve, verify, or reject organization compliance documents and reports.',
  },
]

export const ALL_PERMISSION_KEYS = PERMISSION_CATALOG.map((item) => item.key)

export const PRESIDENTIAL_DELEGABLE_PERMISSIONS = [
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
]

export const PRESIDENT_LOCKED_PERMISSIONS = [
  'manageOfficerHierarchy',
  'manageRolePermissions',
  'editOrgProfile',
  'manageOrgSettings',
  'requestGovernanceChanges',
  'reviewApplications',
  'draftEvents',
  'submitEvents',
]

function buildPermissionMap(overrides = {}) {
  const base = {}
  for (const key of ALL_PERMISSION_KEYS) {
    base[key] = false
  }
  return { ...base, ...overrides }
}

export const OFFICER_POSITION_PROFILES = {
  ADVISER: {
    code: 'ADVISER',
    title: 'Faculty Adviser',
    shortLabel: 'Adviser',
    domain: 'Faculty Oversight, Endorsements & Advisory',
    summary:
      'Provides institutional oversight, endorses event proposals, verifies compliance documents, and exercises permissions configured under organization RBAC.',
    permissions: buildPermissionMap({
      manageOfficerHierarchy: true,
      reviewApplications: true,
      enrollOfficers: true,
      exportAttendance: true,
      reviewEvents: true,
      reviewDocuments: true,
    }),
  },
  PRESIDENT: {
    code: 'PRESIDENT',
    title: 'President',
    shortLabel: 'President',
    domain: 'Chief Executive Governance & Full Org Authority',
    summary:
      'Leads the organization with full executive authority to make changes, create drafts, manage the officer hierarchy, and delegate or revoke RBAC permissions across roles.',
    permissions: buildPermissionMap({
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
  },
  VICE_PRESIDENT: {
    code: 'VICE_PRESIDENT',
    title: 'Vice President',
    shortLabel: 'Vice President',
    domain: 'Deputy Executive, Operations & Drafts',
    summary:
      'Supports executive governance by making organization profile/contact changes, creating event and announcement drafts, and reviewing membership applications according to configured RBAC permissions.',
    permissions: buildPermissionMap({
      editOrgProfile: true,
      editOrgContact: true,
      reviewApplications: true,
      enrollOfficers: true,
      draftEvents: true,
      submitEvents: true,
      deleteEvents: true,
      editEventBudget: true,
      manageAnnouncements: true,
    }),
  },
  SECRETARY: {
    code: 'SECRETARY',
    title: 'Secretary',
    shortLabel: 'Secretary',
    domain: 'Secretariat, Compliance Documents & Attendance',
    summary:
      'Maintains official compliance filings, controls live attendance sessions, records participant check-ins, and exports attendance rosters.',
    permissions: buildPermissionMap({
      manageAttendanceSession: true,
      recordAttendance: true,
      exportAttendance: true,
      uploadSecretariatDocs: true,
    }),
  },
  TREASURER: {
    code: 'TREASURER',
    title: 'Treasurer',
    shortLabel: 'Treasurer',
    domain: 'Finance & Event Budgets',
    summary:
      'Handles official financial statement filings and reviews or updates proposed budgets on draft and returned event proposals.',
    permissions: buildPermissionMap({
      editEventBudget: true,
      uploadFinancialDocs: true,
    }),
  },
  AUDITOR: {
    code: 'AUDITOR',
    title: 'Auditor',
    shortLabel: 'Auditor',
    domain: 'Audit, Turnout Verification & Reporting',
    summary:
      'Audits event turnout via CSV exports, verifies organization records, and submits official Accomplishment & Audit Reports.',
    permissions: buildPermissionMap({
      exportAttendance: true,
      submitReports: true,
    }),
  },
  PRO: {
    code: 'PRO',
    title: 'Public Information Officer (PIO)',
    shortLabel: 'PIO',
    domain: 'Communications & Publicity',
    summary:
      'Manages official organization announcements, public notices, and external contact & social media channels.',
    permissions: buildPermissionMap({
      editOrgContact: true,
      manageAnnouncements: true,
    }),
  },
  OTHER_OFFICER: {
    code: 'OTHER_OFFICER',
    title: 'Committee Chairperson',
    shortLabel: 'Committee Chair',
    domain: 'Event Preparation & Check-In Desk',
    summary:
      'Prepares and updates draft event proposals and operates the on-site QR / manual attendance check-in desk.',
    permissions: buildPermissionMap({
      draftEvents: true,
      recordAttendance: true,
    }),
  },
  MEMBER: {
    code: 'MEMBER',
    title: 'Regular Member',
    shortLabel: 'Regular Member',
    domain: 'Regular Organization Member (Non-Officer)',
    summary:
      'Verified regular organization member without administrative officer privileges.',
    permissions: buildPermissionMap({}),
  },
}

const ADMIN_ALL_PERMISSIONS = Object.fromEntries(ALL_PERMISSION_KEYS.map((key) => [key, true]))

export const OFFICER_ROUTE_PERMISSIONS = {
  dashboard: [],
  organization: [],
  members: ['manageOfficerHierarchy', 'enrollOfficers', 'manageRolePermissions'],
  'membership-requests': ['reviewApplications'],
  events: ['draftEvents', 'submitEvents', 'deleteEvents', 'editEventBudget'],
  'events/create': ['draftEvents', 'submitEvents'],
  attendance: ['manageAttendanceSession', 'recordAttendance', 'exportAttendance'],
  announcements: ['manageAnnouncements'],
  documents: ['uploadSecretariatDocs', 'uploadFinancialDocs', 'submitReports'],
  reports: ['submitReports', 'exportAttendance'],
  settings: ['manageOrgSettings', 'requestGovernanceChanges', 'manageRolePermissions'],
}

function computeAllowedDocTypes(perms) {
  const types = new Set()
  if (perms.uploadSecretariatDocs) {
    SECRETARIAT_DOCUMENT_TYPES.forEach((t) => types.add(t))
  }
  if (perms.uploadFinancialDocs) {
    FINANCIAL_DOCUMENT_TYPES.forEach((t) => types.add(t))
  }
  if (perms.submitReports) {
    AUDIT_DOCUMENT_TYPES.forEach((t) => types.add(t))
  }
  return Array.from(types)
}

function deriveGrantedLabels(perms, roleCode, presidentialGrant = false) {
  if (roleCode === 'MEMBER') {
    return ['Regular Member — no administrative officer permissions assigned.']
  }
  const labels = []
  if (presidentialGrant && roleCode !== 'PRESIDENT' && roleCode !== 'ADMIN') {
    labels.push('Delegated President-Level Organization Authority')
  }
  for (const item of PERMISSION_CATALOG) {
    if (item.adviserOnly && roleCode !== 'ADVISER' && roleCode !== 'ADMIN') continue
    if (perms[item.key]) {
      labels.push(item.label)
    }
  }
  return labels.length > 0 ? labels : ['Read-only overview access (no write permissions configured).']
}

function lookupRbacRoleEntry(rbacByOrg, organizationId, roleCode) {
  if (!rbacByOrg || !organizationId) return null
  const matrix = rbacByOrg[String(organizationId)]
  if (!matrix || !Array.isArray(matrix.roles)) return null
  return matrix.roles.find((r) => r.roleCode === roleCode) || null
}

function mergeRolePermissions(roleCode, rbacRoleEntry = null) {
  const profile = OFFICER_POSITION_PROFILES[roleCode] || OFFICER_POSITION_PROFILES.MEMBER
  if (roleCode === 'MEMBER') {
    return {
      perms: buildPermissionMap({}),
      presidentialGrant: false,
      isCustomized: false,
    }
  }
  if (rbacRoleEntry?.effectivePermissions) {
    const merged = buildPermissionMap(rbacRoleEntry.effectivePermissions)
    if (roleCode === 'PRESIDENT') {
      for (const key of PRESIDENT_LOCKED_PERMISSIONS) {
        merged[key] = true
      }
    }
    return {
      perms: merged,
      presidentialGrant: Boolean(rbacRoleEntry.presidentialGrant),
      isCustomized: Boolean(rbacRoleEntry.isCustomized),
    }
  }
  return {
    perms: { ...profile.permissions },
    presidentialGrant: false,
    isCustomized: false,
  }
}

export function resolveActiveOfficerMembership(currentUser, organizationId, officerMembers = []) {
  if (!currentUser) return null
  const orgKey = organizationId ? String(organizationId) : String(currentUser.organizationId || '')
  const userIds = new Set(
    [currentUser.dbUserId, currentUser.id, currentUser.userId]
      .filter((val) => val !== undefined && val !== null && val !== '')
      .map((val) => String(val))
  )
  const studentRecordIds = new Set(
    [currentUser.studentRecordId, currentUser.studentDbId]
      .filter((val) => val !== undefined && val !== null && val !== '')
      .map((val) => String(val))
  )

  const liveMatch = (officerMembers || []).find((m) => {
    if (m.status !== 'ACTIVE') return false
    if (orgKey && String(m.organizationId) !== orgKey) return false
    if (m.userId && userIds.has(String(m.userId))) return true
    if (m.studentRecordId && studentRecordIds.has(String(m.studentRecordId))) return true
    if (currentUser.studentId && m.studentId && String(m.studentId) === String(currentUser.studentId)) return true
    return false
  })
  if (liveMatch) {
    const entry = getHierarchyEntry(liveMatch.rawPosition || liveMatch.position)
    return {
      code: entry.code,
      rank: entry.rank,
      title: entry.title,
      customTitle: liveMatch.customTitle || null,
      committee: liveMatch.committee || entry.defaultCommittee,
      tierLabel: entry.tierLabel,
      membershipId: liveMatch.id,
      studentRecordId: liveMatch.studentRecordId,
    }
  }

  const memberships = [
    ...(Array.isArray(currentUser.organizationRoles) ? currentUser.organizationRoles : []),
    ...(Array.isArray(currentUser.memberships) ? currentUser.memberships : []),
  ]
  const authMatch = memberships.find((m) => {
    if (m.status && m.status !== 'ACTIVE') return false
    const mOrgId = m.organizationId ?? m.organization_id
    return !orgKey || String(mOrgId) === orgKey
  })

  if (authMatch) {
    const rawCode = authMatch.rawPosition || authMatch.position
    const entry = getHierarchyEntry(rawCode)
    return {
      code: entry.code,
      rank: entry.rank,
      title: entry.title,
      customTitle: authMatch.customTitle || authMatch.custom_title || null,
      committee: authMatch.committee || entry.defaultCommittee,
      tierLabel: entry.tierLabel,
      membershipId: authMatch.id || null,
      studentRecordId: currentUser.studentRecordId || null,
    }
  }

  if (currentUser.position) {
    const entry = getHierarchyEntry(currentUser.position)
    return {
      code: entry.code,
      rank: entry.rank,
      title: entry.title,
      customTitle: currentUser.customTitle || null,
      committee: currentUser.committee || entry.defaultCommittee,
      tierLabel: entry.tierLabel,
      membershipId: null,
      studentRecordId: currentUser.studentRecordId || null,
    }
  }

  return null
}

export function getOfficerPermissions(currentUser, organizationId, officerMembers = [], rbacByOrg = {}) {
  const isGlobalAdmin = Boolean(currentUser?.isGlobalAdmin || currentUser?.role === 'ADMIN')

  if (isGlobalAdmin) {
    return {
      isAdminOverride: true,
      positionCode: 'ADMIN',
      rank: 0,
      positionTitle: 'Global Admin Override',
      displayTitle: 'Global Admin Override',
      shortLabel: 'Admin Override',
      tierLabel: 'Student Affairs Oversight',
      committee: 'Office of Student Affairs',
      domain: 'Full Administrative Access',
      summary:
        'Signed in as Global Admin in Officer View with full governance, RBAC configuration, and operational permissions across all modules.',
      presidentialGrant: true,
      isCustomized: false,
      can: {
        ...ADMIN_ALL_PERMISSIONS,
        uploadAnyDocuments: true,
        accessEventForm: true,
      },
      allowedDocTypes: ALL_DOCUMENT_TYPES,
      assignableRoles: OFFICER_HIERARCHY,
      grantedLabels: [
        'Full Access to All Officer Governance, Role Permissions & Operational Modules',
        'Assign Any Hierarchy Role (Ranks 1–8) & Manage Organization Settings',
        'Review Applications, Manage Events, Documents, Attendance, Announcements & Reports',
      ],
      delegatedNotes: [],
      membershipId: null,
    }
  }

  const membership = resolveActiveOfficerMembership(currentUser, organizationId, officerMembers)
  const code = membership?.code || 'MEMBER'
  const profile = OFFICER_POSITION_PROFILES[code] || OFFICER_POSITION_PROFILES.MEMBER
  const hierarchyEntry = getHierarchyEntry(code)
  const rbacEntry = lookupRbacRoleEntry(rbacByOrg, organizationId, code)
  const { perms, presidentialGrant, isCustomized } = mergeRolePermissions(code, rbacEntry)
  const allowedDocTypes = computeAllowedDocTypes(perms)
  const uploadAnyDocuments = Boolean(
    perms.uploadSecretariatDocs || perms.uploadFinancialDocs || perms.submitReports
  )

  const assignableRoles =
    code === 'PRESIDENT'
      ? OFFICER_HIERARCHY
      : presidentialGrant
        ? OFFICER_HIERARCHY.filter((role) => role.rank >= 2)
        : OFFICER_HIERARCHY.filter((role) => role.rank > hierarchyEntry.rank)

  return {
    isAdminOverride: false,
    positionCode: code,
    rank: hierarchyEntry.rank,
    positionTitle: profile.title,
    displayTitle: membership?.customTitle || profile.title,
    shortLabel: profile.shortLabel,
    tierLabel: hierarchyEntry.tierLabel,
    committee: membership?.committee || hierarchyEntry.defaultCommittee,
    domain: profile.domain,
    summary: profile.summary,
    presidentialGrant,
    isCustomized,
    can: {
      ...perms,
      uploadAnyDocuments,
      accessEventForm: Boolean(perms.draftEvents || perms.submitEvents),
    },
    allowedDocTypes,
    assignableRoles,
    grantedLabels: deriveGrantedLabels(perms, code, presidentialGrant),
    delegatedNotes: [],
    membershipId: membership?.membershipId || null,
  }
}

export function getAdviserPermissions(currentUser, organizationId, rbacByOrg = {}) {
  const isGlobalAdmin = Boolean(
    currentUser?.isGlobalAdmin || currentUser?.role === 'ADMIN' || currentUser?.isCoordinator
  )
  if (isGlobalAdmin) {
    return {
      isAdminOverride: true,
      roleCode: 'ADMIN',
      rank: 0,
      title: currentUser?.isCoordinator ? 'Student Affairs Coordinator' : 'Global Admin Override',
      tierLabel: 'Institutional Oversight',
      presidentialGrant: true,
      isCustomized: false,
      can: { ...ADMIN_ALL_PERMISSIONS, uploadAnyDocuments: true, accessEventForm: true },
      allowedDocTypes: ALL_DOCUMENT_TYPES,
      grantedLabels: ['Full Institutional & Advisory Oversight Across All Organizations'],
    }
  }

  const rbacEntry = lookupRbacRoleEntry(rbacByOrg, organizationId, 'ADVISER')
  const { perms, presidentialGrant, isCustomized } = mergeRolePermissions('ADVISER', rbacEntry)
  return {
    isAdminOverride: false,
    roleCode: 'ADVISER',
    rank: ADVISER_HIERARCHY_ENTRY.rank,
    title: ADVISER_HIERARCHY_ENTRY.title,
    tierLabel: ADVISER_HIERARCHY_ENTRY.tierLabel,
    presidentialGrant,
    isCustomized,
    can: {
      ...perms,
      uploadAnyDocuments: Boolean(
        perms.uploadSecretariatDocs || perms.uploadFinancialDocs || perms.submitReports
      ),
      accessEventForm: Boolean(perms.draftEvents || perms.submitEvents),
    },
    allowedDocTypes: computeAllowedDocTypes(perms),
    grantedLabels: deriveGrantedLabels(perms, 'ADVISER', presidentialGrant),
  }
}

export function canAccessOfficerRoute(officerPermissions, routePath) {
  if (!officerPermissions) return false
  if (officerPermissions.isAdminOverride) return true
  if (officerPermissions.positionCode === 'MEMBER') return false

  const normalized = String(routePath || '')
    .replace(/^\/officer\/?/, '')
    .replace(/^\/+|\/+$/g, '')
  const required = OFFICER_ROUTE_PERMISSIONS[normalized]
  if (!required || required.length === 0) return true
  return required.some((permKey) => Boolean(officerPermissions.can?.[permKey]))
}

export function getAuthorizedOfficerPages(officerPermissions, pages = []) {
  return (pages || []).filter((page) => {
    const required = Array.isArray(page.requiredPermissions)
      ? page.requiredPermissions
      : OFFICER_ROUTE_PERMISSIONS[page.path] || []
    if (officerPermissions?.isAdminOverride) return true
    if (officerPermissions?.positionCode === 'MEMBER') return false
    if (required.length === 0) return true
    return required.some((permKey) => Boolean(officerPermissions?.can?.[permKey]))
  })
}

export function canModifyTargetOfficer(officerPermissions, targetMember, currentUser) {
  if (!officerPermissions?.can?.manageOfficerHierarchy) return false
  if (!targetMember || targetMember.status !== 'ACTIVE') return false
  if (officerPermissions.isAdminOverride) return true

  const targetEntry = getHierarchyEntry(targetMember.rawPosition || targetMember.position)
  const isSelf =
    (currentUser?.studentRecordId && String(targetMember.studentRecordId) === String(currentUser.studentRecordId)) ||
    (currentUser?.dbUserId && String(targetMember.userId) === String(currentUser.dbUserId)) ||
    (currentUser?.id && String(targetMember.userId) === String(currentUser.id))

  if (isSelf && targetEntry.code === 'PRESIDENT') return false
  if (officerPermissions.positionCode === 'PRESIDENT') return true
  if (targetEntry.code === 'PRESIDENT') return false
  if (officerPermissions.presidentialGrant) return true
  return targetEntry.rank > officerPermissions.rank
}
