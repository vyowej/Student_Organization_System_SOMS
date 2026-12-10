import { useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import ChangePasswordModal from '../components/auth/ChangePasswordModal.jsx'
import Icon from '../components/ui/Icon.jsx'
import Modal from '../components/ui/Modal.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import PositionAccessNotice from '../components/officer/PositionAccessNotice.jsx'
import RbacPermissionsManager from '../components/officer/RbacPermissionsManager.jsx'
import SearchableSelect from '../components/ui/SearchableSelect.jsx'
import { undoAction, useToast } from '../components/ui/useToast.js'
import { organizationCategories as allCategories } from '../data/studentEvents.js'
import { getUserInitials } from '../data/displayName.js'
import { getOfficerPermissions } from '../data/officerPermissions.js'
import { PRIVATE_ACCESS_MODES, getMembershipTypeMeta, getPrivateAccessModeMeta } from '../data/organizationTypes.js'
import { resolveActiveOrganization } from '../data/orgWorkspace.js'

const preferenceOptions = [
  ['membershipRequests', 'Membership Requests'],
  ['eventUpdates', 'Event Updates'],
  ['documentUpdates', 'Document Updates'],
  ['adviserApprovalUpdates', 'Adviser Approval Updates'],
  ['studentAnnouncements', 'Student Announcements'],
]

function OrganizationLogo({ acronym, image }) {
  return image
    ? <img alt="Organization logo" className="officer-settings-logo-image" src={image} />
    : <span aria-hidden="true" className="officer-settings-logo-placeholder">{acronym || 'ORG'}</span>
}

function SettingsSection({ children, description, title, variant = '' }) {
  return (
    <Card className={`officer-settings-card ${variant}`.trim()}>
      <div className="officer-settings-section-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div></div>
      {children}
    </Card>
  )
}

export default function OfficerSettingsPage() {
  const {
    adminOrganizations = [],
    advisers = [],
    captureUndo,
    currentUser,
    adminSettings,
    organizationRequests = [],
    officerMembers = [],
    officerNotificationPreferences,
    officerPermissions: contextPermissions,
    rbacByOrganization = {},
    updateOrganizationRolePermissions,
    updateOfficerOrganizationProfile,
    updateOfficerOrganizationContact,
    updateOfficerOrganizationLogo,
    saveOfficerNotificationPreferences,
    submitOfficerOrganizationRequest,
    changeOwnPassword,
  } = useOutletContext()
  const { showToast } = useToast()
  const [passwordModalOpen, setPasswordModalOpen] = useState(false)
  const organization = resolveActiveOrganization(adminOrganizations, currentUser)
  const officerPermissions =
    contextPermissions ||
    getOfficerPermissions(currentUser, organization?.id, officerMembers, rbacByOrganization)
  const { can } = officerPermissions
  const orgRbacMatrix = organization?.id ? rbacByOrganization[String(organization.id)] || null : null
  const orgTypeMeta = getMembershipTypeMeta(organization?.membershipType)
  const [privateAccessForm, setPrivateAccessForm] = useState(null)
  const [privateAccessError, setPrivateAccessError] = useState('')

  const organizationCategories = useMemo(() => {
    const fromSettings = (adminSettings?.organizationCategories || []).filter((c) => c !== 'All')
    const fromDefaults = allCategories.filter((c) => c !== 'All')
    return [...new Set([...fromSettings, ...fromDefaults])]
  }, [adminSettings?.organizationCategories])
  const [organizationForm, setOrganizationForm] = useState(null)
  const [contactForm, setContactForm] = useState(null)
  const [logoOpen, setLogoOpen] = useState(false)
  const [removeLogoOpen, setRemoveLogoOpen] = useState(false)
  const [pendingLogo, setPendingLogo] = useState('')
  const [logoError, setLogoError] = useState('')
  const [requestType, setRequestType] = useState('')
  const [requestedAdviserId, setRequestedAdviserId] = useState('')
  const [requestReason, setRequestReason] = useState('')
  const [requestError, setRequestError] = useState('')
  const [preferences, setPreferences] = useState(null)
  const [organizationError, setOrganizationError] = useState('')
  const [contactError, setContactError] = useState('')
  const [saveConfirm, setSaveConfirm] = useState('')
  const [discardConfirm, setDiscardConfirm] = useState('')

  const orgDeactivationRequests = useMemo(
    () =>
      organization
        ? (organizationRequests || []).filter((r) => String(r.organization_id) === String(organization.id))
        : [],
    [organizationRequests, organization]
  )
  const availableReplacementAdvisers = useMemo(
    () => (advisers || []).filter((adv) => String(adv.adviser_id ?? adv.id) !== String(organization?.adviserId ?? '')),
    [advisers, organization?.adviserId]
  )
  const pendingDeactivationRequest = orgDeactivationRequests.find((r) => r.status === 'PENDING') || null
  const latestDeactivationRequest = orgDeactivationRequests[0] || null

  if (!organization) {
    return (
      <div className="officer-page">
        <PageHeader
          breadcrumbs={[
            { label: 'Officer Dashboard', to: '/officer/dashboard' },
            { label: 'Organization Settings' },
          ]}
          description="Manage your organization's information, preferences, and account settings."
          title="Organization Settings"
        />
        <Card className="officer-settings-card"><p>Your officer account does not have an assigned organization to configure.</p></Card>
      </div>
    )
  }

  const savedOrganizationForm = {
    name: organization.name ?? '',
    acronym: organization.acronym ?? '',
    category: organization.category ?? '',
    mission: organization.mission ?? '',
    vision: organization.vision ?? '',
  }
  const savedContactForm = {
    officialEmail: organization.officialEmail ?? '',
    contactNumber: organization.contactNumber ?? '',
    socialMedia: organization.socialMedia ?? '',
  }
  const savedPreferences = officerNotificationPreferences ?? organization.notificationPreferences ?? {
    membershipRequests: true,
    eventUpdates: true,
    documentUpdates: true,
    adviserApprovalUpdates: true,
    studentAnnouncements: true,
  }

  function changeOrganizationField(key, value) {
    setOrganizationForm((current) => ({ ...(current ?? savedOrganizationForm), [key]: value }))
  }

  function changeContactField(key, value) {
    setContactForm((current) => ({ ...(current ?? savedContactForm), [key]: value }))
  }

  async function saveOrganization(event, confirmed = false) {
    event.preventDefault()
    const values = organizationForm ?? savedOrganizationForm
    if (Object.values(values).some((value) => !value.trim())) {
      setOrganizationError('Organization name, acronym, category, mission, and vision are required.')
      return
    }
    if (!confirmed) { setOrganizationError(''); setSaveConfirm('organization'); return }
    setSaveConfirm('')
    const undo = captureUndo()
    if (!(await updateOfficerOrganizationProfile(values))) {
      setOrganizationError('Unable to save organization information. Verify your officer access and try again.')
      return
    }
    setOrganizationForm(null)
    setOrganizationError('')
    showToast('Organization information saved.', 'success', undoAction(undo))
  }

  async function saveContact(event, confirmed = false) {
    event.preventDefault()
    const values = contactForm ?? savedContactForm
    if (values.officialEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.officialEmail)) {
      setContactError('Enter a valid official email address.')
      return
    }
    if (values.contactNumber && !/^[+()\d\s.-]{7,20}$/.test(values.contactNumber)) {
      setContactError('Enter a valid contact number.')
      return
    }
    if (values.socialMedia && !/^(https?:\/\/|www\.)\S+$/i.test(values.socialMedia)) {
      setContactError('Enter a valid page URL beginning with https:// or www.')
      return
    }
    if (!confirmed) { setContactError(''); setSaveConfirm('contact'); return }
    setSaveConfirm('')
    const undo = captureUndo()
    if (!(await updateOfficerOrganizationContact(values))) {
      setContactError('Unable to save contact information. Try again.')
      return
    }
    setContactForm(null)
    setContactError('')
    showToast('Organization contact information saved.', 'success', undoAction(undo))
  }

  async function savePreferences() {
    const values = preferences ?? savedPreferences
    const undo = captureUndo()
    if (!(await saveOfficerNotificationPreferences(values))) {
      showToast('Unable to save notification preferences.', 'error')
      return
    }
    setPreferences(null)
    showToast('Notification preferences updated.', 'success', undoAction(undo))
  }

  function chooseLogo(event) {
    const file = event.target.files?.[0]
    if (!file) return
    setLogoError('')
    if (!file.type.startsWith('image/')) {
      setLogoError('Choose an image file.')
      event.target.value = ''
      return
    }
    if (file.size > 1_500_000) {
      setLogoError('Choose an image smaller than 1.5 MB.')
      event.target.value = ''
      return
    }

    // =========================================================================
    // [GOOGLE DRIVE API PLACEHOLDER - ORGANIZATION LOGO IMAGE SELECTION]
    // Insert Google Drive API upload logic here if you want to upload `file`
    // directly to a Google Drive folder and store the returned `webContentLink`
    // or `https://drive.google.com/uc?id=${driveFileId}` in `pendingLogo`.
    //
    //   ...
    //
    // =========================================================================

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setPendingLogo(reader.result)
      else setLogoError('Unable to preview this image. Choose another file.')
    }
    reader.onerror = () => setLogoError('Unable to read this image. Choose another file.')
    reader.readAsDataURL(file)
  }

  async function commitLogo() {
    const undo = captureUndo()
    if (!pendingLogo || !(await updateOfficerOrganizationLogo(pendingLogo))) {
      setLogoError('Unable to save the logo. Choose another image and try again.')
      return
    }
    setLogoOpen(false)
    setPendingLogo('')
    showToast('Organization logo updated.', 'success', undoAction(undo))
  }

  async function removeLogo() {
    const undo = captureUndo()
    setRemoveLogoOpen(false)
    if (!(await updateOfficerOrganizationLogo(null))) {
      showToast('Unable to remove the organization logo.', 'error')
      return
    }
    showToast('Organization logo removed.', 'success', undoAction(undo))
  }

  async function submitRequest(event) {
    event.preventDefault()
    if (!requestReason.trim()) {
      setRequestError('A reason is required to submit this request.')
      return
    }
    const defaultAdv = availableReplacementAdvisers[0]
    const resolvedAdviserId = requestType === 'ADVISER_CHANGE'
      ? (requestedAdviserId || (defaultAdv?.adviser_id ?? defaultAdv?.id))
      : undefined
    if (requestType === 'ADVISER_CHANGE' && !resolvedAdviserId) {
      setRequestError('Select a different faculty adviser before submitting your change request.')
      return
    }
    const undo = captureUndo()
    const ok = await submitOfficerOrganizationRequest(
      requestType,
      requestReason,
      resolvedAdviserId
    )
    if (!ok) {
      setRequestError('Unable to submit the request. Ensure a different faculty adviser is available and no pending request is already active.')
      return
    }
    setRequestType('')
    setRequestReason('')
    setRequestError('')
    showToast(requestType === 'ADVISER_CHANGE'
      ? 'Adviser change request submitted for Student Affairs review.'
      : 'Organization deactivation request submitted for Student Affairs review.', 'success', undoAction(undo))
  }

  const statusTone = organization.status === 'ACTIVE' ? 'success'
    : organization.status === 'PENDING' ? 'warning'
      : organization.status === 'SUSPENDED' ? 'danger'
        : 'neutral'

  const savedPrivateAccessForm = {
    privateAccessMode: organization.privateAccessMode || 'INVITE_ONLY',
    privateAccessCode: organization.privateAccessCode || '',
    privateAccessNotes: organization.privateAccessNotes || '',
  }

  async function savePrivateAccessPolicy(event) {
    event.preventDefault()
    const values = privateAccessForm ?? savedPrivateAccessForm
    if (values.privateAccessMode === 'ACCESS_CODE' && String(values.privateAccessCode || '').trim().length < 4) {
      setPrivateAccessError('Enter an access code of at least 4 characters.')
      return
    }
    setPrivateAccessError('')
    const ok = await updateOfficerOrganizationProfile({
      id: organization.id,
      privateAccessMode: values.privateAccessMode,
      privateAccessCode: values.privateAccessMode === 'ACCESS_CODE' ? values.privateAccessCode.trim() : null,
      privateAccessNotes: values.privateAccessNotes?.trim() || null,
    })
    if (!ok) {
      setPrivateAccessError('Unable to save private access policy. Verify your settings permission.')
      return
    }
    setPrivateAccessForm(null)
    showToast('Private organization access policy saved.', 'success')
  }

  return (
    <div className="officer-settings-page">
      <PageHeader
        breadcrumbs={[
          { label: 'Officer Dashboard', to: '/officer/dashboard' },
          { label: 'Organization Settings' },
        ]}
        description="Manage your organization's information, preferences, and account settings."
        title="Organization Settings"
      />

      <SettingsSection title="Organization Information" description="Update the public profile shared across UNIDOS.">
        {!can.editOrgProfile && (
          <PositionAccessNotice
            actionSummary="Updating the official organization name, acronym, category, mission, and vision requires the Edit Organization Profile RBAC permission."
            compact
            officerPermissions={officerPermissions}
            requiredRole="President, Vice President, or an officer granted permission via RBAC"
          />
        )}
        <form className="officer-settings-form" onSubmit={saveOrganization}>
          <div className="officer-settings-field-grid">
            <label>
              <span>Official Organization Name</span>
              <input disabled={!can.editOrgProfile} onChange={(event) => changeOrganizationField('name', event.target.value)} required value={(organizationForm ?? savedOrganizationForm).name} />
            </label>
            <label>
              <span>Acronym</span>
              <input disabled={!can.editOrgProfile} onChange={(event) => changeOrganizationField('acronym', event.target.value)} required value={(organizationForm ?? savedOrganizationForm).acronym} />
            </label>
            <label>
              <span>Organization Category</span>
              <select disabled={!can.editOrgProfile} onChange={(event) => changeOrganizationField('category', event.target.value)} required value={(organizationForm ?? savedOrganizationForm).category}>
                {[...new Set([...organizationCategories, savedOrganizationForm.category])].map((category) => <option key={category}>{category}</option>)}
              </select>
            </label>
            <label className="officer-settings-wide">
              <span>Mission</span>
              <textarea disabled={!can.editOrgProfile} onChange={(event) => changeOrganizationField('mission', event.target.value)} required rows="3" value={(organizationForm ?? savedOrganizationForm).mission} />
            </label>
            <label className="officer-settings-wide">
              <span>Vision</span>
              <textarea disabled={!can.editOrgProfile} onChange={(event) => changeOrganizationField('vision', event.target.value)} required rows="3" value={(organizationForm ?? savedOrganizationForm).vision} />
            </label>
          </div>
          {organizationError && <p className="auth-error" role="alert">{organizationError}</p>}
          {can.editOrgProfile && (
            <div className="officer-settings-actions">
              <Button onClick={() => { setOrganizationForm({ ...savedOrganizationForm }); setOrganizationError('') }} type="button" variant="ghost">Reset</Button>
              <Button onClick={() => (organizationForm ? setDiscardConfirm('organization') : setOrganizationError(''))} type="button" variant="secondary">Cancel</Button>
              <Button type="submit">Save Changes</Button>
            </div>
          )}
        </form>
      </SettingsSection>

      <div className="officer-settings-two-column">
        <SettingsSection title="Organization Logo" description="Upload a square image to represent your organization.">
          <div className="officer-settings-logo-row">
            <div className="officer-settings-logo-frame"><OrganizationLogo acronym={organization.acronym} image={organization.logo} /></div>
            <div className="officer-settings-logo-copy">
              {organization.logo ? <><strong>Current organization logo</strong><span>Displayed in organization spaces across UNIDOS.</span></> : <><strong>No organization logo uploaded.</strong><span>The acronym mark is shown until an image is uploaded.</span></>}
              {can.editOrgProfile ? (
                <div className="officer-settings-actions">
                  <Button onClick={() => { setPendingLogo(''); setLogoError(''); setLogoOpen(true) }} variant="secondary">Upload Logo</Button>
                  {organization.logo && <Button onClick={() => setRemoveLogoOpen(true)} variant="danger">Remove Logo</Button>}
                </div>
              ) : (
                <PositionAccessNotice
                  actionSummary="Uploading or removing the official organization logo is restricted."
                  compact
                  officerPermissions={officerPermissions}
                  requiredRole="the President"
                />
              )}
            </div>
          </div>
        </SettingsSection>

        <SettingsSection title="Faculty Adviser" description="The assigned adviser is managed by Student Affairs.">
          <div className="officer-settings-adviser">
            <span aria-hidden="true" className="officer-settings-adviser-avatar">{getUserInitials(organization.adviser, 'FA')}</span>
            <div><strong>{organization.adviser || 'No adviser assigned'}</strong><span>Assigned Faculty Adviser</span></div>
            <Badge tone={organization.adviser && organization.adviser !== 'Unassigned' ? 'success' : 'warning'}>{organization.adviser && organization.adviser !== 'Unassigned' ? organization.adviserStatus ?? 'ACTIVE' : 'UNASSIGNED'}</Badge>
          </div>
          {can.requestGovernanceChanges ? (
            <Button onClick={() => { const defaultAdv = availableReplacementAdvisers[0]; setRequestType('ADVISER_CHANGE'); setRequestedAdviserId(String(defaultAdv?.adviser_id ?? defaultAdv?.id ?? '')); setRequestReason(''); setRequestError('') }} variant="secondary">Request Adviser Change</Button>
          ) : (
            <PositionAccessNotice
              actionSummary="Submitting formal faculty adviser change requests is restricted."
              compact
              officerPermissions={officerPermissions}
              requiredRole="the President"
            />
          )}
        </SettingsSection>
      </div>

      <SettingsSection title="Organization Status & Membership Type" description="Official status and organization type changes are managed by Student Affairs Administration.">
        <div className="officer-settings-status-grid">
          <div><span>Current Status</span><Badge tone={statusTone}>{organization.status ?? 'PENDING'}</Badge></div>
          <div><span>Accreditation Status</span><Badge tone={organization.accreditationStatus === 'ACCREDITED' ? 'success' : 'warning'}>{organization.accreditationStatus ?? 'PENDING'}</Badge></div>
          <div><span>Organization Type</span><Badge tone={orgTypeMeta.tone}>{orgTypeMeta.label}</Badge></div>
          <div><span>Academic Year</span><strong>{adminSettings?.academicYear ?? 'Not set'}</strong></div>
        </div>
        <p className="muted-copy" style={{ marginTop: '10px' }}>{orgTypeMeta.description}</p>
        {organization.membershipType === 'PRIVATE' && (
          <form className="officer-settings-form" onSubmit={savePrivateAccessPolicy} style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
              <strong>Private Access Policy</strong>
              <Badge tone="warning">{getPrivateAccessModeMeta((privateAccessForm ?? savedPrivateAccessForm).privateAccessMode).shortLabel}</Badge>
            </div>
            <div className="officer-settings-field-grid">
              <label>
                <span>Admission Restriction Mode</span>
                <select
                  disabled={!can.manageOrgSettings}
                  onChange={(e) => setPrivateAccessForm((curr) => ({ ...(curr ?? savedPrivateAccessForm), privateAccessMode: e.target.value }))}
                  value={(privateAccessForm ?? savedPrivateAccessForm).privateAccessMode}
                >
                  {PRIVATE_ACCESS_MODES.map((mode) => (
                    <option key={mode.code} value={mode.code}>{mode.label}</option>
                  ))}
                </select>
              </label>
              {(privateAccessForm ?? savedPrivateAccessForm).privateAccessMode === 'ACCESS_CODE' && (
                <label>
                  <span>Private Access Code (4–64 chars)</span>
                  <input
                    disabled={!can.manageOrgSettings}
                    onChange={(e) => setPrivateAccessForm((curr) => ({ ...(curr ?? savedPrivateAccessForm), privateAccessCode: e.target.value }))}
                    placeholder="e.g., WMSU-2026-PRIVATE"
                    type="text"
                    value={(privateAccessForm ?? savedPrivateAccessForm).privateAccessCode}
                  />
                </label>
              )}
              <label className="officer-settings-wide">
                <span>Private Admission Instructions / Notes</span>
                <textarea
                  disabled={!can.manageOrgSettings}
                  onChange={(e) => setPrivateAccessForm((curr) => ({ ...(curr ?? savedPrivateAccessForm), privateAccessNotes: e.target.value }))}
                  placeholder="Optional guidance displayed to prospective students."
                  rows="2"
                  value={(privateAccessForm ?? savedPrivateAccessForm).privateAccessNotes}
                />
              </label>
            </div>
            {privateAccessError && <p className="auth-error" role="alert">{privateAccessError}</p>}
            {can.manageOrgSettings && (
              <div className="officer-settings-actions">
                <Button type="submit">Save Private Access Policy</Button>
              </div>
            )}
          </form>
        )}
        {['SUSPENDED', 'INACTIVE'].includes(organization.status) && <p className="officer-settings-status-notice" role="status">{organization.suspensionReason || 'This organization is not currently active. Contact Student Affairs for more information.'}</p>}
      </SettingsSection>

      <SettingsSection title="Organization Contact Information" description="Keep official contact details available to your members.">
        {!can.editOrgContact && (
          <PositionAccessNotice
            actionSummary="Updating official email, contact number, and public social media links is a communications responsibility."
            compact
            officerPermissions={officerPermissions}
            requiredRole="the Public Information Officer (PIO)"
          />
        )}
        <form className="officer-settings-form" onSubmit={saveContact}>
          <div className="officer-settings-field-grid">
            <label>
              <span>Official Email</span>
              <input autoComplete="email" disabled={!can.editOrgContact} onChange={(event) => changeContactField('officialEmail', event.target.value)} type="email" value={(contactForm ?? savedContactForm).officialEmail} />
            </label>
            <label>
              <span>Contact Number</span>
              <input autoComplete="tel" disabled={!can.editOrgContact} onChange={(event) => changeContactField('contactNumber', event.target.value)} type="tel" value={(contactForm ?? savedContactForm).contactNumber} />
            </label>
            <label className="officer-settings-wide">
              <span>Official Social Media / Page</span>
              <input disabled={!can.editOrgContact} onChange={(event) => changeContactField('socialMedia', event.target.value)} placeholder="https://... or www...." type="text" value={(contactForm ?? savedContactForm).socialMedia} />
            </label>
          </div>
          {contactError && <p className="auth-error" role="alert">{contactError}</p>}
          {can.editOrgContact && (
            <div className="officer-settings-actions">
              <Button onClick={() => { setContactForm({ ...savedContactForm }); setContactError('') }} type="button" variant="ghost">Reset</Button>
              <Button onClick={() => (contactForm ? setDiscardConfirm('contact') : setContactError(''))} type="button" variant="secondary">Cancel</Button>
              <Button type="submit">Save Changes</Button>
            </div>
          )}
        </form>
      </SettingsSection>

      <SettingsSection title="Notification Preferences" description="Choose which organization updates should generate notifications.">
        {!can.manageOrgSettings && (
          <PositionAccessNotice
            actionSummary="Changing organization-wide notification preferences is restricted."
            compact
            officerPermissions={officerPermissions}
            requiredRole="the President"
          />
        )}
        <div className="officer-settings-preferences">
          {preferenceOptions.map(([key, label]) => {
            const selected = (preferences ?? savedPreferences)[key]
            return <label className="officer-settings-preference" key={key}><span>{label}</span><span className={`officer-settings-toggle${selected ? ' is-on' : ''}`}><span>{selected ? 'ON' : 'OFF'}</span><input aria-label={label} checked={selected} disabled={!can.manageOrgSettings} onChange={(event) => setPreferences((current) => ({ ...(current ?? savedPreferences), [key]: event.target.checked }))} type="checkbox" /></span></label>
          })}
        </div>
        {can.manageOrgSettings && (
          <div className="officer-settings-actions"><Button onClick={() => setPreferences({ membershipRequests: true, eventUpdates: true, documentUpdates: true, adviserApprovalUpdates: true, studentAnnouncements: true })} variant="ghost">Reset</Button><Button onClick={() => (preferences ? setDiscardConfirm('preferences') : null)} variant="secondary">Cancel</Button><Button onClick={savePreferences}>Save Preferences</Button></div>
        )}
      </SettingsSection>

      <SettingsSection title="Organization Access / Permissions" description="Permissions are dynamically enforced based on your active hierarchy position.">
        <div className="officer-settings-access-role">
          <span aria-hidden="true" className="officer-settings-role-icon">
            <Icon name="shield" size={18} />
          </span>
          <div>
            <strong>{officerPermissions.displayTitle}</strong>
            <small>
              {organization.name} · {officerPermissions.committee}
            </small>
          </div>
          <Badge tone={officerPermissions.isAdminOverride ? 'info' : 'crimson'}>
            {officerPermissions.tierLabel}
          </Badge>
        </div>
        <p className="officer-authority-summary" style={{ margin: '10px 0 12px' }}>
          {officerPermissions.summary}
        </p>
        <ul className="officer-settings-permission-list">
          {officerPermissions.grantedLabels.map((permission) => (
            <li key={permission}>
              <span aria-hidden="true" className="officer-settings-check-icon">
                <Icon name="check" size={13} strokeWidth={2.5} />
              </span>
              {permission}
            </li>
          ))}
        </ul>
        {officerPermissions.delegatedNotes.length > 0 && (
          <ul className="officer-settings-delegated-list">
            {officerPermissions.delegatedNotes.map((note) => (
              <li key={note}>
                <Icon name="lock" size={13} />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="officer-settings-help">Hierarchy positions and role permissions are controlled by the Organization President and Student Affairs Administration.</p>
      </SettingsSection>

      {can.manageRolePermissions && (
        <RbacPermissionsManager
          canManageRbac
          onSaveRolePermissions={updateOrganizationRolePermissions}
          organizationId={organization.id}
          organizationName={organization.name}
          rbacMatrix={orgRbacMatrix}
        />
      )}

      <SettingsSection title="Account Security" description="Keep your signed-in UNIDOS officer account protected with a strong password.">
        <div className="officer-settings-danger-row">
          <div>
            <strong>Account Password</strong>
            <span>Signed in as {currentUser?.email || 'Officer Account'}. Update your personal login password anytime.</span>
          </div>
          <Button onClick={() => setPasswordModalOpen(true)} type="button" variant="secondary">
            Change Password
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection title="Danger Zone" description="Organization deactivation requires an approval decision from Student Affairs." variant="officer-settings-danger">
        <div className="officer-settings-danger-row">
          <div>
            <strong>Request Organization Deactivation</strong>
            <span>This submits a request for review. Your organization will not be deactivated immediately.</span>
          </div>
          {can.requestGovernanceChanges ? (
            <Button
              disabled={Boolean(pendingDeactivationRequest)}
              onClick={() => { setRequestType('DEACTIVATION'); setRequestReason(''); setRequestError('') }}
              variant="danger"
            >
              {pendingDeactivationRequest ? 'Deactivation Pending' : 'Request Deactivation'}
            </Button>
          ) : (
            <Badge tone="neutral">President Only</Badge>
          )}
        </div>
        {!can.requestGovernanceChanges && (
          <PositionAccessNotice
            actionSummary="Submitting an organization deactivation request is an executive governance action."
            compact
            officerPermissions={officerPermissions}
            requiredRole="the President"
          />
        )}
        {latestDeactivationRequest && (
          <div className="status-callout status-callout--row" style={{ marginTop: '12px' }}>
            <div>
              <strong>Deactivation Request (#REQ-{latestDeactivationRequest.id})</strong>
              <p style={{ margin: '4px 0 0', fontSize: '13px' }}>
                Reason: {latestDeactivationRequest.reason}
                {latestDeactivationRequest.review_remarks ? ` · Admin remarks: ${latestDeactivationRequest.review_remarks}` : ''}
              </p>
            </div>
            <Badge
              tone={
                latestDeactivationRequest.status === 'APPROVED'
                  ? 'success'
                  : latestDeactivationRequest.status === 'REJECTED'
                    ? 'danger'
                    : 'warning'
              }
            >
              {latestDeactivationRequest.status}
            </Badge>
          </div>
        )}
      </SettingsSection>

      <Modal onClose={() => { setLogoOpen(false); setPendingLogo(''); setLogoError('') }} open={logoOpen} size="md" title="Upload Organization Logo">
        <div className="officer-settings-logo-upload">
          <div className="officer-settings-logo-frame"><OrganizationLogo acronym={organization.acronym} image={pendingLogo || organization.logo} /></div>
          <label className="officer-settings-file-label">Choose image<input accept="image/*" onChange={chooseLogo} type="file" /></label>
          <small>Select a PNG, JPG, SVG, or WebP image up to 1.5 MB.</small>
        </div>
        {logoError && <p className="auth-error" role="alert">{logoError}</p>}
        <div className="officer-settings-actions"><Button onClick={() => { setLogoOpen(false); setPendingLogo(''); setLogoError('') }} variant="secondary">Cancel</Button><Button disabled={!pendingLogo} onClick={commitLogo}>Save Logo</Button></div>
      </Modal>

      <Modal onClose={() => { setRequestType(''); setRequestReason(''); setRequestError('') }} open={Boolean(requestType)} size="md" title={requestType === 'ADVISER_CHANGE' ? 'Request Adviser Change' : 'Request Organization Deactivation'}>
        <form className="officer-settings-request-form" onSubmit={submitRequest}>
          <p>{requestType === 'ADVISER_CHANGE'
            ? 'Changing the assigned faculty adviser requires Student Affairs / Admin approval.'
            : 'Organization deactivation requires Student Affairs / Admin approval. Submitting this request will not immediately deactivate or delete your organization.'}</p>
          {requestType === 'ADVISER_CHANGE' && availableReplacementAdvisers.length > 0 && (
            <div className="form-field">
              <span>Requested Faculty Adviser</span>
              <SearchableSelect
                allowClear={false}
                onChange={(nextVal) => setRequestedAdviserId(nextVal)}
                options={availableReplacementAdvisers.map((adv) => {
                  const advId = adv.adviser_id ?? adv.id
                  const unitLabel = adv.college_acronym || adv.college_name || adv.department_name || 'Faculty'
                  return {
                    value: String(advId),
                    label: `${adv.last_name}, ${adv.first_name}`,
                    sublabel: [unitLabel, adv.email].filter(Boolean).join(' · '),
                  }
                })}
                placeholder="Search faculty adviser…"
                value={String(requestedAdviserId || '')}
              />
            </div>
          )}
          {requestType === 'ADVISER_CHANGE' && availableReplacementAdvisers.length === 0 && (
            <p className="auth-error" role="alert">No alternative faculty advisers are currently available for reassignment.</p>
          )}
          <label>
            <span>Reason for request</span>
            <textarea onChange={(event) => setRequestReason(event.target.value)} required rows="5" value={requestReason} />
          </label>
          {requestError && <p className="auth-error" role="alert">{requestError}</p>}
          <div className="officer-settings-actions"><Button onClick={() => { setRequestType(''); setRequestReason(''); setRequestError('') }} type="button" variant="secondary">Cancel</Button><Button type="submit">Submit Request</Button></div>
        </form>
      </Modal>
      <ConfirmDialog
        confirmLabel="Save changes"
        message={saveConfirm === 'contact'
          ? 'Are you sure you want to save these changes to your organization’s contact information?'
          : 'Are you sure you want to save these changes to your organization’s official information? Students will see the updated details.'}
        onCancel={() => setSaveConfirm('')}
        onConfirm={() => (saveConfirm === 'contact' ? saveContact({ preventDefault() { } }, true) : saveOrganization({ preventDefault() { } }, true))}
        open={Boolean(saveConfirm)}
        title="Save changes?"
      />
      <ConfirmDialog
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        message="You have unsaved changes. Are you sure you want to discard them?"
        onCancel={() => setDiscardConfirm('')}
        onConfirm={() => {
          if (discardConfirm === 'organization') { setOrganizationForm(null); setOrganizationError('') }
          if (discardConfirm === 'contact') { setContactForm(null); setContactError('') }
          if (discardConfirm === 'preferences') { setPreferences(null) }
          setDiscardConfirm('')
          showToast('Unsaved changes discarded.', 'info')
        }}
        open={Boolean(discardConfirm)}
        tone="danger"
        title="Discard unsaved changes?"
      />
      <ConfirmDialog
        confirmLabel="Remove logo"
        message="Are you sure you want to remove the organization logo? Your acronym will be shown instead."
        onCancel={() => setRemoveLogoOpen(false)}
        onConfirm={removeLogo}
        open={removeLogoOpen}
        title="Remove organization logo"
        tone="danger"
      />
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
