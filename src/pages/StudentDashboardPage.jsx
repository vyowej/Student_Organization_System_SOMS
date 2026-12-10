import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import CorDocumentPreview from '../components/ui/CorDocumentPreview.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Icon from '../components/ui/Icon.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import { UserProfileBanner } from '../components/ui/UserAvatar.jsx'
import { useAuth } from '../context/useAuth.js'
import { formatDisplayName, formatGreetingName } from '../data/displayName.js'
import { getMembershipTypeMeta } from '../data/organizationTypes.js'
import { hasOfficerAccess } from '../data/orgWorkspace.js'

function StatCard({ label, value, note, to }) {
  return (
    <Link className="adviser-stat-link" to={to}>
      <Card className="adviser-stat-card">
        <span className="stat-label">{label}</span>
        <strong className="stat-value tabular-nums">{value}</strong>
        <small className="stat-note">
          {note} <Icon name="arrow-right" size={13} />
        </small>
      </Card>
    </Link>
  )
}

function matchesStudentUser(record, currentUser) {
  if (!record || !currentUser) return false
  if (currentUser.studentRecordId && String(record.studentRecordId) === String(currentUser.studentRecordId)) return true
  if (currentUser.studentDbId && String(record.studentDbId) === String(currentUser.studentDbId)) return true
  if (currentUser.userId && String(record.userId) === String(currentUser.userId)) return true
  if (currentUser.id && String(record.userId) === String(currentUser.id)) return true
  if (
    currentUser.studentNumber &&
    record.studentId &&
    String(record.studentId).toLowerCase() === String(currentUser.studentNumber).toLowerCase()
  ) {
    return true
  }
  if (
    currentUser.studentId &&
    record.studentId &&
    String(record.studentId).toLowerCase() === String(currentUser.studentId).toLowerCase()
  ) {
    return true
  }
  return false
}

export default function StudentDashboardPage() {
  const { currentUser, setActiveRole } = useAuth()
  const navigate = useNavigate()
  const outletCtx = useOutletContext() || {}
  const canOpenOfficerPortal = hasOfficerAccess(currentUser)
  const events = (outletCtx.officerEvents || []).filter(
    (e) => e.status === 'PUBLISHED' || e.status === 'APPROVED',
  )
  const registrations = (outletCtx.studentRegistrations || []).filter(
    (r) =>
      r.status !== 'CANCELLED' &&
      (String(r.userId) === String(currentUser?.id) ||
        (currentUser?.studentNumber && String(r.studentId) === String(currentUser.studentNumber))),
  )
  const attendedCount = registrations.filter((r) => r.attendanceStatus === 'ATTENDED').length
  const myMemberships = (outletCtx.studentMemberships || []).filter((m) =>
    matchesStudentUser(m, currentUser),
  )
  const myRejectedApps = (outletCtx.studentApplications || []).filter(
    (app) =>
      app.status === 'REJECTED' &&
      !myMemberships.some((m) => String(m.organizationId) === String(app.organizationId))
  )
  const activeMembershipCount = myMemberships.filter((m) => m.status === 'ACTIVE').length
  const pendingMembershipCount = myMemberships.filter((m) => m.status === 'PENDING').length
  const activeOrgs = (outletCtx.adminOrganizations || []).filter((o) => o.status === 'ACTIVE')

  const profileRows = [
    { label: 'Full Name', value: formatDisplayName(currentUser) || '—' },
    { label: 'WMSU Email', value: currentUser?.email || '—' },
    { label: 'Student Number', value: currentUser?.studentNumber || '—' },
    { label: 'Program & Year', value: [currentUser?.program, currentUser?.yearLevel].filter(Boolean).join(' · ') || '—' },
    { label: 'COR on File', value: currentUser?.corFileName || 'Verified' },
  ]

  return (
    <div className="adviser-page">
      <PageHeader
        actions={(
          <>
            {canOpenOfficerPortal && (
              <Button
                onClick={() => {
                  setActiveRole('OFFICER')
                  navigate('/officer/dashboard')
                }}
                type="button"
                variant="secondary"
              >
                Officer Portal <Icon name="arrow-right" size={13} />
              </Button>
            )}
            <Link className="button button-secondary" to="/student/profile">
              My Profile
            </Link>
            <Link className="button button-secondary" to="/student/organizations">
              Browse Organizations
            </Link>
            <Link className="button button-primary" to="/student/events">
              Explore Events
            </Link>
          </>
        )}
        breadcrumbs={[{ label: 'Student Dashboard' }]}
        description="Track your joined organizations, campus activities, and verified WMSU student account."
        title={`Welcome, ${formatGreetingName(currentUser) || 'Student'}`}
      >
        <div className="adviser-stat-grid">
          <StatCard
            label="My Organizations"
            note={
              pendingMembershipCount > 0
                ? `${activeMembershipCount} active · ${pendingMembershipCount} pending`
                : 'View organizations'
            }
            to="/student/organizations"
            value={myMemberships.length}
          />
          <StatCard
            label="My Activities"
            note={`${attendedCount} attended`}
            to="/student/events"
            value={registrations.length}
          />
          <StatCard
            label="Open Campus Events"
            note="Explore & register"
            to="/student/events"
            value={events.length}
          />
          <StatCard
            label="Accredited Orgs"
            note={currentUser?.program || 'WMSU'}
            to="/student/organizations"
            value={activeOrgs.length}
          />
        </div>
      </PageHeader>

      <div className="adviser-dashboard-columns">
        <Card className="adviser-panel">
          <div className="adviser-panel-heading">
            <div>
              <h2>My Organizations</h2>
              <p>Organizations you have joined or applied to join.</p>
            </div>
            <Link to="/student/organizations">
              Browse all <Icon name="arrow-right" size={12} />
            </Link>
          </div>
          {myMemberships.length > 0 || myRejectedApps.length > 0 ? (
            <>
              {myMemberships.slice(0, 6).map((membership) => {
                const isOfficerSeat = membership.status === 'ACTIVE' && (membership.isOfficer || (membership.rawPosition && membership.rawPosition !== 'MEMBER'))
                const typeMeta = getMembershipTypeMeta(membership.organizationMembershipType)
                return (
                  <article className="adviser-list-row" key={membership.id}>
                    <div>
                      <strong>{membership.organizationName || `Organization #${membership.organizationId}`}</strong>
                      <span>
                        {membership.status === 'PENDING'
                          ? (membership.applicationType === 'OFFICER' ? `Officer Application (${membership.position})` : 'Regular Member Application')
                          : (isOfficerSeat ? `Officer · ${membership.position}` : 'Regular Member')}
                        {' · '}
                        {typeMeta.shortLabel}
                      </span>
                      <small>
                        {membership.status === 'PENDING'
                          ? `Applied ${membership.applicationDate || 'Recently'}`
                          : `Joined ${membership.approvedDate || membership.dateJoined || membership.applicationDate || 'Active'}`}
                      </small>
                    </div>
                    <Badge tone={membership.status === 'ACTIVE' ? (isOfficerSeat ? 'crimson' : 'success') : 'warning'}>
                      {membership.status === 'ACTIVE' ? (isOfficerSeat ? 'OFFICER' : 'REGULAR MEMBER') : 'PENDING'}
                    </Badge>
                    {isOfficerSeat && (
                      <Button
                        onClick={() => {
                          setActiveRole('OFFICER', membership.organizationId)
                          navigate('/officer/dashboard')
                        }}
                        size="sm"
                        type="button"
                        variant="primary"
                      >
                        Officer Portal
                      </Button>
                    )}
                    <Link className="button button-secondary" to={`/student/organizations/${membership.organizationId}`}>
                      View
                    </Link>
                  </article>
                )
              })}
              {myRejectedApps.slice(0, 3).map((app) => (
                <article className="adviser-list-row" key={`rej-${app.id}`}>
                  <div>
                    <strong>{app.organizationName || `Organization #${app.organizationId}`}</strong>
                    <span>{app.applicationType === 'OFFICER' ? `Officer Application (${app.desiredRole})` : 'Regular Member Application'}</span>
                    <small>
                      Rejected {app.decisionDate || ''}
                      {app.reviewRemarks ? ` · Remarks: ${app.reviewRemarks}` : ''}
                    </small>
                  </div>
                  <Badge tone="danger">REJECTED</Badge>
                  <Link className="button button-secondary" to={`/student/organizations/${app.organizationId}`}>
                    View
                  </Link>
                </article>
              ))}
            </>
          ) : (
            <EmptyState
              description="You haven't joined or applied to any student organization yet. Browse accredited WMSU organizations to apply."
              icon="users"
              title="No organizations joined yet"
            >
              <Link className="button button-primary button-sm" to="/student/organizations">
                Browse Organizations
              </Link>
            </EmptyState>
          )}
        </Card>

        <Card className="adviser-panel">
          <div className="adviser-panel-heading">
            <div>
              <h2>My Activities &amp; Registrations</h2>
              <p>Events you registered for and your attendance status.</p>
            </div>
            <Link to="/student/events">
              View all <Icon name="arrow-right" size={12} />
            </Link>
          </div>
          {registrations.length > 0 ? (
            registrations.slice(0, 6).map((reg) => (
              <article className="adviser-list-row" key={reg.id}>
                <div>
                  <strong>{reg.eventTitle || `Event #${reg.eventId}`}</strong>
                  <span>{reg.organizationName || 'Campus Event'}</span>
                  {reg.eventDate && <small>{reg.eventDate}</small>}
                </div>
                <Badge tone={reg.attendanceStatus === 'ATTENDED' ? 'success' : 'info'}>
                  {reg.attendanceStatus === 'ATTENDED' ? 'Attended' : reg.status || 'Registered'}
                </Badge>
                <Link className="button button-secondary" to={`/student/events/${reg.eventId}`}>
                  View
                </Link>
              </article>
            ))
          ) : (
            <EmptyState
              description="Register for upcoming campus events to view your Event Pass and attendance history here."
              icon="calendar"
              title="No activities registered yet"
            >
              <Link className="button button-primary button-sm" to="/student/events">
                Browse Campus Events
              </Link>
            </EmptyState>
          )}
        </Card>

        <Card className="adviser-panel">
          <div className="adviser-panel-heading">
            <div>
              <h2>Upcoming Campus Events</h2>
              <p>Published campus activities open for student participation.</p>
            </div>
            <Link to="/student/events">
              Explore all <Icon name="arrow-right" size={12} />
            </Link>
          </div>
          {events.length > 0 ? (
            events.slice(0, 5).map((event) => (
              <article className="adviser-list-row" key={event.id}>
                <div>
                  <strong>{event.title}</strong>
                  <span>{event.organizationName || 'Campus Event'}</span>
                  <small>{[event.date, event.venue || event.location].filter(Boolean).join(' · ')}</small>
                </div>
                <Badge tone="success">{event.status}</Badge>
                <Link className="button button-secondary" to={`/student/events/${event.id}`}>
                  View
                </Link>
              </article>
            ))
          ) : (
            <EmptyState
              description="Check back later for newly published university and organization activities."
              icon="calendar"
              title="No open campus events right now"
            />
          )}
        </Card>

        <Card className="adviser-panel">
          <div className="adviser-panel-heading">
            <div>
              <h2>Student Profile &amp; Verification</h2>
              <p>Verified WMSU student credentials on file.</p>
            </div>
            <Link to="/student/profile">
              Manage profile <Icon name="arrow-right" size={12} />
            </Link>
          </div>
          <UserProfileBanner
            activePortalRole="Student"
            compact
            user={currentUser}
          />
          {profileRows.map((row) => (
            <article className="adviser-list-row" key={row.label}>
              <div style={{ minWidth: 0 }}>
                <small>{row.label}</small>
                <strong className="text-wrap-anywhere">{row.value}</strong>
              </div>
            </article>
          ))}
          {(currentUser?.dbUserId || currentUser?.id) && (
            <div style={{ marginTop: '12px' }}>
              <CorDocumentPreview
                compact
                endpoint={`/api/users/${currentUser.dbUserId || currentUser.id}/cor`}
                fileName={currentUser?.corFileName || 'COR-document'}
                hasCor={Boolean(currentUser?.hasCor || currentUser?.corFileName)}
                studentName={formatDisplayName(currentUser) || 'Student'}
              />
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
