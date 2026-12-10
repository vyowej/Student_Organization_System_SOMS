/**
 * Authentication Context Provider (`src/context/AuthContext.jsx`)
 *
 * Manages the active user session by authenticating directly against the
 * Express + PostgreSQL backend (`/api/users/login`, `/api/users/register`,
 * `/api/users/:id`). Supports ADMIN (global access), ADVISER (including Coordinator),
 * and OFFICER roles (Student entity/role removed from system scope).
 */
import { createContext, useCallback, useEffect, useMemo, useState } from 'react'
import { getHierarchyEntry, normalizeYearLevelOption } from '../data/officerHierarchy.js'
import { clearAuthToken, setAuthToken } from '../lib/apiBase.js'

const AuthContext = createContext(null)

const SESSION_STORAGE_KEY = 'unidos-auth-user-id-v2'
const ACTIVE_ROLE_STORAGE_KEY = 'unidos-active-portal-role'
const ACTIVE_ORG_STORAGE_KEY = 'unidos-active-org-id'

function formatPositionLabel(position, customTitle) {
  if (customTitle) return customTitle
  return getHierarchyEntry(position).title
}

function mapUserRow(row) {
  if (!row) return null
  const rawPrimaryRole = row.role || 'STUDENT'
  const isGlobalAdmin = Boolean(row.isGlobalAdmin || rawPrimaryRole === 'ADMIN')
  const isCoordinator = Boolean(row.isCoordinator || row.is_coordinator)

  const memberships = Array.isArray(row.memberships) ? row.memberships : []
  const advisedOrganizations = Array.isArray(row.advised_organizations)
    ? row.advised_organizations
    : Array.isArray(row.advisedOrganizations)
      ? row.advisedOrganizations
      : []

  const activeMemberships = memberships.filter(
    (m) => !m.status || m.status === 'ACTIVE'
  )
  const activeOfficerMemberships = activeMemberships.filter((m) => {
    const pos = String(m.rawPosition || m.position || '').trim().toUpperCase()
    return pos && pos !== 'MEMBER'
  })
  const rawRoles = Array.isArray(row.roles)
    ? row.roles
    : [rawPrimaryRole]
  const roles = new Set(rawRoles)

  if (isGlobalAdmin) {
    roles.add('ADMIN')
    roles.add('ADVISER')
    roles.add('OFFICER')
    roles.add('STUDENT')
  } else if (isCoordinator) {
    roles.add('ADVISER')
    roles.add('ADMIN')
  } else if (rawPrimaryRole === 'ADVISER') {
    roles.add('ADVISER')
  } else if (rawPrimaryRole === 'OFFICER' || activeOfficerMemberships.length > 0) {
    roles.add('OFFICER')
    roles.add('STUDENT')
  } else {
    roles.add('STUDENT')
  }

  const defaultOrgId =
    row.organizationId ||
    activeOfficerMemberships[0]?.organization_id ||
    activeOfficerMemberships[0]?.organizationId ||
    advisedOrganizations[0]?.organization_id ||
    advisedOrganizations[0]?.organizationId ||
    null

  const resolvedRole = isGlobalAdmin
    ? 'ADMIN'
    : rawPrimaryRole === 'ADVISER'
      ? 'ADVISER'
      : rawPrimaryRole === 'OFFICER'
        ? 'OFFICER'
        : 'STUDENT'

  const organizationRoles = Array.isArray(row.organizationRoles)
    ? row.organizationRoles
        .filter((r) => String(r.rawPosition || r.position || '').trim().toUpperCase() !== 'MEMBER')
        .map((r) => ({
          ...r,
          rawPosition: r.rawPosition || r.position,
        }))
    : activeOfficerMemberships.map((m) => ({
        id: m.id,
        organizationId: m.organization_id || m.organizationId,
        organizationName: m.organization_name || m.organizationName,
        acronym: m.acronym || m.organizationAcronym,
        rawPosition: m.rawPosition || m.position,
        position: formatPositionLabel(m.position, m.custom_title || m.customTitle),
        committee: m.committee || getHierarchyEntry(m.position).defaultCommittee,
      }))

  const resolvedDbId = row.user_id ?? row.id ?? row.userId
  const resolvedEmployeeNumber = row.employeeNumber || row.employee_number || ''
  const resolvedStudentNumber =
    row.studentId ||
    row.student_number ||
    row.studentNumber ||
    ''

  return {
    id: resolvedDbId,
    userId: resolvedDbId,
    dbUserId: row.id ?? row.user_id,
    studentRecordId: row.studentRecordId ?? row.studentDbId ?? row.student_db_id ?? row.student_id ?? null,
    studentDbId: row.studentDbId ?? row.student_db_id ?? row.student_id ?? null,
    adviserRecordId: row.adviserRecordId ?? row.adviserDbId ?? row.adviser_db_id ?? row.adviser_id ?? null,
    adviserDbId: row.adviserDbId ?? row.adviser_db_id ?? row.adviser_id ?? null,
    isGlobalAdmin,
    isCoordinator,
    corFileName: row.corFileName || row.cor_file_name || null,
    hasCor: Boolean(row.hasCor || row.has_cor || row.corFileName || row.cor_file_name),
    studentId: resolvedStudentNumber,
    studentNumber: resolvedStudentNumber,
    employeeNumber: resolvedEmployeeNumber,
    title: row.title || row.adviserTitle || row.adviser_title || '',
    adviserTitle: row.adviserTitle || row.adviser_title || row.title || '',
    firstName: row.firstName || row.first_name || '',
    middleName: row.middleName || row.middle_name || '',
    lastName: row.lastName || row.last_name || '',
    suffix: row.suffix || '',
    name: row.name || row.displayName || `${row.lastName || row.last_name || ''}, ${row.firstName || row.first_name || ''}${row.middleName || row.middle_name ? ` ${row.middleName || row.middle_name}` : ''}${row.suffix ? ` ${row.suffix}` : ''}`.replace(/^,\s*/, ''),
    displayName: row.displayName || `${row.lastName || row.last_name || ''}, ${row.firstName || row.first_name || ''}${row.middleName || row.middle_name ? ` ${row.middleName || row.middle_name}` : ''}${row.suffix ? ` ${row.suffix}` : ''}`.replace(/^,\s*/, ''),
    email: row.email || '',
    role: resolvedRole,
    roles: Array.from(roles),
    status: row.status || 'ACTIVE',
    mustChangePassword: Boolean(row.mustChangePassword || row.must_change_password),
    onboardingRequired: Boolean(row.onboardingRequired || row.status === 'INACTIVE'),
    yearLevel: row.yearLevel
      ? normalizeYearLevelOption(row.yearLevel)
      : row.year_level
        ? normalizeYearLevelOption(row.year_level)
        : '',
    yearLevelNumber: row.yearLevelNumber || row.year_level || null,
    programId: row.programId || row.program_id || null,
    program: row.program || row.program_name || row.program_acronym || '',
    programName: row.programName || row.program_name || '',
    programAcronym: row.programAcronym || row.program_acronym || '',
    programCode: row.programCode || row.program_code || '',
    departmentId: row.departmentId || row.department_id || null,
    department: row.department || row.department_name || '',
    collegeId: row.collegeId || row.college_id || null,
    college: row.college || row.college_name || '',
    organizationId: defaultOrgId,
    organizationName: row.organizationName || null,
    position: row.position || activeOfficerMemberships[0]?.position || null,
    customTitle: row.customTitle || activeOfficerMemberships[0]?.customTitle || activeOfficerMemberships[0]?.custom_title || null,
    committee: row.committee || activeOfficerMemberships[0]?.committee || null,
    organizationRoles,
    memberships,
    advisedOrganizations,
  }
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)

  const refreshCurrentUser = useCallback(async () => {
    try {
      const response = await fetch('/api/users/me')
      if (!response.ok) {
        sessionStorage.removeItem(SESSION_STORAGE_KEY)
        if (typeof localStorage !== 'undefined') localStorage.removeItem(SESSION_STORAGE_KEY)
        clearAuthToken()
        setCurrentUser(null)
        setAuthLoading(false)
        return null
      }
      const data = await response.json()
      const mapped = mapUserRow(data)
      const storedRole = sessionStorage.getItem(ACTIVE_ROLE_STORAGE_KEY)
      const storedOrgRaw = sessionStorage.getItem(ACTIVE_ORG_STORAGE_KEY)
      setCurrentUser((prev) => {
        const preferredRole = prev?.role || storedRole
        const resolvedRole = preferredRole && mapped.roles.includes(preferredRole) ? preferredRole : mapped.role
        const preferredOrg = prev?.organizationId ?? (storedOrgRaw ? (Number(storedOrgRaw) || storedOrgRaw) : null)
        return {
          ...mapped,
          role: resolvedRole,
          organizationId: preferredOrg ?? mapped.organizationId,
        }
      })
      setAuthLoading(false)
      return mapped
    } catch {
      setAuthLoading(false)
      return null
    }
  }, [])

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) refreshCurrentUser()
    })
    return () => {
      active = false
    }
  }, [refreshCurrentUser])

  const login = useCallback(async (identifier, password, rememberMe = false) => {
    try {
      const trimmed = String(identifier || '').trim()
      const response = await fetch('/api/users/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: trimmed,
          email: trimmed,
          password,
          rememberMe: Boolean(rememberMe),
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        return {
          ok: false,
          code: payload.code || null,
          rejectionReason: payload.rejectionReason || null,
          canResubmit: Boolean(payload.canResubmit),
          email: payload.email || null,
          error: payload.error || 'Invalid credentials or account not found.',
        }
      }
      if (payload.token) {
        setAuthToken(payload.token, rememberMe)
      }
      const mapped = mapUserRow(payload)
      sessionStorage.removeItem(ACTIVE_ROLE_STORAGE_KEY)
      sessionStorage.removeItem(ACTIVE_ORG_STORAGE_KEY)
      if (mapped?.id) {
        sessionStorage.setItem(SESSION_STORAGE_KEY, String(mapped.id))
        if (typeof localStorage !== 'undefined') {
          if (rememberMe) localStorage.setItem(SESSION_STORAGE_KEY, String(mapped.id))
          else localStorage.removeItem(SESSION_STORAGE_KEY)
        }
      }
      setCurrentUser(mapped)
      return { ok: true, user: mapped }
    } catch {
      return {
        ok: false,
        error: 'Unable to reach the backend server. Please verify the API and PostgreSQL database are running.',
      }
    }
  }, [])

  const registerStudent = useCallback(async (registrationPayload) => {
    try {
      const response = await fetch('/api/users/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...registrationPayload,
          account_type: 'STUDENT',
          role: 'STUDENT',
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        return {
          ok: false,
          error: payload.error || 'Unable to register student account.',
        }
      }
      if (payload.pendingApproval || payload.status === 'PENDING') {
        return {
          ok: true,
          pendingApproval: true,
          message: payload.message || 'Registration submitted. Your COR is pending administrator review.',
          user: mapUserRow(payload),
        }
      }
      if (payload.token) {
        setAuthToken(payload.token, false)
      }
      const mapped = mapUserRow(payload)
      sessionStorage.removeItem(ACTIVE_ROLE_STORAGE_KEY)
      sessionStorage.removeItem(ACTIVE_ORG_STORAGE_KEY)
      if (mapped?.id) {
        sessionStorage.setItem(SESSION_STORAGE_KEY, String(mapped.id))
      }
      setCurrentUser(mapped)
      return { ok: true, pendingApproval: false, user: mapped }
    } catch {
      return {
        ok: false,
        error: 'Unable to reach the backend server. Please verify the API and PostgreSQL database are running.',
      }
    }
  }, [])

  const registerTeacher = useCallback(async (registrationPayload) => {
    try {
      const response = await fetch('/api/users/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...registrationPayload,
          account_type: 'TEACHER',
          role: 'ADVISER',
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        return {
          ok: false,
          error: payload.error || 'Unable to register teacher account.',
        }
      }
      if (payload.token) {
        setAuthToken(payload.token, false)
      }
      const mapped = mapUserRow(payload)
      sessionStorage.removeItem(ACTIVE_ROLE_STORAGE_KEY)
      sessionStorage.removeItem(ACTIVE_ORG_STORAGE_KEY)
      if (mapped?.id) {
        sessionStorage.setItem(SESSION_STORAGE_KEY, String(mapped.id))
      }
      setCurrentUser(mapped)
      return {
        ok: true,
        user: mapped,
        adviserRequestPending: Boolean(payload.adviserRequestPending),
      }
    } catch {
      return {
        ok: false,
        error: 'Unable to reach the backend server. Please verify the API and PostgreSQL database are running.',
      }
    }
  }, [])

  const logout = useCallback(() => {
    if (currentUser?.id) {
      fetch('/api/users/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }).catch(() => null)
    }
    clearAuthToken()
    sessionStorage.removeItem(SESSION_STORAGE_KEY)
    sessionStorage.removeItem(ACTIVE_ROLE_STORAGE_KEY)
    sessionStorage.removeItem(ACTIVE_ORG_STORAGE_KEY)
    if (typeof localStorage !== 'undefined') localStorage.removeItem(SESSION_STORAGE_KEY)
    setCurrentUser(null)
  }, [currentUser?.id])

  const requestPasswordReset = useCallback(async (payload) => {
    try {
      const response = await fetch('/api/users/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to process password reset request.' }
      }
      return { ok: true, ...data }
    } catch {
      return {
        ok: false,
        error: 'Unable to reach the backend server. Please verify the API and PostgreSQL database are running.',
      }
    }
  }, [])

  const sendPasswordResetOtp = useCallback(async (email) => {
    try {
      const response = await fetch('/api/users/forgot-password/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to send verification code.' }
      }
      return { ok: true, ...data }
    } catch {
      return {
        ok: false,
        error: 'Unable to reach the backend server. Please verify the API and PostgreSQL database are running.',
      }
    }
  }, [])

  const verifyPasswordResetOtp = useCallback(async ({ email, otpCode, studentOrEmployeeId, newPassword }) => {
    try {
      const response = await fetch('/api/users/forgot-password/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          otp_code: otpCode,
          student_or_employee_id: studentOrEmployeeId || undefined,
          new_password: newPassword,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to verify code and reset password.' }
      }
      return { ok: true, ...data }
    } catch {
      return {
        ok: false,
        error: 'Unable to reach the backend server. Please verify the API and PostgreSQL database are running.',
      }
    }
  }, [])

  const resubmitStudentRegistration = useCallback(async (resubmitPayload) => {
    try {
      const response = await fetch('/api/users/register/resubmit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resubmitPayload),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        return {
          ok: false,
          error: payload.error || 'Unable to resubmit student registration.',
        }
      }
      return {
        ok: true,
        pendingApproval: true,
        message: payload.message || 'Registration resubmitted for administrator approval.',
      }
    } catch {
      return {
        ok: false,
        error: 'Unable to reach the backend server. Please verify the API and PostgreSQL database are running.',
      }
    }
  }, [])

  const checkEmailAvailability = useCallback(async (email) => {
    const clean = String(email || '').trim()
    if (!clean) return { available: false, error: 'Email is required.' }
    try {
      const response = await fetch(`/api/users/check-email?email=${encodeURIComponent(clean)}`)
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { available: false, error: payload.error || 'Unable to verify email availability.' }
      }
      return payload
    } catch {
      return { available: true }
    }
  }, [])

  const updateOwnProfile = useCallback(async (updates = {}) => {
    const targetUserId = currentUser?.dbUserId || currentUser?.id
    if (!targetUserId) {
      return { ok: false, error: 'Sign in required to update your profile.' }
    }
    try {
      const response = await fetch(`/api/users/${targetUserId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: payload.error || 'Unable to update your profile.' }
      }
      const mapped = mapUserRow(payload)
      setCurrentUser((prev) => {
        if (!prev) return mapped
        return {
          ...mapped,
          role: mapped.roles.includes(prev.role) ? prev.role : mapped.role,
          organizationId: prev.organizationId ?? mapped.organizationId,
        }
      })
      return { ok: true, user: mapped }
    } catch {
      return { ok: false, error: 'Unable to reach the backend server. Please try again.' }
    }
  }, [currentUser?.dbUserId, currentUser?.id])

  const setActiveRole = useCallback((nextRole, organizationId) => {
    if (!currentUser) return false
    const allowed = currentUser.roles || [currentUser.role]
    const coordinatorAllowed = currentUser.isCoordinator && ['ADVISER', 'ADMIN'].includes(nextRole)
    if (!currentUser.isGlobalAdmin && !coordinatorAllowed && !allowed.includes(nextRole)) return false
    const nextOrgId =
      organizationId !== undefined
        ? organizationId
        : (currentUser.organizationId || currentUser.organizationRoles?.[0]?.organizationId || null)
    sessionStorage.setItem(ACTIVE_ROLE_STORAGE_KEY, nextRole)
    if (nextOrgId !== null && nextOrgId !== undefined && nextOrgId !== '') {
      sessionStorage.setItem(ACTIVE_ORG_STORAGE_KEY, String(nextOrgId))
    }
    setCurrentUser((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        role: nextRole,
        organizationId:
          organizationId !== undefined
            ? organizationId
            : (prev.organizationId || prev.organizationRoles?.[0]?.organizationId || null),
      }
    })
    return true
  }, [currentUser])

  const value = useMemo(() => ({
    currentUser,
    authLoading,
    login,
    logout,
    registerStudent,
    resubmitStudentRegistration,
    checkEmailAvailability,
    registerTeacher,
    registerOfficer: registerStudent,
    refreshCurrentUser,
    updateOwnProfile,
    requestPasswordReset,
    sendPasswordResetOtp,
    verifyPasswordResetOtp,
    switchRole: setActiveRole,
    setActiveRole,
  }), [
    currentUser,
    authLoading,
    login,
    logout,
    registerStudent,
    resubmitStudentRegistration,
    checkEmailAvailability,
    registerTeacher,
    refreshCurrentUser,
    updateOwnProfile,
    requestPasswordReset,
    sendPasswordResetOtp,
    verifyPasswordResetOtp,
    setActiveRole,
  ])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export default AuthContext
