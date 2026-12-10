/**
 * Shared Portal Data Context (`src/context/PortalDataContext.jsx`)
 *
 * Synchronizes Student, Officer, Adviser, and Admin portals with the PostgreSQL
 * database (`database/student_org_db.sql`) via Express REST API endpoints (`/api/*`).
 * All hardcoded fake data arrays and localStorage mock databases have been removed.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import PortalDataContext from './usePortalData.js'
import { useAuth } from './useAuth.js'
import { adminDefaultSettings } from '../data/navigation.js'
import { getHierarchyEntry, normalizeYearLevelOption } from '../data/officerHierarchy.js'

function formatDisplayDate(isoValue) {
  if (!isoValue) return ''
  const parsed = new Date(isoValue)
  if (Number.isNaN(parsed.getTime())) return String(isoValue)
  return parsed.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

function formatDisplayTime(isoValue) {
  if (!isoValue) return ''
  const parsed = new Date(isoValue)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  })
}

function formatDisplayDateTime(isoValue) {
  if (!isoValue) return ''
  const parsed = new Date(isoValue)
  if (Number.isNaN(parsed.getTime())) return String(isoValue)
  return `${formatDisplayDate(isoValue)}, ${formatDisplayTime(isoValue)}`
}

function formatOrgCategoryLabel(orgType) {
  if (!orgType) return 'Academic'
  const map = {
    ACADEMIC: 'Academic',
    STUDENT_COUNCIL: 'Student Council',
    NON_ACADEMIC: 'Leadership',
    LEADERSHIP: 'Leadership',
    TECHNOLOGY: 'Technology',
    SOCIO_CIVIC: 'Socio-Civic',
    RELIGIOUS: 'Religious',
    SPORTS: 'Sports',
    SPORTS_RECREATION: 'Sports & Recreation',
    CULTURAL: 'Cultural',
    SPECIAL_INTEREST: 'Special Interest',
    PUBLICATION: 'Publication',
    FRATERNITY_SORORITY: 'Fraternity / Sorority',
    OTHER: 'Other',
  }
  return map[String(orgType).toUpperCase()] || orgType
}

function formatPositionLabel(position, customTitle) {
  if (customTitle) return customTitle
  return getHierarchyEntry(position).title
}

function formatRoleLabel(role) {
  const map = {
    STUDENT: 'Student',
    OFFICER: 'Organization Officer',
    ADVISER: 'Faculty Adviser',
    ADMIN: 'Student Affairs Admin',
  }
  return map[String(role || '').toUpperCase()] || role || 'Student'
}

function normalizeAnnouncement(a) {
  const annId = a.announcement_id ?? a.id
  return {
    id: annId,
    announcementId: annId,
    organizationId: a.organization_id,
    organizationName: a.organization_name || 'Organization',
    title: a.title,
    description: a.content,
    content: a.content,
    date: formatDisplayDate(a.published_at || a.created_at),
    datePosted: a.published_at || a.created_at,
    lastUpdated: a.updated_at || a.published_at || a.created_at,
    isPinned: Boolean(a.is_pinned),
    status: a.status || (a.published_at ? 'PUBLISHED' : 'DRAFT'),
    postedBy: a.first_name
      ? `${a.last_name}, ${a.first_name}`
      : a.author_first_name
        ? `${a.author_last_name}, ${a.author_first_name}`
        : 'Organization Officer',
  }
}

function normalizeOrganization(row, allMembers = [], allAnnouncements = [], allDocuments = []) {
  const orgId = row.organization_id ?? row.id
  const orgMembers = allMembers.filter((m) => String(m.organization_id) === String(orgId) && m.status === 'ACTIVE')
  const officers = orgMembers
    .filter((m) => m.position && m.position !== 'MEMBER')
    .map((m) => ({
      id: m.membership_id ?? m.id,
      studentId: m.student_number || String(m.student_id),
      firstName: m.first_name,
      middleName: m.middle_name || '',
      lastName: m.last_name,
      suffix: m.suffix || '',
      name: `${m.last_name}, ${m.first_name}${m.suffix ? ` ${m.suffix}` : ''}`,
      position: formatPositionLabel(m.position, m.custom_title),
      rawPosition: m.position,
      committee: m.committee || getHierarchyEntry(m.position).defaultCommittee,
      hierarchyRank: getHierarchyEntry(m.position).rank,
      status: m.status || 'ACTIVE',
    }))
    .sort((a, b) => a.hierarchyRank - b.hierarchyRank)

  const orgAnnouncements = allAnnouncements
    .filter((a) => String(a.organization_id) === String(orgId))
    .map(normalizeAnnouncement)

  const orgApprovedDocs = allDocuments.filter(
    (d) => String(d.organization_id) === String(orgId) && d.status === 'APPROVED'
  )
  const orgDocs = orgApprovedDocs.map((d) => d.title)
  const publicDocuments = orgApprovedDocs.map((d) => normalizeDocument(d))

  const adviserName = row.adviser_name || (row.adviser_last_name && row.adviser_first_name
    ? `${row.adviser_last_name}, ${row.adviser_first_name}${row.adviser_suffix ? ` ${row.adviser_suffix}` : ''}`
    : row.adviser_first_name
      ? row.adviser_first_name
      : 'Unassigned')

  const activeCount = Number(row.active_members ?? row.member_count ?? orgMembers.length ?? 0)
  const regularMembersList = orgMembers
    .filter((m) => !m.position || m.position === 'MEMBER')
    .map((m) => ({
      id: m.membership_id ?? m.id,
      studentId: m.student_number || String(m.student_id),
      name: `${m.last_name}, ${m.first_name}${m.suffix ? ` ${m.suffix}` : ''}`,
      position: 'Regular Member',
      rawPosition: 'MEMBER',
      status: m.status || 'ACTIVE',
    }))
  const activeOfficersCount = Number(row.active_officers ?? officers.length ?? 0)
  const regularMembersCount = Number(row.regular_members ?? regularMembersList.length ?? Math.max(activeCount - officers.length, 0))

  return {
    id: orgId,
    organizationId: orgId,
    name: row.name,
    acronym: row.acronym || row.name?.slice(0, 4)?.toUpperCase() || 'ORG',
    category: row.category || formatOrgCategoryLabel(row.org_type || row.type),
    orgType: row.org_type || row.type,
    membershipType: String(row.membership_type || 'WIDE').toUpperCase(),
    privateAccessMode: String(row.private_access_mode || 'INVITE_ONLY').toUpperCase(),
    privateAccessCode: row.private_access_code || '',
    hasPrivateAccessCode: Boolean(row.has_private_access_code),
    privateAccessNotes: row.private_access_notes || '',
    scope: row.scope,
    collegeId: row.college_id,
    college: row.college_name || 'University-wide',
    collegeCode: row.college_code || row.college_acronym || '',
    departmentId: row.department_id,
    department: row.department_name || '',
    departmentCode: row.department_code || row.department_acronym || '',
    description: row.description || row.mission || 'Official WMSU student organization.',
    mission: row.mission || 'Not provided.',
    vision: row.vision || 'Not provided.',
    officialEmail: row.official_email || '',
    contactNumber: row.contact_number || '',
    socialMedia: row.social_media || '',
    logo: row.logo || '',
    adviserId: row.current_adviser_id || row.adviser_id || null,
    adviserUserId: row.adviser_user_id || null,
    adviserEmail: row.adviser_email || null,
    adviser: adviserName,
    adviserStatus: (row.current_adviser_id || row.adviser_id || (adviserName && adviserName !== 'Unassigned')) ? 'ACTIVE' : 'UNASSIGNED',
    status: row.status || 'ACTIVE',
    accreditationStatus: row.accreditation_status || row.status || 'PENDING',
    eligibleLevel: row.eligible_level || 'UNDERGRADUATE',
    minYearLevel: row.min_year_level ?? null,
    maxYearLevel: row.max_year_level ?? null,
    eligibilityNotes: row.eligibility_notes || '',
    memberCount: activeCount,
    activeMembers: activeCount,
    activeOfficersCount,
    regularMembersCount,
    regularMembers: regularMembersList,
    upcomingEventsCount: Number(row.upcoming_events_count ?? 0),
    establishedDate: formatDisplayDate(row.established_date || row.created_at),
    createdAt: row.created_at,
    officers,
    announcements: orgAnnouncements,
    documents: orgDocs,
    publicDocuments,
  }
}

function normalizeEvent(row) {
  const evtId = row.event_id ?? row.id
  const startDt = row.start_datetime ?? row.start_date
  const endDt = row.end_datetime ?? row.end_date
  const startTime = formatDisplayTime(startDt)
  const endTime = formatDisplayTime(endDt)
  const timeRange = startTime && endTime ? `${startTime} – ${endTime}` : startTime || 'TBA'
  const rawStatus = row.status || 'SUBMITTED'
  const mappedStatus = rawStatus === 'PENDING' ? 'SUBMITTED' : rawStatus

  const complianceFileName = row.compliance_file_name
    ? String(row.compliance_file_name).trim()
    : (Array.isArray(row.supporting_documents) && row.supporting_documents[0] ? String(row.supporting_documents[0]).trim() : '')
  const rawDocs = Array.isArray(row.supporting_documents)
    ? row.supporting_documents.map((d) => String(d || '').trim()).filter(Boolean)
    : []
  const supportingDocuments = complianceFileName
    ? [complianceFileName, ...rawDocs.filter((d) => d !== complianceFileName)]
    : rawDocs

  const hasEnded =
    Boolean(row.registration_closed) ||
    ['COMPLETED', 'CANCELLED'].includes(rawStatus) ||
    Boolean(endDt && !Number.isNaN(new Date(endDt).getTime()) && new Date(endDt).getTime() <= Date.now())

  const rawMaxCap = row.max_participants ?? row.capacity
  const maxCap =
    rawMaxCap !== null && rawMaxCap !== undefined && rawMaxCap !== '' ? Number(rawMaxCap) : null

  return {
    id: evtId,
    eventId: evtId,
    organizationId: row.organization_id,
    organizationName: row.organization_name || 'Campus Organization',
    organizationAcronym: row.organization_acronym || '',
    title: row.title,
    description: row.description || '',
    venue: row.location || row.venue || 'WMSU Campus',
    location: row.location || row.venue || 'WMSU Campus',
    startDatetime: startDt,
    endDatetime: endDt,
    date: formatDisplayDate(startDt),
    submittedDate: formatDisplayDate(row.created_at),
    startTime,
    endTime,
    time: timeRange,
    category: row.category || row.event_type || formatOrgCategoryLabel(row.organization_type),
    eventType: row.event_type || row.category || formatOrgCategoryLabel(row.organization_type),
    capacity: maxCap,
    maxParticipants: maxCap,
    registeredCount: Number(row.registered_count ?? 0),
    registrations: Number(row.registered_count ?? 0),
    attendedCount: Number(row.attended_count ?? 0),
    attendance: Number(row.attended_count ?? 0),
    registrationClosed: hasEnded,
    status:
      rawStatus === 'DRAFT' && Boolean(row.review_remarks && String(row.review_remarks).trim())
        ? 'RETURNED_FOR_REVISION'
        : (row.is_published && rawStatus === 'APPROVED') || rawStatus === 'PUBLISHED'
          ? 'PUBLISHED'
          : mappedStatus,
    rawStatus,
    isPublished: Boolean(row.is_published || rawStatus === 'PUBLISHED'),
    adviserDecisionDate: row.approved_by || row.adviser_approved_by ? formatDisplayDate(row.approved_at || row.adviser_approved_at || row.updated_at || row.created_at) : null,
    adminApprovedAt: rawStatus === 'PUBLISHED' || row.admin_approved_by ? formatDisplayDate(row.admin_approved_at || row.updated_at || row.created_at) : null,
    createdBy: row.created_by,
    createdByName: row.created_by_name || '',
    approvedBy: row.approved_by || row.adviser_approved_by,
    createdAt: row.created_at,
    targetAudience: row.target_audience || '',
    registrationDeadline: row.registration_deadline ? String(row.registration_deadline).slice(0, 10) : '',
    budget: row.budget !== null && row.budget !== undefined && row.budget !== '' ? String(row.budget) : '',
    revisionNote: row.review_remarks || '',
    reviewRemarks: row.review_remarks || '',
    complianceFileName,
    hasComplianceFile: Boolean(row.has_compliance_file || row.compliance_file_data),
    imageName: row.image_name || '',
    imageData: row.image_data || '',
    hasImage: Boolean(row.has_image || row.image_data),
    supportingDocuments,
  }
}

function normalizeMember(row) {
  const memId = row.membership_id ?? row.id
  const joinedFormatted = formatDisplayDate(row.joined_at || row.created_at)
  const positionLabel = formatPositionLabel(row.position, row.custom_title)
  const hierarchy = getHierarchyEntry(row.position)
  const committee = row.committee || hierarchy.defaultCommittee
  return {
    id: memId,
    membershipId: memId,
    organizationId: row.organization_id,
    organizationName: row.organization_name || '',
    acronym: row.acronym || row.organization_acronym || '',
    studentRecordId: row.student_id,
    studentId: row.student_number || String(row.student_id),
    userId: row.user_id,
    firstName: row.first_name || '',
    middleName: row.middle_name || '',
    lastName: row.last_name || '',
    suffix: row.suffix || '',
    name: `${row.last_name || ''}, ${row.first_name || ''}${row.suffix ? ` ${row.suffix}` : ''}`.replace(/^,\s*/, ''),
    email: row.email || '',
    program: row.program_name || row.program_code || row.program_acronym || '',
    yearLevel: row.year_level ? normalizeYearLevelOption(row.year_level) : '',
    position: positionLabel,
    rawPosition: row.position || 'MEMBER',
    isOfficer: row.is_officer !== undefined ? Boolean(row.is_officer) : Boolean(row.position && row.position !== 'MEMBER'),
    organizationMembershipType: row.organization_membership_type || 'WIDE',
    hierarchyRank: hierarchy.rank,
    tierLabel: hierarchy.tierLabel,
    committee,
    corFileName: row.cor_file_name || '',
    hasCor: Boolean(row.has_cor),
    customTitle: row.custom_title || '',
    termStart: row.term_start,
    termEnd: row.term_end,
    status: row.status || 'ACTIVE',
    userStatus: row.user_status || 'ACTIVE',
    joinedDate: joinedFormatted,
    dateJoined: joinedFormatted,
    approvedDate: joinedFormatted,
    history: [
      {
        date: joinedFormatted || 'Recorded',
        action: `Assigned as ${positionLabel} (${committee})`,
      },
    ],
  }
}

function normalizeApplication(row) {
  const appId = row.application_id ?? row.id
  const applicationType = String(row.application_type || 'MEMBER').toUpperCase() === 'OFFICER' ? 'OFFICER' : 'MEMBER'
  const desiredPosition = row.desired_position || (applicationType === 'OFFICER' ? 'OTHER_OFFICER' : 'MEMBER')
  const desiredRoleLabel = applicationType === 'OFFICER'
    ? formatPositionLabel(desiredPosition)
    : 'Regular Member'
  return {
    id: appId,
    applicationId: appId,
    organizationId: row.organization_id,
    organizationName: row.organization_name || '',
    acronym: row.acronym || row.organization_acronym || '',
    organizationMembershipType: row.organization_membership_type || 'WIDE',
    studentRecordId: row.student_id ?? row.applicant_id,
    studentId: row.student_number || String(row.student_id ?? row.applicant_id),
    userId: row.user_id,
    firstName: row.first_name || '',
    middleName: row.middle_name || '',
    lastName: row.last_name || '',
    suffix: row.suffix || '',
    name: `${row.last_name || ''}, ${row.first_name || ''}${row.suffix ? ` ${row.suffix}` : ''}`.replace(/^,\s*/, ''),
    email: row.email || '',
    program: row.program_name || row.program_code || row.program_acronym || '',
    yearLevel: row.year_level ? normalizeYearLevelOption(row.year_level) : '',
    applicationType,
    desiredPosition,
    desiredCommittee: row.desired_committee || '',
    desiredRole: desiredRoleLabel,
    corFileName: row.cor_file_name || '',
    hasCor: Boolean(row.has_cor),
    message: row.message || row.reason || row.remarks || (applicationType === 'OFFICER'
      ? 'Officer position application submitted via UNIDOS portal.'
      : 'Regular membership application submitted via UNIDOS portal.'),
    reason: row.message || row.reason || row.remarks || '',
    reviewRemarks: row.review_remarks || '',
    decisionReason: row.review_remarks || '',
    status: row.status || 'PENDING',
    applicationDate: formatDisplayDate(row.applied_at || row.created_at),
    appliedAt: row.applied_at || row.created_at,
    decisionDate: row.reviewed_at ? formatDisplayDate(row.reviewed_at) : '',
    reviewedAt: row.reviewed_at,
    processedBy: row.reviewer_name || (row.reviewer_first_name ? `${row.reviewer_last_name}, ${row.reviewer_first_name}` : ''),
  }
}

function normalizeRegistration(row) {
  const regId = row.registration_id ?? row.id
  const attendanceStatus = row.attendance_id || row.status === 'ATTENDED'
    ? (row.attendance_status === 'LATE' ? 'ATTENDED' : row.attendance_status || 'ATTENDED')
    : 'PENDING'
  const rawMethod = row.checkin_method || row.method || row.checkInMethod || null

  return {
    id: `REG-${regId}`,
    registrationId: regId,
    qrCodeValue: row.qr_code_value || `REG-${regId}`,
    userId: row.user_id,
    studentDbId: row.student_id,
    eventId: row.event_id,
    eventTitle: row.event_title || '',
    organizationId: row.organization_id,
    organizationName: row.organization_name || '',
    studentRecordId: row.student_id,
    studentId: row.student_number || String(row.student_id),
    firstName: row.first_name || '',
    lastName: row.last_name || '',
    suffix: row.suffix || '',
    studentName: row.student_name || `${row.last_name || ''}, ${row.first_name || ''}${row.suffix ? ` ${row.suffix}` : ''}`.replace(/^,\s*/, ''),
    program: row.program_name || row.program_acronym || row.program || '',
    eventDate: formatDisplayDate(row.start_date || row.event_date),
    status: row.status || 'REGISTERED',
    method: rawMethod,
    checkInMethod: rawMethod,
    registrationDate: formatDisplayDate(row.registered_at),
    registeredAt: row.registered_at,
    attendanceStatus,
    checkInTime: (row.checked_in_at || row.scanned_at || row.time_in) ? formatDisplayTime(row.checked_in_at || row.scanned_at || row.time_in) : null,
    checkInDate: (row.checked_in_at || row.scanned_at || row.time_in) ? formatDisplayDate(row.checked_in_at || row.scanned_at || row.time_in) : null,
  }
}

function extractAdviserRemarks(raw) {
  if (!raw) return ''
  let current = raw
  while (typeof current === 'string' && current.trim().startsWith('{') && current.trim().endsWith('}')) {
    try {
      const parsed = JSON.parse(current.trim())
      if (parsed && typeof parsed === 'object') {
        current = parsed.adviserRemarks ?? parsed.remarks ?? parsed.comment ?? ''
      } else {
        break
      }
    } catch {
      break
    }
  }
  return typeof current === 'string' ? current.trim() : ''
}

function normalizeDocument(row) {
  const docId = row.document_id ?? row.id
  const docType = row.doc_type ?? row.type ?? 'OTHER'
  return {
    id: docId,
    documentId: docId,
    organizationId: row.organization_id,
    organizationName: row.organization_name || '',
    acronym: row.organization_acronym || '',
    title: row.title,
    type: docType,
    docType,
    fileUrl: row.file_url || '',
    fileName: row.file_name || '',
    hasFileData: Boolean(row.has_file_data || row.file_data),
    academicYear: row.academic_year || '',
    semester: row.semester || '',
    status: row.status || 'PENDING',
    submittedDate: formatDisplayDate(row.created_at),
    submittedBy: row.uploader_name || (row.uploader_first_name
      ? `${row.uploader_last_name}, ${row.uploader_first_name}`
      : 'Organization Officer'),
    processedBy: row.reviewer_name || (row.reviewer_first_name
      ? `${row.reviewer_last_name}, ${row.reviewer_first_name}`
      : ''),
    decisionReason: (row.reviewed_at || row.reviewed_by) ? extractAdviserRemarks(row.review_remarks) : '',
    revisionNote: (row.reviewed_at || row.reviewed_by || row.status === 'REJECTED') ? extractAdviserRemarks(row.review_remarks) : '',
    reviewRemarks: row.review_remarks || '',
    reviewedAt: row.reviewed_at ? formatDisplayDate(row.reviewed_at) : '',
    adminReviewRequired: ['CONSTITUTION', 'BYLAWS', 'ACCREDITATION_FORM', 'FINANCIAL_REPORT', 'EVENT_REPORT', 'FINANCIAL', 'REPORT'].includes(docType),
  }
}

function normalizeUser(row) {
  const resolvedId = row.user_id ?? row.id
  const suffix = row.suffix ? ` ${row.suffix}` : ''
  const middle = (row.middle_name || row.middleName) ? ` ${row.middle_name || row.middleName}` : ''
  const fullName = `${row.last_name || ''}, ${row.first_name || ''}${middle}${suffix}`.replace(/^,\s*/, '')
  return {
    id: resolvedId,
    userId: row.student_number || row.employee_number || String(resolvedId),
    dbUserId: resolvedId,
    studentRecordId: row.student_id ?? row.studentDbId ?? row.student_db_id ?? null,
    studentDbId: row.student_db_id ?? row.studentDbId ?? row.student_id ?? null,
    adviserRecordId: row.adviser_id ?? row.adviserDbId ?? null,
    studentNumber: row.student_number || '',
    employeeNumber: row.employee_number || '',
    firstName: row.first_name || row.firstName || '',
    middleName: row.middle_name || row.middleName || '',
    lastName: row.last_name || row.lastName || '',
    suffix: row.suffix || '',
    name: row.name || fullName,
    displayName: row.displayName || fullName,
    email: row.email || '',
    role: formatRoleLabel(row.role),
    rawRole: row.role || 'STUDENT',
    isCoordinator: Boolean(row.is_coordinator || row.isCoordinator),
    corFileName: row.cor_file_name || row.corFileName || '',
    hasCor: Boolean(row.has_cor || row.hasCor),
    corRejectionReason: row.cor_rejection_reason || row.corRejectionReason || null,
    corReviewedAt: row.cor_reviewed_at || row.corReviewedAt || null,
    status: row.status || 'ACTIVE',
    programId: row.program_id ?? row.programId ?? null,
    program: row.program || row.program_name || row.adviser_department_name || '—',
    programCode: row.program_code || row.programAcronym || '',
    departmentId: row.department_id ?? row.departmentId ?? row.adviser_department_id ?? null,
    department: row.department || row.department_name || row.adviser_department_name || '—',
    collegeId: row.college_id ?? row.collegeId ?? row.adviser_college_id ?? null,
    college: row.college || row.college_name || '—',
    yearLevel: row.yearLevel
      ? normalizeYearLevelOption(row.yearLevel)
      : row.year_level
        ? normalizeYearLevelOption(row.year_level)
        : '—',
    organization: row.organization || '—',
    lastActivity: formatDisplayDate(row.updated_at || row.created_at),
    createdAt: formatDisplayDate(row.created_at),
  }
}

function normalizeNotification(row) {
  const notifId = row.notification_id ?? row.id
  const isRead = Boolean(row.is_read ?? row.read_at)
  const rawType = String(row.type || 'SYSTEM').toUpperCase()

  let displayType = 'Update'
  let icon = 'bell'
  if (rawType.includes('CONFIRMATION')) {
    displayType = 'Confirmation'
    icon = 'check-circle'
  } else if (rawType.includes('EVENT_REGISTRATION') || rawType === 'REGISTRATION') {
    displayType = 'Registration'
    icon = 'ticket'
  } else if (rawType.includes('ATTENDANCE')) {
    displayType = 'Attendance'
    icon = 'check-circle'
  } else if (rawType.includes('EVENT_REVIEW')) {
    displayType = 'Event Review'
    icon = 'calendar'
  } else if (rawType.includes('EVENT')) {
    displayType = 'Event'
    icon = 'calendar'
  } else if (rawType.includes('ANNOUNCEMENT')) {
    displayType = 'Announcement'
    icon = 'announcement'
  } else if (rawType.includes('DOCUMENT_REVIEW')) {
    displayType = 'Document Review'
    icon = 'document'
  } else if (rawType.includes('DOCUMENT')) {
    displayType = 'Document'
    icon = 'document'
  } else if (rawType.includes('ADVISER')) {
    displayType = 'Adviser'
    icon = 'adviser'
  } else if (rawType.includes('ORGANIZATION')) {
    displayType = 'Organization'
    icon = 'organization'
  } else if (rawType.includes('MEMBERSHIP') || rawType.includes('APPLICATION')) {
    displayType = 'Membership'
    icon = 'organization'
  } else if (rawType.includes('APPROVAL') || rawType.includes('PROPOSAL') || rawType.includes('CHANGE_REQUEST')) {
    displayType = 'Approval'
    icon = 'check'
  }

  return {
    id: notifId,
    notificationId: notifId,
    userId: row.user_id,
    title: row.title,
    message: row.message,
    type: displayType,
    rawType,
    icon,
    read: isRead,
    unread: !isRead,
    createdAt: formatDisplayDate(row.created_at),
    time: formatDisplayDate(row.created_at),
  }
}

function isNotificationAllowedByPreferences(n, prefs) {
  if (!prefs) return true
  const rawType = String(n.rawType || n.type || '').toUpperCase()
  const title = String(n.title || '').toLowerCase()
  const message = String(n.message || n.text || '').toLowerCase()

  // 1. Membership Requests
  const isMembership =
    rawType.includes('MEMBERSHIP') ||
    rawType.includes('APPLICATION') ||
    title.includes('membership') ||
    title.includes('application') ||
    title.includes('member') ||
    message.includes('application') ||
    message.includes('member request') ||
    message.includes('joined')
  if (isMembership && prefs.membershipRequests === false) return false

  // 2. Adviser Approval Updates
  const isAdviserApproval =
    rawType.includes('APPROVAL') ||
    rawType.includes('REVIEW') ||
    title.includes('verified') ||
    title.includes('approved') ||
    title.includes('returned') ||
    title.includes('rejected') ||
    message.includes('adviser')
  if (isAdviserApproval && prefs.adviserApprovalUpdates === false) return false

  // 3. Document Updates
  const isDocument =
    rawType.includes('DOCUMENT') ||
    rawType.includes('REPORT') ||
    title.includes('document') ||
    title.includes('report') ||
    message.includes('document') ||
    message.includes('report')
  if (isDocument && prefs.documentUpdates === false) return false

  // 4. Student Announcements
  const isAnnouncement =
    rawType.includes('ANNOUNCEMENT') ||
    title.includes('announcement') ||
    message.includes('announcement')
  if (isAnnouncement && prefs.studentAnnouncements === false) return false

  // 5. Event Updates
  const isEvent =
    rawType.includes('EVENT') ||
    rawType.includes('REGISTRATION') ||
    rawType.includes('ATTENDANCE') ||
    title.includes('event') ||
    message.includes('event')
  if (isEvent && prefs.eventUpdates === false) return false

  return true
}

function isAdminNotificationAllowedByPreferences(n, prefs) {
  if (!prefs) return true
  const rawType = String(n.rawType || n.type || '').toUpperCase()
  const title = String(n.title || '').toLowerCase()
  const message = String(n.message || n.text || '').toLowerCase()

  // 1. Organization Applications & Changes
  const isOrgApp =
    rawType.includes('ORGANIZATION') ||
    rawType.includes('ACCREDITATION') ||
    rawType.includes('CHANGE_REQUEST') ||
    title.includes('organization application') ||
    title.includes('accreditation') ||
    title.includes('adviser change') ||
    message.includes('accreditation application') ||
    message.includes('change faculty adviser')
  if (isOrgApp && prefs.organizationApplications === false) return false

  // 2. Event Approvals & Endorsements
  const isEvent =
    rawType.includes('EVENT') ||
    rawType.includes('REGISTRATION') ||
    rawType.includes('ATTENDANCE') ||
    title.includes('event') ||
    message.includes('event proposal') ||
    message.includes('event approval') ||
    message.includes('endorsed event')
  if (isEvent && prefs.eventApprovals === false) return false

  // 3. Document Reviews & Compliance Reports
  const isDoc =
    rawType.includes('DOCUMENT') ||
    rawType.includes('REPORT') ||
    title.includes('document') ||
    title.includes('report') ||
    title.includes('accomplishment') ||
    message.includes('document') ||
    message.includes('accomplishment report') ||
    message.includes('compliance accomplishment')
  if (isDoc && prefs.documentReviews === false) return false

  // 4. Security Alerts & User/System Audit Notices
  const isSecurity =
    rawType.includes('SECURITY') ||
    rawType.includes('ALERT') ||
    rawType.includes('AUDIT') ||
    rawType.includes('SUSPENSION') ||
    rawType.includes('DEACTIVATION') ||
    rawType.includes('USER') ||
    title.includes('security') ||
    title.includes('alert') ||
    title.includes('suspension') ||
    title.includes('deactivation') ||
    title.includes('account suspended') ||
    title.includes('account deactivated') ||
    title.includes('password') ||
    title.includes('role') ||
    title.includes('permission') ||
    message.includes('security alert') ||
    message.includes('suspended') ||
    message.includes('deactivated') ||
    message.includes('password reset')
  if (isSecurity && prefs.securityAlerts === false) return false

  return true
}

function normalizeAuditLog(row) {
  const logId = row.log_id ?? row.id
  const entityType = row.entity_type ?? row.entity ?? 'SYSTEM'
  const actorName = row.actor_name
    || (row.first_name ? `${row.last_name}, ${row.first_name}${row.suffix ? ` ${row.suffix}` : ''}` : '')
    || row.metadata?.actor_name
    || (row.user_id ? `User #${row.user_id}` : 'System')
  const metadata = row.metadata || row.details || {}
  const description = metadata.description
    || metadata.notes
    || metadata.reason
    || `${String(row.action || '').replaceAll('_', ' ')} on ${entityType}${row.entity_id ? ` #${row.entity_id}` : ''}`
  return {
    id: logId,
    logId,
    userId: row.user_id,
    actor: actorName,
    actorEmail: row.email || metadata.email || '',
    role: row.role || metadata.role || (row.user_id ? 'User' : 'System'),
    action: row.action,
    entityType,
    entityId: row.entity_id || '—',
    description,
    metadata,
    details: metadata,
    ipAddress: row.ip_address || metadata.ip_address || '127.0.0.1',
    timestamp: formatDisplayDateTime(row.created_at),
    date: formatDisplayDate(row.created_at),
    time: formatDisplayTime(row.created_at),
    createdAt: row.created_at,
  }
}

export function PortalDataProvider({ children }) {
  const { currentUser, refreshCurrentUser } = useAuth()

  const [rawOrganizations, setRawOrganizations] = useState([])
  const [rawEvents, setRawEvents] = useState([])
  const [rawMembers, setRawMembers] = useState([])
  const [rawApplications, setRawApplications] = useState([])
  const [rawRegistrations, setRawRegistrations] = useState([])
  const [rawDocuments, setRawDocuments] = useState([])
  const [rawAnnouncements, setRawAnnouncements] = useState([])
  const [rawUsers, setRawUsers] = useState([])
  const [rawNotifications, setRawNotifications] = useState([])
  const [rawAuditLogs, setRawAuditLogs] = useState([])
  const [rawAdvisers, setRawAdvisers] = useState([])
  const [rawAdviserChangeRequests, setRawAdviserChangeRequests] = useState([])
  const [rawOrganizationRequests, setRawOrganizationRequests] = useState([])
  const [rawPasswordResetRequests, setRawPasswordResetRequests] = useState([])
  const [rbacByOrganization, setRbacByOrganization] = useState({})
  const [rbacCatalog, setRbacCatalog] = useState([])
  const [academicHierarchy, setAcademicHierarchy] = useState({
    colleges: [],
    departments: [],
    programs: [],
  })
  const [adminSettings, setAdminSettings] = useState(adminDefaultSettings)
  const [officerNotificationPreferences, setOfficerNotificationPreferences] = useState({
    membershipRequests: true,
    eventUpdates: true,
    documentUpdates: true,
    adviserApprovalUpdates: true,
    studentAnnouncements: true,
  })

  const [loading, setLoading] = useState(true)

  const refreshPortalData = useCallback(async () => {
    try {
      const activeUserId = currentUser?.dbUserId ?? currentUser?.id ?? currentUser?.userId
      const notifsUrl = activeUserId ? `/api/notifications?user_id=${activeUserId}` : null
      const activeOrgId = currentUser?.organizationId || null
      const canFetchAdminData = Boolean(
        currentUser?.role === 'ADMIN' || currentUser?.isGlobalAdmin || currentUser?.isCoordinator
      )

      const settingsPromise = fetch('/api/settings')
        .then(async (res) => {
          if (!res?.ok) return null
          const dbSettings = await res.json().catch(() => ({}))
          const resolvedYear = dbSettings.academicYear || dbSettings.academic_year
          const resolvedSemester = dbSettings.semester
          const resolvedCategories = Array.isArray(dbSettings.organizationCategories) && dbSettings.organizationCategories.length > 0
            ? dbSettings.organizationCategories
            : null
          if (
            resolvedYear ||
            resolvedSemester ||
            resolvedCategories ||
            dbSettings.notifications ||
            dbSettings.allowOrganizationApplications !== undefined ||
            dbSettings.requireAdviserApproval !== undefined ||
            dbSettings.maintenanceMode !== undefined
          ) {
            setAdminSettings((prev) => ({
              ...prev,
              academicYear: resolvedYear || prev.academicYear,
              semester: resolvedSemester || prev.semester,
              organizationCategories: resolvedCategories || prev.organizationCategories,
              allowOrganizationApplications:
                dbSettings.allowOrganizationApplications !== undefined
                  ? Boolean(dbSettings.allowOrganizationApplications)
                  : prev.allowOrganizationApplications,
              requireAdviserApproval:
                dbSettings.requireAdviserApproval !== undefined
                  ? Boolean(dbSettings.requireAdviserApproval)
                  : prev.requireAdviserApproval,
              maintenanceMode:
                dbSettings.maintenanceMode !== undefined
                  ? Boolean(dbSettings.maintenanceMode)
                  : prev.maintenanceMode,
              notifications: {
                ...prev.notifications,
                ...(dbSettings.notifications || {}),
              },
            }))
          }
          return res
        })
        .catch(() => null)

      const [
        orgsRes,
        eventsRes,
        membersRes,
        appsRes,
        regsRes,
        docsRes,
        annRes,
        usersRes,
        notifsRes,
        logsRes,
        advisersRes,
        adviserReqRes,
        orgReqRes,
        resetReqRes,
        hierarchyRes,
        settingsRes,
        officerPrefsRes,
        rbacRes,
      ] = await Promise.all([
        fetch('/api/organizations?all=true').catch(() => null),
        fetch('/api/events?all=true').catch(() => null),
        fetch('/api/members').catch(() => null),
        activeUserId ? fetch('/api/members/applications').catch(() => null) : Promise.resolve(null),
        activeUserId ? fetch('/api/attendance/registrations').catch(() => null) : Promise.resolve(null),
        activeUserId ? fetch('/api/documents').catch(() => null) : Promise.resolve(null),
        fetch('/api/announcements').catch(() => null),
        activeUserId ? fetch('/api/users').catch(() => null) : Promise.resolve(null),
        notifsUrl ? fetch(notifsUrl).catch(() => null) : Promise.resolve(null),
        canFetchAdminData ? fetch('/api/audit-logs').catch(() => null) : Promise.resolve(null),
        activeUserId ? fetch('/api/advisers').catch(() => null) : Promise.resolve(null),
        activeUserId ? fetch('/api/advisers/requests').catch(() => null) : Promise.resolve(null),
        canFetchAdminData
          ? fetch('/api/organizations/requests').catch(() => null)
          : activeUserId && activeOrgId
            ? fetch(`/api/organizations/requests?organization_id=${encodeURIComponent(activeOrgId)}`).catch(() => null)
            : Promise.resolve(null),
        canFetchAdminData ? fetch('/api/users/password-reset-requests').catch(() => null) : Promise.resolve(null),
        fetch('/api/academic/hierarchy').catch(() => null),
        settingsPromise,
        activeOrgId ? fetch(`/api/settings/organization/${activeOrgId}/preferences`).catch(() => null) : Promise.resolve(null),
        activeUserId ? fetch('/api/rbac/organizations').catch(() => null) : Promise.resolve(null),
      ])

      if (orgsRes?.ok) setRawOrganizations(await orgsRes.json())
      if (eventsRes?.ok) setRawEvents(await eventsRes.json())
      if (membersRes?.ok) setRawMembers(await membersRes.json())
      if (!activeUserId) setRawApplications([])
      else if (appsRes?.ok) setRawApplications(await appsRes.json())
      if (!activeUserId) setRawRegistrations([])
      else if (regsRes?.ok) setRawRegistrations(await regsRes.json())
      if (!activeUserId) setRawDocuments([])
      else if (docsRes?.ok) setRawDocuments(await docsRes.json())
      if (annRes?.ok) setRawAnnouncements(await annRes.json())
      if (!activeUserId) setRawUsers([])
      else if (usersRes?.ok) setRawUsers(await usersRes.json())
      if (!activeUserId) setRawNotifications([])
      else if (notifsRes?.ok) setRawNotifications(await notifsRes.json())
      if (!canFetchAdminData) setRawAuditLogs([])
      else if (logsRes?.ok) setRawAuditLogs(await logsRes.json())
      if (!activeUserId) setRawAdvisers([])
      else if (advisersRes?.ok) setRawAdvisers(await advisersRes.json())
      if (!activeUserId) setRawAdviserChangeRequests([])
      else if (adviserReqRes?.ok) setRawAdviserChangeRequests(await adviserReqRes.json())
      if (orgReqRes?.ok) setRawOrganizationRequests(await orgReqRes.json())
      if (resetReqRes?.ok) setRawPasswordResetRequests(await resetReqRes.json())
      if (hierarchyRes?.ok) setAcademicHierarchy(await hierarchyRes.json())
      void settingsRes
      if (officerPrefsRes?.ok) {
        const prefsData = await officerPrefsRes.json().catch(() => null)
        if (prefsData && typeof prefsData === 'object') {
          setOfficerNotificationPreferences((prev) => ({ ...prev, ...prefsData }))
        }
      }
      if (!activeUserId) {
        setRbacByOrganization({})
      } else if (rbacRes?.ok) {
        const rbacPayload = await rbacRes.json().catch(() => null)
        if (rbacPayload && typeof rbacPayload === 'object') {
          const map = {}
          if (rbacPayload.byOrganization && typeof rbacPayload.byOrganization === 'object') {
            for (const [orgKey, entry] of Object.entries(rbacPayload.byOrganization)) {
              if (entry) {
                map[String(entry.organizationId ?? orgKey)] = entry
              }
            }
          }
          for (const entry of rbacPayload.organizations || []) {
            if (entry?.organizationId) {
              map[String(entry.organizationId)] = entry
            }
          }
          setRbacByOrganization(map)
          if (Array.isArray(rbacPayload.permissionCatalog)) {
            setRbacCatalog(rbacPayload.permissionCatalog)
          }
        }
      }
    } finally {
      setLoading(false)
    }
  }, [currentUser?.id, currentUser?.dbUserId, currentUser?.userId, currentUser?.organizationId, currentUser?.role, currentUser?.isGlobalAdmin, currentUser?.isCoordinator])

  const refreshNotifications = useCallback(async () => {
    const activeUserId = currentUser?.dbUserId ?? currentUser?.id ?? currentUser?.userId
    if (!activeUserId) {
      setRawNotifications([])
      return []
    }
    try {
      const res = await fetch(`/api/notifications?user_id=${encodeURIComponent(activeUserId)}`)
      if (!res.ok) return null
      const rows = await res.json()
      if (Array.isArray(rows)) {
        setRawNotifications(rows)
        return rows
      }
      return null
    } catch {
      return null
    }
  }, [currentUser?.dbUserId, currentUser?.id, currentUser?.userId])

  useEffect(() => {
    refreshPortalData()
  }, [refreshPortalData])

  // Keep notifications fresh in real time while the tab is open or regains focus
  useEffect(() => {
    const activeUserId = currentUser?.dbUserId ?? currentUser?.id ?? currentUser?.userId
    if (!activeUserId || typeof window === 'undefined') return undefined

    const handleWake = () => {
      if (document.visibilityState === 'visible') {
        refreshNotifications()
      }
    }
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshNotifications()
      }
    }, 20000)

    window.addEventListener('focus', handleWake)
    document.addEventListener('visibilitychange', handleWake)
    return () => {
      window.clearInterval(intervalId)
      window.removeEventListener('focus', handleWake)
      document.removeEventListener('visibilitychange', handleWake)
    }
  }, [currentUser?.dbUserId, currentUser?.id, currentUser?.userId, refreshNotifications])

  // Derived normalized lists reflecting every database table
  const adminOrganizations = useMemo(
    () => rawOrganizations.map((org) => ({
      ...normalizeOrganization(org, rawMembers, rawAnnouncements, rawDocuments),
      notificationPreferences: officerNotificationPreferences,
    })),
    [rawOrganizations, rawMembers, rawAnnouncements, rawDocuments, officerNotificationPreferences]
  )

  const studentOrganizations = useMemo(
    () => adminOrganizations.filter((org) => org.status === 'ACTIVE'),
    [adminOrganizations]
  )

  const officerAnnouncements = useMemo(
    () => rawAnnouncements.map(normalizeAnnouncement),
    [rawAnnouncements]
  )

  const officerEvents = useMemo(
    () => rawEvents.map(normalizeEvent),
    [rawEvents]
  )

  const officerMembers = useMemo(
    () => rawMembers.map(normalizeMember),
    [rawMembers]
  )

  const officerMemberCount = useMemo(() => {
    const activeOrgId = currentUser?.organizationId || adminOrganizations[0]?.id
    if (!activeOrgId) return officerMembers.filter((m) => m.status === 'ACTIVE').length
    return officerMembers.filter(
      (m) => m.status === 'ACTIVE' && String(m.organizationId) === String(activeOrgId)
    ).length
  }, [officerMembers, currentUser?.organizationId, adminOrganizations])

  const officerMembershipRequests = useMemo(
    () => rawApplications.map(normalizeApplication),
    [rawApplications]
  )

  const studentMemberships = useMemo(() => {
    const activeEntries = officerMembers
      .filter((m) => m.status === 'ACTIVE')
      .map((m) => ({
        id: `MEM-${m.id}`,
        membershipId: m.membershipId,
        organizationId: m.organizationId,
        organizationName: m.organizationName,
        organizationMembershipType: m.organizationMembershipType || 'WIDE',
        studentId: m.studentId,
        studentRecordId: m.studentRecordId,
        studentDbId: m.studentRecordId,
        userId: m.userId,
        position: m.position,
        rawPosition: m.rawPosition,
        isOfficer: m.isOfficer,
        committee: m.committee,
        status: m.status,
        approvedDate: m.approvedDate,
        applicationDate: m.joinedDate,
        dateJoined: m.dateJoined,
      }))
    const pendingEntries = officerMembershipRequests
      .filter((app) => app.status === 'PENDING')
      .map((app) => ({
        id: `APP-${app.id}`,
        applicationId: app.applicationId,
        organizationId: app.organizationId,
        organizationName: app.organizationName,
        organizationMembershipType: app.organizationMembershipType || 'WIDE',
        studentId: app.studentId,
        studentRecordId: app.studentRecordId,
        studentDbId: app.studentRecordId,
        userId: app.userId,
        applicationType: app.applicationType,
        desiredPosition: app.desiredPosition,
        position: app.desiredRole || 'Regular Member',
        isOfficer: false,
        status: 'PENDING',
        applicationDate: app.applicationDate,
        reviewRemarks: app.reviewRemarks || '',
      }))
    return [...activeEntries, ...pendingEntries]
  }, [officerMembers, officerMembershipRequests])

  const studentApplications = useMemo(() => {
    if (!currentUser) return []
    return officerMembershipRequests.filter(
      (app) =>
        (currentUser?.studentRecordId && String(app.studentRecordId) === String(currentUser.studentRecordId)) ||
        (currentUser?.studentDbId && String(app.studentRecordId) === String(currentUser.studentDbId)) ||
        (currentUser?.dbUserId && String(app.userId) === String(currentUser.dbUserId)) ||
        (currentUser?.id && String(app.userId) === String(currentUser.id)) ||
        (currentUser?.studentId && String(app.studentId).toLowerCase() === String(currentUser.studentId).toLowerCase())
    )
  }, [officerMembershipRequests, currentUser])

  const getLatestApplicationForOrganization = useCallback(
    (organizationId) =>
      studentApplications.find((app) => String(app.organizationId) === String(organizationId)) || null,
    [studentApplications]
  )

  const getMembershipForOrganization = useCallback(
    (organizationId) =>
      studentMemberships.find(
        (m) =>
          String(m.organizationId) === String(organizationId) &&
          ((currentUser?.studentRecordId && String(m.studentRecordId) === String(currentUser.studentRecordId)) ||
            (currentUser?.studentDbId && String(m.studentDbId) === String(currentUser.studentDbId)) ||
            (currentUser?.userId && String(m.userId) === String(currentUser.userId)) ||
            (currentUser?.id && String(m.userId) === String(currentUser.id)) ||
            (currentUser?.studentId && String(m.studentId).toLowerCase() === String(currentUser.studentId).toLowerCase()))
      ) || null,
    [studentMemberships, currentUser]
  )

  const studentRegistrations = useMemo(
    () => rawRegistrations.map(normalizeRegistration),
    [rawRegistrations]
  )

  const adviserDocuments = useMemo(
    () => rawDocuments.map(normalizeDocument),
    [rawDocuments]
  )

  const adviserReports = useMemo(
    () =>
      adviserDocuments
        .filter((d) =>
          ['REPORT', 'EVENT_REPORT', 'FINANCIAL_REPORT', 'ACCOMPLISHMENT_REPORT'].includes(d.docType) ||
          d.title?.toLowerCase().includes('report') ||
          d.title?.toLowerCase().includes('accomplishment')
        )
        .map((d) => {
          let metadata = {}
          if (d.reviewRemarks) {
            if (typeof d.reviewRemarks === 'object') {
              metadata = d.reviewRemarks
            } else {
              try {
                const trimmed = String(d.reviewRemarks).trim()
                if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                  metadata = JSON.parse(trimmed)
                }
              } catch {
                metadata = {}
              }
            }
          }

          let attendanceCount = 0
          if (metadata.attendance !== undefined && metadata.attendance !== null && metadata.attendance !== '') {
            const num = Number(String(metadata.attendance).replace(/\D+/g, ''))
            if (Number.isFinite(num)) attendanceCount = num
          }
          if (!attendanceCount && d.reviewRemarks && typeof d.reviewRemarks === 'string' && /attendees?:\s*(\d+)/i.test(d.reviewRemarks)) {
            const match = d.reviewRemarks.match(/attendees?:\s*(\d+)/i)
            if (match) attendanceCount = parseInt(match[1], 10)
          }

          // Match associated event from officerEvents to populate venue, time, registration stats
          const matchedEvent = officerEvents.find((e) =>
            (metadata.eventId && String(e.id) === String(metadata.eventId)) ||
            (metadata.event_id && String(e.id) === String(metadata.event_id)) ||
            (e.title && d.title?.toLowerCase().includes(e.title.toLowerCase())) ||
            (e.title && d.title?.toLowerCase().startsWith(e.title.toLowerCase().slice(0, 15)))
          )

          const parsedEventDate = metadata.eventDate || matchedEvent?.date || d.submittedDate
          const registered = Number(metadata.registeredCount || metadata.registered || matchedEvent?.registeredCount || matchedEvent?.capacity || 0)
          const actualAttendees = attendanceCount || matchedEvent?.attendedCount || matchedEvent?.attendance || 0

          return {
            id: d.id,
            documentId: d.documentId,
            organizationId: d.organizationId,
            organizationName: d.organizationName,
            eventTitle: d.title,
            title: d.title,
            eventDate: parsedEventDate,
            date: parsedEventDate,
            time: metadata.time || matchedEvent?.time || 'Not provided',
            venue: metadata.venue || matchedEvent?.venue || matchedEvent?.location || 'Not provided',
            location: metadata.venue || matchedEvent?.location || matchedEvent?.venue || 'Not provided',
            submittedDate: d.submittedDate,
            submissionDate: d.submittedDate,
            submittedBy: d.submittedBy,
            attendance: actualAttendees,
            actualAttendees: actualAttendees,
            registered: registered > 0 ? registered : null,
            registeredCount: registered > 0 ? registered : null,
            noShows: registered > actualAttendees ? registered - actualAttendees : (registered > 0 ? 0 : null),
            turnoutRate: registered > 0 ? `${((actualAttendees / registered) * 100).toFixed(1)}%` : null,
            status:
              d.status === 'APPROVED'
                ? 'VERIFIED'
                : d.status === 'REJECTED'
                  ? 'RETURNED'
                  : 'PENDING_VERIFICATION',
            verifiedBy: d.processedBy,
            decisionDate: d.reviewedAt,
            revisionNote: (d.status === 'REJECTED' || Boolean(d.reviewedAt))
              ? (metadata.adviserRemarks || (typeof d.reviewRemarks === 'string' && !d.reviewRemarks.trim().startsWith('{') ? d.reviewRemarks.trim() : ''))
              : '',
            supportingDocuments: d.fileUrl ? [d.fileUrl] : [],
            fileName: d.fileName || '',
            hasFileData: Boolean(d.hasFileData),
            fileUrl: d.fileUrl || '',
            // Accomplishment Narrative fields for AdviserReviewDialog & Officer details view
            objectives: metadata.objectives || '',
            activitiesConducted: metadata.activitiesConducted || metadata.activities || '',
            activities: metadata.activitiesConducted || metadata.activities || '',
            results: metadata.results || metadata.summary || '',
            outcomes: metadata.results || metadata.summary || '',
            problemsEncountered: metadata.problemsEncountered || metadata.problems || '',
            problems: metadata.problemsEncountered || metadata.problems || '',
            recommendations: metadata.recommendations || '',
            description: metadata.summary || metadata.results || metadata.objectives || matchedEvent?.description || '',
          }
        }),
    [adviserDocuments, officerEvents]
  )

  const adminUsers = useMemo(
    () => rawUsers.map(normalizeUser),
    [rawUsers]
  )

  const notifications = useMemo(
    () => rawNotifications.map(normalizeNotification),
    [rawNotifications]
  )

  const officerNotifications = useMemo(
    () => notifications.filter((n) => isNotificationAllowedByPreferences(n, officerNotificationPreferences)),
    [notifications, officerNotificationPreferences]
  )

  const adminNotifications = useMemo(
    () => notifications.filter((n) => isAdminNotificationAllowedByPreferences(n, adminSettings?.notifications)),
    [notifications, adminSettings?.notifications]
  )

  const adminAuditLogs = useMemo(
    () =>
      rawAuditLogs
        .map(normalizeAuditLog)
        .sort((a, b) => {
          const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0
          const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0
          if (timeB !== timeA) return timeB - timeA
          return (Number(b.id) || 0) - (Number(a.id) || 0)
        }),
    [rawAuditLogs]
  )

  const adviserActivity = useMemo(() => {
    const activeUserId = currentUser?.dbUserId ?? currentUser?.id
    const assignedOrgIds = new Set(
      adminOrganizations
        .filter((org) => {
          if (currentUser?.adviserRecordId && String(org.adviserId) === String(currentUser.adviserRecordId)) return true
          if (activeUserId && String(org.adviserUserId) === String(activeUserId)) return true
          if (currentUser?.email && org.adviserEmail && String(org.adviserEmail).toLowerCase() === String(currentUser.email).toLowerCase()) return true
          if (currentUser?.advisedOrganizations?.some((a) => String(a.organization_id ?? a.organizationId) === String(org.id))) return true
          return false
        })
        .map((org) => String(org.id))
    )

    const items = []

    notifications
      .filter((n) => activeUserId && String(n.userId) === String(activeUserId))
      .forEach((n) => {
        items.push({
          id: `notif-${n.id}`,
          description: n.message,
          message: n.message,
          timestamp: n.createdAt,
          time: n.time,




        })
      })

    adminAuditLogs
      .filter((log) => {
        if (activeUserId && String(log.userId) === String(activeUserId)) return true
        if (log.entityType === 'organizations' && assignedOrgIds.has(String(log.entityId))) return true
        if (log.metadata?.organization_id && assignedOrgIds.has(String(log.metadata.organization_id))) return true
        return false
      })
      .forEach((log) => {
        items.push({
          id: `log-${log.id}`,
          description: log.description,
          message: log.description,
          timestamp: log.timestamp,
          time: log.time,
        })
      })

    officerEvents
      .filter((e) => e.organizationId && assignedOrgIds.has(String(e.organizationId)))
      .forEach((e) => {
        items.push({
          id: `evt-${e.id}`,
          description: `${e.organizationName}: Event "${e.title}" (${e.status})`,
          message: `${e.organizationName}: Event "${e.title}" (${e.status})`,
          timestamp: e.adviserDecisionDate || e.submittedDate || e.date,
          time: e.adviserDecisionDate || e.submittedDate || e.date,
        })
      })

    adviserDocuments
      .filter((d) => d.organizationId && assignedOrgIds.has(String(d.organizationId)))
      .forEach((d) => {
        items.push({
          id: `doc-${d.id}`,
          description: `${d.organizationName}: Document "${d.title}" (${d.status})`,
          message: `${d.organizationName}: Document "${d.title}" (${d.status})`,
          timestamp: d.reviewedAt || d.submittedDate,
          time: d.reviewedAt || d.submittedDate,
        })
      })

    officerAnnouncements
      .filter((a) => a.organizationId && assignedOrgIds.has(String(a.organizationId)))
      .forEach((a) => {
        items.push({
          id: `ann-${a.id}`,
          description: `${a.organizationName}: Announcement "${a.title}"`,
          message: `${a.organizationName}: Announcement "${a.title}"`,
          timestamp: a.date,
          time: a.date,
        })
      })

    return items.sort((a, b) => {
      const timeA = a.timestamp ? new Date(a.timestamp).getTime() : 0
      const timeB = b.timestamp ? new Date(b.timestamp).getTime() : 0
      return timeB - timeA
    })
  }, [currentUser, adminOrganizations, notifications, adminAuditLogs, officerEvents, adviserDocuments, officerAnnouncements]
  )

  const eventRegisteredCounts = useMemo(
    () => Object.fromEntries(officerEvents.map((ev) => [ev.id, ev.registeredCount ?? ev.registrations ?? 0])),
    [officerEvents]
  )

  const organizationApplications = useMemo(
    () =>
      adminOrganizations
        .filter((org) => ['PENDING', 'ACTIVE', 'INACTIVE', 'REJECTED', 'RETURNED'].includes(String(org.status || '').toUpperCase()))
        .map((org) => {
          const rawOrgStatus = String(org.accreditationStatus || org.status || 'PENDING').toUpperCase()
          const mappedStatus =
            rawOrgStatus === 'ACCREDITED' || rawOrgStatus === 'ACTIVE'
              ? 'APPROVED'
              : rawOrgStatus === 'INACTIVE'
                ? 'REJECTED'
                : rawOrgStatus
          return {
            id: org.id,
            organizationId: org.id,
            name: org.name,
            acronym: org.acronym,
            category: org.category,
            scope: org.scope,
            college: org.college,
            department: org.department,
            adviser: org.adviser,
            submittedBy: org.officers[0]?.name || 'Organization Representative',
            submittedDate: org.establishedDate,
            status: mappedStatus,
            mission: org.mission,
            vision: org.vision,
            proposedOfficers: org.officers,
            documents: org.documents,
          }
        }),
    [adminOrganizations]
  )

  const captureUndo = useCallback(() => () => {}, [])

  // --- API Action Handlers ---

  const submitMembershipRequest = useCallback(async (orgParam, payload = {}) => {
    const orgId = typeof orgParam === 'object' && orgParam !== null
      ? (orgParam.id ?? orgParam.organizationId ?? orgParam.organization_id)
      : orgParam

    if (!orgId) {
      return { ok: false, error: 'Invalid organization.' }
    }

    if (!currentUser) {
      return { ok: false, error: 'Please sign in with your verified student account to submit an application.' }
    }

    const appType = String(payload.applicationType || payload.application_type || 'MEMBER').toUpperCase() === 'OFFICER'
      ? 'OFFICER'
      : 'MEMBER'

    try {
      const response = await fetch('/api/members/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organization_id: Number(orgId),
          application_type: appType,
          desired_position: appType === 'OFFICER'
            ? (payload.desiredPosition || payload.desired_position || payload.desiredRole || 'OTHER_OFFICER')
            : 'MEMBER',
          desired_committee: appType === 'OFFICER'
            ? (payload.desiredCommittee || payload.desired_committee || payload.committee || null)
            : null,
          access_code: payload.accessCode || payload.access_code || undefined,
          cor_file_name: payload.corFileName || currentUser?.corFileName || null,
          cor_file_data: payload.corFileData || null,
          message: payload.message || payload.reason || '',
          reason: payload.message || payload.reason || '',
        }),
      })

      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to submit application.' }
      }

      await refreshPortalData()
      return { ok: true, application: data }
    } catch (err) {
      return { ok: false, error: err.message || 'Network error submitting application.' }
    }
  }, [currentUser, refreshPortalData])

  const cancelMembershipApplication = useCallback(async (applicationId) => {
    try {
      const response = await fetch(`/api/members/applications/${applicationId}/review`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'CANCELLED' }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to cancel application.' }
      }
      await refreshPortalData()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err.message || 'Network error cancelling application.' }
    }
  }, [refreshPortalData])

  const updateOrganizationRolePermissions = useCallback(async (organizationId, roleCode, payload = {}) => {
    if (!organizationId || !roleCode) {
      return { ok: false, error: 'Organization and role are required.' }
    }
    try {
      const response = await fetch(`/api/rbac/organization/${organizationId}/roles/${encodeURIComponent(roleCode)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to update role permissions.' }
      }
      await refreshPortalData()
      await refreshCurrentUser()
      return { ok: true, data }
    } catch (err) {
      return { ok: false, error: err.message || 'Network error updating role permissions.' }
    }
  }, [refreshPortalData, refreshCurrentUser])

  const approveOfficerMembershipRequest = useCallback(async (applicationId, position = null, customTitle = null, committee = null) => {
    const body = {
      status: 'APPROVED',
      reviewed_by: currentUser?.dbUserId || currentUser?.id || null,
    }
    if (position) {
      body.position = position
      if (customTitle) body.custom_title = customTitle
      body.committee = committee || getHierarchyEntry(position).defaultCommittee
    }
    const response = await fetch(`/api/members/applications/${applicationId}/review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      return { ok: false, error: err.error || 'Unable to approve application.' }
    }
    await refreshPortalData()
    await refreshCurrentUser()
    return { ok: true }
  }, [currentUser, refreshPortalData, refreshCurrentUser])

  const rejectOfficerMembershipRequest = useCallback(async (applicationId, reason = '') => {
    const response = await fetch(`/api/members/applications/${applicationId}/review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'REJECTED',
        reviewed_by: currentUser?.dbUserId || currentUser?.id || null,
        review_remarks: reason,
        reason,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    await refreshCurrentUser()
    return true
  }, [currentUser, refreshPortalData, refreshCurrentUser])

  const assignOfficerPosition = useCallback(async (membershipId, nextPosition, customTitle = '', committee = '', actionType = '') => {
    try {
      const response = await fetch(`/api/members/${membershipId}/position`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          position: nextPosition,
          custom_title: customTitle,
          committee: committee || getHierarchyEntry(nextPosition).defaultCommittee,
          action_type: actionType || undefined,
          updated_by: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      if (!response.ok) {
        const err = await response.json().catch(() => ({}))
        return { ok: false, reason: err.error || 'Unable to assign officer position.' }
      }
      await refreshPortalData()
      await refreshCurrentUser()
      return { ok: true }
    } catch {
      return { ok: false, reason: 'Network error while updating officer position.' }
    }
  }, [currentUser, refreshPortalData, refreshCurrentUser])

  const demoteOfficerMember = useCallback(async (membershipId, nextPosition = 'MEMBER', committee = 'General Operations Committee', customTitle = '') => {
    return assignOfficerPosition(membershipId, nextPosition, customTitle, committee, 'DEMOTE')
  }, [assignOfficerPosition])

  const removeOfficerMember = useCallback(async (membershipId) => {
    try {
      const response = await fetch(`/api/members/${membershipId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          removed_by: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      if (!response.ok) {
        const err = await response.json().catch(() => ({}))
        return { ok: false, reason: err.error || 'Unable to remove officer from organization.' }
      }
      await refreshPortalData()
      await refreshCurrentUser()
      return { ok: true }
    } catch {
      return { ok: false, reason: 'Network error while removing officer.' }
    }
  }, [currentUser, refreshPortalData, refreshCurrentUser])

  const addOfficerMember = useCallback(async (payload) => {
    const orgId = payload.organizationId || currentUser?.organizationId || adminOrganizations[0]?.id
    if (!orgId) return { ok: false, error: 'No active organization selected.' }
    try {
      const regRes = await fetch('/api/users/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          first_name: payload.firstName,
          last_name: payload.lastName,
          email: payload.email,
          password: payload.password || `WMSU-${payload.studentNumber}`,
          student_number: payload.studentNumber,
          program: payload.program,
          year_level: payload.yearLevel,
          cor_file_name: payload.corFileName,
          cor_file_data: payload.corFileData,
          require_cor: true,
          organization_id: orgId,
          position: payload.position || 'OTHER_OFFICER',
          custom_title: payload.customTitle || null,
          committee: payload.committee || getHierarchyEntry(payload.position || 'OTHER_OFFICER').defaultCommittee,
          direct_enroll: true,
          enrolled_by: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
        }),
      })
      const data = await regRes.json().catch(() => ({}))
      if (!regRes.ok) {
        return { ok: false, error: data.error || 'Unable to enroll officer.' }
      }
      await refreshPortalData()
      return { ok: true, user: data }
    } catch (err) {
      return { ok: false, error: err.message || 'Network error enrolling officer.' }
    }
  }, [currentUser, adminOrganizations, refreshPortalData])

  const previewBulkEnrollStudents = useCallback(async (organizationId, students = []) => {
    try {
      const response = await fetch('/api/members/bulk-enroll/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organization_id: organizationId,
          students,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to preview bulk student enrollment.' }
      }
      return data
    } catch (err) {
      return { ok: false, error: err.message || 'Network error while previewing bulk enrollment.' }
    }
  }, [])

  const commitBulkEnrollStudents = useCallback(async (organizationId, students = [], options = {}) => {
    const chunkSize = 20
    const sendEmails = options.sendEmails !== false
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null
    const aggregated = {
      ok: true,
      mailerConfigured: false,
      created: [],
      linked: [],
      updated: [],
      failed: [],
    }
    try {
      for (let offset = 0; offset < students.length; offset += chunkSize) {
        const chunk = students.slice(offset, offset + chunkSize)
        const response = await fetch('/api/members/bulk-enroll', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            organization_id: organizationId,
            students: chunk,
            send_emails: sendEmails,
          }),
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          chunk.forEach((row, idx) => {
            aggregated.failed.push({
              rowIndex: offset + idx,
              rowNumber: offset + idx + 1,
              studentNumber: row.studentNumber || row.student_number || '',
              email: row.email || '',
              name: [row.firstName || row.first_name, row.lastName || row.last_name].filter(Boolean).join(' '),
              error: data.error || 'Batch request failed.',
            })
          })
        } else {
          if (data.mailerConfigured) aggregated.mailerConfigured = true
          if (Array.isArray(data.created)) aggregated.created.push(...data.created)
          if (Array.isArray(data.linked)) aggregated.linked.push(...data.linked)
          if (Array.isArray(data.updated)) aggregated.updated.push(...data.updated)
          if (Array.isArray(data.failed)) {
            aggregated.failed.push(
              ...data.failed.map((f) => ({
                ...f,
                rowNumber: offset + (f.rowIndex ?? 0) + 1,
              }))
            )
          }
        }
        onProgress?.({
          completed: Math.min(offset + chunk.length, students.length),
          total: students.length,
        })
      }
      await refreshPortalData()
      return {
        ...aggregated,
        summary: {
          total: students.length,
          createdCount: aggregated.created.length,
          linkedCount: aggregated.linked.length,
          updatedCount: aggregated.updated.length,
          failedCount: aggregated.failed.length,
        },
      }
    } catch (err) {
      return { ok: false, error: err.message || 'Network error while committing bulk enrollment.' }
    }
  }, [refreshPortalData])

  const updateOfficerMemberStatus = useCallback(async (membershipId, nextStatus) => {
    const response = await fetch(`/api/members/${membershipId}/position`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: nextStatus,
        updated_by: currentUser?.dbUserId || currentUser?.id || null,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser, refreshPortalData])

  const registerParticipantForEvent = useCallback(async (eventId, participantPayload = null) => {
    const studentId = currentUser?.studentRecordId || currentUser?.studentDbId || currentUser?.student_id || currentUser?.id || null
    const body = {
      event_id: eventId,
      student_id: studentId,
      user_id: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
      ...(participantPayload ? {
        student_number: participantPayload.studentNumber,
        first_name: participantPayload.firstName,
        last_name: participantPayload.lastName,
        email: participantPayload.email,
        program: participantPayload.program,
        year_level: participantPayload.yearLevel,
        cor_file_name: participantPayload.corFileName,
        cor_file_data: participantPayload.corFileData,
        require_cor: Boolean(participantPayload.requireCor),
      } : {}),
    }
    try {
      const response = await fetch('/api/attendance/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to complete event registration.' }
      }
      await refreshPortalData()
      if (currentUser) await refreshCurrentUser()
      return { ok: true, registration: data }
    } catch (err) {
      return { ok: false, error: err.message || 'Network error registering for event.' }
    }
  }, [currentUser, refreshPortalData, refreshCurrentUser])

  const registerForEvent = useCallback(async (eventId, participantPayload = null) => {
    const result = await registerParticipantForEvent(eventId, participantPayload)
    return participantPayload ? result : result.ok
  }, [registerParticipantForEvent])

  const cancelEventRegistration = useCallback(async (registrationOrEventId) => {
    const reg =
      studentRegistrations.find(
        (r) =>
          String(r.id) === String(registrationOrEventId) ||
          String(r.registrationId) === String(registrationOrEventId)
      ) ||
      studentRegistrations.find(
        (r) =>
          String(r.eventId) === String(registrationOrEventId) &&
          currentUser?.studentId &&
          String(r.studentId) === String(currentUser.studentId)
      )
    if (!reg) return false
    const targetRegId = reg.registrationId ?? reg.id
    const response = await fetch(`/api/attendance/registrations/${targetRegId}/cancel`, {
      method: 'PUT',
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [studentRegistrations, currentUser, refreshPortalData])

  const checkInStudent = useCallback(async (eventId, registrationCodeOrStudentId, method = 'QR_SCAN') => {
    const rawInput = String(registrationCodeOrStudentId || '').trim()
    let code = rawInput
    if (!code) return { ok: false, message: 'Enter a student registration code or Student ID, or scan a QR pass.' }

    if (code.startsWith('{')) {
      try {
        const parsed = JSON.parse(code)
        if (parsed && typeof parsed === 'object') {
          if (parsed.eventId !== undefined && parsed.eventId !== null && String(parsed.eventId) !== String(eventId)) {
            return { ok: false, message: 'This QR Event Pass belongs to a different event.' }
          }
          code = String(
            parsed.code || parsed.qrCodeValue || parsed.studentId || parsed.student_number || parsed.id || code
          ).trim()
        }
      } catch {
        // Keep raw code if payload is not JSON
      }
    }

    const matchedReg = studentRegistrations.find(
      (r) =>
        String(r.eventId) === String(eventId) &&
        (String(r.id).toUpperCase() === code.toUpperCase() ||
          String(r.studentId).toUpperCase() === code.toUpperCase() ||
          `UNIDOS-${String(r.id).toUpperCase()}` === code.toUpperCase() ||
          String(r.qrCodeValue || '').toUpperCase() === code.toUpperCase())
    )

    const response = await fetch('/api/attendance/check-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_id: eventId,
        student_id: matchedReg?.studentRecordId || undefined,
        student_number: rawInput.startsWith('{') ? rawInput : (matchedReg?.studentId || code),
        method: method || 'QR_SCAN',
        recorded_by: currentUser?.dbUserId || currentUser?.id || null,
        status: 'PRESENT',
      }),
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      return {
        ok: false,
        alreadyCheckedIn: Boolean(payload.alreadyCheckedIn || response.status === 409),
        message: payload.error || 'Unable to record attendance for this QR pass or code.',
      }
    }
    await refreshPortalData()
    return {
      ok: true,
      message: `Attendance recorded for ${matchedReg?.studentId || code}.`,
      data: payload,
    }
  }, [studentRegistrations, currentUser?.dbUserId, currentUser?.id, refreshPortalData])

  const attendWithEventQr = useCallback(async ({
    eventId,
    qrPayload,
    qrToken,
    studentId,
    studentNumber,
    registrationCode,
  }) => {
    const cleanPayload = String(qrPayload || '').trim()
    const cleanToken = String(qrToken || '').trim()
    if (!eventId || (!cleanPayload && !cleanToken)) {
      return { ok: false, message: 'Please scan a valid Event Attendance QR code.' }
    }
    try {
      const res = await fetch('/api/attendance/verify-qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_id: eventId,
          qr_payload: cleanPayload || undefined,
          qr_token: cleanToken || undefined,
          student_id: studentId ?? currentUser?.studentRecordId ?? currentUser?.studentId,
          student_number: studentNumber ?? currentUser?.studentNumber ?? currentUser?.studentId,
          registration_code: registrationCode || undefined,
          user_id: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        return {
          ok: false,
          alreadyCheckedIn: Boolean(payload.alreadyCheckedIn || res.status === 409),
          message: payload.error || 'Failed to verify Event Attendance QR code.',
        }
      }
      await refreshPortalData()
      return {
        ok: true,
        method: 'QR_SCAN',
        message: payload.message || 'QR attendance recorded successfully!',
        data: payload,
      }
    } catch (err) {
      return { ok: false, message: err.message || 'Network error while verifying QR attendance.' }
    }
  }, [currentUser, refreshPortalData])

  const getEventAttendanceCode = useCallback(async (eventId) => {
    if (!eventId) return null
    try {
      const res = await fetch(`/api/attendance/event/${eventId}/code`)
      if (!res.ok) return null
      return await res.json()
    } catch {
      return null
    }
  }, [])

  const generateEventAttendanceCode = useCallback(async (eventId, action = 'generate', active) => {
    if (!eventId) return null
    try {
      const res = await fetch(`/api/attendance/event/${eventId}/code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          active,
          user_id: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
        }),
      })
      if (!res.ok) return null
      return await res.json()
    } catch {
      return null
    }
  }, [currentUser])

  const attendWithEventCode = useCallback(async ({
    eventId,
    code,
    studentId,
    studentNumber,
    registrationCode,
  }) => {
    const cleanCode = String(code || '').trim()
    if (!eventId || !cleanCode) {
      return { ok: false, message: 'Please provide both an event and the attendance code.' }
    }
    try {
      const res = await fetch('/api/attendance/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_id: eventId,
          code: cleanCode,
          student_id: studentId ?? currentUser?.studentRecordId ?? currentUser?.studentId,
          student_number: studentNumber ?? currentUser?.studentId,
          registration_code: registrationCode || undefined,
          user_id: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        return {
          ok: false,
          alreadyCheckedIn: Boolean(payload.alreadyCheckedIn || res.status === 409),
          message: payload.error || 'Failed to verify attendance code.',
        }
      }
      await refreshPortalData()
      return {
        ok: true,
        alreadyCheckedIn: Boolean(payload.alreadyCheckedIn),
        message: payload.message || 'Attendance recorded successfully!',
        data: payload,
      }
    } catch (err) {
      return { ok: false, message: err.message || 'Network error while recording attendance.' }
    }
  }, [currentUser, refreshPortalData])

  const toggleStudentAttendance = useCallback(async ({ eventId, studentId, status }) => {
    if (!eventId || !studentId) return { ok: false, message: 'Missing event or student ID.' }
    try {
      const res = await fetch('/api/attendance/manual-toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_id: eventId,
          student_id: studentId,
          status,
          recorded_by: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        return { ok: false, message: payload.error || 'Unable to update attendance.' }
      }
      await refreshPortalData()
      return { ok: true, message: payload.message || 'Attendance updated.', data: payload }
    } catch (err) {
      return { ok: false, message: err.message || 'Network error.' }
    }
  }, [currentUser, refreshPortalData])

  const saveOfficerEvent = useCallback(async (eventPayload, statusOverride) => {
    const orgId = eventPayload.organizationId || currentUser?.organizationId || adminOrganizations[0]?.id
    if (!orgId) return null

    const extractLocalDateString = (val) => {
      if (!val) {
        const now = new Date()
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      }
      const str = String(val).trim()
      const directMatch = str.match(/^(\d{4}-\d{2}-\d{2})/)
      if (directMatch && !str.includes('Z')) {
        return directMatch[1]
      }
      const parsed = new Date(str)
      if (Number.isNaN(parsed.getTime())) {
        const now = new Date()
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      }
      return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`
    }

    const baseLocalDate = extractLocalDateString(eventPayload.rawDate || eventPayload.startDatetime || eventPayload.date)
    const cleanStartTime = eventPayload.startTime && /^\d{2}:\d{2}/.test(eventPayload.startTime)
      ? eventPayload.startTime.slice(0, 5)
      : '08:00'
    const cleanEndTime = eventPayload.endTime && /^\d{2}:\d{2}/.test(eventPayload.endTime)
      ? eventPayload.endTime.slice(0, 5)
      : '23:59'

    const startDateObj = new Date(`${baseLocalDate}T${cleanStartTime}:00`)
    const endDateObj = new Date(`${baseLocalDate}T${cleanEndTime}:00`)
    const startIso = Number.isNaN(startDateObj.getTime()) ? new Date().toISOString() : startDateObj.toISOString()
    const endIso = Number.isNaN(endDateObj.getTime()) ? startIso : endDateObj.toISOString()

    const targetStatus = statusOverride || eventPayload.status || 'SUBMITTED'
    const dbStatus = ['SUBMITTED', 'UNDER_REVIEW', 'PENDING'].includes(targetStatus) ? 'SUBMITTED' : targetStatus

    const isUpdate = Boolean(eventPayload.id || eventPayload.eventId)
    const url = isUpdate ? `/api/events/${eventPayload.id || eventPayload.eventId}` : '/api/events'
    const method = isUpdate ? 'PUT' : 'POST'

    const complianceName = eventPayload.complianceFileName
      ? String(eventPayload.complianceFileName).trim()
      : (Array.isArray(eventPayload.supportingDocuments) && eventPayload.supportingDocuments[0] ? String(eventPayload.supportingDocuments[0]).trim() : undefined)
    const supportingList = complianceName
      ? [complianceName]
      : (Array.isArray(eventPayload.supportingDocuments) ? eventPayload.supportingDocuments : undefined)

    const rawCap = eventPayload.capacity ?? eventPayload.maxParticipants
    const parsedCap = rawCap !== null && rawCap !== undefined && rawCap !== '' ? Number(rawCap) : null
    const validCap = Number.isFinite(parsedCap) && parsedCap > 0 ? parsedCap : null

    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organization_id: orgId,
        title: eventPayload.title,
        description: eventPayload.description,
        venue: eventPayload.location || eventPayload.venue,
        location: eventPayload.location || eventPayload.venue,
        start_date: startIso,
        start_datetime: startIso,
        end_date: endIso,
        end_datetime: endIso,
        event_type: eventPayload.category || eventPayload.eventType || 'Academic',
        category: eventPayload.category || eventPayload.eventType || 'Academic',
        status: dbStatus,
        max_participants: validCap,
        capacity: validCap,
        target_audience: eventPayload.targetAudience ?? eventPayload.target_audience ?? undefined,
        registration_deadline: eventPayload.registrationDeadline ?? eventPayload.registration_deadline ?? undefined,
        budget: eventPayload.budget !== undefined && eventPayload.budget !== '' ? Number(eventPayload.budget) : undefined,
        ...(complianceName !== undefined ? { compliance_file_name: complianceName } : {}),
        ...(eventPayload.complianceFileData !== undefined ? { compliance_file_data: eventPayload.complianceFileData } : {}),
        ...(eventPayload.imageName !== undefined ? { image_name: eventPayload.imageName } : {}),
        ...(eventPayload.imageData !== undefined ? { image_data: eventPayload.imageData } : {}),
        ...(eventPayload.removeImage ? { remove_image: true } : {}),
        ...(supportingList !== undefined ? { supporting_documents: supportingList } : {}),
        created_by: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
        updated_by: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
        user_id: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
      }),
    })
    if (!response.ok) {
      const errPayload = await response.json().catch(() => ({}))
      return {
        ok: false,
        error: errPayload.error || 'Unable to save the event proposal to the database.',
      }
    }
    const saved = await response.json()
    await refreshPortalData()
    return normalizeEvent(saved)
  }, [currentUser?.organizationId, currentUser?.userId, currentUser?.dbUserId, currentUser?.id, adminOrganizations, refreshPortalData])

  const updateOfficerEventBudget = useCallback(async (eventId, budgetValue) => {
    if (!eventId) return { ok: false, error: 'Event ID is required.' }
    const numBudget = budgetValue === '' || budgetValue === null || budgetValue === undefined
      ? null
      : Number(budgetValue)
    if (numBudget !== null && (!Number.isFinite(numBudget) || numBudget < 0)) {
      return { ok: false, error: 'Enter a valid non-negative budget amount in PHP.' }
    }
    try {
      const response = await fetch(`/api/events/${eventId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          budget: numBudget,
          updated_by: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
          user_id: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: payload.error || 'Unable to update event budget.' }
      }
      await refreshPortalData()
      return { ok: true, event: normalizeEvent(payload) }
    } catch {
      return { ok: false, error: 'Network error while updating event budget.' }
    }
  }, [currentUser, refreshPortalData])

  const deleteOfficerEvent = useCallback(async (eventId) => {
    if (!eventId) return { ok: false, error: 'Event ID is required.' }
    try {
      const response = await fetch(`/api/events/${eventId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: payload.error || 'Unable to delete event.' }
      }
      await refreshPortalData()
      return { ok: true }
    } catch {
      return { ok: false, error: 'Network error while deleting event.' }
    }
  }, [currentUser, refreshPortalData])

  const reviewAdviserRequest = useCallback(async (kindOrId, idOrStatus, decisionOrReason = '', commentMaybe = '') => {
    // Support both 4-arg (kind, id, decision, comment) and 3-arg (id, status, reason)
    const isFourArg = ['EVENT', 'DOCUMENT'].includes(String(kindOrId).toUpperCase())
    const kind = isFourArg ? String(kindOrId).toUpperCase() : 'EVENT'
    const itemId = isFourArg ? idOrStatus : kindOrId
    const nextStatus = isFourArg ? decisionOrReason : idOrStatus
    const reviewRemarks = String((isFourArg ? commentMaybe : decisionOrReason) || '').trim()

    if (kind === 'DOCUMENT') {
      const docStatus = nextStatus === 'RETURNED' ? 'REJECTED' : nextStatus
      const response = await fetch(`/api/documents/${itemId}/review`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: docStatus,
          reviewed_by: currentUser?.dbUserId || currentUser?.id || null,
          review_remarks: reviewRemarks,
        }),
      })
      if (!response.ok) return false
      await refreshPortalData()
      return true
    }

    const dbStatus = ['RETURNED', 'RETURNED_FOR_REVISION'].includes(nextStatus)
      ? 'DRAFT'
      : nextStatus === 'APPROVED'
        ? 'APPROVED'
        : 'CANCELLED'

    const response = await fetch(`/api/events/${itemId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: dbStatus,
        approved_by: currentUser?.dbUserId || currentUser?.id || null,
        review_remarks: reviewRemarks,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    await refreshCurrentUser()
    return true
  }, [currentUser, refreshPortalData, refreshCurrentUser])

  const reviewAccomplishmentReport = useCallback(async (reportId, decision, comment = '') => {
    const docStatus = decision === 'VERIFIED' || decision === 'APPROVED' ? 'APPROVED' : 'REJECTED'
    const response = await fetch(`/api/documents/${reportId}/review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: docStatus,
        reviewed_by: currentUser?.dbUserId || currentUser?.id || null,
        review_remarks: comment.trim(),
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    await refreshCurrentUser()
    return true
  }, [currentUser, refreshPortalData, refreshCurrentUser])

  const reviewAdminEvent = useCallback(async (eventId, decision, comment = '') => {
    const dbStatus = decision === 'APPROVED' ? 'APPROVED' : decision === 'RETURNED' ? 'DRAFT' : 'CANCELLED'
    const response = await fetch(`/api/events/${eventId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: dbStatus,
        approved_by: currentUser?.dbUserId || currentUser?.id || null,
        review_remarks: String(comment || '').trim(),
        is_published: decision === 'APPROVED' ? false : undefined,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    await refreshCurrentUser()
    return true
  }, [currentUser, refreshPortalData, refreshCurrentUser])

  const publishAdminEvent = useCallback(async (eventId) => {
    const response = await fetch(`/api/events/${eventId}/publish`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        approved_by: currentUser?.dbUserId || currentUser?.id || null,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    await refreshCurrentUser()
    return true
  }, [currentUser, refreshPortalData, refreshCurrentUser])

  const saveOfficerAnnouncement = useCallback(async (announcementPayload) => {
    const orgId = announcementPayload.organizationId || currentUser?.organizationId || adminOrganizations[0]?.id
    if (!orgId) return false
    const isUpdate = Boolean(announcementPayload.id || announcementPayload.announcementId)
    const url = isUpdate
      ? `/api/announcements/${announcementPayload.id || announcementPayload.announcementId}`
      : '/api/announcements'
    const method = isUpdate ? 'PUT' : 'POST'

    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organization_id: orgId,
        title: announcementPayload.title,
        content: announcementPayload.content || announcementPayload.description,
        status: announcementPayload.status || 'PUBLISHED',
        is_pinned: Boolean(announcementPayload.isPinned),
        ...(announcementPayload.status === 'DRAFT'
          ? { published_at: null }
          : announcementPayload.status === 'ARCHIVED'
            ? {}
            : { published_at: new Date().toISOString() }),
        created_by: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
        user_id: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser?.organizationId, currentUser?.userId, currentUser?.dbUserId, currentUser?.id, adminOrganizations, refreshPortalData])

  const archiveOfficerAnnouncement = useCallback(async (announcementId) => {
    const existing = rawAnnouncements.find((a) => String(a.announcement_id ?? a.id) === String(announcementId))
    if (!existing) return false
    const response = await fetch(`/api/announcements/${announcementId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: existing.title,
        content: existing.content,
        status: 'ARCHIVED',
        is_pinned: false,
        user_id: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser?.dbUserId, currentUser?.id, currentUser?.userId, rawAnnouncements, refreshPortalData])

  const deleteOfficerAnnouncement = useCallback(async (announcementId) => {
    const response = await fetch(`/api/announcements/${announcementId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: currentUser?.dbUserId || currentUser?.id || currentUser?.userId || null,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser, refreshPortalData])

  const addOfficerDocument = useCallback(async (docPayload) => {
    const orgId = docPayload.organizationId || currentUser?.organizationId || adminOrganizations[0]?.id
    if (!orgId) return false

    // =========================================================================
    // [GOOGLE DRIVE API PLACEHOLDER - FRONTEND DOCUMENT / IMAGE UPLOAD]
    // Insert Google Drive API client upload call here if uploading directly from
    // client or via `/api/documents` multipart upload to Google Drive folder,
    // then pass the returned Google Drive `webViewLink` / `webContentLink` as `file_url`.
    //
    //   ...
    //
    // =========================================================================

    const response = await fetch('/api/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organization_id: orgId,
        title: docPayload.title,
        doc_type: docPayload.type || docPayload.docType || 'OTHER',
        file_url: docPayload.fileUrl || docPayload.fileName || '',
        file_name: docPayload.fileName || null,
        file_data: docPayload.fileData || null,
        academic_year: docPayload.academicYear || adminSettings.academicYear,
        semester: docPayload.semester || adminSettings.semester,
        uploaded_by: currentUser?.dbUserId || currentUser?.id || null,
        review_remarks: null,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser?.organizationId, currentUser?.dbUserId, currentUser?.id, adminOrganizations, adminSettings, refreshPortalData])

  const addOfficerAccomplishmentReport = useCallback(async (reportPayload) => {
    const orgId = reportPayload.organizationId || currentUser?.organizationId || adminOrganizations[0]?.id
    if (!orgId || !reportPayload.title) return false

    // =========================================================================
    // [DATABASE LINK: DOCUMENTS TABLE - ACCOMPLISHMENT REPORT]
    // In database/student_org_db.sql, accomplishment reports map directly
    // to the `documents` table using `type = 'REPORT'`.
    // Supporting metadata (attendees count, activity date, highlights)
    // is stored in `review_remarks` or title.
    // If a dedicated accomplishment_reports table is added in the database schema,
    // this comment marks the exact endpoint integration point.
    // =========================================================================

    const resolvedTitle = reportPayload.title.trim()
    const metadata = {
      eventId: reportPayload.eventId || null,
      venue: (reportPayload.venue || '').trim(),
      time: (reportPayload.time || '').trim(),
      registeredCount: reportPayload.registeredCount !== undefined && reportPayload.registeredCount !== null ? Number(reportPayload.registeredCount) : null,
      attendance: reportPayload.attendance !== undefined && reportPayload.attendance !== null && reportPayload.attendance !== '' ? Number(reportPayload.attendance) : null,
      eventDate: reportPayload.eventDate || new Date().toISOString().slice(0, 10),
      objectives: (reportPayload.objectives || '').trim(),
      activitiesConducted: (reportPayload.activitiesConducted || reportPayload.activities || '').trim(),
      results: (reportPayload.results || reportPayload.summary || '').trim(),
      problemsEncountered: (reportPayload.problemsEncountered || reportPayload.problems || '').trim(),
      recommendations: (reportPayload.recommendations || '').trim(),
      summary: (reportPayload.summary || reportPayload.results || reportPayload.objectives || '').trim(),
      adviserRemarks: '',
    }
    const remarksJson = JSON.stringify(metadata)

    // =========================================================================
    // [GOOGLE DRIVE API PLACEHOLDER — REPORT ATTACHMENT UPLOAD]
    // Insert Google Drive API multipart upload here to upload report PDF/images
    // and assign the generated Google Drive webViewLink to `file_url`.
    // =========================================================================
    const fileUrl = reportPayload.fileUrl || (
      reportPayload.fileName
        ? `/reports/${encodeURIComponent(reportPayload.fileName)}`
        : `/reports/${encodeURIComponent(resolvedTitle)}.pdf`
    )

    const response = await fetch('/api/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organization_id: orgId,
        title: resolvedTitle,
        type: 'REPORT',
        file_url: fileUrl,
        file_name: reportPayload.fileName || null,
        file_data: reportPayload.fileData || null,
        academic_year: reportPayload.academicYear || adminSettings.academicYear,
        semester: reportPayload.semester || adminSettings.semester,
        uploaded_by: currentUser?.dbUserId || currentUser?.id || null,
        review_remarks: remarksJson,
        ...metadata,
      }),
    })

    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser?.organizationId, currentUser?.dbUserId, currentUser?.id, adminOrganizations, adminSettings, refreshPortalData])

  const reviewAdviserDocument = useCallback(async (documentId, status, remarks = '') => {
    const upperStatus = String(status || '').trim().toUpperCase()
    const mappedStatus = ['RETURNED', 'REVISION_REQUESTED', 'RETURNED_FOR_REVISION'].includes(upperStatus)
      ? 'REJECTED'
      : upperStatus
    const response = await fetch(`/api/documents/${documentId}/review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: mappedStatus,
        reviewed_by: currentUser?.dbUserId || currentUser?.id || null,
        review_remarks: remarks,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    await refreshCurrentUser()
    return true
  }, [currentUser, refreshPortalData, refreshCurrentUser])

  const updateOfficerOrganizationProfile = useCallback(async (orgUpdates) => {
    const orgId = orgUpdates.id || orgUpdates.organizationId || currentUser?.organizationId || adminOrganizations[0]?.id
    if (!orgId) return false
    const currentOrg = rawOrganizations.find((o) => String(o.organization_id ?? o.id) === String(orgId))
    if (!currentOrg) return false

    // =========================================================================
    // [GOOGLE DRIVE API PLACEHOLDER - ORGANIZATION LOGO IMAGE]
    // Insert Google Drive API image upload call here so `orgUpdates.logo` stores
    // the Google Drive image link (`https://drive.google.com/uc?id=...`).
    //
    //   ...
    //
    // =========================================================================

    const response = await fetch(`/api/organizations/${orgId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: orgUpdates.name ?? currentOrg.name,
        acronym: orgUpdates.acronym !== undefined ? orgUpdates.acronym : currentOrg.acronym,
        category: orgUpdates.category !== undefined ? orgUpdates.category : currentOrg.category,
        org_type: orgUpdates.category || orgUpdates.orgType || currentOrg.org_type,
        scope: orgUpdates.scope ?? currentOrg.scope,
        college_id: orgUpdates.collegeId !== undefined ? orgUpdates.collegeId : currentOrg.college_id,
        department_id: orgUpdates.departmentId !== undefined ? orgUpdates.departmentId : currentOrg.department_id,
        description: orgUpdates.description ?? currentOrg.description,
        mission: orgUpdates.mission !== undefined ? orgUpdates.mission : currentOrg.mission,
        vision: orgUpdates.vision !== undefined ? orgUpdates.vision : currentOrg.vision,
        ...(orgUpdates.officialEmail !== undefined ? { official_email: orgUpdates.officialEmail } : {}),
        ...(orgUpdates.contactNumber !== undefined ? { contact_number: orgUpdates.contactNumber } : {}),
        ...(orgUpdates.socialMedia !== undefined ? { social_media: orgUpdates.socialMedia } : {}),
        logo: orgUpdates.logo !== undefined ? orgUpdates.logo : currentOrg.logo,
        eligible_level: orgUpdates.eligibleLevel !== undefined ? orgUpdates.eligibleLevel : currentOrg.eligible_level,
        min_year_level: orgUpdates.minYearLevel !== undefined ? orgUpdates.minYearLevel : currentOrg.min_year_level,
        max_year_level: orgUpdates.maxYearLevel !== undefined ? orgUpdates.maxYearLevel : currentOrg.max_year_level,
        eligibility_notes: orgUpdates.eligibilityNotes !== undefined ? orgUpdates.eligibilityNotes : currentOrg.eligibility_notes,
        ...(orgUpdates.membershipType !== undefined ? { membership_type: orgUpdates.membershipType } : {}),
        ...(orgUpdates.privateAccessMode !== undefined ? { private_access_mode: orgUpdates.privateAccessMode } : {}),
        ...(orgUpdates.privateAccessCode !== undefined ? { private_access_code: orgUpdates.privateAccessCode } : {}),
        ...(orgUpdates.privateAccessNotes !== undefined ? { private_access_notes: orgUpdates.privateAccessNotes } : {}),
        status: orgUpdates.status ?? currentOrg.status,
        accreditation_status: orgUpdates.accreditationStatus ?? currentOrg.accreditation_status,
        approved_by: currentUser?.dbUserId || currentUser?.id || null,
        updated_by: currentUser?.dbUserId || currentUser?.id || null,
        user_id: currentUser?.dbUserId || currentUser?.id || null,
        ...(orgUpdates.adviserId !== undefined ? { adviser_id: orgUpdates.adviserId } : {}),
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser?.organizationId, currentUser?.dbUserId, currentUser?.id, adminOrganizations, rawOrganizations, refreshPortalData])

  const updateOfficerOrganizationLogo = useCallback(async (logoData) => {
    const orgId = currentUser?.organizationId || adminOrganizations[0]?.id
    if (!orgId) return false
    const response = await fetch(`/api/organizations/${orgId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        logo: logoData,
        updated_by: currentUser?.dbUserId || currentUser?.id || null,
        user_id: currentUser?.dbUserId || currentUser?.id || null,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser, adminOrganizations, refreshPortalData])

  const updateOfficerOrganizationContact = useCallback(async (contactValues) => {
    const orgId = currentUser?.organizationId || adminOrganizations[0]?.id
    if (!orgId) return false
    const response = await fetch(`/api/organizations/${orgId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        official_email: String(contactValues.officialEmail || '').trim() || null,
        contact_number: String(contactValues.contactNumber || '').trim() || null,
        social_media: String(contactValues.socialMedia || '').trim() || null,
        updated_by: currentUser?.dbUserId || currentUser?.id || null,
        user_id: currentUser?.dbUserId || currentUser?.id || null,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser, adminOrganizations, refreshPortalData])

  const saveOfficerNotificationPreferences = useCallback(async (newPrefs) => {
    if (!newPrefs || typeof newPrefs !== 'object') return false
    const activeOrgId = currentUser?.organizationId || adminOrganizations[0]?.id || 'default'
    try {
      const response = await fetch(`/api/settings/organization/${activeOrgId}/preferences`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...newPrefs,
          userId: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      if (!response.ok) return false
      const savedPrefs = await response.json().catch(() => newPrefs)
      setOfficerNotificationPreferences(savedPrefs)
      await refreshPortalData()
      return true
    } catch {
      return false
    }
  }, [currentUser, adminOrganizations, refreshPortalData])

  const submitOfficerOrganizationRequest = useCallback(async (requestType, reason, requestedAdviserId) => {
    const orgId = currentUser?.organizationId || adminOrganizations[0]?.id
    if (!orgId || !reason?.trim()) return false

    if (requestType === 'ADVISER_CHANGE') {
      const targetAdviserId = requestedAdviserId || (rawAdvisers[0]?.adviser_id ?? rawAdvisers[0]?.id)
      if (!targetAdviserId) return false
      const response = await fetch('/api/advisers/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organization_id: orgId,
          requested_by: currentUser?.dbUserId || currentUser?.id || null,
          proposed_adviser_id: targetAdviserId,
          reason: reason.trim(),
        }),
      })
      if (!response.ok) return false
      await refreshPortalData()
      return true
    }

    const response = await fetch(`/api/organizations/${orgId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        request_type: requestType || 'DEACTIVATION',
        requested_by: currentUser?.dbUserId || currentUser?.id || null,
        reason: reason.trim(),
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser?.organizationId, currentUser?.dbUserId, currentUser?.id, adminOrganizations, rawAdvisers, refreshPortalData])

  const reviewOrganizationRequest = useCallback(async (requestId, decision, reviewRemarks = '') => {
    const mapped = decision === 'APPROVED' ? 'APPROVED' : 'REJECTED'
    const response = await fetch(`/api/organizations/requests/${requestId}/review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: mapped,
        reviewed_by: currentUser?.dbUserId || currentUser?.id || null,
        review_remarks: String(reviewRemarks || '').trim(),
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser, refreshPortalData])

  const updateAdminOrganizationStatus = useCallback(async (organizationId, nextStatus, reason = '') => {
    const response = await fetch(`/api/organizations/${organizationId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: nextStatus,
        accreditation_status: nextStatus === 'ACTIVE' ? 'ACCREDITED' : undefined,
        approved_by: currentUser?.dbUserId || currentUser?.id || null,
        reason: String(reason || '').trim() || undefined,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser, refreshPortalData])

  const updateAdminOrganization = useCallback(async (organizationId, changes) => {
    if (!changes?.name?.trim()) return false
    return updateOfficerOrganizationProfile({
      id: organizationId,
      name: changes.name.trim(),
      acronym: changes.acronym?.trim() || null,
      category: changes.category,
      ...(changes.scope !== undefined ? { scope: changes.scope } : {}),
      ...(changes.collegeId !== undefined
        ? { collegeId: changes.collegeId ? Number(changes.collegeId) : null }
        : {}),
      ...(changes.departmentId !== undefined
        ? { departmentId: changes.departmentId ? Number(changes.departmentId) : null }
        : {}),
      ...(changes.description !== undefined ? { description: changes.description?.trim() || null } : {}),
      ...(changes.mission !== undefined ? { mission: changes.mission?.trim() || null } : {}),
      ...(changes.vision !== undefined ? { vision: changes.vision?.trim() || null } : {}),
      ...(changes.status !== undefined ? { status: changes.status } : {}),
      ...(changes.eligibleLevel !== undefined ? { eligibleLevel: changes.eligibleLevel || null } : {}),
      ...(changes.minYearLevel !== undefined
        ? { minYearLevel: changes.minYearLevel ? Number(changes.minYearLevel) : null }
        : {}),
      ...(changes.maxYearLevel !== undefined
        ? { maxYearLevel: changes.maxYearLevel ? Number(changes.maxYearLevel) : null }
        : {}),
      ...(changes.eligibilityNotes !== undefined
        ? { eligibilityNotes: changes.eligibilityNotes?.trim() || null }
        : {}),
      ...(changes.membershipType !== undefined ? { membershipType: changes.membershipType } : {}),
      ...(changes.privateAccessMode !== undefined ? { privateAccessMode: changes.privateAccessMode } : {}),
      ...(changes.privateAccessCode !== undefined ? { privateAccessCode: changes.privateAccessCode } : {}),
      ...(changes.privateAccessNotes !== undefined
        ? { privateAccessNotes: changes.privateAccessNotes?.trim() || null }
        : {}),
      ...(changes.adviserId !== undefined
        ? { adviserId: changes.adviserId ? Number(changes.adviserId) : null }
        : {}),
    })
  }, [updateOfficerOrganizationProfile])

  const createAdminOrganization = useCallback(async (orgData) => {
    if (!orgData?.name?.trim()) return { ok: false, error: 'Organization name is required.' }
    try {
      const response = await fetch('/api/organizations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: orgData.name.trim(),
          acronym: orgData.acronym?.trim() || null,
          description: orgData.description?.trim() || null,
          category: orgData.category || 'Academic',
          scope: orgData.scope || 'UNIVERSITY',
          membership_type: orgData.membership_type || orgData.membershipType || 'WIDE',
          private_access_mode: orgData.private_access_mode || orgData.privateAccessMode || 'INVITE_ONLY',
          private_access_code: orgData.private_access_code ?? orgData.privateAccessCode ?? null,
          private_access_notes: (orgData.private_access_notes ?? orgData.privateAccessNotes ?? '')?.trim() || null,
          college_id: orgData.college_id ? Number(orgData.college_id) : null,
          department_id: orgData.department_id ? Number(orgData.department_id) : null,
          adviser_id: orgData.adviser_id ? Number(orgData.adviser_id) : null,
          eligible_level: orgData.eligible_level || 'UNDERGRADUATE',
          min_year_level: orgData.min_year_level ? Number(orgData.min_year_level) : null,
          max_year_level: orgData.max_year_level ? Number(orgData.max_year_level) : null,
          eligibility_notes: orgData.eligibility_notes?.trim() || null,
          status: orgData.status || 'ACTIVE',
          created_by: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      if (!response.ok) {
        const err = await response.json().catch(() => ({}))
        return { ok: false, error: err.error || 'Failed to create organization.' }
      }
      await refreshPortalData()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err.message || 'Network error creating organization.' }
    }
  }, [currentUser, refreshPortalData])

  const reviewOrganizationApplication = useCallback(async (organizationId, decision, comment = '') => {
    const nextAccStatus = decision === 'APPROVED' ? 'ACCREDITED' : decision === 'REJECTED' ? 'REVOKED' : 'PENDING'
    const nextStatus = decision === 'APPROVED' ? 'ACTIVE' : decision === 'REJECTED' ? 'INACTIVE' : 'PENDING'
    const response = await fetch(`/api/organizations/${organizationId}/status`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: nextStatus,
        accreditation_status: nextAccStatus,
        approved_by: currentUser?.dbUserId || currentUser?.id || null,
        reason: String(comment || '').trim() || undefined,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser, refreshPortalData])

  const updateAdminUser = useCallback(async (userId, updates) => {
    const roleMap = {
      'Organization Officer': 'OFFICER',
      'Faculty Adviser': 'ADVISER',
      'Student Affairs Admin': 'ADMIN',
      Student: 'STUDENT',
    }
    const targetUser = rawUsers.find(
      (u) => String(u.id) === String(userId) || String(u.user_id) === String(userId) || String(u.student_number) === String(userId)
    )
    const dbId = targetUser?.id || targetUser?.user_id || userId
    const response = await fetch(`/api/users/${dbId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        first_name: updates.firstName,
        middle_name: updates.middleName,
        last_name: updates.lastName,
        suffix: updates.suffix,
        email: updates.email,
        role: roleMap[updates.role] || updates.rawRole || updates.role,
        status: updates.status,
        updated_by: currentUser?.dbUserId || currentUser?.id || null,
      }),
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      return { ok: false, reason: err.error || 'Unable to update user account.' }
    }
    await refreshPortalData()
    return { ok: true }
  }, [currentUser?.dbUserId, currentUser?.id, rawUsers, refreshPortalData])

  const verifyStudentRegistration = useCallback(async (userId, decision, rejectionReason = '') => {
    try {
      const response = await fetch(`/api/users/${userId}/verify-student`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          rejection_reason: rejectionReason,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: payload.error || 'Unable to verify student registration.' }
      }
      await refreshPortalData()
      return { ok: true, user: payload.user || null }
    } catch {
      return { ok: false, error: 'Network error while verifying student registration.' }
    }
  }, [refreshPortalData])

  const createAdviserAccount = useCallback(async (payload) => {
    try {
      const response = await fetch('/api/advisers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          first_name: payload.firstName,
          middle_name: payload.middleName,
          last_name: payload.lastName,
          suffix: payload.suffix,
          email: payload.email,
          password: payload.password || 'adviser123',
          employee_number: payload.employeeNumber,
          title: payload.title || payload.academicRank || null,
          academic_rank: payload.academicRank || payload.title || 'Faculty Adviser',
          college_id: payload.collegeId ? Number(payload.collegeId) : null,
          department_id: payload.departmentId ? Number(payload.departmentId) : null,
          organization_id: payload.organizationId ? Number(payload.organizationId) : null,
          is_coordinator: Boolean(payload.isCoordinator),
          created_by: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to create adviser account.' }
      }
      await refreshPortalData()
      return { ok: true, adviser: data }
    } catch (err) {
      return { ok: false, error: err.message || 'Network error creating adviser account.' }
    }
  }, [currentUser, refreshPortalData])

  const pregenerateMissingAdvisers = useCallback(async () => {
    try {
      const response = await fetch('/api/advisers/pregenerate-missing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          created_by: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to pre-generate adviser accounts.' }
      }
      await refreshPortalData()
      return {
        ok: true,
        createdCount: data.count ?? data.createdCount ?? 0,
        created: data.generated ?? data.created ?? [],
      }
    } catch (err) {
      return { ok: false, error: err.message || 'Network error pre-generating adviser accounts.' }
    }
  }, [currentUser, refreshPortalData])

  const submitAdviserChangeRequest = useCallback(async (payload) => {
    const response = await fetch('/api/advisers/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organization_id: payload.organizationId || currentUser?.organizationId,
        requested_by: currentUser?.dbUserId || currentUser?.id || null,
        current_adviser_id: payload.currentAdviserId || null,
        proposed_adviser_id: payload.requestedAdviserId || payload.proposedAdviserId,
        requested_adviser_id: payload.requestedAdviserId || payload.proposedAdviserId,
        reason: payload.reason,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser?.organizationId, currentUser?.dbUserId, currentUser?.id, refreshPortalData])

  const reviewAdviserChangeRequest = useCallback(async (requestId, status, reviewRemarks = '') => {
    const response = await fetch(`/api/advisers/requests/${requestId}/review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status,
        reviewed_by: currentUser?.dbUserId || currentUser?.id || null,
        review_remarks: reviewRemarks,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    await refreshCurrentUser()
    return true
  }, [currentUser, refreshPortalData, refreshCurrentUser])

  const assignOrganizationAdviser = useCallback(async (payload) => {
    const response = await fetch('/api/advisers/assign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        organization_id: payload.organizationId,
        adviser_id: payload.adviserId,
        term_start: payload.termStart,
        term_end: payload.termEnd,
        assigned_by: currentUser?.dbUserId || currentUser?.id || null,
      }),
    })
    if (!response.ok) return false
    await refreshPortalData()
    return true
  }, [currentUser, refreshPortalData])

  const createAcademicCollege = useCallback(async (payload) => {
    try {
      const response = await fetch('/api/academic/colleges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          created_by: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to create college.' }
      }
      await refreshPortalData()
      return { ok: true, data }
    } catch {
      return { ok: false, error: 'Network error creating college.' }
    }
  }, [currentUser, refreshPortalData])

  const deleteAcademicCollege = useCallback(async (collegeId) => {
    try {
      const actorId = currentUser?.dbUserId || currentUser?.id || null
      const query = actorId ? `?user_id=${encodeURIComponent(actorId)}` : ''
      const response = await fetch(`/api/academic/colleges/${collegeId}${query}`, { method: 'DELETE' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to delete college.' }
      }
      await refreshPortalData()
      return { ok: true }
    } catch {
      return { ok: false, error: 'Network error deleting college.' }
    }
  }, [currentUser, refreshPortalData])

  const createAcademicDepartment = useCallback(async (payload) => {
    try {
      const response = await fetch('/api/academic/departments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          created_by: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to create department.' }
      }
      await refreshPortalData()
      return { ok: true, data }
    } catch {
      return { ok: false, error: 'Network error creating department.' }
    }
  }, [currentUser, refreshPortalData])

  const deleteAcademicDepartment = useCallback(async (departmentId) => {
    try {
      const actorId = currentUser?.dbUserId || currentUser?.id || null
      const query = actorId ? `?user_id=${encodeURIComponent(actorId)}` : ''
      const response = await fetch(`/api/academic/departments/${departmentId}${query}`, { method: 'DELETE' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to delete department.' }
      }
      await refreshPortalData()
      return { ok: true }
    } catch {
      return { ok: false, error: 'Network error deleting department.' }
    }
  }, [currentUser, refreshPortalData])

  const createAcademicProgram = useCallback(async (payload) => {
    try {
      const response = await fetch('/api/academic/programs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          created_by: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to create program.' }
      }
      await refreshPortalData()
      return { ok: true, data }
    } catch {
      return { ok: false, error: 'Network error creating program.' }
    }
  }, [currentUser, refreshPortalData])

  const deleteAcademicProgram = useCallback(async (programId) => {
    try {
      const actorId = currentUser?.dbUserId || currentUser?.id || null
      const query = actorId ? `?user_id=${encodeURIComponent(actorId)}` : ''
      const response = await fetch(`/api/academic/programs/${programId}${query}`, { method: 'DELETE' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to delete program.' }
      }
      await refreshPortalData()
      return { ok: true }
    } catch {
      return { ok: false, error: 'Network error deleting program.' }
    }
  }, [currentUser, refreshPortalData])

  const markNotificationRead = useCallback(async (notificationId) => {
    const id = typeof notificationId === 'object' ? notificationId?.id : notificationId
    if (!id) return false
    const nowIso = new Date().toISOString()
    setRawNotifications((prev) =>
      prev.map((row) => (String(row.notification_id ?? row.id) === String(id) ? { ...row, read_at: row.read_at || nowIso, is_read: true } : row))
    )
    try {
      const response = await fetch(`/api/notifications/${id}/read`, {
        method: 'PUT',
      })
      if (!response.ok) {
        await refreshNotifications()
        return false
      }
      await refreshNotifications()
      return true
    } catch {
      await refreshNotifications()
      return false
    }
  }, [refreshNotifications])

  const markAllNotificationsRead = useCallback(async () => {
    const targetUserId = currentUser?.dbUserId ?? currentUser?.id ?? currentUser?.userId
    if (!targetUserId) return false
    const nowIso = new Date().toISOString()
    setRawNotifications((prev) =>
      prev.map((row) => ({ ...row, read_at: row.read_at || nowIso, is_read: true }))
    )
    try {
      const response = await fetch(`/api/notifications/user/${targetUserId}/read-all`, {
        method: 'PUT',
      })
      if (!response.ok) {
        await refreshNotifications()
        return false
      }
      await refreshNotifications()
      return true
    } catch {
      await refreshNotifications()
      return false
    }
  }, [currentUser?.dbUserId, currentUser?.id, currentUser?.userId, refreshNotifications])

  const deleteNotification = useCallback(async (notificationId) => {
    const id = typeof notificationId === 'object' ? notificationId?.id : notificationId
    if (!id) return false
    setRawNotifications((prev) =>
      prev.filter((row) => String(row.notification_id ?? row.id) !== String(id))
    )
    try {
      const response = await fetch(`/api/notifications/${id}`, {
        method: 'DELETE',
      })
      if (!response.ok) {
        await refreshNotifications()
        return false
      }
      return true
    } catch {
      await refreshNotifications()
      return false
    }
  }, [refreshNotifications])

  const resetAdminUserPassword = useCallback(async (userId, newPassword, requestId = null, remarks = '') => {
    try {
      const response = await fetch(`/api/users/${userId}/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          new_password: newPassword,
          updated_by: currentUser?.dbUserId || currentUser?.id || null,
          request_id: requestId || undefined,
          review_remarks: remarks || undefined,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to reset user password.' }
      }
      await refreshPortalData()
      return { ok: true, message: data.message }
    } catch {
      return { ok: false, error: 'Network error resetting password.' }
    }
  }, [currentUser, refreshPortalData])

  const changeOwnPassword = useCallback(async ({ currentPassword, newPassword }) => {
    const targetUserId = currentUser?.dbUserId || currentUser?.id || currentUser?.userId
    if (!targetUserId) {
      return { ok: false, error: 'Sign in required to change your password.' }
    }
    try {
      const response = await fetch(`/api/users/${targetUserId}/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          updated_by: targetUserId,
          self_service: true,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        return { ok: false, error: data.error || 'Unable to change password.' }
      }
      await refreshPortalData()
      return { ok: true, message: data.message || 'Password updated.' }
    } catch {
      return { ok: false, error: 'Network error updating password.' }
    }
  }, [currentUser, refreshPortalData])

  const rejectPasswordResetRequest = useCallback(async (requestId, remarks = '') => {
    try {
      const response = await fetch(`/api/users/password-reset-requests/${requestId}/reject`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resolved_by: currentUser?.dbUserId || currentUser?.id || null,
          review_remarks: remarks,
        }),
      })
      if (!response.ok) return false
      await refreshPortalData()
      return true
    } catch {
      return false
    }
  }, [currentUser, refreshPortalData])

  const saveAdminSettings = useCallback(async (nextSettings) => {
    const previousSettings = adminSettings
    const updated = { ...adminSettings, ...nextSettings }
    setAdminSettings(updated)
    try {
      const response = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          academicYear: updated.academicYear,
          semester: updated.semester,
          organizationCategories: updated.organizationCategories,
          notifications: updated.notifications,
          ...(updated.allowOrganizationApplications !== undefined
            ? { allowOrganizationApplications: Boolean(updated.allowOrganizationApplications) }
            : {}),
          ...(updated.requireAdviserApproval !== undefined
            ? { requireAdviserApproval: Boolean(updated.requireAdviserApproval) }
            : {}),
          ...(updated.maintenanceMode !== undefined
            ? { maintenanceMode: Boolean(updated.maintenanceMode) }
            : {}),
          userId: currentUser?.dbUserId || currentUser?.id || null,
        }),
      })
      if (!response.ok) {
        setAdminSettings(previousSettings)
        return false
      }
      await refreshPortalData()
      return true
    } catch {
      setAdminSettings(previousSettings)
      return false
    }
  }, [adminSettings, currentUser, refreshPortalData])

  const refreshAuditLogs = useCallback(async () => {
    try {
      const res = await fetch('/api/audit-logs')
      if (res.ok) {
        const logs = await res.json()
        setRawAuditLogs(logs)
        return logs
      }
    } catch (err) {
      console.warn('Failed to refresh audit logs', err)
    }
    return []
  }, [])

  const recordAuditLog = useCallback(async ({ action, entity, entityType, entityId, metadata, details, ipAddress }) => {
    try {
      const res = await fetch('/api/audit-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: currentUser?.dbUserId || currentUser?.id || null,
          action,
          entity: entity || entityType || 'SYSTEM',
          entity_id: entityId || null,
          metadata: metadata || details || {},
          ip_address: ipAddress || '127.0.0.1',
        }),
      })
      if (res.ok) {
        const newLog = await res.json()
        setRawAuditLogs((prev) => [newLog, ...prev])
        return true
      }
    } catch (err) {
      console.warn('Failed to record audit log', err)
    }
    return false
  }, [currentUser])

  const value = useMemo(() => ({
    loading,
    refreshPortalData,
    refreshAuditLogs,
    recordAuditLog,
    captureUndo,
    appendAudit: captureUndo,
    adminOrganizations,
    studentOrganizations,
    organizationApplications,
    officerAnnouncements,
    officerEvents,
    officerMembers,
    officerMemberCount,
    officerMembershipRequests,
    studentMemberships,
    studentApplications,
    studentRegistrations,
    rbacByOrganization,
    rbacCatalog,
    adviserDocuments,
    adviserReports,
    adviserActivity,









    adminUsers,
    adminAuditLogs,
    adminSettings,
    academicHierarchy,
    academicColleges: academicHierarchy.colleges || [],
    academicDepartments: academicHierarchy.departments || [],
    academicPrograms: academicHierarchy.programs || [],
    advisers: rawAdvisers,
    adviserChangeRequests: rawAdviserChangeRequests,
    organizationRequests: rawOrganizationRequests,
    organizationChangeRequests: rawAdviserChangeRequests,
    passwordResetRequests: rawPasswordResetRequests,
    notifications,
    studentNotifications: notifications,
    officerNotifications,
    adviserNotifications: notifications,
    adminNotifications,
    eventRegisteredCounts,
    officerNotificationPreferences,
    readNotificationIds: notifications.filter((n) => n.read).map((n) => n.id),
    // Actions
    getMembershipForOrganization,
    getLatestApplicationForOrganization,
    submitMembershipRequest,
    submitMembershipApplication: submitMembershipRequest,
    cancelMembershipApplication,
    updateOrganizationRolePermissions,
    approveOfficerMembershipRequest,
    rejectOfficerMembershipRequest,
    assignOfficerPosition,
    demoteOfficerMember,
    removeOfficerMember,
    addOfficerMember,
    previewBulkEnrollStudents,
    commitBulkEnrollStudents,
    updateOfficerMemberStatus,
    registerForEvent,
    registerParticipantForEvent,
    registerStudentForEvent: registerForEvent,
    cancelEventRegistration,
    cancelStudentRegistration: cancelEventRegistration,
    cancelRegistration: cancelEventRegistration,
    checkInStudent,
    addRegisteredStudent: checkInStudent,
    getEventAttendanceCode,
    generateEventAttendanceCode,
    attendWithEventQr,
    attendWithEventCode,
    toggleStudentAttendance,
    saveOfficerEvent,
    updateOfficerEventBudget,
    deleteOfficerEvent,
    reviewAdviserRequest,
    reviewAccomplishmentReport,
    reviewAdminEvent,
    publishAdminEvent,
    saveOfficerAnnouncement,
    archiveOfficerAnnouncement,
    deleteOfficerAnnouncement,
    uploadOfficerDocument: addOfficerDocument,
    addOfficerDocument,
    addOfficerAccomplishmentReport,
    submitAccomplishmentReport: addOfficerAccomplishmentReport,
    reviewAdviserDocument,
    reviewAdminDocument: reviewAdviserDocument,
    updateOfficerOrganizationProfile,
    updateOfficerOrganizationLogo,
    updateOfficerOrganizationContact,
    saveOfficerNotificationPreferences,
    submitOfficerOrganizationRequest,
    reviewOrganizationRequest,
    resetAdminUserPassword,
    changeOwnPassword,
    rejectPasswordResetRequest,
    updateAdminOrganizationStatus,
    updateAdminOrganization,
    createAdminOrganization,
    createOrganization: createAdminOrganization,
    reviewOrganizationApplication,
    updateAdminUser,
    updateUserAccount: updateAdminUser,
    verifyStudentRegistration,
    createAdviserAccount,
    pregenerateMissingAdvisers,
    submitAdviserChangeRequest,
    reviewAdviserChangeRequest,
    assignOrganizationAdviser,
    createAcademicCollege,
    deleteAcademicCollege,
    createAcademicDepartment,
    deleteAcademicDepartment,
    createAcademicProgram,
    deleteAcademicProgram,
    markNotificationRead,
    markStudentNotificationRead: markNotificationRead,
    markAdminNotificationRead: markNotificationRead,
    markAllNotificationsRead,
    markAllStudentNotificationsRead: markAllNotificationsRead,
    markAllAdviserNotificationsRead: markAllNotificationsRead,
    markAllAdminNotificationsRead: markAllNotificationsRead,
    deleteNotification,
    refreshNotifications,
    saveAdminSettings,
    updateAdminSettings: saveAdminSettings,
  }), [
    loading,
    refreshPortalData,
    refreshNotifications,
    captureUndo,
    adminOrganizations,
    studentOrganizations,
    organizationApplications,
    officerAnnouncements,
    officerEvents,
    eventRegisteredCounts,
    officerMembers,
    officerMemberCount,
    officerMembershipRequests,
    studentMemberships,
    studentApplications,
    studentRegistrations,
    rbacByOrganization,
    rbacCatalog,
    adviserDocuments,
    adviserReports,
    adviserActivity,
    adminAuditLogs,
    adminUsers,
    adminSettings,
    academicHierarchy,
    rawAdvisers,
    rawAdviserChangeRequests,
    rawOrganizationRequests,
    rawPasswordResetRequests,
    notifications,
    officerNotifications,
    adminNotifications,
    officerNotificationPreferences,
    getMembershipForOrganization,
    getLatestApplicationForOrganization,
    submitMembershipRequest,
    cancelMembershipApplication,
    updateOrganizationRolePermissions,
    approveOfficerMembershipRequest,
    rejectOfficerMembershipRequest,
    assignOfficerPosition,
    demoteOfficerMember,
    removeOfficerMember,
    addOfficerMember,
    previewBulkEnrollStudents,
    commitBulkEnrollStudents,
    updateOfficerMemberStatus,
    registerForEvent,
    registerParticipantForEvent,
    cancelEventRegistration,
    checkInStudent,
    getEventAttendanceCode,
    generateEventAttendanceCode,
    attendWithEventQr,
    attendWithEventCode,
    toggleStudentAttendance,
    saveOfficerEvent,
    updateOfficerEventBudget,
    deleteOfficerEvent,
    reviewAdviserRequest,
    reviewAccomplishmentReport,
    reviewAdminEvent,
    publishAdminEvent,
    saveOfficerAnnouncement,
    archiveOfficerAnnouncement,
    deleteOfficerAnnouncement,
    addOfficerDocument,
    addOfficerAccomplishmentReport,
    reviewAdviserDocument,
    updateOfficerOrganizationProfile,
    updateOfficerOrganizationLogo,
    updateOfficerOrganizationContact,
    saveOfficerNotificationPreferences,
    submitOfficerOrganizationRequest,
    reviewOrganizationRequest,
    resetAdminUserPassword,
    changeOwnPassword,
    rejectPasswordResetRequest,
    updateAdminOrganizationStatus,
    updateAdminOrganization,
    createAdminOrganization,
    reviewOrganizationApplication,
    updateAdminUser,
    verifyStudentRegistration,
    createAdviserAccount,
    pregenerateMissingAdvisers,
    submitAdviserChangeRequest,
    reviewAdviserChangeRequest,
    assignOrganizationAdviser,
    createAcademicCollege,
    deleteAcademicCollege,
    createAcademicDepartment,
    deleteAcademicDepartment,
    createAcademicProgram,
    deleteAcademicProgram,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    saveAdminSettings,
    refreshAuditLogs,
    recordAuditLog,
  ])

  return <PortalDataContext.Provider value={value}>{children}</PortalDataContext.Provider>
}
