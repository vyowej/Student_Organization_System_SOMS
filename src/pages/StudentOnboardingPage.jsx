/**
 * First-Login Account Activation & COR Upload Page (`/activate-account`)
 *
 * Adviser-provisioned student accounts start as `INACTIVE`. On first login,
 * the student is routed here (restricted from all other portal modules) to:
 *   1. Replace their temporary password with a personal password
 *   2. Upload and confirm their Certificate of Registration (COR) image
 * Submitting transitions the account to `PENDING` for Student Affairs Admin
 * verification. Once approved (`ACTIVE`), full Student/Officer access unlocks.
 */
import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import { useAuth } from '../context/useAuth.js'
import { dashboardByRole } from '../data/navigation.js'
import { resolveUserLandingPath } from '../data/orgWorkspace.js'

const MAX_COR_BYTES = 5 * 1024 * 1024
const ALLOWED_COR_EXT = /\.(jpe?g|png|webp)$/i

export default function StudentOnboardingPage() {
  const { currentUser, authLoading, logout } = useAuth()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [corFileName, setCorFileName] = useState('')
  const [corFileData, setCorFileData] = useState('')
  const [corConfirmed, setCorConfirmed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [completedMessage, setCompletedMessage] = useState('')

  if (authLoading) {
    return (
      <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        Loading…
      </div>
    )
  }

  if (completedMessage) {
    return (
      <div style={{ maxWidth: '560px', margin: '40px auto', padding: '0 16px' }}>
        <Card className="adviser-panel" style={{ padding: '28px', display: 'grid', gap: '16px' }}>
          <Badge tone="success">Submitted for Admin Verification</Badge>
          <h1 style={{ margin: 0, fontSize: '22px' }}>Account Activation Submitted</h1>
          <p style={{ margin: 0, lineHeight: 1.6, color: '#4e4046' }}>{completedMessage}</p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
            <Link className="button button-primary" to="/login">
              Return to Sign In
            </Link>
          </div>
        </Card>
      </div>
    )
  }

  if (!currentUser) {
    return <Navigate replace to="/login" />
  }

  if (currentUser.status === 'ACTIVE' && !currentUser.onboardingRequired) {
    return <Navigate replace to={resolveUserLandingPath(currentUser, dashboardByRole)} />
  }

  function handleCorFileChange(event) {
    setError('')
    const file = event.target.files?.[0]
    if (!file) {
      setCorFileName('')
      setCorFileData('')
      setCorConfirmed(false)
      return
    }
    if (!ALLOWED_COR_EXT.test(file.name)) {
      setError('COR must be a valid image file (JPG, JPEG, PNG, or WEBP).')
      return
    }
    if (file.size > MAX_COR_BYTES) {
      setError('COR image must be smaller than 5 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setCorFileName(file.name)
      setCorFileData(String(reader.result || ''))
      setCorConfirmed(false)
    }
    reader.onerror = () => {
      setError('Unable to read the selected COR image file.')
    }
    reader.readAsDataURL(file)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters long.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.')
      return
    }
    if (!corFileName || !corFileData) {
      setError('Please upload a clear photo of your Certificate of Registration (COR).')
      return
    }
    if (!corConfirmed) {
      setError('Please confirm that your COR image preview is clear and readable.')
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch('/api/users/onboarding/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          new_password: newPassword,
          cor_file_name: corFileName,
          cor_file_data: corFileData,
          cor_confirmed: corConfirmed,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(data.error || 'Unable to complete account activation.')
        setSubmitting(false)
        return
      }
      await logout?.()
      setCompletedMessage(
        data.message ||
          'Your password has been updated and your COR has been submitted for Student Affairs Admin verification. You can sign in to the full portal once approved.'
      )
    } catch (err) {
      setError(err.message || 'Network error while completing activation.')
    } finally {
      setSubmitting(false)
    }
  }

  const memberships = Array.isArray(currentUser.memberships) ? currentUser.memberships : []

  return (
    <div style={{ maxWidth: '640px', margin: '32px auto', padding: '0 16px' }}>
      <Card className="adviser-panel" style={{ padding: '28px', display: 'grid', gap: '18px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <div>
            <Badge tone="warning">Account Activation Required</Badge>
            <h1 style={{ margin: '8px 0 4px', fontSize: '22px' }}>Complete Your Student Account</h1>
            <p style={{ margin: 0, fontSize: '14px', color: '#5b5258' }}>
              Set your personal password and upload your Certificate of Registration (COR) for Student Affairs verification.
            </p>
          </div>
          <Button onClick={() => logout?.()} size="sm" type="button" variant="secondary">
            Sign Out
          </Button>
        </div>

        <div style={{ padding: '14px', background: '#faf5f6', borderRadius: '10px', border: '1px solid #ece3e6', display: 'grid', gap: '6px', fontSize: '13.5px' }}>
          <div><strong>Name:</strong> {currentUser.firstName} {currentUser.lastName}</div>
          <div><strong>Student Number:</strong> {currentUser.studentNumber || currentUser.studentId || '—'}</div>
          <div><strong>WMSU Email:</strong> {currentUser.email}</div>
          {currentUser.program && <div><strong>Program:</strong> {currentUser.program} {currentUser.yearLevel ? `· ${currentUser.yearLevel}` : ''}</div>}
          {memberships.length > 0 && (
            <div>
              <strong>Assigned Organization(s):</strong>{' '}
              {memberships.map((m) => `${m.organizationName} (${m.positionTitle || m.position})`).join(', ')}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '14px' }}>
          <div className="admin-modal-two-col">
            <label className="form-field">
              <span>New Password <span aria-hidden="true" className="required-asterisk">*</span></span>
              <input
                autoComplete="new-password"
                className="input"
                minLength={6}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 6 characters"
                required
                type="password"
                value={newPassword}
              />
            </label>
            <label className="form-field">
              <span>Confirm New Password <span aria-hidden="true" className="required-asterisk">*</span></span>
              <input
                autoComplete="new-password"
                className="input"
                minLength={6}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                required
                type="password"
                value={confirmPassword}
              />
            </label>
          </div>

          <div className="form-field">
            <label htmlFor="onboarding-cor-input">
              Certificate of Registration (COR) Image <span aria-hidden="true" className="required-asterisk">*</span>
            </label>
            <input
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              className="input"
              id="onboarding-cor-input"
              onChange={handleCorFileChange}
              required
              type="file"
            />
            <small style={{ color: '#6d6570' }}>Accepted formats: JPG, PNG, WEBP (max 5 MB).</small>
          </div>

          {corFileData && (
            <div style={{ display: 'grid', gap: '10px', padding: '12px', border: '1px solid #e7ccd5', borderRadius: '10px', background: '#fdf9fa' }}>
              <strong style={{ fontSize: '13px' }}>COR Preview ({corFileName})</strong>
              <img
                alt="Uploaded COR preview"
                src={corFileData}
                style={{ maxHeight: '260px', width: '100%', objectFit: 'contain', borderRadius: '8px', background: '#fff' }}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                <input
                  checked={corConfirmed}
                  onChange={(e) => setCorConfirmed(e.target.checked)}
                  type="checkbox"
                />
                I confirm that this COR image is clear, authentic, and shows my current enrollment details.
              </label>
            </div>
          )}

          {error && <p className="auth-error" role="alert">{error}</p>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <Button disabled={submitting} type="submit" variant="primary">
              {submitting ? 'Submitting Activation…' : 'Set Password & Submit COR for Approval'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
