import { OFFICER_HIERARCHY, getHierarchyEntry } from './officerHierarchy.js'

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

export const OFFICER_POSITION_PROFILES = {
  PRESIDENT: {
    code: 'PRESIDENT',
    title: 'President',
    shortLabel: 'President',
    domain: 'Executive Governance & Hierarchy',
    summary: 'Leads official organization governance, officer seat assignments, organization profile & logo, settings, and Student Affairs governance requests.',
    permissions: {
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
    allowedDocTypes: [],
    grantedLabels: [
      'Assign, Reassign, Edit, Demote & Remove Officers',
      'Edit Official Organization Profile, Mission/Vision & Logo',
      'Configure Organization Notification Preferences',
      'Submit Faculty Adviser Change & Deactivation Requests',
    ],
    delegatedNotes: [
      'Officer onboarding & event proposals are managed by the Vice President',
      'Official documents & attendance sessions are managed by the Secretary',
      'Financial statements & event budgets are managed by the Treasurer',
      'Accomplishment reports are filed by the Auditor; announcements & contact channels by the PIO',
    ],
  },
  VICE_PRESIDENT: {
    code: 'VICE_PRESIDENT',
    title: 'Vice President',
    shortLabel: 'Vice President',
    domain: 'Internal Operations, Onboarding & Events',
    summary: 'Oversees officer onboarding applications, direct officer enrollment (Ranks 3–8), and the full event proposal lifecycle.',
    permissions: {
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
    allowedDocTypes: [],
    grantedLabels: [
      'Approve & Reject Officer Membership Applications (Ranks 3–8)',
      'Directly Enroll New Officers (Ranks 3–8)',
      'Create, Edit, Submit & Resubmit Event Proposals',
      'Delete Draft, Returned, or Cancelled Event Proposals',
    ],
    delegatedNotes: [
      'Executive hierarchy changes, org profile/logo, & governance requests belong to the President',
      'Official document uploads & attendance sessions belong to the Secretary',
      'Financial statements belong to the Treasurer; announcements & contact channels belong to the PIO',
    ],
  },
  SECRETARY: {
    code: 'SECRETARY',
    title: 'Secretary',
    shortLabel: 'Secretary',
    domain: 'Secretariat, Compliance Documents & Attendance',
    summary: 'Maintains official compliance filings, controls live attendance code sessions, records participant check-ins, and exports attendance sheets.',
    permissions: {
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
    allowedDocTypes: SECRETARIAT_DOCUMENT_TYPES,
    grantedLabels: [
      'Upload Official Secretariat & Compliance Documents',
      'Generate Attendance Codes & Pause/Resume Attendance Sessions',
      'Scan QR Passes, Record Manual Check-Ins & Toggle Roster Status',
      'Export Event Attendance Rosters (CSV)',
    ],
    delegatedNotes: [
      'Financial statements are restricted to the Treasurer',
      'Accomplishment & audit reports are submitted by the Auditor',
      'Hierarchy management & org profile belong to the President; onboarding & events to the Vice President',
    ],
  },
  TREASURER: {
    code: 'TREASURER',
    title: 'Treasurer',
    shortLabel: 'Treasurer',
    domain: 'Finance & Event Budgets',
    summary: 'Handles official financial statement filings and reviews or updates proposed budgets on draft and returned event proposals.',
    permissions: {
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
    allowedDocTypes: FINANCIAL_DOCUMENT_TYPES,
    grantedLabels: [
      'Upload Financial Statements & Financial Compliance Filings',
      'Update Proposed Budgets (PHP) on Draft & Returned Events',
      'View & Download Organization Compliance & Turnout Records',
    ],
    delegatedNotes: [
      'Non-financial compliance documents are uploaded by the Secretary',
      'Event creation & adviser submission belong to the Vice President',
      'Accomplishment reports are filed by the Auditor',
    ],
  },
  AUDITOR: {
    code: 'AUDITOR',
    title: 'Auditor',
    shortLabel: 'Auditor',
    domain: 'Audit, Turnout Verification & Reporting',
    summary: 'Audits event turnout via CSV exports, verifies organization records, and submits official Accomplishment & Audit Reports.',
    permissions: {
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
    allowedDocTypes: AUDIT_DOCUMENT_TYPES,
    grantedLabels: [
      'Submit Accomplishment & Compliance Audit Reports',
      'Upload Accomplishment Report Attachments',
      'Export Event Attendance Rosters (CSV) for Turnout Audits',
      'Inspect & Download All Financial and Compliance Filings',
    ],
    delegatedNotes: [
      'Financial statements are prepared and uploaded by the Treasurer',
      'Secretariat documents & attendance sessions belong to the Secretary',
      'Executive hierarchy changes belong to the President',
    ],
  },
  PRO: {
    code: 'PRO',
    title: 'Public Information Officer (PIO)',
    shortLabel: 'PIO',
    domain: 'Communications & Publicity',
    summary: 'Manages official organization announcements, public notices, and external contact & social media channels.',
    permissions: {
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
    allowedDocTypes: [],
    grantedLabels: [
      'Create, Edit, Publish, Pin & Archive Announcements',
      'Delete Outdated Organization Announcements',
      'Update Official Email, Contact Number & Social Media Links',
    ],
    delegatedNotes: [
      'Official organization name, mission/vision & logo edits belong to the President',
      'Event proposals belong to the Vice President; documents to the Secretary, Treasurer & Auditor',
    ],
  },
  OTHER_OFFICER: {
    code: 'OTHER_OFFICER',
    title: 'Committee Chairperson',
    shortLabel: 'Committee Chair',
    domain: 'Event Preparation & Check-In Desk',
    summary: 'Prepares and updates draft event proposals for Vice President submission and operates the on-site QR / manual check-in desk.',
    permissions: {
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
    allowedDocTypes: [],
    grantedLabels: [
      'Draft & Edit Event Proposals (Saved as Draft for VP Submission)',
      'Operate Event Check-In Desk (QR Scan, Manual Check-In & Roster Toggle)',
    ],
    delegatedNotes: [
      'Final adviser submission & deletion of event proposals belong to the Vice President',
      'Generating attendance codes & pausing sessions belong to the Secretary',
    ],
  },
  MEMBER: {
    code: 'MEMBER',
    title: 'Committee Member',
    shortLabel: 'Committee Member',
    domain: 'General Member Access (Read-Only)',
    summary: 'Read-only access to organization updates, officer roster, events, documents, and reports, plus personal account security.',
    permissions: {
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
    allowedDocTypes: [],
    grantedLabels: [
      'View Organization Dashboard, Profile & Officer Council',
      'View Events, Announcements & Projector Attendance Display',
      'Download Shared Documents & Accomplishment Reports',
      'Manage Own Account Password',
    ],
    delegatedNotes: [
      'All write and governance actions are restricted to designated officer positions (Ranks 1–7)',
    ],
  },
}

const ADMIN_ALL_PERMISSIONS = Object.fromEntries(
  Object.keys(OFFICER_POSITION_PROFILES.PRESIDENT.permissions).map((key) => [key, true])
)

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

  // Prefer live portal roster so role promotions/demotions reflect immediately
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
    ...(Array.isArray(currentUser.memberships) ? currentUser.memberships : []),
    ...(Array.isArray(currentUser.organizationRoles) ? currentUser.organizationRoles : []),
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

export function getOfficerPermissions(currentUser, organizationId, officerMembers = []) {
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
      summary: 'Signed in as Global Admin in Officer View with full governance and operational permissions across all officer modules.',
      can: {
        ...ADMIN_ALL_PERMISSIONS,
        uploadAnyDocuments: true,
        accessEventForm: true,
      },
      allowedDocTypes: ALL_DOCUMENT_TYPES,
      assignableRoles: OFFICER_HIERARCHY,
      grantedLabels: [
        'Full Access to All Officer Governance & Operational Modules',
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
  const perms = profile.permissions
  const uploadAnyDocuments = Boolean(
    perms.uploadSecretariatDocs || perms.uploadFinancialDocs || perms.submitReports
  )

  // VP onboarding/enrollment may only assign positions strictly lower than VP (Ranks 3–8)
  const assignableRoles =
    code === 'PRESIDENT'
      ? OFFICER_HIERARCHY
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
    can: {
      ...perms,
      uploadAnyDocuments,
      accessEventForm: Boolean(perms.draftEvents || perms.submitEvents),
    },
    allowedDocTypes: profile.allowedDocTypes,
    assignableRoles,
    grantedLabels: profile.grantedLabels,
    delegatedNotes: profile.delegatedNotes,
    membershipId: membership?.membershipId || null,
  }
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
  return targetEntry.rank > officerPermissions.rank
}
