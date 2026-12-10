/**
 * Officer Portal Navigation Bar (`src/components/layout/OfficerNavBar.jsx`)
 *
 * Renders a role- and RBAC-filtered horizontal navigation bar for the Officer
 * portal. Only navigation items the officer is authorized to access are shown,
 * alongside the active organization context, assigned hierarchy role, and any
 * active Presidential authority delegation badge.
 */
import { NavLink } from 'react-router-dom'
import Badge from '../ui/Badge.jsx'

export default function OfficerNavBar({
  pages = [],
  officerPermissions,
  activeOrganization,
  pendingApplicationsCount = 0,
}) {
  if (!officerPermissions || !Array.isArray(pages) || pages.length === 0) {
    return null
  }

  const orgLabel = activeOrganization?.acronym || activeOrganization?.name || 'Organization'
  const showDelegatedBadge = Boolean(
    officerPermissions.presidentialGrant &&
    officerPermissions.positionCode !== 'PRESIDENT' &&
    !officerPermissions.isAdminOverride
  )

  return (
    <div className="officer-navbar" role="region" aria-label="Officer workspace navigation">
      <div className="officer-navbar-meta">
        <span className="officer-navbar-org">{orgLabel}</span>
        <Badge tone={officerPermissions.positionCode === 'PRESIDENT' || officerPermissions.isAdminOverride ? 'crimson' : 'neutral'}>
          {officerPermissions.displayTitle || officerPermissions.shortLabel}
        </Badge>
        {showDelegatedBadge && (
          <Badge tone="warning">Delegated Presidential Authority</Badge>
        )}
      </div>

      <nav aria-label="Authorized officer modules" className="officer-navbar-links">
        {pages.map((page) => (
          <NavLink
            className={({ isActive }) => `officer-navbar-link${isActive ? ' active' : ''}`}
            key={page.to}
            to={page.to}
          >
            <span>{page.shortTitle || page.title}</span>
            {page.path === 'membership-requests' && pendingApplicationsCount > 0 && (
              <span className="officer-navbar-pill" aria-label={`${pendingApplicationsCount} pending applications`}>
                {pendingApplicationsCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
