/**
 * Student Profile Page (`/student/profile`)
 *
 * Dedicated profile workspace for verified WMSU students (and dual Student–Officers):
 * - Displays standardized identity banner, verified student credentials, and activity metrics
 * - Allows updating personal name fields, academic program, and year level
 * - Shows COR verification status & interactive COR document preview
 * - Lists organization memberships & officer seats with direct switching to the Officer Portal
 * - Provides self-service account password change via ChangePasswordModal
 */
import { useMemo, useState } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import CorDocumentPreview from '../components/ui/CorDocumentPreview.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Icon from '../components/ui/Icon.jsx'
import SearchableSelect from '../components/ui/SearchableSelect.jsx'
import { UserProfileBanner } from '../components/ui/UserAvatar.jsx'
import { useToast } from '../components/ui/useToast.js'
import ChangePasswordModal from '../components/auth/ChangePasswordModal.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import { useAuth } from '../context/useAuth.js'
import { formatDisplayName } from '../data/displayName.js'
import { YEAR_LEVEL_OPTIONS, normalizeYearLevelOption } from '../data/officerHierarchy.js'
import { getMembershipTypeMeta } from '../data/organizationTypes.js'
import { hasOfficerAccess } from '../data/orgWorkspace.js'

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

function buildInitialForm(user) {
  return {
    firstName: user?.firstName || '',
    middleName: user?.middleName || '',
    lastName: user?.lastName || '',
    suffix: user?.suffix || '',
    program: user?.programName || user?.program || '',
    yearLevel: user?.yearLevel ? normalizeYearLevelOption(user.yearLevel) : '1st Year',
  }
}

export default function StudentProfilePage() {
  const { currentUser, updateOwnProfile, setActiveRole } = useAuth()
  const outletCtx = useOutletContext() || {}
  const navigate = useNavigate()
  const { showToast } = useToast()

  const academicPrograms = useMemo(
    () => (Array.isArray(outletCtx.academicPrograms) ? outletCtx.academicPrograms : []),
    [outletCtx.academicPrograms],
  )
  const changeOwnPassword = outletCtx.changeOwnPassword
  const refreshPortalData = outletCtx.refreshPortalData

  const initialSnapshot = useMemo(() => buildInitialForm(currentUser), [currentUser])
  const [draft, setDraft] = useState(null)
  const form = draft ?? initialSnapshot
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [passwordModalOpen, setPasswordModalOpen] = useState(false)

  function updateFormField(field, value) {
    setDraft((prev) => ({ ...(prev ?? initialSnapshot), [field]: value }))
  }

  const myMemberships = useMemo(
    () => (outletCtx.studentMemberships || []).filter((m) => matchesStudentUser(m, currentUser)),
    [outletCtx.studentMemberships, currentUser],
  )

  const myRejectedApps = useMemo(
    () =>
      (outletCtx.studentApplications || []).filter(
        (app) =>
          app.status === 'REJECTED' &&
          !myMemberships.some((m) => String(m.organizationId) === String(app.organizationId)),
      ),
    [outletCtx.studentApplications, myMemberships],
  )

  const myRegistrations = useMemo(
    () =>
      (outletCtx.studentRegistrations || []).filter(
        (r) =>
          r.status !== 'CANCELLED' &&
          (String(r.userId) === String(currentUser?.id) ||
            (currentUser?.studentNumber && String(r.studentId) === String(currentUser.studentNumber))),
      ),
    [outletCtx.studentRegistrations, currentUser],
  )

  const activeMemberships = myMemberships.filter((m) => m.status === 'ACTIVE')
  const pendingMemberships = myMemberships.filter((m) => m.status === 'PENDING')
  const attendedCount = myRegistrations.filter((r) => r.attendanceStatus === 'ATTENDED').length

  const officerSeats = useMemo(() => {
    const byOrg = new Map()
    for (const roleItem of currentUser?.organizationRoles || []) {
      const orgId = roleItem.organizationId ?? roleItem.organization_id
      if (!orgId) continue
      byOrg.set(String(orgId), {
        organizationId: orgId,
        organizationName: roleItem.organizationName || roleItem.organization_name || `Organization #${orgId}`,
        acronym: roleItem.acronym || roleItem.organizationAcronym || '',
        position: roleItem.position || roleItem.rawPosition || 'Officer',
        committee: roleItem.committee || '',
      })
    }
    for (const membership of activeMemberships) {
      const isOfficerSeat =
        membership.isOfficer ||
        (membership.rawPosition && String(membership.rawPosition).toUpperCase() !== 'MEMBER')
      if (!isOfficerSeat || !membership.organizationId) continue
      if (!byOrg.has(String(membership.organizationId))) {
        byOrg.set(String(membership.organizationId), {
          organizationId: membership.organizationId,
          organizationName: membership.organizationName || `Organization #${membership.organizationId}`,
          acronym: membership.organizationAcronym || '',
          position: membership.position || membership.rawPosition || 'Officer',
          committee: membership.committee || '',
        })
      }
    }
    return [...byOrg.values()]
  }, [currentUser?.organizationRoles, activeMemberships])

  const canOpenOfficerPortal = hasOfficerAccess(currentUser) || officerSeats.length > 0
  const primaryOfficerSeat = officerSeats[0] || null

  const isDirty =
    form.firstName.trim() !== initialSnapshot.firstName.trim() ||
    form.middleName.trim() !== initialSnapshot.middleName.trim() ||
    form.lastName.trim() !== initialSnapshot.lastName.trim() ||
    form.suffix.trim() !== initialSnapshot.suffix.trim() ||
    form.program.trim() !== initialSnapshot.program.trim() ||
    form.yearLevel !== initialSnapshot.yearLevel

  function openOfficerPortal(targetOrgId) {
    const orgId = targetOrgId ?? primaryOfficerSeat?.organizationId ?? currentUser?.organizationId
    setActiveRole('OFFICER', orgId)
    navigate('/officer/dashboard')
  }

  async function handleProfileSubmit(event) {
    event.preventDefault()
    setFormError('')

    const firstName = form.firstName.trim()
    const lastName = form.lastName.trim()
    if (!firstName || !lastName) {
      setFormError('First name and last name are required.')
      return
    }

    const matchedProgram = academicPrograms.find(
      (p) =>
        String(p.name || '').toLowerCase() === form.program.trim().toLowerCase() ||
        String(p.acronym || '').toLowerCase() === form.program.trim().toLowerCase(),
    )

    setSaving(true)
    try {
      const programChanged = form.program.trim() !== initialSnapshot.program.trim()
      const result = await updateOwnProfile({
        first_name: firstName,
        middle_name: form.middleName.trim(),
        last_name: lastName,
        suffix: form.suffix.trim(),
        program_id: matchedProgram ? matchedProgram.id : (programChanged ? null : (currentUser?.programId ?? null)),
        program: form.program.trim() || currentUser?.program || undefined,
        year_level: form.yearLevel,
      })
      if (!result?.ok) {
        setFormError(result?.error || 'Unable to save profile changes.')
        return
      }
      setDraft(null)
      await refreshPortalData?.()
      showToast('Student profile updated successfully.', 'success')
    } finally {
      setSaving(false)
    }
  }

  function handleResetForm() {
    setDraft(null)
    setFormError('')
  }

  const verifiedFacts = [
    { label: 'WMSU Email', value: currentUser?.email || '—' },
    { label: 'Student Number', value: currentUser?.studentNumber || currentUser?.studentId || '—' },
    { label: 'College', value: currentUser?.college || 'Western Mindanao State University' },
    { label: 'Department', value: currentUser?.department || '—' },
    { label: 'Account Status', value: currentUser?.status || 'ACTIVE' },
    {
      label: 'Portal Access',
      value: canOpenOfficerPortal ? 'Student Portal & Organization Officer Portal' : 'Student Portal',
    },
  ]

  return (
    <div className="adviser-page student-profile-page">
      <PageHeader
        actions={(
          <>
            {canOpenOfficerPortal && (
              <Button
                onClick={() => openOfficerPortal()}
                type="button"
                variant="primary"
              >
                Switch to Officer Portal <Icon name="arrow-right" size={14} />
              </Button>
            )}
            <Button
              onClick={() => setPasswordModalOpen(true)}
              type="button"
              variant="secondary"
            >
              Change Password
            </Button>
          </>
        )}
        breadcrumbs={[
          { label: 'Student Dashboard', to: '/student/dashboard' },
          { label: 'My Profile' },
        ]}
        description="View and update your verified WMSU student profile, COR credentials, memberships, and account security."
        title="My Student Profile"
      />

      <Card className="adviser-panel student-profile-hero-card">
        <UserProfileBanner
          activePortalRole="Student"
          extraBadges={(
            <>
              <Badge tone="success">
                {currentUser?.hasCor || currentUser?.corFileName ? 'COR VERIFIED' : currentUser?.status || 'ACTIVE'}
              </Badge>
              {primaryOfficerSeat && (
                <Badge tone="info">
                  Officer · {primaryOfficerSeat.position}
                </Badge>
              )}
            </>
          )}
          user={currentUser}
        />

        <div className="student-profile-summary-grid">
          <div className="student-profile-metric">
            <span>Active Organizations</span>
            <strong className="tabular-nums">{activeMemberships.length}</strong>
            <small>{pendingMemberships.length > 0 ? `${pendingMemberships.length} pending application` : 'Verified memberships'}</small>
          </div>
          <div className="student-profile-metric">
            <span>Officer Positions</span>
            <strong className="tabular-nums">{officerSeats.length}</strong>
            <small>{officerSeats.length > 0 ? 'Dual Officer & Student access' : 'Regular student account'}</small>
          </div>
          <div className="student-profile-metric">
            <span>Registered Events</span>
            <strong className="tabular-nums">{myRegistrations.length}</strong>
            <small>Campus &amp; org activities</small>
          </div>
          <div className="student-profile-metric">
            <span>Events Attended</span>
            <strong className="tabular-nums">{attendedCount}</strong>
            <small>Recorded check-ins</small>
          </div>
        </div>
      </Card>

      <div className="adviser-dashboard-columns student-profile-columns">
        <Card className="adviser-panel">
          <div className="adviser-panel-heading">
            <div>
              <h2>Personal &amp; Academic Details</h2>
              <p>Keep your display name, academic program, and year level up to date.</p>
            </div>
            <Badge tone="neutral">Self-Service</Badge>
          </div>

          <form className="student-profile-form" onSubmit={handleProfileSubmit}>
            <div className="student-profile-form-grid">
              <label className="form-field" htmlFor="student-profile-first-name">
                <span>First Name <span aria-hidden="true" className="required-asterisk">*</span></span>
                <input
                  className="input"
                  id="student-profile-first-name"
                  onChange={(event) => updateFormField('firstName', event.target.value)}
                  required
                  type="text"
                  value={form.firstName}
                />
              </label>

              <label className="form-field" htmlFor="student-profile-middle-name">
                <span>Middle Name</span>
                <input
                  className="input"
                  id="student-profile-middle-name"
                  onChange={(event) => updateFormField('middleName', event.target.value)}
                  placeholder="Optional"
                  type="text"
                  value={form.middleName}
                />
              </label>

              <label className="form-field" htmlFor="student-profile-last-name">
                <span>Last Name <span aria-hidden="true" className="required-asterisk">*</span></span>
                <input
                  className="input"
                  id="student-profile-last-name"
                  onChange={(event) => updateFormField('lastName', event.target.value)}
                  required
                  type="text"
                  value={form.lastName}
                />
              </label>

              <label className="form-field" htmlFor="student-profile-suffix">
                <span>Suffix</span>
                <input
                  className="input"
                  id="student-profile-suffix"
                  onChange={(event) => updateFormField('suffix', event.target.value)}
                  placeholder="e.g., Jr., III"
                  type="text"
                  value={form.suffix}
                />
              </label>

              <div className="form-field student-profile-field-full">
                <label className="admin-field-label" htmlFor="student-profile-program">
                  Course / Academic Program
                </label>
                <SearchableSelect
                  fallbackToPrograms
                  id="student-profile-program"
                  onChange={(selectedValue) => updateFormField('program', selectedValue)}
                  options={academicPrograms}
                  placeholder="Search your academic program (e.g., BSCS, Nursing)…"
                  value={form.program}
                />
              </div>

              <label className="form-field student-profile-field-full" htmlFor="student-profile-year-level">
                <span>Year Level</span>
                <select
                  className="input"
                  id="student-profile-year-level"
                  onChange={(event) => updateFormField('yearLevel', event.target.value)}
                  value={form.yearLevel}
                >
                  {YEAR_LEVEL_OPTIONS.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {formError && (
              <p className="auth-error" role="alert">
                {formError}
              </p>
            )}

            <div className="student-profile-form-actions">
              <Button
                disabled={!isDirty || saving}
                onClick={handleResetForm}
                type="button"
                variant="secondary"
              >
                Reset
              </Button>
              <Button disabled={!isDirty || saving} type="submit" variant="primary">
                {saving ? 'Saving Changes…' : 'Save Profile Changes'}
              </Button>
            </div>
          </form>

          <div className="student-profile-readonly-section">
            <h3>Verified University Credentials</h3>
            <p className="student-profile-readonly-note">
              Your WMSU email and Student Number are locked to your verified COR record. Contact Student Affairs to request corrections.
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
          {canOpenOfficerPortal && (
            <Card className="adviser-panel student-profile-officer-callout">
              <div className="adviser-panel-heading">
                <div>
                  <h2>Officer Portal Access</h2>
                  <p>You hold an active organization officer role and can switch freely between Officer and Student workspaces.</p>
                </div>
                <Badge tone="crimson">Dual Access</Badge>
              </div>
              {officerSeats.length > 0 && (
                <div className="student-profile-officer-seats">
                  {officerSeats.map((seat) => (
                    <article className="adviser-list-row" key={`seat-${seat.organizationId}`}>
                      <div style={{ minWidth: 0 }}>
                        <strong className="text-wrap-anywhere">{seat.organizationName}</strong>
                        <span>
                          {seat.position}
                          {seat.committee ? ` · ${seat.committee}` : ''}
                        </span>
                      </div>
                      <Button
                        onClick={() => openOfficerPortal(seat.organizationId)}
                        size="sm"
                        type="button"
                        variant="primary"
                      >
                        Open Officer Portal
                      </Button>
                    </article>
                  ))}
                </div>
              )}
              {officerSeats.length === 0 && (
                <Button onClick={() => openOfficerPortal()} type="button" variant="primary">
                  Go to Officer Portal <Icon name="arrow-right" size={14} />
                </Button>
              )}
            </Card>
          )}

          <Card className="adviser-panel">
            <div className="adviser-panel-heading">
              <div>
                <h2>Certificate of Registration (COR)</h2>
                <p>Verified enrollment record associated with your student account.</p>
              </div>
              <Badge tone="success">
                {currentUser?.hasCor || currentUser?.corFileName ? 'VERIFIED' : 'ON FILE'}
              </Badge>
            </div>
            {(currentUser?.dbUserId || currentUser?.id) && (
              <CorDocumentPreview
                endpoint={`/api/users/${currentUser.dbUserId || currentUser.id}/cor`}
                fileName={currentUser?.corFileName || 'COR-document'}
                hasCor={Boolean(currentUser?.hasCor || currentUser?.corFileName)}
                studentName={formatDisplayName(currentUser) || 'Student'}
              />
            )}
          </Card>

          <Card className="adviser-panel">
            <div className="adviser-panel-heading">
              <div>
                <h2>My Organizations &amp; Roles</h2>
                <p>Active memberships, officer positions, and applications.</p>
              </div>
              <Link to="/student/organizations">
                Browse directory <Icon name="arrow-right" size={12} />
              </Link>
            </div>
            {myMemberships.length > 0 || myRejectedApps.length > 0 ? (
              <>
                {myMemberships.map((membership) => {
                  const isOfficerSeat =
                    membership.status === 'ACTIVE' &&
                    (membership.isOfficer || (membership.rawPosition && membership.rawPosition !== 'MEMBER'))
                  const typeMeta = getMembershipTypeMeta(membership.organizationMembershipType)
                  return (
                    <article className="adviser-list-row" key={membership.id}>
                      <div style={{ minWidth: 0 }}>
                        <strong className="text-wrap-anywhere">
                          {membership.organizationName || `Organization #${membership.organizationId}`}
                        </strong>
                        <span>
                          {membership.status === 'PENDING'
                            ? (membership.applicationType === 'OFFICER'
                              ? `Officer Application (${membership.position})`
                              : 'Regular Member Application')
                            : (isOfficerSeat ? `Officer · ${membership.position}` : 'Regular Member')}
                          {' · '}
                          {typeMeta.shortLabel}
                        </span>
                      </div>
                      <Badge tone={membership.status === 'ACTIVE' ? (isOfficerSeat ? 'crimson' : 'success') : 'warning'}>
                        {membership.status === 'ACTIVE' ? (isOfficerSeat ? 'OFFICER' : 'MEMBER') : 'PENDING'}
                      </Badge>
                      <div className="student-profile-row-actions">
                        {isOfficerSeat && (
                          <Button
                            onClick={() => openOfficerPortal(membership.organizationId)}
                            size="sm"
                            type="button"
                            variant="primary"
                          >
                            Officer Side
                          </Button>
                        )}
                        <Link className="button button-secondary button-sm" to={`/student/organizations/${membership.organizationId}`}>
                          View
                        </Link>
                      </div>
                    </article>
                  )
                })}
                {myRejectedApps.map((app) => (
                  <article className="adviser-list-row" key={`rej-${app.id}`}>
                    <div style={{ minWidth: 0 }}>
                      <strong className="text-wrap-anywhere">
                        {app.organizationName || `Organization #${app.organizationId}`}
                      </strong>
                      <span>
                        {app.applicationType === 'OFFICER'
                          ? `Officer Application (${app.desiredRole})`
                          : 'Regular Member Application'}
                      </span>
                    </div>
                    <Badge tone="danger">REJECTED</Badge>
                    <Link className="button button-secondary button-sm" to={`/student/organizations/${app.organizationId}`}>
                      View
                    </Link>
                  </article>
                ))}
              </>
            ) : (
              <EmptyState
                description="Join accredited WMSU organizations to see your memberships and officer roles here."
                icon="users"
                title="No organizations yet"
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
                <h2>Account Security</h2>
                <p>Keep your UNIDOS login credentials protected.</p>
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
