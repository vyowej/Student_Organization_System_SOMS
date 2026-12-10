import { useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { QrCodeCanvas } from '../components/attendance/EventPassCard.jsx'
import QrScannerModal from '../components/attendance/QrScannerModal.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Icon from '../components/ui/Icon.jsx'
import Modal from '../components/ui/Modal.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import PositionAccessNotice from '../components/officer/PositionAccessNotice.jsx'
import SearchableSelect from '../components/ui/SearchableSelect.jsx'
import SearchBar from '../components/ui/SearchBar.jsx'
import { matchesQuery } from '../components/ui/searchUtils.js'
import { undoAction, useToast } from '../components/ui/useToast.js'
import ExportPreviewModal from '../components/ui/ExportPreviewModal.jsx'
import { formatDisplayName, getUserInitials } from '../data/displayName.js'
import { getOfficerPermissions } from '../data/officerPermissions.js'
import { FALLBACK_ORGANIZATION, resolveActiveOrganization } from '../data/orgWorkspace.js'

export default function OfficerAttendancePage() {
  const {
    adminOrganizations = [],
    adminUsers = [],
    captureUndo,
    checkInStudent,
    currentUser,
    generateEventAttendanceCode,
    getEventAttendanceCode,
    officerEvents = [],
    officerMembers = [],
    officerPermissions: contextPermissions,
    studentRegistrations = [],
    toggleStudentAttendance,
  } = useOutletContext()

  const organization = resolveActiveOrganization(adminOrganizations, currentUser, FALLBACK_ORGANIZATION)
  const officerPermissions = contextPermissions || getOfficerPermissions(currentUser, organization.id, officerMembers)
  const { can } = officerPermissions

  const events = officerEvents.filter(
    (event) =>
      (!organization.id || String(event.organizationId) === String(organization.id)) &&
      ['PUBLISHED', 'COMPLETED', 'ARCHIVED', 'APPROVED', 'ONGOING'].includes(event.status)
  )

  const [selectedEventId, setSelectedEventId] = useState(() => events[0]?.id ?? '')
  const [registrationCode, setRegistrationCode] = useState('')
  const { showToast } = useToast()
  const [feedback, setFeedback] = useState(null)
  const [confirmCheckInOpen, setConfirmCheckInOpen] = useState(false)
  const [rosterSearch, setRosterSearch] = useState('')
  const [rosterFilter, setRosterFilter] = useState('ALL')
  const [sessionCodeState, setSessionCodeState] = useState({ eventId: '', data: null })
  const [isRegeneratingCode, setIsRegeneratingCode] = useState(false)
  const [isProjectorOpen, setIsProjectorOpen] = useState(false)
  const [qrScannerOpen, setQrScannerOpen] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState(false)
  const [exportPreview, setExportPreview] = useState(null)

  const activeEventId =
    selectedEventId && events.some((event) => String(event.id) === String(selectedEventId))
      ? selectedEventId
      : events[0]?.id || ''
  const selectedEvent = events.find((event) => String(event.id) === String(activeEventId))
  const sessionCodeData =
    activeEventId && String(sessionCodeState.eventId) === String(activeEventId)
      ? sessionCodeState.data
      : null

  // Fetch or generate event session code whenever selected event changes
  useEffect(() => {
    let mounted = true
    if (!activeEventId || !getEventAttendanceCode) {
      return undefined
    }
    getEventAttendanceCode(activeEventId).then((data) => {
      if (mounted) {
        setSessionCodeState({ eventId: activeEventId, data: data || null })
      }
    })
    return () => {
      mounted = false
    }
  }, [activeEventId, getEventAttendanceCode])

  const attendees = useMemo(() => {
    return studentRegistrations
      .filter((registration) => String(registration.eventId) === String(activeEventId) && registration.status !== 'CANCELLED')
      .map((registration) => {
        const student = adminUsers.find(
          (user) =>
            String(user.userId) === String(registration.studentId) ||
            String(user.studentRecordId) === String(registration.studentRecordId) ||
            String(user.studentId) === String(registration.studentId)
        )
        return {
          ...registration,
          studentName:
            formatDisplayName(student) ||
            formatDisplayName(registration) ||
            registration.studentName ||
            registration.studentId,
          studentNumber: student?.studentId || registration.studentId || registration.studentNumber || '—',
          program: student?.program || registration.programAcronym || registration.program || 'WMSU',
        }
      })
      .sort((a, b) => a.studentName.localeCompare(b.studentName))
  }, [adminUsers, activeEventId, studentRegistrations])

  const checkedInCount = attendees.filter((attendee) => attendee.attendanceStatus === 'ATTENDED').length
  const attendanceRate = attendees.length ? Math.round((checkedInCount / attendees.length) * 100) : 0

  const filteredAttendees = useMemo(() => {
    return attendees
      .filter((attendee) => {
        if (rosterFilter === 'ATTENDED') return attendee.attendanceStatus === 'ATTENDED'
        if (rosterFilter === 'PENDING') return attendee.attendanceStatus !== 'ATTENDED'
        return true
      })
      .filter((attendee) =>
        matchesQuery(
          rosterSearch,
          attendee.studentName,
          attendee.studentNumber,
          attendee.studentId,
          attendee.id,
          attendee.program
        )
      )
  }, [attendees, rosterFilter, rosterSearch])

  // Station check-in form
  function handleCheckIn(event) {
    event.preventDefault()
    if (registrationCode.trim()) setConfirmCheckInOpen(true)
  }

  async function handleQrScan(decodedText) {
    setQrScannerOpen(false)
    if (!decodedText || !activeEventId) return
    const undo = captureUndo()
    const result = await checkInStudent(activeEventId, decodedText, 'QR_SCAN')
    setFeedback({ ...result, id: Date.now() })
    if (result?.ok) {
      setRegistrationCode('')
      showToast(result.message || 'Attendance recorded via QR scan.', 'success', undoAction(undo))
    } else {
      showToast(result?.message || 'Unable to verify scanned QR pass.', 'error')
    }
  }

  async function confirmCheckIn() {
    setConfirmCheckInOpen(false)
    const undo = captureUndo()
    const result = await checkInStudent(activeEventId, registrationCode, 'MANUAL')
    setFeedback({ ...result, id: Date.now() })
    if (result?.ok) {
      setRegistrationCode('')
      showToast(`Attendance recorded for ${registrationCode.trim()}.`, 'success', undoAction(undo))
    } else {
      showToast(result?.message || 'Unable to record attendance.', 'error')
    }
  }

  // Quick check-in toggle from roster row
  async function handleQuickToggle(attendee, newStatus) {
    if (!toggleStudentAttendance) return
    const res = await toggleStudentAttendance({
      eventId: activeEventId,
      studentId: attendee.studentRecordId || attendee.studentId,
      status: newStatus,
    })
    if (res?.ok) {
      showToast(
        newStatus === 'ATTENDED'
          ? `Checked in ${attendee.studentName}!`
          : `Reset attendance for ${attendee.studentName} to pending.`,
        'success'
      )
    } else {
      showToast(res?.message || 'Failed to update attendance', 'error')
    }
  }

  // Regenerate random attendance code
  async function handleRegenerateCode() {
    if (!generateEventAttendanceCode || !activeEventId) return
    setIsRegeneratingCode(true)
    const res = await generateEventAttendanceCode(activeEventId, 'generate')
    if (res) {
      setSessionCodeState({ eventId: activeEventId, data: res })
      showToast(`New random attendance code generated: ${res.code}`, 'success')
    } else {
      showToast('Failed to regenerate attendance code.', 'error')
    }
    setIsRegeneratingCode(false)
  }

  // Toggle session active / paused
  async function handleToggleSession() {
    if (!generateEventAttendanceCode || !activeEventId) return
    const nextActive = !sessionCodeData?.active
    const res = await generateEventAttendanceCode(activeEventId, 'toggle', nextActive)
    if (res) {
      setSessionCodeState({ eventId: activeEventId, data: res })
      showToast(
        nextActive
          ? 'Attendance session is now OPEN. Students can check in.'
          : 'Attendance session PAUSED. Code submissions blocked.',
        'info'
      )
    } else {
      showToast('Failed to update attendance session status.', 'error')
    }
  }

  // Copy code to clipboard
  function handleCopyCode() {
    if (!sessionCodeData?.code) return
    navigator.clipboard.writeText(sessionCodeData.code)
    setCopyFeedback(true)
    showToast(`Copied code "${sessionCodeData.code}" to clipboard!`, 'success')
    setTimeout(() => setCopyFeedback(false), 2000)
  }

  // Export roster to CSV (opens preview first)
  function handleExportCSV() {
    if (!attendees.length) {
      showToast('No registrations to export.', 'warning')
      return
    }
    const rows = attendees.map((a) => ({
      'Student ID': a.studentNumber || a.studentId || '',
      'Student Name': a.studentName || '',
      Program: a.program || '',
      'Attendance Status': a.attendanceStatus || 'PENDING',
      'Check-In Time': a.checkInTime || '—',
      Method: a.checkInMethod || (a.attendanceStatus === 'ATTENDED' ? 'MANUAL' : '—'),
    }))
    setExportPreview({
      format: 'csv',
      baseFilename: `Attendance_${(selectedEvent?.title || 'Event').replace(/[^a-zA-Z0-9]/g, '_')}_${new Date().toISOString().slice(0, 10)}`,
      rows,
    })
  }

  function getInitials(name = '') {
    return getUserInitials(name, 'S')
  }

  return (
    <div className="officer-attendance-page">
      <PageHeader
        breadcrumbs={[
          { label: 'Officer Dashboard', to: '/officer/dashboard' },
          { label: 'Event Attendance' },
        ]}
        description={`Run QR-based one-time attendance check-in with backup one-time code fallback and live turnout monitoring for ${organization.name}.`}
        title="Event Attendance Station"
      />

      {!can.manageAttendanceSession && !can.recordAttendance && !can.exportAttendance && (
        <PositionAccessNotice
          actionSummary="Managing live attendance code sessions, recording check-ins, and exporting attendance rosters are restricted by officer role. You can view turnout and open Projector View."
          officerPermissions={officerPermissions}
          requiredRole="the Secretary (session & check-in), Committee Chairperson (check-in desk), and Auditor (CSV export)"
        />
      )}
      {!can.manageAttendanceSession && !can.recordAttendance && can.exportAttendance && (
        <PositionAccessNotice
          actionSummary="As Auditor, you can inspect live turnout and export the Event Registration Roster CSV for compliance verification. Session controls and check-in recording belong to the Secretary and Committee Chairperson."
          officerPermissions={officerPermissions}
          tone="info"
        />
      )}
      {!can.manageAttendanceSession && can.recordAttendance && (
        <PositionAccessNotice
          actionSummary="As Committee Chairperson, you can operate the QR & manual check-in desk and toggle attendee status. Generating attendance codes, pausing sessions, and exporting CSV sheets are reserved for the Secretary."
          officerPermissions={officerPermissions}
          tone="info"
        />
      )}

      {events.length ? (
        <>
          {/* Top KPI Metrics Cards */}
          <div className="officer-stats-grid">
            <Card className="officer-stat-card">
              <div className="officer-stat-icon tone-crimson">
                <Icon name="members" size={18} />
              </div>
              <div>
                <span className="stat-value">{attendees.length}</span>
                <span className="stat-label">Total Registered</span>
              </div>
            </Card>

            <Card className="officer-stat-card">
              <div className="officer-stat-icon tone-green">
                <Icon name="check-circle" size={18} />
              </div>
              <div>
                <span className="stat-value">{checkedInCount}</span>
                <span className="stat-label">Checked In</span>
              </div>
            </Card>

            <Card className="officer-stat-card">
              <div className="officer-stat-icon tone-gold">
                <Icon name="clock" size={18} />
              </div>
              <div>
                <span className="stat-value">{attendees.length - checkedInCount}</span>
                <span className="stat-label">Pending Arrival</span>
              </div>
            </Card>

            <Card className="officer-stat-card">
              <div className="officer-stat-icon tone-blue">
                <Icon name="reports" size={18} />
              </div>
              <div>
                <span className="stat-value">{attendanceRate}%</span>
                <span className="stat-label">Turnout Rate</span>
              </div>
            </Card>
          </div>

          {/* Turnout Visual Progress Bar */}
          <div className="attendance-progress-container">
            <div className="attendance-progress-header">
              <span>Turnout Progress</span>
              <strong>{checkedInCount} of {attendees.length} checked in ({attendanceRate}%)</strong>
            </div>
            <div className="attendance-progress-track">
              <div
                className="attendance-progress-fill"
                style={{ width: `${Math.min(attendanceRate, 100)}%` }}
              />
            </div>
          </div>

          {/* Card: Live QR-First Attendance Station + Backup One-Time Code */}
          <Card className="officer-page-card attendance-station-card">
            <div className="officer-page-card-heading">
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <h2>Live QR Attendance Station</h2>
                  <Badge tone="crimson">QR Primary · One-Time Access</Badge>
                  <span className={`attendance-live-badge ${sessionCodeData?.active ? 'is-active' : 'is-paused'}`}>
                    <span className="live-dot" />
                    {sessionCodeData?.active ? 'SESSION ACTIVE' : 'SESSION PAUSED'}
                  </span>
                </div>
                <p>Display this Event Attendance QR code (or scan student QR passes) for one-time attendance verification. A backup one-time code is kept available if QR scanning fails.</p>
              </div>
            </div>

            <div className="attendance-code-broadcast-grid">
              {/* Left: Event Selector + Primary Event Attendance QR */}
              <div className="attendance-code-left">
                <div className="form-field">
                  <label htmlFor="attendance-event">Selected Event</label>
                  <SearchableSelect
                    allowClear={false}
                    id="attendance-event"
                    onChange={(nextVal) => {
                      setSelectedEventId(nextVal)
                      setFeedback(null)
                    }}
                    options={events.map((event) => ({
                      value: String(event.id),
                      label: event.title,
                      sublabel: [event.date || 'Campus Event', event.location || event.venue].filter(Boolean).join(' · '),
                    }))}
                    placeholder="Search organization event…"
                    value={String(activeEventId || '')}
                  />
                </div>

                <div className="attendance-qr-primary-box">
                  <div className="attendance-qr-canvas-wrap">
                    <QrCodeCanvas
                      alt={`Event attendance QR code for ${selectedEvent?.title || 'event'}`}
                      size={172}
                      value={sessionCodeData?.qr_payload || ''}
                    />
                  </div>
                  <div className="attendance-qr-primary-copy">
                    <span className="attendance-code-label">PRIMARY METHOD · EVENT ATTENDANCE QR</span>
                    <strong>Scan on Student Device (One-Time Check-In)</strong>
                    <p>
                      Students open <Link to={`/events/${activeEventId}`}><strong>Event Details</strong></Link> and tap <strong>Scan Event Attendance QR</strong> to check in once. Duplicate scans and mixed-method retries are blocked automatically.
                    </p>
                    <div className="attendance-qr-primary-actions">
                      {can.recordAttendance && (
                        <Button
                          className="attendance-qr-trigger"
                          onClick={() => setQrScannerOpen(true)}
                          type="button"
                          variant="primary"
                        >
                          <Icon name="camera" size={16} />
                          Scan Student QR Pass
                        </Button>
                      )}
                      <button
                        className="button button-secondary attendance-projector-btn"
                        onClick={() => setIsProjectorOpen(true)}
                        type="button"
                      >
                        <Icon name="external-link" size={14} /> Projector View (QR + Backup)
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Backup One-Time Code & Session Controls */}
              <div className="attendance-code-actions-panel">
                <div className="attendance-code-display-box attendance-backup-code-box">
                  <span className="attendance-code-label">BACKUP FALLBACK · ONE-TIME CODE</span>
                  <div className="attendance-code-pill">
                    <span className="attendance-code-text">
                      {sessionCodeData?.code || 'WMSU-....'}
                    </span>
                    <button
                      className="button button-ghost button-sm"
                      onClick={handleCopyCode}
                      title="Copy backup code to clipboard"
                      type="button"
                    >
                      <Icon name="check-circle" size={14} />
                      {copyFeedback ? 'Copied!' : 'Copy Code'}
                    </button>
                  </div>
                  <small className="attendance-code-hint">
                    Fallback only if a student cannot scan the QR code. Students who already checked in via QR cannot reuse this code.
                  </small>
                </div>

                <span className="form-field-label">Session Management</span>
                <div className="attendance-code-btn-group">
                  {can.manageAttendanceSession && (
                    <>
                      <button
                        className="button button-secondary"
                        disabled={isRegeneratingCode}
                        onClick={handleRegenerateCode}
                        type="button"
                      >
                        <Icon name="archive" size={14} />
                        {isRegeneratingCode ? 'Refreshing…' : 'Refresh QR & Code'}
                      </button>

                      <button
                        className={`button ${sessionCodeData?.active ? 'button-danger-outline' : 'button-secondary'}`}
                        onClick={handleToggleSession}
                        type="button"
                      >
                        {sessionCodeData?.active ? (
                          <>
                            <Icon name="slash" size={14} /> Pause Session
                          </>
                        ) : (
                          <>
                            <Icon name="check-circle" size={14} /> Resume Session
                          </>
                        )}
                      </button>
                    </>
                  )}
                </div>

                <div className="attendance-session-meta">
                  <span>Session: {sessionCodeData?.created_at ? new Date(sessionCodeData.created_at).toLocaleTimeString() : 'Active'}</span>
                  <span>{can.manageAttendanceSession ? 'Primary: QR Scan · Fallback: One-Time Code' : 'Session controls managed by Secretary'}</span>
                </div>
              </div>
            </div>

            {/* Manual Check-in Fallback Desk */}
            {can.recordAttendance && (
              <>
                <div className="attendance-manual-divider">
                  <span>MANUAL DESK FALLBACK (ENTER STUDENT ID OR PASS CODE)</span>
                </div>

                <form className="officer-attendance-checkin" onSubmit={handleCheckIn}>
                  <label className="form-field" htmlFor="registration-code" style={{ flex: 1 }}>
                    <span>Student Number / Registration Pass Code</span>
                    <input
                      autoComplete="off"
                      id="registration-code"
                      onChange={(event) => setRegistrationCode(event.target.value)}
                      placeholder="e.g. 202400123 or UNIDOS-EVT1-STU2"
                      required
                      value={registrationCode}
                    />
                  </label>
                  <button
                    className="button button-secondary"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    type="submit"
                  >
                    <Icon name="check-circle" size={16} />
                    Record Manual Check-In
                  </button>
                </form>
              </>
            )}

            {feedback && (
              <p
                aria-live="polite"
                className={`attendance-feedback${feedback.ok ? ' is-success' : ' is-error'}`}
                key={feedback.id}
                role="status"
              >
                {feedback.message}
              </p>
            )}
          </Card>

          {/* Card: Registration Roster with Filters & Quick Check-in */}
          <Card className="officer-page-card officer-attendance-roster">
            <div className="officer-page-card-heading">
              <div>
                <h2>Event Registration Roster</h2>
                <p>Live attendees and check-in records for <strong>{selectedEvent?.title}</strong>.</p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
                <Badge tone="crimson">{checkedInCount} of {attendees.length} checked in</Badge>
                {can.exportAttendance && (
                  <button
                    className="button button-secondary button-sm"
                    onClick={handleExportCSV}
                    title="Export attendance sheet as CSV"
                    type="button"
                  >
                    <Icon name="documents" size={14} /> Export CSV
                  </button>
                )}
              </div>
            </div>

            {/* Roster Filter Tabs */}
            <div className="attendance-roster-toolbar">
              <div className="attendance-filter-pills" role="tablist">
                <button
                  className={`attendance-filter-pill ${rosterFilter === 'ALL' ? 'is-active' : ''}`}
                  onClick={() => setRosterFilter('ALL')}
                  type="button"
                >
                  All Registered <span className="pill-count">{attendees.length}</span>
                </button>
                <button
                  className={`attendance-filter-pill ${rosterFilter === 'ATTENDED' ? 'is-active' : ''}`}
                  onClick={() => setRosterFilter('ATTENDED')}
                  type="button"
                >
                  Checked In <span className="pill-count is-green">{checkedInCount}</span>
                </button>
                <button
                  className={`attendance-filter-pill ${rosterFilter === 'PENDING' ? 'is-active' : ''}`}
                  onClick={() => setRosterFilter('PENDING')}
                  type="button"
                >
                  Pending Arrival <span className="pill-count is-amber">{attendees.length - checkedInCount}</span>
                </button>
              </div>

              <div className="responsive-flex-search">
                <SearchBar
                  label="Search registration records"
                  onChange={setRosterSearch}
                  placeholder="Search by student name, ID or code…"
                  value={rosterSearch}
                />
              </div>
            </div>

            {/* Attendee List */}
            {filteredAttendees.length ? (
              <div className="officer-attendance-list">
                {filteredAttendees.map((attendee) => {
                  const isAttended = attendee.attendanceStatus === 'ATTENDED'
                  return (
                    <article className="officer-attendance-row" key={attendee.id}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                        <span aria-hidden="true" className="officer-person-avatar">
                          {getInitials(attendee.studentName)}
                        </span>
                        <div className="officer-attendee-identity">
                          <strong>{attendee.studentName}</strong>
                          <span>
                            {attendee.studentNumber} · {attendee.program} · Code: <code>{attendee.id}</code>
                          </span>
                        </div>
                      </div>

                      <div className="officer-attendee-status-group">
                        <div className="officer-attendee-status">
                          <Badge tone={isAttended ? 'success' : 'warning'}>
                            {isAttended ? 'ATTENDED' : 'PENDING'}
                          </Badge>
                          {attendee.checkInTime && (
                            <span className="officer-checkin-time">
                              {attendee.checkInTime} · {attendee.checkInMethod || 'Self Check-in'}
                            </span>
                          )}
                        </div>

                        {/* Quick Check-in / Reset Toggle Button */}
                        {can.recordAttendance && (
                          <div className="attendance-row-actions">
                            {isAttended ? (
                              <button
                                className="button button-ghost button-sm attendance-reset-btn"
                                onClick={() => handleQuickToggle(attendee, 'REGISTERED')}
                                title="Reset attendance status to pending"
                                type="button"
                              >
                                Reset
                              </button>
                            ) : (
                              <button
                                className="button button-primary button-sm attendance-quick-checkin-btn"
                                onClick={() => handleQuickToggle(attendee, 'ATTENDED')}
                                type="button"
                              >
                                <Icon name="check-circle" size={13} /> Check In
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            ) : (
              <EmptyState
                description={
                  rosterSearch
                    ? 'No registered students match your search criteria.'
                    : rosterFilter === 'ATTENDED'
                    ? 'No students have checked in yet.'
                    : rosterFilter === 'PENDING'
                    ? 'All registered students have already checked in!'
                    : 'Students who register for this event will appear here.'
                }
                title={rosterSearch ? 'No matching records' : 'No attendees in this view'}
              />
            )}
          </Card>
        </>
      ) : (
        <EmptyState
          description="Attendance check-in becomes available when an event is approved and published."
          title="No events ready for attendance"
        />
      )}

      {/* Confirmation Dialog for Manual Station Code */}
      <ConfirmDialog
        confirmLabel="Record attendance"
        message={`Are you sure you want to record attendance for code "${registrationCode.trim()}" at "${selectedEvent?.title ?? 'this event'}"?`}
        onCancel={() => setConfirmCheckInOpen(false)}
        onConfirm={confirmCheckIn}
        open={confirmCheckInOpen}
        title="Confirm attendance check-in"
      />

      {/* Projector / Presentation Mode Modal */}
      <Modal
        onClose={() => setIsProjectorOpen(false)}
        open={isProjectorOpen}
        size="lg"
        title="Auditorium Presentation Mode"
      >
        <div className="attendance-projector-view">
          <div className="projector-header">
            <span className="projector-kicker">WMSU EVENT ATTENDANCE SESSION</span>
            <h2 className="projector-event-title">{selectedEvent?.title}</h2>
            <div className="projector-event-meta">
              <span>{selectedEvent?.date || 'Today'}</span>
              <span>•</span>
              <span>{selectedEvent?.location || 'Campus Venue'}</span>
              <span>•</span>
              <span>{organization.name}</span>
            </div>
          </div>

          <div className="projector-code-hero">
            <span className="projector-code-sub">SCAN THIS QR CODE ON THE EVENT DETAILS PAGE (ONE-TIME CHECK-IN):</span>
            <div className="projector-qr-showcase">
              <div className="projector-qr-frame">
                <QrCodeCanvas
                  alt={`Projector QR code for ${selectedEvent?.title || 'event'}`}
                  size={220}
                  value={sessionCodeData?.qr_payload || ''}
                />
              </div>
              <div className="projector-backup-panel">
                <span className="projector-backup-label">QR NOT SCANNING? BACKUP ONE-TIME CODE:</span>
                <div className="projector-code-box">
                  <span className="projector-code-value">{sessionCodeData?.code || 'WMSU-....'}</span>
                </div>
                <small className="projector-backup-note">Each student can record attendance only once per event (QR or backup code).</small>
              </div>
            </div>
            <div className="projector-status-pill">
              <span className="live-dot" />
              <span>LIVE QR ATTENDANCE SESSION</span>
              <span>•</span>
              <strong>{checkedInCount} of {attendees.length} Students Checked In</strong>
            </div>
          </div>

          <div className="projector-instructions">
            <div className="projector-step">
              <span className="step-num">1</span>
              <div>
                <strong>Open UNIDOS Events</strong>
                <p>Open <strong>{selectedEvent?.title || 'this event'}</strong> on the UNIDOS Events page on your mobile phone or laptop.</p>
              </div>
            </div>
            <div className="projector-step">
              <span className="step-num">2</span>
              <div>
                <strong>Scan Event QR Code</strong>
                <p>Tap <strong>Scan Event Attendance QR</strong> in the Event Attendance panel and point your camera at this QR code.</p>
              </div>
            </div>
            <div className="projector-step">
              <span className="step-num">3</span>
              <div>
                <strong>Backup Code Option</strong>
                <p>If QR scanning fails, choose <strong>Use Backup One-Time Code</strong> and enter <code>{sessionCodeData?.code || 'WMSU-....'}</code>.</p>
              </div>
            </div>
          </div>

          <div className="projector-actions">
            <button className="button button-secondary" onClick={handleCopyCode} type="button">
              <Icon name="check-circle" size={16} /> {copyFeedback ? 'Code Copied!' : 'Copy Code'}
            </button>
            <button className="button button-primary" onClick={() => setIsProjectorOpen(false)} type="button">
              Close Projector View
            </button>
          </div>
        </div>
      </Modal>
      <QrScannerModal
        eventTitle={selectedEvent?.title || ''}
        onClose={() => setQrScannerOpen(false)}
        onScan={handleQrScan}
        open={qrScannerOpen}
      />
      <ExportPreviewModal
        baseFilename={exportPreview?.baseFilename || 'Attendance'}
        format={exportPreview?.format || 'csv'}
        onClose={() => setExportPreview(null)}
        onDownloaded={({ ok, format }) => {
          showToast(
            ok
              ? `Attendance roster exported to ${format === 'excel' ? 'Excel' : 'CSV'} successfully.`
              : 'No registrations to export.',
            ok ? 'success' : 'warning',
          )
        }}
        onFormatChange={(nextFormat) =>
          setExportPreview((prev) => (prev ? { ...prev, format: nextFormat } : prev))
        }
        open={Boolean(exportPreview)}
        rows={exportPreview?.rows || []}
        title="Attendance Roster Export Preview"
      />
    </div>
  )
}
