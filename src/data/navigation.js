export const dashboardByRole = {
  STUDENT: '/student/dashboard',
  OFFICER: '/officer/dashboard',
  ADVISER: '/adviser/dashboard',
  ADMIN: '/admin/dashboard',
}

export const studentPages = [
  { path: 'dashboard', title: 'Student Dashboard', icon: 'category', section: 'Overview', description: 'Your verified student profile, campus events, and organization directory.', to: '/student/dashboard' },
  { path: 'organizations', title: 'Organizations Directory', icon: 'organization', section: 'Explore', description: 'Browse accredited student organizations across WMSU and apply to join.', to: '/student/organizations' },
  { path: 'events', title: 'Campus Events', icon: 'event', section: 'Explore', description: 'Explore upcoming campus events and manage your registrations.', to: '/student/events' },
  { path: 'profile', title: 'My Profile', icon: 'user', section: 'Account', description: 'Manage your student profile, academic details, COR verification, and account security.', to: '/student/profile' },
]

export const officerPages = [
  { path: 'dashboard', title: 'Officer Dashboard', shortTitle: 'Dashboard', icon: 'category', section: 'Overview', description: 'An overview of your organization’s activity and requests.', to: '/officer/dashboard', requiredPermissions: [] },
  { path: 'organization', title: 'Organization Profile', shortTitle: 'Profile', icon: 'organization', section: 'Organization', description: 'Manage the profile and public information for your organization.', to: '/officer/organization', requiredPermissions: [] },
  { path: 'members', title: 'Officers & RBAC', shortTitle: 'Officers & RBAC', icon: 'members', section: 'Organization', description: 'Manage officer hierarchy, regular members, and role-based permissions.', to: '/officer/members', requiredPermissions: ['manageOfficerHierarchy', 'enrollOfficers', 'manageRolePermissions'] },
  { path: 'membership-requests', title: 'Applications', shortTitle: 'Applications', icon: 'requests', section: 'Organization', description: 'Review incoming regular member and officer position applications.', to: '/officer/membership-requests', requiredPermissions: ['reviewApplications'] },
  { path: 'events', title: 'Events', shortTitle: 'Events', icon: 'event', section: 'Activities & communication', description: 'Manage event proposals and your organization’s activities.', to: '/officer/events', requiredPermissions: ['draftEvents', 'submitEvents', 'deleteEvents', 'editEventBudget'] },
  { path: 'attendance', title: 'Attendance', shortTitle: 'Attendance', icon: 'check-circle', section: 'Activities & communication', description: 'Record and review check-ins for your organization’s events.', to: '/officer/attendance', requiredPermissions: ['manageAttendanceSession', 'recordAttendance', 'exportAttendance'] },
  { path: 'events/create', title: 'Create Event Proposal', shortTitle: 'New Event', icon: 'plus', section: 'Activities & communication', description: 'Prepare an event proposal and compliance upload for review.', to: '/officer/events/create', requiredPermissions: ['draftEvents', 'submitEvents'] },
  { path: 'announcements', title: 'Announcements', shortTitle: 'Announcements', icon: 'announcement', section: 'Activities & communication', description: 'Create, draft, and publish official organization announcements.', to: '/officer/announcements', requiredPermissions: ['manageAnnouncements'] },
  { path: 'documents', title: 'Documents', shortTitle: 'Documents', icon: 'document', section: 'Compliance & settings', description: 'Upload and track organizational compliance documents.', to: '/officer/documents', requiredPermissions: ['uploadSecretariatDocs', 'uploadFinancialDocs', 'submitReports'] },
  { path: 'reports', title: 'Activity Reports', shortTitle: 'Reports', icon: 'reports', section: 'Compliance & settings', description: 'Submit and review activity and accomplishment reports.', to: '/officer/reports', requiredPermissions: ['submitReports', 'exportAttendance'] },
  { path: 'settings', title: 'Organization Settings', shortTitle: 'Settings', icon: 'settings', section: 'Compliance & settings', description: 'Configure organization preferences, access policies, and RBAC settings.', to: '/officer/settings', requiredPermissions: ['manageOrgSettings', 'requestGovernanceChanges', 'manageRolePermissions'] },
]

export const adviserPages = [
  { path: 'dashboard', title: 'Adviser Dashboard', icon: 'category', section: 'Overview', description: 'An overview of organizations and items awaiting your review.', to: '/adviser/dashboard' },
  { path: 'organizations', title: 'My Organizations', icon: 'organization', section: 'Advisory', description: 'View student organizations assigned to you and prepare adviser accounts.', to: '/adviser/organizations' },
  { path: 'approvals', title: 'Approvals', icon: 'check-circle', section: 'Advisory', description: 'Review proposals, compliance files, and reports submitted by organizations.', to: '/adviser/approvals' },
  { path: 'events', title: 'Events', icon: 'event', section: 'Activities & reports', description: 'Review the schedule of activities for your organizations.', to: '/adviser/events' },
  { path: 'reports', title: 'Activity Reports', icon: 'reports', section: 'Activities & reports', description: 'Review submitted accomplishment reports.', to: '/adviser/reports' },
  { path: 'profile', title: 'My Profile', icon: 'user', section: 'Account', description: 'Manage your faculty adviser profile, college affiliation, assigned organizations, and account security.', to: '/adviser/profile' },
]

export const adminPages = [
  { path: 'dashboard', title: 'Admin Dashboard', icon: 'category', section: 'Overview', description: 'Global overview of organizations, officers, advisers, and pending work.', to: '/admin/dashboard' },
  { path: 'users', title: 'Users & Advisers', icon: 'members', section: 'People & organizations', description: 'Manage global accounts and pre-generate faculty adviser accounts.', to: '/admin/users' },
  { path: 'organizations', title: 'Organizations', icon: 'organization', section: 'People & organizations', description: 'Manage accredited organizations, advisers, and institutional standing.', to: '/admin/organizations' },
  { path: 'organization-applications', title: 'Organization Applications', icon: 'requests', section: 'Activities & approvals', description: 'Review organizations applying for accreditation.', to: '/admin/organization-applications' },
  { path: 'events', title: 'Campus Events', icon: 'event', section: 'Activities & approvals', description: 'View and oversee events across the university.', to: '/admin/events' },
  { path: 'approvals', title: 'Approval Center', icon: 'check-circle', section: 'Activities & approvals', description: 'Global approval center across all workflows and submissions.', to: '/admin/approvals' },
  { path: 'documents', title: 'Documents', icon: 'document', section: 'Reports & settings', description: 'Review organizational and event compliance documents.', to: '/admin/documents' },
  { path: 'reports', title: 'Reports', icon: 'submissions', section: 'Reports & settings', description: 'Review administrative summaries and organization reports.', to: '/admin/reports' },
  { path: 'analytics', title: 'Analytics', icon: 'reports', section: 'Reports & settings', description: 'Explore monthly interval analytics, participation metrics, and data exports.', to: '/admin/analytics' },
  { path: 'audit-logs', title: 'Audit Logs', icon: 'shield', section: 'Reports & settings', description: 'Review the history of important system actions.', to: '/admin/audit-logs' },
  { path: 'settings', title: 'System Settings', icon: 'settings', section: 'Reports & settings', description: 'Review system configuration and category settings.', to: '/admin/settings' },
]

export const roleNavigation = {
  Student: {
    pages: studentPages,
    home: '/student/dashboard',
    notifications: '/student/events',
    profile: '/student/profile',
  },
  'Organization Officer': {
    pages: officerPages.filter((page) => page.path !== 'events/create'),
    home: '/officer/dashboard',
    notifications: '/officer/announcements',
    profile: '/officer/organization',
  },
  'Organization Adviser': {
    pages: adviserPages,
    home: '/adviser/dashboard',
    notifications: '/adviser/approvals',
    profile: '/adviser/profile',
  },
  'Student Affairs Admin': {
    pages: adminPages,
    home: '/admin/dashboard',
    notifications: '/admin/approvals',
    profile: '/admin/settings',
  },
}

export const officerPositions = [
  'President',
  'Vice President',
  'Secretary',
  'Treasurer',
  'Auditor',
  'Public Information Officer (PIO)',
  'Committee Chairperson',
  'Regular Member',
]

export const officerEventStatuses = {
  DRAFT: { label: 'DRAFT', tone: 'neutral' },
  SUBMITTED: { label: 'SUBMITTED', tone: 'warning' },
  UNDER_REVIEW: { label: 'UNDER REVIEW', tone: 'warning' },
  APPROVED: { label: 'APPROVED', tone: 'success' },
  REJECTED: { label: 'REJECTED', tone: 'danger' },
  RETURNED: { label: 'RETURNED', tone: 'warning' },
  PUBLISHED: { label: 'PUBLISHED', tone: 'success' },
  ONGOING: { label: 'ONGOING', tone: 'crimson' },
  COMPLETED: { label: 'COMPLETED', tone: 'neutral' },
  CANCELLED: { label: 'CANCELLED', tone: 'danger' },
  ARCHIVED: { label: 'ARCHIVED', tone: 'neutral' },
}

export const adminPrograms = [
  'All',
  'BS in Computer Science',
  'BS in Information Technology',
  'BS in Civil Engineering',
  'BS in Nursing',
  'BS in Accountancy',
  'BA in Communication',
  'BS in Biology',
  'Bachelor of Secondary Education',
]

export const adminYears = ['All', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year']

export const adminDefaultSettings = {
  academicYear: '2026–2027',
  semester: 'Second Semester',
  organizationCategories: [
    'Academic',
    'Technology',
    'Leadership',
    'Student Council',
    'Socio-Civic',
    'Cultural',
    'Sports & Recreation',
    'Religious',
    'Special Interest',
    'Publication',
    'Other',
  ],
  notifications: {
    organizationApplications: true,
    eventApprovals: true,
    documentReviews: true,
    securityAlerts: true,
  },
}
