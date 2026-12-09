/**
 * Role-Based Route Guards (`src/components/auth/RequireRole.jsx`)
 */
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { dashboardByRole } from '../../data/navigation.js'
import { hasOrganizationWorkspace, isGlobalAdminUser, resolveUserLandingPath } from '../../data/orgWorkspace.js'
import { useAuth } from '../../context/useAuth.js'

export default function RequireRole({ role }) {
  const { currentUser, authLoading } = useAuth()
  const location = useLocation()

  if (authLoading) {
    return (
      <div
        className="page-loading-state"
        style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        Loading...
      </div>
    )
  }

  if (!currentUser) return <Navigate replace state={{ from: location.pathname }} to="/login" />
  if (currentUser.status && currentUser.status !== 'ACTIVE' && !isGlobalAdminUser(currentUser)) {
    return <Navigate replace to="/login" />
  }

  // Global Admin override: full access across all system modules and portals
  if (isGlobalAdminUser(currentUser)) return <Outlet />

  // Coordinator override: access Adviser portal + Admin user/org management
  if (currentUser.isCoordinator && (role === 'ADVISER' || role === 'ADMIN')) {
    return <Outlet />
  }

  const availableRoles = currentUser.roles ?? [currentUser.role]
  if (role === 'OFFICER') {
    const isOfficer = availableRoles.includes('OFFICER') || currentUser.role === 'OFFICER'
    if (!isOfficer) return <Navigate replace to="/access-denied" />
    if (!hasOrganizationWorkspace(currentUser)) return <Navigate replace to="/organizations" />
    return <Outlet />
  }

  if (!availableRoles.includes(role)) return <Navigate replace to="/access-denied" />
  return <Outlet />
}

export function PublicOnly({ children }) {
  const { currentUser, authLoading } = useAuth()
  if (authLoading) return null
  if (currentUser) {
    return <Navigate replace to={resolveUserLandingPath(currentUser, dashboardByRole)} />
  }
  return children
}
