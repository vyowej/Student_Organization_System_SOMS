import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import Breadcrumb from '../components/ui/Breadcrumb.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Modal from '../components/ui/Modal.jsx'
import ProfileCover from '../components/layout/ProfileCover.jsx'
import PositionAccessNotice from '../components/officer/PositionAccessNotice.jsx'
import { undoAction, useToast } from '../components/ui/useToast.js'
import Icon from '../components/ui/Icon.jsx'
import { formatDisplayName, getUserInitials } from '../data/displayName.js'
import { readFileAsDataUrl } from '../data/officerHierarchy.js'
import { downloadFileFromEndpoint, validateUploadFile } from '../data/fileDownload.js'
import { organizationCategories } from '../data/studentEvents.js'
import { canAccessOfficerRoute, getOfficerPermissions } from '../data/officerPermissions.js'
import { getMembershipTypeMeta } from '../data/organizationTypes.js'
import { resolveActiveOrganization } from '../data/orgWorkspace.js'

const editableFields = ['name', 'acronym', 'category', 'mission', 'vision']
const documentTypes = ['Constitution & By-Laws', 'Accreditation Document', 'Officer Roster', 'Event Proposal', 'Safety Plan', 'Financial Statement', 'Accomplishment Report', 'Other']

function statusTone(status = '') {
  if (['ACTIVE', 'ACCREDITED', 'APPROVED', 'PUBLISHED', 'ONGOING'].includes(status)) return 'success'
  if (['PENDING', 'UNDER_REVIEW', 'SUBMITTED'].includes(status)) return 'warning'
  if (['RETURNED', 'RETURNED_FOR_REVISION', 'REJECTED'].includes(status)) return 'danger'
  return 'neutral'
}

function SectionHeading({ action, title }) {
  return <div className="fb-card-heading"><h2>{title}</h2>{action}</div>
}

function initials(name = '') {
  return getUserInitials(name, 'O')
}

const profileTabs = [
  { key: 'posts', label: 'Posts' },
  { key: 'about', label: 'About' },
  { key: 'officers', label: 'Officers' },
  { key: 'events', label: 'Events' },
  { key: 'documents', label: 'Documents' },
]

function formatTime(event) {
  return event.time || event.startTime || 'Time not set'
}

export default function OfficerOrganizationProfilePage() {
  const {
    addOfficerDocument = async () => false,
    captureUndo = () => () => {},
    currentUser,
    adminOrganizations = [],
    adminAuditLogs = [],
    adminSettings = null,
    adviserDocuments = [],
    officerEvents = [],
    officerMembers = [],
    officerMemberCount = 0,
    officerMembershipRequests = [],
    officerPermissions: contextPermissions,
    rbacByOrganization = {},
    updateOfficerOrganizationProfile = async () => false,
  } = useOutletContext() || {}
  const { showToast } = useToast()
  const organization = resolveActiveOrganization(adminOrganizations, currentUser)
  const officerPermissions =
    contextPermissions ||
    getOfficerPermissions(currentUser, organization?.id, officerMembers, rbacByOrganization)
  const { can, allowedDocTypes } = officerPermissions
  const canAccessMembers = canAccessOfficerRoute(officerPermissions, 'members')
  const orgTypeMeta = getMembershipTypeMeta(organization?.membershipType)
  const uploadableTypes = allowedDocTypes.length > 0 ? allowedDocTypes : documentTypes

  const categories = [
    ...new Set([
      ...(adminSettings?.organizationCategories || []).filter((c) => c !== 'All'),
      ...organizationCategories.filter((c) => c !== 'All'),
    ]),
  ]
  const [activeTab, setActiveTab] = useState('posts')
  const [editOpen, setEditOpen] = useState(false)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [formError, setFormError] = useState('')
  const [profileForm, setProfileForm] = useState(null)
  const [documentForm, setDocumentForm] = useState({ title: '', type: uploadableTypes[0] || documentTypes[0], file: null })

  if (!organization) {
    return <EmptyState title="Organization profile unavailable" description="The organization assigned to this officer account could not be found." />
  }

  const members = officerMembers.filter((member) => String(member.organizationId) === String(organization.id))
  const activeMembers = members.filter((member) => member.status === 'ACTIVE')
  const executiveOfficers = activeMembers
    .filter((member) => member.rawPosition && member.rawPosition !== 'MEMBER')
    .sort((first, second) => (first.hierarchyRank ?? 99) - (second.hierarchyRank ?? 99))
  const pendingRequests = officerMembershipRequests.filter(
    (request) => String(request.organizationId) === String(organization.id) && request.status === 'PENDING'
  )
  const documents = adviserDocuments.filter((document) => String(document.organizationId) === String(organization.id))
  const upcomingEvents = officerEvents.filter((event) => (
    String(event.organizationId) === String(organization.id)
    && ['APPROVED', 'PUBLISHED', 'ONGOING'].includes(event.status)
  )).slice(0, 4)
  const announcements = organization.announcements ?? []
  const auditEntries = adminAuditLogs
    .filter((entry) => String(entry.entityId) === String(organization.id) || entry.description?.includes(organization.name))
    .slice(0, 5)
  const activities = auditEntries.length > 0
    ? auditEntries.map((entry) => ({
        id: entry.id,
        message: entry.description,
        time: entry.timestamp,
        person: entry.actor,
      }))
    : [
        ...upcomingEvents.slice(0, 3).map((ev) => ({
          id: `evt-${ev.id}`,
          message: `Event "${ev.title}" (${String(ev.status || '').replaceAll('_', ' ')}) scheduled for ${ev.date}`,
          time: ev.submittedDate || ev.date || 'Recent',
          person: ev.createdByName || organization.acronym || 'Officer',
        })),
        ...documents.slice(0, 3).map((doc) => ({
          id: `doc-${doc.id}`,
          message: `Document "${doc.title}" (${doc.status})`,
          time: doc.submittedDate || 'Recent',
          person: doc.submittedBy || organization.acronym || 'Officer',
        })),
        ...announcements.slice(0, 2).map((ann, idx) => ({
          id: `ann-${ann.id ?? idx}`,
          message: `Announcement posted: "${ann.title}"`,
          time: ann.date || ann.datePosted || 'Recent',
          person: organization.acronym || 'Officer',
        })),
      ].slice(0, 5)
  const totalMembers = officerMemberCount + members.filter((member) => member.status !== 'ACTIVE').length + pendingRequests.length

  function openEdit() {
    setProfileForm(Object.fromEntries(editableFields.map((field) => [field, organization[field] ?? ''])))
    setFormError('')
    setEditOpen(true)
  }

  async function saveProfile(event) {
    event.preventDefault()
    if (editableFields.some((field) => !profileForm[field].trim())) {
      setFormError('Organization name, acronym, category, mission, and vision are required.')
      return
    }
    const undo = captureUndo()
    const ok = await updateOfficerOrganizationProfile(profileForm)
    if (!ok) {
      setFormError('The profile could not be saved. Check your officer permissions and try again.')
      return
    }
    setEditOpen(false)
    showToast('Organization profile updated successfully.', 'success', undoAction(undo))
  }

  async function uploadDocument(event) {
    event.preventDefault()
    if (!documentForm.title.trim() || !documentForm.type || !documentForm.file) {
      setFormError('Enter a document name, choose a type, and select a file.')
      return
    }
    const validation = validateUploadFile(documentForm.file)
    if (!validation.ok) {
      setFormError(validation.error)
      return
    }
    let fileData = null
    try {
      fileData = await readFileAsDataUrl(documentForm.file)
    } catch {
      setFormError('Unable to read the selected document file.')
      return
    }
    const undo = captureUndo()

    const saved = await addOfficerDocument({
      organizationId: organization.id,
      title: documentForm.title,
      type: documentForm.type,
      fileName: documentForm.file.name,
      fileData,
    })
    if (!saved) {
      setFormError('The document could not be added to the shared organization records.')
      return
    }
    setUploadOpen(false)
    setDocumentForm({ title: '', type: uploadableTypes[0] || documentTypes[0], file: null })
    setFormError('')
    showToast('Document submitted for adviser review.', 'success', undoAction(undo))
  }

  function openUpload() {
    setFormError('')
    setDocumentForm({ title: '', type: uploadableTypes[0] || documentTypes[0], file: null })
    setUploadOpen(true)
  }

  const status = organization.accreditationStatus ?? organization.status
  const tabs = profileTabs.map((tab) => ({
    ...tab,
    active: activeTab === tab.key,
    count: { officers: executiveOfficers.length, events: upcomingEvents.length, documents: documents.length }[tab.key],
    onClick: () => setActiveTab(tab.key),
  }))

  const officerList = executiveOfficers.length ? (
    <div className="officer-org-officer-list">
      {executiveOfficers.map((member) => (
        <div className="officer-org-officer" key={member.id}>
          <span aria-hidden="true" className="officer-org-person-icon">{initials(formatDisplayName(member))}</span>
          <div><strong>{formatDisplayName(member)}</strong><small>{member.studentId} · {member.program || 'Student'}</small></div>
          <div className="officer-org-officer-meta"><Badge tone="crimson">{member.position}</Badge><Badge tone={statusTone(member.status)}>{member.status}</Badge></div>
        </div>
      ))}
    </div>
  ) : <EmptyState title="No executive officers recorded" />

  const documentList = documents.length ? (
    <div className="officer-org-document-list">
      {documents.map((document) => (
        <div className="officer-org-document" key={document.id}>
          <span aria-hidden="true" className="officer-org-document-icon"><Icon name="document" /></span>
          <div><strong>{document.title}</strong><small>{document.type} · Submitted {document.submittedDate}</small></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
            <Badge tone={statusTone(document.status)}>{document.status}</Badge>
            {(document.hasFileData || (document.fileUrl && /^https?:\/\//i.test(document.fileUrl))) && (
              <Button
                onClick={async () => {
                  const res = await downloadFileFromEndpoint({
                    endpoint: `/api/documents/${document.id}/file`,
                    dataField: 'file_data',
                    nameField: 'file_name',
                    fallbackUrlField: 'drive_view_link',
                    fallbackName: document.fileName || document.title || 'document',
                  })
                  if (!res.ok) showToast(res.error || 'Unable to download document.', 'error')
                }}
                size="sm"
                variant="secondary"
              >
                Download
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  ) : <EmptyState title="No organization documents" description="Upload a document to start an adviser review." />

  const eventList = upcomingEvents.length ? (
    <div className="officer-org-event-list">
      {upcomingEvents.map((event) => (
        <article className="officer-org-event" key={event.id}>
          <span aria-hidden="true" className="officer-org-event-icon"><Icon name="event" /></span>
          <div><strong>{event.title}</strong><small>{event.date} · {formatTime(event)} · {event.location || event.venue || 'Venue not set'}</small></div>
          <Badge tone={statusTone(event.status)}>{event.status.replaceAll('_', ' ')}</Badge>
        </article>
      ))}
    </div>
  ) : <EmptyState title="No upcoming approved events" description="Approved and published events will appear here." />

  const activityList = activities.length ? (
    <div className="officer-org-activity-list">
      {activities.map((activity) => (
        <article className="officer-org-activity" key={activity.id}>
          <span aria-hidden="true" className="officer-org-activity-dot" />
          <div><p>{activity.message}</p><small>{activity.time} · {activity.person}</small></div>
        </article>
      ))}
    </div>
  ) : <EmptyState title="No activity recorded" />

  return (
    <div className="officer-organization-profile fb-page">
      <Breadcrumb
        items={[
          { label: 'Officer Dashboard', to: '/officer/dashboard' },
          { label: 'Organization Profile' },
        ]}
        standalone
      />
      <ProfileCover
        actions={(
          <>
            {can.editOrgProfile && <Button onClick={openEdit}><Icon name="edit" /> Edit Profile</Button>}
            {canAccessMembers && (
              <Link className="button button-secondary" to="/officer/members">Officers &amp; Members</Link>
            )}
          </>
        )}
        avatarText={organization.acronym}
        badges={(
          <>
            <Badge tone={statusTone(status)}>{status}</Badge>
            <Badge tone={orgTypeMeta.tone}>{orgTypeMeta.label}</Badge>
            <Badge tone="crimson">{organization.category}</Badge>
            <Badge tone="neutral">{officerPermissions.displayTitle}</Badge>
          </>
        )}
        eyebrow={`${organization.category} · ${organization.acronym}`}
        label="Organization profile"
        logo={organization.logo}
        showCover={false}
        subtitle={<>{totalMembers} members <i aria-hidden="true">·</i> Faculty Adviser: <strong>{organization.adviser}</strong></>}
        tabs={tabs}
        tabsLabel="Organization profile sections"
        title={organization.name}
      />

      <div className="fb-body">
        <aside className="fb-side" aria-label="Organization intro">
          <Card className="fb-card">
            <SectionHeading title="Intro" />
            <p className="fb-intro-text">{organization.mission}</p>
            <ul className="fb-intro-list">
              <li><span aria-hidden="true"><Icon name="category" /></span><div>Category <strong>{organization.category}</strong></div></li>
              <li><span aria-hidden="true"><Icon name="members" /></span><div><strong>{officerMemberCount}</strong> active members</div></li>
              <li><span aria-hidden="true"><Icon name="requests" /></span><div><strong>{pendingRequests.length}</strong> pending requests</div></li>
              <li><span aria-hidden="true"><Icon name="adviser" /></span><div>Adviser <strong>{organization.adviser}</strong></div></li>
            </ul>
            {can.editOrgProfile && (
              <Button className="fb-wide-button" onClick={openEdit} variant="secondary">Edit details</Button>
            )}
          </Card>

          <Card className="fb-card">
            <SectionHeading action={<button className="fb-link-button" onClick={() => setActiveTab('officers')} type="button">See all</button>} title="Officers" />
            {executiveOfficers.length ? (
              <div className="fb-officer-grid">
                {executiveOfficers.slice(0, 6).map((member) =>
                  canAccessMembers ? (
                    <Link className="fb-officer-tile" key={member.id} to="/officer/members">
                      <span aria-hidden="true">{getUserInitials(member, 'O')}</span>
                      <strong>{formatDisplayName(member).split(',')[0]}</strong>
                      <small>{member.position}</small>
                    </Link>
                  ) : (
                    <div className="fb-officer-tile" key={member.id}>
                      <span aria-hidden="true">{getUserInitials(member, 'O')}</span>
                      <strong>{formatDisplayName(member).split(',')[0]}</strong>
                      <small>{member.position}</small>
                    </div>
                  )
                )}
              </div>
            ) : <EmptyState title="No executive officers recorded" />}
          </Card>

          <Card className="fb-card">
            <SectionHeading action={<button className="fb-link-button" onClick={() => setActiveTab('documents')} type="button">See all</button>} title="Documents" />
            <p className="fb-muted">{documents.length + (organization.documents?.length ?? 0)} files on record for this organization.</p>
            {can.uploadAnyDocuments && (
              <Button className="fb-wide-button" onClick={openUpload} variant="secondary"><Icon name="plus" /> Upload Document</Button>
            )}
          </Card>
        </aside>

        <div className="fb-feed">
          {activeTab === 'posts' && (
            <>
              {(can.manageAnnouncements || can.accessEventForm || can.uploadAnyDocuments) && (
                <Card className="fb-card fb-composer">
                  <div className="fb-composer-row">
                    <span aria-hidden="true" className="fb-mini-avatar">
                      {organization.logo ? (
                        <img alt="" className="fb-mini-avatar-img" src={organization.logo} />
                      ) : (
                        (organization.acronym || 'ORG').slice(0, 4)
                      )}
                    </span>
                    <Link
                      className="fb-composer-input"
                      to={can.manageAnnouncements ? '/officer/announcements' : can.accessEventForm ? '/officer/events/create' : '/officer/documents'}
                    >
                      Quick actions for {officerPermissions.displayTitle}…
                    </Link>
                  </div>
                  <div className="fb-composer-actions">
                    {can.manageAnnouncements && <Link to="/officer/announcements"><Icon name="announcement" /> Announcement</Link>}
                    {can.accessEventForm && <Link to="/officer/events/create"><Icon name="event" /> {can.submitEvents ? 'Event' : 'Draft Event'}</Link>}
                    {can.uploadAnyDocuments && <button onClick={openUpload} type="button"><Icon name="upload" /> Document</button>}
                  </div>
                </Card>
              )}

              {announcements.length ? announcements.slice(0, 4).map((announcement, index) => (
                <Card className="fb-card fb-post" key={`${announcement.title}-${index}`}>
                  <div className="fb-post-head">
                    <span aria-hidden="true" className="fb-mini-avatar">
                      {organization.logo ? (
                        <img alt="" className="fb-mini-avatar-img" src={organization.logo} />
                      ) : (
                        (organization.acronym || 'ORG').slice(0, 4)
                      )}
                    </span>
                    <div><strong>{organization.name}</strong><small>{announcement.date} · Announcement</small></div>
                  </div>
                  <h3>{announcement.title}</h3>
                  <p>{announcement.description || 'Official update shared with organization members.'}</p>
                  {canAccessOfficerRoute(officerPermissions, '/officer/announcements') && (
                    <div className="fb-post-foot"><Link to="/officer/announcements">Manage announcements <Icon name="arrow-right" size={13} /></Link></div>
                  )}
                </Card>
              )) : (
                <Card className="fb-card"><EmptyState title="No announcements yet" description="Post an update for your organization members." /></Card>
              )}

              <Card className="fb-card">
                <SectionHeading title="Organization Activity" />
                {activityList}
              </Card>
            </>
          )}

          {activeTab === 'about' && (
            <Card className="fb-card">
              <SectionHeading
                title="About"
                action={can.editOrgProfile ? <Button onClick={openEdit} variant="secondary">Edit Information</Button> : null}
              />
              {!can.editOrgProfile && (
                <PositionAccessNotice
                  actionSummary="Editing official organization identity, mission, and vision details is an executive governance duty."
                  compact
                  officerPermissions={officerPermissions}
                  requiredRole="the President"
                />
              )}
              <dl className="officer-org-info-grid">
                <div><dt>Official Name</dt><dd>{organization.name}</dd></div>
                <div><dt>Acronym</dt><dd>{organization.acronym}</dd></div>
                <div><dt>Category</dt><dd>{organization.category}</dd></div>
                <div><dt>Faculty Adviser</dt><dd>{organization.adviser}</dd><small>Adviser assignments are managed by Student Affairs.</small></div>
                <div className="officer-org-info-wide"><dt>Mission</dt><dd>{organization.mission}</dd></div>
                <div className="officer-org-info-wide"><dt>Vision</dt><dd>{organization.vision}</dd></div>
              </dl>
            </Card>
          )}

          {activeTab === 'officers' && (
            <Card className="fb-card">
              <SectionHeading
                title="Executive Officers"
                action={
                  canAccessOfficerRoute(officerPermissions, '/officer/members')
                    ? <Link className="officer-org-text-link" to="/officer/members">Manage Officers <Icon name="arrow-right" size={13} /></Link>
                    : null
                }
              />
              {officerList}
            </Card>
          )}

          {activeTab === 'events' && (
            <Card className="fb-card">
              <SectionHeading
                title="Upcoming Events"
                action={
                  canAccessOfficerRoute(officerPermissions, '/officer/events')
                    ? <Link className="officer-org-text-link" to="/officer/events">View All Events <Icon name="arrow-right" size={13} /></Link>
                    : null
                }
              />
              {eventList}
            </Card>
          )}

          {activeTab === 'documents' && (
            <Card className="fb-card">
              <SectionHeading
                title="Official Documents"
                action={
                  canAccessOfficerRoute(officerPermissions, '/officer/documents')
                    ? <Link className="officer-org-text-link" to="/officer/documents">View Documents <Icon name="arrow-right" size={13} /></Link>
                    : null
                }
              />
              {documentList}
              {can.uploadAnyDocuments && (
                <Button className="officer-org-section-action" onClick={openUpload} variant="secondary"><Icon name="plus" /> Upload Document</Button>
              )}
            </Card>
          )}
        </div>
      </div>

      <Modal onClose={() => setEditOpen(false)} open={editOpen} size="lg" title="Edit Organization Profile">
        {profileForm && <form className="officer-org-form" onSubmit={saveProfile}>
          <label>Organization Name<input onChange={(event) => setProfileForm((current) => ({ ...current, name: event.target.value }))} required value={profileForm.name} /></label>
          <label>Acronym<input onChange={(event) => setProfileForm((current) => ({ ...current, acronym: event.target.value }))} required value={profileForm.acronym} /></label>
          <label>Category<select onChange={(event) => setProfileForm((current) => ({ ...current, category: event.target.value }))} required value={profileForm.category}>{[...new Set([...categories, profileForm.category])].map((category) => <option key={category}>{category}</option>)}</select></label>
          <label>Mission<textarea onChange={(event) => setProfileForm((current) => ({ ...current, mission: event.target.value }))} required rows="3" value={profileForm.mission} /></label>
          <label>Vision<textarea onChange={(event) => setProfileForm((current) => ({ ...current, vision: event.target.value }))} required rows="3" value={profileForm.vision} /></label>
          <label>Faculty Adviser<input disabled value={organization.adviser} /><small>Only Student Affairs can change the adviser assignment.</small></label>
          {formError && <p className="auth-error" role="alert">{formError}</p>}
          <div className="officer-org-modal-actions"><Button onClick={() => setEditOpen(false)} variant="secondary">Cancel</Button><Button type="submit">Save Changes</Button></div>
        </form>}
      </Modal>

      <Modal onClose={() => setUploadOpen(false)} open={uploadOpen} size="md" title="Upload Organization Document">
        <form className="officer-org-form" onSubmit={uploadDocument}>
          <label>Document Name<input onChange={(event) => setDocumentForm((current) => ({ ...current, title: event.target.value }))} required value={documentForm.title} /></label>
          <label>Document Type<select onChange={(event) => setDocumentForm((current) => ({ ...current, type: event.target.value }))} value={documentForm.type}>{uploadableTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
          <label>Choose File<input accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={(event) => setDocumentForm((current) => ({ ...current, file: event.target.files?.[0] ?? null }))} required type="file" /></label>
          <p className="officer-org-upload-note">Files up to 5 MB (PDF, DOC, DOCX, JPG, PNG) are submitted to your organization records for adviser review.</p>
          {formError && <p className="auth-error" role="alert">{formError}</p>}
          <div className="officer-org-modal-actions"><Button onClick={() => setUploadOpen(false)} variant="secondary">Cancel</Button><Button type="submit">Submit Document</Button></div>
        </form>
      </Modal>
    </div>
  )
}
