/**
 * Organization Officer Dashboard Page (`/officer/dashboard`)
 *
 * Displays organization workspace metrics, pending membership applications,
 * event proposal statuses, and quick actions for the active officer organization.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import Modal from '../components/ui/Modal.jsx'
import ProfileCover from '../components/layout/ProfileCover.jsx'
import ChangePasswordModal from '../components/auth/ChangePasswordModal.jsx'
import { UserProfileBanner } from '../components/ui/UserAvatar.jsx'
import Icon from '../components/ui/Icon.jsx'
import { undoAction, useToast } from '../components/ui/useToast.js'
import { officerEventStatuses } from '../data/navigation.js'
import { formatDisplayName, formatGreetingName, getTimeGreeting, getUserInitials } from '../data/displayName.js'
import { canAccessOfficerRoute, getOfficerPermissions } from '../data/officerPermissions.js'
import { getMembershipTypeMeta } from '../data/organizationTypes.js'
import { hasStudentAccess, resolveActiveOrganization } from '../data/orgWorkspace.js'
import { useAuth } from '../context/useAuth.js'

const metricItems = [
  { key: 'members', label: 'Active Members & Officers', tone: 'crimson' },
  { key: 'requests', label: 'Pending Applications', tone: 'blue' },
  { key: 'events', label: 'Upcoming Events', tone: 'gold' },
  { key: 'submissions', label: 'Pending Submissions', tone: 'green' },
]

function useCountUp(values) {
  const hasAnimated = useRef(false)
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [counts, setCounts] = useState(() => (
    reducedMotion
      ? values
      : values.map(() => 0)
  ))

  useEffect(() => {
    if (reducedMotion) {
      hasAnimated.current = true
      return undefined
    }

    if (hasAnimated.current) {
      setCounts(values)
      return undefined
    }

    let frameId
    const start = performance.now()
    const duration = 850
    function tick(now) {
      const progress = Math.min((now - start) / duration, 1)
      const eased = 1 - ((1 - progress) ** 3)
      setCounts(values.map((value) => Math.round(value * eased)))
      if (progress < 1) frameId = requestAnimationFrame(tick)
      else hasAnimated.current = true
    }
    frameId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frameId)
  }, [reducedMotion, values])

  return reducedMotion ? values : counts
}

export default function OfficerDashboardPage() {
  const {
    adminOrganizations = [],
    adviserDocuments = [],
    approveOfficerMembershipRequest = async () => ({ ok: false }),
    captureUndo = () => () => {},
    changeOwnPassword,
    officerEvents = [],
    officerMemberCount = 0,
    officerMembers = [],
    officerMembershipRequests = [],
    officerNotifications = [],
    officerPermissions: contextPermissions,
    rbacByOrganization,
    rejectOfficerMembershipRequest = async () => false,
    currentUser,
  } = useOutletContext() || {}
  const organization = resolveActiveOrganization(adminOrganizations, currentUser)
  const officerPermissions =
    contextPermissions ||
    getOfficerPermissions(currentUser, organization?.id, officerMembers, rbacByOrganization)
  const { can, assignableRoles } = officerPermissions
  const { showToast } = useToast()
  const { setActiveRole } = useAuth()
  const navigate = useNavigate()
  const canOpenStudentSide = hasStudentAccess(currentUser)
  const [selectedRequest, setSelectedRequest] = useState(null)
  const [requestToApprove, setRequestToApprove] = useState(null)
  const [approvePosition, setApprovePosition] = useState('OTHER_OFFICER')
  const [requestToReject, setRequestToReject] = useState(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [passwordModalOpen, setPasswordModalOpen] = useState(false)

  const orgEvents = useMemo(
    () => officerEvents.filter((e) => !organization || String(e.organizationId) === String(organization.id)),
    [officerEvents, organization]
  )
  const orgRequests = useMemo(
    () => officerMembershipRequests.filter((r) => !organization || String(r.organizationId) === String(organization.id)),
    [officerMembershipRequests, organization]
  )
  const orgDocuments = useMemo(
    () => adviserDocuments.filter((d) => !organization || String(d.organizationId) === String(organization.id)),
    [adviserDocuments, organization]
  )

  const pendingRequests = orgRequests.filter((request) => request.status === 'PENDING')
  const upcomingEventsCount = orgEvents.filter((e) => ['APPROVED', 'PUBLISHED', 'ONGOING'].includes(e.status)).length
  const pendingSubmissionsCount =
    orgEvents.filter((e) => ['SUBMITTED', 'PENDING', 'UNDER_REVIEW'].includes(e.status)).length +
    orgDocuments.filter((d) => d.status === 'PENDING').length

  const metricValues = useMemo(
    () => [officerMemberCount, pendingRequests.length, upcomingEventsCount, pendingSubmissionsCount],
    [officerMemberCount, pendingRequests.length, upcomingEventsCount, pendingSubmissionsCount]
  )
  const counts = useCountUp(metricValues)
  const officerAssignableRoles = assignableRoles.filter((r) => r.code !== 'MEMBER')
  const orgTypeMeta = getMembershipTypeMeta(organization?.membershipType)
  const recentActivity = officerNotifications.slice(0, 5).map((notification) => ({
    id: notification.id,
    message: notification.message,
    time: notification.createdAt,
  }))

  async function approve() {
    if (!requestToApprove) return
    const request = requestToApprove
    const isMemberApp = request.applicationType !== 'OFFICER'
    const undo = captureUndo()
    const res = await approveOfficerMembershipRequest(
      request.id,
      isMemberApp ? 'MEMBER' : approvePosition
    )
    const ok = typeof res === 'object' ? Boolean(res?.ok) : Boolean(res)
    if (!ok) {
      showToast(res?.error || 'Unable to approve application.', 'error')
      return
    }
    showToast(
      isMemberApp
        ? `${formatDisplayName(request)} is now an active Regular Member.`
        : `${formatDisplayName(request)} is now an active officer.`,
      'success',
      undoAction(undo)
    )
    setRequestToApprove(null)
    setApprovePosition('OTHER_OFFICER')
  }

  async function reject() {
    if (!requestToReject) return
    const undo = captureUndo()
    const rejected = await rejectOfficerMembershipRequest(requestToReject.id, rejectionReason)
    if (rejected) showToast(`${formatDisplayName(requestToReject)}'s application was rejected.`, 'success', undoAction(undo))
    setRequestToReject(null)
    setRejectionReason('')
  }

  const quickActions = [
    (can.manageOfficerHierarchy || can.manageRolePermissions) && { to: '/officer/members', icon: 'members', label: can.manageRolePermissions ? 'Officers & RBAC' : 'Manage Hierarchy' },
    canAccessOfficerRoute(officerPermissions, 'settings') && { to: '/officer/settings', icon: 'settings', label: 'Org Settings & Governance' },
    can.reviewApplications && { to: '/officer/membership-requests', icon: 'requests', label: 'Review Applications' },
    can.accessEventForm && {
      to: '/officer/events/create',
      icon: 'event',
      label: can.submitEvents ? 'Create Event' : 'Draft Event Proposal',
    },
    can.editEventBudget && !can.accessEventForm && { to: '/officer/events', icon: 'event', label: 'Review Event Budgets' },
    can.uploadAnyDocuments && {
      to: '/officer/documents',
      icon: 'document',
      label: can.uploadFinancialDocs && !can.uploadSecretariatDocs ? 'Upload Financial Doc' : 'Upload Document',
    },
    (can.manageAttendanceSession || can.recordAttendance || can.exportAttendance) && {
      to: '/officer/attendance',
      icon: 'check-circle',
      label: can.manageAttendanceSession ? 'Attendance Station' : can.recordAttendance ? 'Check-In Desk' : 'Audit Attendance CSV',
    },
    can.submitReports && { to: '/officer/reports', icon: 'reports', label: 'Submit Audit Report' },
    can.manageAnnouncements && { to: '/officer/announcements', icon: 'announcement', label: 'Post Announcement' },
  ].filter(Boolean)

  if (quickActions.length === 0) {
    quickActions.push({ to: '/officer/organization', icon: 'organization', label: 'Organization Profile' })
  }

  return (
    <div className="officer-dashboard fb-page">
      <ProfileCover
        actions={(
          <>
            <Link
              className="button button-primary"
              to={canAccessOfficerRoute(officerPermissions, 'settings') ? '/officer/settings' : '/officer/organization'}
            >
              {canAccessOfficerRoute(officerPermissions, 'settings') ? 'Manage Organization' : 'Organization Profile'}
            </Link>
            {can.accessEventForm && (
              <Link className="button button-secondary" to="/officer/events/create">
                ＋ {can.submitEvents ? 'Create Event' : 'Draft Event'}
              </Link>
            )}
            {!can.accessEventForm && can.manageAnnouncements && (
              <Link className="button button-secondary" to="/officer/announcements">＋ Post Announcement</Link>
            )}
            {!can.accessEventForm && !can.manageAnnouncements && can.uploadAnyDocuments && (
              <Link className="button button-secondary" to="/officer/documents">
                ＋ {can.uploadFinancialDocs && !can.uploadSecretariatDocs ? 'Upload Financial Statement' : 'Upload Document'}
              </Link>
            )}
            {!can.accessEventForm && !can.manageAnnouncements && !can.uploadAnyDocuments && can.submitReports && (
              <Link className="button button-secondary" to="/officer/reports">＋ Submit Report</Link>
            )}
          </>
        )}
        avatarText={organization?.acronym ?? 'ORG'}
        badges={(
          <>
            <Badge tone="crimson">{officerPermissions.displayTitle}</Badge>
            <Badge tone={officerPermissions.isAdminOverride ? 'info' : 'neutral'}>{officerPermissions.tierLabel}</Badge>
            <Badge tone={orgTypeMeta.tone}>{orgTypeMeta.label}</Badge>
          </>
        )}
        eyebrow={`${getTimeGreeting()}, ${formatGreetingName(currentUser)}!`}
        label="Your organization"
        logo={organization?.logo}
        showCover={false}
        subtitle={`${officerPermissions.domain} · ${officerPermissions.committee}`}
        title={organization?.name ?? 'Your Organization'}
      />

      <div className="fb-body">
        <aside aria-label="Organization overview" className="fb-side">
          <Card className="fb-card">
            <div className="fb-card-heading"><h2>Overview</h2></div>
            <section aria-label="Organization overview metrics" className="fb-metrics">
              {metricItems.map((metric, index) => (
                <div className={`fb-metric fb-metric-${metric.tone}`} key={metric.key}>
                  <span aria-hidden="true" className="fb-metric-icon">
                    <Icon name={metric.key} size={18} />
                  </span>
                  <div>
                    <strong className="stat-value">{counts[index]}</strong>
                    <span className="stat-label">{metric.label}</span>
                  </div>
                </div>
              ))}
            </section>
          </Card>

          <Card className="fb-card officer-authority-card">
            <div className="fb-card-heading">
              <div>
                <span className="officer-panel-eyebrow">OFFICER PROFILE &amp; AUTHORITY</span>
                <h2>{officerPermissions.displayTitle}</h2>
              </div>
              <Badge tone={officerPermissions.isAdminOverride ? 'info' : 'crimson'}>
                {officerPermissions.isAdminOverride ? 'Override' : `Rank ${officerPermissions.rank}`}
              </Badge>
            </div>
            <UserProfileBanner
              activePortalRole="Organization Officer"
              compact
              officerPositionLabel={officerPermissions.shortLabel}
              user={currentUser}
            />
            <p className="officer-authority-summary" style={{ marginTop: '12px' }}>{officerPermissions.summary}</p>
            <ul className="officer-authority-list">
              {officerPermissions.grantedLabels.map((item) => (
                <li key={item}>
                  <Icon name="check" size={13} strokeWidth={2.5} />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginTop: '8px' }}>
              {canAccessOfficerRoute(officerPermissions, 'members') && (
                <Link className="officer-org-text-link" to="/officer/members">
                  {can.manageRolePermissions ? 'Manage Officers & Permissions' : 'View Officers & Members'} <Icon name="arrow-right" size={13} />
                </Link>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {canOpenStudentSide && (
                  <Button
                    onClick={() => {
                      setActiveRole('STUDENT')
                      navigate('/student/profile')
                    }}
                    size="sm"
                    type="button"
                    variant="secondary"
                  >
                    Student Profile
                  </Button>
                )}
                <Button onClick={() => setPasswordModalOpen(true)} size="sm" type="button" variant="secondary">
                  Change Password
                </Button>
              </div>
            </div>
          </Card>
        </aside>

        <div className="fb-feed">
          <Card className="fb-card fb-composer">
            <div className="fb-composer-row">
              <span aria-hidden="true" className="fb-mini-avatar">
                {organization?.logo ? (
                  <img alt="" className="fb-mini-avatar-img" src={organization.logo} />
                ) : (
                  (organization?.acronym ?? 'ORG').slice(0, 4)
                )}
              </span>
              <Link className="fb-composer-input" to={quickActions[0]?.to || '/officer/organization'}>
                Quick actions authorized for {officerPermissions.displayTitle}
              </Link>
            </div>
            <div
              aria-label="Quick actions"
              className={`fb-composer-actions${quickActions.length >= 4 ? ' fb-composer-actions-4' : ''}`}
            >
              {quickActions.slice(0, 4).map((action) => (
                <Link key={action.label} to={action.to}>
                  <Icon name={action.icon} size={16} /> {action.label}
                </Link>
              ))}
            </div>
          </Card>

          {can.reviewApplications && (
          <Card className="fb-card officer-requests-panel">
            <div className="fb-card-heading">
              <div>
                <span className="officer-panel-eyebrow">MEMBERSHIP &amp; OFFICER APPLICATIONS</span>
                <h2>Recent Applications</h2>
              </div>
              <div className="officer-panel-heading-actions">
                <Badge tone={pendingRequests.length ? 'warning' : 'success'}>
                  {pendingRequests.length} awaiting review
                </Badge>
                <Link to="/officer/membership-requests">View all <Icon name="arrow-right" size={13} /></Link>
              </div>
            </div>
            <div className="officer-request-list">
              {pendingRequests.slice(0, 4).map((request) => (
                <article className="officer-request-row" key={request.id}>
                  <div className="officer-request-main">
                    <div className="officer-person-avatar" aria-hidden="true">
                      {getUserInitials(request, 'S')}
                    </div>
                    <div className="officer-person-copy">
                      <strong>
                        {formatDisplayName(request)}{' '}
                        <Badge tone={request.applicationType === 'OFFICER' ? 'crimson' : 'info'}>
                          {request.applicationType === 'OFFICER' ? request.desiredRole : 'Regular Member'}
                        </Badge>
                      </strong>
                      <span>
                        <span>{request.program}</span>
                        <span className="officer-person-applied">Applied: {request.applicationDate}</span>
                      </span>
                    </div>
                  </div>
                  <div className="officer-request-actions-wrap">
                    <Badge tone="warning">Pending</Badge>
                    <div className="officer-request-actions">
                      <Button
                        onClick={() => {
                          setRequestToApprove(request)
                          setApprovePosition(
                            request.applicationType === 'OFFICER'
                              ? (officerAssignableRoles.find((r) => r.code === request.desiredPosition)?.code || officerAssignableRoles[0]?.code || 'OTHER_OFFICER')
                              : 'MEMBER'
                          )
                        }}
                        variant="primary"
                      >
                        Approve
                      </Button>
                      <Button onClick={() => { setRequestToReject(request); setRejectionReason('') }} variant="secondary">Reject</Button>
                      <Button aria-label={`View ${formatDisplayName(request)}'s application`} onClick={() => setSelectedRequest(request)} variant="secondary">View</Button>
                    </div>
                  </div>
                </article>
              ))}
              {pendingRequests.length === 0 && (
                <p className="officer-inline-empty">All membership and officer applications have been reviewed.</p>
              )}
            </div>
          </Card>
          )}

          <Card className="fb-card officer-events-panel">
            <div className="fb-card-heading">
              <div>
                <span className="officer-panel-eyebrow">ACTIVITIES</span>
                <h2>Recent Events</h2>
              </div>
              {canAccessOfficerRoute(officerPermissions, 'events') && (
                <Link className="officer-org-text-link" to="/officer/events">View events <Icon name="arrow-right" size={13} /></Link>
              )}
            </div>
            <div className="officer-event-list">
              {orgEvents.slice(0, 3).map((event) => (
                <article className="officer-event-row" key={event.id}>
                  <span aria-hidden="true" className="officer-event-icon">
                    <Icon name="event" size={18} />
                  </span>
                  <div className="officer-event-copy">
                    <strong>{event.title}</strong>
                    <span>{event.date} <i aria-hidden="true">·</i> {(event.registrations ?? 0) === 1 ? '1 registration' : `${event.registrations ?? 0} registrations`}</span>
                  </div>
                  <Badge tone={officerEventStatuses[event.status]?.tone ?? 'neutral'}>
                    {officerEventStatuses[event.status]?.label ?? event.status}
                  </Badge>
                </article>
              ))}
              {orgEvents.length === 0 && (
                <p className="officer-inline-empty">No events have been created yet.</p>
              )}
            </div>
            <div className="officer-panel-actions">
              {can.accessEventForm && (
                <Link className="button button-primary" to="/officer/events/create">
                  {can.submitEvents ? 'Create Event' : 'Draft Event'}
                </Link>
              )}
              {canAccessOfficerRoute(officerPermissions, 'events') && (
                <Link className="button button-secondary" to="/officer/events">View Events</Link>
              )}
            </div>
          </Card>

          <Card className="fb-card">
            <div className="fb-card-heading">
              <div>
                <span className="officer-panel-eyebrow">ORGANIZATION LOG</span>
                <h2>Recent Activity</h2>
              </div>
              {canAccessOfficerRoute(officerPermissions, 'reports') && (
                <Link className="officer-org-text-link" to="/officer/reports">View reports <Icon name="arrow-right" size={13} /></Link>
              )}
            </div>
            {recentActivity.length ? (
              <ol className="officer-activity-list">
                {recentActivity.map((activity) => (
                  <li key={activity.id}>
                    <span aria-hidden="true" />
                    <div><p>{activity.message}</p><time>{activity.time}</time></div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="officer-inline-empty">No activity logs recorded yet.</p>
            )}
          </Card>
        </div>
      </div>

      <Modal onClose={() => setSelectedRequest(null)} open={Boolean(selectedRequest)} size="md" title="Officer Application" tone="info">
        {selectedRequest && (
          <div className="officer-request-detail">
            <p><strong>{formatDisplayName(selectedRequest)}</strong></p>
            <p>Student ID: {selectedRequest.studentId}</p>
            <p>Program: {selectedRequest.program}</p>
            <p>Applied: {selectedRequest.applicationDate}</p>
            <p>{selectedRequest.message}</p>
            <Badge tone="warning">Pending review</Badge>
          </div>
        )}
        <div className="officer-modal-actions"><Button onClick={() => setSelectedRequest(null)} variant="secondary">Close</Button></div>
      </Modal>

      <Modal
        onClose={() => { setRequestToApprove(null); setApprovePosition('OTHER_OFFICER') }}
        open={Boolean(requestToApprove)}
        size="sm"
        title={requestToApprove?.applicationType === 'OFFICER' ? 'Approve Officer Application?' : 'Approve Regular Member Application?'}
        tone="success"
      >
        {requestToApprove?.applicationType !== 'OFFICER' ? (
          <p>
            <strong>{requestToApprove && formatDisplayName(requestToApprove)}</strong> will be approved as an active{' '}
            <b>Regular Member</b> of {organization?.name ?? 'this organization'} (non-officer student membership).
          </p>
        ) : (
          <>
            <p>{requestToApprove && formatDisplayName(requestToApprove)} will become an active officer of {organization?.name ?? 'this organization'}.</p>
            <label className="officer-modal-field">
              <span>Assign Officer Position (Ranks 1–7)</span>
              <select
                className="input"
                onChange={(event) => setApprovePosition(event.target.value)}
                value={approvePosition}
              >
                {officerAssignableRoles.map((role) => (
                  <option key={role.code} value={role.code}>
                    Rank {role.rank}: {role.title}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <div className="officer-modal-actions">
          <Button onClick={() => { setRequestToApprove(null); setApprovePosition('OTHER_OFFICER') }} variant="secondary">Cancel</Button>
          <Button onClick={approve} variant="primary">
            {requestToApprove?.applicationType === 'OFFICER' ? 'Approve Officer' : 'Approve as Regular Member'}
          </Button>
        </div>
      </Modal>

      <Modal onClose={() => { setRequestToReject(null); setRejectionReason('') }} open={Boolean(requestToReject)} size="sm" title="Reject Application?" tone="danger">
        <p>Reject {requestToReject && formatDisplayName(requestToReject)}&apos;s application to {organization?.name ?? 'this organization'}?</p>
        <label className="officer-modal-field">
          <span>Optional reason</span>
          <textarea className="input" onChange={(event) => setRejectionReason(event.target.value)} placeholder="Please provide a reason for rejection." rows="3" value={rejectionReason} />
        </label>
        <div className="officer-modal-actions">
          <Button onClick={() => { setRequestToReject(null); setRejectionReason('') }} variant="secondary">Cancel</Button>
          <Button onClick={reject} variant="primary">Reject Application</Button>
        </div>
      </Modal>

      <ChangePasswordModal
        onClose={() => setPasswordModalOpen(false)}
        onSubmit={async (payload) => {
          const res = await changeOwnPassword?.(payload)
          if (res?.ok) {
            showToast(res.message || 'Account password updated.', 'success')
          }
          return res
        }}
        open={passwordModalOpen}
        userEmail={currentUser?.email || ''}
      />
    </div>
  )
}
