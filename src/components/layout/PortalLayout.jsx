/**
 * Shared Portal Layout Shell
 *
 * Wraps authenticated role portals (Officer, Adviser, Admin) with
 * the top Navbar, collapsible Sidebar, ErrorBoundary, and role-scoped
 * React Router Outlet context.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { roleNavigation } from '../../data/navigation.js'
import {
  canAccessOfficerRoute,
  getAdviserPermissions,
  getAuthorizedOfficerPages,
  getOfficerPermissions,
} from '../../data/officerPermissions.js'
import { usePortalData } from '../../context/usePortalData.js'
import { useAuth } from '../../context/useAuth.js'
import Navbar from './Navbar.jsx'
import OfficerNavBar from './OfficerNavBar.jsx'
import Sidebar from './Sidebar.jsx'
import ErrorBoundary from '../ui/ErrorBoundary.jsx'

export default function PortalLayout({ role }) {
  const location = useLocation()
  const sharedPortalData = usePortalData()
  const { currentUser, setActiveRole } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const previousLocation = useRef(location.pathname)
  const [readNotificationIds, setReadNotificationIds] = useState([])

  const eventRegisteredCounts = useMemo(
    () =>
      Object.fromEntries(
        (sharedPortalData.officerEvents || []).map((event) => [event.id, event.registeredCount ?? 0]),
      ),
    [sharedPortalData.officerEvents],
  )

  const navigation = roleNavigation[role] || roleNavigation['Organization Officer']

  useEffect(() => {
    if (!menuOpen) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const sidebar = document.getElementById('portal-sidebar')
    const firstLink = sidebar?.querySelector('a[href]')
    firstLink?.focus()

    function handleDrawerKeyDown(event) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        return
      }
      if (event.key !== 'Tab' || !sidebar) return

      const focusable = [...sidebar.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleDrawerKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleDrawerKeyDown)
      document.querySelector('.mobile-menu-button')?.focus()
    }
  }, [menuOpen])

  useEffect(() => {
    if (previousLocation.current !== location.pathname) {
      previousLocation.current = location.pathname
      setMenuOpen(false)
      document.body.style.overflow = ''
      document.body.style.paddingRight = ''
      window.scrollTo(0, 0)
    }
  }, [location.pathname])

  function markNotificationRead(id) {
    setReadNotificationIds((currentIds) =>
      currentIds.includes(id) ? currentIds : [...currentIds, id],
    )
    sharedPortalData.markNotificationRead?.(id)
  }

  async function registerForEvent(eventId, guestPayload) {
    return sharedPortalData.registerStudentForEvent(eventId, guestPayload)
  }

  async function cancelRegistration(registrationId) {
    return sharedPortalData.cancelStudentRegistration(registrationId)
  }

  function captureUndo() {
    return sharedPortalData.captureUndo()
  }

  const activeOrganizationId = currentUser?.organizationId || sharedPortalData.adminOrganizations?.[0]?.id || ''

  const activeOrganization = useMemo(
    () =>
      (sharedPortalData.adminOrganizations || []).find(
        (org) => String(org.id) === String(activeOrganizationId),
      ) || sharedPortalData.adminOrganizations?.[0] || null,
    [sharedPortalData.adminOrganizations, activeOrganizationId],
  )

  const officerPermissions = useMemo(
    () =>
      getOfficerPermissions(
        currentUser,
        activeOrganizationId,
        sharedPortalData.officerMembers,
        sharedPortalData.rbacByOrganization,
      ),
    [
      currentUser,
      activeOrganizationId,
      sharedPortalData.officerMembers,
      sharedPortalData.rbacByOrganization,
    ],
  )

  const authorizedPages = useMemo(
    () =>
      role === 'Organization Officer'
        ? getAuthorizedOfficerPages(officerPermissions, navigation.pages)
        : navigation.pages,
    [role, officerPermissions, navigation.pages],
  )

  const pendingApplicationsCount = useMemo(() => {
    if (role !== 'Organization Officer' || !officerPermissions.can?.reviewApplications) return 0
    return (sharedPortalData.officerMembershipRequests || []).filter(
      (req) =>
        req.status === 'PENDING' &&
        (!activeOrganizationId || String(req.organizationId) === String(activeOrganizationId)),
    ).length
  }, [role, officerPermissions.can?.reviewApplications, sharedPortalData.officerMembershipRequests, activeOrganizationId])

  const sidebarBadgeCounts = useMemo(() => {
    if (role === 'Organization Officer') {
      return pendingApplicationsCount > 0
        ? { 'membership-requests': pendingApplicationsCount }
        : {}
    }

    if (role === 'Organization Adviser') {
      const pendingEvents = (sharedPortalData.officerEvents || []).filter((item) =>
        ['SUBMITTED', 'UNDER_REVIEW', 'PENDING'].includes(item.status),
      ).length
      const pendingDocs = (sharedPortalData.adviserDocuments || []).filter((item) =>
        ['PENDING', 'SUBMITTED', 'UNDER_REVIEW'].includes(item.status),
      ).length
      const pendingReports = (sharedPortalData.adviserReports || []).filter(
        (item) => item.status === 'PENDING_VERIFICATION',
      ).length
      return {
        approvals: pendingEvents + pendingDocs + pendingReports,
      }
    }

    if (role !== 'Student Affairs Admin') return {}

    const pendingOrgApps = (sharedPortalData.organizationApplications || []).filter(
      (item) => item.status === 'PENDING',
    ).length
    const pendingEvents = (sharedPortalData.officerEvents || []).filter(
      (item) =>
        ['SUBMITTED', 'UNDER_REVIEW', 'PENDING', 'APPROVED'].includes(item.status) &&
        !item.adminApprovedAt,
    ).length
    const pendingUsers =
      (sharedPortalData.adminUsers || []).filter(
        (item) => item.rawRole === 'STUDENT' && item.status === 'PENDING',
      ).length +
      (sharedPortalData.passwordResetRequests || []).filter((r) => r.status === 'PENDING').length
    const pendingAdviserChanges = (sharedPortalData.adviserChangeRequests || []).filter(
      (r) => (r.status || 'PENDING') === 'PENDING',
    ).length
    const pendingOrgRequests = (sharedPortalData.organizationRequests || []).filter(
      (r) => (r.status || 'PENDING') === 'PENDING',
    ).length
    const pendingDocs = (sharedPortalData.adviserDocuments || []).filter(
      (item) =>
        ['PENDING', 'SUBMITTED', 'UNDER_REVIEW'].includes(item.status) ||
        (item.adminReviewRequired && item.status === 'APPROVED'),
    ).length

    return {
      users: pendingUsers,
      'organization-applications': pendingOrgApps,
      events: pendingEvents,
      approvals:
        pendingOrgApps +
        pendingAdviserChanges +
        pendingOrgRequests +
        pendingEvents +
        pendingDocs,
    }
  }, [
    role,
    pendingApplicationsCount,
    sharedPortalData.organizationApplications,
    sharedPortalData.officerEvents,
    sharedPortalData.adminUsers,
    sharedPortalData.passwordResetRequests,
    sharedPortalData.adviserChangeRequests,
    sharedPortalData.organizationRequests,
    sharedPortalData.adviserDocuments,
    sharedPortalData.adviserReports,
  ])

  const academicTermLabel = useMemo(() => {
    return [
      sharedPortalData.adminSettings?.academicYear,
      sharedPortalData.adminSettings?.semester,
    ]
      .filter(Boolean)
      .join(' · ')
  }, [
    sharedPortalData.adminSettings?.academicYear,
    sharedPortalData.adminSettings?.semester,
  ])

  const getAdviserPermissionsForOrg = useMemo(
    () => (organizationId) =>
      getAdviserPermissions(currentUser, organizationId, sharedPortalData.rbacByOrganization),
    [currentUser, sharedPortalData.rbacByOrganization],
  )

  const outletContext = {
    ...sharedPortalData,
    captureUndo,
    eventRegisteredCounts,
    markNotificationRead,
    markStudentNotificationRead: sharedPortalData.markNotificationRead,
    markAllNotificationsRead: sharedPortalData.markAllNotificationsRead,
    readNotificationIds,
    registerForEvent,
    cancelRegistration,
    studentRegistrations: sharedPortalData.studentRegistrations,
    currentUser,
    officerPermissions,
    getAdviserPermissionsForOrg,
  }

  const safeNotificationLink =
    role === 'Organization Officer' && !canAccessOfficerRoute(officerPermissions, navigation.notifications)
      ? '/officer/dashboard'
      : navigation.notifications

  const currentNotifications = useMemo(
    () =>
      role === 'Student'
        ? (sharedPortalData.studentNotifications || sharedPortalData.notifications || [])
        : role === 'Organization Officer'
          ? (sharedPortalData.officerNotifications || [])
          : role === 'Organization Adviser'
            ? (sharedPortalData.adviserNotifications || [])
            : (sharedPortalData.adminNotifications || []),
    [
      role,
      sharedPortalData.studentNotifications,
      sharedPortalData.notifications,
      sharedPortalData.officerNotifications,
      sharedPortalData.adviserNotifications,
      sharedPortalData.adminNotifications,
    ],
  )

  const roleNotifications = useMemo(() => {
    return (currentNotifications || []).map((n) => {
      const rawType = String(n.rawType || n.type || '').toUpperCase()
      const lowerTitle = String(n.title || '').toLowerCase()
      const isApprovalItem = ['APPROVAL', 'APPLICATION', 'PROPOSAL', 'ACCREDITATION', 'CHANGE_REQUEST'].some((t) => rawType.includes(t))
      const isStudentCorReview =
        rawType.includes('STUDENT') ||
        rawType.includes('COR') ||
        lowerTitle.includes('student cor') ||
        lowerTitle.includes('cor review')

      let destination = safeNotificationLink
      let canReview = false

      if (isStudentCorReview) {
        destination = role === 'Student Affairs Admin'
          ? '/admin/users'
          : role === 'Student'
            ? '/student/dashboard'
            : safeNotificationLink
        if (role === 'Student Affairs Admin') {
          canReview = true
        }
      } else if (rawType.includes('EVENT') && !rawType.includes('REGISTRATION')) {
        destination = role === 'Student'
          ? '/student/events'
          : role === 'Student Affairs Admin'
            ? '/admin/events'
            : role === 'Organization Adviser'
              ? '/adviser/events'
              : '/officer/events'
      } else if (rawType.includes('ANNOUNCEMENT')) {
        destination = role === 'Student'
          ? '/student/organizations'
          : role === 'Organization Officer'
            ? '/officer/announcements'
            : role === 'Organization Adviser'
              ? '/adviser/dashboard'
              : '/admin/dashboard'
      } else if (rawType.includes('REGISTRATION') || rawType.includes('ATTENDANCE')) {
        destination = role === 'Student'
          ? '/student/events'
          : role === 'Organization Officer'
            ? '/officer/attendance'
            : role === 'Organization Adviser'
              ? '/adviser/events'
              : '/admin/events'
      } else if (rawType.includes('MEMBERSHIP')) {
        destination = role === 'Student'
          ? '/student/organizations'
          : role === 'Organization Officer'
            ? '/officer/membership-requests'
            : role === 'Organization Adviser'
              ? '/adviser/organizations'
              : '/admin/users'
      } else if (rawType.includes('DOCUMENT')) {
        destination = role === 'Organization Officer'
          ? '/officer/documents'
          : role === 'Organization Adviser'
            ? '/adviser/approvals'
            : '/admin/approvals'
        if (role === 'Organization Adviser' || role === 'Student Affairs Admin') {
          canReview = true
        }
      } else if (rawType.includes('ADVISER')) {
        destination = role === 'Organization Adviser'
          ? '/adviser/organizations'
          : role === 'Organization Officer'
            ? '/officer/organization'
            : '/admin/approvals'
      } else if (rawType.includes('CONFIRMATION')) {
        destination = role === 'Organization Officer'
          ? (rawType.includes('DOC') ? '/officer/documents' : '/officer/events')
          : safeNotificationLink
      } else if (isApprovalItem) {
        if (role === 'Student Affairs Admin') {
          destination = '/admin/approvals'
          canReview = true
        } else if (role === 'Organization Adviser') {
          destination = '/adviser/approvals'
          canReview = true
        } else {
          destination = '/officer/events'
        }
      }

      const safeDestination =
        role === 'Organization Officer' && !canAccessOfficerRoute(officerPermissions, destination)
          ? '/officer/dashboard'
          : destination

      return {
        id: n.id,
        source: 'db',
        title: n.title || n.type || 'Notification',
        text: n.message,
        time: n.createdAt || n.time || 'Recently',
        read: Boolean(n.read) || readNotificationIds.includes(n.id),
        icon: n.icon || (rawType.includes('EVENT') ? 'calendar' : isApprovalItem ? 'check' : 'bell'),
        type: n.type,
        rawType,
        canReview,
        to: safeDestination,
      }
    })
  }, [currentNotifications, officerPermissions, readNotificationIds, role, safeNotificationLink])

  const unreadNotificationCount = roleNotifications.filter((n) => !n.read).length

  function markAllNotificationsRead() {
    setReadNotificationIds((currentIds) => {
      const merged = new Set(currentIds)
      for (const item of roleNotifications) {
        if (item?.id !== undefined && item?.id !== null) merged.add(item.id)
      }
      return [...merged]
    })
    sharedPortalData.markAllNotificationsRead?.()
  }

  return (
    <div className={`app-shell portal-layout${menuOpen ? ' sidebar-open' : ''}`}>
      <a className="skip-to-content" href="#main-content">
        Skip to main content
      </a>
      <Navbar
        activeOrganizationId={activeOrganizationId}
        isMenuOpen={menuOpen}
        notificationCount={unreadNotificationCount}
        notificationLink={safeNotificationLink}
        notifications={roleNotifications}
        officerPositionLabel={role === 'Organization Officer' ? officerPermissions.shortLabel : ''}
        onDeleteNotification={(item) => sharedPortalData.deleteNotification?.(item.id)}
        onMarkAllNotificationsRead={markAllNotificationsRead}
        onMarkNotificationRead={(item) => markNotificationRead(item.id)}
        onMenuClick={() => setMenuOpen((open) => !open)}
        onRefreshNotifications={() => sharedPortalData.refreshNotifications?.()}
        onSelectOrganization={(orgId) => setActiveRole('OFFICER', orgId)}
        organizations={sharedPortalData.adminOrganizations || []}
        profileLink={navigation.profile}
        role={role}
      />
      <div className="portal-body">
        {menuOpen && (
          <button
            aria-label="Close navigation menu"
            className="sidebar-backdrop"
            onClick={() => setMenuOpen(false)}
            type="button"
          />
        )}
        <Sidebar
          academicTermLabel={academicTermLabel}
          activeOrganizationId={activeOrganizationId}
          badgeCounts={sidebarBadgeCounts}
          notificationCount={unreadNotificationCount}
          officerPositionLabel={role === 'Organization Officer' ? officerPermissions.shortLabel : ''}
          onNavigate={() => setMenuOpen(false)}
          onSelectOrganization={(orgId) => setActiveRole('OFFICER', orgId)}
          organizations={sharedPortalData.adminOrganizations || []}
          pages={authorizedPages}
          role={role}
        />
        <main className="portal-main" id="main-content" tabIndex={-1}>
          {role === 'Organization Officer' && (
            <OfficerNavBar
              activeOrganization={activeOrganization}
              officerPermissions={officerPermissions}
              pages={authorizedPages}
              pendingApplicationsCount={pendingApplicationsCount}
            />
          )}
          <ErrorBoundary>
            <Outlet context={outletContext} />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  )
}

export function AdminLayout() {
  return <PortalLayout role="Student Affairs Admin" />
}

export function AdviserLayout() {
  return <PortalLayout role="Organization Adviser" />
}

export function OfficerLayout() {
  return <PortalLayout role="Organization Officer" />
}

export function StudentLayout() {
  return <PortalLayout role="Student" />
}
