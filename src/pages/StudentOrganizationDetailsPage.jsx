import { useState } from 'react'
import { Link, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import Breadcrumb from '../components/ui/Breadcrumb.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Modal from '../components/ui/Modal.jsx'
import ProfileCover from '../components/layout/ProfileCover.jsx'
import { useToast } from '../components/ui/useToast.js'
import Icon from '../components/ui/Icon.jsx'
import { usePortalData } from '../context/usePortalData.js'
import { useAuth } from '../context/useAuth.js'
import { getOrganizationEvents, studentOrganizations } from '../data/studentEvents.js'
import {
  OFFICER_ROLES_ONLY,
  ORGANIZATION_COMMITTEES,
  getHierarchyEntry,
  readFileAsDataUrl,
} from '../data/officerHierarchy.js'
import {
  checkStudentPrivateEligibility,
  getMembershipTypeMeta,
  getPrivateAccessModeMeta,
} from '../data/organizationTypes.js'
import { downloadFileFromEndpoint, validateUploadFile } from '../data/fileDownload.js'
import { getUserInitials } from '../data/displayName.js'

const statusLabels = {
  NOT_MEMBER: 'NOT ENROLLED',
  PENDING: 'PENDING REVIEW',
  ACTIVE_MEMBER: 'ACTIVE MEMBER',
  ACTIVE_OFFICER: 'ACTIVE OFFICER',
  REJECTED: 'APPLICATION REJECTED',
  SUSPENDED: 'SUSPENDED',
  INACTIVE: 'INACTIVE',
}

function MembershipBadge({ status, isOfficer = false }) {
  const displayKey = status === 'ACTIVE' ? (isOfficer ? 'ACTIVE_OFFICER' : 'ACTIVE_MEMBER') : status
  const tone = status === 'ACTIVE' ? 'success'
    : status === 'PENDING' ? 'warning'
      : status === 'REJECTED' || status === 'SUSPENDED' ? 'danger'
        : 'neutral'

  return (
    <Badge className={`membership-status membership-status-${status.toLowerCase()}`} tone={tone}>
      {statusLabels[displayKey] ?? displayKey}
    </Badge>
  )
}

function getInitials(name = '') {
  return getUserInitials(name, 'O')
}

function parseEventDate(dateStr = '') {
  const parsed = dateStr ? new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`) : null
  if (parsed && !Number.isNaN(parsed.getTime())) {
    return {
      month: parsed.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
      day: String(parsed.getDate()),
    }
  }
  const parts = dateStr.split(' ')
  if (parts.length >= 2) {
    const month = parts[0].slice(0, 3).toUpperCase()
    const day = parts[1].replace(',', '')
    return { month, day }
  }
  return { month: 'EVT', day: '•' }
}

export default function StudentOrganizationDetailsPage() {
  const { id } = useParams()
  const { pathname } = useLocation()
  const isStudentPortal = pathname.startsWith('/student')
  const homePath = isStudentPortal ? '/student/dashboard' : '/'
  const orgsBasePath = isStudentPortal ? '/student/organizations' : '/organizations'
  const eventsBasePath = isStudentPortal ? '/student/events' : '/events'
  const outletCtx = useOutletContext() || {}
  const portalData = usePortalData()
  const { currentUser, setActiveRole } = useAuth()
  const navigate = useNavigate()
  const { showToast } = useToast()

  const adminOrganizations = outletCtx.adminOrganizations || portalData?.adminOrganizations || []
  const contextStudentOrganizations = outletCtx.studentOrganizations || portalData?.studentOrganizations || []
  const officerEvents = outletCtx.officerEvents || portalData?.officerEvents || []
  const officerAnnouncements = outletCtx.officerAnnouncements || portalData?.officerAnnouncements || []
  const adviserDocuments = outletCtx.adviserDocuments || portalData?.adviserDocuments || []
  const getMembershipForOrganization = outletCtx.getMembershipForOrganization || portalData?.getMembershipForOrganization
  const getLatestApplicationForOrganization =
    outletCtx.getLatestApplicationForOrganization || portalData?.getLatestApplicationForOrganization
  const submitMembershipApplication = outletCtx.submitMembershipApplication || portalData?.submitMembershipApplication
  const cancelMembershipApplication = outletCtx.cancelMembershipApplication || portalData?.cancelMembershipApplication

  const [activeTab, setActiveTab] = useState('overview')
  const [applicationOpen, setApplicationOpen] = useState(false)
  const [desiredRole, setDesiredRole] = useState('OTHER_OFFICER')
  const [desiredCommittee, setDesiredCommittee] = useState('Programs & Events Committee')
  const [applicationMessage, setApplicationMessage] = useState('')
  const [accessCodeInput, setAccessCodeInput] = useState('')
  const [corUpload, setCorUpload] = useState({
    corFileName: currentUser?.corFileName || '',
    corFileData: null,
  })
  const [submitting, setSubmitting] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [selectedDoc, setSelectedDoc] = useState(null)

  const managedOrganization = adminOrganizations.find((item) => String(item.id) === String(id))
    ?? contextStudentOrganizations.find((item) => String(item.id) === String(id))
  const organization = managedOrganization
    ? managedOrganization.status === 'ACTIVE' ? managedOrganization : null
    : studentOrganizations.find((item) => String(item.id) === String(id))
  const membership = getMembershipForOrganization ? getMembershipForOrganization(id) : null
  const latestApp = getLatestApplicationForOrganization ? getLatestApplicationForOrganization(id) : null
  const isOfficerInOrg = Boolean(membership?.status === 'ACTIVE' && (membership?.isOfficer || (membership?.rawPosition && membership.rawPosition !== 'MEMBER')))
  const status = membership?.status ?? (latestApp?.status === 'REJECTED' ? 'REJECTED' : 'NOT_MEMBER')

  if (!organization && portalData?.loading) {
    return (
      <div aria-busy="true" aria-label="Loading organization details" className="student-page" role="status">
        <div style={{ display: 'grid', gap: '16px', padding: '16px 0' }}>
          <div className="skeleton-card" style={{ minHeight: '180px' }} />
          <div className="skeleton-line" style={{ width: '280px', height: '22px' }} />
          <div className="skeleton-card" style={{ minHeight: '240px' }} />
        </div>
      </div>
    )
  }

  if (!organization) {
    return (
      <div className="student-page">
        <Breadcrumb
          items={[
            { label: isStudentPortal ? 'Student Dashboard' : 'Home', to: homePath },
            { label: 'Organizations Directory', to: orgsBasePath },
            { label: 'Organization Not Found' },
          ]}
          standalone
        />
        <Card className="organization-not-found" style={{ marginTop: '20px' }}>
          <h2>Organization Not Found</h2>
          <p>We could not find that organization in the current directory.</p>
          <Link className="button button-primary" to={orgsBasePath}>Browse All Organizations</Link>
        </Card>
      </div>
    )
  }

  const events = getOrganizationEvents(organization, officerEvents)
  const visibleOfficers = (organization.officers ?? []).map((o) => ({
    name: o.name,
    position: o.role || o.position,
    committee: o.committee || getHierarchyEntry(o.rawPosition || o.position).defaultCommittee,
    tierLabel: getHierarchyEntry(o.rawPosition || o.position).tierLabel,
  }))
  const approvedDocsFromContext = adviserDocuments.filter(
    (d) => String(d.organizationId) === String(organization.id) && d.status === 'APPROVED'
  )
  const orgDocuments = organization.publicDocuments?.length
    ? organization.publicDocuments
    : approvedDocsFromContext.length
      ? approvedDocsFromContext
      : (organization.documents || []).map((title, idx) => ({ id: `doc-${idx}`, title, type: 'Public Document' }))

  const orgAnnouncementsList = (organization.announcements && organization.announcements.length > 0)
    ? organization.announcements
    : officerAnnouncements.filter((a) => String(a.organizationId) === String(organization.id))
  const publishedAnnouncements = orgAnnouncementsList.filter((announcement) => (
    !announcement.status || announcement.status === 'PUBLISHED'
  ))
  const orgMembershipType = String(organization.membershipType || 'WIDE').toUpperCase()
  const orgTypeMeta = getMembershipTypeMeta(orgMembershipType)
  const privateModeMeta = getPrivateAccessModeMeta(organization.privateAccessMode)
  const privateEligibility = orgMembershipType === 'PRIVATE' && organization.privateAccessMode === 'ELIGIBLE_ONLY'
    ? checkStudentPrivateEligibility(currentUser, organization)
    : { eligible: true, reason: '' }

  const isStudentAccount = Boolean(
    currentUser && (currentUser.role === 'STUDENT' || currentUser.role === 'OFFICER' || currentUser.studentRecordId)
  )
  const isOfficerOnlyOrg = orgMembershipType === 'OFFICER_ONLY'
  const isPrivateInviteOnly = orgMembershipType === 'PRIVATE' && organization.privateAccessMode === 'INVITE_ONLY'
  const isPrivateIneligible = orgMembershipType === 'PRIVATE' && organization.privateAccessMode === 'ELIGIBLE_ONLY' && !privateEligibility.eligible
  const alreadyRegularMemberCanApplyOfficer = isOfficerOnlyOrg && status === 'ACTIVE' && !isOfficerInOrg
  const canApply =
    (status === 'NOT_MEMBER' || status === 'REJECTED' || status === 'INACTIVE' || alreadyRegularMemberCanApplyOfficer) &&
    !isPrivateInviteOnly &&
    !isPrivateIneligible
  const activeMembersCount = organization.activeMembers ?? organization.memberCount ?? 0

  const existingPresident = (organization.officers ?? []).find(
    (o) => o.rawPosition === 'PRESIDENT' || o.position === 'President' || o.role === 'President'
  )

  async function handleCorUpload(event) {
    const file = event.target.files?.[0]
    if (!file) return
    const validation = validateUploadFile(file)
    if (!validation.ok) {
      showToast(validation.error, 'error')
      event.target.value = ''
      return
    }
    try {
      const dataUrl = await readFileAsDataUrl(file)
      setCorUpload({
        corFileName: file.name,
        corFileData: dataUrl,
      })
    } catch {
      showToast('Unable to read selected COR file.', 'error')
    }
  }

  async function handleWithdrawApplication() {
    if (!membership?.applicationId || !cancelMembershipApplication) return
    setCancelling(true)
    const res = await cancelMembershipApplication(membership.applicationId)
    setCancelling(false)
    if (res?.ok) {
      showToast('Your pending application was withdrawn.', 'info')
    } else {
      showToast(res?.error || 'Unable to withdraw application.', 'error')
    }
  }

  async function confirmApplication(event) {
    event.preventDefault()
    if (!currentUser) {
      showToast('Please sign in with your verified student account before applying.', 'error')
      return
    }
    if (isOfficerOnlyOrg && desiredRole === 'PRESIDENT' && existingPresident) {
      showToast(`${organization.name} already has an active President (${existingPresident.name}).`, 'error')
      return
    }
    if (orgMembershipType === 'PRIVATE' && organization.privateAccessMode === 'ACCESS_CODE' && !accessCodeInput.trim()) {
      showToast('Enter the organization access code to apply.', 'error')
      return
    }

    setSubmitting(true)
    const result = await submitMembershipApplication(organization, {
      applicationType: isOfficerOnlyOrg ? 'OFFICER' : 'MEMBER',
      desiredPosition: isOfficerOnlyOrg ? desiredRole : 'MEMBER',
      desiredCommittee: isOfficerOnlyOrg ? desiredCommittee : null,
      accessCode: orgMembershipType === 'PRIVATE' && organization.privateAccessMode === 'ACCESS_CODE'
        ? accessCodeInput.trim()
        : undefined,
      message: applicationMessage.trim() || (
        isOfficerOnlyOrg
          ? `Applied for ${getHierarchyEntry(desiredRole).title} via UNIDOS Directory.`
          : 'Applied as Regular Member via UNIDOS Directory.'
      ),
      corFileName: corUpload.corFileName || currentUser?.corFileName || null,
      corFileData: corUpload.corFileData || null,
    })
    setSubmitting(false)
    if (result?.ok) {
      setApplicationOpen(false)
      setApplicationMessage('')
      setAccessCodeInput('')
      showToast(
        isOfficerOnlyOrg
          ? 'Officer position application submitted for review.'
          : 'Regular membership application submitted for review.',
        'success'
      )
    } else {
      showToast(result?.error || 'Unable to submit application.', 'error')
    }
  }

  const tabs = [
    { key: 'overview', label: 'Overview', active: activeTab === 'overview', onClick: () => setActiveTab('overview') },
    { key: 'about', label: 'About', active: activeTab === 'about', onClick: () => setActiveTab('about') },
    { key: 'announcements', label: 'Announcements', count: publishedAnnouncements.length, active: activeTab === 'announcements', onClick: () => setActiveTab('announcements') },
    { key: 'events', label: 'Events', count: events.length, active: activeTab === 'events', onClick: () => setActiveTab('events') },
    { key: 'officers', label: 'Officer Hierarchy', count: visibleOfficers.length, active: activeTab === 'officers', onClick: () => setActiveTab('officers') },
    { key: 'documents', label: 'Documents', count: orgDocuments.length, active: activeTab === 'documents', onClick: () => setActiveTab('documents') },
  ]

  const applyButtonLabel = isOfficerOnlyOrg
    ? (status === 'REJECTED' ? 'Reapply for Officer Position' : 'Apply for Officer Position')
    : orgMembershipType === 'PRIVATE' && organization.privateAccessMode === 'ACCESS_CODE'
      ? 'Apply with Access Code'
      : (status === 'REJECTED' ? 'Reapply as Member' : 'Apply as Member')

  const actionControls = (
    <div className="student-org-actions">
      {status === 'ACTIVE' && (
        <span className="student-member-badge-active">
          <Icon name="check" size={14} />{' '}
          {isOfficerInOrg ? `Active Officer (${membership?.position || 'Officer'})` : 'Active Regular Member'}
        </span>
      )}
      {isOfficerInOrg && (
        <Button
          onClick={() => {
            setActiveRole('OFFICER', organization.id)
            navigate('/officer/dashboard')
          }}
          size="sm"
          type="button"
          variant="secondary"
        >
          Open Officer Portal <Icon name="arrow-right" size={13} />
        </Button>
      )}
      {status === 'PENDING' && (
        <span className="student-member-badge-pending">
          <Icon name="clock" size={14} /> Application Pending
        </span>
      )}
      {status === 'SUSPENDED' && (
        <Badge tone="danger">Suspended</Badge>
      )}
      {!currentUser && !isPrivateInviteOnly && (
        <Link className="button button-primary" to="/login">
          Sign In to Apply
        </Link>
      )}
      {currentUser && isStudentAccount && canApply && (
        <Button
          className="button button-primary"
          onClick={() => setApplicationOpen(true)}
        >
          <Icon name="plus" size={14} /> {applyButtonLabel}
        </Button>
      )}
      {isPrivateInviteOnly && status !== 'ACTIVE' && (
        <Badge tone="warning">Private · Invite-Only</Badge>
      )}
      {isPrivateIneligible && currentUser && status !== 'ACTIVE' && (
        <Badge tone="warning">Eligibility Restricted</Badge>
      )}
    </div>
  )

  return (
    <div className="student-organization-details fb-page">
      <Breadcrumb
        items={[
          { label: isStudentPortal ? 'Student Dashboard' : 'Home', to: homePath },
          { label: 'Organizations Directory', to: orgsBasePath },
          { label: organization.name },
        ]}
        standalone
      />

      <ProfileCover
        actions={actionControls}
        avatarText={organization.acronym}
        badges={(
          <>
            {status !== 'NOT_MEMBER' && <MembershipBadge isOfficer={isOfficerInOrg} status={status} />}
            <Badge tone={orgTypeMeta.tone}>{orgTypeMeta.label}</Badge>
            <Badge tone="crimson">{organization.category}</Badge>
          </>
        )}
        eyebrow={`${organization.category} · ${organization.acronym}`}
        label="Organization Profile"
        logo={organization.logo}
        showCover={false}
        subtitle={
          <>
            {activeMembersCount} active members ({visibleOfficers.length} officers) <i aria-hidden="true">·</i> Faculty Adviser: <strong>{organization.adviser}</strong>
          </>
        }
        tabs={tabs}
        tabsLabel="Organization profile sections"
        title={organization.name}
      />

      <div className="fb-body">
        <aside aria-label="Organization Information" className="fb-side">
          <Card className="fb-card">
            <div className="fb-card-heading">
              <h2>About Organization</h2>
            </div>
            <p className="fb-intro-text">{organization.description}</p>
            <ul className="fb-intro-list">
              <li>
                <span aria-hidden="true"><Icon name="category" /></span>
                <div>Category: <strong>{organization.category}</strong></div>
              </li>
              <li>
                <span aria-hidden="true"><Icon name="shield" /></span>
                <div>
                  Organization Type: <strong>{orgTypeMeta.label}</strong>
                  {orgMembershipType === 'PRIVATE' && ` (${privateModeMeta.shortLabel})`}
                </div>
              </li>
              <li>
                <span aria-hidden="true"><Icon name="members" /></span>
                <div>Active Members: <strong>{activeMembersCount}</strong> ({visibleOfficers.length} officers)</div>
              </li>
              <li>
                <span aria-hidden="true"><Icon name="adviser" /></span>
                <div>Faculty Adviser: <strong>{organization.adviser}</strong></div>
              </li>
              <li>
                <span aria-hidden="true"><Icon name="tag" /></span>
                <div>Acronym: <strong>{organization.acronym}</strong></div>
              </li>
              <li>
                <span aria-hidden="true"><Icon name="organization" /></span>
                <div>
                  Membership Scope:{' '}
                  <strong>
                    {organization.scope === 'DEPARTMENT' && organization.department
                      ? `${organization.department}${organization.college ? ` (${organization.college})` : ''}`
                      : organization.scope === 'COLLEGE' && organization.college
                        ? organization.college
                        : 'University-Wide'}
                  </strong>
                </div>
              </li>
              <li>
                <span aria-hidden="true"><Icon name="shield" /></span>
                <div>
                  Eligibility:{' '}
                  <strong>
                    {organization.eligibleLevel === 'GRADUATE' ? 'Graduate' : 'Undergraduate'}
                    {organization.minYearLevel || organization.maxYearLevel
                      ? ` · Year ${organization.minYearLevel || 1}–${organization.maxYearLevel || 6}`
                      : ''}
                    {organization.eligibilityNotes ? ` · ${organization.eligibilityNotes}` : ''}
                  </strong>
                </div>
              </li>
            </ul>

            <div className="student-mission-vision-grid">
              <div className="student-mission-box">
                <span className="student-mv-label">Mission</span>
                <p className="student-mv-text">{organization.mission || organization.description}</p>
              </div>
              {organization.vision && (
                <div className="student-vision-box">
                  <span className="student-mv-label">Vision</span>
                  <p className="student-mv-text">{organization.vision}</p>
                </div>
              )}
            </div>
          </Card>

          <Card className="fb-card">
            <div className="fb-card-heading">
              <h2>Executive Hierarchy</h2>
              {visibleOfficers.length > 6 && (
                <button className="fb-link-button" onClick={() => setActiveTab('officers')} type="button">
                  See all ({visibleOfficers.length})
                </button>
              )}
            </div>
            {visibleOfficers.length ? (
              <div className="fb-officer-grid">
                {visibleOfficers.slice(0, 6).map((officer, index) => (
                  <div className="fb-officer-tile" key={`${officer.name}-${index}`}>
                    <span aria-hidden="true">{getInitials(officer.name)}</span>
                    <strong>{officer.name.split(',')[0]}</strong>
                    <small>{officer.position}</small>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No officers listed" />
            )}
          </Card>

          <Card className="fb-card">
            <div className="fb-card-heading">
              <h2>Public Documents</h2>
              {orgDocuments.length > 2 && (
                <button className="fb-link-button" onClick={() => setActiveTab('documents')} type="button">
                  See all
                </button>
              )}
            </div>
            {orgDocuments.length ? (
              <div className="student-documents-stack">
                {orgDocuments.map((doc) => (
                  <div className="student-doc-card" key={doc.id ?? doc.title ?? doc}>
                    <span aria-hidden="true" className="student-doc-icon"><Icon name="document" size={16} /></span>
                    <div className="student-doc-info">
                      <strong>{doc.title || doc}</strong>
                      <small>{doc.type || 'Public Document'} · {doc.submittedDate ? `Submitted ${doc.submittedDate}` : 'On File'}</small>
                    </div>
                    <button
                      className="student-doc-action"
                      onClick={() => setSelectedDoc(typeof doc === 'string' ? { title: doc } : doc)}
                      type="button"
                    >
                      View
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No public documents" />
            )}
          </Card>
        </aside>

        <div className="fb-feed">
          {status === 'PENDING' && (
            <div className="student-membership-callout status-pending">
              <div className="student-membership-callout-icon" aria-hidden="true">
                <Icon name="clock" size={20} />
              </div>
              <div className="student-membership-callout-copy" style={{ flex: 1 }}>
                <strong>
                  {membership?.applicationType === 'OFFICER'
                    ? `Officer Position Application Pending (${membership?.position || 'Officer'})`
                    : 'Regular Membership Application Pending Review'}
                </strong>
                <p>Your application has been submitted and is awaiting review by authorized officers or the faculty adviser.</p>
              </div>
              {membership?.applicationId && (
                <Button disabled={cancelling} onClick={handleWithdrawApplication} size="sm" variant="secondary">
                  {cancelling ? 'Withdrawing…' : 'Withdraw'}
                </Button>
              )}
            </div>
          )}

          {status === 'REJECTED' && latestApp && (
            <div className="status-callout status-callout--danger" style={{ marginBottom: '16px' }}>
              <strong>Previous Application Not Approved</strong>
              <p style={{ margin: '4px 0 0' }}>
                {latestApp.reviewRemarks
                  ? `Reviewer remarks: ${latestApp.reviewRemarks}`
                  : 'Your previous application was not approved by organization leadership.'}
              </p>
            </div>
          )}

          {orgMembershipType === 'PRIVATE' && status !== 'ACTIVE' && (
            <div className="status-callout status-callout--warning" style={{ marginBottom: '16px' }}>
              <strong>Private Organization — {privateModeMeta.label}</strong>
              <p style={{ margin: '4px 0 0' }}>
                {isPrivateIneligible
                  ? privateEligibility.reason
                  : organization.privateAccessNotes || privateModeMeta.description}
              </p>
            </div>
          )}

          {isOfficerOnlyOrg && status !== 'ACTIVE' && (
            <div className="status-callout status-callout--info" style={{ marginBottom: '16px' }}>
              <strong>Officer-Accepting-Only Organization</strong>
              <p style={{ margin: '4px 0 0' }}>
                {orgTypeMeta.studentGuidance}
              </p>
            </div>
          )}

          {activeTab === 'overview' && (
            <>
              <Card className="fb-card">
                <div className="fb-card-heading">
                  <h2>Recent Announcements</h2>
                  {publishedAnnouncements.length > 2 && (
                    <button className="fb-link-button" onClick={() => setActiveTab('announcements')} type="button">
                      See all ({publishedAnnouncements.length})
                    </button>
                  )}
                </div>
                {publishedAnnouncements.length ? (
                  <div className="student-announcements-feed">
                    {publishedAnnouncements.map((announcement, index) => (
                      <article className="student-announcement-card" key={announcement.id ?? announcement.title ?? index}>
                        <div className="student-announcement-header">
                          <div className="student-announcement-meta">
                            <span aria-hidden="true" className="fb-mini-avatar">
                              {organization.logo ? (
                                <img alt="" className="fb-mini-avatar-img" src={organization.logo} />
                              ) : (
                                (organization.acronym || organization.name).slice(0, 4)
                              )}
                            </span>
                            <div>
                              <strong>{organization.name}</strong>
                              <time>{announcement.date || announcement.datePosted}</time>
                            </div>
                          </div>
                          <Badge tone="crimson">Official Announcement</Badge>
                        </div>
                        <h3 className="student-announcement-title">{announcement.title}</h3>
                        <p className="student-announcement-body">
                          {announcement.content ?? announcement.description ?? 'Official update shared by organization officers.'}
                        </p>
                      </article>
                    ))}
                  </div>
                ) : (
                  <EmptyState description="This organization has not published any announcements yet." title="No recent announcements" />
                )}
              </Card>

              <Card className="fb-card">
                <div className="fb-card-heading">
                  <h2>Upcoming Events</h2>
                  {events.length > 2 && (
                    <button className="fb-link-button" onClick={() => setActiveTab('events')} type="button">
                      See all ({events.length})
                    </button>
                  )}
                </div>
                {events.length ? (
                  <div className="student-events-stack">
                    {events.map((event) => {
                      const { month, day } = parseEventDate(event.date)
                      return (
                        <Link className="student-event-card" key={event.id} to={`${eventsBasePath}/${event.id}`}>
                          <div className="student-event-cal">
                            <span className="student-event-cal-month">{month}</span>
                            <span className="student-event-cal-day">{day}</span>
                          </div>
                          <div className="student-event-details">
                            <strong>{event.title}</strong>
                            <div className="student-event-meta-line">
                              <span><Icon name="calendar" size={13} /> {event.date}</span>
                              <span><Icon name="time" size={13} /> {event.time}</span>
                              {event.location && <span><Icon name="location" size={13} /> {event.location}</span>}
                            </div>
                          </div>
                          <span aria-hidden="true" className="student-event-arrow">
                            <Icon name="arrow-right" size={15} />
                          </span>
                        </Link>
                      )
                    })}
                  </div>
                ) : (
                  <EmptyState description="Check back soon for upcoming campus activities and programs from this organization." title="No upcoming events" />
                )}
              </Card>
            </>
          )}

          {activeTab === 'about' && (
            <Card className="fb-card">
              <div className="fb-card-heading">
                <h2>About {organization.name}</h2>
              </div>
              <p className="fb-intro-text" style={{ textAlign: 'left', marginBottom: '20px' }}>
                {organization.description}
              </p>
              <ul className="fb-intro-list" style={{ marginTop: '16px' }}>
                <li>
                  <span aria-hidden="true"><Icon name="category" /></span>
                  <div>Organization Category: <strong>{organization.category}</strong></div>
                </li>
                <li>
                  <span aria-hidden="true"><Icon name="members" /></span>
                  <div>Active Officers & Committee Roster: <strong>{activeMembersCount}</strong></div>
                </li>
                <li>
                  <span aria-hidden="true"><Icon name="adviser" /></span>
                  <div>Faculty Adviser: <strong>{organization.adviser}</strong></div>
                </li>
                <li>
                  <span aria-hidden="true"><Icon name="organization" /></span>
                  <div>
                    Membership Scope:{' '}
                    <strong>
                      {organization.scope === 'DEPARTMENT' && organization.department
                        ? `${organization.department}${organization.college ? ` (${organization.college})` : ''}`
                        : organization.scope === 'COLLEGE' && organization.college
                          ? organization.college
                          : 'University-Wide'}
                    </strong>
                  </div>
                </li>
                <li>
                  <span aria-hidden="true"><Icon name="shield" /></span>
                  <div>
                    Eligibility:{' '}
                    <strong>
                      {organization.eligibleLevel === 'GRADUATE' ? 'Graduate' : 'Undergraduate'}
                      {organization.minYearLevel || organization.maxYearLevel
                        ? ` · Year ${organization.minYearLevel || 1}–${organization.maxYearLevel || 6}`
                        : ''}
                      {organization.eligibilityNotes ? ` · ${organization.eligibilityNotes}` : ''}
                    </strong>
                  </div>
                </li>
              </ul>
            </Card>
          )}

          {activeTab === 'announcements' && (
            <Card className="fb-card">
              <div className="fb-card-heading">
                <h2>All Announcements ({publishedAnnouncements.length})</h2>
              </div>
              {publishedAnnouncements.length ? (
                <div className="student-announcements-feed">
                  {publishedAnnouncements.map((announcement, index) => (
                    <article className="student-announcement-card" key={announcement.id ?? announcement.title ?? index}>
                      <div className="student-announcement-header">
                        <div className="student-announcement-meta">
                          <span aria-hidden="true" className="fb-mini-avatar">
                            {organization.logo ? (
                              <img alt="" className="fb-mini-avatar-img" src={organization.logo} />
                            ) : (
                              (organization.acronym || organization.name).slice(0, 4)
                            )}
                          </span>
                          <div>
                            <strong>{organization.name}</strong>
                            <time>{announcement.date || announcement.datePosted}</time>
                          </div>
                        </div>
                        <Badge tone="crimson">Official Announcement</Badge>
                      </div>
                      <h3 className="student-announcement-title">{announcement.title}</h3>
                      <p className="student-announcement-body">
                        {announcement.content ?? announcement.description ?? 'Official update shared by organization officers.'}
                      </p>
                    </article>
                  ))}
                </div>
              ) : (
                <EmptyState description="This organization has not published any announcements yet." title="No announcements found" />
              )}
            </Card>
          )}

          {activeTab === 'events' && (
            <Card className="fb-card">
              <div className="fb-card-heading">
                <h2>Upcoming & Scheduled Events ({events.length})</h2>
              </div>
              {events.length ? (
                <div className="student-events-stack">
                  {events.map((event) => {
                    const { month, day } = parseEventDate(event.date)
                    return (
                      <Link className="student-event-card" key={event.id} to={`${eventsBasePath}/${event.id}`}>
                        <div className="student-event-cal">
                          <span className="student-event-cal-month">{month}</span>
                          <span className="student-event-cal-day">{day}</span>
                        </div>
                        <div className="student-event-details">
                          <strong>{event.title}</strong>
                          <div className="student-event-meta-line">
                            <span><Icon name="calendar" size={13} /> {event.date}</span>
                            <span><Icon name="time" size={13} /> {event.time}</span>
                            {event.location && <span><Icon name="location" size={13} /> {event.location}</span>}
                          </div>
                        </div>
                        <span aria-hidden="true" className="student-event-arrow">
                          <Icon name="arrow-right" size={15} />
                        </span>
                      </Link>
                    )
                  })}
                </div>
              ) : (
                <EmptyState description="Check back soon for upcoming campus activities and workshops." title="No scheduled events" />
              )}
            </Card>
          )}

          {activeTab === 'officers' && (
            <Card className="fb-card">
              <div className="fb-card-heading">
                <h2>Officer Hierarchy & Committees ({visibleOfficers.length})</h2>
              </div>
              {visibleOfficers.length ? (
                <div className="student-officers-full-grid">
                  {visibleOfficers.map((officer, index) => (
                    <div className="student-officer-card" key={`${officer.name}-${index}`}>
                      <span aria-hidden="true" className="student-officer-avatar-large">
                        {getInitials(officer.name)}
                      </span>
                      <strong>{officer.name}</strong>
                      <small>{officer.committee}</small>
                      <Badge style={{ marginTop: '8px' }} tone="crimson">{officer.position}</Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="No officers recorded" />
              )}
            </Card>
          )}

          {activeTab === 'documents' && (
            <Card className="fb-card">
              <div className="fb-card-heading">
                <h2>Public Documents & Records ({orgDocuments.length})</h2>
              </div>
              {orgDocuments.length ? (
                <div className="student-documents-stack">
                  {orgDocuments.map((doc) => (
                    <div className="student-doc-card" key={doc.id ?? doc.title ?? doc}>
                      <span aria-hidden="true" className="student-doc-icon"><Icon name="document" size={16} /></span>
                      <div className="student-doc-info">
                        <strong>{doc.title || doc}</strong>
                        <small>{doc.type || 'Public Document'} · Verified by Student Affairs</small>
                      </div>
                      <button
                        className="student-doc-action"
                        onClick={() => setSelectedDoc(typeof doc === 'string' ? { title: doc } : doc)}
                        type="button"
                      >
                        View Document
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="No public documents" />
              )}
            </Card>
          )}
        </div>
      </div>

      <Modal
        onClose={() => setApplicationOpen(false)}
        open={applicationOpen}
        size="md"
        title={
          isOfficerOnlyOrg
            ? `Apply for Officer Position — ${organization.name}`
            : `Apply as Regular Member — ${organization.name}`
        }
      >
        <form className="modal-form-stack" onSubmit={confirmApplication}>
          <p className="modal-lead-copy">
            {isOfficerOnlyOrg ? (
              <>
                <strong>{organization.name}</strong> is an <b>Officer-Accepting-Only Organization</b>. Select your target officer hierarchy position (Ranks 1–7) for leadership review.
              </>
            ) : (
              <>
                Apply to join <strong>{organization.name}</strong> as a <b>Regular Member</b>. Applications require review and approval by the President, Vice President, or an authorized reviewer. Approved applicants join as regular members (not officers).
              </>
            )}
          </p>

          {orgMembershipType === 'PRIVATE' && organization.privateAccessMode === 'ACCESS_CODE' && (
            <label className="modal-field-compact">
              <span>Organization Access Code <span aria-hidden="true" className="required-asterisk">*</span></span>
              <input
                className="input"
                onChange={(e) => setAccessCodeInput(e.target.value)}
                placeholder="Enter the private access code provided by the organization"
                required
                type="text"
                value={accessCodeInput}
              />
            </label>
          )}

          {isOfficerOnlyOrg && (
            <div className="modal-form-grid">
              <label className="modal-field-compact">
                <span>Desired Officer Position (Ranks 1–7) <span aria-hidden="true" className="required-asterisk">*</span></span>
                <select
                  className="input"
                  onChange={(e) => {
                    const code = e.target.value
                    setDesiredRole(code)
                    setDesiredCommittee(getHierarchyEntry(code).defaultCommittee)
                  }}
                  value={desiredRole}
                >
                  {OFFICER_ROLES_ONLY.map((entry) => (
                    <option
                      disabled={entry.code === 'PRESIDENT' && Boolean(existingPresident)}
                      key={entry.code}
                      value={entry.code}
                    >
                      Rank {entry.rank}: {entry.title} {entry.code === 'PRESIDENT' && existingPresident ? `(Occupied: ${existingPresident.name})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="modal-field-compact">
                <span>Preferred Committee <span aria-hidden="true" className="required-asterisk">*</span></span>
                <select
                  className="input"
                  onChange={(e) => setDesiredCommittee(e.target.value)}
                  value={desiredCommittee}
                >
                  {ORGANIZATION_COMMITTEES.map((comm) => (
                    <option key={comm} value={comm}>{comm}</option>
                  ))}
                </select>
              </label>
            </div>
          )}

          <label className="modal-field-compact">
            <span>Statement of Interest / Message (Optional)</span>
            <textarea
              className="input"
              onChange={(e) => setApplicationMessage(e.target.value)}
              placeholder={
                isOfficerOnlyOrg
                  ? 'Briefly share your qualifications and interest in this officer position...'
                  : 'Briefly share why you would like to join this organization as a member...'
              }
              rows={3}
              value={applicationMessage}
            />
          </label>

          <label className="modal-field-compact">
            <span>Updated COR Attachment (Optional if already verified on profile)</span>
            <input
              accept=".pdf,.jpg,.jpeg,.png"
              className="input"
              onChange={handleCorUpload}
              type="file"
            />
            {(corUpload.corFileName || currentUser?.corFileName) && (
              <small className="file-upload-selected">
                COR on file: <strong>{corUpload.corFileName || currentUser?.corFileName}</strong>
              </small>
            )}
          </label>

          <div className="organization-application-actions">
            <Button onClick={() => setApplicationOpen(false)} type="button" variant="secondary">Cancel</Button>
            <Button disabled={submitting || (isOfficerOnlyOrg && desiredRole === 'PRESIDENT' && Boolean(existingPresident))} type="submit">
              {submitting
                ? 'Submitting…'
                : isOfficerOnlyOrg
                  ? 'Submit Officer Application'
                  : 'Submit Membership Application'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        onClose={() => setSelectedDoc(null)}
        open={Boolean(selectedDoc)}
        size="lg"
        status="APPROVED"
        title={selectedDoc?.title ?? (typeof selectedDoc === 'string' ? selectedDoc : 'Document Preview')}
      >
        <div className="student-doc-preview-body">
          <div className="student-doc-preview-callout">
            Official approved record filed by <strong>{organization.name}</strong> and verified under Western Mindanao State University UNIDOS.
          </div>
          <dl className="student-doc-preview-meta">
            <div className="student-doc-preview-item">
              <dt>Organization</dt>
              <dd>{organization.name}</dd>
            </div>
            <div className="student-doc-preview-item">
              <dt>Document Type</dt>
              <dd>{selectedDoc?.type || 'Public Record'}</dd>
            </div>
            {selectedDoc?.submittedDate && (
              <div className="student-doc-preview-item">
                <dt>Submitted</dt>
                <dd>{selectedDoc.submittedDate}</dd>
              </div>
            )}
            {selectedDoc?.processedBy && (
              <div className="student-doc-preview-item">
                <dt>Verified By</dt>
                <dd>{selectedDoc.processedBy}</dd>
              </div>
            )}
            {selectedDoc?.fileName && (
              <div className="student-doc-preview-item">
                <dt>Attachment</dt>
                <dd>{selectedDoc.fileName}</dd>
              </div>
            )}
            <div className="student-doc-preview-item">
              <dt>Status</dt>
              <dd>Approved &amp; On File</dd>
            </div>
          </dl>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
            {selectedDoc?.documentId && (selectedDoc?.hasFileData || (selectedDoc?.fileUrl && /^https?:\/\//i.test(selectedDoc.fileUrl))) && (
              <Button
                onClick={async () => {
                  const res = await downloadFileFromEndpoint({
                    endpoint: `/api/documents/${selectedDoc.documentId}/file`,
                    dataField: 'file_data',
                    nameField: 'file_name',
                    fallbackUrlField: 'drive_view_link',
                    fallbackName: selectedDoc.fileName || selectedDoc.title || 'document',
                  })
                  if (!res.ok) showToast(res.error || 'Unable to download document.', 'error')
                }}
                variant="primary"
              >
                Download Document
              </Button>
            )}
            <Button onClick={() => setSelectedDoc(null)} variant="secondary">Close</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
