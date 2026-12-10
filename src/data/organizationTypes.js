/**
 * Organization Membership Types & Private Access Helpers (`src/data/organizationTypes.js`)
 *
 * Defines the three institutional organization membership configurations:
 *   - WIDE: Accepts regular student membership applications (students join as Regular Members)
 *   - PRIVATE: Restricted access (Invite-Only, Access Code, or Eligible-Only)
 *   - OFFICER_ONLY: Only accepts applications for officer hierarchy positions (Ranks 1–7)
 */

export const ORGANIZATION_MEMBERSHIP_TYPES = [
  {
    code: 'WIDE',
    label: 'Wide Organization',
    shortLabel: 'Wide Org',
    tone: 'success',
    description:
      'Open to regular student membership applications. Approved applicants join as Regular Members (not officers).',
    studentGuidance:
      'You can apply as a Regular Member. Officer positions are appointed internally by organization leadership.',
  },
  {
    code: 'PRIVATE',
    label: 'Private Organization',
    shortLabel: 'Private Org',
    tone: 'warning',
    description:
      'Restricted membership access. Students cannot freely apply unless they meet the configured invitation, access code, or eligibility policy.',
    studentGuidance:
      'Access to this organization is restricted according to its configured private admission policy.',
  },
  {
    code: 'OFFICER_ONLY',
    label: 'Officer-Accepting-Only Organization',
    shortLabel: 'Officer-Only',
    tone: 'crimson',
    description:
      'Only accepts applications for Officer positions (Ranks 1–7). Regular non-officer membership applications are not permitted.',
    studentGuidance:
      'This organization only accepts Officer position applications. Regular member applications are not open.',
  },
]

export const PRIVATE_ACCESS_MODES = [
  {
    code: 'INVITE_ONLY',
    label: 'Invite-Only (No Public Applications)',
    shortLabel: 'Invite-Only',
    description: 'Students cannot submit applications directly; only authorized officers or advisers may enroll members.',
  },
  {
    code: 'ACCESS_CODE',
    label: 'Access Code Required',
    shortLabel: 'Access Code',
    description: 'Students must enter a valid organization access code to submit a regular membership application.',
  },
  {
    code: 'ELIGIBLE_ONLY',
    label: 'Academic Eligibility Restricted',
    shortLabel: 'Eligible-Only',
    description: 'Only students matching the organization’s configured college, department, education level, and year-level criteria may apply.',
  },
]

export function getMembershipTypeMeta(code) {
  const normalized = String(code || 'WIDE').trim().toUpperCase()
  return (
    ORGANIZATION_MEMBERSHIP_TYPES.find((item) => item.code === normalized) ||
    ORGANIZATION_MEMBERSHIP_TYPES[0]
  )
}

export function getPrivateAccessModeMeta(code) {
  const normalized = String(code || 'INVITE_ONLY').trim().toUpperCase()
  return (
    PRIVATE_ACCESS_MODES.find((item) => item.code === normalized) ||
    PRIVATE_ACCESS_MODES[0]
  )
}

export function checkStudentPrivateEligibility(student, organization) {
  if (!organization) return { eligible: false, reason: 'Organization details unavailable.' }
  if (!student) return { eligible: false, reason: 'Sign in with a verified student account to verify eligibility.' }

  if (
    (organization.scope === 'COLLEGE' || organization.scope === 'DEPARTMENT') &&
    organization.collegeId &&
    student.collegeId &&
    String(student.collegeId) !== String(organization.collegeId)
  ) {
    return {
      eligible: false,
      reason: `Restricted to students enrolled under ${organization.college || 'the designated college'}.`,
    }
  }

  if (
    organization.scope === 'DEPARTMENT' &&
    organization.departmentId &&
    student.departmentId &&
    String(student.departmentId) !== String(organization.departmentId)
  ) {
    return {
      eligible: false,
      reason: `Restricted to students enrolled under ${organization.department || 'the designated department'}.`,
    }
  }

  const studentYearNum = Number(
    student.yearLevelNumber || String(student.yearLevel || '').replace(/\D+/g, '') || 0
  )
  if (organization.minYearLevel && studentYearNum > 0 && studentYearNum < Number(organization.minYearLevel)) {
    return {
      eligible: false,
      reason: `Requires at least Year ${organization.minYearLevel} standing.`,
    }
  }
  if (organization.maxYearLevel && studentYearNum > 0 && studentYearNum > Number(organization.maxYearLevel)) {
    return {
      eligible: false,
      reason: `Open only to Year ${organization.maxYearLevel} students and below.`,
    }
  }

  return { eligible: true, reason: '' }
}
