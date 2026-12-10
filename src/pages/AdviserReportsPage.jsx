import { useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import AdviserReviewDialog from '../components/adviser/AdviserReviewDialog.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import FilterSelect from '../components/ui/FilterSelect.jsx'
import Icon from '../components/ui/Icon.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import SearchBar from '../components/ui/SearchBar.jsx'
import { undoAction, useToast } from '../components/ui/useToast.js'
import { useAuth } from '../context/useAuth.js'
import { formatDisplayName } from '../data/displayName.js'
import { getAdviserPermissions } from '../data/officerPermissions.js'

const statusLabels = {
  PENDING_VERIFICATION: 'Pending Verification',
  VERIFIED: 'Verified',
  RETURNED: 'Returned',
}

const statusTone = { PENDING_VERIFICATION: 'warning', VERIFIED: 'success', RETURNED: 'danger' }

function ReportFact({ icon, label, value }) {
  return (
    <span className="adviser-report-fact">
      <Icon className="adviser-report-icon" name={icon} size={16} />
      <span>
        <small>{label}</small>
        <strong>{value || 'Not provided'}</strong>
      </span>
    </span>
  )
}

function getTurnout(report) {
  const registered = Number(report.registeredCount ?? report.registered)
  if (!Number.isFinite(registered) || registered <= 0) return null
  const attendees = Number(report.actualAttendees ?? report.attendance)
  if (!Number.isFinite(attendees)) return null
  return { registered, attendees, noShows: Math.max(registered - attendees, 0), rate: `${((attendees / registered) * 100).toFixed(1)}%` }
}

export default function AdviserReportsPage() {
  const { adminOrganizations = [], adviserReports = [], captureUndo, rbacByOrganization = {}, reviewAccomplishmentReport } = useOutletContext()
  const { currentUser } = useAuth()
  const { showToast } = useToast()
  const [selected, setSelected] = useState(null)
  const [initialDecision, setInitialDecision] = useState('')
  const [search, setSearch] = useState('')
  const [organizationFilter, setOrganizationFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const adviserName = formatDisplayName(currentUser)

  const isGlobalViewer = Boolean(currentUser?.isGlobalAdmin || currentUser?.role === 'ADMIN')
  const assignedOrgs = useMemo(
    () =>
      isGlobalViewer
        ? adminOrganizations
        : adminOrganizations.filter((org) => {
            if (currentUser?.adviserRecordId && String(org.adviserId) === String(currentUser.adviserRecordId)) return true
            if (currentUser?.id && String(org.adviserUserId) === String(currentUser.id)) return true
            if (currentUser?.email && org.adviserEmail && String(org.adviserEmail).toLowerCase() === String(currentUser.email).toLowerCase()) return true
            if (currentUser?.advisedOrganizations?.some((a) => String(a.organization_id) === String(org.id) || String(a.organizationId) === String(org.id))) return true
            return false
          }),
    [adminOrganizations, currentUser, isGlobalViewer],
  )
  const assignedOrgIds = useMemo(() => new Set(assignedOrgs.map((org) => String(org.id))), [assignedOrgs])
  const assignedReports = useMemo(
    () => (isGlobalViewer ? adviserReports : adviserReports.filter((report) => assignedOrgIds.has(String(report.organizationId)))),
    [adviserReports, assignedOrgIds, isGlobalViewer],
  )

  const organizations = useMemo(
    () => [...new Map(assignedReports.map((report) => [String(report.organizationId), report.organizationName])).entries()],
    [assignedReports],
  )

  const counts = useMemo(() => assignedReports.reduce((summary, report) => {
    summary.total += 1
    if (report.status === 'PENDING_VERIFICATION') summary.pending += 1
    if (report.status === 'VERIFIED') summary.verified += 1
    if (report.status === 'RETURNED') summary.returned += 1
    return summary
  }, { pending: 0, verified: 0, returned: 0, total: 0 }), [assignedReports])

  const visibleReports = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase()
    return assignedReports
      .filter((report) => {
        const searchText = `${report.eventTitle} ${report.organizationName}`.toLocaleLowerCase()
        return (!normalizedSearch || searchText.includes(normalizedSearch))
          && (organizationFilter === 'ALL' || String(report.organizationId) === String(organizationFilter))
          && (statusFilter === 'ALL' || report.status === statusFilter)
      })
  }, [assignedReports, organizationFilter, search, statusFilter])

  function openReport(report) {
    setSelected({ ...report, title: report.eventTitle, type: 'ACCOMPLISHMENT_REPORT' })
    setInitialDecision('')
  }

  async function decide(decision, comment) {
    if (!selected) return false
    const undo = captureUndo()
    const saved = await reviewAccomplishmentReport(selected.id, decision, comment)
    if (saved) showToast(decision === 'VERIFIED'
      ? 'Accomplishment report verified successfully.'
      : `${selected.eventTitle} report returned for revision.`, 'success', undoAction(undo))
    else showToast('The report decision could not be saved.', 'error')
    return saved
  }

  const summaries = [
    { key: 'pending', label: 'Pending Verification', value: counts.pending, support: 'Requires your review', icon: 'document' },
    { key: 'verified', label: 'Verified', value: counts.verified, support: 'Successfully verified', icon: 'calendar' },
    { key: 'returned', label: 'Returned', value: counts.returned, support: 'Needs revision', icon: 'attendance' },
    { key: 'total', label: 'Total Reports', value: counts.total, support: 'All submitted reports', icon: 'organization' },
  ]

  return (
    <div className="adviser-page">
      <PageHeader
        breadcrumbs={[
          { label: 'Adviser Dashboard', to: '/adviser/dashboard' },
          { label: 'Activity Reports' },
        ]}
        description="Review, verify, and monitor activity reports submitted by your assigned organizations."
        title="Activity & Accomplishment Reports"
      >
        <section aria-label="Report summary" className="adviser-report-summary-grid">
          {summaries.map((summary) => (
            <article className={`adviser-report-summary-card adviser-report-summary-${summary.key}`} key={summary.key}>
              <span className="stat-label">{summary.label}</span>
              <strong className="stat-value">{summary.value}</strong>
              <small className="stat-note">{summary.support}</small>
            </article>
          ))}
        </section>
      </PageHeader>

      <section aria-label="Activity reports" className="adviser-reports-section">
        <div className="adviser-reports-heading">
          <div><h2>Submitted Reports</h2><p>Review activity outcomes and verification status across your organizations.</p></div>
          <span className="adviser-reports-count">{visibleReports.length} {visibleReports.length === 1 ? 'report' : 'reports'}</span>
        </div>
        <div className="adviser-report-toolbar">
          <SearchBar
            label="Search reports"
            onChange={setSearch}
            placeholder="Search reports by event title, date or status…"
            value={search}
          />
          <FilterSelect
            className="adviser-report-filter-select"
            label="Organization"
            onChange={setOrganizationFilter}
            options={[{ value: 'ALL', label: 'All organizations' }, ...organizations.map(([id, name]) => ({ value: id, label: name }))]}
            value={organizationFilter}
          />
          <FilterSelect
            className="adviser-report-filter-select"
            label="Status"
            onChange={setStatusFilter}
            options={[
              { value: 'ALL', label: 'All statuses' },
              { value: 'PENDING_VERIFICATION', label: 'Pending Verification' },
              { value: 'VERIFIED', label: 'Verified' },
              { value: 'RETURNED', label: 'Returned' },
            ]}
            value={statusFilter}
          />
        </div>
        {visibleReports.length ? (
          <div className="adviser-report-grid">
            {visibleReports.map((report) => (
              <article className="adviser-report-card-modern" key={report.id}>
                <div className="adviser-report-card-top">
                  <span className="adviser-report-organization"><Icon name="organization" />{report.organizationName}</span>
                  <Badge tone={statusTone[report.status] ?? 'neutral'}>{statusLabels[report.status] ?? report.status?.replaceAll('_', ' ')}</Badge>
                </div>
                <h3>{report.eventTitle}</h3>
                <div className="adviser-report-card-facts">
                  <ReportFact icon="calendar" label="Event date" value={report.eventDate} />
                  <ReportFact icon="attendance" label="Attendance" value={report.attendance} />
                  <ReportFact icon="document" label="Submitted" value={report.submittedDate} />
                </div>
                <div className={`adviser-report-card-state adviser-report-state-${report.status?.toLowerCase()}`}>
                  {report.status === 'VERIFIED'
                    ? <><span className="adviser-report-state-mark"><Icon name="check" size={14} strokeWidth={2.5} /></span><span>Verified by {report.verifiedBy || adviserName}{report.decisionDate ? ` · ${report.decisionDate}` : ''}</span></>
                    : report.status === 'RETURNED'
                      ? <><span className="adviser-report-state-mark"><Icon name="alert-circle" size={14} /></span><span>Returned for revision{report.revisionNote ? ` · ${report.revisionNote}` : ''}</span></>
                      : <><span className="adviser-report-state-mark">•</span><span>Awaiting adviser verification</span></>}
                </div>
                <div className="adviser-report-card-footer">
                  {report.status === 'PENDING_VERIFICATION'
                    ? <Button onClick={() => openReport(report)} variant="primary">Review Report</Button>
                    : report.status === 'RETURNED'
                      ? <Button onClick={() => openReport(report)} variant="secondary">Review Again</Button>
                      : <Button onClick={() => openReport(report)} variant="secondary">View Report</Button>}
                </div>
              </article>
            ))}
          </div>
        ) : assignedReports.length ? (
          <EmptyState description="Try changing your filters or search terms." title="No activity reports found" />
        ) : (
          <EmptyState description="Submitted activity reports from your assigned organizations will appear here." title="No activity reports yet" />
        )}
      </section>
      <AdviserReviewDialog
        canDecide={selected ? Boolean(getAdviserPermissions(currentUser, selected.organizationId, rbacByOrganization).can.reviewDocuments) : false}
        initialDecision={initialDecision}
        item={selected}
        key={selected?.id ?? 'closed'}
        onClose={() => setSelected(null)}
        onDecision={decide}
        report
        verifiedBy={adviserName}
        turnout={selected ? getTurnout(selected) : null}
      />
    </div>
  )
}
