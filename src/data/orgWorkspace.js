/**
 * Shared Organization Workspace & Access Helpers (`src/data/orgWorkspace.js`)
 *
 * Centralizes active-organization resolution and workspace-eligibility checks
 * so route guards and Officer pages share one source of truth.
 */

export function isGlobalAdminUser(user) {
  if (!user) return false
  const roles = user.roles ?? [user.role]
  return Boolean(user.isGlobalAdmin || user.role === 'ADMIN' || roles.includes('ADMIN'))
}

export function hasOrganizationWorkspace(user) {
  if (!user) return false
  if (isGlobalAdminUser(user) || user.role === 'ADVISER') return true
  return Boolean(
    user.organizationId ||
    (Array.isArray(user.organizationRoles) && user.organizationRoles.length > 0),
  )
}

export function hasOfficerAccess(user) {
  if (!user) return false
  if (isGlobalAdminUser(user)) return true
  const roles = user.roles ?? [user.role]
  const hasOfficerRole = user.role === 'OFFICER' || roles.includes('OFFICER')
  return Boolean(hasOfficerRole && hasOrganizationWorkspace(user))
}

export function hasStudentAccess(user) {
  if (!user) return false
  if (isGlobalAdminUser(user)) return true
  const roles = user.roles ?? [user.role]
  return Boolean(
    user.role === 'STUDENT' ||
    user.role === 'OFFICER' ||
    roles.includes('STUDENT') ||
    roles.includes('OFFICER') ||
    user.studentRecordId ||
    user.studentDbId,
  )
}

export function resolveUserLandingPath(user, dashboardByRole) {
  if (!user) return '/login'
  if (user.status === 'INACTIVE' || user.onboardingRequired) {
    return '/activate-account'
  }
  if (user.role === 'OFFICER' && !hasOrganizationWorkspace(user)) {
    return '/organizations'
  }
  return dashboardByRole?.[user.role] || '/organizations'
}

export const FALLBACK_ORGANIZATION = Object.freeze({
  name: 'Your Organization',
  acronym: 'ORG',
})

export function resolveActiveOrganization(organizations = [], currentUser = null, fallback = null) {
  const list = Array.isArray(organizations) ? organizations : []
  const targetId = currentUser?.organizationId
  if (targetId !== undefined && targetId !== null && targetId !== '') {
    const matched = list.find((item) => String(item.id) === String(targetId))
    if (matched) return matched
  }
  return list[0] || fallback
}
