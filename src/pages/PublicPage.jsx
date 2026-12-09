import { useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import Card from '../components/ui/Card.jsx'
import Input from '../components/ui/Input.jsx'
import Button from '../components/ui/Button.jsx'
import SearchableSelect from '../components/ui/SearchableSelect.jsx'
import { useToast } from '../components/ui/useToast.js'
import { useAuth } from '../context/useAuth.js'
import { usePortalData } from '../context/usePortalData.js'
import { dashboardByRole } from '../data/navigation.js'
import { resolveUserLandingPath } from '../data/orgWorkspace.js'
import { isValidEmail, isWmsuEmail } from '../data/displayName.js'
import {
  OFFICER_HIERARCHY,
  ORGANIZATION_COMMITTEES,
  YEAR_LEVEL_OPTIONS,
  applyNumericStudentIdPaste,
  getHierarchyEntry,
  readFileAsDataUrl,
  sanitizeNumericStudentId,
} from '../data/officerHierarchy.js'
import { validateUploadFile } from '../data/fileDownload.js'
import WmsuLogo from '../components/ui/WmsuLogo.jsx'
import Icon from '../components/ui/Icon.jsx'
import LandingPage from './LandingPage.jsx'

const TEACHER_TITLES = [
  '',
  'Mr.',
  'Ms.',
  'Mrs.',
  'Engr.',
  'Inst.',
  'Asst. Prof.',
  'Asso. Prof.',
  'Prof.',
  'Dr.',
]

function PasswordVisibilityIcon({ visible }) {
  return <Icon name={visible ? 'eye-off' : 'eye'} size={20} />
}

function AuthenticationPage({ page }) {
  const {
    login,
    registerStudent,
    resubmitStudentRegistration,
    checkEmailAvailability,
    registerTeacher,
    requestPasswordReset,
    sendPasswordResetOtp,
    verifyPasswordResetOtp,
  } = useAuth()
  const {
    academicColleges = [],
    academicDepartments = [],
    academicPrograms = [],
    studentOrganizations = [],
    refreshPortalData,
  } = usePortalData()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()

  const accountType =
    location.pathname.endsWith('/teacher') ||
    String(searchParams.get('role') || '').toLowerCase() === 'teacher'
      ? 'TEACHER'
      : 'STUDENT'
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showLoginPassword, setShowLoginPassword] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Forgot password state (2 modes: EMAIL_OTP with ID verification step, REQUEST_ADMIN)
  const [resetMode, setResetMode] = useState('EMAIL_OTP')
  const [otpSent, setOtpSent] = useState(false)
  const [otpRequiresId, setOtpRequiresId] = useState(true)
  const [otpIdLabel, setOtpIdLabel] = useState('Student Number or Employee Number')
  const [otpCode, setOtpCode] = useState('')
  const [resetIdNumber, setResetIdNumber] = useState('')
  const [resetReason, setResetReason] = useState('')
  const [resetNewPassword, setResetNewPassword] = useState('')
  const [resetConfirmPassword, setResetConfirmPassword] = useState('')
  const [showResetPassword, setShowResetPassword] = useState(false)
  const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false)
  const [resetCompleted, setResetCompleted] = useState(false)

  const [registrationStep, setRegistrationStep] = useState(1)
  const isResubmitMode = searchParams.get('resubmit') === '1'
  const prefillEmail = searchParams.get('email') || ''
  const corInputRef = useRef(null)
  const [pendingSubmitted, setPendingSubmitted] = useState(false)
  const [loginRejection, setLoginRejection] = useState(null)
  const [form, setForm] = useState({
    title: '',
    lastName: '',
    firstName: '',
    middleName: '',
    studentId: '',
    employeeNumber: '',
    email: prefillEmail,
    password: '',
    confirmPassword: '',
    program: '',
    programId: '',
    collegeId: '',
    departmentId: '',
    yearLevel: '1st Year',
    organizationId: '',
    position: 'OTHER_OFFICER',
    committee: 'Programs & Events Committee',
    corFileName: '',
    corFileData: null,
    corConfirmed: false,
  })

  const organizationOptions = useMemo(
    () =>
      studentOrganizations.map((org) => ({
        value: String(org.id),
        label: org.acronym ? `${org.acronym} — ${org.name}` : org.name,
        acronym: org.acronym || '',
        sublabel: [org.category, org.college].filter(Boolean).join(' · '),
      })),
    [studentOrganizations]
  )

  const collegeOptions = useMemo(
    () =>
      academicColleges.map((col) => ({
        value: String(col.id),
        label: col.acronym ? `${col.acronym} — ${col.name}` : col.name,
        acronym: col.acronym || '',
      })),
    [academicColleges]
  )

  const departmentOptions = useMemo(() => {
    const filtered = form.collegeId
      ? academicDepartments.filter((d) => String(d.college_id) === String(form.collegeId))
      : academicDepartments
    return filtered.map((dept) => ({
      value: String(dept.id),
      label: dept.acronym ? `${dept.acronym} — ${dept.name}` : dept.name,
      acronym: dept.acronym || '',
      sublabel: dept.college_name || '',
    }))
  }, [academicDepartments, form.collegeId])

  async function handleLogin(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    const trimmedId = identifier.trim()
    if (!trimmedId || !password) {
      setError('Enter your email address (or Employee / Student ID) and password.')
      return
    }
    if (trimmedId.includes('@') && !isValidEmail(trimmedId)) {
      setError('Enter a valid email address.')
      return
    }
    setSubmitting(true)
    setLoginRejection(null)
    const result = await login(trimmedId, password, rememberMe)
    setSubmitting(false)
    if (!result.ok) {
      setError(result.error)
      if (result.code === 'REGISTRATION_REJECTED') {
        setLoginRejection({
          email: result.email || trimmedId,
          reason: result.rejectionReason || result.error,
        })
      }
      return
    }
    await refreshPortalData()
    showToast('Signed in successfully.', 'success')
    const targetDashboard = resolveUserLandingPath(result.user, dashboardByRole)
    navigate(result.redirectTo || targetDashboard, { replace: true })
  }

  async function handleCorFileChange(event) {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }
    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp']
    const allowedExtRe = /\.(jpe?g|png|webp)$/i
    if (!allowedMimeTypes.includes(file.type) && !allowedExtRe.test(file.name)) {
      setError('COR must be an image file (JPG, JPEG, PNG, or WEBP).')
      event.target.value = ''
      return
    }
    const check = validateUploadFile(file)
    if (!check.ok) {
      setError(check.error)
      event.target.value = ''
      return
    }
    try {
      const dataUrl = await readFileAsDataUrl(file)
      setForm((current) => ({
        ...current,
        corFileName: file.name,
        corFileData: dataUrl,
        corConfirmed: false,
      }))
      setError('')
    } catch {
      setError('Unable to read the selected COR image.')
    }
  }

  function handleRemoveCorFile() {
    if (corInputRef.current) corInputRef.current.value = ''
    setForm((current) => ({
      ...current,
      corFileName: '',
      corFileData: null,
      corConfirmed: false,
    }))
  }

  function validateRegistrationStep(step) {
    setError('')
    setSuccess('')

    if (accountType === 'TEACHER') {
      if (step === 1) {
        if ([form.lastName, form.firstName, form.employeeNumber, form.email].some((v) => !String(v).trim())) {
          setError('Complete all required name, Employee Number, and WMSU Email fields to continue.')
          return false
        }
        if (!isWmsuEmail(form.email)) {
          setError('Enter your official WMSU faculty email ending in @wmsu.edu.ph.')
          return false
        }
        return true
      }
      if (!form.collegeId && academicColleges.length > 0) {
        setError('Select your assigned College to continue.')
        return false
      }
      if (!form.password || !form.confirmPassword) {
        setError('Enter and confirm your account password.')
        return false
      }
      if (form.password.length < 6) {
        setError('Use a password with at least 6 characters.')
        return false
      }
      if (form.password !== form.confirmPassword) {
        setError('The password confirmation does not match.')
        return false
      }
      return true
    }

    if (step === 1) {
      if ([form.lastName, form.firstName, form.studentId, form.email].some((v) => !String(v).trim())) {
        setError('Complete all required personal and numeric Student ID fields to continue.')
        return false
      }
      if (!/^\d+$/.test(String(form.studentId).trim())) {
        setError('Student ID must contain numeric digits only (0–9).')
        return false
      }
      if (!isWmsuEmail(form.email)) {
        setError('Enter your official WMSU email ending in @wmsu.edu.ph.')
        return false
      }
      return true
    }

    if ([form.password, form.confirmPassword, form.program, form.yearLevel].some((v) => !String(v).trim())) {
      setError('Complete Course / Program, Year Level, and password fields.')
      return false
    }
    if (!form.corFileName || !form.corFileData) {
      setError('Please upload an image of your Certificate of Registration (COR) before submitting.')
      return false
    }
    if (!form.corConfirmed) {
      setError('Please review your COR preview and check the confirmation box before submitting.')
      return false
    }
    if (!isResubmitMode) {
      if (form.password.length < 6) {
        setError('Use a password with at least 6 characters.')
        return false
      }
      if (form.password !== form.confirmPassword) {
        setError('The password confirmation does not match.')
        return false
      }
    }
    return true
  }

  async function handleRegister(event) {
    event.preventDefault()
    if (registrationStep === 1) {
      if (!validateRegistrationStep(1)) return
      if (!isResubmitMode) {
        setSubmitting(true)
        const emailCheck = await checkEmailAvailability(form.email.trim())
        setSubmitting(false)
        if (!emailCheck?.available) {
          setError(
            emailCheck?.error ||
              'This email address is already registered. Please use another email address or log in to your existing account.',
          )
          return
        }
      }
      setRegistrationStep(2)
      return
    }
    if (!validateRegistrationStep(2)) return

    setSubmitting(true)
    if (accountType === 'TEACHER') {
      const result = await registerTeacher({
        title: form.title || null,
        first_name: form.firstName.trim(),
        middle_name: form.middleName.trim(),
        last_name: form.lastName.trim(),
        employee_number: form.employeeNumber.trim(),
        email: form.email.trim(),
        password: form.password,
        college_id: form.collegeId ? Number(form.collegeId) : null,
        department_id: form.departmentId ? Number(form.departmentId) : null,
        organization_id: form.organizationId ? Number(form.organizationId) : null,
      })
      setSubmitting(false)
      if (!result.ok) {
        setError(result.error)
        return
      }
      await refreshPortalData()
      showToast(
        result.adviserRequestPending
          ? 'Teacher account created. Organization adviser request sent for Admin approval.'
          : 'Teacher account created successfully.',
        'success'
      )
      navigate('/adviser/dashboard', { replace: true })
      return
    }

    const matchedProg = academicPrograms.find(
      (p) =>
        p.name === form.program ||
        p.acronym === form.program ||
        String(p.id) === String(form.programId)
    )
    const studentPayload = {
      first_name: form.firstName.trim(),
      middle_name: form.middleName.trim(),
      last_name: form.lastName.trim(),
      student_number: sanitizeNumericStudentId(form.studentId),
      email: form.email.trim(),
      password: form.password,
      program: form.program,
      program_id: matchedProg?.id ?? null,
      year_level: form.yearLevel,
      organization_id: form.organizationId ? Number(form.organizationId) : null,
      position: form.position,
      committee: form.committee,
      cor_file_name: form.corFileName,
      cor_file_data: form.corFileData,
      cor_confirmed: form.corConfirmed,
      require_cor: true,
    }
    const result = isResubmitMode
      ? await resubmitStudentRegistration(studentPayload)
      : await registerStudent(studentPayload)
    setSubmitting(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    if (result.pendingApproval) {
      setPendingSubmitted(true)
      setSuccess(
        result.message ||
          'Registration submitted! Your Certificate of Registration (COR) is now pending administrator verification. You can sign in once approved.',
      )
      showToast('Registration submitted for administrator COR verification.', 'success')
      return
    }
    await refreshPortalData()
    showToast('Student account created with COR on file.', 'success')
    navigate(resolveUserLandingPath(result.user, dashboardByRole), { replace: true })
  }

  async function handleForgotPasswordSubmit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    setResetCompleted(false)

    const cleanEmail = identifier.trim()
    if (!isWmsuEmail(cleanEmail)) {
      setError('Enter your WMSU email address ending in @wmsu.edu.ph.')
      return
    }

    if (resetMode === 'EMAIL_OTP') {
      if (!otpSent) {
        setSubmitting(true)
        const result = await sendPasswordResetOtp(cleanEmail)
        setSubmitting(false)
        if (!result?.ok) {
          setError(result?.error || 'Unable to send verification code.')
          return
        }
        setOtpSent(true)
        setOtpRequiresId(result.requiresIdVerification !== false)
        setOtpIdLabel(result.idLabel || 'Student Number or Employee Number')
        setSuccess(result.message || 'A 6-digit verification code was sent to your WMSU Gmail inbox. Enter the code and verify your ID below.')
        showToast('6-digit verification code sent to your WMSU email.', 'success')
        return
      }

      const cleanCode = otpCode.trim().replace(/\s+/g, '')
      if (!/^\d{6}$/.test(cleanCode)) {
        setError('Enter the 6-digit verification code.')
        return
      }
      if (otpRequiresId && !resetIdNumber.trim()) {
        setError(`Enter your ${otpIdLabel} to verify your identity.`)
        return
      }
      if (resetNewPassword.length < 6) {
        setError('New password must be at least 6 characters long.')
        return
      }
      if (resetNewPassword !== resetConfirmPassword) {
        setError('The new password confirmation does not match.')
        return
      }

      setSubmitting(true)
      const result = await verifyPasswordResetOtp({
        email: cleanEmail,
        otpCode: cleanCode,
        studentOrEmployeeId: resetIdNumber.trim(),
        newPassword: resetNewPassword,
      })
      setSubmitting(false)
      if (!result?.ok) {
        setError(result?.error || 'Unable to verify code and reset password.')
        return
      }
      await refreshPortalData()
      setOtpCode('')
      setResetIdNumber('')
      setResetNewPassword('')
      setResetConfirmPassword('')
      setOtpSent(false)
      setOtpRequiresId(true)
      setOtpIdLabel('Student Number or Employee Number')
      setResetCompleted(true)
      setSuccess(result.message || 'Password updated successfully. You may now sign in.')
      showToast('Password updated. Sign in with your new password.', 'success')
      return
    }

    setSubmitting(true)
    const result = await requestPasswordReset({
      email: cleanEmail,
      mode: 'REQUEST_ADMIN',
      reason: resetReason.trim() || undefined,
    })
    setSubmitting(false)
    if (!result?.ok) {
      setError(result?.error || 'Unable to process password reset request.')
      return
    }
    await refreshPortalData()
    setSuccess(result.message || 'Password reset ticket recorded for Student Affairs review.')
    setResetReason('')
    showToast('Password reset ticket recorded for Student Affairs review.', 'success')
  }

  const registerTitle = accountType === 'TEACHER' ? 'Teacher Registration' : 'Student Registration'
  const registerDescription =
    accountType === 'TEACHER'
      ? 'Register as a WMSU faculty teacher or organization adviser to guide student organizations.'
      : 'Create your WMSU student account, upload your COR, and explore or apply to campus organizations.'

  const titles = {
    login: ['Welcome back', 'Sign in to access your Student / Officer, Teacher Adviser, or Admin portal.'],
    register: [registerTitle, registerDescription],
    'forgot-password': ['Reset your password', 'Recover access with a 6-digit email verification code and ID check, or submit a Student Affairs ticket.'],
  }
  const [title, description] = titles[page]

  return (
    <div className="auth-layout">
      <aside className="auth-feature-panel">
        <Link aria-label="UNIDOS home" className="auth-feature-brand" to="/">
          <WmsuLogo className="brand-seal" />
          <span><strong>UNIDOS</strong><small>WMSU Organization Governance</small></span>
        </Link>
        <div className="auth-feature-copy">
          <span className="landing-eyebrow">One campus. Unified governance.</span>
          <h2>Lead with clarity.<br /><em>Serve your campus.</em></h2>
          <p>Centralized workspace for WMSU Students, Organization Officers, Faculty Teachers &amp; Advisers, and Student Affairs Administrators.</p>
        </div>
        <div aria-hidden="true" className="auth-device-preview">
          <div className="auth-mini-laptop">
            <div><span>UNIDOS</span><b>Campus, connected.</b><i /><i /><i /></div>
          </div>
          <div className="auth-mini-phone"><span>UNIDOS</span><b>Join &amp; lead</b><i /><i /></div>
        </div>
        <span className="auth-feature-foot">Western Mindanao State University</span>
      </aside>

      <Card className={`auth-card auth-card-${page}`}>
        <div className="auth-brand">
          <WmsuLogo className="brand-seal" />
          <div><strong>UNIDOS</strong><span>Student Organization Management System</span></div>
        </div>

        <h1>{title}</h1>
        <p>{description}</p>
        {page === 'login' && location.state?.registered && (
          <p className="auth-success" role="status">Account created successfully. Sign in with your new account.</p>
        )}

        {page === 'login' && (
          <form className="auth-form" noValidate onSubmit={handleLogin}>
            <Input
              autoComplete="username"
              id="login-identifier"
              label="WMSU Email, Employee ID, or Numeric Student ID"
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder="name@wmsu.edu.ph or numeric ID"
              type="text"
              value={identifier}
            />
            <div className="auth-password-field">
              <Input
                autoComplete="current-password"
                id="login-password"
                label="Password"
                onChange={(event) => setPassword(event.target.value)}
                type={showLoginPassword ? 'text' : 'password'}
                value={password}
              />
              <button
                aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showLoginPassword}
                className="auth-show-password"
                onClick={() => setShowLoginPassword((visible) => !visible)}
                type="button"
              >
                <PasswordVisibilityIcon visible={showLoginPassword} />
              </button>
            </div>
            <div className="auth-login-options">
              <label>
                <input checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} type="checkbox" /> Remember me
              </label>
              <Link className="auth-forgot-link" to="/forgot-password">Forgot Password?</Link>
            </div>
            {loginRejection && (
              <div className="auth-error" role="alert" style={{ display: 'grid', gap: '8px', textAlign: 'left' }}>
                <strong>Registration Rejected</strong>
                <span>{loginRejection.reason}</span>
                <Link
                  className="button button-secondary button-sm"
                  to={`/register/student?resubmit=1&email=${encodeURIComponent(loginRejection.email)}`}
                >
                  Update Details &amp; Resubmit COR
                </Link>
              </div>
            )}
            {error && !loginRejection && <p className="auth-error" role="alert">{error}</p>}
            <Button className="auth-submit" disabled={submitting} type="submit">
              {submitting ? 'Signing in...' : 'Login'}
            </Button>
          </form>
        )}

        {page === 'register' && pendingSubmitted && (
          <div className="auth-form" style={{ display: 'grid', gap: '14px' }}>
            <div className="auth-success" role="status" style={{ display: 'grid', gap: '6px' }}>
              <strong>Registration Submitted — Pending Administrator Review</strong>
              <span>{success}</span>
            </div>
            <p style={{ margin: 0, fontSize: '14px', color: 'var(--muted)' }}>
              An administrator will review your uploaded Certificate of Registration (COR) and activate your Student account. You will not be able to access student features until your COR is approved.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <Link className="button button-primary" to="/login">Go to Sign In</Link>
              <Link className="button button-secondary" to="/">Back to Home</Link>
            </div>
          </div>
        )}

        {page === 'register' && !pendingSubmitted && (
          <form className="auth-form auth-register-form" noValidate onSubmit={handleRegister}>
            <div aria-label={`Registration step ${registrationStep} of 2`} className="auth-registration-progress">
              <span aria-current={registrationStep === 1 ? 'step' : undefined} className={registrationStep === 1 ? 'is-current' : 'is-complete'}>
                <b aria-hidden="true">{registrationStep === 1 ? '1' : <Icon name="check" size={12} strokeWidth={3} />}</b>
                <span>{accountType === 'TEACHER' ? 'Teacher details' : 'Student details'}</span>
              </span>
              <i aria-hidden="true" className={registrationStep === 2 ? 'is-complete' : ''} />
              <span aria-current={registrationStep === 2 ? 'step' : undefined} className={registrationStep === 2 ? 'is-current' : ''}>
                <b aria-hidden="true">2</b>
                <span>{accountType === 'TEACHER' ? 'College & security' : 'Academic & COR'}</span>
              </span>
            </div>

            {registrationStep === 1 ? (
              <>
                {accountType === 'TEACHER' && (
                  <label className="form-field auth-field-full" htmlFor="register-teacher-title">
                    <span>Academic Title (optional)</span>
                    <select
                      id="register-teacher-title"
                      onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                      value={form.title}
                    >
                      {TEACHER_TITLES.map((item) => (
                        <option key={item || 'none'} value={item}>
                          {item || 'No title'}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <Input
                  autoComplete="given-name"
                  id="register-first-name"
                  label={<>First Name <span aria-hidden="true" className="required-asterisk">*</span></>}
                  onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))}
                  value={form.firstName}
                />
                <Input
                  autoComplete="family-name"
                  id="register-last-name"
                  label={<>Last Name <span aria-hidden="true" className="required-asterisk">*</span></>}
                  onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))}
                  value={form.lastName}
                />
                <Input
                  autoComplete="additional-name"
                  fieldClassName="auth-field-full"
                  id="register-middle-name"
                  label="Middle Name (optional)"
                  onChange={(event) => setForm((current) => ({ ...current, middleName: event.target.value }))}
                  value={form.middleName}
                />
                {accountType === 'TEACHER' ? (
                  <Input
                    autoComplete="off"
                    fieldClassName="auth-field-full"
                    id="register-employee-id"
                    label={<>Employee Number <span aria-hidden="true" className="required-asterisk">*</span></>}
                    onChange={(event) => setForm((current) => ({ ...current, employeeNumber: event.target.value }))}
                    placeholder="e.g., EMP-2026-014"
                    type="text"
                    value={form.employeeNumber}
                  />
                ) : (
                  <Input
                    autoComplete="off"
                    fieldClassName="auth-field-full"
                    id="register-student-id"
                    inputMode="numeric"
                    label={<>Student ID (Digits Only) <span aria-hidden="true" className="required-asterisk">*</span></>}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        studentId: sanitizeNumericStudentId(event.target.value),
                      }))
                    }
                    onPaste={(event) => {
                      setForm((current) => ({
                        ...current,
                        studentId: applyNumericStudentIdPaste(event, current.studentId),
                      }))
                    }}
                    pattern="[0-9]*"
                    placeholder="e.g., 202400123"
                    value={form.studentId}
                  />
                )}
                <Input
                  aria-describedby="register-email-hint"
                  autoComplete="email"
                  fieldClassName="auth-field-full"
                  id="register-email"
                  label={<>WMSU Email <span aria-hidden="true" className="required-asterisk">*</span></>}
                  onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                  placeholder="name@wmsu.edu.ph"
                  type="email"
                  value={form.email}
                />
                <p className="auth-registration-hint" id="register-email-hint">
                  {accountType === 'TEACHER'
                    ? 'Use your official WMSU faculty email ending in @wmsu.edu.ph and institutional employee ID.'
                    : 'Student ID strictly accepts numeric digits (0–9). Use your official @wmsu.edu.ph email.'}
                </p>
              </>
            ) : accountType === 'TEACHER' ? (
              <>
                <div className="form-field auth-field-full">
                  <label className="admin-field-label" htmlFor="register-teacher-college">
                    College <span className="required-asterisk">*</span>
                  </label>
                  <SearchableSelect
                    emptyOptionLabel="Select your college…"
                    id="register-teacher-college"
                    onChange={(selectedValue) =>
                      setForm((current) => ({
                        ...current,
                        collegeId: selectedValue,
                        departmentId: '',
                      }))
                    }
                    options={collegeOptions}
                    placeholder="Type to search WMSU college (e.g., CCS, Engineering)…"
                    required
                    value={form.collegeId}
                  />
                </div>

                <div className="form-field auth-field-full">
                  <label className="admin-field-label" htmlFor="register-teacher-dept">
                    Department (optional)
                  </label>
                  <SearchableSelect
                    emptyOptionLabel="Select department…"
                    id="register-teacher-dept"
                    onChange={(selectedValue) =>
                      setForm((current) => ({ ...current, departmentId: selectedValue }))
                    }
                    options={departmentOptions}
                    placeholder="Type to search academic department…"
                    value={form.departmentId}
                  />
                </div>

                <div className="form-field auth-field-full">
                  <label className="admin-field-label" htmlFor="register-teacher-org">
                    Advised Organization (optional)
                  </label>
                  <SearchableSelect
                    emptyOptionLabel="No organization yet — assign later"
                    id="register-teacher-org"
                    onChange={(selectedValue) =>
                      setForm((current) => ({ ...current, organizationId: selectedValue }))
                    }
                    options={organizationOptions}
                    placeholder="Type to search accredited organizations…"
                    value={form.organizationId}
                  />
                  <small className="auth-registration-hint">
                    Vacant organizations link immediately; organizations with an active adviser queue a Student Affairs approval request.
                  </small>
                </div>

                <div className="auth-password-field">
                  <Input
                    autoComplete="new-password"
                    id="register-password"
                    label={<>Password <span aria-hidden="true" className="required-asterisk">*</span></>}
                    onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                  />
                  <button
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="auth-show-password"
                    onClick={() => setShowPassword((visible) => !visible)}
                    type="button"
                  >
                    <PasswordVisibilityIcon visible={showPassword} />
                  </button>
                </div>
                <div className="auth-password-field">
                  <Input
                    autoComplete="new-password"
                    id="register-confirm-password"
                    label={<>Confirm Password <span aria-hidden="true" className="required-asterisk">*</span></>}
                    onChange={(event) => setForm((current) => ({ ...current, confirmPassword: event.target.value }))}
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={form.confirmPassword}
                  />
                  <button
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    aria-pressed={showConfirmPassword}
                    className="auth-show-password"
                    onClick={() => setShowConfirmPassword((visible) => !visible)}
                    type="button"
                  >
                    <PasswordVisibilityIcon visible={showConfirmPassword} />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="form-field auth-field-full">
                  <label className="admin-field-label" htmlFor="register-program">
                    Course / Program <span className="required-asterisk">*</span>
                  </label>
                  <SearchableSelect
                    fallbackToPrograms
                    id="register-program"
                    onChange={(selectedValue) =>
                      setForm((current) => ({ ...current, program: selectedValue }))
                    }
                    options={academicPrograms}
                    placeholder="Type to search course or program (e.g., BSCS, Nursing)…"
                    required
                    value={form.program}
                  />
                </div>

                <label className="form-field" htmlFor="register-year-level">
                  <span>Year Level <span className="required-asterisk">*</span></span>
                  <select
                    id="register-year-level"
                    onChange={(event) => setForm((current) => ({ ...current, yearLevel: event.target.value }))}
                    value={form.yearLevel}
                  >
                    {YEAR_LEVEL_OPTIONS.map((year) => (
                      <option key={year} value={year}>{year}</option>
                    ))}
                  </select>
                </label>

                <div className="form-field">
                  <label className="admin-field-label" htmlFor="register-org">
                    Target Organization (optional)
                  </label>
                  <SearchableSelect
                    emptyOptionLabel="Browse organizations later"
                    id="register-org"
                    onChange={(selectedValue) =>
                      setForm((current) => ({ ...current, organizationId: selectedValue }))
                    }
                    options={organizationOptions}
                    placeholder="Type to search organization…"
                    value={form.organizationId}
                  />
                </div>

                {form.organizationId && (
                  <>
                    <label className="form-field" htmlFor="register-position">
                      <span>Desired Role</span>
                      <select
                        id="register-position"
                        onChange={(event) => {
                          const code = event.target.value
                          const entry = getHierarchyEntry(code)
                          setForm((current) => ({
                            ...current,
                            position: code,
                            committee: entry.defaultCommittee,
                          }))
                        }}
                        value={form.position}
                      >
                        {OFFICER_HIERARCHY.map((role) => (
                          <option key={role.code} value={role.code}>
                            Rank {role.rank}: {role.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="form-field" htmlFor="register-committee">
                      <span>Preferred Committee</span>
                      <select
                        id="register-committee"
                        onChange={(event) => setForm((current) => ({ ...current, committee: event.target.value }))}
                        value={form.committee}
                      >
                        {ORGANIZATION_COMMITTEES.map((committee) => (
                          <option key={committee} value={committee}>{committee}</option>
                        ))}
                      </select>
                    </label>
                  </>
                )}

                <div className="form-field auth-field-full">
                  <label className="admin-field-label" htmlFor="register-cor-upload">
                    Certificate of Registration (COR) Image <span className="required-asterisk">*</span>
                  </label>
                  <input
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    className="input"
                    id="register-cor-upload"
                    onChange={handleCorFileChange}
                    ref={corInputRef}
                    required={!form.corFileData}
                    style={form.corFileData ? { display: 'none' } : undefined}
                    type="file"
                  />
                  {form.corFileData ? (
                    <div
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: '12px',
                        padding: '12px',
                        background: '#faf8f9',
                        display: 'grid',
                        gap: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <small className="file-upload-selected text-wrap-anywhere" style={{ margin: 0 }}>
                          Selected COR: <strong>{form.corFileName}</strong>
                        </small>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                          <Button
                            onClick={() => corInputRef.current?.click()}
                            size="sm"
                            variant="secondary"
                          >
                            Replace COR
                          </Button>
                          <Button
                            onClick={handleRemoveCorFile}
                            size="sm"
                            variant="danger"
                          >
                            Remove
                          </Button>
                        </div>
                      </div>
                      <div
                        style={{
                          borderRadius: '10px',
                          overflow: 'hidden',
                          border: '1px solid var(--border)',
                          background: '#ffffff',
                          maxHeight: '280px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <img
                          alt="Uploaded Certificate of Registration preview"
                          src={form.corFileData}
                          style={{ maxWidth: '100%', maxHeight: '260px', objectFit: 'contain', display: 'block' }}
                        />
                      </div>
                      <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                        <input
                          checked={Boolean(form.corConfirmed)}
                          onChange={(event) =>
                            setForm((current) => ({ ...current, corConfirmed: event.target.checked }))
                          }
                          style={{ marginTop: '3px', flexShrink: 0 }}
                          type="checkbox"
                        />
                        <span>
                          I confirm this COR image is mine, is clear and readable, and will be reviewed by an administrator before my account is activated.
                        </span>
                      </label>
                    </div>
                  ) : (
                    <small className="auth-registration-hint">
                      Required: Upload a clear photo or screenshot of your current semester COR (JPG, PNG, or WEBP, max 5 MB). You will preview and confirm it before submitting.
                    </small>
                  )}
                </div>

                <div className="auth-password-field">
                  <Input
                    autoComplete="new-password"
                    id="register-password"
                    label={<>Password <span aria-hidden="true" className="required-asterisk">*</span></>}
                    onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                    type={showPassword ? 'text' : 'password'}
                    value={form.password}
                  />
                  <button
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="auth-show-password"
                    onClick={() => setShowPassword((visible) => !visible)}
                    type="button"
                  >
                    <PasswordVisibilityIcon visible={showPassword} />
                  </button>
                </div>
                <div className="auth-password-field">
                  <Input
                    autoComplete="new-password"
                    id="register-confirm-password"
                    label={<>Confirm Password <span aria-hidden="true" className="required-asterisk">*</span></>}
                    onChange={(event) => setForm((current) => ({ ...current, confirmPassword: event.target.value }))}
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={form.confirmPassword}
                  />
                  <button
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    aria-pressed={showConfirmPassword}
                    className="auth-show-password"
                    onClick={() => setShowConfirmPassword((visible) => !visible)}
                    type="button"
                  >
                    <PasswordVisibilityIcon visible={showConfirmPassword} />
                  </button>
                </div>
              </>
            )}

            {error && <p className="auth-error" role="alert">{error}</p>}
            <div className="auth-registration-actions">
              {registrationStep === 2 && (
                <Button onClick={() => { setError(''); setRegistrationStep(1) }} type="button" variant="secondary">
                  Back
                </Button>
              )}
              {registrationStep === 1 ? (
                <Button className="auth-submit" type="submit">Continue</Button>
              ) : (
                <Button className="auth-submit" disabled={submitting} type="submit">
                  {submitting
                    ? (accountType === 'TEACHER' ? 'Creating Teacher Account...' : 'Creating Student Account...')
                    : (accountType === 'TEACHER' ? 'Create Teacher Account' : 'Create Student Account')}
                </Button>
              )}
            </div>
          </form>
        )}

        {page === 'forgot-password' && (
          <form className="auth-form" noValidate onSubmit={handleForgotPasswordSubmit}>
            <div aria-label="Password reset method" className="auth-reset-tabs" role="tablist">
              <button
                aria-selected={resetMode === 'EMAIL_OTP'}
                className={resetMode === 'EMAIL_OTP' ? 'is-selected' : ''}
                onClick={() => {
                  setResetMode('EMAIL_OTP')
                  setError('')
                  setSuccess('')
                  setResetCompleted(false)
                }}
                role="tab"
                type="button"
              >
                Email Code (OTP)
              </button>
              <button
                aria-selected={resetMode === 'REQUEST_ADMIN'}
                className={resetMode === 'REQUEST_ADMIN' ? 'is-selected' : ''}
                onClick={() => {
                  setResetMode('REQUEST_ADMIN')
                  setError('')
                  setSuccess('')
                  setResetCompleted(false)
                }}
                role="tab"
                type="button"
              >
                Admin Ticket
              </button>
            </div>

            {resetMode === 'EMAIL_OTP' && (
              <div aria-label={`Reset step ${otpSent ? 2 : 1} of 2`} className="auth-registration-progress">
                <span aria-current={!otpSent ? 'step' : undefined} className={!otpSent ? 'is-current' : 'is-complete'}>
                  <b aria-hidden="true">{!otpSent ? '1' : <Icon name="check" size={12} strokeWidth={3} />}</b>
                  <span>Email Code (OTP)</span>
                </span>
                <i aria-hidden="true" className={otpSent ? 'is-complete' : ''} />
                <span aria-current={otpSent ? 'step' : undefined} className={otpSent ? 'is-current' : ''}>
                  <b aria-hidden="true">2</b>
                  <span>Verify ID &amp; Reset</span>
                </span>
              </div>
            )}

            <Input
              autoComplete="username"
              disabled={resetMode === 'EMAIL_OTP' && otpSent}
              id="reset-identifier"
              label="WMSU Email"
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder="name@wmsu.edu.ph"
              type="email"
              value={identifier}
            />

            {resetMode === 'EMAIL_OTP' && otpSent && (
              <>
                <Input
                  autoComplete="one-time-code"
                  id="reset-otp-code"
                  inputMode="numeric"
                  label="6-Digit Verification Code"
                  maxLength={6}
                  onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit code"
                  type="text"
                  value={otpCode}
                />

                {otpRequiresId && (
                  <Input
                    id="reset-id-number"
                    label={`Verify ${otpIdLabel}`}
                    onChange={(event) => setResetIdNumber(event.target.value)}
                    placeholder={
                      otpIdLabel === 'Student Number'
                        ? 'e.g. 202400189'
                        : otpIdLabel === 'Employee Number'
                          ? 'e.g. EMP-001'
                          : 'e.g. 202400189 or EMP-001'
                    }
                    type="text"
                    value={resetIdNumber}
                  />
                )}

                <div className="auth-password-field">
                  <Input
                    autoComplete="new-password"
                    id="reset-otp-new-password"
                    label="New Password (at least 6 characters)"
                    onChange={(event) => setResetNewPassword(event.target.value)}
                    type={showResetPassword ? 'text' : 'password'}
                    value={resetNewPassword}
                  />
                  <button
                    aria-label={showResetPassword ? 'Hide new password' : 'Show new password'}
                    aria-pressed={showResetPassword}
                    className="auth-show-password"
                    onClick={() => setShowResetPassword((visible) => !visible)}
                    type="button"
                  >
                    <PasswordVisibilityIcon visible={showResetPassword} />
                  </button>
                </div>

                <div className="auth-password-field">
                  <Input
                    autoComplete="new-password"
                    id="reset-otp-confirm-password"
                    label="Confirm New Password"
                    onChange={(event) => setResetConfirmPassword(event.target.value)}
                    type={showResetConfirmPassword ? 'text' : 'password'}
                    value={resetConfirmPassword}
                  />
                  <button
                    aria-label={showResetConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    aria-pressed={showResetConfirmPassword}
                    className="auth-show-password"
                    onClick={() => setShowResetConfirmPassword((visible) => !visible)}
                    type="button"
                  >
                    <PasswordVisibilityIcon visible={showResetConfirmPassword} />
                  </button>
                </div>

                <div className="auth-otp-actions">
                  <button
                    className="auth-inline-action"
                    disabled={submitting}
                    onClick={async () => {
                      setError('')
                      setSubmitting(true)
                      const res = await sendPasswordResetOtp(identifier.trim())
                      setSubmitting(false)
                      if (!res?.ok) {
                        setError(res?.error || 'Unable to resend code.')
                        return
                      }
                      setOtpRequiresId(res.requiresIdVerification !== false)
                      setOtpIdLabel(res.idLabel || 'Student Number or Employee Number')
                      setSuccess(res.message || 'A fresh 6-digit verification code was sent to your WMSU Gmail inbox.')
                      showToast('New verification code sent to your WMSU email.', 'success')
                    }}
                    type="button"
                  >
                    Resend code
                  </button>
                  <button
                    className="auth-inline-action"
                    onClick={() => {
                      setOtpSent(false)
                      setOtpCode('')
                      setResetIdNumber('')
                      setOtpRequiresId(true)
                      setOtpIdLabel('Student Number or Employee Number')
                      setError('')
                      setSuccess('')
                    }}
                    type="button"
                  >
                    Use a different email
                  </button>
                </div>
              </>
            )}

            {resetMode === 'REQUEST_ADMIN' && (
              <Input
                id="reset-reason"
                label="Additional Note for Student Affairs (optional)"
                onChange={(event) => setResetReason(event.target.value)}
                placeholder="e.g. Unable to access my registered ID or email"
                type="text"
                value={resetReason}
              />
            )}

            {error && <p className="auth-error" role="alert">{error}</p>}
            {success && (
              <p className="auth-success" role="status">
                {success}
                {resetCompleted && (
                  <>
                    {' '}
                    <Link to="/login">Sign in now →</Link>
                  </>
                )}
              </p>
            )}

            <Button className="auth-submit" disabled={submitting} type="submit">
              {submitting
                ? 'Processing...'
                : resetMode === 'EMAIL_OTP'
                  ? (otpSent
                    ? (otpRequiresId ? 'Verify Code, ID & Reset Password' : 'Verify Code & Reset Password')
                    : 'Send 6-Digit Verification Code')
                  : 'Submit Admin Reset Ticket'}
            </Button>
          </form>
        )}

        <p className="auth-note">
          {page === 'login' ? (
            <>
              New to UNIDOS?{' '}
              <Link to="/register">Register as Student</Link>
              <span aria-hidden="true" className="auth-note-sep">·</span>
              <Link to="/register?role=teacher">Register as Teacher</Link>
            </>
          ) : page === 'register' ? (
            <>Already registered? <Link to="/login">Sign in</Link></>
          ) : (
            <Link to="/login">Return to sign in</Link>
          )}
        </p>
      </Card>
    </div>
  )
}

export default function PublicPage({ page }) {
  if (page !== 'home') return <AuthenticationPage key={page} page={page} />
  return <LandingPage />
}
