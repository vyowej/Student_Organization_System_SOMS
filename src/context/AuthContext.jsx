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

const AuthContext = createContext(null)

const SESSION_STORAGE_KEY = 'unidos-auth-user-id-v2'

function formatPositionLabel(position, customTitle) {
  if (customTitle) return customTitle
  return getHierarchyEntry(position).title
}

function mapUserRow(row) {
  if (!row) return null
  const rawPrimaryRole = row.role === 'STUDENT' ? 'OFFICER' : (row.role || 'OFFICER')
  const isGlobalAdmin = Boolean(row.isGlobalAdmin || rawPrimaryRole === 'ADMIN')
  const isCoordinator = Boolean(
    row.isCoordinator ||
    row.is_coordinator ||
    String(row.email || '').trim().toLowerCase() === 'marjorie.rojas@wmsu.edu.ph'
  )

  const memberships = Array.isArray(row.memberships) ? row.memberships : []
  const advisedOrganizations = Array.isArray(row.advised_organizations)
    ? row.advised_organizations
    : Array.isArray(row.advisedOrganizations)
      ? row.advisedOrganizations
      : []

  const activeMemberships = memberships.filter(
    (m) => !m.status || m.status === 'ACTIVE'
  )
  const rawRoles = Array.isArray(row.roles)
    ? row.roles.map((r) => (r === 'STUDENT' ? 'OFFICER' : r))
    : [rawPrimaryRole]
  const roles = new Set(rawRoles)
  roles.delete('STUDENT')

  if (isGlobalAdmin) {
    roles.add('ADMIN')
    roles.add('ADVISER')
    roles.add('OFFICER')
  } else if (isCoordinator) {
    roles.add('ADVISER')
    roles.add('ADMIN')
  } else if (rawPrimaryRole === 'ADVISER') {
    roles.add('ADVISER')
  } else {
    roles.add('OFFICER')
  }

  const defaultOrgId =
    row.organizationId ||
    activeMemberships[0]?.organization_id ||
    activeMemberships[0]?.organizationId ||
    memberships[0]?.organization_id ||
    memberships[0]?.organizationId ||
    advisedOrganizations[0]?.organization_id ||
    advisedOrganizations[0]?.organizationId ||
    null

  const resolvedRole = isGlobalAdmin
    ? 'ADMIN'
    : rawPrimaryRole === 'ADVISER'
      ? 'ADVISER'
      : 'OFFICER'

  const organizationRoles = Array.isArray(row.organizationRoles) && row.organizationRoles.length > 0
    ? row.organizationRoles.map((r) => ({
        ...r,
        rawPosition: r.rawPosition || r.position,
      }))
    : activeMemberships.map((m) => ({
        id: m.id,
        organizationId: m.organization_id || m.organizationId,
        organizationName: m.organization_name || m.organizationName,
        acronym: m.acronym || m.organizationAcronym,
        rawPosition: m.rawPosition || m.position,
        position: formatPositionLabel(m.position, m.custom_title || m.customTitle),
        committee: m.committee || getHierarchyEntry(m.position).defaultCommittee,
      }))

  const resolvedDbId = row.user_id ?? row.id ?? row.userId
  const resolvedStudentNumber =
    row.studentId ||
    row.student_number ||
    row.studentNumber ||
    row.employeeNumber ||
    row.employee_number ||
    (resolvedDbId ? `${resolvedDbId}` : '')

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
    studentId: resolvedStudentNumber,
    studentNumber: resolvedStudentNumber,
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
    yearLevel: row.yearLevel
      ? normalizeYearLevelOption(row.yearLevel)
      : row.year_level
        ? normalizeYearLevelOption(row.year_level)
        : '',
    yearLevelNumber: row.yearLevelNumber || row.year_level || null,
    programId: row.programId || row.program_id || null,
    program: row.program || row.program_name || row.program_acronym || '',
    programCode: row.programCode || row.program_code || '',
    departmentId: row.departmentId || row.department_id || null,
    department: row.department || row.department_name || '',
    collegeId: row.collegeId || row.college_id || null,
    college: row.college || row.college_name || '',
    organizationId: defaultOrgId,
    organizationName: row.organizationName || null,
    position: row.position || activeMemberships[0]?.position || null,
    customTitle: row.customTitle || activeMemberships[0]?.customTitle || activeMemberships[0]?.custom_title || null,
    committee: row.committee || activeMemberships[0]?.committee || null,
    organizationRoles,
    memberships,
    advisedOrganizations,
  }
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)

  const refreshCurrentUser = useCallback(async (userIdToFetch) => {
    const targetId = userIdToFetch ?? currentUser?.id ?? currentUser?.userId
    if (!targetId || targetId === 'undefined' || targetId === 'null') {
      setAuthLoading(false)
      return null
    }
    try {
      const response = await fetch(`/api/users/${targetId}`)
      if (!response.ok) {
        sessionStorage.removeItem(SESSION_STORAGE_KEY)
        if (typeof localStorage !== 'undefined') localStorage.removeItem(SESSION_STORAGE_KEY)
        setCurrentUser(null)
        setAuthLoading(false)
        return null
      }
      const data = await response.json()
      const mapped = mapUserRow(data)
      setCurrentUser((prev) => {
        if (!prev) return mapped
        return {
          ...mapped,
          role: mapped.roles.includes(prev.role) ? prev.role : mapped.role,
          organizationId: prev.organizationId ?? mapped.organizationId,
        }
      })
      setAuthLoading(false)
      return mapped
    } catch {
      setAuthLoading(false)
      return null
    }
  }, [currentUser?.id, currentUser?.userId])

  useEffect(() => {
    const savedId =
      sessionStorage.getItem(SESSION_STORAGE_KEY) ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem(SESSION_STORAGE_KEY) : null)
    if (savedId && savedId !== 'undefined' && savedId !== 'null') {
      refreshCurrentUser(savedId)
    } else {
      setAuthLoading(false)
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
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        return {
          ok: false,
          error: payload.error || 'Invalid credentials or account not found.',
        }
      }
      const mapped = mapUserRow(payload)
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
      const mapped = mapUserRow(payload)
      if (mapped?.id) {
        sessionStorage.setItem(SESSION_STORAGE_KEY, String(mapped.id))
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
      const mapped = mapUserRow(payload)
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
        body: JSON.stringify({ user_id: currentUser.id }),
      }).catch(() => null)
    }
    sessionStorage.removeItem(SESSION_STORAGE_KEY)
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

  const setActiveRole = useCallback((nextRole, organizationId) => {
    if (!currentUser || nextRole === 'STUDENT') return false
    const allowed = currentUser.roles || [currentUser.role]
    if (!currentUser.isGlobalAdmin && !allowed.includes(nextRole)) return false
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
    registerTeacher,
    registerOfficer: registerStudent,
    refreshCurrentUser,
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
    registerTeacher,
    refreshCurrentUser,
    requestPasswordReset,
    sendPasswordResetOtp,
    verifyPasswordResetOtp,
    setActiveRole,
  ])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export default AuthContext
