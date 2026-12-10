/**
 * Add Students & Officers Modal
 *
 * Allows an assigned Faculty Adviser (or Admin/Coordinator) to add multiple
 * students at once to an organization they handle—linking existing active
 * students or creating new INACTIVE student accounts that activate on first
 * login with password setup + COR upload.
 */
import { useMemo, useRef, useState } from 'react'
import Badge from '../ui/Badge.jsx'
import Button from '../ui/Button.jsx'
import Icon from '../ui/Icon.jsx'
import Modal from '../ui/Modal.jsx'
import SearchableSelect from '../ui/SearchableSelect.jsx'
import {
  OFFICER_HIERARCHY,
  OFFICER_ROLES_ONLY,
  ORGANIZATION_COMMITTEES,
  getHierarchyEntry,
} from '../../data/officerHierarchy.js'

const YEAR_LEVEL_OPTIONS = [
  { value: '1', label: '1st Year' },
  { value: '2', label: '2nd Year' },
  { value: '3', label: '3rd Year' },
  { value: '4', label: '4th Year' },
  { value: '5', label: '5th Year' },
  { value: '6', label: '6th Year' },
]

function makeBlankRow(defaults = {}) {
  return {
    _key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    studentNumber: '',
    firstName: '',
    middleName: '',
    lastName: '',
    suffix: '',
    email: '',
    collegeId: defaults.collegeId || '',
    departmentId: defaults.departmentId || '',
    programId: defaults.programId || '',
    collegeLabel: '',
    departmentLabel: '',
    programLabel: '',
    yearLevel: defaults.yearLevel || '1',
    position: defaults.position || 'MEMBER',
    customTitle: '',
    committee: getHierarchyEntry(defaults.position || 'MEMBER').defaultCommittee,
  }
}

function parseDelimitedLine(line, delimiter) {
  const cells = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

function escapeCsvCell(value) {
  const str = String(value ?? '')
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`
  }
  return str
}

function triggerCsvDownload(filename, headers, rows) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ]
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function matchByLabelOrId(list, rawValue, filterFn = null) {
  const clean = String(rawValue || '').trim()
  if (!clean) return null
  const pool = filterFn ? list.filter(filterFn) : list
  const lower = clean.toLowerCase()
  return (
    pool.find((item) => String(item.id) === clean) ||
    pool.find((item) => String(item.acronym || '').trim().toLowerCase() === lower) ||
    pool.find((item) => String(item.name || '').trim().toLowerCase() === lower) ||
    null
  )
}

function normalizePositionInput(rawValue, defaultPos = 'MEMBER') {
  const clean = String(rawValue || '').trim()
  if (!clean) return defaultPos
  const upper = clean.toUpperCase().replace(/[\s.-]+/g, '_')
  if (['REGULAR_MEMBER', 'GENERAL_MEMBER', 'MEMBER'].includes(upper)) return 'MEMBER'
  if (['PIO', 'PUBLIC_INFORMATION_OFFICER', 'PUBLIC_RELATIONS_OFFICER', 'PRO'].includes(upper)) return 'PRO'
  if (['VP', 'VICE_PRES', 'VICE_PRESIDENT'].includes(upper)) return 'VICE_PRESIDENT'
  if (OFFICER_HIERARCHY.some((h) => h.code === upper)) return upper
  return 'OTHER_OFFICER'
}

const fieldLabelStyle = {
  display: 'grid',
  gap: '4px',
  fontSize: '12px',
  fontWeight: 600,
  color: '#5b5258',
  minWidth: 0,
}

const compactInputStyle = {
  width: '100%',
  minWidth: 0,
  boxSizing: 'border-box',
  padding: '8px 10px',
  fontSize: '13px',
  borderRadius: '8px',
  minHeight: '38px',
}

const compactSelectStyle = {
  ...compactInputStyle,
  padding: '8px 36px 8px 10px',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

export default function BulkEnrollStudentsModal({
  open,
  onClose,
  organization,
  academicColleges = [],
  academicDepartments = [],
  academicPrograms = [],
  onPreview,
  onCommit,
}) {
  const isOfficerOnly = String(organization?.membershipType || 'WIDE').toUpperCase() === 'OFFICER_ONLY'
  const defaultPosition = isOfficerOnly ? 'OTHER_OFFICER' : 'MEMBER'
  const availablePositions = isOfficerOnly ? OFFICER_ROLES_ONLY : OFFICER_HIERARCHY

  const defaultCollegeId = organization?.collegeId ? String(organization.collegeId) : ''
  const defaultDepartmentId = organization?.departmentId ? String(organization.departmentId) : ''

  const [step, setStep] = useState('input') // 'input' | 'preview' | 'results'
  const [rows, setRows] = useState(() => [
    makeBlankRow({ position: defaultPosition }),
  ])
  const [batchRole, setBatchRole] = useState(defaultPosition)
  const [sendEmails, setSendEmails] = useState(true)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState({ completed: 0, total: 0 })
  const [errorMsg, setErrorMsg] = useState('')
  const [previewData, setPreviewData] = useState(null)
  const [commitResult, setCommitResult] = useState(null)
  const [credentialsDownloaded, setCredentialsDownloaded] = useState(false)
  const fileInputRef = useRef(null)

  const nonEmptyRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.studentNumber.trim() ||
          r.email.trim() ||
          r.firstName.trim() ||
          r.lastName.trim()
      ),
    [rows]
  )

  function resetAndClose() {
    if (
      step === 'results' &&
      commitResult?.created?.length > 0 &&
      !credentialsDownloaded
    ) {
      const confirmed = window.confirm(
        'You have not downloaded the temporary passwords CSV yet. Passwords are shown only once. Close anyway?'
      )
      if (!confirmed) return
    }
    setStep('input')
    setRows([
      makeBlankRow({ position: defaultPosition }),
    ])
    setErrorMsg('')
    setPreviewData(null)
    setCommitResult(null)
    setCredentialsDownloaded(false)
    setPasteOpen(false)
    setPasteText('')
    onClose()
  }

  function updateRow(key, patch) {
    setRows((prev) =>
      prev.map((row) => {
        if (row._key !== key) return row
        const next = { ...row, ...patch }
        if (patch.collegeId !== undefined && patch.collegeId !== row.collegeId) {
          next.departmentId = ''
          next.programId = ''
          next.collegeLabel = ''
          next.departmentLabel = ''
          next.programLabel = ''
        }
        if (patch.departmentId !== undefined && patch.departmentId !== row.departmentId) {
          next.programId = ''
          next.departmentLabel = ''
          next.programLabel = ''
        }
        if (patch.position !== undefined && patch.position !== row.position) {
          next.committee = getHierarchyEntry(patch.position).defaultCommittee
        }
        return next
      })
    )
  }

  function addRows(count) {
    const newOnes = Array.from({ length: count }, () =>
      makeBlankRow({ position: batchRole })
    )
    setRows((prev) => [...prev, ...newOnes])
  }

  function removeRow(key) {
    setRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r._key !== key)))
  }

  function applyRoleToAll() {
    const nextCommittee = getHierarchyEntry(batchRole).defaultCommittee
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        position: batchRole,
        committee: nextCommittee,
      }))
    )
  }

  function handleDownloadTemplate() {
    const sampleCollege =
      academicColleges.find((c) => String(c.id) === defaultCollegeId) || academicColleges[0]
    const sampleDept =
      academicDepartments.find(
        (d) =>
          (defaultDepartmentId && String(d.id) === defaultDepartmentId) ||
          (sampleCollege && String(d.college_id) === String(sampleCollege.id))
      ) || academicDepartments[0]
    const sampleProg =
      academicPrograms.find((p) => sampleDept && String(p.department_id) === String(sampleDept.id)) ||
      academicPrograms[0]

    triggerCsvDownload(
      `${organization?.acronym || 'org'}-students-template.csv`,
      [
        'student_number',
        'first_name',
        'middle_name',
        'last_name',
        'suffix',
        'email',
        'college',
        'department',
        'program',
        'year_level',
        'position',
        'custom_title',
        'committee',
      ],
      [
        [
          '202601001',
          'Juan',
          'Santos',
          'Dela Cruz',
          '',
          'juan.delacruz@wmsu.edu.ph',
          sampleCollege?.acronym || sampleCollege?.name || 'CCS',
          sampleDept?.acronym || sampleDept?.name || 'DCS',
          sampleProg?.acronym || sampleProg?.name || 'BSCS',
          '2',
          defaultPosition,
          '',
          getHierarchyEntry(defaultPosition).defaultCommittee,
        ],
      ]
    )
  }

  function parseTableTextIntoRows(text) {
    const lines = String(text || '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)

    if (lines.length === 0) return []

    const delimiter = lines[0].includes('\t') ? '\t' : ','
    const firstCells = parseDelimitedLine(lines[0], delimiter).map((c) => c.toLowerCase())
    const hasHeader =
      firstCells.some((c) => c.includes('student') || c.includes('email') || c.includes('first'))
    const dataLines = hasHeader ? lines.slice(1) : lines
    const headerMap = hasHeader
      ? Object.fromEntries(firstCells.map((h, idx) => [h.replace(/[^a-z0-9]+/g, '_'), idx]))
      : null

    const pick = (cells, keys, fallbackIdx) => {
      if (headerMap) {
        for (const k of keys) {
          if (headerMap[k] !== undefined && cells[headerMap[k]] !== undefined) {
            return cells[headerMap[k]]
          }
        }
        return ''
      }
      return cells[fallbackIdx] ?? ''
    }

    return dataLines.map((line) => {
      const cells = parseDelimitedLine(line, delimiter)
      const colRaw = pick(cells, ['college', 'college_name', 'college_acronym'], 6)
      const deptRaw = pick(cells, ['department', 'department_name', 'department_acronym'], 7)
      const progRaw = pick(cells, ['program', 'course', 'program_name', 'program_acronym'], 8)
      const matchedCol = matchByLabelOrId(academicColleges, colRaw)
      const matchedDept = matchByLabelOrId(
        academicDepartments,
        deptRaw,
        matchedCol ? (d) => String(d.college_id) === String(matchedCol.id) : null
      )
      const matchedProg = matchByLabelOrId(
        academicPrograms,
        progRaw,
        matchedDept ? (p) => String(p.department_id) === String(matchedDept.id) : null
      )
      const pos = normalizePositionInput(pick(cells, ['position', 'role'], 10), defaultPosition)
      const customTitle = pick(cells, ['custom_title', 'title'], 11)
      const committee = pick(cells, ['committee'], 12) || getHierarchyEntry(pos).defaultCommittee
      const yearRaw = pick(cells, ['year_level', 'year'], 9)
      const yearDigit = String(yearRaw || '').match(/[1-6]/)?.[0] || ''

      return {
        ...makeBlankRow({ position: pos }),
        studentNumber: pick(cells, ['student_number', 'student_id', 'id'], 0).replace(/\D+/g, ''),
        firstName: pick(cells, ['first_name', 'firstname'], 1),
        middleName: pick(cells, ['middle_name', 'middlename'], 2),
        lastName: pick(cells, ['last_name', 'lastname'], 3),
        suffix: pick(cells, ['suffix'], 4),
        email: pick(cells, ['email', 'wmsu_email'], 5).toLowerCase(),
        collegeId: matchedCol ? String(matchedCol.id) : '',
        departmentId: matchedDept ? String(matchedDept.id) : '',
        programId: matchedProg ? String(matchedProg.id) : '',
        collegeLabel: matchedCol ? '' : colRaw,
        departmentLabel: matchedDept ? '' : deptRaw,
        programLabel: matchedProg ? '' : progRaw,
        yearLevel: yearDigit || '1',
        position: pos,
        customTitle,
        committee,
      }
    })
  }

  async function handleCsvUpload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const imported = parseTableTextIntoRows(text)
      if (imported.length === 0) {
        setErrorMsg('The selected CSV file did not contain any student rows.')
        return
      }
      setRows((prev) => {
        const existingFilled = prev.filter(
          (r) => r.studentNumber.trim() || r.email.trim() || r.firstName.trim() || r.lastName.trim()
        )
        return [...existingFilled, ...imported]
      })
      setErrorMsg('')
    } catch {
      setErrorMsg('Unable to read the selected CSV file.')
    }
  }

  function handleApplyPaste() {
    const imported = parseTableTextIntoRows(pasteText)
    if (imported.length === 0) {
      setErrorMsg('Paste at least one row of student data.')
      return
    }
    setRows((prev) => {
      const existingFilled = prev.filter(
        (r) => r.studentNumber.trim() || r.email.trim() || r.firstName.trim() || r.lastName.trim()
      )
      return [...existingFilled, ...imported]
    })
    setPasteText('')
    setPasteOpen(false)
    setErrorMsg('')
  }

  function serializeRowForApi(row) {
    return {
      student_number: row.studentNumber.trim(),
      first_name: row.firstName.trim(),
      middle_name: row.middleName.trim() || null,
      last_name: row.lastName.trim(),
      suffix: row.suffix.trim() || null,
      email: row.email.trim().toLowerCase(),
      college_id: row.collegeId ? Number(row.collegeId) : null,
      college: row.collegeLabel || undefined,
      department_id: row.departmentId ? Number(row.departmentId) : null,
      department: row.departmentLabel || undefined,
      program_id: row.programId ? Number(row.programId) : null,
      program: row.programLabel || undefined,
      year_level: row.yearLevel,
      position: row.position,
      custom_title: row.position === 'OTHER_OFFICER' ? row.customTitle.trim() : null,
      committee: row.committee,
    }
  }

  async function handleRunPreview() {
    setErrorMsg('')
    if (nonEmptyRows.length === 0) {
      setErrorMsg('Enter or import at least one student first.')
      return
    }
    setBusy(true)
    const payload = nonEmptyRows.map(serializeRowForApi)
    const res = await onPreview(organization.id, payload)
    setBusy(false)
    if (!res?.ok) {
      setErrorMsg(res?.error || 'Unable to validate student entries.')
      return
    }
    setPreviewData(res)
    setStep('preview')
  }

  function handleRemoveErrorRows() {
    if (!previewData?.rows) return
    const badIndices = new Set(
      previewData.rows.filter((r) => r.action === 'ERROR').map((r) => r.rowIndex)
    )
    const remaining = nonEmptyRows.filter((_, idx) => !badIndices.has(idx))
    setRows(remaining.length > 0 ? remaining : [makeBlankRow({ position: defaultPosition })])
    setPreviewData(null)
    setStep('input')
  }

  async function handleCommitEnrollment() {
    if (!previewData?.rows) return
    const validIndices = new Set(
      previewData.rows.filter((r) => r.action !== 'ERROR').map((r) => r.rowIndex)
    )
    const validPayload = nonEmptyRows
      .filter((_, idx) => validIndices.has(idx))
      .map(serializeRowForApi)

    if (validPayload.length === 0) {
      setErrorMsg('There are no valid students to add.')
      return
    }

    setBusy(true)
    setErrorMsg('')
    setProgress({ completed: 0, total: validPayload.length })
    const res = await onCommit(organization.id, validPayload, {
      sendEmails,
      onProgress: (p) => setProgress(p),
    })
    setBusy(false)
    if (!res?.ok) {
      setErrorMsg(res?.error || 'Unable to enroll students.')
      return
    }
    setCommitResult(res)
    setCredentialsDownloaded(false)
    setStep('results')
  }

  function handleDownloadCredentialsCsv() {
    if (!commitResult?.created?.length) return
    triggerCsvDownload(
      `${organization?.acronym || 'org'}-new-student-credentials.csv`,
      ['student_number', 'name', 'wmsu_email', 'position', 'committee', 'temporary_password', 'account_status', 'email_sent'],
      commitResult.created.map((acc) => [
        acc.studentNumber,
        acc.name,
        acc.email,
        acc.positionTitle,
        acc.committee,
        acc.tempPassword,
        acc.accountStatus,
        acc.emailSent ? 'YES' : 'NO',
      ])
    )
    setCredentialsDownloaded(true)
  }

  function handleDownloadFailedCsv() {
    if (!commitResult?.failed?.length) return
    triggerCsvDownload(
      `${organization?.acronym || 'org'}-failed-enrollments.csv`,
      ['row_number', 'student_number', 'name', 'email', 'error'],
      commitResult.failed.map((f) => [f.rowNumber, f.studentNumber, f.name, f.email, f.error])
    )
  }

  return (
    <Modal
      onClose={resetAndClose}
      open={open}
      size="xl"
      title={`Add Students & Officers — ${organization?.acronym || organization?.name || 'Organization'}`}
    >
      <div style={{ display: 'grid', gap: '16px' }}>
        {step === 'input' && (
          <>
            {/* Clean Top Toolbar */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '10px',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 14px',
                background: '#faf6f7',
                border: '1px solid #ede2e5',
                borderRadius: '12px',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                <Button onClick={handleDownloadTemplate} size="sm" type="button" variant="secondary">
                  <Icon name="document" size={14} /> CSV Template
                </Button>
                <Button onClick={() => fileInputRef.current?.click()} size="sm" type="button" variant="secondary">
                  <Icon name="plus" size={14} /> Import CSV
                </Button>
                <input
                  accept=".csv,text/csv"
                  onChange={handleCsvUpload}
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  type="file"
                />
                <Button onClick={() => setPasteOpen((v) => !v)} size="sm" type="button" variant="outline">
                  {pasteOpen ? 'Close Paste' : 'Paste from Excel'}
                </Button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                <select
                  aria-label="Default role for all students"
                  className="input"
                  onChange={(e) => setBatchRole(e.target.value)}
                  style={{ ...compactSelectStyle, width: 'auto', minWidth: '155px', background: '#fff' }}
                  value={batchRole}
                >
                  {availablePositions.map((role) => (
                    <option key={role.code} value={role.code}>
                      {role.code === 'MEMBER' ? 'Regular Member' : `Rank ${role.rank}: ${role.title}`}
                    </option>
                  ))}
                </select>
                <Button onClick={applyRoleToAll} size="sm" type="button" variant="secondary">
                  Apply Role to All
                </Button>
              </div>
            </div>

            {pasteOpen && (
              <div style={{ display: 'grid', gap: '10px', padding: '14px', background: '#fdfafb', borderRadius: '12px', border: '1px solid #e7d7dc' }}>
                <label style={{ fontSize: '12.5px', fontWeight: 600, color: '#4a3d42' }}>
                  Paste rows from Excel or Google Sheets (Student ID, First Name, Middle Name, Last Name, Suffix, WMSU Email, College, Department, Program, Year, Position)
                </label>
                <textarea
                  className="input"
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder="202601001&#9;Juan&#9;Santos&#9;Dela Cruz&#9;&#9;juan.delacruz@wmsu.edu.ph&#9;CCS&#9;DCS&#9;BSCS&#9;2&#9;MEMBER"
                  rows={4}
                  value={pasteText}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <Button onClick={() => setPasteOpen(false)} size="sm" type="button" variant="secondary">Cancel</Button>
                  <Button onClick={handleApplyPaste} size="sm" type="button" variant="primary">Add Pasted Students</Button>
                </div>
              </div>
            )}

            {/* Clean Stacked Student Cards — Zero Horizontal Scroll */}
            <div style={{ display: 'grid', gap: '12px', maxHeight: '52vh', overflowY: 'auto', paddingRight: '4px' }}>
              {rows.map((row, idx) => {
                const filteredDepts = row.collegeId
                  ? academicDepartments.filter((d) => String(d.college_id) === String(row.collegeId))
                  : []
                const filteredProgs = row.departmentId
                  ? academicPrograms.filter((p) => String(p.department_id) === String(row.departmentId))
                  : []
                return (
                  <div
                    key={row._key}
                    style={{
                      display: 'grid',
                      gap: '12px',
                      padding: '14px 16px',
                      background: '#ffffff',
                      border: '1px solid #ece1e4',
                      borderRadius: '12px',
                      boxShadow: '0 1px 2px rgba(42, 16, 25, 0.04)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: '24px',
                            height: '24px',
                            borderRadius: '999px',
                            background: '#f5e8ec',
                            color: '#800020',
                            fontSize: '12px',
                            fontWeight: 700,
                          }}
                        >
                          {idx + 1}
                        </span>
                        <span style={{ fontSize: '13px', fontWeight: 600, color: '#3b2e33' }}>
                          {row.firstName || row.lastName
                            ? `${row.firstName} ${row.lastName}`.trim()
                            : `Student #${idx + 1}`}
                        </span>
                      </div>
                      {rows.length > 1 && (
                        <button
                          aria-label={`Remove student ${idx + 1}`}
                          onClick={() => removeRow(row._key)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#8f7d84',
                            cursor: 'pointer',
                            fontSize: '13px',
                            fontWeight: 600,
                            padding: '2px 6px',
                            borderRadius: '6px',
                          }}
                          type="button"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    {/* Row 1: Identity (4 balanced columns) */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
                      <label style={fieldLabelStyle}>
                        <span>Student ID <span className="required-asterisk">*</span></span>
                        <input
                          className="input"
                          onChange={(e) => updateRow(row._key, { studentNumber: e.target.value.replace(/\D+/g, '') })}
                          placeholder="e.g. 202600001"
                          style={compactInputStyle}
                          type="text"
                          value={row.studentNumber}
                        />
                      </label>
                      <label style={fieldLabelStyle}>
                        <span>First Name <span className="required-asterisk">*</span></span>
                        <input
                          className="input"
                          onChange={(e) => updateRow(row._key, { firstName: e.target.value })}
                          placeholder="First name"
                          style={compactInputStyle}
                          type="text"
                          value={row.firstName}
                        />
                      </label>
                      <label style={fieldLabelStyle}>
                        <span>Last Name <span className="required-asterisk">*</span></span>
                        <input
                          className="input"
                          onChange={(e) => updateRow(row._key, { lastName: e.target.value })}
                          placeholder="Last name"
                          style={compactInputStyle}
                          type="text"
                          value={row.lastName}
                        />
                      </label>
                      <label style={fieldLabelStyle}>
                        <span>WMSU Email <span className="required-asterisk">*</span></span>
                        <input
                          className="input"
                          onChange={(e) => updateRow(row._key, { email: e.target.value })}
                          placeholder="name@wmsu.edu.ph"
                          style={compactInputStyle}
                          type="email"
                          value={row.email}
                        />
                      </label>
                    </div>

                    {/* Row 2: Academic (3 wide columns — SearchableSelect prevents arrow overlap) */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                      <div style={fieldLabelStyle}>
                        <span>College <span className="required-asterisk">*</span></span>
                        <SearchableSelect
                          allowClear={false}
                          onChange={(val) => updateRow(row._key, { collegeId: val })}
                          options={academicColleges.map((c) => ({
                            value: String(c.id),
                            label: c.acronym ? `${c.acronym} — ${c.name}` : c.name,
                            acronym: c.acronym || '',
                          }))}
                          placeholder={row.collegeLabel ? `Unmatched: ${row.collegeLabel}` : 'Select college…'}
                          showSearchIcon={false}
                          value={row.collegeId}
                        />
                      </div>
                      <div style={fieldLabelStyle}>
                        <span>Department <span className="required-asterisk">*</span></span>
                        <SearchableSelect
                          allowClear={false}
                          disabled={!row.collegeId}
                          onChange={(val) => updateRow(row._key, { departmentId: val })}
                          options={filteredDepts.map((d) => ({
                            value: String(d.id),
                            label: d.acronym ? `${d.acronym} — ${d.name}` : d.name,
                            acronym: d.acronym || '',
                          }))}
                          placeholder={row.departmentLabel ? `Unmatched: ${row.departmentLabel}` : 'Select department…'}
                          showSearchIcon={false}
                          value={row.departmentId}
                        />
                      </div>
                      <div style={fieldLabelStyle}>
                        <span>Program <span className="required-asterisk">*</span></span>
                        <SearchableSelect
                          allowClear={false}
                          disabled={!row.departmentId}
                          onChange={(val) => updateRow(row._key, { programId: val })}
                          options={filteredProgs.map((p) => ({
                            value: String(p.id),
                            label: p.acronym ? `${p.acronym} — ${p.name}` : p.name,
                            acronym: p.acronym || '',
                          }))}
                          placeholder={row.programLabel ? `Unmatched: ${row.programLabel}` : 'Select program…'}
                          showSearchIcon={false}
                          value={row.programId}
                        />
                      </div>
                    </div>

                    {/* Row 3: Year Level, Role & Committee (3 balanced columns) */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                      <label style={fieldLabelStyle}>
                        <span>Year Level <span className="required-asterisk">*</span></span>
                        <select
                          className="input"
                          onChange={(e) => updateRow(row._key, { yearLevel: e.target.value })}
                          style={compactSelectStyle}
                          value={row.yearLevel}
                        >
                          {YEAR_LEVEL_OPTIONS.map((y) => (
                            <option key={y.value} value={y.value}>{y.label}</option>
                          ))}
                        </select>
                      </label>
                      <div style={fieldLabelStyle}>
                        <span>Role / Position <span className="required-asterisk">*</span></span>
                        <SearchableSelect
                          allowClear={false}
                          onChange={(val) => updateRow(row._key, { position: val })}
                          options={availablePositions.map((role) => ({
                            value: role.code,
                            label: role.code === 'MEMBER' ? 'Regular Member' : role.title,
                          }))}
                          placeholder="Select role…"
                          showSearchIcon={false}
                          value={row.position}
                        />
                      </div>
                      <div style={fieldLabelStyle}>
                        <span>Committee</span>
                        <SearchableSelect
                          allowClear={false}
                          onChange={(val) => updateRow(row._key, { committee: val })}
                          options={ORGANIZATION_COMMITTEES.map((comm) => ({
                            value: comm,
                            label: comm,
                          }))}
                          placeholder="Select committee…"
                          showSearchIcon={false}
                          value={row.committee}
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Clean Footer Controls */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', justifyContent: 'space-between', paddingTop: '4px' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <Button onClick={() => addRows(1)} size="sm" type="button" variant="secondary">
                  <Icon name="plus" size={13} /> Add Student
                </Button>
                <Button onClick={() => addRows(5)} size="sm" type="button" variant="outline">
                  + Add 5 Students
                </Button>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#4e4046', cursor: 'pointer' }}>
                <input
                  checked={sendEmails}
                  onChange={(e) => setSendEmails(e.target.checked)}
                  type="checkbox"
                />
                Email temporary passwords to new students&apos; WMSU inbox
              </label>
            </div>

            {errorMsg && <p className="auth-error" role="alert">{errorMsg}</p>}

            <div className="officer-modal-actions">
              <Button onClick={resetAndClose} type="button" variant="secondary">Cancel</Button>
              <Button disabled={busy || nonEmptyRows.length === 0} onClick={handleRunPreview} type="button" variant="primary">
                {busy ? 'Validating…' : `Review & Validate (${nonEmptyRows.length})`}
              </Button>
            </div>
          </>
        )}

        {step === 'preview' && previewData && (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <Badge tone="info">New Accounts: {previewData.summary.createCount}</Badge>
              <Badge tone="success">Link Existing: {previewData.summary.linkCount}</Badge>
              <Badge tone="neutral">Role Updates: {previewData.summary.updateCount}</Badge>
              <Badge tone={previewData.summary.errorCount > 0 ? 'danger' : 'success'}>
                Blocked: {previewData.summary.errorCount}
              </Badge>
              {previewData.summary.warningCount > 0 && (
                <Badge tone="warning">Seat Replacements: {previewData.summary.warningCount}</Badge>
              )}
            </div>

            <div style={{ overflowX: 'auto', border: '1px solid #ece3e6', borderRadius: '12px', maxHeight: '46vh' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: '#faf5f6', textAlign: 'left', borderBottom: '1px solid #ece3e6' }}>
                    <th style={{ padding: '10px 12px' }}>#</th>
                    <th style={{ padding: '10px 12px' }}>Student</th>
                    <th style={{ padding: '10px 12px' }}>Email</th>
                    <th style={{ padding: '10px 12px' }}>Role</th>
                    <th style={{ padding: '10px 12px' }}>Status</th>
                    <th style={{ padding: '10px 12px' }}>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {previewData.rows.map((r) => (
                    <tr key={r.rowIndex} style={{ borderBottom: '1px solid #f2ecef', background: r.action === 'ERROR' ? '#fff5f6' : '#fff' }}>
                      <td style={{ padding: '10px 12px', color: '#6d6570' }}>{r.rowNumber}</td>
                      <td style={{ padding: '10px 12px' }}>
                        <strong>{[r.firstName, r.lastName].filter(Boolean).join(' ') || '—'}</strong>
                        <div style={{ color: '#6d6570', fontSize: '12px' }}>ID: {r.studentNumber || '—'}</div>
                      </td>
                      <td style={{ padding: '10px 12px' }}>{r.email || '—'}</td>
                      <td style={{ padding: '10px 12px' }}>{r.positionTitle}</td>
                      <td style={{ padding: '10px 12px' }}>
                        <Badge
                          tone={
                            r.action === 'CREATE_ACCOUNT'
                              ? 'info'
                              : r.action === 'LINK_EXISTING'
                                ? 'success'
                                : r.action === 'UPDATE_ROLE'
                                  ? 'neutral'
                                  : 'danger'
                          }
                        >
                          {r.action === 'CREATE_ACCOUNT'
                            ? 'New Account'
                            : r.action === 'LINK_EXISTING'
                              ? 'Existing Student'
                              : r.action === 'UPDATE_ROLE'
                                ? 'Update Role'
                                : 'Blocked'}
                        </Badge>
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        {r.error ? (
                          <span style={{ color: '#b42318', fontWeight: 500 }}>{r.error}</span>
                        ) : (
                          <div style={{ display: 'grid', gap: '4px' }}>
                            {r.academic && (
                              <span style={{ color: '#5b5258', fontSize: '12px' }}>
                                {r.academic.collegeName} · {r.academic.departmentName} · {r.academic.programAcronym || r.academic.programName} (Year {r.academic.yearLevel})
                              </span>
                            )}
                            {r.warnings?.map((w, i) => (
                              <span key={i} style={{ color: '#b54708', fontWeight: 600, fontSize: '12px' }}>
                                ⚠ {w}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {busy && progress.total > 0 && (
              <div className="status-callout status-callout--info">
                Adding students… {progress.completed} / {progress.total} processed.
              </div>
            )}

            {errorMsg && <p className="auth-error" role="alert">{errorMsg}</p>}

            <div className="officer-modal-actions" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '8px' }}>
                <Button disabled={busy} onClick={() => setStep('input')} type="button" variant="secondary">
                  ← Back to Edit
                </Button>
                {previewData.summary.errorCount > 0 && (
                  <Button disabled={busy} onClick={handleRemoveErrorRows} type="button" variant="outline">
                    Remove {previewData.summary.errorCount} Blocked Row(s)
                  </Button>
                )}
              </div>
              <Button
                disabled={busy || previewData.summary.total - previewData.summary.errorCount <= 0}
                onClick={handleCommitEnrollment}
                type="button"
                variant="primary"
              >
                {busy
                  ? 'Adding Students…'
                  : `Confirm & Add ${previewData.summary.total - previewData.summary.errorCount} Student(s)`}
              </Button>
            </div>
          </>
        )}

        {step === 'results' && commitResult && (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <Badge tone="info">Created: {commitResult.summary.createdCount}</Badge>
              <Badge tone="success">Linked Existing: {commitResult.summary.linkedCount}</Badge>
              <Badge tone="neutral">Role Updated: {commitResult.summary.updatedCount}</Badge>
              <Badge tone={commitResult.summary.failedCount > 0 ? 'danger' : 'success'}>
                Failed: {commitResult.summary.failedCount}
              </Badge>
            </div>

            {commitResult.created.length > 0 && (
              <div className="status-callout status-callout--warning">
                <strong>Download Temporary Passwords Now:</strong> Temporary passwords are shown <b>only once</b>.
                {sendEmails && commitResult.mailerConfigured
                  ? ' Welcome emails were also sent where email delivery succeeded.'
                  : ' Download the CSV below to share login details with your students.'}
              </div>
            )}

            {commitResult.created.length > 0 && (
              <div style={{ overflowX: 'auto', border: '1px solid #ece3e6', borderRadius: '12px', maxHeight: '38vh' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#faf5f6', textAlign: 'left', borderBottom: '1px solid #ece3e6' }}>
                      <th style={{ padding: '10px 12px' }}>Student ID</th>
                      <th style={{ padding: '10px 12px' }}>Name</th>
                      <th style={{ padding: '10px 12px' }}>WMSU Email</th>
                      <th style={{ padding: '10px 12px' }}>Role</th>
                      <th style={{ padding: '10px 12px' }}>Temp Password</th>
                      <th style={{ padding: '10px 12px' }}>Email</th>
                    </tr>
                  </thead>
                  <tbody>
                    {commitResult.created.map((acc) => (
                      <tr key={acc.studentNumber} style={{ borderBottom: '1px solid #f2ecef' }}>
                        <td style={{ padding: '10px 12px' }}>{acc.studentNumber}</td>
                        <td style={{ padding: '10px 12px' }}>{acc.name}</td>
                        <td style={{ padding: '10px 12px' }}>{acc.email}</td>
                        <td style={{ padding: '10px 12px' }}>{acc.positionTitle}</td>
                        <td style={{ padding: '10px 12px', fontFamily: 'Consolas, monospace', fontWeight: 700 }}>{acc.tempPassword}</td>
                        <td style={{ padding: '10px 12px' }}>
                          <Badge tone={acc.emailSent ? 'success' : 'neutral'}>{acc.emailSent ? 'Sent' : 'CSV Only'}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {commitResult.failed.length > 0 && (
              <div style={{ display: 'grid', gap: '6px' }}>
                <h4 style={{ margin: 0, color: '#b42318' }}>Failed Entries ({commitResult.failed.length})</h4>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px', color: '#7a271a' }}>
                  {commitResult.failed.map((f, idx) => (
                    <li key={idx}>
                      Row {f.rowNumber} ({f.studentNumber || f.email || 'Unknown'}): {f.error}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="officer-modal-actions" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {commitResult.created.length > 0 && (
                  <Button onClick={handleDownloadCredentialsCsv} type="button" variant="primary">
                    <Icon name="document" size={14} /> Download Credentials CSV
                  </Button>
                )}
                {commitResult.failed.length > 0 && (
                  <Button onClick={handleDownloadFailedCsv} type="button" variant="outline">
                    Download Failed Rows CSV
                  </Button>
                )}
              </div>
              <Button onClick={resetAndClose} type="button" variant="secondary">Done</Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
