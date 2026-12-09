import { Link, useOutletContext } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import { useAuth } from '../context/useAuth.js'
import { formatDisplayName } from '../data/displayName.js'

export default function StudentDashboardPage() {
  const { currentUser } = useAuth()
  const outletCtx = useOutletContext() || {}
  const events = (outletCtx.officerEvents || []).filter(
    (e) => e.status === 'PUBLISHED' || e.status === 'APPROVED',
  )
  const registrations = (outletCtx.studentRegistrations || []).filter(
    (r) =>
      String(r.userId) === String(currentUser?.id) ||
      (currentUser?.studentNumber && String(r.studentId) === String(currentUser.studentNumber)),
  )
  const activeOrgs = (outletCtx.adminOrganizations || []).filter((o) => o.status === 'ACTIVE')

  return (
    <div className="portal-page-stack">
      <PageHeader
        actions={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <Link className="button button-secondary" to="/organizations">
              Browse Organizations
            </Link>
            <Link className="button button-primary" to="/events">
              Explore Events
            </Link>
          </div>
        }
        breadcrumbs={[{ label: 'Student Dashboard' }]}
        description="Your verified student account, event registrations, and accredited campus organizations."
        title={`Welcome, ${formatDisplayName(currentUser) || 'Student'}`}
      >
        <div className="kpi-grid">
          <div className="kpi-tile">
            <span>Account Role</span>
            <strong>Student</strong>
            <small><Badge tone="success">COR Verified</Badge></small>
          </div>
          <div className="kpi-tile">
            <span>Student ID</span>
            <strong className="tabular-nums">{currentUser?.studentNumber || '—'}</strong>
            <small>{currentUser?.yearLevel || 'Enrolled'}</small>
          </div>
          <div className="kpi-tile">
            <span>Registered Events</span>
            <strong className="tabular-nums">{registrations.length}</strong>
            <small>{events.length} open campus events</small>
          </div>
          <div className="kpi-tile">
            <span>Accredited Orgs</span>
            <strong className="tabular-nums">{activeOrgs.length}</strong>
            <small>{currentUser?.program || 'WMSU'}</small>
          </div>
        </div>
      </PageHeader>

      <div className="dashboard-two-column">
        <Card className="dashboard-panel">
          <div className="dashboard-panel-header">
            <h2>Student Profile &amp; Verification</h2>
            <Badge tone="success">ACTIVE</Badge>
          </div>
          <dl className="detail-list">
            <div>
              <dt>Full Name</dt>
              <dd>{formatDisplayName(currentUser)}</dd>
            </div>
            <div>
              <dt>WMSU Email</dt>
              <dd className="text-wrap-anywhere">{currentUser?.email}</dd>
            </div>
            <div>
              <dt>Student Number</dt>
              <dd className="tabular-nums">{currentUser?.studentNumber || '—'}</dd>
            </div>
            <div>
              <dt>Program &amp; Year</dt>
              <dd>{[currentUser?.program, currentUser?.yearLevel].filter(Boolean).join(' · ') || '—'}</dd>
            </div>
            <div>
              <dt>COR on File</dt>
              <dd className="text-wrap-anywhere">{currentUser?.corFileName || 'Verified'}</dd>
            </div>
          </dl>
        </Card>

        <Card className="dashboard-panel">
          <div className="dashboard-panel-header">
            <h2>My Event Registrations</h2>
            <Link className="button button-secondary button-sm" to="/events">
              View All Events
            </Link>
          </div>
          {registrations.length > 0 ? (
            <div className="dashboard-list">
              {registrations.slice(0, 5).map((reg) => (
                <Link className="dashboard-list-item" key={reg.id} to={`/events/${reg.eventId}`}>
                  <div>
                    <strong>{reg.eventTitle || `Event #${reg.eventId}`}</strong>
                    <small>{reg.organizationName || 'Campus Event'}</small>
                  </div>
                  <Badge tone={reg.attendanceStatus === 'ATTENDED' ? 'success' : 'info'}>
                    {reg.attendanceStatus === 'ATTENDED' ? 'Attended' : reg.status}
                  </Badge>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              description="Register for upcoming campus events to view your Event Pass and check-in status here."
              icon="calendar"
              title="No event registrations yet"
            >
              <Link className="button button-primary button-sm" to="/events">
                Browse Campus Events
              </Link>
            </EmptyState>
          )}
        </Card>
      </div>
    </div>
  )
}
