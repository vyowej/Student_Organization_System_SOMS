/**
 * Role-Based Route Guards (`src/components/auth/RequireRole.jsx`)
 */
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { dashboardByRole } from '../../data/navigation.js'
import {
  hasOfficerAccess,
  hasOrganizationWorkspace,
  hasStudentAccess,
  isGlobalAdminUser,
  resolveUserLandingPath,
} from '../../data/orgWorkspace.js'
import { canAccessOfficerRoute, getOfficerPermissions } from '../../data/officerPermissions.js'
import { useAuth } from '../../context/useAuth.js'
import { usePortalData } from '../../context/usePortalData.js'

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
  if (currentUser.status === 'INACTIVE' || currentUser.onboardingRequired) {
    return <Navigate replace to="/activate-account" />
  }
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
    if (!hasOfficerAccess(currentUser)) {
      const hasOfficerRole = availableRoles.includes('OFFICER') || currentUser.role === 'OFFICER'
      if (hasOfficerRole && !hasOrganizationWorkspace(currentUser)) {
        return <Navigate replace to="/organizations" />
      }
      return <Navigate replace to="/access-denied" />
    }
    return <Outlet />
  }

  if (role === 'STUDENT') {
    if (!hasStudentAccess(currentUser)) return <Navigate replace to="/access-denied" />
    return <Outlet />
  }

  if (!availableRoles.includes(role)) return <Navigate replace to="/access-denied" />
  return <Outlet />
}

export function RequireOfficerPermission({ routePath, children }) {
  const { currentUser, authLoading } = useAuth()
  const portalData = usePortalData()
  const location = useLocation()

  if (authLoading || portalData?.loading) {
    return (
      <div
        className="page-loading-state"
        style={{ minHeight: '40vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        Verifying permissions...
      </div>
    )
  }

  if (!currentUser) {
    return <Navigate replace state={{ from: location.pathname }} to="/login" />
  }

  if (isGlobalAdminUser(currentUser)) {
    return children
  }

  const activeOrgId = currentUser?.organizationId || portalData?.adminOrganizations?.[0]?.id || ''
  const officerPermissions = getOfficerPermissions(
    currentUser,
    activeOrgId,
    portalData?.officerMembers || [],
    portalData?.rbacByOrganization || {},
  )

  if (!canAccessOfficerRoute(officerPermissions, routePath)) {
    return (
      <Navigate
        replace
        state={{
          from: location.pathname,
          reason: `Your current role (${officerPermissions.displayTitle || officerPermissions.positionTitle}) does not have RBAC permission to access this module.`,
        }}
        to="/access-denied"
      />
    )
  }

  return children
}

export function PublicOnly({ children }) {
  const { currentUser, authLoading } = useAuth()
  if (authLoading) return null
  if (currentUser) {
    return <Navigate replace to={resolveUserLandingPath(currentUser, dashboardByRole)} />
  }
  return children
}
