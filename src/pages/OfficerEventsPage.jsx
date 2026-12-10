import { useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Icon from '../components/ui/Icon.jsx'
import Modal from '../components/ui/Modal.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import PositionAccessNotice from '../components/officer/PositionAccessNotice.jsx'
import SearchBar from '../components/ui/SearchBar.jsx'
import { matchesQuery } from '../components/ui/searchUtils.js'
import Table from '../components/ui/Table.jsx'
import { useToast } from '../components/ui/useToast.js'
import { officerEventStatuses } from '../data/navigation.js'
import { getOfficerPermissions } from '../data/officerPermissions.js'
import { FALLBACK_ORGANIZATION, resolveActiveOrganization } from '../data/orgWorkspace.js'

export default function OfficerEventsPage() {
  const {
    adminOrganizations = [],
    currentUser,
    officerEvents = [],
    officerMembers = [],
    officerPermissions: contextPermissions,
    deleteOfficerEvent,
    updateOfficerEventBudget,
  } = useOutletContext()
  const { showToast } = useToast()
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [budgetTarget, setBudgetTarget] = useState(null)
  const [budgetValue, setBudgetValue] = useState('')
  const [budgetError, setBudgetError] = useState('')
  const [budgetSaving, setBudgetSaving] = useState(false)
  const organization = resolveActiveOrganization(adminOrganizations, currentUser, FALLBACK_ORGANIZATION)
  const officerPermissions = contextPermissions || getOfficerPermissions(currentUser, organization.id, officerMembers)
  const { can } = officerPermissions
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')

  const orgEvents = useMemo(
    () => officerEvents.filter((e) => !organization.id || String(e.organizationId) === String(organization.id)),
    [officerEvents, organization.id]
  )

  const counts = useMemo(() => {
    const total = orgEvents.length
    const published = orgEvents.filter((e) => ['PUBLISHED', 'APPROVED', 'ONGOING'].includes(e.status)).length
    const inReview = orgEvents.filter((e) => ['SUBMITTED', 'PENDING', 'UNDER_REVIEW'].includes(e.status)).length
    const returned = orgEvents.filter((e) => ['RETURNED', 'RETURNED_FOR_REVISION'].includes(e.status)).length
    const draft = orgEvents.filter((e) => e.status === 'DRAFT').length
    return { total, published, inReview, returned, draft }
  }, [orgEvents])

  const visibleEvents = useMemo(() => {
    return orgEvents
      .filter((event) => {
        if (statusFilter === 'PUBLISHED') return ['PUBLISHED', 'APPROVED', 'ONGOING'].includes(event.status)
        if (statusFilter === 'IN_REVIEW') return ['SUBMITTED', 'PENDING', 'UNDER_REVIEW'].includes(event.status)
        if (statusFilter === 'RETURNED') return ['RETURNED', 'RETURNED_FOR_REVISION'].includes(event.status)
        if (statusFilter === 'DRAFT') return event.status === 'DRAFT'
        return true
      })
      .filter((event) => matchesQuery(search, event.title, event.date, event.status, event.location, event.venue))
  }, [orgEvents, search, statusFilter])

  const columns = [
    {
      key: 'title',
      label: 'Event',
      render: (_, event) => (
        <div className="officer-event-table-cell">
          <strong>{event.title}</strong>
          <small>
            {event.location || event.venue || 'Campus venue'}
            {event.budget !== undefined && event.budget !== null && event.budget !== ''
              ? ` · Budget: PHP ${Number(event.budget).toLocaleString('en-US')}`
              : ''}
            {event.complianceFileName ? ` · Compliance: ${event.complianceFileName}` : ''}
          </small>
        </div>
      ),
    },
    { key: 'date', label: 'Date & Time', render: (_, event) => <span>{event.date} {event.time ? `· ${event.time}` : ''}</span> },
    {
      key: 'status',
      label: 'Proposal status',
      render: (status) => (
        <Badge tone={officerEventStatuses[status]?.tone ?? (status === 'RETURNED_FOR_REVISION' ? 'danger' : 'neutral')}>
          {officerEventStatuses[status]?.label ?? status.replaceAll('_', ' ')}
        </Badge>
      ),
    },
    {
      key: 'registrations',
      label: 'Registrations',
      render: (_, event) => (
        <span>{event.registrations ?? 0} {event.capacity ? `/ ${event.capacity}` : ''}</span>
      ),
    },
    {
      key: 'actions',
      label: 'Officer actions',
      render: (_, event) => {
        const isEditableStatus = ['RETURNED', 'RETURNED_FOR_REVISION', 'DRAFT'].includes(event.status)
        const isDeletableStatus = ['DRAFT', 'CANCELLED', 'REJECTED', 'RETURNED', 'RETURNED_FOR_REVISION'].includes(event.status)
        if (isEditableStatus) {
          if (can.accessEventForm) {
            return (
              <div className="officer-event-action-group">
                <Link className="button button-secondary" to={`/officer/events/create?edit=${encodeURIComponent(event.id)}`}>
                  {event.status === 'DRAFT'
                    ? (can.submitEvents ? 'Edit / Submit' : 'Edit draft')
                    : (can.submitEvents ? 'Edit and resubmit' : 'Edit draft')}
                </Link>
                {can.deleteEvents && isDeletableStatus && (
                  <Button onClick={() => setDeleteTarget(event)} size="sm" type="button" variant="danger">
                    Delete
                  </Button>
                )}
              </div>
            )
          }
          if (can.editEventBudget) {
            return (
              <div className="officer-event-action-group">
                <Button
                  onClick={() => {
                    setBudgetTarget(event)
                    setBudgetValue(event.budget !== undefined && event.budget !== null ? String(event.budget) : '')
                    setBudgetError('')
                  }}
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  Edit Budget
                </Button>
              </div>
            )
          }
          return <span className="officer-readonly-label">VP / Committee draft</span>
        }
        if (['SUBMITTED', 'PENDING', 'UNDER_REVIEW'].includes(event.status)) {
          return <span className="officer-readonly-label">Awaiting review</span>
        }
        if (isDeletableStatus) {
          return (
            <div className="officer-event-action-group">
              <span className="officer-readonly-label">{event.status === 'REJECTED' ? 'Rejected' : 'Cancelled'}</span>
              {can.deleteEvents && (
                <Button onClick={() => setDeleteTarget(event)} size="sm" type="button" variant="danger">
                  Delete
                </Button>
              )}
            </div>
          )
        }
        return <span className="officer-readonly-label">Adviser reviewed</span>
      },
    },
  ]

  return (
    <div className="officer-page">
      <PageHeader
        breadcrumbs={[
          { label: 'Officer Dashboard', to: '/officer/dashboard' },
          { label: 'Organization Events' },
        ]}
        description={`Create proposals, submit them for review, and update proposals returned by your adviser for ${organization.name}.`}
        title="Organization Events"
      />

      {!can.accessEventForm && !can.editEventBudget && (
        <PositionAccessNotice
          actionSummary="Creating, editing, submitting, and deleting event proposals are handled under Programs & Operations."
          officerPermissions={officerPermissions}
          requiredRole="the Vice President (full lifecycle), Committee Chairperson (drafts), or Treasurer (proposed budgets)"
        />
      )}
      {!can.accessEventForm && can.editEventBudget && (
        <PositionAccessNotice
          actionSummary="As Treasurer, you can update the Proposed Budget (PHP) on Draft or Returned event proposals. Creating, submitting, and deleting proposals belong to the Vice President."
          officerPermissions={officerPermissions}
          tone="info"
        />
      )}
      {can.draftEvents && !can.submitEvents && (
        <PositionAccessNotice
          actionSummary="As Committee Chairperson, you can draft and edit event proposals. Formal submission to the Faculty Adviser and deletion of proposals are reserved for the Vice President."
          officerPermissions={officerPermissions}
          tone="info"
        />
      )}

      <div className="officer-stats-grid">
        <Card className="officer-stat-card">
          <div className="officer-stat-icon tone-crimson">
            <Icon name="event" size={18} />
          </div>
          <div>
            <span className="stat-value">{counts.total}</span>
            <span className="stat-label">Total Events</span>
          </div>
        </Card>

        <Card className="officer-stat-card">
          <div className="officer-stat-icon tone-green">
            <Icon name="check-circle" size={18} />
          </div>
          <div>
            <span className="stat-value">{counts.published}</span>
            <span className="stat-label">Approved & Published</span>
          </div>
        </Card>

        <Card className="officer-stat-card">
          <div className="officer-stat-icon tone-gold">
            <Icon name="clock" size={18} />
          </div>
          <div>
            <span className="stat-value">{counts.inReview}</span>
            <span className="stat-label">Under Review</span>
          </div>
        </Card>

        <Card className="officer-stat-card">
          <div className="officer-stat-icon tone-danger">
            <Icon name="alert-circle" size={18} />
          </div>
          <div>
            <span className="stat-value">{counts.returned}</span>
            <span className="stat-label">Returned for Revision</span>
          </div>
        </Card>
      </div>

      <div className="officer-toolbar-tabs-row officer-announcements-toolbar">
        <div className="officer-request-tabs" role="group" aria-label="Filter events by status">
          {[
            { key: 'ALL', label: 'All', count: counts.total },
            { key: 'PUBLISHED', label: 'Approved', count: counts.published },
            { key: 'IN_REVIEW', label: 'In Review', count: counts.inReview },
            { key: 'RETURNED', label: 'Returned', count: counts.returned },
            { key: 'DRAFT', label: 'Drafts', count: counts.draft },
          ].map((tab) => (
            <button
              aria-pressed={statusFilter === tab.key}
              className={statusFilter === tab.key ? 'is-selected' : ''}
              key={tab.key}
              onClick={() => setStatusFilter(tab.key)}
              type="button"
            >
              {tab.label} <span>{tab.count}</span>
            </button>
          ))}
        </div>
        {can.accessEventForm && (
          <Link className="button button-primary" to="/officer/events/create">
            <Icon name="plus" size={15} strokeWidth={2.2} />
            {can.submitEvents ? 'Create Event' : 'Create Draft Proposal'}
          </Link>
        )}
      </div>

      <SearchBar label="Search events" onChange={setSearch} placeholder="Search events by title, date, venue, or status…" value={search} />

      <Card className="officer-page-card">
        <div className="officer-page-card-heading">
          <div>
            <h2>Organization Events</h2>
            <p>Showing events belonging to {organization.name}.</p>
          </div>
        </div>

        {visibleEvents.length ? (
          <Table useDataTable columns={columns} rows={visibleEvents} />
        ) : (
          <EmptyState
            title="No events match your search"
            description={search ? 'Try another search keyword or clear the status filter.' : 'No event proposals have been created yet.'}
          />
        )}
        <p className="officer-permission-note">Event proposals cannot be approved by an organization officer. Approval is reserved for the Organization Adviser and Student Affairs Admin.</p>
      </Card>
      <ConfirmDialog
        confirmLabel="Delete event"
        message={deleteTarget ? `Permanently delete "${deleteTarget.title}"? This action cannot be undone.` : ''}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return
          const res = await deleteOfficerEvent?.(deleteTarget.id)
          const title = deleteTarget.title
          setDeleteTarget(null)
          if (res?.ok) {
            showToast(`Deleted "${title}".`, 'success')
          } else {
            showToast(res?.error || 'Unable to delete event.', 'error')
          }
        }}
        open={Boolean(deleteTarget)}
        title="Delete event"
        tone="danger"
      />
      <Modal
        onClose={() => { setBudgetTarget(null); setBudgetError('') }}
        open={Boolean(budgetTarget)}
        size="sm"
        title="Update Proposed Event Budget"
      >
        {budgetTarget && (
          <form
            className="officer-org-form"
            onSubmit={async (e) => {
              e.preventDefault()
              setBudgetError('')
              setBudgetSaving(true)
              const res = await updateOfficerEventBudget?.(budgetTarget.id, budgetValue)
              setBudgetSaving(false)
              if (!res?.ok) {
                setBudgetError(res?.error || 'Unable to update event budget.')
                return
              }
              showToast(`Updated proposed budget for "${budgetTarget.title}".`, 'success')
              setBudgetTarget(null)
            }}
          >
            <p style={{ margin: 0 }}>
              Set or revise the financial budget allocation for <strong>{budgetTarget.title}</strong>.
            </p>
            <label>
              Proposed Budget (PHP)
              <input
                min="0"
                onChange={(e) => setBudgetValue(e.target.value)}
                placeholder="e.g. 15000"
                step="0.01"
                type="number"
                value={budgetValue}
              />
            </label>
            {budgetError && <p className="auth-error" role="alert">{budgetError}</p>}
            <div className="officer-org-modal-actions">
              <Button onClick={() => setBudgetTarget(null)} type="button" variant="secondary">Cancel</Button>
              <Button disabled={budgetSaving} type="submit" variant="primary">
                {budgetSaving ? 'Saving…' : 'Save Budget'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
