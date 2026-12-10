import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import AdviserReviewDialog from '../components/adviser/AdviserReviewDialog.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import SearchBar from '../components/ui/SearchBar.jsx'
import { matchesQuery } from '../components/ui/searchUtils.js'
import { getAdviserPermissions } from '../data/officerPermissions.js'
import { useToast } from '../components/ui/useToast.js'

const filters = ['All', 'Pending', 'Approved', 'Returned', 'Rejected']
const badgeTone = {
  PENDING: 'warning',
  SUBMITTED: 'warning',
  UNDER_REVIEW: 'warning',
  APPROVED: 'success',
  VERIFIED: 'success',
  RETURNED: 'danger',
  RETURNED_FOR_REVISION: 'danger',
  REJECTED: 'danger',
  PENDING_VERIFICATION: 'warning',
}
const approvedStatuses = ['APPROVED', 'PUBLISHED', 'ONGOING', 'COMPLETED', 'ARCHIVED', 'VERIFIED']

export default function AdviserApprovalsPage() {
  const {
    adminOrganizations = [],
    adviserDocuments = [],
    adviserReports = [],
    approveOfficerMembershipRequest,
    currentUser,
    officerEvents = [],
    officerMembershipRequests = [],
    rbacByOrganization = {},
    rejectOfficerMembershipRequest,
    reviewAccomplishmentReport,
    reviewAdviserRequest,
  } = useOutletContext()
  const { showToast } = useToast()
  const [filter, setFilter] = useState('Pending')
  const [selected, setSelected] = useState(null)
  const [search, setSearch] = useState('')

  const isGlobalViewer = Boolean(currentUser?.isGlobalAdmin || currentUser?.role === 'ADMIN')

  const assignedOrgs = isGlobalViewer
    ? adminOrganizations
    : adminOrganizations.filter((org) => {
        if (currentUser?.adviserRecordId && String(org.adviserId) === String(currentUser.adviserRecordId)) return true
        if (currentUser?.id && String(org.adviserUserId) === String(currentUser.id)) return true
        if (currentUser?.email && org.adviserEmail && String(org.adviserEmail).toLowerCase() === String(currentUser.email).toLowerCase()) return true
        if (currentUser?.advisedOrganizations?.some((a) => String(a.organization_id) === String(org.id) || String(a.organizationId) === String(org.id))) return true
        return false
      })

  const assignedOrgIds = new Set(assignedOrgs.map((org) => String(org.id)))

  const events = officerEvents
    .filter((event) => isGlobalViewer || !event.organizationId || assignedOrgIds.has(String(event.organizationId)))
    .map((event) => {
      const exactComplianceName = event.complianceFileName || event.supportingDocuments?.[0] || ''
      return {
        ...event,
        type: 'EVENT',
        title: event.title,
        submittedDate: event.submittedDate || event.date,
        complianceFileName: exactComplianceName,
        hasComplianceFile: Boolean(event.hasComplianceFile || exactComplianceName),
        supportingDocuments: exactComplianceName ? [exactComplianceName] : (event.supportingDocuments || []),
      }
    })

  const reports = adviserReports
    .filter((report) => isGlobalViewer || !report.organizationId || assignedOrgIds.has(String(report.organizationId)))
    .map((report) => ({
      ...report,
      type: 'ACCOMPLISHMENT_REPORT',
      title: report.eventTitle,
      submittedDate: report.submittedDate,
    }))

  const reportIds = new Set(reports.map((report) => String(report.id)))

  const documents = adviserDocuments
    .filter(
      (document) =>
        !reportIds.has(String(document.id)) &&
        (isGlobalViewer || !document.organizationId || assignedOrgIds.has(String(document.organizationId)))
    )
    .map((document) => ({ ...document, type: document.type || 'DOCUMENT' }))

  const applications = officerMembershipRequests
    .filter((app) => isGlobalViewer || !app.organizationId || assignedOrgIds.has(String(app.organizationId)))
    .map((app) => ({
      ...app,
      type: 'MEMBERSHIP_APPLICATION',
      title: `${app.name || 'Student Applicant'} — ${app.applicationType === 'OFFICER' ? `Officer Application (${app.desiredRole})` : 'Regular Member Application'}`,
      submittedBy: app.name || 'Student Applicant',
      submittedDate: app.applicationDate || 'Recently',
    }))

  function canAdviserDecideItem(item) {
    if (!item) return false
    const perms = getAdviserPermissions(currentUser, item.organizationId, rbacByOrganization)
    if (item.type === 'EVENT') return Boolean(perms.can.reviewEvents)
    if (item.type === 'MEMBERSHIP_APPLICATION') return Boolean(perms.can.reviewApplications)
    return Boolean(perms.can.reviewDocuments)
  }

  const items = [...events, ...documents, ...reports, ...applications].filter((item) =>
    item.type === 'EVENT'
      ? item.status !== 'DRAFT'
      : item.type === 'ACCOMPLISHMENT_REPORT'
        ? item.status !== 'DRAFT'
        : true
  )

  function matchesFilter(item) {
    if (filter === 'All') return true
    if (filter === 'Pending') return ['PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'PENDING_VERIFICATION'].includes(item.status)
    if (filter === 'Returned') return ['RETURNED', 'RETURNED_FOR_REVISION'].includes(item.status)
    if (filter === 'Approved') return approvedStatuses.includes(item.status)
    if (filter === 'Rejected') return ['REJECTED', 'CANCELLED'].includes(item.status)
    return item.status === filter.toUpperCase()
  }

  async function decide(decision, comment, position = 'OTHER_OFFICER', customTitle = null, committee = null) {
    if (!selected) return false
    let success = false
    if (selected.type === 'MEMBERSHIP_APPLICATION') {
      if (decision === 'APPROVED') {
        const res = await approveOfficerMembershipRequest(selected.id, position, customTitle, committee)
        success = Boolean(res && res.ok !== false)
      } else {
        success = await rejectOfficerMembershipRequest(selected.id, comment)
      }
    } else if (selected.type === 'ACCOMPLISHMENT_REPORT') {
      success = await reviewAccomplishmentReport(selected.id, decision === 'VERIFIED' ? 'VERIFIED' : decision, comment)
    } else {
      success = await reviewAdviserRequest(selected.type === 'EVENT' ? 'EVENT' : 'DOCUMENT', selected.id, decision, comment)
    }

    if (success) {
      const message =
        selected.type === 'MEMBERSHIP_APPLICATION'
          ? decision === 'APPROVED'
            ? selected.applicationType === 'OFFICER'
              ? `${selected.name || 'Applicant'} approved as organization officer.`
              : `${selected.name || 'Applicant'} approved as Regular Member.`
            : 'Application rejected.'
          : decision === 'APPROVED'
            ? 'Request approved successfully.'
            : decision === 'VERIFIED'
              ? `${selected.title} report was verified.`
              : decision === 'REJECTED'
                ? `${selected.title} was rejected.`
                : `${selected.title} was returned for revision.`
      showToast(message, 'success')
    } else {
      showToast('The decision could not be saved. Refresh the page and try again.', 'error')
    }
    return success
  }

  const visibleItems = items
    .filter(matchesFilter)
    .filter((item) =>
      matchesQuery(
        search,
        item.title,
        item.type,
        item.organizationName,
        item.submittedDate,
        item.name,
        item.studentId,
        item.complianceFileName
      )
    )

  return (
    <div className="adviser-page">
      <PageHeader
        breadcrumbs={[
          { label: 'Adviser Dashboard', to: '/adviser/dashboard' },
          { label: 'Approvals' },
        ]}
        description="Review event proposals, compliance documents, accomplishment reports, and officer applications."
        title="Adviser Approvals"
      />
      <SearchBar
        label="Search approvals"
        onChange={setSearch}
        placeholder="Search submissions by title, compliance file, type, or organization…"
        value={search}
      />
      <Card className="adviser-panel adviser-approvals-panel">
        <div aria-label="Filter approvals" className="adviser-filter-row" role="group">
          {filters.map((item) => {
            const count = items.filter((entry) => {
              if (item === 'All') return true
              if (item === 'Pending') return ['PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'PENDING_VERIFICATION'].includes(entry.status)
              if (item === 'Returned') return ['RETURNED', 'RETURNED_FOR_REVISION'].includes(entry.status)
              if (item === 'Approved') return approvedStatuses.includes(entry.status)
              if (item === 'Rejected') return ['REJECTED', 'CANCELLED'].includes(entry.status)
              return entry.status === item.toUpperCase()
            }).length
            return (
              <button
                aria-pressed={filter === item}
                className={filter === item ? 'is-active' : ''}
                key={item}
                onClick={() => setFilter(item)}
                type="button"
              >
                {item}<span>{count}</span>
              </button>
            )
          })}
        </div>
        {visibleItems.length ? (
          <div className="adviser-submission-list">
            {visibleItems.map((item) => (
              <article className="adviser-submission-card" key={`${item.type}-${item.id}`}>
                <div className="adviser-submission-info">
                  <span className="adviser-muted-label">
                    {item.organizationName ?? 'Campus Organization'} · {item.type.replaceAll('_', ' ')}
                  </span>
                  <h2>{item.title}</h2>
                  <p>
                    Submitted by {item.submittedBy ?? 'Organization Officer'} · {item.submittedDate}
                    {item.complianceFileName ? ` · Compliance file: ${item.complianceFileName}` : ''}
                  </p>
                  {(item.revisionNote || item.decisionReason) && (
                    <small>Feedback: {item.revisionNote ?? item.decisionReason}</small>
                  )}
                </div>
                <Badge tone={badgeTone[item.status] ?? 'neutral'}>{item.status.replaceAll('_', ' ')}</Badge>
                <Button onClick={() => setSelected(item)} variant="secondary">Review</Button>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            description={`No ${filter.toLowerCase()} submissions from assigned organizations.`}
            title="Nothing to review"
          />
        )}
      </Card>
      <AdviserReviewDialog
        approvalConfirmationLabel="Yes, Approve"
        approvalConfirmationMessage="Are you sure you want to approve this request? Please review the compliance file and details before proceeding."
        approvalConfirmationTitle="Confirm Approval"
        canDecide={selected ? canAdviserDecideItem(selected) : false}
        item={selected}
        key={selected ? `${selected.type}-${selected.id}` : 'closed'}
        onClose={() => setSelected(null)}
        onDecision={decide}
        report={selected?.type === 'ACCOMPLISHMENT_REPORT'}
      />
    </div>
  )
}
