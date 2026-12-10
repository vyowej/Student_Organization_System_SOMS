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
import { CalendarOfEvents } from './AdviserOrganizationsPages.jsx'
import { undoAction, useToast } from '../components/ui/useToast.js'

const filters = ['All', 'Pending Review', 'Approved', 'Returned', 'Rejected', 'Upcoming', 'Completed']
const eventTone = { DRAFT: 'neutral', SUBMITTED: 'warning', UNDER_REVIEW: 'warning', APPROVED: 'success', PUBLISHED: 'success', RETURNED_FOR_REVISION: 'danger', REJECTED: 'danger', ONGOING: 'crimson', COMPLETED: 'neutral', ARCHIVED: 'neutral' }

function matchesEventFilter(event, filter) {
  if (filter === 'All') return true
  if (filter === 'Pending Review') return ['SUBMITTED', 'UNDER_REVIEW', 'PENDING'].includes(event.status)
  if (filter === 'Approved') return ['APPROVED', 'PUBLISHED'].includes(event.status)
  if (filter === 'Returned') return ['RETURNED_FOR_REVISION', 'CANCELLED'].includes(event.status)
  if (filter === 'Rejected') return event.status === 'REJECTED'
  if (filter === 'Upcoming') return ['APPROVED', 'PUBLISHED', 'ONGOING'].includes(event.status)
  return ['COMPLETED', 'ARCHIVED'].includes(event.status)
}

export default function AdviserEventsPage() {
  const { adminOrganizations = [], captureUndo, currentUser, officerEvents = [], rbacByOrganization = {}, reviewAdviserRequest } = useOutletContext()
  const { showToast } = useToast()
  const [filter, setFilter] = useState('All')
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
  const assignedEvents = isGlobalViewer
    ? officerEvents
    : officerEvents.filter((event) => assignedOrgIds.has(String(event.organizationId)))

  const visibleEvents = assignedEvents
    .filter((event) => matchesEventFilter(event, filter))
    .filter((event) => matchesQuery(search, event.title, event.organizationName, event.date, event.location, event.category))

  async function decide(decision, comment) {
    if (!selected) return false
    const undo = captureUndo()
    const saved = await reviewAdviserRequest('EVENT', selected.id, decision, comment)
    if (saved) showToast(decision === 'APPROVED'
      ? 'Event proposal approved successfully.'
      : decision === 'RETURNED'
        ? `${selected.title} returned to the officer for revision.`
        : `${selected.title} proposal rejected.`, 'success', undoAction(undo))
    else showToast('The event decision could not be saved.', 'error')
    return saved
  }

  return (
    <div className="adviser-page">
      <PageHeader
        breadcrumbs={[
          { label: 'Adviser Dashboard', to: '/adviser/dashboard' },
          { label: 'Organization Events' },
        ]}
        description="Review activities for assigned organizations. Adviser approval does not publish an event; Student Affairs must complete the next review."
        title="Organization Events"
      />
      <SearchBar label="Search events" onChange={setSearch} placeholder="Search events by title, organization or date…" value={search} />
      <Card className="adviser-panel">
        <div className="adviser-filter-row" aria-label="Filter adviser events" role="group">
          {filters.map((item) => <button aria-pressed={filter === item} className={filter === item ? 'is-active' : ''} key={item} onClick={() => setFilter(item)} type="button">{item}<span>{assignedEvents.filter((event) => matchesEventFilter(event, item)).length}</span></button>)}
        </div>
        {visibleEvents.length ? (
          <div className="adviser-event-list">
            {visibleEvents.map((event) => (
              <article className="adviser-event-card" key={event.id}>
                <div className="adviser-event-main">
                  <span className="adviser-muted-label">{event.organizationName ?? 'Campus Organization'} · {event.category ?? 'Organization Activity'}</span>
                  <h2>{event.title}</h2>
                  <p>{event.date} · {event.time || event.startTime || 'Time to be confirmed'} · {event.location || event.venue || 'Venue to be confirmed'}</p>
                  <small>
                    {(event.registrations ?? 0) === 1 ? '1 registration' : `${event.registrations ?? 0} registrations`} · Capacity {event.capacity ?? 'Open capacity'}
                    {event.complianceFileName ? ` · Compliance file: ${event.complianceFileName}` : ''}
                  </small>
                </div>
                <Badge tone={eventTone[event.status] ?? 'neutral'}>{event.status.replaceAll('_', ' ')}</Badge>
                <Button
                  onClick={() =>
                    setSelected({
                      ...event,
                      eventId: event.id,
                      organizationName: event.organizationName ?? 'Campus Organization',
                      submittedDate: event.submittedDate || event.date,
                      complianceFileName: event.complianceFileName || null,
                      hasComplianceFile: Boolean(event.hasComplianceFile || event.complianceFileName),
                      supportingDocuments: Array.isArray(event.supportingDocuments) ? event.supportingDocuments : [],
                      type: 'EVENT',
                    })
                  }
                  variant="secondary"
                >
                  View Details
                </Button>
              </article>
            ))}
          </div>
        ) : <EmptyState description="No organization events match this filter." title="No events found" />}
      </Card>
      <Card className="adviser-panel">
        <h2>Calendar of Events</h2>
        <CalendarOfEvents events={visibleEvents} organizationName="Assigned Organizations" />
      </Card>
      <AdviserReviewDialog
        canDecide={selected ? Boolean(getAdviserPermissions(currentUser, selected.organizationId, rbacByOrganization).can.reviewEvents) : false}
        item={selected}
        key={selected?.id ?? 'closed'}
        onClose={() => setSelected(null)}
        onDecision={decide}
      />
    </div>
  )
}
