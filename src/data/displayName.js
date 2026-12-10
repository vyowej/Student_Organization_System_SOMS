/**
 * Person Name, Initials, Role & Profile Summary Utilities
 *
 * Formats user names, avatars/initials, canonical role labels, and profile
 * summaries consistently across all UNIDOS portals (`Last, First Middle`
 * for rosters/tables and `First` for conversational greetings).
 */
const HONORIFIC_RE = /^(dr|prof|engr|atty|mr|mrs|ms|mx|rev|hon)\.?\s+/i

export function formatDisplayName(person = {}) {
  person ??= {}
  const lastName = person.lastName?.trim() || person.last_name?.trim()
  const firstName = person.firstName?.trim() || person.first_name?.trim()
  const middleName = person.middleName?.trim() || person.middle_name?.trim()
  const suffix = person.suffix?.trim()
  if (lastName && firstName) {
    return `${lastName}, ${firstName}${middleName ? ` ${middleName}` : ''}${suffix ? ` ${suffix}` : ''}`
  }
  const fallback = person.displayName?.trim() || person.name?.trim() || person.studentName?.trim() || ''
  if (fallback && suffix && !fallback.includes(suffix)) {
    return `${fallback} ${suffix}`
  }
  return fallback
}

// Short, sentence-friendly name ("Juan") for greetings. formatDisplayName() returns
// "Last, First", which reads wrongly inside a sentence.
export function formatGreetingName(person = {}) {
  person ??= {}
  const firstName = person.firstName?.trim() || person.first_name?.trim()
  if (firstName) return firstName
  const full = formatDisplayName(person)
  if (!full) return ''
  // Fallback for records that only have a combined "Last, First Middle" string.
  if (full.includes(',')) return full.split(',')[1].trim().split(/\s+/)[0] ?? full
  return full.replace(HONORIFIC_RE, '').split(/\s+/)[0]
}

/**
 * Generates uniform 2-letter uppercase initials for any person object or name string.
 * Supports both "First Last" and "Last, First Middle" formats and strips academic titles.
 */
export function getUserInitials(personOrName, fallback = 'U') {
  if (!personOrName) return fallback
  if (typeof personOrName === 'object') {
    const first = String(personOrName.firstName || personOrName.first_name || '').trim()
    const last = String(personOrName.lastName || personOrName.last_name || '').trim()
    if (first && last) {
      return `${first[0]}${last[0]}`.toUpperCase()
    }
    const display = formatDisplayName(personOrName)
    if (display) return getUserInitials(display, fallback)
    const email = String(personOrName.email || '').trim()
    if (email) return email.slice(0, 2).toUpperCase()
    return fallback
  }

  let raw = String(personOrName).trim()
  if (!raw || raw.toLowerCase() === 'unassigned') return fallback
  while (HONORIFIC_RE.test(raw)) {
    raw = raw.replace(HONORIFIC_RE, '').trim()
  }
  if (raw.includes(',')) {
    const [lastPart, firstPart] = raw.split(',').map((s) => s.trim())
    const f = firstPart?.split(/\s+/).filter(Boolean)[0] || ''
    const l = lastPart?.split(/\s+/).filter(Boolean)[0] || ''
    if (f && l) return `${f[0]}${l[0]}`.toUpperCase()
    return (f || l || raw).slice(0, 2).toUpperCase() || fallback
  }
  const parts = raw.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  }
  return (parts[0] || fallback).slice(0, 2).toUpperCase()
}

/**
 * Resolves a single canonical role label for display across Navbar, Sidebar,
 * and Profile cards so role presentation never diverges between pages.
 */
export function getCanonicalRoleLabel(user = {}, { activePortalRole = '', officerPositionLabel = '' } = {}) {
  if (activePortalRole === 'Student' || (!activePortalRole && user?.role === 'STUDENT')) {
    return 'Student'
  }
  if (activePortalRole === 'Organization Officer' || (!activePortalRole && user?.role === 'OFFICER')) {
    return officerPositionLabel ? `Officer · ${officerPositionLabel}` : 'Organization Officer'
  }
  if (activePortalRole === 'Organization Adviser' || (!activePortalRole && user?.role === 'ADVISER')) {
    return user?.isCoordinator ? 'Faculty Adviser & Coordinator' : 'Faculty Adviser'
  }
  if (activePortalRole === 'Student Affairs Admin' || user?.isGlobalAdmin || user?.role === 'ADMIN') {
    return 'Student Affairs Admin'
  }
  return user?.role || 'Portal User'
}

/**
 * Builds a single consistent profile summary object directly from `currentUser`
 * so profile details stay synchronized across every page.
 */
export function getUserProfileSummary(user = {}, options = {}) {
  const fullName = formatDisplayName(user) || user?.email || 'UNIDOS User'
  const greetingName = formatGreetingName(user) || fullName
  const initials = getUserInitials(user, 'U')
  const roleLabel = getCanonicalRoleLabel(user, options)
  const isStudentLike = Boolean(user?.studentNumber || user?.studentId || user?.role === 'STUDENT' || user?.role === 'OFFICER')
  const identifierLabel = user?.employeeNumber
    ? 'Employee ID'
    : isStudentLike
      ? 'Student Number'
      : 'Account ID'
  const identifierValue =
    user?.employeeNumber ||
    user?.studentNumber ||
    user?.studentId ||
    (user?.dbUserId || user?.id ? `USR-${user.dbUserId || user.id}` : '—')
  const programLine = [user?.program, user?.yearLevel].filter(Boolean).join(' · ')
  return {
    fullName,
    greetingName,
    initials,
    email: user?.email || '—',
    roleLabel,
    identifierLabel,
    identifierValue,
    programLine,
    status: user?.status || 'ACTIVE',
  }
}

export function getTimeGreeting(date = new Date()) {
  const hour = date.getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

/**
 * Email Validation Helpers
 */
export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export function isWmsuEmail(email) {
  return isValidEmail(email.trim()) && /^[^\s@]+@wmsu\.edu\.ph$/i.test(email.trim())
}
