/**
 * Portal Sidebar Navigation
 *
 * Renders role-specific navigation links, optional section groupings for
 * the Student Affairs Admin portal, and mobile-only account/portal switchers.
 */
import { Fragment, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/useAuth.js'
import Icon from '../ui/Icon.jsx'
import { UserAvatar } from '../ui/UserAvatar.jsx'
import { getUserProfileSummary } from '../../data/displayName.js'
import { hasOfficerAccess, hasStudentAccess, isGlobalAdminUser } from '../../data/orgWorkspace.js'

const SIDEBAR_STORAGE_KEY = 'soms_sidebar_collapsed'
const LEGACY_ADMIN_SIDEBAR_STORAGE_KEY = 'soms_admin_sidebar_collapsed'

function sectionForPage(title) {
  if (title.includes('Dashboard')) return 'Overview'
  if (['Users', 'Users & Advisers', 'Organizations'].includes(title)) return 'People & organizations'
  if (['Campus Events', 'Events', 'Approvals', 'Approval Center', 'Organization Applications'].includes(title)) return 'Activities & approvals'
  return 'Reports & settings'
}

export default function Sidebar({
  role,
  pages,
  onNavigate,
  notificationCount = 0,
  badgeCounts = {},
  academicTermLabel = '',
  organizations = [],
  activeOrganizationId = '',
  onSelectOrganization,
  officerPositionLabel = '',
}) {
  const navigate = useNavigate()
  const { currentUser, setActiveRole } = useAuth()
  const isAdminPortal = role === 'Student Affairs Admin'
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY)
      if (saved !== null) return saved === 'true'
      return window.localStorage.getItem(LEGACY_ADMIN_SIDEBAR_STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })
  const isCollapsed = collapsed

  const isGlobalAdmin = isGlobalAdminUser(currentUser)
  const isCoordinator = Boolean(currentUser?.isCoordinator)
  const canOpenOfficerPortal = hasOfficerAccess(currentUser)
  const canOpenStudentPortal = hasStudentAccess(currentUser)
  const userProfile = getUserProfileSummary(currentUser, {
    activePortalRole: role,
    officerPositionLabel,
  })

  const groupedNavigation = isAdminPortal
  const navigationItems = pages.map((page) => ({
    ...page,
    section: page.section || sectionForPage(page.title),
  }))

  const officerOrgIds = new Set(
    (currentUser?.organizationRoles || []).map((item) =>
      String(item.organizationId ?? item.organization_id),
    ),
  )
  const selectableOrgs = isGlobalAdmin
    ? organizations
    : organizations.filter((org) => officerOrgIds.has(String(org.id)))
  const showOrgSwitcher =
    role === 'Organization Officer' &&
    (isGlobalAdmin ? selectableOrgs.length > 0 : selectableOrgs.length > 1)

  function handleSwitch(nextRole, path) {
    if (nextRole) setActiveRole(nextRole)
    onNavigate?.()
    navigate(path)
  }

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  return (
    <aside
      aria-label={`${role} navigation`}
      className={`sidebar${isCollapsed ? ' is-collapsed' : ''}`}
      id="portal-sidebar"
    >
      {currentUser && (
        <div className="sidebar-mobile-context">
          <div className="sidebar-mobile-user">
            <UserAvatar person={currentUser} size="sm" />
            <div className="sidebar-mobile-user-copy">
              <strong className="text-wrap-anywhere">{userProfile.fullName}</strong>
              <span>{userProfile.roleLabel}</span>
            </div>
          </div>
          <div className="sidebar-mobile-switchers">
            {isGlobalAdmin && role !== 'Organization Adviser' && (
              <button className="portal-switcher" onClick={() => handleSwitch('ADVISER', '/adviser/dashboard')} type="button">
                Adviser View
              </button>
            )}
            {isGlobalAdmin && role !== 'Student Affairs Admin' && (
              <button className="portal-switcher" onClick={() => handleSwitch('ADMIN', '/admin/dashboard')} type="button">
                Back to Admin
              </button>
            )}
            {!isGlobalAdmin && role === 'Student' && canOpenOfficerPortal && (
              <button className="portal-switcher" onClick={() => handleSwitch('OFFICER', '/officer/dashboard')} type="button">
                Officer Portal
              </button>
            )}
            {!isGlobalAdmin && role === 'Organization Officer' && canOpenStudentPortal && (
              <button className="portal-switcher" onClick={() => handleSwitch('STUDENT', '/student/dashboard')} type="button">
                Student Portal
              </button>
            )}
            {isCoordinator && !isGlobalAdmin && role === 'Organization Adviser' && (
              <button className="portal-switcher" onClick={() => handleSwitch(null, '/admin/users')} type="button">
                Manage Advisers
              </button>
            )}
            {isCoordinator && !isGlobalAdmin && role === 'Student Affairs Admin' && (
              <button className="portal-switcher" onClick={() => handleSwitch(null, '/adviser/dashboard')} type="button">
                Adviser Portal
              </button>
            )}
            {showOrgSwitcher && (
              <select
                aria-label="Switch active organization"
                className="portal-switcher portal-org-switcher"
                onChange={(event) => {
                  onSelectOrganization?.(Number(event.target.value) || event.target.value)
                  onNavigate?.()
                }}
                value={activeOrganizationId}
              >
                {selectableOrgs.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.acronym || org.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}

      <div className="sidebar-header-row">
        <button
          aria-expanded={!isCollapsed}
          aria-label={isCollapsed ? 'Expand navigation sidebar' : 'Collapse navigation sidebar'}
          className="sidebar-collapse-btn"
          onClick={toggleCollapsed}
          title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          type="button"
        >
          <Icon name={isCollapsed ? 'arrow-right' : 'chevron-left'} size={15} />
        </button>
      </div>
      <nav className="sidebar-nav">
        {navigationItems.map((page, index) => {
          const badgeCount =
            Number(badgeCounts?.[page.path]) ||
            (page.path === 'notifications' ? notificationCount : 0)
          const formattedBadge = badgeCount > 99 ? '99+' : badgeCount
          return (
            <Fragment key={`${page.to}-${page.title}`}>
              {groupedNavigation && page.section !== navigationItems[index - 1]?.section && (
                <span className="sidebar-group-label">{page.section}</span>
              )}
              <NavLink
                aria-label={
                  isCollapsed
                    ? `${page.title}${badgeCount > 0 ? ` (${badgeCount} pending)` : ''}`
                    : undefined
                }
                className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
                onClick={onNavigate}
                title={
                  isCollapsed
                    ? `${page.title}${badgeCount > 0 ? ` (${badgeCount} pending)` : ''}`
                    : undefined
                }
                to={page.to}
              >
                {page.icon ? (
                  <Icon className="sidebar-link-icon" name={page.icon} size={17} />
                ) : (
                  <span aria-hidden="true" className="nav-mark" />
                )}
                <span className="sidebar-link-text">{page.title}</span>
                {badgeCount > 0 && (
                  <span className="sidebar-notif-pill">{formattedBadge}</span>
                )}
              </NavLink>
            </Fragment>
          )
        })}
      </nav>
      <div className="sidebar-bottom">
        {academicTermLabel && (
          <div className="sidebar-term-pill" title="Active Academic Term">
            <Icon name="calendar" size={13} />
            <span>{academicTermLabel}</span>
          </div>
        )}
        <div className="sidebar-bottom-meta">
          <strong>Western Mindanao State University</strong>
          <span>Student Organization Management System</span>
        </div>
      </div>
    </aside>
  )
}
