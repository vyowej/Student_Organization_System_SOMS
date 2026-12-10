import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import RequireRole, { PublicOnly, RequireOfficerPermission } from './components/auth/RequireRole.jsx'
import PublicLayout from './components/layout/PublicLayout.jsx'
import PublicPage from './pages/PublicPage.jsx'
import AccessDeniedPage from './pages/AccessDeniedPage.jsx'
import NotFoundPage, { PortalNotFoundPage } from './pages/NotFoundPage.jsx'
import StudentEventsPage from './pages/StudentEventsPage.jsx'
import StudentOrganizationsPage from './pages/StudentOrganizationsPage.jsx'
import { adminPages, dashboardByRole } from './data/navigation.js'
import { hasOrganizationWorkspace } from './data/orgWorkspace.js'
import { PortalDataProvider } from './context/PortalDataContext.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { useAuth } from './context/useAuth.js'
import ErrorBoundary from './components/ui/ErrorBoundary.jsx'
import './App.css'

// Route-level code splitting: portal shells and heavy views load on demand
const AdminLayout = lazy(() =>
  import('./components/layout/PortalLayout.jsx').then((m) => ({ default: m.AdminLayout })),
)
const AdviserLayout = lazy(() =>
  import('./components/layout/PortalLayout.jsx').then((m) => ({ default: m.AdviserLayout })),
)
const OfficerLayout = lazy(() =>
  import('./components/layout/PortalLayout.jsx').then((m) => ({ default: m.OfficerLayout })),
)
const StudentLayout = lazy(() =>
  import('./components/layout/PortalLayout.jsx').then((m) => ({ default: m.StudentLayout })),
)
const StudentDashboardPage = lazy(() => import('./pages/StudentDashboardPage.jsx'))
const StudentProfilePage = lazy(() => import('./pages/StudentProfilePage.jsx'))
const StudentOnboardingPage = lazy(() => import('./pages/StudentOnboardingPage.jsx'))
const EventDetailsPage = lazy(() => import('./pages/EventDetailsPage.jsx'))
const StudentOrganizationDetailsPage = lazy(() => import('./pages/StudentOrganizationDetailsPage.jsx'))
const AdminPortalPage = lazy(() => import('./pages/AdminPortalPages.jsx'))
const AdviserApprovalsPage = lazy(() => import('./pages/AdviserApprovalsPage.jsx'))
const AdviserDashboardPage = lazy(() => import('./pages/AdviserDashboardPage.jsx'))
const AdviserEventsPage = lazy(() => import('./pages/AdviserEventsPage.jsx'))
const AdviserOrganizationsPage = lazy(() =>
  import('./pages/AdviserOrganizationsPages.jsx').then((m) => ({ default: m.AdviserOrganizationsPage })),
)
const AdviserOrganizationDetailsPage = lazy(() =>
  import('./pages/AdviserOrganizationsPages.jsx').then((m) => ({ default: m.AdviserOrganizationDetailsPage })),
)
const AdviserReportsPage = lazy(() => import('./pages/AdviserReportsPage.jsx'))
const AdviserProfilePage = lazy(() => import('./pages/AdviserProfilePage.jsx'))
const OfficerDashboardPage = lazy(() => import('./pages/OfficerDashboardPage.jsx'))
const OfficerAnnouncementsPage = lazy(() => import('./pages/OfficerAnnouncementsPage.jsx'))
const OfficerAttendancePage = lazy(() => import('./pages/OfficerAttendancePage.jsx'))
const OfficerDocumentsPage = lazy(() => import('./pages/OfficerDocumentsPage.jsx'))
const OfficerEventFormPage = lazy(() => import('./pages/OfficerEventFormPage.jsx'))
const OfficerEventsPage = lazy(() => import('./pages/OfficerEventsPage.jsx'))
const OfficerMembersPage = lazy(() => import('./pages/OfficerMembersPage.jsx'))
const OfficerMembershipRequestsPage = lazy(() => import('./pages/OfficerMembershipRequestsPage.jsx'))
const OfficerOrganizationProfilePage = lazy(() => import('./pages/OfficerOrganizationProfilePage.jsx'))
const OfficerReportsPage = lazy(() => import('./pages/OfficerReportsPage.jsx'))
const OfficerSettingsPage = lazy(() => import('./pages/OfficerSettingsPage.jsx'))

const pageTitles = {
  '/': 'Student Organization Management System',
  '/student/dashboard': 'Student Dashboard',
  '/student/organizations': 'Organizations Directory',
  '/student/events': 'Campus Events',
  '/student/profile': 'My Student Profile',
  '/organizations': 'Organizations Directory',
  '/events': 'Campus Events',
  '/login': 'Sign In',
  '/register': 'Student Registration',
  '/register/student': 'Student Registration',
  '/register/teacher': 'Teacher Registration',
  '/forgot-password': 'Reset Password',
  '/access-denied': 'Access Denied',
  '/officer/dashboard': 'Officer Dashboard',
  '/officer/organization': 'Organization Profile',
  '/officer/members': 'Officers & RBAC',
  '/officer/membership-requests': 'Membership & Officer Applications',
  '/officer/events': 'Organization Events',
  '/officer/events/create': 'Create Event Proposal',
  '/officer/attendance': 'Event Attendance',
  '/officer/announcements': 'Announcements',
  '/officer/documents': 'Organization Documents',
  '/officer/reports': 'Activity Reports',
  '/officer/settings': 'Organization Settings',
  '/adviser/dashboard': 'Adviser Dashboard',
  '/adviser/organizations': 'My Organizations',
  '/adviser/approvals': 'Adviser Approvals',
  '/adviser/events': 'Organization Events',
  '/adviser/reports': 'Activity & Accomplishment Reports',
  '/adviser/profile': 'My Adviser Profile',
  ...Object.fromEntries(adminPages.map((page) => [`/admin/${page.path}`, page.title])),
}

function RouteFallback() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading workspace"
      className="page-loading-state"
      role="status"
      style={{
        padding: 'clamp(16px, 3vw, 32px)',
        maxWidth: 'var(--content-max, 1280px)',
        margin: '0 auto',
        display: 'grid',
        gap: '16px',
      }}
    >
      <div className="skeleton-line" style={{ width: '240px', height: '24px' }} />
      <div className="skeleton-line" style={{ width: '360px', maxWidth: '80%', height: '14px' }} />
      <div className="skeleton-card" style={{ minHeight: '220px' }} />
    </div>
  )
}

function DocumentTitle() {
  const { pathname } = useLocation()
  let pageTitle = pageTitles[pathname]

  if (!pageTitle && /^(\/student)?\/events\/[^/]+$/.test(pathname)) pageTitle = 'Event Details'
  if (!pageTitle && /^(\/student)?\/organizations\/[^/]+$/.test(pathname)) pageTitle = 'Organization Profile'
  if (!pageTitle && /^\/adviser\/organizations\/[^/]+$/.test(pathname)) pageTitle = 'Organization Details'
  if (!pageTitle) pageTitle = 'Page Not Found'

  useEffect(() => {
    document.title = `UNIDOS | ${pageTitle}`
  }, [pageTitle])

  return null
}

function RoleRedirect({ target = 'dashboard' }) {
  const { currentUser, authLoading } = useAuth()
  if (authLoading) return null
  if (!currentUser) return <Navigate replace to="/login" />

  const mapByRole = {
    dashboard: dashboardByRole,
    notifications: {
      STUDENT: '/events',
      OFFICER: '/officer/announcements',
      ADVISER: '/adviser/approvals',
      ADMIN: '/admin/approvals',
    },
    profile: {
      STUDENT: '/student/profile',
      OFFICER: '/officer/organization',
      ADVISER: '/adviser/profile',
      ADMIN: '/admin/settings',
    },
  }
  const resolved =
    currentUser.role === 'OFFICER' && !hasOrganizationWorkspace(currentUser)
      ? '/organizations'
      : mapByRole[target]?.[currentUser.role] || dashboardByRole[currentUser.role] || '/organizations'
  return <Navigate replace to={resolved} />
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PortalDataProvider>
          <DocumentTitle />
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route element={<PublicLayout />}>
                <Route index element={<PublicPage page="home" />} />
                <Route path="organizations" element={<StudentOrganizationsPage />} />
                <Route path="organizations/:id" element={<StudentOrganizationDetailsPage />} />
                <Route path="events" element={<StudentEventsPage />} />
                <Route path="events/:id" element={<EventDetailsPage />} />
                <Route path="login" element={<PublicOnly><PublicPage page="login" /></PublicOnly>} />
                <Route path="register" element={<PublicPage page="register" />} />
                <Route path="register/student" element={<PublicPage page="register" />} />
                <Route path="register/teacher" element={<Navigate to="/register" replace />} />
                <Route path="forgot-password" element={<PublicPage page="forgot-password" />} />
                <Route path="activate-account" element={<StudentOnboardingPage />} />
                <Route path="access-denied" element={<AccessDeniedPage />} />
                <Route path="dashboard" element={<RoleRedirect target="dashboard" />} />
                <Route path="notifications" element={<RoleRedirect target="notifications" />} />
                <Route path="profile" element={<RoleRedirect target="profile" />} />

                {/* Legacy student portal URLs */}
                <Route path="student/attendance" element={<Navigate to="/student/events" replace />} />
                <Route path="student/registrations" element={<Navigate to="/student/events" replace />} />
                <Route path="student/registrations/*" element={<Navigate to="/student/events" replace />} />
                <Route path="student/notifications" element={<RoleRedirect target="notifications" />} />
                <Route path="student/my-organizations" element={<Navigate to="/student/organizations" replace />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              {/* Verified Student portal routes */}
              <Route element={<RequireRole role="STUDENT" />}>
                <Route path="student" element={<StudentLayout />}>
                  <Route index element={<Navigate to="dashboard" replace />} />
                  <Route path="dashboard" element={<StudentDashboardPage />} />
                  <Route path="organizations" element={<StudentOrganizationsPage />} />
                  <Route path="organizations/:id" element={<StudentOrganizationDetailsPage />} />
                  <Route path="events" element={<StudentEventsPage />} />
                  <Route path="events/:id" element={<EventDetailsPage />} />
                  <Route path="profile" element={<StudentProfilePage />} />
                  <Route path="*" element={<PortalNotFoundPage home="/student/dashboard" portalLabel="Student Dashboard" />} />
                </Route>
              </Route>

              {/* Organization Officer portal routes */}
              <Route element={<RequireRole role="OFFICER" />}>
                <Route path="officer" element={<OfficerLayout />}>
                  <Route index element={<Navigate to="dashboard" replace />} />
                  <Route path="dashboard" element={<OfficerDashboardPage />} />
                  <Route path="organization" element={<OfficerOrganizationProfilePage />} />
                  <Route path="organizations" element={<Navigate to="/officer/organization" replace />} />
                  <Route path="profile" element={<Navigate to="/officer/organization" replace />} />
                  <Route
                    path="members"
                    element={
                      <RequireOfficerPermission routePath="members">
                        <OfficerMembersPage />
                      </RequireOfficerPermission>
                    }
                  />
                  <Route
                    path="membership-requests"
                    element={
                      <RequireOfficerPermission routePath="membership-requests">
                        <OfficerMembershipRequestsPage />
                      </RequireOfficerPermission>
                    }
                  />
                  <Route
                    path="events"
                    element={
                      <RequireOfficerPermission routePath="events">
                        <OfficerEventsPage />
                      </RequireOfficerPermission>
                    }
                  />
                  <Route
                    path="events/create"
                    element={
                      <RequireOfficerPermission routePath="events/create">
                        <OfficerEventFormPage />
                      </RequireOfficerPermission>
                    }
                  />
                  <Route path="events/:id" element={<Navigate to="/officer/events" replace />} />
                  <Route path="approvals" element={<Navigate to="/officer/events" replace />} />
                  <Route
                    path="attendance"
                    element={
                      <RequireOfficerPermission routePath="attendance">
                        <OfficerAttendancePage />
                      </RequireOfficerPermission>
                    }
                  />
                  <Route
                    path="announcements"
                    element={
                      <RequireOfficerPermission routePath="announcements">
                        <OfficerAnnouncementsPage />
                      </RequireOfficerPermission>
                    }
                  />
                  <Route path="notifications" element={<Navigate to="/officer/announcements" replace />} />
                  <Route
                    path="settings"
                    element={
                      <RequireOfficerPermission routePath="settings">
                        <OfficerSettingsPage />
                      </RequireOfficerPermission>
                    }
                  />
                  <Route
                    path="documents"
                    element={
                      <RequireOfficerPermission routePath="documents">
                        <OfficerDocumentsPage />
                      </RequireOfficerPermission>
                    }
                  />
                  <Route
                    path="reports"
                    element={
                      <RequireOfficerPermission routePath="reports">
                        <OfficerReportsPage />
                      </RequireOfficerPermission>
                    }
                  />
                  <Route path="*" element={<PortalNotFoundPage home="/officer/dashboard" portalLabel="Officer Dashboard" />} />
                </Route>
              </Route>

              {/* Faculty Adviser portal routes */}
              <Route element={<RequireRole role="ADVISER" />}>
                <Route path="adviser" element={<AdviserLayout />}>
                  <Route index element={<Navigate to="dashboard" replace />} />
                  <Route path="dashboard" element={<AdviserDashboardPage />} />
                  <Route path="organizations" element={<AdviserOrganizationsPage />} />
                  <Route path="organizations/:id" element={<AdviserOrganizationDetailsPage />} />
                  <Route path="profile" element={<AdviserProfilePage />} />
                  <Route path="settings" element={<Navigate to="/adviser/profile" replace />} />
                  <Route path="approvals" element={<AdviserApprovalsPage />} />
                  <Route path="notifications" element={<Navigate to="/adviser/approvals" replace />} />
                  <Route path="events" element={<AdviserEventsPage />} />
                  <Route path="reports" element={<AdviserReportsPage />} />
                  <Route path="*" element={<PortalNotFoundPage home="/adviser/dashboard" portalLabel="Adviser Dashboard" />} />
                </Route>
              </Route>

              {/* Student Affairs Admin portal routes (Global Access) */}
              <Route element={<RequireRole role="ADMIN" />}>
                <Route path="admin" element={<AdminLayout />}>
                  <Route index element={<Navigate to="dashboard" replace />} />
                  <Route path="students" element={<Navigate to="/admin/users" replace />} />
                  <Route path="applications" element={<Navigate to="/admin/organization-applications" replace />} />
                  <Route path="notifications" element={<Navigate to="/admin/approvals" replace />} />
                  <Route path="profile" element={<Navigate to="/admin/settings" replace />} />
                  <Route path="logs" element={<Navigate to="/admin/audit-logs" replace />} />
                  <Route path="standing" element={<Navigate to="/admin/analytics" replace />} />
                  {adminPages.map((page) => <Route key={page.path} path={page.path} element={<AdminPortalPage key={page.path} />} />)}
                  <Route path="*" element={<PortalNotFoundPage home="/admin/dashboard" portalLabel="Admin Dashboard" />} />
                </Route>
              </Route>
            </Routes>
          </Suspense>
        </PortalDataProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}

export default App
