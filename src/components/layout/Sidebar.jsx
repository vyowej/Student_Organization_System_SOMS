/**
 * Portal Sidebar Navigation
 *
 * Renders role-specific navigation links, optional section groupings for
 * the Student Affairs Admin portal, and mobile-only account/portal switchers.
 */
import { Fragment } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/useAuth.js'
import { formatDisplayName } from '../../data/displayName.js'
import { isGlobalAdminUser } from '../../data/orgWorkspace.js'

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
  organizations = [],
  activeOrganizationId = '',
  onSelectOrganization,
  officerPositionLabel = '',
}) {
  const navigate = useNavigate()
  const { currentUser, setActiveRole } = useAuth()
  const isGlobalAdmin = isGlobalAdminUser(currentUser)
  const isCoordinator = Boolean(currentUser?.isCoordinator)
  const roleLabel =
    role === 'Organization Officer' && officerPositionLabel
      ? officerPositionLabel
      : role

  const groupedNavigation = role === 'Student Affairs Admin'
  const navigationItems = pages.map((page) => ({
    ...page,
    section: sectionForPage(page.title),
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

  return (
    <aside aria-label={`${role} navigation`} className="sidebar" id="portal-sidebar">
      {currentUser && (
        <div className="sidebar-mobile-context">
          <div className="sidebar-mobile-user">
            <strong className="text-wrap-anywhere">{formatDisplayName(currentUser)}</strong>
            <span>{roleLabel}</span>
          </div>
          <div className="sidebar-mobile-switchers">
            <Link className="portal-switcher" onClick={onNavigate} to="/organizations">
              Directory
            </Link>
            {isGlobalAdmin && role !== 'Student Affairs Admin' && (
              <button className="portal-switcher" onClick={() => handleSwitch('ADMIN', '/admin/dashboard')} type="button">
                Admin Portal
              </button>
            )}
            {isGlobalAdmin && role !== 'Organization Adviser' && (
              <button className="portal-switcher" onClick={() => handleSwitch('ADVISER', '/adviser/dashboard')} type="button">
                Adviser View
              </button>
            )}
            {isGlobalAdmin && role !== 'Organization Officer' && (
              <button className="portal-switcher" onClick={() => handleSwitch('OFFICER', '/officer/dashboard')} type="button">
                Officer View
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

      <p className="sidebar-label">Navigation</p>
      <nav className="sidebar-nav">
        {navigationItems.map((page, index) => (
          <Fragment key={`${page.to}-${page.title}`}>
            {groupedNavigation && page.section !== navigationItems[index - 1]?.section && (
              <span className="sidebar-group-label">{page.section}</span>
            )}
            <NavLink
              className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
              onClick={onNavigate}
              to={page.to}
            >
              <span aria-hidden="true" className="nav-mark" />
              <span>{page.title}</span>
              {page.path === 'notifications' && notificationCount > 0 && (
                <span className="sidebar-notif-pill">{notificationCount}</span>
              )}
            </NavLink>
          </Fragment>
        ))}
      </nav>
      <div className="sidebar-bottom">
        Western Mindanao State University
        <br />
        Student Organization Management System
      </div>
    </aside>
  )
}
