import { useMemo, useState } from 'react'
import { Link, useLocation, useOutletContext } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import FilterSelect from '../components/ui/FilterSelect.jsx'
import Icon from '../components/ui/Icon.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import SearchBar from '../components/ui/SearchBar.jsx'
import { usePortalData } from '../context/usePortalData.js'
import { useAuth } from '../context/useAuth.js'
import {
  eventCategories,
  findUserEventRegistration,
  getEventRegistrationState,
  isEventAlmostFull,
  isEventEnded,
  officerEventToStudentEvent,
  studentEvents,
} from '../data/studentEvents.js'

const eventStatusFilters = ['All', 'Registration Open', 'Almost Full', 'Registration Closed']

function EventStatusBadge({ event, registration }) {
  const state = getEventRegistrationState(event, registration)
  const label = state === 'REGISTERED' ? 'REGISTERED'
    : state === 'EVENT FULL' ? 'EVENT FULL'
      : state === 'REGISTRATION CLOSED' || state === 'EVENT COMPLETED' ? 'REGISTRATION CLOSED'
        : isEventAlmostFull(event) ? 'ALMOST FULL'
          : 'REGISTRATION OPEN'
  const tone = state === 'REGISTERED' ? 'success'
    : state === 'EVENT FULL' ? 'danger'
      : state === 'REGISTRATION CLOSED' || state === 'EVENT COMPLETED' ? 'neutral'
        : isEventAlmostFull(event) ? 'warning'
          : 'success'

  return <Badge className="event-state-badge" tone={tone}>{label}</Badge>
}

function EventDate({ date }) {
  const [month, day, year] = String(date || 'TBA • •').replace(',', '').split(' ')
  return (
    <div aria-label={date} className="campus-event-date">
      <span>{(month || 'TBA').slice(0, 3)}</span>
      <strong>{day || '•'}</strong>
      <small>{year || ''}</small>
    </div>
  )
}

export default function StudentEventsPage() {
  const { pathname } = useLocation()
  const isStudentPortal = pathname.startsWith('/student')
  const homePath = isStudentPortal ? '/student/dashboard' : '/'
  const eventsBasePath = isStudentPortal ? '/student/events' : '/events'
  const outletCtx = useOutletContext() || {}
  const portalData = usePortalData()
  const { currentUser } = useAuth()

  const officerEvents = useMemo(
    () => outletCtx.officerEvents || portalData?.officerEvents || [],
    [outletCtx.officerEvents, portalData?.officerEvents],
  )
  const studentRegistrations = useMemo(
    () => outletCtx.studentRegistrations || portalData?.studentRegistrations || [],
    [outletCtx.studentRegistrations, portalData?.studentRegistrations],
  )
  const eventRegisteredCounts = useMemo(
    () =>
      outletCtx.eventRegisteredCounts ||
      portalData?.eventRegisteredCounts ||
      Object.fromEntries(officerEvents.map((ev) => [ev.id, ev.registeredCount ?? ev.registrations ?? 0])),
    [outletCtx.eventRegisteredCounts, portalData?.eventRegisteredCounts, officerEvents],
  )

  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')

  const visibleEvents = useMemo(() => {
    const query = search.trim().toLowerCase()
    const publishedOfficerEvents = officerEvents
      .filter((event) => ['PUBLISHED', 'APPROVED', 'COMPLETED'].includes(event.status))
      .map(officerEventToStudentEvent)
    return [...studentEvents, ...publishedOfficerEvents]
      .filter(Boolean)
      .map((event) => ({
        ...event,
        registeredCount: eventRegisteredCounts[event.id] ?? event.registeredCount ?? 0,
      }))
      .filter((event) => {
        const registration = findUserEventRegistration(studentRegistrations, event.id, currentUser)
        const matchesCategory = category === 'All' || event.category === category
        const searchableText = `${event.title} ${event.organizationName} ${event.category} ${event.location} ${event.description}`.toLowerCase()
        const matchesSearch = !query || searchableText.includes(query)
        const registrationState = getEventRegistrationState(event, registration)
        const matchesStatus = statusFilter === 'All'
          || (statusFilter === 'Registration Open' && registrationState === 'NOT REGISTERED')
          || (statusFilter === 'Almost Full' && isEventAlmostFull(event))
          || (statusFilter === 'Registration Closed' && (isEventEnded(event) || registrationState === 'REGISTRATION CLOSED' || registrationState === 'EVENT FULL'))
        return matchesCategory && matchesSearch && matchesStatus
      })
  }, [category, currentUser, eventRegisteredCounts, officerEvents, search, statusFilter, studentRegistrations])

  return (
    <div className="student-events-page">
      <PageHeader
        breadcrumbs={[
          { label: isStudentPortal ? 'Student Dashboard' : 'Home', to: homePath },
          { label: 'Campus Events' },
        ]}
        description="Discover upcoming activities, participant slot limits, and programs organized across WMSU."
        title="Campus Events"
      />

      <div className="directory-toolbar">
        <SearchBar
          label="Search events"
          onChange={setSearch}
          placeholder="Search events by title, organization or venue…"
          value={search}
        />
        <FilterSelect label="Category" onChange={setCategory} options={eventCategories} value={category} />
        <FilterSelect label="Status" onChange={setStatusFilter} options={eventStatusFilters} value={statusFilter} />
        {(category !== 'All' || statusFilter !== 'All' || search) && (
          <button className="directory-toolbar-reset" onClick={() => { setCategory('All'); setStatusFilter('All'); setSearch('') }} type="button">Clear</button>
        )}
      </div>

      <p aria-live="polite" className="organization-results-label">
        <strong>{visibleEvents.length}</strong> {visibleEvents.length === 1 ? 'event' : 'events'}
      </p>

      {visibleEvents.length ? (
        <div className="campus-event-grid">
          {visibleEvents.map((event, index) => {
            const registration = findUserEventRegistration(studentRegistrations, event.id, currentUser)
            const ended = isEventEnded(event)
            const hasLimit = Number(event.capacity) > 0
            const remaining = hasLimit ? Math.max((event.capacity || 0) - (event.registeredCount || 0), 0) : null
            return (
              <article className="campus-event-card" key={event.id} style={{ '--event-index': index }}>
                <Link aria-label={`View event: ${event.title}`} className={`campus-event-card-link event-${event.color || 'crimson'}`} to={`${eventsBasePath}/${event.id}`}>
                  <div className={`campus-event-card-top${event.imageData ? ' has-event-image' : ''}`}>
                    {event.imageData && (
                      <img
                        alt={`${event.title} cover`}
                        className="campus-event-card-cover"
                        src={event.imageData}
                      />
                    )}
                    <EventDate date={event.date} />
                    <Badge tone="crimson">{event.category}</Badge>
                  </div>
                  <div className="campus-event-card-content">
                    <EventStatusBadge event={event} registration={registration} />
                    <h2>{event.title}</h2>
                    <p className="campus-event-organization">{event.organizationName}</p>
                    <div className="campus-event-facts">
                      <span><Icon name="clock" size={13} style={{ display: 'inline-block', verticalAlign: '-1px', marginRight: '4px' }} />{event.time}</span>
                      <span><Icon name="location" size={13} style={{ display: 'inline-block', verticalAlign: '-1px', marginRight: '4px' }} />{event.location}</span>
                    </div>
                    <div className="campus-event-availability">
                      <span>{hasLimit ? `Limit: ${event.capacity} max` : 'Open capacity'}</span>
                      <strong>
                        {ended
                          ? 'Ended · Closed'
                          : !hasLimit
                            ? 'Open'
                            : remaining > 0
                              ? `${remaining} / ${event.capacity} slots left`
                              : 'Full'}
                      </strong>
                    </div>
                    <span className="button button-secondary campus-event-view-button">
                      View Event <Icon name="arrow-right" size={13} />
                    </span>
                  </div>
                </Link>
              </article>
            )
          })}
        </div>
      ) : (
        <EmptyState
          description="Try changing your search or filters to find more campus events."
          title="No events found"
        />
      )}
    </div>
  )
}
