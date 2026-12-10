/**
 * Faculty Adviser Profile Page (`/adviser/profile`)
 *
 * Dedicated profile workspace for WMSU Faculty Advisers & Coordinators:
 * - Displays standardized identity banner with Employee ID and advisement metrics
 * - Allows updating honorific title, personal name fields, and college affiliation
 * - Lists organizations under advisement with direct links to each organization workspace
 * - Provides self-service account password change via ChangePasswordModal
 */
import { useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import ChangePasswordModal from '../components/auth/ChangePasswordModal.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Icon from '../components/ui/Icon.jsx'
import SearchableSelect from '../components/ui/SearchableSelect.jsx'
import { UserProfileBanner } from '../components/ui/UserAvatar.jsx'
import { useToast } from '../components/ui/useToast.js'
import { useAuth } from '../context/useAuth.js'
import { getMembershipTypeMeta } from '../data/organizationTypes.js'

const HONORIFIC_TITLE_SUGGESTIONS = [
  '',
  'Prof.',
  'Dr.',
  'Engr.',
  'Asst. Prof.',
  'Assoc. Prof.',
  'Atty.',
  'Mr.',
  'Ms.',
  'Mrs.',
]

function buildInitialAdviserForm(user) {
  return {
    title: user?.adviserTitle || user?.title || '',
    firstName: user?.firstName || '',
    middleName: user?.middleName || '',
    lastName: user?.lastName || '',
    suffix: user?.suffix || '',
    collegeId: user?.collegeId ? String(user.collegeId) : '',
  }
}

export default function AdviserProfilePage() {
  const { currentUser, updateOwnProfile } = useAuth()
  const outletCtx = useOutletContext() || {}
  const { showToast } = useToast()

  const adminOrganizations = useMemo(
    () => (Array.isArray(outletCtx.adminOrganizations) ? outletCtx.adminOrganizations : []),
    [outletCtx.adminOrganizations],
  )
  const academicColleges = useMemo(
    () => (Array.isArray(outletCtx.academicColleges) ? outletCtx.academicColleges : []),
    [outletCtx.academicColleges],
  )
  const adviserDocuments = useMemo(
    () => (Array.isArray(outletCtx.adviserDocuments) ? outletCtx.adviserDocuments : []),
    [outletCtx.adviserDocuments],
  )
  const adviserReports = useMemo(
    () => (Array.isArray(outletCtx.adviserReports) ? outletCtx.adviserReports : []),
    [outletCtx.adviserReports],
  )
  const officerEvents = useMemo(
    () => (Array.isArray(outletCtx.officerEvents) ? outletCtx.officerEvents : []),
    [outletCtx.officerEvents],
  )
  const officerMembershipRequests = useMemo(
    () => (Array.isArray(outletCtx.officerMembershipRequests) ? outletCtx.officerMembershipRequests : []),
    [outletCtx.officerMembershipRequests],
  )
  const changeOwnPassword = outletCtx.changeOwnPassword
  const refreshPortalData = outletCtx.refreshPortalData

  const initialSnapshot = useMemo(() => buildInitialAdviserForm(currentUser), [currentUser])
  const [draft, setDraft] = useState(null)
  const form = draft ?? initialSnapshot
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [passwordModalOpen, setPasswordModalOpen] = useState(false)

  function updateFormField(field, value) {
    setDraft((prev) => ({ ...(prev ?? initialSnapshot), [field]: value }))
  }

  const isGlobalViewer = Boolean(currentUser?.isGlobalAdmin || currentUser?.role === 'ADMIN')
  const isCoordinator = Boolean(currentUser?.isCoordinator)

  const assignedOrgs = useMemo(() => {
    if (isGlobalViewer) return adminOrganizations
    return adminOrganizations.filter((org) => {
      if (currentUser?.adviserRecordId && String(org.adviserId) === String(currentUser.adviserRecordId)) return true
      if (currentUser?.id && String(org.adviserUserId) === String(currentUser.id)) return true
      if (
        currentUser?.email &&
        org.adviserEmail &&
        String(org.adviserEmail).toLowerCase() === String(currentUser.email).toLowerCase()
      ) {
        return true
      }
      if (
        currentUser?.advisedOrganizations?.some(
          (a) => String(a.organization_id) === String(org.id) || String(a.organizationId) === String(org.id),
        )
      ) {
        return true
      }
      return false
    })
  }, [adminOrganizations, currentUser, isGlobalViewer])

  const assignedOrgIds = useMemo(() => new Set(assignedOrgs.map((org) => String(org.id))), [assignedOrgs])

  const pendingApprovalsCount = useMemo(() => {
    const pendingEvents = officerEvents
      .filter((event) => !event.organizationId || assignedOrgIds.has(String(event.organizationId)))
      .filter((event) => ['SUBMITTED', 'UNDER_REVIEW', 'PENDING'].includes(event.status)).length
    const pendingDocs = adviserDocuments
      .filter((doc) => !doc.organizationId || assignedOrgIds.has(String(doc.organizationId)))
      .filter((doc) => doc.status === 'PENDING').length
    const pendingReports = adviserReports
      .filter((report) => !report.organizationId || assignedOrgIds.has(String(report.organizationId)))
      .filter((report) => report.status === 'PENDING_VERIFICATION').length
    const pendingApps = officerMembershipRequests
      .filter((app) => !app.organizationId || assignedOrgIds.has(String(app.organizationId)))
      .filter((app) => app.status === 'PENDING').length
    return pendingEvents + pendingDocs + pendingReports + pendingApps
  }, [officerEvents, adviserDocuments, adviserReports, officerMembershipRequests, assignedOrgIds])

  const scheduledEventsCount = useMemo(
    () =>
      officerEvents
        .filter((event) => !event.organizationId || assignedOrgIds.has(String(event.organizationId)))
        .filter((event) => ['APPROVED', 'PUBLISHED'].includes(event.status)).length,
    [officerEvents, assignedOrgIds],
  )

  const verifiedReportsCount = useMemo(
    () =>
      adviserReports
        .filter((report) => !report.organizationId || assignedOrgIds.has(String(report.organizationId)))
        .filter((report) => report.status === 'VERIFIED').length,
    [adviserReports, assignedOrgIds],
  )

  const collegeOptions = useMemo(
    () =>
      academicColleges.map((col) => ({
        value: String(col.id),
        label: col.acronym ? `${col.name} (${col.acronym})` : col.name,
        acronym: col.acronym || '',
      })),
    [academicColleges],
  )

  const isDirty =
    form.title.trim() !== initialSnapshot.title.trim() ||
    form.firstName.trim() !== initialSnapshot.firstName.trim() ||
    form.middleName.trim() !== initialSnapshot.middleName.trim() ||
    form.lastName.trim() !== initialSnapshot.lastName.trim() ||
    form.suffix.trim() !== initialSnapshot.suffix.trim() ||
    form.collegeId !== initialSnapshot.collegeId

  async function handleProfileSubmit(event) {
    event.preventDefault()
    setFormError('')

    const firstName = form.firstName.trim()
    const lastName = form.lastName.trim()
    if (!firstName || !lastName) {
      setFormError('First name and last name are required.')
      return
    }

    setSaving(true)
    try {
      const result = await updateOwnProfile({
        title: form.title.trim(),
        first_name: firstName,
        middle_name: form.middleName.trim(),
        last_name: lastName,
        suffix: form.suffix.trim(),
        college_id: form.collegeId ? Number(form.collegeId) : null,
      })
      if (!result?.ok) {
        setFormError(result?.error || 'Unable to save adviser profile changes.')
        return
      }
      setDraft(null)
      await refreshPortalData?.()
      showToast('Adviser profile updated successfully.', 'success')
    } finally {
      setSaving(false)
    }
  }

  function handleResetForm() {
    setDraft(null)
    setFormError('')
  }

  const resolvedCollegeName =
    academicColleges.find((c) => String(c.id) === String(currentUser?.collegeId))?.name ||
    currentUser?.college ||
    'Not specified'

  const verifiedFacts = [
    { label: 'WMSU Email', value: currentUser?.email || '—' },
    { label: 'Employee ID', value: currentUser?.employeeNumber || (currentUser?.adviserRecordId ? `ADV-${currentUser.adviserRecordId}` : '—') },
    { label: 'Academic Title', value: currentUser?.adviserTitle || currentUser?.title || '—' },
    { label: 'College Affiliation', value: resolvedCollegeName },
    {
      label: 'Portal Role',
      value: isCoordinator ? 'Faculty Adviser & Coordinator' : 'Faculty Adviser',
    },
    { label: 'Account Status', value: currentUser?.status || 'ACTIVE' },
  ]

  return (
    <div className="adviser-page student-profile-page">
      <PageHeader
        actions={(
          <>
            {isCoordinator && !isGlobalViewer && (
              <Link className="button button-primary" to="/admin/users">
                Manage Advisers <Icon name="arrow-right" size={14} />
              </Link>
            )}
            <Button onClick={() => setPasswordModalOpen(true)} type="button" variant="secondary">
              Change Password
            </Button>
          </>
        )}
        breadcrumbs={[
          { label: 'Adviser Dashboard', to: '/adviser/dashboard' },
          { label: 'My Profile' },
        ]}
        description="Manage your faculty adviser details, college affiliation, assigned organizations, and account security."
        title="My Adviser Profile"
      />

      <Card className="adviser-panel student-profile-hero-card">
        <UserProfileBanner
          activePortalRole="Organization Adviser"
          extraBadges={(
            <>
              <Badge tone="success">{currentUser?.status || 'ACTIVE'}</Badge>
              <Badge tone="neutral">
                {assignedOrgs.length} Assigned {assignedOrgs.length === 1 ? 'Org' : 'Orgs'}
              </Badge>
            </>
          )}
          user={currentUser}
        />

        <div className="student-profile-summary-grid">
          <div className="student-profile-metric">
            <span>Organizations Advised</span>
            <strong className="tabular-nums">{assignedOrgs.length}</strong>
            <small>Active student organizations</small>
          </div>
          <div className="student-profile-metric">
            <span>Pending Approvals</span>
            <strong className="tabular-nums">{pendingApprovalsCount}</strong>
            <small>Items awaiting your review</small>
          </div>
          <div className="student-profile-metric">
            <span>Scheduled Activities</span>
            <strong className="tabular-nums">{scheduledEventsCount}</strong>
            <small>Approved &amp; published events</small>
          </div>
          <div className="student-profile-metric">
            <span>Verified Reports</span>
            <strong className="tabular-nums">{verifiedReportsCount}</strong>
            <small>Accomplishment reports</small>
          </div>
        </div>
      </Card>

      <div className="adviser-dashboard-columns student-profile-columns">
        <Card className="adviser-panel">
          <div className="adviser-panel-heading">
            <div>
              <h2>Faculty &amp; Personal Details</h2>
              <p>Keep your academic title, display name, and college affiliation up to date.</p>
            </div>
            <Badge tone="neutral">Self-Service</Badge>
          </div>

          <form className="student-profile-form" onSubmit={handleProfileSubmit}>
            <div className="student-profile-form-grid">
              <label className="form-field student-profile-field-full" htmlFor="adviser-profile-title">
                <span>Academic / Honorific Title</span>
                <select
                  className="input"
                  id="adviser-profile-title"
                  onChange={(event) => updateFormField('title', event.target.value)}
                  value={HONORIFIC_TITLE_SUGGESTIONS.includes(form.title) ? form.title : ''}
                >
                  <option value="">None / Not specified</option>
                  {HONORIFIC_TITLE_SUGGESTIONS.filter(Boolean).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field" htmlFor="adviser-profile-first-name">
                <span>First Name <span aria-hidden="true" className="required-asterisk">*</span></span>
                <input
                  className="input"
                  id="adviser-profile-first-name"
                  onChange={(event) => updateFormField('firstName', event.target.value)}
                  required
                  type="text"
                  value={form.firstName}
                />
              </label>

              <label className="form-field" htmlFor="adviser-profile-middle-name">
                <span>Middle Name</span>
                <input
                  className="input"
                  id="adviser-profile-middle-name"
                  onChange={(event) => updateFormField('middleName', event.target.value)}
                  placeholder="Optional"
                  type="text"
                  value={form.middleName}
                />
              </label>

              <label className="form-field" htmlFor="adviser-profile-last-name">
                <span>Last Name <span aria-hidden="true" className="required-asterisk">*</span></span>
                <input
                  className="input"
                  id="adviser-profile-last-name"
                  onChange={(event) => updateFormField('lastName', event.target.value)}
                  required
                  type="text"
                  value={form.lastName}
                />
              </label>

              <label className="form-field" htmlFor="adviser-profile-suffix">
                <span>Suffix</span>
                <input
                  className="input"
                  id="adviser-profile-suffix"
                  onChange={(event) => updateFormField('suffix', event.target.value)}
                  placeholder="e.g., Jr., PhD"
                  type="text"
                  value={form.suffix}
                />
              </label>

              <div className="form-field student-profile-field-full">
                <label className="admin-field-label" htmlFor="adviser-profile-college">
                  College Affiliation
                </label>
                <SearchableSelect
                  emptyOptionLabel="No college selected"
                  emptyOptionValue=""
                  id="adviser-profile-college"
                  onChange={(selectedValue) => updateFormField('collegeId', selectedValue)}
                  options={collegeOptions}
                  placeholder="Search and select your college…"
                  value={form.collegeId}
                />
              </div>
            </div>

            {formError && (
              <p className="auth-error" role="alert">
                {formError}
              </p>
            )}

            <div className="student-profile-form-actions">
              <Button disabled={!isDirty || saving} onClick={handleResetForm} type="button" variant="secondary">
                Reset
              </Button>
              <Button disabled={!isDirty || saving} type="submit" variant="primary">
                {saving ? 'Saving Changes…' : 'Save Profile Changes'}
              </Button>
            </div>
          </form>

          <div className="student-profile-readonly-section">
            <h3>Verified Faculty Credentials</h3>
            <p className="student-profile-readonly-note">
              Your WMSU email and Employee ID are managed by Student Affairs. Contact the administrator for official credential updates.
            </p>
            <div className="student-profile-facts-grid">
              {verifiedFacts.map((item) => (
                <div className="student-profile-fact-item" key={item.label}>
                  <small>{item.label}</small>
                  <strong className="text-wrap-anywhere">{item.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <div className="student-profile-side-stack">
          <Card className="adviser-panel">
            <div className="adviser-panel-heading">
              <div>
                <h2>Organizations Under Advisement</h2>
                <p>Student organizations currently assigned to your supervision.</p>
              </div>
              <Link to="/adviser/organizations">
                View all <Icon name="arrow-right" size={12} />
              </Link>
            </div>
            {assignedOrgs.length > 0 ? (
              assignedOrgs.slice(0, 8).map((org) => {
                const typeMeta = getMembershipTypeMeta(org.membershipType)
                return (
                  <article className="adviser-list-row" key={org.id}>
                    <div style={{ minWidth: 0 }}>
                      <strong className="text-wrap-anywhere">{org.name}</strong>
                      <span>
                        {org.acronym || 'ORG'} · {org.category || 'Organization'} · {typeMeta.shortLabel}
                      </span>
                    </div>
                    <Badge tone={org.status === 'ACTIVE' ? 'success' : 'warning'}>{org.status || 'ACTIVE'}</Badge>
                    <Link className="button button-secondary button-sm" to={`/adviser/organizations/${org.id}`}>
                      Open
                    </Link>
                  </article>
                )
              })
            ) : (
              <EmptyState
                description="No student organizations are currently assigned to your adviser account."
                icon="users"
                title="No assigned organizations yet"
              >
                <Link className="button button-primary button-sm" to="/adviser/organizations">
                  View Organizations
                </Link>
              </EmptyState>
            )}
          </Card>

          <Card className="adviser-panel">
            <div className="adviser-panel-heading">
              <div>
                <h2>Account Security</h2>
                <p>Keep your UNIDOS faculty login credentials protected.</p>
              </div>
              <Badge tone="success">{currentUser?.status || 'ACTIVE'}</Badge>
            </div>
            <div className="student-profile-security-row">
              <div>
                <strong>Account Password</strong>
                <p>Update your password anytime using your current credentials.</p>
              </div>
              <Button onClick={() => setPasswordModalOpen(true)} size="sm" type="button" variant="secondary">
                Change Password
              </Button>
            </div>
          </Card>
        </div>
      </div>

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
