/**
 * Student Affairs Admin Portal Pages (`/admin/*`)
 *
 * Implements campus-wide global Admin access across Dashboard, User & Adviser
 * Account Management (including pre-generation of Faculty Adviser accounts),
 * Organization Accreditation & Standing, Campus Events, Approval Center,
 * Compliance Documents, Reports, 1-Month Interval Analytics + Data Export,
 * Audit Logs, and System Settings.
 */
import { useState, useMemo } from 'react'
import { Link, useLocation, useOutletContext } from 'react-router-dom'
import PageHeader from '../components/layout/PageHeader.jsx'
import Badge from '../components/ui/Badge.jsx'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'
import Modal from '../components/ui/Modal.jsx'
import CorDocumentPreview from '../components/ui/CorDocumentPreview.jsx'
import { resolveModalTone } from '../components/ui/modalUtils.js'
import Table from '../components/ui/Table.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import { UserProfileBanner } from '../components/ui/UserAvatar.jsx'
import Icon from '../components/ui/Icon.jsx'
import { useToast } from '../components/ui/useToast.js'
import { adminDefaultSettings } from '../data/navigation.js'
import { formatDisplayName, isValidEmail } from '../data/displayName.js'
import { downloadFileFromEndpoint } from '../data/fileDownload.js'
import { buildHorizontalBarsPngDataUrl, svgElementToPngDataUrl } from '../data/exportUtils.js'
import {
  ORGANIZATION_MEMBERSHIP_TYPES,
  PRIVATE_ACCESS_MODES,
  getMembershipTypeMeta,
  getPrivateAccessModeMeta,
} from '../data/organizationTypes.js'
import AcademicStructureCard from '../components/admin/AcademicStructureCard.jsx'
import AuditLogTracker from '../components/admin/AuditLogTracker.jsx'
import ChangePasswordModal from '../components/auth/ChangePasswordModal.jsx'
import ExportPreviewModal from '../components/ui/ExportPreviewModal.jsx'
import SearchableSelect from '../components/ui/SearchableSelect.jsx'

const decisionOptions = ['APPROVED', 'RETURNED', 'REJECTED']
const roleOptions = ['Student', 'Organization Officer', 'Faculty Adviser', 'Student Affairs Admin']

function toneFor(status = '') {
  if (['ACTIVE', 'APPROVED', 'ACCREDITED', 'PUBLISHED', 'VERIFIED'].includes(status)) return 'success'
  if (['PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'RETURNED', 'RETURNED_FOR_REVISION'].includes(status)) return 'warning'
  if (['REJECTED', 'SUSPENDED', 'REVOKED'].includes(status)) return 'danger'
  return 'neutral'
}

function humanize(value) {
  const text = String(value ?? '—').replaceAll('_', ' ').toLowerCase()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function Status({ value }) {
  return <Badge tone={toneFor(value)}>{humanize(value)}</Badge>
}

function FilterSelect({ label, onChange, options, value }) {
  const normalizedOptions = (Array.isArray(options) ? options : []).map((option) => {
    if (option && typeof option === 'object') {
      const optValue = option.value ?? ''
      const optLabel = option.label ?? (optValue === 'All' ? 'All' : humanize(optValue))
      return { value: optValue, label: optLabel }
    }
    return {
      value: option,
      label: option === 'All' ? 'All' : humanize(option),
    }
  })

  if (normalizedOptions.length > 8) {
    const hasAll = normalizedOptions[0]?.value === 'All'
    return (
      <div className="admin-filter-field">
        <span>{label}</span>
        <SearchableSelect
          allowClear={hasAll}
          ariaLabel={label}
          emptyOptionLabel={hasAll ? normalizedOptions[0].label : ''}
          emptyOptionValue={hasAll ? 'All' : ''}
          onChange={onChange}
          options={normalizedOptions}
          placeholder={`Search ${String(label || '').toLowerCase()}…`}
          showSearchIcon={false}
          value={value}
        />
      </div>
    )
  }
  return (
    <label className="admin-filter-field">
      <span>{label}</span>
      <select onChange={(event) => onChange(event.target.value)} value={value}>
        {normalizedOptions.map((option) => (
          <option key={String(option.value)} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

function Metric({ label, value, detail, to }) {
  const card = (
    <Card className={`admin-metric-card${to ? ' is-clickable' : ''}`}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value tabular-nums">{value}</strong>
      {(detail || to) && (
        <small className="stat-note">
          <span>{detail || 'View details'}</span>
          {to && <Icon name="arrow-right" size={13} />}
        </small>
      )}
    </Card>
  )
  if (to) {
    return (
      <Link className="admin-metric-link" to={to}>
        {card}
      </Link>
    )
  }
  return card
}

function FilterBar({ search, setSearch, className = '', children }) {
  return (
    <div className={`admin-filter-bar${className ? ` ${className}` : ''}`}>
      <label className="admin-filter-field admin-filter-search">
        <span>Search</span>
        <input
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search records"
          type="search"
          value={search}
        />
      </label>
      {children}
    </div>
  )
}

function RecordModal(props) {
  if (!props.item) return null
  const { item } = props
  const modalKey = `${item.entityType ?? item.type ?? item.kind ?? ''}:${item.id ?? item.orgId ?? item.eventId ?? item.documentId ?? item.name ?? item.title ?? ''}`
  return <RecordModalContent key={modalKey} {...props} />
}

const RECORD_MODAL_EXCLUDED_KEYS = new Set([
  'id',
  'orgId',
  'organizationId',
  'eventId',
  'applicationId',
  'documentId',
  'adviserId',
  'adviserUserId',
  'userId',
  'studentDbId',
  'studentRecordId',
  'createdBy',
  'approvedBy',
  'dbUserId',
  'programId',
  'adviserRecordId',
  'rawRole',
  'rawPosition',
  'notificationPreferences',
  'notifications',
  'proposedOfficers',
  'documents',
  'supportingDocuments',
  'eventIds',
  'announcements',
  'officers',
  'rawStatus',
  'entityKind',
  'canReview',
  'hasComplianceFile',
  'hasFileData',
  'hasCor',
  'fileUrl',
  'publicDocuments',
  'officialEmail',
  'contactNumber',
  'socialMedia',
  'registrationClosed',
  'isPublished',
  'startDatetime',
  'endDatetime',
  'createdAt',
  'appliedAt',
  'reviewedAt',
  'complianceFileData',
  'corFileData',
  'imageData',
  'hasImage',
  'logo',
  '__event',
  '__application',
  '__document',
  '__approval',
])

const RECORD_MODAL_LABELS = {
  title: 'Title',
  name: 'Name',
  acronym: 'Acronym',
  organizationName: 'Organization',
  organizationAcronym: 'Org Acronym',
  type: 'Record Type',
  eventType: 'Event Type',
  docType: 'Document Type',
  status: 'Status',
  category: 'Category',
  scope: 'Scope',
  college: 'College',
  collegeName: 'College',
  department: 'Department',
  departmentName: 'Department',
  submittedBy: 'Submitted By',
  createdByName: 'Created By',
  submittedDate: 'Submitted Date',
  applicationDate: 'Application Date',
  decisionDate: 'Decision Date',
  adviserDecisionDate: 'Adviser Decision Date',
  adminApprovedAt: 'Admin Approved Date',
  date: 'Event Date',
  time: 'Schedule Time',
  startTime: 'Start Time',
  endTime: 'End Time',
  location: 'Venue / Location',
  venue: 'Venue',
  capacity: 'Participant Limit',
  maxParticipants: 'Participant Limit',
  registrations: 'Registrations',
  registeredCount: 'Registered Participants',
  attendedCount: 'Verified Attendees',
  attendance: 'Attendance Count',
  adviserName: 'Faculty Adviser',
  adviserEmail: 'Adviser Email',
  desiredRole: 'Desired Role',
  program: 'Course / Program',
  yearLevel: 'Year Level',
  studentId: 'Student ID',
  email: 'Email',
  corFileName: 'COR Document',
  complianceFileName: 'Compliance Document',
  imageName: 'Event Cover Image',
  decisionReason: 'Decision Notes',
  revisionNote: 'Revision Feedback',
  reviewRemarks: 'Review Remarks',
  processedBy: 'Reviewed By',
  description: 'Description',
  reason: 'Reason',
  message: 'Message',
}

function buildRecordModalFields(item) {
  const seenLabels = new Set()
  return Object.entries(item)
    .filter(([key, value]) => {
      if (RECORD_MODAL_EXCLUDED_KEYS.has(key) || key.startsWith('__')) return false
      if (value === null || value === undefined || value === '' || typeof value === 'object') return false
      if (key === 'venue' && value === item.location) return false
      if (key === 'maxParticipants' && item.capacity !== undefined) return false
      if (key === 'registeredCount' && item.registrations !== undefined) return false
      if (key === 'attendance' && item.attendedCount !== undefined) return false
      if (key === 'eventType' && value === item.category) return false
      if (key === 'startTime' && item.time) return false
      if (key === 'endTime' && item.time) return false
      return true
    })
    .reduce((acc, [key, value]) => {
      const label =
        RECORD_MODAL_LABELS[key] ||
        key.replace(/([A-Z])/g, ' $1').replace(/^./, (char) => char.toUpperCase()).trim()
      if (seenLabels.has(label)) return acc
      seenLabels.add(label)
      const displayValue = typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)
      acc.push([key, label, displayValue])
      return acc
    }, [])
}

function RecordModalContent({
  item,
  onClose,
  onDecision,
  canDecide = false,
  decisionLabels = {},
  allowedDecisions = decisionOptions,
}) {
  const [decision, setDecision] = useState('')
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)

  if (!item) return null

  const effectiveStatus = decision || item.status
  const modalTone = resolveModalTone('', effectiveStatus)

  const complianceFile = item.complianceFileName || item.supportingDocuments?.[0] || item.fileName || null
  const fields = buildRecordModalFields(item)

  const corEndpoint =
    item.hasCor && (item.userId || item.dbUserId || item.applicationId || item.id)
      ? item.applicationId
        ? `/api/members/applications/${item.applicationId}/cor`
        : `/api/users/${item.dbUserId || item.id}/cor`
      : ''

  const fileEndpointConfig = item.hasComplianceFile && (item.eventId || item.id)
    ? {
        endpoint: `/api/events/${item.eventId || item.id}/compliance-file`,
        dataField: 'compliance_file_data',
        nameField: 'compliance_file_name',
        fallbackName: complianceFile || 'compliance-document',
        label: 'Download Compliance File',
      }
    : (item.hasFileData || (item.fileUrl && /^https?:\/\//i.test(item.fileUrl))) && (item.documentId || item.id)
      ? {
          endpoint: `/api/documents/${item.documentId || item.id}/file`,
          dataField: 'file_data',
          nameField: 'file_name',
          fallbackUrlField: 'drive_view_link',
          fallbackName: item.fileName || item.title || 'document',
          label: 'Download Attachment',
        }
      : null

  function submit() {
    if (!decision) {
      onClose()
      return
    }
    if (['RETURNED', 'REJECTED'].includes(decision) && !comment.trim()) {
      setError('Add a reason or revision comment before continuing.')
      return
    }
    setConfirming(true)
  }

  async function applyDecision() {
    const succeeded = await onDecision(decision, comment)
    setConfirming(false)
    if (!succeeded) {
      setError('Unable to save this decision. Please refresh and try again.')
      return
    }
    onClose()
  }

  const DEFAULT_DECISION_VERBS = {
    APPROVED: 'approve',
    REJECTED: 'reject',
    RETURNED: 'return',
  }
  const decisionVerb = (
    decisionLabels[decision] ??
    DEFAULT_DECISION_VERBS[decision] ??
    String(decision).replace('_', ' ')
  ).toLowerCase()
  const confirmTone =
    decision === 'APPROVED' ? 'success' : decision === 'RETURNED' ? 'warning' : 'danger'

  return (
    <div className="admin-page">
      <ConfirmDialog
        confirmLabel="Yes, confirm"
        message={`Are you sure you want to ${decisionVerb} "${item.title ?? item.name ?? 'this item'}"?`}
        onCancel={() => setConfirming(false)}
        onConfirm={applyDecision}
        open={confirming}
        title="Confirm administrative decision"
        tone={confirmTone}
      />
      <Modal
        onClose={onClose}
        open={!confirming}
        size="lg"
        status={effectiveStatus}
        title={item.title ?? item.name ?? 'Record details'}
      >
        {effectiveStatus && (
          <div className={`status-callout status-callout--row ${modalTone ? `status-callout--${modalTone}` : ''}`}>
            <strong>{decision ? 'Selected decision' : 'Current status'}</strong>
            <Status value={effectiveStatus} />
          </div>
        )}
        {(complianceFile || fileEndpointConfig) && (
          <div className="compliance-upload-badge" style={{ marginBottom: '14px', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Icon name="file" size={16} />
              <span>
                Attached Document: <strong>{complianceFile || 'Stored file'}</strong>
              </span>
            </div>
            {fileEndpointConfig && (
              <Button
                onClick={async () => {
                  const res = await downloadFileFromEndpoint(fileEndpointConfig)
                  if (!res.ok) setError(res.error || 'Unable to retrieve stored file.')
                }}
                size="sm"
                variant="secondary"
              >
                {fileEndpointConfig.label}
              </Button>
            )}
          </div>
        )}
        {corEndpoint && (
          <div style={{ marginBottom: '14px' }}>
            <CorDocumentPreview
              endpoint={corEndpoint}
              fileName={item.corFileName || 'COR-document'}
              hasCor={Boolean(item.hasCor)}
              onDownloadError={(msg) => setError(msg)}
              studentName={item.name || item.title || 'Student'}
            />
          </div>
        )}
        {item.imageData && (
          <div className="event-image-review-card" style={{ marginBottom: '14px' }}>
            <img
              alt={`${item.title || item.name || 'Event'} cover`}
              className="event-image-review-img"
              src={item.imageData}
            />
            {item.imageName && <small>Event Cover Image: {item.imageName}</small>}
          </div>
        )}
        <dl className="admin-detail-list">
          {fields.map(([key, label, displayValue]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>{displayValue}</dd>
            </div>
          ))}
          {Object.entries(item)
            .filter(([key, value]) => Array.isArray(value) && !RECORD_MODAL_EXCLUDED_KEYS.has(key) && !['documents', 'proposedOfficers', 'supportingDocuments', 'eventIds', 'announcements', 'officers', 'publicDocuments'].includes(key))
            .map(([key, values]) => (
              <div key={key}>
                <dt>{RECORD_MODAL_LABELS[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, (char) => char.toUpperCase()).trim()}</dt>
                <dd>{values.length ? values.join(', ') : 'None recorded'}</dd>
              </div>
            ))}
          {Array.isArray(item.documents) && item.documents.length > 0 && (
            <div>
              <dt>Supporting documents</dt>
              <dd>{item.documents.join(', ')}</dd>
            </div>
          )}
          {Array.isArray(item.proposedOfficers) && (
            <div>
              <dt>Proposed officers</dt>
              <dd>{item.proposedOfficers.map((officer) => `${officer.name} — ${officer.position}`).join(', ')}</dd>
            </div>
          )}
        </dl>
        {canDecide && (
          <div className="admin-modal-decision">
            <label>
              <span>Decision</span>
              <select onChange={(event) => setDecision(event.target.value)} value={decision}>
                <option value="">Choose a decision</option>
                {allowedDecisions.map((option) => (
                  <option key={option} value={option}>
                    {decisionLabels[option] ?? option.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </label>
            {decision && (
              <label>
                <span>
                  {decision === 'RETURNED' ? 'Revision comments' : decision === 'REJECTED' ? 'Reason' : 'Remarks (optional)'}{' '}
                  {['RETURNED', 'REJECTED'].includes(decision) && (
                    <span aria-hidden="true" className="required-asterisk">*</span>
                  )}
                </span>
                <textarea onChange={(event) => setComment(event.target.value)} value={comment} />
              </label>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <Button onClick={submit}>{decision ? 'Continue' : 'Close'}</Button>
          </div>
        )}
      </Modal>
    </div>
  )
}

function OrganizationEditModal(props) {
  if (!props.organization) return null
  const modalKey = String(props.organization.id ?? props.organization.name ?? 'org')
  return <OrganizationEditModalContent key={modalKey} {...props} />
}

function OrganizationEditModalContent({
  organization,
  onClose,
  onSave,
  categories = [],
  advisers = [],
  colleges = [],
  departments = [],
}) {
  const [form, setForm] = useState(null)

  if (!organization) return null
  const categoryOptions =
    Array.isArray(categories) && categories.length > 0
      ? categories
      : adminDefaultSettings.organizationCategories
  const values = form ?? {
    name: organization.name ?? '',
    acronym: organization.acronym ?? '',
    category: organization.category ?? categoryOptions[0] ?? 'Academic',
    membershipType: organization.membershipType ?? 'WIDE',
    privateAccessMode: organization.privateAccessMode ?? 'INVITE_ONLY',
    privateAccessCode: organization.privateAccessCode ?? '',
    privateAccessNotes: organization.privateAccessNotes ?? '',
    adviserId: organization.adviserId ? String(organization.adviserId) : '',
    scope: organization.scope ?? 'UNIVERSITY',
    collegeId: organization.collegeId ? String(organization.collegeId) : '',
    departmentId: organization.departmentId ? String(organization.departmentId) : '',
    eligibleLevel: organization.eligibleLevel ?? 'UNDERGRADUATE',
    minYearLevel: organization.minYearLevel ? String(organization.minYearLevel) : '',
    maxYearLevel: organization.maxYearLevel ? String(organization.maxYearLevel) : '',
    eligibilityNotes: organization.eligibilityNotes ?? '',
    description: organization.description ?? '',
  }
  const selectedTypeMeta = getMembershipTypeMeta(values.membershipType)
  const editCategories = [...new Set([...categoryOptions, values.category].filter(Boolean))]
  const filteredDepartments = values.collegeId
    ? departments.filter((dept) => String(dept.college_id) === String(values.collegeId))
    : departments

  return (
    <Modal onClose={onClose} open size="md" status={organization.status} title={`Edit ${organization.name}`}>
      <div className="admin-settings-form">
        <label>
          <span>Name</span>
          <input
            onChange={(event) =>
              setForm((current) => ({ ...values, ...current, name: event.target.value }))
            }
            required
            value={values.name}
          />
        </label>
        <label>
          <span>Acronym</span>
          <input
            onChange={(event) =>
              setForm((current) => ({ ...values, ...current, acronym: event.target.value }))
            }
            placeholder="Optional acronym (e.g. SITE)"
            value={values.acronym}
          />
        </label>
        <label>
          <span>Category</span>
          <select
            onChange={(event) =>
              setForm((current) => ({ ...values, ...current, category: event.target.value }))
            }
            value={values.category}
          >
            {editCategories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Organization Membership Type</span>
          <select
            onChange={(event) =>
              setForm((current) => ({ ...values, ...current, membershipType: event.target.value }))
            }
            value={values.membershipType}
          >
            {ORGANIZATION_MEMBERSHIP_TYPES.map((typeItem) => (
              <option key={typeItem.code} value={typeItem.code}>{typeItem.label}</option>
            ))}
          </select>
          <small className="muted-copy">{selectedTypeMeta.description}</small>
        </label>
        {values.membershipType === 'PRIVATE' && (
          <div style={{ display: 'grid', gap: '10px', padding: '12px', border: '1px solid var(--border)', borderRadius: '10px', background: '#fffaf7' }}>
            <label>
              <span>Private Access Restriction Mode</span>
              <select
                onChange={(event) =>
                  setForm((current) => ({ ...values, ...current, privateAccessMode: event.target.value }))
                }
                value={values.privateAccessMode}
              >
                {PRIVATE_ACCESS_MODES.map((mode) => (
                  <option key={mode.code} value={mode.code}>{mode.label}</option>
                ))}
              </select>
            </label>
            {values.privateAccessMode === 'ACCESS_CODE' && (
              <label>
                <span>Private Access Code (4–64 chars)</span>
                <input
                  onChange={(event) =>
                    setForm((current) => ({ ...values, ...current, privateAccessCode: event.target.value }))
                  }
                  placeholder="e.g. WMSU-INVITE-2026"
                  type="text"
                  value={values.privateAccessCode}
                />
              </label>
            )}
            <label>
              <span>Private Access Instructions (Optional)</span>
              <input
                onChange={(event) =>
                  setForm((current) => ({ ...values, ...current, privateAccessNotes: event.target.value }))
                }
                placeholder="Displayed to students explaining admission requirements"
                type="text"
                value={values.privateAccessNotes}
              />
            </label>
          </div>
        )}
        <label>
          <span>Scope</span>
          <select
            onChange={(event) => {
              const nextScope = event.target.value
              setForm((current) => ({
                ...values,
                ...current,
                scope: nextScope,
                collegeId: nextScope === 'UNIVERSITY' ? '' : values.collegeId,
                departmentId: nextScope !== 'DEPARTMENT' ? '' : values.departmentId,
              }))
            }}
            value={values.scope}
          >
            <option value="UNIVERSITY">University-Wide</option>
            <option value="COLLEGE">College-Specific</option>
            <option value="DEPARTMENT">Department-Specific</option>
          </select>
        </label>
        {values.scope !== 'UNIVERSITY' && (
          <div className="form-field">
            <span>College</span>
            <SearchableSelect
              emptyOptionLabel="Select college"
              onChange={(nextVal) =>
                setForm((current) => ({
                  ...values,
                  ...current,
                  collegeId: nextVal,
                  departmentId: '',
                }))
              }
              options={colleges.map((col) => ({
                value: String(col.id),
                label: col.acronym ? `${col.acronym} — ${col.name}` : col.name,
                acronym: col.acronym || '',
              }))}
              placeholder="Search college…"
              value={values.collegeId}
            />
          </div>
        )}
        {values.scope === 'DEPARTMENT' && (
          <div className="form-field">
            <span>Department</span>
            <SearchableSelect
              emptyOptionLabel="Select department"
              onChange={(nextVal) =>
                setForm((current) => ({ ...values, ...current, departmentId: nextVal }))
              }
              options={filteredDepartments.map((dept) => ({
                value: String(dept.id),
                label: dept.acronym ? `${dept.acronym} — ${dept.name}` : dept.name,
                acronym: dept.acronym || '',
                sublabel: dept.college_name || '',
              }))}
              placeholder="Search department…"
              value={values.departmentId}
            />
          </div>
        )}
        <div className="form-field">
          <span>Faculty Adviser</span>
          <SearchableSelect
            emptyOptionLabel="Unassigned"
            onChange={(nextVal) =>
              setForm((current) => ({ ...values, ...current, adviserId: nextVal }))
            }
            options={advisers.map((adv) => ({
              value: String(adv.adviser_id ?? adv.id),
              label: adv.name || `${adv.first_name || ''} ${adv.last_name || ''}`.trim(),
              sublabel: [adv.college_acronym || adv.college_name, adv.email].filter(Boolean).join(' · '),
            }))}
            placeholder="Search faculty adviser…"
            value={values.adviserId}
          />
        </div>
        <label>
          <span>Eligible Student Level</span>
          <select
            onChange={(event) =>
              setForm((current) => ({ ...values, ...current, eligibleLevel: event.target.value }))
            }
            value={values.eligibleLevel}
          >
            <option value="UNDERGRADUATE">Undergraduate</option>
            <option value="GRADUATE">Graduate</option>
          </select>
        </label>
        <div className="admin-eligibility-year-row">
          <label>
            <span>Min Year Level</span>
            <select
              onChange={(event) =>
                setForm((current) => ({ ...values, ...current, minYearLevel: event.target.value }))
              }
              value={values.minYearLevel}
            >
              <option value="">Any</option>
              {[1, 2, 3, 4, 5, 6].map((yr) => (
                <option key={yr} value={String(yr)}>Year {yr}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Max Year Level</span>
            <select
              onChange={(event) =>
                setForm((current) => ({ ...values, ...current, maxYearLevel: event.target.value }))
              }
              value={values.maxYearLevel}
            >
              <option value="">Any</option>
              {[1, 2, 3, 4, 5, 6].map((yr) => (
                <option key={yr} value={String(yr)}>Year {yr}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          <span>Eligibility Notes</span>
          <input
            onChange={(event) =>
              setForm((current) => ({ ...values, ...current, eligibilityNotes: event.target.value }))
            }
            placeholder="e.g. Open to all bona fide CCS students"
            value={values.eligibilityNotes}
          />
        </label>
        <label>
          <span>Description</span>
          <textarea
            onChange={(event) =>
              setForm((current) => ({ ...values, ...current, description: event.target.value }))
            }
            rows={3}
            value={values.description}
          />
        </label>
        <div className="admin-modal-actions">
          <Button onClick={onClose} type="button" variant="secondary">Cancel</Button>
          <Button onClick={() => onSave(values)} type="button" variant="primary">Save organization</Button>
        </div>
      </div>
    </Modal>
  )
}

function OrganizationCreateModal({
  open,
  onClose,
  onCreate,
  colleges = [],
  departments = [],
  advisers = [],
  categories = [],
}) {
  const categoryOptions =
    Array.isArray(categories) && categories.length > 0
      ? categories
      : adminDefaultSettings.organizationCategories

  const [name, setName] = useState('')
  const [acronym, setAcronym] = useState('')
  const [category, setCategory] = useState('')
  const [membershipType, setMembershipType] = useState('WIDE')
  const [privateAccessMode, setPrivateAccessMode] = useState('INVITE_ONLY')
  const [privateAccessCode, setPrivateAccessCode] = useState('')
  const [privateAccessNotes, setPrivateAccessNotes] = useState('')
  const [scope, setScope] = useState('UNIVERSITY')
  const [collegeId, setCollegeId] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [adviserId, setAdviserId] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState('ACTIVE')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const activeCategory =
    category && categoryOptions.includes(category) ? category : categoryOptions[0] || 'Academic'

  if (!open) return null

  const filteredDepartments = collegeId
    ? departments.filter((d) => String(d.college_id) === String(collegeId))
    : departments

  const handleScopeChange = (e) => {
    const nextScope = e.target.value
    setScope(nextScope)
    if (nextScope === 'UNIVERSITY') {
      setCollegeId('')
      setDepartmentId('')
    } else if (nextScope === 'COLLEGE') {
      setDepartmentId('')
    }
  }

  const handleCollegeChange = (e) => {
    setCollegeId(e.target.value)
    setDepartmentId('')
  }

  const handleSubmit = async (e) => {
    if (e) e.preventDefault()
    if (!name.trim()) {
      setError('Organization name is required.')
      return
    }
    if (scope === 'COLLEGE' && !collegeId) {
      setError('Please select a college for a College-scoped organization.')
      return
    }
    if (scope === 'DEPARTMENT') {
      if (!collegeId) {
        setError('Please select a college for a Department-scoped organization.')
        return
      }
      if (!departmentId) {
        setError('Please select a department for a Department-scoped organization.')
        return
      }
    }

    if (membershipType === 'PRIVATE' && privateAccessMode === 'ACCESS_CODE' && privateAccessCode.trim().length < 4) {
      setError('Private organizations using Access Code mode require a code of at least 4 characters.')
      return
    }

    setError('')
    setSubmitting(true)
    const result = await onCreate({
      name: name.trim(),
      acronym: acronym.trim(),
      category: activeCategory,
      membership_type: membershipType,
      private_access_mode: membershipType === 'PRIVATE' ? privateAccessMode : 'INVITE_ONLY',
      private_access_code: membershipType === 'PRIVATE' && privateAccessMode === 'ACCESS_CODE' ? privateAccessCode.trim() : null,
      private_access_notes: membershipType === 'PRIVATE' ? (privateAccessNotes.trim() || null) : null,
      scope,
      college_id: collegeId || null,
      department_id: departmentId || null,
      adviser_id: adviserId || null,
      description: description.trim(),
      status,
    })
    setSubmitting(false)
    if (result?.ok) {
      setName('')
      setAcronym('')
      setDescription('')
      setCollegeId('')
      setDepartmentId('')
      setAdviserId('')
      setCategory('')
      setMembershipType('WIDE')
      setPrivateAccessMode('INVITE_ONLY')
      setPrivateAccessCode('')
      setPrivateAccessNotes('')
      setError('')
      onClose()
    } else {
      setError(result?.error || 'Failed to create organization.')
    }
  }

  return (
    <Modal onClose={onClose} open={open} size="md" title="Add New Organization">
      <form className="admin-settings-form" onSubmit={handleSubmit} style={{ marginTop: '12px' }}>
        {error && (
          <div
            role="alert"
            style={{
              color: '#a51e37',
              backgroundColor: '#fdf2f2',
              border: '1px solid #f8d7da',
              padding: '10px 14px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: '500',
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label className="admin-field-label" htmlFor="create-org-name">
            <span>Organization Name</span>
            <span aria-hidden="true" className="required-asterisk">*</span>
          </label>
          <input
            id="create-org-name"
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Society of IT Enthusiasts (SITE)"
            required
            type="text"
            value={name}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label className="admin-field-label" htmlFor="create-org-acronym">
            <span>Acronym</span>
          </label>
          <input
            id="create-org-acronym"
            onChange={(e) => setAcronym(e.target.value)}
            placeholder="e.g. SITE"
            type="text"
            value={acronym}
          />
        </div>

        <div className="admin-modal-two-col">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label className="admin-field-label" htmlFor="create-org-category">
              <span>Category</span>
            </label>
            <select
              id="create-org-category"
              onChange={(e) => setCategory(e.target.value)}
              value={activeCategory}
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label className="admin-field-label" htmlFor="create-org-scope">
              <span>Scope</span>
            </label>
            <select id="create-org-scope" onChange={handleScopeChange} value={scope}>
              <option value="UNIVERSITY">University-Wide</option>
              <option value="COLLEGE">College-Based</option>
              <option value="DEPARTMENT">Department-Based</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label className="admin-field-label" htmlFor="create-org-membership-type">
            <span>Organization Type</span>
            <span aria-hidden="true" className="required-asterisk">*</span>
          </label>
          <select
            id="create-org-membership-type"
            onChange={(e) => setMembershipType(e.target.value)}
            value={membershipType}
          >
            {ORGANIZATION_MEMBERSHIP_TYPES.map((typeItem) => (
              <option key={typeItem.code} value={typeItem.code}>{typeItem.label}</option>
            ))}
          </select>
          <small className="muted-copy">{getMembershipTypeMeta(membershipType).description}</small>
        </div>

        {membershipType === 'PRIVATE' && (
          <div style={{ display: 'grid', gap: '10px', padding: '12px', border: '1px solid var(--border)', borderRadius: '10px', background: '#fffaf7' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label className="admin-field-label" htmlFor="create-org-private-mode">
                <span>Private Access Policy</span>
              </label>
              <select
                id="create-org-private-mode"
                onChange={(e) => setPrivateAccessMode(e.target.value)}
                value={privateAccessMode}
              >
                {PRIVATE_ACCESS_MODES.map((mode) => (
                  <option key={mode.code} value={mode.code}>{mode.label}</option>
                ))}
              </select>
            </div>
            {privateAccessMode === 'ACCESS_CODE' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label className="admin-field-label" htmlFor="create-org-private-code">
                  <span>Access Code (4–64 chars)</span>
                  <span aria-hidden="true" className="required-asterisk">*</span>
                </label>
                <input
                  id="create-org-private-code"
                  onChange={(e) => setPrivateAccessCode(e.target.value)}
                  placeholder="e.g. WMSU-INVITE-2026"
                  required
                  type="text"
                  value={privateAccessCode}
                />
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label className="admin-field-label" htmlFor="create-org-private-notes">
                <span>Private Access Instructions (Optional)</span>
              </label>
              <input
                id="create-org-private-notes"
                onChange={(e) => setPrivateAccessNotes(e.target.value)}
                placeholder="Explain how students request an invite or obtain an access code"
                type="text"
                value={privateAccessNotes}
              />
            </div>
          </div>
        )}

        {(scope === 'COLLEGE' || scope === 'DEPARTMENT') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label className="admin-field-label" htmlFor="create-org-college">
              <span>College</span>
              <span aria-hidden="true" className="required-asterisk">*</span>
            </label>
            <SearchableSelect
              emptyOptionLabel="Select College"
              id="create-org-college"
              onChange={(nextVal) => handleCollegeChange({ target: { value: nextVal } })}
              options={colleges.map((col) => ({
                value: String(col.id),
                label: col.acronym ? `${col.name} (${col.acronym})` : col.name,
                acronym: col.acronym || '',
              }))}
              placeholder="Search college…"
              required
              value={String(collegeId || '')}
            />
          </div>
        )}

        {scope === 'DEPARTMENT' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label className="admin-field-label" htmlFor="create-org-dept">
              <span>Department</span>
              <span aria-hidden="true" className="required-asterisk">*</span>
            </label>
            <SearchableSelect
              emptyOptionLabel="Select Department"
              id="create-org-dept"
              onChange={(nextVal) => setDepartmentId(nextVal)}
              options={filteredDepartments.map((dept) => ({
                value: String(dept.id),
                label: dept.acronym ? `${dept.name} (${dept.acronym})` : dept.name,
                acronym: dept.acronym || '',
                sublabel: dept.college_name || '',
              }))}
              placeholder="Search department…"
              required
              value={String(departmentId || '')}
            />
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label className="admin-field-label" htmlFor="create-org-adviser">
            <span>Prepared Faculty Adviser (Optional)</span>
          </label>
          <SearchableSelect
            emptyOptionLabel="Auto-prepare or Assign Later"
            id="create-org-adviser"
            onChange={(nextVal) => setAdviserId(nextVal)}
            options={advisers.map((adv) => ({
              value: String(adv.adviser_id ?? adv.id),
              label: adv.name || `${adv.first_name || ''} ${adv.last_name || ''}`.trim(),
              sublabel: [adv.college_acronym || adv.college_name, adv.email].filter(Boolean).join(' · '),
            }))}
            placeholder="Search faculty adviser…"
            value={String(adviserId || '')}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label className="admin-field-label" htmlFor="create-org-desc">
            <span>Description</span>
          </label>
          <textarea
            id="create-org-desc"
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief overview of the organization's mission, objectives, or activities..."
            rows={3}
            style={{ resize: 'vertical', minHeight: '80px' }}
            value={description}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label className="admin-field-label" htmlFor="create-org-status">
            <span>Status</span>
          </label>
          <select id="create-org-status" onChange={(e) => setStatus(e.target.value)} value={status}>
            <option value="ACTIVE">Active (Accredited)</option>
            <option value="PENDING">Pending (Accreditation Review)</option>
          </select>
        </div>

        <div className="admin-modal-actions">
          <Button disabled={submitting} onClick={onClose} type="button" variant="secondary">
            Cancel
          </Button>
          <Button disabled={submitting} type="submit" variant="primary">
            {submitting ? 'Submitting...' : 'Submit'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function PrepareAdviserModal({ open, onClose, onCreate, departments = [], organizations = [] }) {
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    employeeNumber: '',
    password: 'adviser123',
    departmentId: '',
    organizationId: '',
    isCoordinator: false,
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  if (!open) return null

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (!form.firstName.trim() || !form.lastName.trim() || !form.email.trim()) {
      setError('First Name, Last Name, and official WMSU Email are required.')
      return
    }
    if (!isValidEmail(form.email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    setSaving(true)
    const res = await onCreate(form)
    setSaving(false)
    if (!res?.ok) {
      setError(res?.error || 'Unable to prepare faculty adviser account.')
      return
    }
    setForm({
      firstName: '',
      lastName: '',
      email: '',
      employeeNumber: '',
      password: 'adviser123',
      departmentId: '',
      organizationId: '',
      isCoordinator: false,
    })
    onClose()
  }

  return (
    <Modal onClose={onClose} open={open} size="md" title="Prepare Faculty Adviser Account">
      <form className="admin-settings-form" onSubmit={handleSubmit}>
        <p className="modal-lead-copy">
          Pre-generate a Faculty Adviser account for an organization so credentials are ready beforehand.
        </p>
        <div className="admin-modal-two-col">
          <div className="modal-field-compact">
            <label className="admin-field-label" htmlFor="admin-adv-first">
              <span>First Name</span>
              <span aria-hidden="true" className="required-asterisk">*</span>
            </label>
            <input
              id="admin-adv-first"
              onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))}
              required
              type="text"
              value={form.firstName}
            />
          </div>
          <div className="modal-field-compact">
            <label className="admin-field-label" htmlFor="admin-adv-last">
              <span>Last Name</span>
              <span aria-hidden="true" className="required-asterisk">*</span>
            </label>
            <input
              id="admin-adv-last"
              onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))}
              required
              type="text"
              value={form.lastName}
            />
          </div>
        </div>

        <div className="admin-modal-two-col">
          <div className="modal-field-compact">
            <label className="admin-field-label" htmlFor="admin-adv-email">
              <span>WMSU Email</span>
              <span aria-hidden="true" className="required-asterisk">*</span>
            </label>
            <input
              id="admin-adv-email"
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="adviser@wmsu.edu.ph"
              required
              type="email"
              value={form.email}
            />
          </div>
          <div className="modal-field-compact">
            <label className="admin-field-label" htmlFor="admin-adv-emp">
              <span>Employee Number</span>
            </label>
            <input
              id="admin-adv-emp"
              onChange={(e) => setForm((p) => ({ ...p, employeeNumber: e.target.value }))}
              placeholder="e.g., EMP-2026-088"
              type="text"
              value={form.employeeNumber}
            />
          </div>
        </div>

        <div className="admin-modal-two-col">
          <div className="modal-field-compact">
            <label className="admin-field-label" htmlFor="admin-adv-dept">
              <span>Department (optional)</span>
            </label>
            <SearchableSelect
              emptyOptionLabel="Select department…"
              id="admin-adv-dept"
              onChange={(nextVal) => setForm((p) => ({ ...p, departmentId: nextVal }))}
              options={departments.map((dept) => ({
                value: String(dept.id),
                label: dept.acronym ? `${dept.name} (${dept.acronym})` : dept.name,
                sublabel: dept.college_name || '',
              }))}
              placeholder="Search department…"
              value={String(form.departmentId || '')}
            />
          </div>
          <div className="modal-field-compact">
            <label className="admin-field-label" htmlFor="admin-adv-pwd">
              <span>Initial Password</span>
              <span aria-hidden="true" className="required-asterisk">*</span>
            </label>
            <input
              id="admin-adv-pwd"
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
              required
              type="text"
              value={form.password}
            />
          </div>
        </div>

        <div className="modal-field-compact modal-field-full">
          <label className="admin-field-label" htmlFor="admin-adv-org">
            <span>Assign to Organization (optional)</span>
          </label>
          <SearchableSelect
            emptyOptionLabel="Keep in prepared adviser pool…"
            id="admin-adv-org"
            onChange={(nextVal) => setForm((p) => ({ ...p, organizationId: nextVal }))}
            options={organizations.map((org) => ({
              value: String(org.id),
              label: org.acronym ? `${org.acronym} — ${org.name}` : org.name,
              sublabel: [org.category, org.college].filter(Boolean).join(' · '),
            }))}
            placeholder="Search organization…"
            value={String(form.organizationId || '')}
          />
        </div>

        <label className="admin-checkbox-row">
          <input
            checked={form.isCoordinator}
            onChange={(e) => setForm((p) => ({ ...p, isCoordinator: e.target.checked }))}
            type="checkbox"
          />
          Grant Coordinator Privileges (can prepare adviser accounts beforehand)
        </label>

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="modal-actions">
          <Button onClick={onClose} type="button" variant="secondary">Cancel</Button>
          <Button disabled={saving} type="submit" variant="primary">
            {saving ? 'Preparing Account…' : 'Create Adviser Account'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function parseRecordDate(raw) {
  if (!raw) return null
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw
  const str = String(raw).trim()
  if (!str) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number)
    return new Date(y, m - 1, d)
  }
  const cleaned = str.replace('·', ' ').trim()
  const parsed = new Date(cleaned)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function toMonthKey(dateObj) {
  if (!dateObj || Number.isNaN(dateObj.getTime())) return null
  return `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}`
}

function buildOneMonthIntervals(extraDates = []) {
  const keys = new Set()
  const now = new Date()
  for (let i = 0; i < 12; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    keys.add(toMonthKey(d))
  }
  extraDates.forEach((raw) => {
    const parsed = parseRecordDate(raw)
    if (parsed) {
      const k = toMonthKey(parsed)
      if (k) keys.add(k)
    }
  })

  return Array.from(keys)
    .filter(Boolean)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 18)
    .map((key) => {
      const [year, month] = key.split('-').map(Number)
      const firstDay = new Date(year, month - 1, 1)
      const lastDay = new Date(year, month, 0)
      const monthName = firstDay.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      const shortLabel = firstDay.toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
      return {
        key,
        shortLabel,
        label: `${monthName} (${firstDay.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${lastDay.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})`,
        startDate: new Date(year, month - 1, 1, 0, 0, 0, 0),
        endDate: new Date(year, month, 0, 23, 59, 59, 999),
      }
    })
}

function MonthIntervalDropdown({ value, onChange, intervals, ariaLabel = 'Select 1-month interval' }) {
  return (
    <div className="admin-month-interval-select">
      <select
        aria-label={ariaLabel}
        className="admin-month-dropdown"
        onChange={(e) => onChange(e.target.value)}
        value={value}
      >
        <option value="ALL_12M">Last 12 Months (1-Month Intervals)</option>
        {intervals.map((interval) => (
          <option key={interval.key} value={interval.key}>
            {interval.label}
          </option>
        ))}
      </select>
      <svg aria-hidden="true" className="filter-select-caret" height="16" viewBox="0 0 24 24" width="16"><path d="m6 9 6 6 6-6" /></svg>
    </div>
  )
}

function buildChartSlotsForInterval(selectedMonthKey, intervals) {
  if (!selectedMonthKey || selectedMonthKey === 'ALL_12M') {
    const chrono = [...intervals].slice(0, 12).reverse()
    return {
      mode: 'monthly',
      slots: chrono.map((item) => ({
        key: item.key,
        label: item.shortLabel,
        startDate: item.startDate,
        endDate: item.endDate,
      })),
    }
  }
  const chosen = intervals.find((i) => i.key === selectedMonthKey)
  if (!chosen) {
    return { mode: 'monthly', slots: [] }
  }
  const [year, month] = chosen.key.split('-').map(Number)
  const daysInMonth = new Date(year, month, 0).getDate()
  const ranges = [
    [1, 7],
    [8, 14],
    [15, 21],
    [22, daysInMonth],
  ]
  const monthShort = chosen.startDate.toLocaleDateString('en-US', { month: 'short' })
  return {
    mode: 'weekly_within_month',
    monthInterval: chosen,
    slots: ranges.map(([startDay, endDay], idx) => ({
      key: `${chosen.key}-W${idx + 1}`,
      label: `${monthShort} ${startDay}–${endDay}`,
      startDate: new Date(year, month - 1, startDay, 0, 0, 0, 0),
      endDate: new Date(year, month - 1, endDay, 23, 59, 59, 999),
    })),
  }
}

function findSlotForDate(rawDate, slots) {
  const parsed = parseRecordDate(rawDate)
  if (!parsed) return null
  const matched = slots.find((slot) => parsed >= slot.startDate && parsed <= slot.endDate)
  return matched ? matched.key : null
}

function getChartUnitLabel(title, value) {
  const t = title.toLowerCase()
  if (t.includes('category') || t.includes('organization')) {
    return value === 1 ? 'organization' : 'organizations'
  }
  if (t.includes('event')) {
    return value === 1 ? 'event' : 'events'
  }
  if (t.includes('attendance') || t.includes('check-in')) {
    return value === 1 ? 'check-in' : 'check-ins'
  }
  if (t.includes('officer') || t.includes('onboarding')) {
    return value === 1 ? 'officer' : 'officers'
  }
  return value === 1 ? 'record' : 'records'
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function getDaysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate()
}

function getMondayOfWeek(refDate) {
  const d = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate())
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  return d
}

function formatShortDateRange(startDate, endDate) {
  const sameDay =
    startDate.getFullYear() === endDate.getFullYear() &&
    startDate.getMonth() === endDate.getMonth() &&
    startDate.getDate() === endDate.getDate()
  if (sameDay) {
    return startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }
  const sameYear = startDate.getFullYear() === endDate.getFullYear()
  const s = startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
  const e = endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  return `${s} – ${e}`
}

function buildTimeframeModel(mode, targetMonth, customRange, now = new Date()) {
  if (mode === 'WEEK') {
    const mon = getMondayOfWeek(now)
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6, 23, 59, 59, 999)
    const slots = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)
      return {
        key: `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`,
        label: SHORT_DAYS[d.getDay()],
        subLabel: `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`,
        fullLabel: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
        showTick: true,
        startDate: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0),
        endDate: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999),
      }
    })
    return {
      periodNoun: 'this week',
      subtitle: `This Week · ${formatShortDateRange(mon, sun)}`,
      bucketType: 'day-wide',
      startDate: new Date(mon.getFullYear(), mon.getMonth(), mon.getDate(), 0, 0, 0, 0),
      endDate: sun,
      slots,
    }
  }

  if (mode === 'MONTH') {
    const year = targetMonth ? targetMonth.year : now.getFullYear()
    const month = targetMonth ? targetMonth.month : now.getMonth()
    const days = getDaysInMonth(year, month)
    const start = new Date(year, month, 1, 0, 0, 0, 0)
    const end = new Date(year, month, days, 23, 59, 59, 999)
    const monthTitle = start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    const isCurrentMonth = year === now.getFullYear() && month === now.getMonth()
    const slots = Array.from({ length: days }, (_, i) => {
      const dayNum = i + 1
      const d = new Date(year, month, dayNum)
      const showTick = dayNum === 1 || dayNum === days || (dayNum % 5 === 0 && days - dayNum >= 2)
      return {
        key: `${year}-${month + 1}-${dayNum}`,
        label: String(dayNum),
        subLabel: '',
        fullLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        showTick,
        startDate: new Date(year, month, dayNum, 0, 0, 0, 0),
        endDate: new Date(year, month, dayNum, 23, 59, 59, 999),
      }
    })
    return {
      periodNoun: isCurrentMonth ? 'this month' : monthTitle,
      subtitle: isCurrentMonth ? `This Month · ${monthTitle}` : `Month View · ${monthTitle}`,
      bucketType: 'day-dense',
      startDate: start,
      endDate: end,
      slots,
    }
  }

  if (mode === 'CUSTOM' && customRange?.startDate && customRange?.endDate) {
    let start = new Date(customRange.startDate)
    let end = new Date(customRange.endDate)
    if (start > end) {
      const tmp = start
      start = end
      end = tmp
    }
    start.setHours(0, 0, 0, 0)
    end.setHours(23, 59, 59, 999)
    const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())
    const endUtc = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
    const daySpan = Math.max(1, Math.round((endUtc - startUtc) / 86400000) + 1)

    if (daySpan <= 45) {
      const dense = daySpan > 14
      const tickStep = daySpan > 30 ? 7 : 5
      const minEndGap = Math.ceil(tickStep / 2)
      const slots = Array.from({ length: daySpan }, (_, i) => {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
        const showTick = !dense || i === 0 || i === daySpan - 1 || ((i + 1) % tickStep === 0 && daySpan - 1 - i >= minEndGap)
        return {
          key: `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`,
          label: dense ? `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}` : SHORT_DAYS[d.getDay()],
          subLabel: dense ? '' : `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`,
          fullLabel: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
          showTick,
          startDate: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0),
          endDate: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999),
        }
      })
      return {
        periodNoun: 'this custom range',
        subtitle: `Custom Range · ${formatShortDateRange(start, end)}`,
        bucketType: dense ? 'day-dense' : 'day-wide',
        startDate: start,
        endDate: end,
        slots,
      }
    }

    const slots = []
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1)
    const endMonth = new Date(end.getFullYear(), end.getMonth(), 1)
    while (cursor <= endMonth && slots.length < 24) {
      const y = cursor.getFullYear()
      const m = cursor.getMonth()
      const mStart = new Date(y, m, 1, 0, 0, 0, 0)
      const mEnd = new Date(y, m + 1, 0, 23, 59, 59, 999)
      slots.push({
        key: `${y}-${m + 1}`,
        label: SHORT_MONTHS[m],
        subLabel: start.getFullYear() !== end.getFullYear() ? String(y).slice(-2) : '',
        fullLabel: mStart.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        showTick: true,
        startDate: mStart < start ? start : mStart,
        endDate: mEnd > end ? end : mEnd,
      })
      cursor.setMonth(cursor.getMonth() + 1)
    }
    return {
      periodNoun: 'this custom range',
      subtitle: `Custom Range · ${formatShortDateRange(start, end)}`,
      bucketType: 'month',
      startDate: start,
      endDate: end,
      slots,
    }
  }

  // Default: YEAR ('This Year')
  const year = now.getFullYear()
  const start = new Date(year, 0, 1, 0, 0, 0, 0)
  const end = new Date(year, 11, 31, 23, 59, 59, 999)
  const slots = SHORT_MONTHS.map((mLabel, mIdx) => {
    const mStart = new Date(year, mIdx, 1, 0, 0, 0, 0)
    const mEnd = new Date(year, mIdx + 1, 0, 23, 59, 59, 999)
    return {
      key: `${year}-${mIdx + 1}`,
      label: mLabel,
      subLabel: '',
      fullLabel: mStart.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      showTick: true,
      startDate: mStart,
      endDate: mEnd,
    }
  })
  return {
    periodNoun: `this year (${year})`,
    subtitle: `This Year · ${year}`,
    bucketType: 'month',
    startDate: start,
    endDate: end,
    slots,
  }
}

function buildMonotoneSplinePath(pts) {
  if (!pts.length) return ''
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`
  const n = pts.length
  const dx = []
  const dy = []
  const slopes = []
  for (let i = 0; i < n - 1; i += 1) {
    dx.push(pts[i + 1].x - pts[i].x)
    dy.push(pts[i + 1].y - pts[i].y)
    slopes.push(dx[i] === 0 ? 0 : dy[i] / dx[i])
  }
  const tangents = new Array(n).fill(0)
  tangents[0] = slopes[0]
  tangents[n - 1] = slopes[n - 2]
  for (let i = 1; i < n - 1; i += 1) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0
    } else {
      const w1 = 2 * dx[i] + dx[i - 1]
      const w2 = dx[i] + 2 * dx[i - 1]
      tangents[i] = (w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i])
    }
  }
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`
  for (let i = 0; i < n - 1; i += 1) {
    const segDx = dx[i] / 3
    const cp1x = pts[i].x + segDx
    const cp1y = pts[i].y + tangents[i] * segDx
    const cp2x = pts[i + 1].x - segDx
    const cp2y = pts[i + 1].y - tangents[i + 1] * segDx
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${pts[i + 1].x.toFixed(2)} ${pts[i + 1].y.toFixed(2)}`
  }
  return d
}

function TimeframedAnalyticsChart({
  title,
  records = [],
  getDate,
  streams = [],
  type = 'bar',
  lineColor = '#8f1538',
  unitSingular = 'record',
  unitPlural = 'records',
  emptyNoun = 'records',
  defaultMode = 'YEAR',
  fullWidth = false,
  selectedMonthInterval = 'ALL_12M',
}) {
  const [now] = useState(() => new Date())
  const [mode, setMode] = useState(defaultMode)
  const [targetMonth, setTargetMonth] = useState(null)
  const [hoveredIndex, setHoveredIndex] = useState(null)
  const [prevInterval, setPrevInterval] = useState(selectedMonthInterval)

  if (selectedMonthInterval !== prevInterval) {
    setPrevInterval(selectedMonthInterval)
    setHoveredIndex(null)
    if (selectedMonthInterval && selectedMonthInterval !== 'ALL_12M' && /^\d{4}-\d{2}$/.test(selectedMonthInterval)) {
      const [y, m] = selectedMonthInterval.split('-').map(Number)
      setTargetMonth({ year: y, month: m - 1 })
      setMode('MONTH')
    } else {
      setTargetMonth(null)
      setMode(defaultMode)
    }
  }

  const defaultWeekStart = useMemo(() => getMondayOfWeek(now), [now])
  const [draftFrom, setDraftFrom] = useState({
    year: defaultWeekStart.getFullYear(),
    month: defaultWeekStart.getMonth(),
    day: defaultWeekStart.getDate(),
  })
  const [draftTo, setDraftTo] = useState({
    year: now.getFullYear(),
    month: now.getMonth(),
    day: now.getDate(),
  })
  const [appliedCustomRange, setAppliedCustomRange] = useState(() => ({
    startDate: new Date(defaultWeekStart.getFullYear(), defaultWeekStart.getMonth(), defaultWeekStart.getDate()),
    endDate: new Date(now.getFullYear(), now.getMonth(), now.getDate()),
  }))

  const parsedRecords = useMemo(
    () =>
      records
        .map((item) => ({ item, date: parseRecordDate(getDate(item)) }))
        .filter((entry) => entry.date),
    [records, getDate]
  )

  const latestDate = useMemo(() => {
    if (!parsedRecords.length) return null
    return parsedRecords.reduce((latest, entry) => (entry.date > latest ? entry.date : latest), parsedRecords[0].date)
  }, [parsedRecords])

  const yearOptions = useMemo(() => {
    const years = new Set([now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1])
    parsedRecords.forEach((entry) => years.add(entry.date.getFullYear()))
    return Array.from(years).sort((a, b) => b - a)
  }, [now, parsedRecords])

  const model = useMemo(
    () => buildTimeframeModel(mode, targetMonth, appliedCustomRange, now),
    [mode, targetMonth, appliedCustomRange, now]
  )

  const periodRecords = useMemo(
    () => parsedRecords.filter((entry) => entry.date >= model.startDate && entry.date <= model.endDate),
    [parsedRecords, model.startDate, model.endDate]
  )

  const streamTotals = useMemo(
    () =>
      streams.map((stream) => ({
        ...stream,
        count: periodRecords.filter((entry) => stream.match(entry.item)).length,
      })),
    [streams, periodRecords]
  )

  const slotRows = useMemo(
    () =>
      model.slots.map((slot) => {
        const matched = periodRecords.filter((entry) => entry.date >= slot.startDate && entry.date <= slot.endDate)
        return {
          ...slot,
          value: matched.length,
        }
      }),
    [model.slots, periodRecords]
  )

  const totalCount = periodRecords.length
  const maxVal = Math.max(...slotRows.map((r) => r.value), 0)

  const hasSubLabels = slotRows.some((r) => r.showTick && r.subLabel)
  const width = fullWidth ? 820 : 480
  const height = (fullWidth ? 236 : 216) + (hasSubLabels ? 12 : 0)
  const left = 40
  const right = width - 16
  const top = 26
  const bottom = height - (hasSubLabels ? 44 : 30)

  let ticks = [0, 1, 2, 3, 4]
  if (maxVal === 0) {
    ticks = [0, 1, 2, 3, 4]
  } else if (maxVal <= 2) {
    ticks = [0, 1, 2]
  } else if (maxVal === 3) {
    ticks = [0, 1, 2, 3]
  } else if (maxVal <= 6) {
    ticks = [0, 2, 4, 6]
  } else {
    const step = Math.ceil(maxVal / 4)
    ticks = [0, step, step * 2, step * 3, step * 4]
  }
  const chartMax = Math.max(ticks[ticks.length - 1], maxVal, 1)

  const slotWidth = (right - left) / Math.max(slotRows.length, 1)
  const points = slotRows.map((row, index) => ({
    x: left + (index + 0.5) * slotWidth,
    y: bottom - (row.value / chartMax) * (bottom - top),
  }))

  const smoothLinePath = type === 'line' ? buildMonotoneSplinePath(points) : ''
  const smoothAreaPath =
    type === 'line' && points.length > 1
      ? `${smoothLinePath} L ${points[points.length - 1].x.toFixed(2)} ${bottom} L ${points[0].x.toFixed(2)} ${bottom} Z`
      : ''

  const chartId = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const activePoint = hoveredIndex !== null && points[hoveredIndex] ? points[hoveredIndex] : null
  const activeRow = hoveredIndex !== null && slotRows[hoveredIndex] ? slotRows[hoveredIndex] : null

  const fromDaysCount = getDaysInMonth(draftFrom.year, draftFrom.month)
  const toDaysCount = getDaysInMonth(draftTo.year, draftTo.month)

  const handleModeChange = (nextMode) => {
    setMode(nextMode)
    setHoveredIndex(null)
    if (nextMode === 'MONTH') {
      setTargetMonth(null)
    }
  }

  const handleApplyRange = () => {
    let startDate = new Date(
      draftFrom.year,
      draftFrom.month,
      Math.min(draftFrom.day, getDaysInMonth(draftFrom.year, draftFrom.month))
    )
    let endDate = new Date(
      draftTo.year,
      draftTo.month,
      Math.min(draftTo.day, getDaysInMonth(draftTo.year, draftTo.month))
    )
    if (startDate > endDate) {
      const tmp = startDate
      startDate = endDate
      endDate = tmp
    }
    setDraftFrom({ year: startDate.getFullYear(), month: startDate.getMonth(), day: startDate.getDate() })
    setDraftTo({ year: endDate.getFullYear(), month: endDate.getMonth(), day: endDate.getDate() })
    setAppliedCustomRange({ startDate, endDate })
    setMode('CUSTOM')
    setHoveredIndex(null)
  }

  const handleResetToWeek = () => {
    const mon = getMondayOfWeek(now)
    setDraftFrom({ year: mon.getFullYear(), month: mon.getMonth(), day: mon.getDate() })
    setDraftTo({ year: now.getFullYear(), month: now.getMonth(), day: now.getDate() })
    setTargetMonth(null)
    setMode('WEEK')
    setHoveredIndex(null)
  }

  const handleJumpToLatestMonth = () => {
    if (!latestDate) return
    setTargetMonth({ year: latestDate.getFullYear(), month: latestDate.getMonth() })
    setMode('MONTH')
    setHoveredIndex(null)
  }

  const handleViewThisYear = () => {
    setTargetMonth(null)
    setMode('YEAR')
    setHoveredIndex(null)
  }

  const latestDateFormatted = latestDate
    ? latestDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : ''
  const latestMonthLabel = latestDate
    ? `${SHORT_MONTHS[latestDate.getMonth()]} ${latestDate.getFullYear()}`
    : ''

  return (
    <Card className={`admin-section-card admin-analytics-card admin-tf-card${fullWidth ? ' admin-analytics-card--wide' : ''}`}>
      <div className="admin-tf-header">
        <div className="admin-chart-title-group">
          <h2 className="admin-tf-title">
            <svg aria-hidden="true" className="admin-tf-title-icon" fill="none" height="17" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width="17">
              <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
              <polyline points="16 7 22 7 22 13" />
            </svg>
            <span>{title}</span>
          </h2>
          <p className="admin-chart-subtitle">{model.subtitle}</p>
        </div>

        <div className="admin-tf-select-wrap">
          <select
            aria-label={`${title} timeframe`}
            className="admin-tf-select"
            onChange={(e) => handleModeChange(e.target.value)}
            value={mode}
          >
            <option value="WEEK">This Week</option>
            <option value="MONTH">This Month</option>
            <option value="YEAR">This Year</option>
            <option value="CUSTOM">Custom Range</option>
          </select>
          <svg aria-hidden="true" className="filter-select-caret" height="15" viewBox="0 0 24 24" width="15"><path d="m6 9 6 6 6-6" /></svg>
        </div>
      </div>

      <div className="admin-tf-divider" />

      {mode === 'CUSTOM' && (
        <div className="admin-tf-custom-panel" role="region" aria-label={`${title} custom date range`}>
          <div className="admin-tf-custom-row">
            <span className="admin-tf-custom-label">FROM</span>
            <div className="admin-tf-custom-selects">
              <select
                aria-label="From year"
                onChange={(e) => setDraftFrom((prev) => ({ ...prev, year: Number(e.target.value) }))}
                value={draftFrom.year}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              <select
                aria-label="From month"
                onChange={(e) => setDraftFrom((prev) => ({ ...prev, month: Number(e.target.value) }))}
                value={draftFrom.month}
              >
                {SHORT_MONTHS.map((m, idx) => (
                  <option key={m} value={idx}>{m}</option>
                ))}
              </select>
              <select
                aria-label="From day"
                onChange={(e) => setDraftFrom((prev) => ({ ...prev, day: Number(e.target.value) }))}
                value={Math.min(draftFrom.day, fromDaysCount)}
              >
                {Array.from({ length: fromDaysCount }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>Day {d}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="admin-tf-custom-row">
            <span className="admin-tf-custom-label">TO</span>
            <div className="admin-tf-custom-selects">
              <select
                aria-label="To year"
                onChange={(e) => setDraftTo((prev) => ({ ...prev, year: Number(e.target.value) }))}
                value={draftTo.year}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              <select
                aria-label="To month"
                onChange={(e) => setDraftTo((prev) => ({ ...prev, month: Number(e.target.value) }))}
                value={draftTo.month}
              >
                {SHORT_MONTHS.map((m, idx) => (
                  <option key={m} value={idx}>{m}</option>
                ))}
              </select>
              <select
                aria-label="To day"
                onChange={(e) => setDraftTo((prev) => ({ ...prev, day: Number(e.target.value) }))}
                value={Math.min(draftTo.day, toDaysCount)}
              >
                {Array.from({ length: toDaysCount }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>Day {d}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="admin-tf-custom-actions">
            <button className="admin-tf-reset-link" onClick={handleResetToWeek} type="button">
              Reset to Week
            </button>
            <Button onClick={handleApplyRange} type="button" variant="primary">
              Apply Range
            </Button>
          </div>
        </div>
      )}

      <div className="admin-tf-summary">
        <div className="admin-tf-total-line">
          <span>Period total:</span>
          <strong>{totalCount.toLocaleString()}</strong>
          <small>({totalCount} {totalCount === 1 ? unitSingular : unitPlural})</small>
        </div>
        {streamTotals.length > 0 && (
          <div className="admin-tf-pills">
            {streamTotals.map((stream) => (
              <span className="admin-tf-pill" key={stream.label}>
                <i aria-hidden="true" className="admin-tf-pill-dot" style={{ backgroundColor: stream.color }} />
                <span>{stream.label}</span>
                <strong>{stream.count}</strong>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="admin-tf-stage-shell">
      <div className="analytics-chart-scroll">
      <div
        className="admin-analytics-chart admin-tf-chart-stage"
        onMouseLeave={() => setHoveredIndex(null)}
        style={slotRows.length > 14 ? { minWidth: '520px' } : undefined}
      >
        <svg
          aria-label={`${title} (${model.subtitle})`}
          className={`admin-analytics-chart-graphic admin-analytics-chart-${type}`}
          role="img"
          viewBox={`0 0 ${width} ${height}`}
        >
          <defs>
            <linearGradient id={`tf-area-${chartId}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={lineColor} stopOpacity="0.24" />
              <stop offset="65%" stopColor={lineColor} stopOpacity="0.06" />
              <stop offset="100%" stopColor={lineColor} stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id={`tf-bar-${chartId}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={lineColor} stopOpacity="1" />
              <stop offset="100%" stopColor={lineColor} stopOpacity="0.82" />
            </linearGradient>
          </defs>

          {ticks.map((tickVal) => {
            const y = bottom - (tickVal / chartMax) * (bottom - top)
            return (
              <g key={tickVal}>
                <line
                  className="admin-analytics-chart-gridline"
                  stroke={tickVal === 0 ? '#dfd4d8' : '#efe7ea'}
                  strokeDasharray={tickVal === 0 ? 'none' : '3 3'}
                  strokeWidth="1"
                  x1={left}
                  x2={right}
                  y1={y}
                  y2={y}
                />
                <text className="admin-analytics-chart-tick" textAnchor="end" x={left - 8} y={y + 4}>
                  {tickVal}
                </text>
              </g>
            )
          })}

          {type === 'line' ? (
            <>
              {points.length > 1 && totalCount > 0 && (
                <path
                  d={smoothAreaPath}
                  fill={`url(#tf-area-${chartId})`}
                />
              )}
              {points.length > 1 && (
                <path
                  className="admin-tf-smooth-line"
                  d={smoothLinePath}
                  fill="none"
                  stroke={totalCount > 0 ? lineColor : '#dfd4d8'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={totalCount > 0 ? '2.4' : '1.8'}
                />
              )}
              {totalCount > 0 && hoveredIndex !== null && activePoint && (
                <line
                  className="admin-chart-cursor-line"
                  opacity="0.55"
                  stroke={lineColor}
                  strokeDasharray="3 3"
                  strokeWidth="1.25"
                  x1={activePoint.x}
                  x2={activePoint.x}
                  y1={top}
                  y2={bottom}
                />
              )}
              {points.map((point, index) => {
                const isHovered = totalCount > 0 && hoveredIndex === index
                const val = slotRows[index].value
                const r = isHovered ? 5.2 : val > 0 ? 4.2 : 2.4
                return (
                  <g key={slotRows[index].key}>
                    {(val > 0 || isHovered) && (
                      <circle
                        cx={point.x}
                        cy={point.y}
                        fill={lineColor}
                        fillOpacity={isHovered ? '0.2' : '0.13'}
                        r={isHovered ? 9 : 7.5}
                      />
                    )}
                    <circle
                      className="admin-analytics-chart-point"
                      cx={point.x}
                      cy={point.y}
                      fill={val > 0 || isHovered ? '#ffffff' : '#faf6f8'}
                      r={r}
                      stroke={isHovered || val > 0 ? lineColor : '#d9cdd2'}
                      strokeWidth={val > 0 || isHovered ? 2.4 : 1.3}
                    />
                    {val > 0 && (
                      <text className="admin-tf-bar-val" textAnchor="middle" x={point.x} y={point.y - 13}>
                        {val}
                      </text>
                    )}
                  </g>
                )
              })}
            </>
          ) : (
            slotRows.map((row, index) => {
              const dense = slotRows.length > 14
              const barWidth = dense
                ? Math.max(6, Math.min(14, slotWidth * 0.62))
                : Math.min(34, Math.max(14, slotWidth * 0.44))
              const barHeight = chartMax ? (row.value / chartMax) * (bottom - top) : 0
              const isHovered = totalCount > 0 && hoveredIndex === index
              const opacity = totalCount > 0 && hoveredIndex !== null ? (isHovered ? 1 : 0.5) : 1
              return (
                <g key={row.key} style={{ opacity, transition: 'opacity 140ms ease' }}>
                  {barHeight > 0 ? (
                    <>
                      <text
                        className="admin-tf-bar-val"
                        textAnchor="middle"
                        x={points[index].x}
                        y={Math.max(top - 4, bottom - barHeight - 6)}
                      >
                        {row.value}
                      </text>
                      <rect
                        className="admin-analytics-chart-bar"
                        fill={`url(#tf-bar-${chartId})`}
                        height={barHeight}
                        rx="4"
                        ry="4"
                        width={barWidth}
                        x={points[index].x - barWidth / 2}
                        y={bottom - barHeight}
                      />
                    </>
                  ) : (
                    <rect
                      className="admin-analytics-chart-bar"
                      fill={isHovered ? lineColor : '#e6dce0'}
                      height="3"
                      rx="1.5"
                      ry="1.5"
                      width={barWidth}
                      x={points[index].x - barWidth / 2}
                      y={bottom - 3}
                    />
                  )}
                </g>
              )
            })
          )}

          {slotRows.map((row, index) => {
            if (!row.showTick) return null
            const isHovered = totalCount > 0 && hoveredIndex === index
            return (
              <g
                className={`admin-tf-svg-xlabel${isHovered ? ' is-hovered' : ''}`}
                key={`lbl-${row.key}`}
              >
                <text
                  className="admin-tf-svg-label-main"
                  textAnchor="middle"
                  x={points[index].x}
                  y={bottom + 18}
                >
                  {row.label}
                </text>
                {row.subLabel && (
                  <text
                    className="admin-tf-svg-label-sub"
                    textAnchor="middle"
                    x={points[index].x}
                    y={bottom + 31}
                  >
                    {row.subLabel}
                  </text>
                )}
              </g>
            )
          })}

          {totalCount > 0 && slotRows.map((row, index) => (
            <rect
              className="admin-chart-hover-zone"
              fill="transparent"
              height={bottom - top}
              key={`hit-${row.key}`}
              onMouseEnter={() => setHoveredIndex(index)}
              onMouseMove={() => setHoveredIndex(index)}
              width={slotWidth}
              x={left + index * slotWidth}
              y={top}
            />
          ))}
        </svg>

        {totalCount > 0 && hoveredIndex !== null && activeRow && activePoint && (
          <div
            className={`admin-chart-tooltip ${activePoint.y < 55 ? 'is-flipped' : ''}`}
            style={{
              left: `clamp(68px, ${(activePoint.x / width) * 100}%, calc(100% - 68px))`,
              top: `${(activePoint.y / height) * 100}%`,
            }}
          >
            <div className="admin-chart-tooltip-header">
              <span className="admin-chart-tooltip-badge" style={{ backgroundColor: lineColor }} />
              <span className="admin-chart-tooltip-title">{activeRow.fullLabel}</span>
            </div>
            <div className="admin-chart-tooltip-body">
              <strong>{activeRow.value}</strong>
              <span>{activeRow.value === 1 ? unitSingular : unitPlural}</span>
            </div>
          </div>
        )}
      </div>
      </div>

      {totalCount === 0 && (
        <div
          className="admin-tf-empty-overlay"
          role="status"
          style={{
            '--tf-overlay-top': `${((top - 6) / height) * 100}%`,
            '--tf-overlay-left': `${((left + 6) / width) * 100}%`,
            '--tf-overlay-right': `${((width - right) / width) * 100}%`,
            '--tf-overlay-bottom': `${((height - (bottom - 12)) / height) * 100}%`,
          }}
        >
          <strong>No {emptyNoun} recorded in {model.periodNoun} yet.</strong>
          {latestDate ? (
            <>
              <div className="admin-tf-empty-meta">
                <span>Latest record: <strong>{latestDateFormatted}</strong></span>
                <button className="admin-tf-empty-secondary" onClick={handleViewThisYear} type="button">
                  View This Year ({now.getFullYear()})
                </button>
              </div>
              <button className="admin-tf-empty-primary" onClick={handleJumpToLatestMonth} type="button">
                Jump to {latestMonthLabel}
              </button>
            </>
          ) : (
            <p className="admin-tf-empty-none">Records will appear here automatically once logged.</p>
          )}
        </div>
      )}
      </div>
    </Card>
  )
}

function AnalyticsChart({ title, subtitle, summary, rows, type, lineColor = '#8f1538', filter, fullWidth = false }) {
  const [hoveredIndex, setHoveredIndex] = useState(null)

  const hasTwoLineLabels = rows.some((row) => /^([A-Za-z]{3})\s+(\d{2})$/.test(String(row.label || '')))
  const width = fullWidth ? 820 : 480
  const height = (fullWidth ? 228 : 206) + (hasTwoLineLabels ? 12 : 0)
  const left = 40
  const right = width - 16
  const top = 22
  const bottom = height - (hasTwoLineLabels ? 44 : 30)

  const barPalette = [
    { start: '#8f1538', end: '#b8294e' },
    { start: '#c08346', end: '#d9a166' },
    { start: '#4a0b1f', end: '#721836' },
    { start: '#18794e', end: '#2e9868' },
    { start: '#b84b32', end: '#d66e56' },
    { start: '#765029', end: '#9c7143' },
  ]

  const maxVal = Math.max(...rows.map((r) => r.value), 0)
  const totalVal = rows.reduce((sum, r) => sum + (r.value || 0), 0)

  if (type === 'horizontal-bars') {
    const sortedRows = [...rows].sort((a, b) => (b.value || 0) - (a.value || 0))
    const hMax = Math.max(...sortedRows.map((r) => r.value || 0), 1)
    return (
      <Card className={`admin-section-card admin-analytics-card${fullWidth ? ' admin-analytics-card--wide' : ''}`}>
        <div className="admin-chart-header">
          <div className="admin-chart-title-group">
            <h2>{title}</h2>
            {subtitle && <p className="admin-chart-subtitle">{subtitle}</p>}
          </div>
          <div className="admin-chart-header-meta">
            {summary && <span className="admin-chart-summary-pill">{summary}</span>}
            {filter}
          </div>
        </div>
        <div className="admin-analytics-chart admin-hbar-wrap">
          <ul aria-label={title} className="admin-hbar-list">
            {sortedRows.map((row, idx) => {
              const pct = Math.round(((row.value || 0) / hMax) * 100)
              const share = totalVal > 0 ? Math.round(((row.value || 0) / totalVal) * 100) : 0
              const palette = barPalette[idx % barPalette.length]
              return (
                <li
                  className={`admin-hbar-row${hoveredIndex === idx ? ' is-hovered' : ''}`}
                  key={row.label}
                  onMouseEnter={() => setHoveredIndex(idx)}
                  onMouseLeave={() => setHoveredIndex(null)}
                >
                  <div className="admin-hbar-label" title={row.label}>{row.label}</div>
                  <div className="admin-hbar-track">
                    <div
                      className="admin-hbar-fill"
                      style={{
                        width: `${row.value > 0 ? Math.max(pct, 4) : 0}%`,
                        background: `linear-gradient(90deg, ${palette.start}, ${palette.end})`,
                      }}
                    />
                  </div>
                  <div className="admin-hbar-meta">
                    <strong>{row.value}</strong>
                    <span>{share}%</span>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      </Card>
    )
  }

  let ticks = [0, 1, 2]
  if (maxVal <= 2) {
    ticks = [0, 1, 2]
  } else if (maxVal === 3) {
    ticks = [0, 1, 2, 3]
  } else if (maxVal <= 6) {
    ticks = [0, 2, 4, 6]
  } else if (maxVal <= 10) {
    ticks = [0, 3, 6, 9, 12].filter((t, i) => t <= maxVal || i <= 2)
  } else {
    const step = Math.ceil(maxVal / 4)
    ticks = [0, step, step * 2, step * 3, step * 4]
  }
  const chartMax = Math.max(ticks[ticks.length - 1], maxVal, 1)

  const slotWidth = (right - left) / Math.max(rows.length, 1)
  const points = rows.map((row, index) => ({
    x: left + (index + 0.5) * slotWidth,
    y: bottom - (row.value / chartMax) * (bottom - top),
  }))

  const chartId = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const chartDescription = rows.map((row) => `${row.label}: ${row.value}`).join('; ')

  const activePoint = hoveredIndex !== null && points[hoveredIndex] ? points[hoveredIndex] : null
  const activeRow = hoveredIndex !== null && rows[hoveredIndex] ? rows[hoveredIndex] : null
  const activeColor =
    type === 'line'
      ? lineColor
      : rows.length <= 6 && hoveredIndex !== null
        ? barPalette[hoveredIndex % barPalette.length].start
        : lineColor

  return (
    <Card className={`admin-section-card admin-analytics-card${fullWidth ? ' admin-analytics-card--wide' : ''}`}>
      <div className="admin-chart-header">
        <div className="admin-chart-title-group">
          <h2>{title}</h2>
          {subtitle && <p className="admin-chart-subtitle">{subtitle}</p>}
        </div>
        <div className="admin-chart-header-meta">
          {summary && <span className="admin-chart-summary-pill">{summary}</span>}
          {filter}
        </div>
      </div>
      <div className="analytics-chart-scroll">
      <div
        className="admin-analytics-chart"
        onMouseLeave={() => setHoveredIndex(null)}
        style={rows.length > 14 ? { minWidth: '520px' } : undefined}
      >
        <svg
          aria-label={`${title}. ${chartDescription}`}
          className={`admin-analytics-chart-graphic admin-analytics-chart-${type}`}
          role="img"
          viewBox={`0 0 ${width} ${height}`}
        >
          <defs>
            <linearGradient id={`area-${chartId}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={lineColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={lineColor} stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id={`bar-default-${chartId}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={lineColor} stopOpacity="1" />
              <stop offset="100%" stopColor={lineColor} stopOpacity="0.8" />
            </linearGradient>
            {barPalette.map((p, i) => (
              <linearGradient id={`bar-${chartId}-${i}`} key={i} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={p.start} stopOpacity="1" />
                <stop offset="100%" stopColor={p.end} stopOpacity="0.85" />
              </linearGradient>
            ))}
          </defs>

          {ticks.map((tickVal) => {
            const y = bottom - (tickVal / chartMax) * (bottom - top)
            return (
              <g key={tickVal}>
                <line
                  className="admin-analytics-chart-gridline"
                  stroke="#f1ebef"
                  strokeDasharray={tickVal === 0 ? 'none' : '3 3'}
                  strokeWidth="1"
                  x1={left}
                  x2={right}
                  y1={y}
                  y2={y}
                />
                <text className="admin-analytics-chart-tick" textAnchor="end" x={left - 8} y={y + 4}>
                  {tickVal}
                </text>
              </g>
            )
          })}

          {type === 'line' ? (
            <>
              {points.length > 1 && (
                <polygon
                  fill={`url(#area-${chartId})`}
                  points={`${points[0].x},${bottom} ${points.map((p) => `${p.x},${p.y}`).join(' ')} ${points[points.length - 1].x},${bottom}`}
                />
              )}
              {points.length > 1 && (
                <polyline
                  className="admin-analytics-chart-line"
                  fill="none"
                  points={points.map((p) => `${p.x},${p.y}`).join(' ')}
                  stroke={lineColor}
                />
              )}
              {hoveredIndex !== null && activePoint && (
                <line
                  className="admin-chart-cursor-line"
                  opacity="0.65"
                  stroke={lineColor}
                  strokeDasharray="3 3"
                  strokeWidth="1.5"
                  x1={activePoint.x}
                  x2={activePoint.x}
                  y1={top}
                  y2={bottom}
                />
              )}
              {points.map((point, index) => {
                const isHovered = hoveredIndex === index
                const hasValue = rows[index].value > 0
                const isCrowded = rows.length > 12
                const r = isHovered ? 6 : hasValue ? 4.5 : isCrowded ? 2.5 : 4
                const strokeWidth = isHovered ? 3 : hasValue ? 2.5 : isCrowded ? 1.5 : 2.5
                const stroke = isHovered || hasValue ? lineColor : '#d1c7ce'

                return (
                  <g key={rows[index].label}>
                    {isHovered && (
                      <circle
                        className="admin-chart-point-halo"
                        cx={point.x}
                        cy={point.y}
                        fill={lineColor}
                        fillOpacity="0.22"
                        r="8.5"
                      />
                    )}
                    <circle
                      className="admin-analytics-chart-point"
                      cx={point.x}
                      cy={point.y}
                      fill="#ffffff"
                      r={r}
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                    />
                  </g>
                )
              })}
            </>
          ) : (
            rows.map((row, index) => {
              const barWidth = fullWidth
                ? Math.min(34, Math.max(16, slotWidth * 0.44))
                : Math.min(36, Math.max(12, slotWidth * 0.56))
              const barHeight = chartMax ? (row.value / chartMax) * (bottom - top) : 0
              const gradId =
                rows.length <= 6
                  ? `url(#bar-${chartId}-${index % barPalette.length})`
                  : `url(#bar-default-${chartId})`
              const isHovered = hoveredIndex === index
              const opacity = hoveredIndex !== null ? (isHovered ? 1 : 0.45) : 1

              return (
                <g key={row.label} style={{ opacity, transition: 'opacity 0.15s ease' }}>
                  {barHeight > 0 ? (
                    <rect
                      className="admin-analytics-chart-bar"
                      fill={gradId}
                      filter={isHovered ? 'drop-shadow(0 2px 5px rgba(0,0,0,0.22))' : undefined}
                      height={barHeight}
                      rx="4"
                      ry="4"
                      width={barWidth}
                      x={points[index].x - barWidth / 2}
                      y={bottom - barHeight}
                    />
                  ) : (
                    <rect
                      className="admin-analytics-chart-bar"
                      fill={isHovered ? lineColor : '#e2dce0'}
                      height="2"
                      rx="1"
                      ry="1"
                      width={barWidth}
                      x={points[index].x - barWidth / 2}
                      y={bottom - 2}
                    />
                  )}
                </g>
              )
            })
          )}

          {rows.map((row, index) => {
            const monthMatch = String(row.label || '').match(/^([A-Za-z]{3})\s+(\d{2})$/)
            const isHovered = totalVal > 0 && hoveredIndex === index
            return (
              <g
                className={`admin-tf-svg-xlabel${isHovered ? ' is-hovered' : ''}`}
                key={`lbl-${row.label}-${index}`}
              >
                <text
                  className="admin-tf-svg-label-main"
                  textAnchor="middle"
                  x={points[index].x}
                  y={bottom + 18}
                >
                  {monthMatch ? monthMatch[1] : row.label}
                </text>
                {monthMatch && (
                  <text
                    className="admin-tf-svg-label-sub"
                    textAnchor="middle"
                    x={points[index].x}
                    y={bottom + 31}
                  >
                    {monthMatch[2]}
                  </text>
                )}
              </g>
            )
          })}

          {totalVal > 0 && rows.map((_, index) => {
            const slotX = left + index * slotWidth
            return (
              <rect
                className="admin-chart-hover-zone"
                fill="transparent"
                height={bottom - top}
                key={`hit-${index}`}
                onMouseEnter={() => setHoveredIndex(index)}
                onMouseMove={() => setHoveredIndex(index)}
                width={slotWidth}
                x={slotX}
                y={top}
              />
            )
          })}
        </svg>

        {totalVal > 0 && hoveredIndex !== null && activeRow && activePoint && (
          <div
            className={`admin-chart-tooltip ${activePoint.y < 55 ? 'is-flipped' : ''}`}
            style={{
              left: `clamp(65px, ${(activePoint.x / width) * 100}%, calc(100% - 65px))`,
              top: `${(activePoint.y / height) * 100}%`,
            }}
          >
            <div className="admin-chart-tooltip-header">
              <span className="admin-chart-tooltip-badge" style={{ backgroundColor: activeColor }} />
              <span className="admin-chart-tooltip-title">{activeRow.label}</span>
            </div>
            <div className="admin-chart-tooltip-body">
              <strong>{activeRow.value}</strong>
              <span>{getChartUnitLabel(title, activeRow.value)}</span>
            </div>
            {totalVal > 0 && activeRow.value > 0 && (
              <div className="admin-chart-tooltip-percent">
                {Math.round((activeRow.value / totalVal) * 100)}% of period total
              </div>
            )}
          </div>
        )}
      </div>
      </div>
    </Card>
  )
}

function OrganizationStandingChart({ rows, total, organizations = [] }) {
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [hoveredStatus, setHoveredStatus] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')

  const radius = 52
  const circumference = 2 * Math.PI * radius
  const segments = rows.map((row) => ({
    ...row,
    percent: total ? Math.round((row.value / total) * 100) : 0,
    length: total ? (row.value / total) * circumference : 0,
  }))
  const positionedSegments = segments.map((segment, index) => ({
    ...segment,
    offset: -segments.slice(0, index).reduce((sum, previous) => sum + previous.length, 0),
  }))

  const activeCount = organizations.filter((o) => o.status === 'ACTIVE').length
  const pendingCount = organizations.filter((o) => o.status === 'PENDING').length
  const inactiveCount = organizations.filter((o) => o.status === 'INACTIVE').length
  const suspendedCount = organizations.filter((o) => o.status === 'SUSPENDED').length
  const accreditedCount = organizations.filter((o) =>
    ['ACCREDITED', 'ACTIVE'].includes(String(o.accreditationStatus || o.status || '').toUpperCase())
  ).length
  const accreditationPercent = organizations.length
    ? Math.round((accreditedCount / organizations.length) * 100)
    : 0
  const totalOfficers = organizations.reduce((sum, o) => sum + (Number(o.memberCount) || 0), 0)
  const avgOfficers = organizations.length ? Math.round((totalOfficers / organizations.length) * 10) / 10 : 0
  const standingRate = organizations.length ? Math.round((activeCount / organizations.length) * 100) : 0

  const filteredOrgs = organizations.filter((org) => {
    const matchesStatus = statusFilter === 'ALL' || org.status === statusFilter
    const q = searchQuery.trim().toLowerCase()
    const matchesSearch =
      !q ||
      [org.name, org.acronym, org.category, org.college, org.adviser].some((f) =>
        String(f ?? '').toLowerCase().includes(q)
      )
    return matchesStatus && matchesSearch
  })

  const columns = [
    {
      key: 'name',
      label: 'Organization',
      render: (_, org) => (
        <div className="admin-standing-org-cell">
          <strong className="admin-standing-org-name">{org.name}</strong>
          <span className="admin-standing-org-acronym">{org.acronym}</span>
        </div>
      ),
    },
    {
      key: 'category',
      label: 'Category',
      render: (val) => <span className="admin-standing-cat-pill">{val || '—'}</span>,
    },
    {
      key: 'college',
      label: 'College / Academic Unit',
      render: (val) => <span className="admin-standing-college-cell">{val || '—'}</span>,
    },
    {
      key: 'adviser',
      label: 'Prepared Faculty Adviser',
      render: (val) => <span>{val || '—'}</span>,
    },
    {
      key: 'memberCount',
      label: 'Officers',
      render: (val) => (
        <span className="admin-standing-members-pill">
          <strong>{val ?? 0}</strong>
        </span>
      ),
    },
    {
      key: 'accreditationStatus',
      label: 'Accreditation',
      render: (val) => (
        <Badge tone={toneFor(val || 'ACCREDITED')}>{humanize(val || 'ACCREDITED')}</Badge>
      ),
    },
    {
      key: 'status',
      label: 'Standing',
      render: (val) => <Status value={val} />,
    },
  ]

  return (
    <Card className="admin-section-card admin-analytics-card admin-standing-card">
      <div className="admin-standing-header">
        <div>
          <h2>Organization standing &amp; accreditation roster</h2>
          <p className="admin-standing-subtitle">
            Institutional standing, official accreditation percentage, and active officer body breakdown across all campus organizations.
          </p>
        </div>
        <div className="admin-standing-filter-tabs">
          <button
            className={`admin-standing-tab ${statusFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => setStatusFilter('ALL')}
            type="button"
          >
            All ({organizations.length})
          </button>
          <button
            className={`admin-standing-tab ${statusFilter === 'ACTIVE' ? 'active' : ''}`}
            onClick={() => setStatusFilter('ACTIVE')}
            type="button"
          >
            Active ({activeCount})
          </button>
          {pendingCount > 0 && (
            <button
              className={`admin-standing-tab ${statusFilter === 'PENDING' ? 'active' : ''}`}
              onClick={() => setStatusFilter('PENDING')}
              type="button"
            >
              Pending ({pendingCount})
            </button>
          )}
          <button
            className={`admin-standing-tab ${statusFilter === 'INACTIVE' ? 'active' : ''}`}
            onClick={() => setStatusFilter('INACTIVE')}
            type="button"
          >
            Inactive ({inactiveCount})
          </button>
          <button
            className={`admin-standing-tab ${statusFilter === 'SUSPENDED' ? 'active' : ''}`}
            onClick={() => setStatusFilter('SUSPENDED')}
            type="button"
          >
            Suspended ({suspendedCount})
          </button>
        </div>
      </div>

      <div className="admin-standing-overview-grid">
        <div className="admin-standing-donut-panel">
          <div className="admin-standing-donut-wrapper">
            <svg
              aria-label={`Organization standing. ${rows.map((row) => `${row.label}: ${row.value}`).join('; ')}`}
              className="admin-standing-donut"
              role="img"
              viewBox="0 0 140 140"
            >
              <circle className="admin-standing-donut-track" cx="70" cy="70" r={radius} />
              {positionedSegments.map((segment) => (
                <circle
                  className={`admin-standing-donut-segment admin-standing-${segment.label.toLowerCase()} ${hoveredStatus === segment.label ? 'highlighted' : ''}`}
                  cx="70"
                  cy="70"
                  key={segment.label}
                  onMouseEnter={() => setHoveredStatus(segment.label)}
                  onMouseLeave={() => setHoveredStatus(null)}
                  r={radius}
                  strokeDasharray={`${segment.length} ${circumference - segment.length}`}
                  strokeDashoffset={segment.offset}
                />
              ))}
              <text className="admin-standing-total" dominantBaseline="central" textAnchor="middle" x="70" y="60">
                {hoveredStatus ? (rows.find((r) => r.label === hoveredStatus)?.value ?? total) : total}
              </text>
              <text className="admin-standing-caption" dominantBaseline="central" textAnchor="middle" x="70" y="84">
                {hoveredStatus ? humanize(hoveredStatus) : 'organizations'}
              </text>
            </svg>

            <ul className="admin-standing-legend">
              {segments.map((segment) => (
                <li
                  className={`admin-standing-legend-item ${hoveredStatus === segment.label ? 'highlighted' : ''} ${statusFilter === segment.label ? 'selected' : ''}`}
                  key={segment.label}
                  onClick={() => setStatusFilter(statusFilter === segment.label ? 'ALL' : segment.label)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setStatusFilter(statusFilter === segment.label ? 'ALL' : segment.label)
                    }
                  }}
                  onMouseEnter={() => setHoveredStatus(segment.label)}
                  onMouseLeave={() => setHoveredStatus(null)}
                  role="button"
                  tabIndex={0}
                  title={`Click to filter by ${segment.label}`}
                >
                  <span className={`admin-standing-swatch admin-standing-${segment.label.toLowerCase()}`} />
                  <span className="admin-standing-legend-name">{segment.label}</span>
                  <span className="admin-standing-legend-percent">{segment.percent}%</span>
                  <strong className="admin-standing-legend-value">{segment.value}</strong>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="admin-standing-kpi-grid">
          <div className="admin-standing-kpi-card">
            <span className="admin-standing-kpi-label">Good Standing Rate</span>
            <div className="admin-standing-kpi-value-row">
              <span className="admin-standing-kpi-val text-success">{standingRate}%</span>
              <span className="admin-standing-kpi-badge badge-success">Compliant</span>
            </div>
            <span className="admin-standing-kpi-hint">{activeCount} of {total} recognized orgs</span>
          </div>

          <div className="admin-standing-kpi-card">
            <span className="admin-standing-kpi-label">Accreditation Rate</span>
            <div className="admin-standing-kpi-value-row">
              <span className="admin-standing-kpi-val">{accreditedCount}</span>
              <span className="admin-standing-kpi-unit">/ {total}</span>
            </div>
            <span className="admin-standing-kpi-hint">{accreditationPercent}% University accredited</span>
          </div>

          <div className="admin-standing-kpi-card">
            <span className="admin-standing-kpi-label">Active Officer Footprint</span>
            <div className="admin-standing-kpi-value-row">
              <span className="admin-standing-kpi-val">{totalOfficers.toLocaleString()}</span>
              <span className="admin-standing-kpi-unit">officers</span>
            </div>
            <span className="admin-standing-kpi-hint">Enrolled across active rosters</span>
          </div>

          <div className="admin-standing-kpi-card">
            <span className="admin-standing-kpi-label">Mean Officers per Org</span>
            <div className="admin-standing-kpi-value-row">
              <span className="admin-standing-kpi-val">{avgOfficers}</span>
              <span className="admin-standing-kpi-unit">officers</span>
            </div>
            <span className="admin-standing-kpi-hint">Average officer council size</span>
          </div>
        </div>
      </div>

      <div className="admin-standing-roster-section">
        <div className="admin-standing-roster-toolbar">
          <div className="admin-standing-roster-heading">
            <h3>Recognized organizations standing roster</h3>
            <span className="admin-standing-roster-count">
              Showing {filteredOrgs.length} of {organizations.length} organizations
            </span>
          </div>
          <div className="admin-standing-search-wrap">
            <input
              aria-label="Search organizations standing"
              className="admin-standing-search-input"
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search organizations, colleges, or advisers…"
              type="text"
              value={searchQuery}
            />
            {searchQuery && (
              <button
                aria-label="Clear search"
                className="admin-standing-search-clear"
                onClick={() => setSearchQuery('')}
                title="Clear search"
                type="button"
              >
                <Icon name="close" size={13} />
              </button>
            )}
          </div>
        </div>

        {filteredOrgs.length ? (
          <Table columns={columns} rows={filteredOrgs} useDataTable />
        ) : (
          <EmptyState
            description="Try selecting a different status filter or clearing your search query."
            title="No organizations match your filter"
          />
        )}
      </div>
    </Card>
  )
}

function AdminDashboard({ data }) {
  const [selected, setSelected] = useState(null)
  const pendingApplications = data.organizationApplications.filter((item) => item.status === 'PENDING').length
  const pendingEventProposals = data.officerEvents.filter(
    (item) => ['SUBMITTED', 'UNDER_REVIEW', 'PENDING', 'APPROVED'].includes(item.status) && !item.adminApprovedAt
  )
  const pendingEvents = pendingEventProposals.length
  const activeAccounts = data.adminUsers.filter((item) => item.status === 'ACTIVE').length
  const pendingReportRows = data.adviserReports
    .filter((item) => item.status === 'PENDING_VERIFICATION')
    .map((item) => ({ ...item, title: item.eventTitle, type: 'Accomplishment report' }))
  const pendingReportDocIds = new Set(pendingReportRows.map((item) => String(item.documentId ?? item.id)))

  const pending = [
    ...data.organizationApplications
      .filter((item) => item.status === 'PENDING')
      .map((item) => ({ ...item, type: 'Organization application', title: item.name, organizationName: item.name })),
    ...pendingEventProposals.map((item) => ({ ...item, type: 'Event proposal' })),
    ...data.adviserDocuments
      .filter(
        (item) =>
          !pendingReportDocIds.has(String(item.documentId ?? item.id)) &&
          (['PENDING', 'SUBMITTED', 'UNDER_REVIEW'].includes(item.status) ||
            (item.adminReviewRequired && item.status === 'APPROVED'))
      )
      .map((item) => ({ ...item, type: 'Document' })),
    ...pendingReportRows,
  ]
  const upcomingEvents = data.officerEvents
    .filter((item) => ['APPROVED', 'PUBLISHED', 'ONGOING'].includes(item.status))
    .slice(0, 6)

  return (
    <div className="admin-page">
      <PageHeader
        description="Global administrative oversight across all organizations, prepared adviser accounts, officer councils, events, and approvals."
        title="Admin Dashboard"
      >
        <div className="admin-metrics-grid">
          <Metric
            detail={`of ${data.adminOrganizations.length} total organizations`}
            label="Active Organizations"
            to="/admin/organizations"
            value={data.adminOrganizations.filter((item) => item.status === 'ACTIVE').length}
          />
          <Metric
            detail={`${(data.advisers || []).length} prepared faculty advisers`}
            label="Active Portal Accounts"
            to="/admin/users"
            value={activeAccounts.toLocaleString()}
          />
          <Metric
            detail={pendingApplications ? 'Awaiting accreditation review' : 'All applications reviewed'}
            label="Pending Organization Applications"
            to="/admin/organization-applications"
            value={pendingApplications}
          />
          <Metric
            detail={pendingEvents ? 'Pending admin approval' : 'All events reviewed'}
            label="Events Awaiting Review"
            to="/admin/events"
            value={pendingEvents}
          />
        </div>
      </PageHeader>

      <Card className="admin-section-card">
        <div className="admin-section-heading">
          <div>
            <h2>Work requiring attention</h2>
            <p>Global Admin access allows direct review across all campus modules.</p>
          </div>
          <Link className="button button-secondary" to="/admin/approvals">Open Approval Center</Link>
        </div>
        {pending.length ? (
          <Table
            columns={[
              { key: 'title', label: 'Item' },
              { key: 'type', label: 'Type' },
              { key: 'organizationName', label: 'Organization', render: (value, row) => value ?? row.name },
              { key: 'status', label: 'Status', render: (value) => <Status value={value} /> },
              {
                key: 'actions',
                label: 'Action',
                render: (_, item) => (
                  <Button onClick={() => setSelected(item)} variant="secondary">View</Button>
                ),
              },
            ]}
            getRowKey={(row, idx) => `${row.type}-${row.id ?? idx}`}
            rows={pending}
            useDataTable
          />
        ) : (
          <EmptyState description="Pending requests across campus will appear here." title="No pending approvals" />
        )}
      </Card>

      <RecordModal item={selected} onClose={() => setSelected(null)} />

      {data.adminNotifications.length > 0 && (
        <Card className="admin-section-card">
          <h2>System notifications</h2>
          {data.adminNotifications.slice(0, 4).map((notification) => (
            <div className="admin-activity-row" key={notification.id}>
              <strong>{notification.read ? 'Read' : 'New'}</strong>
              <span>{notification.message}</span>
              <small>{notification.createdAt}</small>
              {!notification.read && (
                <Button onClick={() => data.markAdminNotificationRead(notification.id)} variant="secondary">
                  Mark read
                </Button>
              )}
            </div>
          ))}
        </Card>
      )}

      <Card className="admin-section-card">
        <div className="admin-section-heading">
          <div>
            <h2>Recent system activity</h2>
            <p>Latest administrative and governance updates.</p>
          </div>
          <Link to="/admin/audit-logs">View audit log</Link>
        </div>
        {data.adminAuditLogs.slice(0, 4).map((log) => (
          <div className="admin-activity-row" key={log.id}>
            <strong>{log.action.replaceAll('_', ' ')}</strong>
            <span>{log.description}</span>
            <small>{log.timestamp}</small>
          </div>
        ))}
      </Card>

      <Card className="admin-section-card">
        <h2>Upcoming and approved events</h2>
        {upcomingEvents.length ? (
          <Table
            columns={[
              { key: 'title', label: 'Event' },
              { key: 'organizationName', label: 'Organization' },
              { key: 'date', label: 'Date' },
              { key: 'startTime', label: 'Time' },
              { key: 'location', label: 'Venue' },
              { key: 'status', label: 'Status', render: (value) => <Status value={value} /> },
            ]}
            rows={upcomingEvents}
            useDataTable
          />
        ) : (
          <EmptyState title="No scheduled events" />
        )}
      </Card>
    </div>
  )
}

export default function AdminPortalPage() {
  const { pathname } = useLocation()
  const data = useOutletContext()
  const { showToast } = useToast()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [membershipTypeFilter, setMembershipTypeFilter] = useState('All')
  const [roleFilter, setRoleFilter] = useState('All')
  const [selected, setSelected] = useState(null)
  const [reason, setReason] = useState('')
  const [target, setTarget] = useState(null)
  const [organizationEdit, setOrganizationEdit] = useState(null)
  const [showCreateOrgModal, setShowCreateOrgModal] = useState(false)
  const [showPrepareAdviserModal, setShowPrepareAdviserModal] = useState(false)
  const [preparingMissing, setPreparingMissing] = useState(false)
  const [userChange, setUserChange] = useState(null)
  const [passwordResetTarget, setPasswordResetTarget] = useState(null)
  const [newPasswordInput, setNewPasswordInput] = useState('')
  const [resettingPassword, setResettingPassword] = useState(false)
  const [publishTarget, setPublishTarget] = useState(null)
  const [saveSettingsOpen, setSaveSettingsOpen] = useState(false)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [corReviewTarget, setCorReviewTarget] = useState(null)
  const [corRejectionReason, setCorRejectionReason] = useState('')
  const [corSubmitting, setCorSubmitting] = useState(false)
  const [exportPreview, setExportPreview] = useState(null)

  // Clean 1-month interval dropdown states for Analytics
  const [analyticsMonthInterval, setAnalyticsMonthInterval] = useState('ALL_12M')

  const [reportFilters, setReportFilters] = useState({
    college: 'All Colleges',
    category: 'All Categories',
    eventType: 'All Event Types',
  })
  const [prevAdminSettings, setPrevAdminSettings] = useState(data.adminSettings)
  const [settings, setSettings] = useState(() => ({
    ...data.adminSettings,
    organizationCategories:
      data.adminSettings?.organizationCategories ?? adminDefaultSettings.organizationCategories,
    notifications: {
      ...adminDefaultSettings.notifications,
      ...(data.adminSettings?.notifications || {}),
    },
  }))
  const [newCategory, setNewCategory] = useState('')

  if (data.adminSettings && data.adminSettings !== prevAdminSettings) {
    setPrevAdminSettings(data.adminSettings)
    setSettings((current) => ({
      ...current,
      ...data.adminSettings,
      organizationCategories:
        data.adminSettings.organizationCategories ??
        current.organizationCategories ??
        adminDefaultSettings.organizationCategories,
      notifications: {
        ...adminDefaultSettings.notifications,
        ...(data.adminSettings.notifications || current.notifications || {}),
      },
    }))
  }

  // Deduplicated live events strictly from database-backed officerEvents
  const orgEvents = useMemo(() => {
    const seen = new Set()
    const list = []
    for (const ev of data.officerEvents || []) {
      const key = String(ev.id)
      if (!seen.has(key)) {
        seen.add(key)
        list.push(ev)
      }
    }
    return list
  }, [data.officerEvents])

  const allAnalyticsDates = useMemo(() => {
    const dates = []
    orgEvents.forEach((e) => dates.push(e.startDatetime || e.date || e.createdAt))
    ;(data.studentRegistrations || []).forEach((r) => dates.push(r.checkInDate || r.registrationDate))
    ;(data.officerMembers || []).forEach((m) => dates.push(m.joinedDate || m.dateJoined))
    return dates
  }, [orgEvents, data.studentRegistrations, data.officerMembers])

  const monthIntervals = useMemo(
    () => buildOneMonthIntervals(allAnalyticsDates),
    [allAnalyticsDates]
  )

  const handleAddCategory = async () => {
    const category = newCategory.trim()
    if (!category) return
    const currentCats =
      settings.organizationCategories ??
      data.adminSettings?.organizationCategories ??
      adminDefaultSettings.organizationCategories
    if (currentCats.some((c) => c.toLowerCase() === category.toLowerCase())) {
      showToast(`Category "${category}" already exists.`, 'info')
      return
    }
    const updatedCategories = [...currentCats, category]
    const updatedSettings = { ...settings, organizationCategories: updatedCategories }
    const ok = await data.saveAdminSettings(updatedSettings)
    if (ok) {
      setSettings(updatedSettings)
      setNewCategory('')
      showToast(`Category "${category}" added and saved.`, 'success')
    } else {
      showToast('Unable to save new category. Verify administrator access and try again.', 'error')
    }
  }

  const handleRemoveCategory = async (catToRemove) => {
    const currentCats =
      settings.organizationCategories ??
      data.adminSettings?.organizationCategories ??
      adminDefaultSettings.organizationCategories
    const updatedCategories = currentCats.filter((item) => item !== catToRemove)
    const updatedSettings = { ...settings, organizationCategories: updatedCategories }
    const ok = await data.saveAdminSettings(updatedSettings)
    if (ok) {
      setSettings(updatedSettings)
      showToast(`Category "${catToRemove}" removed and saved.`, 'info')
    } else {
      showToast('Unable to remove category. Verify administrator access and try again.', 'error')
    }
  }

  async function handleEnsureAllAdvisers() {
    setPreparingMissing(true)
    const res = await data.pregenerateMissingAdvisers()
    setPreparingMissing(false)
    if (!res?.ok) {
      showToast(res?.error || 'Unable to prepare missing adviser accounts.', 'error')
      return
    }
    showToast(
      res.createdCount > 0
        ? `Prepared ${res.createdCount} missing organization adviser account(s).`
        : 'All organizations already have prepared adviser accounts assigned.',
      'success'
    )
  }

  const matches = (
    record,
    keys = ['name', 'title', 'organizationName', 'userId', 'email', 'studentId', 'action', 'description']
  ) => {
    const query = search.trim().toLowerCase()
    return (
      (!query || keys.some((key) => String(record[key] ?? '').toLowerCase().includes(query))) &&
      (statusFilter === 'All' || record.status === statusFilter)
    )
  }

  const filteredApplications = data.organizationApplications.filter((item) => matches(item))
  const adviserChangeRequests = (data.adviserChangeRequests || []).map((req) => {
    const resolvedRequestId = req.request_id ?? req.id
    return {
      id: resolvedRequestId,
      requestId: resolvedRequestId,
      title: `${req.organization_name || 'Organization'} — Adviser Change Request`,
      name: req.organization_name || 'Organization',
      organizationName: req.organization_name || 'Organization',
      type: 'Adviser change request',
      submittedBy: req.requester_first_name
        ? `${req.requester_last_name}, ${req.requester_first_name}`
        : 'Organization Officer',
      submittedDate: req.created_at
        ? new Date(req.created_at).toLocaleDateString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })
        : '',
      reason: req.reason,
      status: req.status || 'PENDING',
      entityKind: 'adviser_change',
      canReview: req.status === 'PENDING',
    }
  })

  async function decideAdviserChange(item, decision, comment) {
    const mappedStatus = decision === 'APPROVED' ? 'APPROVED' : 'REJECTED'
    const ok = await data.reviewAdviserChangeRequest(item.requestId ?? item.id, mappedStatus, comment)
    if (ok) showToast(`Adviser change request ${mappedStatus.toLowerCase()}.`, 'success')
    return ok
  }

  async function decideOrgRequest(item, decision, comment) {
    const mappedStatus = decision === 'APPROVED' ? 'APPROVED' : 'REJECTED'
    const ok = await data.reviewOrganizationRequest(item.requestId || item.id, mappedStatus, comment)
    if (ok) {
      showToast(
        mappedStatus === 'APPROVED'
          ? `${item.organizationName} deactivation approved (status updated to INACTIVE).`
          : `Deactivation request for ${item.organizationName} rejected.`,
        'success'
      )
    }
    return ok
  }

  const orgDeactivationRequests = (data.organizationRequests || []).map((req) => ({
    id: `ORG-REQ-${req.id}`,
    requestId: req.id,
    title: `${req.organization_name || 'Organization'} — Deactivation Request`,
    name: req.organization_name || 'Organization',
    organizationName: req.organization_name || 'Organization',
    type: 'Organization deactivation request',
    submittedBy: req.requester_name || 'Organization Officer',
    submittedDate: req.created_at
      ? new Date(req.created_at).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : '',
    reason: req.reason,
    reviewRemarks: req.review_remarks || '',
    status: req.status || 'PENDING',
    entityKind: 'org_request',
    canReview: req.status === 'PENDING',
  }))

  async function decideApplication(item, decision, comment) {
    const ok = await data.reviewOrganizationApplication(item.id, decision, comment)
    if (ok) showToast(`Organization application ${decision.toLowerCase()}.`, 'success')
    return ok
  }

  async function decideEvent(item, decision, comment) {
    const ok = await data.reviewAdminEvent(item.id, decision, comment)
    if (ok) showToast(`Event proposal ${decision.toLowerCase()}.`, 'success')
    return ok
  }

  async function decideDocument(item, decision, comment) {
    const ok = await data.reviewAdminDocument(item.id, decision, comment)
    if (ok) showToast(`Document ${decision.toLowerCase()}.`, 'success')
    return ok
  }

  if (pathname.endsWith('/dashboard')) return <AdminDashboard data={data} />

  if (pathname.endsWith('/users')) {
    const pendingResetRequests = (data.passwordResetRequests || []).filter((r) => r.status === 'PENDING')
    const pendingStudents = (data.adminUsers || []).filter(
      (item) => ['STUDENT', 'OFFICER'].includes(item.rawRole) && ['PENDING', 'REJECTED'].includes(item.status),
    )
    const rows = data.adminUsers
      .filter((item) => roleFilter === 'All' || item.role === roleFilter)
      .filter((item) => matches(item))

    return (
      <div className="admin-page">
        <PageHeader
          actions={
            <>
              <Button disabled={preparingMissing} onClick={handleEnsureAllAdvisers} variant="secondary">
                {preparingMissing ? 'Checking…' : 'Ensure All Org Advisers'}
              </Button>
              <Button onClick={() => setShowPrepareAdviserModal(true)} variant="primary">
                <Icon name="plus" size={14} /> Prepare Adviser Account
              </Button>
            </>
          }
          breadcrumbs={[
            { label: 'Admin Dashboard', to: '/admin/dashboard' },
            { label: 'Users & Advisers' },
          ]}
          description="Manage global Admin, Prepared Faculty Adviser, Coordinator, and Organization Officer accounts."
          title="Users & Adviser Accounts"
        />
        <FilterBar search={search} setSearch={setSearch}>
          <label className="admin-filter-field">
            <span>Role</span>
            <select onChange={(e) => setRoleFilter(e.target.value)} value={roleFilter}>
              <option value="All">All Roles</option>
              {roleOptions.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </label>
          <FilterSelect
            label="Account status"
            onChange={setStatusFilter}
            options={['All', 'ACTIVE', 'PENDING', 'INACTIVE', 'REJECTED', 'SUSPENDED']}
            value={statusFilter}
          />
        </FilterBar>
        {pendingStudents.length > 0 && (
          <Card className="admin-section-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '16px' }}>
                  Pending Student COR Verifications ({pendingStudents.filter((s) => s.status === 'PENDING').length})
                </h2>
                <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--muted)' }}>
                  Review uploaded Certificates of Registration (COR) before activating student accounts.
                </p>
              </div>
              <Badge tone="warning">COR REVIEW</Badge>
            </div>
            <div style={{ display: 'grid', gap: '10px' }}>
              {pendingStudents.map((student) => (
                <div
                  key={student.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border)',
                    background: 'var(--bg-subtle, #faf9f8)',
                  }}
                >
                  <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    <strong>{formatDisplayName(student)}</strong>{' '}
                    <Badge tone={student.status === 'PENDING' ? 'warning' : 'danger'}>
                      {student.status}
                    </Badge>{' '}
                    {student.rawRole === 'OFFICER' && (
                      <Badge tone="info">Officer</Badge>
                    )}
                    <div style={{ fontSize: '13px', color: 'var(--muted)' }}>
                      {student.email} · ID: {student.studentId || student.userId} · {[student.program, student.yearLevel, student.organization && student.organization !== '—' ? student.organization : ''].filter(Boolean).join(' · ')}
                    </div>
                    {student.corRejectionReason && (
                      <div style={{ fontSize: '12px', color: 'var(--danger)', marginTop: '4px' }}>
                        Rejection reason: {student.corRejectionReason}
                      </div>
                    )}
                  </div>
                  <div className="admin-row-actions">
                    <Button
                      onClick={() => {
                        setCorReviewTarget(student)
                        setCorRejectionReason(student.corRejectionReason || '')
                      }}
                      size="sm"
                      variant="primary"
                    >
                      Review COR
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
        {pendingResetRequests.length > 0 && (
          <Card className="admin-section-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '16px' }}>Pending Password Reset Requests ({pendingResetRequests.length})</h2>
                <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--muted)' }}>
                  Tickets submitted from the Forgot Password page awaiting administrator reset.
                </p>
              </div>
              <Badge tone="warning">ACTION REQUIRED</Badge>
            </div>
            <div style={{ display: 'grid', gap: '10px' }}>
              {pendingResetRequests.map((ticket) => (
                <div
                  key={ticket.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid rgba(143, 21, 56, 0.14)',
                    background: 'rgba(143, 21, 56, 0.03)',
                  }}
                >
                  <div>
                    <strong>#PRR-{ticket.id} · {ticket.user_name || ticket.email}</strong>
                    <div style={{ fontSize: '13px', color: 'var(--muted)' }}>
                      {ticket.email} ({ticket.role || 'USER'}) · Submitted {new Date(ticket.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </div>
                  </div>
                  <div className="admin-row-actions">
                    <Button
                      onClick={() => {
                        const matched = data.adminUsers.find((u) => String(u.id) === String(ticket.user_id)) || {
                          id: ticket.user_id,
                          email: ticket.email,
                          name: ticket.user_name || ticket.email,
                        }
                        setPasswordResetTarget({ user: matched, requestId: ticket.id })
                        setNewPasswordInput('')
                      }}
                      size="sm"
                      variant="primary"
                    >
                      Set New Password
                    </Button>
                    <Button
                      onClick={async () => {
                        const ok = await data.rejectPasswordResetRequest(ticket.id, 'Dismissed by administrator')
                        showToast(ok ? `Ticket #PRR-${ticket.id} closed.` : 'Unable to close ticket.', ok ? 'info' : 'error')
                      }}
                      size="sm"
                      variant="secondary"
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
        <Card className="admin-section-card">
          {rows.length ? (
            <div className="admin-users-table-wrap">
              <Table
                columns={[
                  {
                    key: 'name',
                    label: 'Account',
                    render: (value, row) => (
                      <div className="admin-user-account-cell">
                        <strong>{formatDisplayName(row) || value}</strong>
                        <div className="admin-user-submeta">
                          {row.userId && <span className="admin-user-id">{row.userId}</span>}
                          {row.userId && row.email ? ' · ' : ''}
                          {row.email && <span className="admin-user-email">{row.email}</span>}
                        </div>
                      </div>
                    ),
                    getOrderValue: (value, row) => formatDisplayName(row) || value || '',
                  },
                  {
                    key: 'role',
                    label: 'Role',
                    render: (value, row) => {
                      const isProtectedAdmin =
                        row.id === 'admin-root' ||
                        String(row.id) === String(data.currentUser?.dbUserId ?? data.currentUser?.id) ||
                        String(row.email || '').toLowerCase() === 'admin@wmsu.edu.ph'
                      return (
                        <select
                          aria-label={`Role for ${formatDisplayName(row)}`}
                          className="admin-table-role-select"
                          disabled={isProtectedAdmin}
                          onChange={(event) => setUserChange({ user: row, changes: { role: event.target.value } })}
                          value={roleOptions.includes(value) ? value : 'Organization Officer'}
                        >
                          {roleOptions.map((role) => (
                            <option key={role}>{role}</option>
                          ))}
                        </select>
                      )
                    },
                  },
                  {
                    key: 'status',
                    label: 'Status',
                    render: (value, row) => {
                      const upperStatus = String(value || 'ACTIVE').toUpperCase()
                      if (upperStatus === 'PENDING' || upperStatus === 'REJECTED') {
                        return <Status value={upperStatus} />
                      }
                      const isProtectedAdmin =
                        row.id === 'admin-root' ||
                        String(row.id) === String(data.currentUser?.dbUserId ?? data.currentUser?.id) ||
                        String(row.email || '').toLowerCase() === 'admin@wmsu.edu.ph'
                      return (
                        <select
                          aria-label={`Status for ${formatDisplayName(row)}`}
                          className="admin-table-status-select"
                          disabled={isProtectedAdmin}
                          onChange={(event) => setUserChange({ user: row, changes: { status: event.target.value } })}
                          value={upperStatus}
                        >
                          {['ACTIVE', 'INACTIVE', 'SUSPENDED'].map((status) => (
                            <option key={status} value={status}>{humanize(status)}</option>
                          ))}
                        </select>
                      )
                    },
                  },
                  {
                    key: 'organization',
                    label: 'Assigned Organization',
                    render: (value, row) => {
                      if (value && value !== '—' && value !== 'Unassigned') return value
                      const advised = data.adminOrganizations.filter(
                        (org) =>
                          (row.email && org.adviserEmail && org.adviserEmail.toLowerCase() === row.email.toLowerCase()) ||
                          (row.id && String(org.adviserUserId) === String(row.id))
                      )
                      if (advised.length > 0) {
                        return advised.map((o) => `${o.acronym || o.name} (Adviser)`).join(', ')
                      }
                      const activeMemberships = (data.studentMemberships || []).filter(
                        (m) =>
                          m.status === 'ACTIVE' &&
                          ((row.userId && String(m.studentId).toLowerCase() === String(row.userId).toLowerCase()) ||
                            (row.id && String(m.userId) === String(row.id)))
                      )
                      if (activeMemberships.length > 0) {
                        return activeMemberships
                          .map((m) => `${m.organizationName || m.organizationId} (${m.position || 'Officer'})`)
                          .join(', ')
                      }
                      return value || 'Global / Unassigned'
                    },
                  },
                  { key: 'lastActivity', label: 'Last Activity' },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (_, row) => (
                      <div className="admin-row-actions">
                        <Button onClick={() => setSelected(row)} size="sm" variant="secondary">View</Button>
                        <Button
                          onClick={() => {
                            setPasswordResetTarget({ user: row, requestId: null })
                            setNewPasswordInput('')
                          }}
                          size="sm"
                          variant="secondary"
                        >
                          Reset Password
                        </Button>
                      </div>
                    ),
                  },
                ]}
                rows={rows}
                useDataTable
              />
            </div>
          ) : (
            <EmptyState title="No matching user accounts" />
          )}
        </Card>

        <RecordModal item={selected} onClose={() => setSelected(null)} />

        <Modal
          onClose={() => {
            if (!corSubmitting) {
              setCorReviewTarget(null)
              setCorRejectionReason('')
            }
          }}
          open={Boolean(corReviewTarget)}
          size="lg"
          title={corReviewTarget ? `Verify Student COR — ${formatDisplayName(corReviewTarget)}` : 'Verify Student COR'}
        >
          {corReviewTarget && (
            <div style={{ display: 'grid', gap: '16px' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: '12px 18px',
                  padding: '14px 16px',
                  background: '#faf6f7',
                  border: '1px solid #ece1e4',
                  borderRadius: '12px',
                }}
              >
                {[
                  { label: 'Student Name', value: formatDisplayName(corReviewTarget) },
                  { label: 'WMSU Email', value: corReviewTarget.email, wrap: true },
                  { label: 'Student Number', value: corReviewTarget.studentId || corReviewTarget.userId, tabular: true },
                  {
                    label: 'Program & Year',
                    value: [corReviewTarget.programName || corReviewTarget.program, corReviewTarget.yearLevel].filter(Boolean).join(' · ') || '—',
                  },
                  {
                    label: 'Registration Status',
                    node: (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '2px' }}>
                        <Badge tone={corReviewTarget.status === 'PENDING' ? 'warning' : 'danger'}>{corReviewTarget.status}</Badge>
                        {corReviewTarget.rawRole === 'OFFICER' && <Badge tone="info">Officer</Badge>}
                      </div>
                    ),
                  },
                  { label: 'COR File', value: corReviewTarget.corFileName || '—', wrap: true },
                ].map((fact) => (
                  <div key={fact.label} style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        letterSpacing: '0.04em',
                        textTransform: 'uppercase',
                        color: '#7a6a71',
                        marginBottom: '3px',
                      }}
                    >
                      {fact.label}
                    </div>
                    {fact.node || (
                      <div
                        className={`${fact.wrap ? 'text-wrap-anywhere ' : ''}${fact.tabular ? 'tabular-nums' : ''}`.trim()}
                        style={{ fontSize: '14px', fontWeight: 600, color: '#24191e', lineHeight: 1.4 }}
                      >
                        {fact.value}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <CorDocumentPreview
                endpoint={`/api/users/${corReviewTarget.id}/cor`}
                fileName={corReviewTarget.corFileName || 'COR-document'}
                hasCor={Boolean(corReviewTarget.hasCor ?? true)}
                onDownloadError={(msg) => showToast(msg, 'error')}
                studentName={formatDisplayName(corReviewTarget)}
              />

              <label className="form-field" htmlFor="admin-cor-rejection-reason">
                <span>Rejection Reason (required if rejecting)</span>
                <textarea
                  className="input"
                  id="admin-cor-rejection-reason"
                  onChange={(event) => setCorRejectionReason(event.target.value)}
                  placeholder="Explain why the COR was rejected (e.g., blurry photo, wrong semester, mismatched student ID)..."
                  rows={3}
                  value={corRejectionReason}
                />
              </label>

              <div className="modal-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'flex-end' }}>
                <Button disabled={corSubmitting} onClick={() => setCorReviewTarget(null)} variant="secondary">
                  Close
                </Button>
                <Button
                  disabled={corSubmitting}
                  onClick={async () => {
                    if (!corRejectionReason.trim()) {
                      showToast('Enter a rejection reason before rejecting.', 'error')
                      return
                    }
                    setCorSubmitting(true)
                    const res = await data.verifyStudentRegistration(corReviewTarget.id, 'REJECT', corRejectionReason.trim())
                    setCorSubmitting(false)
                    if (!res?.ok) {
                      showToast(res?.error || 'Unable to reject registration.', 'error')
                      return
                    }
                    showToast(`Rejected registration for ${formatDisplayName(corReviewTarget)}.`, 'info')
                    setCorReviewTarget(null)
                    setCorRejectionReason('')
                  }}
                  variant="danger"
                >
                  Reject Registration
                </Button>
                <Button
                  disabled={corSubmitting}
                  loading={corSubmitting}
                  onClick={async () => {
                    setCorSubmitting(true)
                    const res = await data.verifyStudentRegistration(corReviewTarget.id, 'APPROVE')
                    setCorSubmitting(false)
                    if (!res?.ok) {
                      showToast(res?.error || 'Unable to approve registration.', 'error')
                      return
                    }
                    showToast(`Approved COR and activated account for ${formatDisplayName(corReviewTarget)}.`, 'success')
                    setCorReviewTarget(null)
                    setCorRejectionReason('')
                  }}
                  variant="primary"
                >
                  Approve Registration
                </Button>
              </div>
            </div>
          )}
        </Modal>

        <PrepareAdviserModal
          departments={data.academicDepartments}
          onClose={() => setShowPrepareAdviserModal(false)}
          onCreate={async (payload) => {
            const res = await data.createAdviserAccount(payload)
            if (res?.ok) {
              showToast(`Prepared Faculty Adviser account (${payload.email}).`, 'success')
            }
            return res
          }}
          open={showPrepareAdviserModal}
          organizations={data.adminOrganizations}
        />

        <Modal onClose={() => setUserChange(null)} open={Boolean(userChange)} size="sm" title="Confirm account change">
          {userChange && (
            <>
              <p>Apply this access change for <strong>{formatDisplayName(userChange.user)}</strong>?</p>
              <p>{Object.entries(userChange.changes).map(([key, value]) => `${key}: ${value}`).join(' · ')}</p>
              <div className="modal-actions">
                <Button onClick={() => setUserChange(null)} variant="secondary">Cancel</Button>
                <Button
                  onClick={async () => {
                    const result = await data.updateAdminUser(userChange.user.id, userChange.changes)
                    showToast(
                      result?.ok ? 'User account updated.' : result?.reason || 'Unable to update user.',
                      result?.ok ? 'success' : 'error'
                    )
                    if (result?.ok) setUserChange(null)
                  }}
                >
                  Confirm change
                </Button>
              </div>
            </>
          )}
        </Modal>

        <Modal
          onClose={() => {
            if (!resettingPassword) {
              setPasswordResetTarget(null)
              setNewPasswordInput('')
            }
          }}
          open={Boolean(passwordResetTarget)}
          size="sm"
          title="Reset User Password"
        >
          {passwordResetTarget && (
            <form
              className="admin-settings-form"
              onSubmit={async (event) => {
                event.preventDefault()
                if (newPasswordInput.trim().length < 6) {
                  showToast('Password must be at least 6 characters long.', 'error')
                  return
                }
                setResettingPassword(true)
                const res = await data.resetAdminUserPassword(
                  passwordResetTarget.user.id,
                  newPasswordInput.trim(),
                  passwordResetTarget.requestId
                )
                setResettingPassword(false)
                if (!res?.ok) {
                  showToast(res?.error || 'Unable to reset user password.', 'error')
                  return
                }
                showToast(res.message || 'User password updated in database.', 'success')
                setPasswordResetTarget(null)
                setNewPasswordInput('')
              }}
            >
              <p>
                Set a new password for <strong>{formatDisplayName(passwordResetTarget.user) || passwordResetTarget.user.email}</strong>{' '}
                ({passwordResetTarget.user.email}).
                {passwordResetTarget.requestId ? ` This also resolves ticket #PRR-${passwordResetTarget.requestId}.` : ''}
              </p>
              <label>
                <span>New Temporary Password (min. 6 chars)</span>
                <input
                  autoFocus
                  minLength={6}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Enter new password"
                  required
                  type="text"
                  value={newPasswordInput}
                />
              </label>
              <div className="modal-actions">
                <Button disabled={resettingPassword} onClick={() => setPasswordResetTarget(null)} type="button" variant="secondary">
                  Cancel
                </Button>
                <Button disabled={resettingPassword} type="submit" variant="primary">
                  {resettingPassword ? 'Updating…' : 'Save New Password'}
                </Button>
              </div>
            </form>
          )}
        </Modal>
      </div>
    )
  }

  if (pathname.endsWith('/organizations')) {
    const filteredAdminOrgs = data.adminOrganizations.filter((item) => {
      if (membershipTypeFilter !== 'All' && (item.membershipType || 'WIDE') !== membershipTypeFilter) {
        return false
      }
      return matches(item, ['name', 'acronym', 'category', 'adviser', 'status', 'membershipType'])
    })
    return (
      <div className="admin-page">
        <PageHeader
          breadcrumbs={[
            { label: 'Admin Dashboard', to: '/admin/dashboard' },
            { label: 'Organizations' },
          ]}
          description="Global oversight of accreditation, organization membership types (Wide, Private, Officer-Only), prepared advisers, and institutional standing."
          title="Organizations"
        />
        <FilterBar search={search} setSearch={setSearch}>
          <FilterSelect
            label="Status"
            onChange={setStatusFilter}
            options={['All', 'ACTIVE', 'PENDING', 'INACTIVE', 'SUSPENDED']}
            value={statusFilter}
          />
          <FilterSelect
            label="Org Type"
            onChange={setMembershipTypeFilter}
            options={[
              { value: 'All', label: 'All Types' },
              ...ORGANIZATION_MEMBERSHIP_TYPES.map((t) => ({ value: t.code, label: t.label })),
            ]}
            value={membershipTypeFilter}
          />
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <Button onClick={() => setShowPrepareAdviserModal(true)} variant="secondary">
              <Icon name="shield" size={14} /> Prepare Adviser
            </Button>
            <Button onClick={() => setShowCreateOrgModal(true)} variant="primary">
              <Icon name="plus" size={14} /> Add Organization
            </Button>
          </div>
        </FilterBar>
        <Card className="admin-section-card">
          {filteredAdminOrgs.length ? (
            <Table
              columns={[
                { key: 'name', label: 'Organization' },
                { key: 'acronym', label: 'Acronym' },
                { key: 'category', label: 'Category' },
                {
                  key: 'membershipType',
                  label: 'Org Type',
                  render: (value, item) => {
                    const meta = getMembershipTypeMeta(value)
                    return (
                      <div style={{ display: 'grid', gap: '2px' }}>
                        <Badge tone={meta.tone}>{meta.shortLabel}</Badge>
                        {meta.code === 'PRIVATE' && (
                          <small style={{ fontSize: '11px', color: '#6b5f66' }}>
                            {getPrivateAccessModeMeta(item.privateAccessMode).shortLabel}
                          </small>
                        )}
                      </div>
                    )
                  },
                },
                { key: 'adviser', label: 'Prepared Adviser' },
                {
                  key: 'memberCount',
                  label: 'Members',
                  render: (_, item) => (
                    <span>
                      <strong>{item.memberCount ?? 0}</strong>{' '}
                      <small style={{ color: '#6b5f66' }}>({item.activeOfficersCount ?? item.officers?.length ?? 0} officers)</small>
                    </span>
                  ),
                },
                { key: 'status', label: 'Status', render: (value) => <Status value={value} /> },
                { key: 'accreditationStatus', label: 'Accreditation', render: (value) => <Status value={value} /> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (_, item) => (
                    <div className="admin-row-actions">
                      <Button onClick={() => setSelected(item)} variant="secondary">View</Button>
                      <Button onClick={() => setOrganizationEdit(item)} variant="secondary">Edit</Button>
                      <Button
                        onClick={() => {
                          setTarget(item)
                          setReason('')
                        }}
                        variant={item.status === 'SUSPENDED' ? 'secondary' : 'danger'}
                      >
                        {item.status === 'SUSPENDED' ? 'Reactivate' : 'Suspend'}
                      </Button>
                    </div>
                  ),
                },
              ]}
              rows={filteredAdminOrgs}
              useDataTable
            />
          ) : (
            <EmptyState title="No organizations found" />
          )}
        </Card>

        <Modal
          onClose={() => setTarget(null)}
          open={Boolean(target)}
          size="sm"
          title={target?.status === 'SUSPENDED' ? 'Reactivate organization' : 'Suspend organization'}
          tone={target?.status === 'SUSPENDED' ? 'success' : 'danger'}
        >
          {target && (
            <>
              <p>
                Change <strong>{target.name}</strong> status?
              </p>
              {target.status !== 'SUSPENDED' && (
                <label className="admin-modal-label">
                  Reason for suspension
                  <textarea onChange={(event) => setReason(event.target.value)} value={reason} />
                </label>
              )}
              <div className="modal-actions">
                <Button onClick={() => setTarget(null)} variant="secondary">Cancel</Button>
                <Button
                  onClick={async () => {
                    const next = target?.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED'
                    const ok = target && (await data.updateAdminOrganizationStatus(target.id, next, reason))
                    if (ok) {
                      showToast(`Organization ${next.toLowerCase()}.`, 'success')
                      setTarget(null)
                    } else {
                      showToast('Unable to update organization status.', 'error')
                    }
                  }}
                >
                  Confirm
                </Button>
              </div>
            </>
          )}
        </Modal>

        <OrganizationEditModal
          advisers={data.advisers}
          categories={data.adminSettings?.organizationCategories ?? adminDefaultSettings.organizationCategories}
          colleges={data.academicColleges}
          departments={data.academicDepartments}
          key={organizationEdit?.id ?? 'closed'}
          onClose={() => setOrganizationEdit(null)}
          onSave={async (changes) => {
            if (!changes?.name?.trim()) {
              showToast('Organization name is required before saving.', 'error')
              return
            }
            if (changes.scope === 'COLLEGE' && !changes.collegeId) {
              showToast('Please select a college for a College-scoped organization.', 'error')
              return
            }
            if (changes.scope === 'DEPARTMENT' && (!changes.collegeId || !changes.departmentId)) {
              showToast('Please select both a college and department for a Department-scoped organization.', 'error')
              return
            }
            if (
              changes.minYearLevel &&
              changes.maxYearLevel &&
              Number(changes.minYearLevel) > Number(changes.maxYearLevel)
            ) {
              showToast('Minimum year level cannot exceed maximum year level.', 'error')
              return
            }
            if (
              changes.membershipType === 'PRIVATE' &&
              changes.privateAccessMode === 'ACCESS_CODE' &&
              String(changes.privateAccessCode || '').trim().length < 4
            ) {
              showToast('Private organizations using Access Code mode require a code of at least 4 characters.', 'error')
              return
            }
            const ok = organizationEdit && (await data.updateAdminOrganization(organizationEdit.id, changes))
            if (ok) {
              showToast('Organization details updated.', 'success')
              setOrganizationEdit(null)
            } else {
              showToast('Failed to update organization details.', 'error')
            }
          }}
          organization={organizationEdit}
        />

        <OrganizationCreateModal
          advisers={data.advisers}
          categories={data.adminSettings?.organizationCategories ?? adminDefaultSettings.organizationCategories}
          colleges={data.academicColleges}
          departments={data.academicDepartments}
          onClose={() => setShowCreateOrgModal(false)}
          onCreate={async (newOrg) => {
            const res = await data.createAdminOrganization(newOrg)
            if (res?.ok) {
              showToast('Organization created successfully.', 'success')
              setShowCreateOrgModal(false)
            }
            return res
          }}
          open={showCreateOrgModal}
        />

        <PrepareAdviserModal
          departments={data.academicDepartments}
          onClose={() => setShowPrepareAdviserModal(false)}
          onCreate={async (payload) => {
            const res = await data.createAdviserAccount(payload)
            if (res?.ok) {
              showToast(`Prepared Faculty Adviser account (${payload.email}).`, 'success')
            }
            return res
          }}
          open={showPrepareAdviserModal}
          organizations={data.adminOrganizations}
        />

        <RecordModal item={selected} onClose={() => setSelected(null)} />
      </div>
    )
  }

  if (pathname.endsWith('/organization-applications')) {
    return (
      <div className="admin-page">
        <PageHeader
          breadcrumbs={[
            { label: 'Admin Dashboard', to: '/admin/dashboard' },
            { label: 'Organization Applications' },
          ]}
          description="Review recognition submissions and accreditation documents."
          title="Organization Applications"
        />
        <FilterBar search={search} setSearch={setSearch}>
          <FilterSelect
            label="Status"
            onChange={setStatusFilter}
            options={['All', 'PENDING', 'APPROVED', 'RETURNED', 'REJECTED']}
            value={statusFilter}
          />
        </FilterBar>
        <Card className="admin-section-card">
          {filteredApplications.length ? (
            <Table
              columns={[
                { key: 'name', label: 'Organization' },
                { key: 'acronym', label: 'Acronym' },
                { key: 'submittedBy', label: 'Submitted by' },
                { key: 'submittedDate', label: 'Date submitted' },
                { key: 'status', label: 'Status', render: (value) => <Status value={value} /> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (_, item) => (
                    <div className="admin-row-actions">
                      <Button onClick={() => setSelected({ ...item, title: item.name })} variant="secondary">View</Button>
                      <Button onClick={() => setSelected({ ...item, title: item.name, __application: true })}>Review</Button>
                    </div>
                  ),
                },
              ]}
              rows={filteredApplications}
              useDataTable
            />
          ) : (
            <EmptyState title="No applications found" />
          )}
        </Card>
        <RecordModal
          canDecide={Boolean(selected?.__application)}
          decisionLabels={{
            APPROVED: 'Approve accreditation',
            RETURNED: 'Return for revision',
            REJECTED: 'Reject application',
          }}
          item={selected}
          onClose={() => setSelected(null)}
          onDecision={(decision, comment) => decideApplication(selected, decision, comment)}
        />
      </div>
    )
  }

  if (pathname.endsWith('/events')) {
    const rows = orgEvents.filter((item) =>
      matches(item, ['title', 'organizationName', 'status', 'category', 'complianceFileName'])
    )
    return (
      <div className="admin-page">
        <PageHeader
          breadcrumbs={[
            { label: 'Admin Dashboard', to: '/admin/dashboard' },
            { label: 'Campus Events' },
          ]}
          description="Global Admin access over all campus events, compliance files, participant caps, and publication."
          title="Campus Events"
        />
        <FilterBar search={search} setSearch={setSearch}>
          <FilterSelect
            label="Status"
            onChange={setStatusFilter}
            options={[
              'All',
              'DRAFT',
              'SUBMITTED',
              'APPROVED',
              'PUBLISHED',
              'COMPLETED',
              'CANCELLED',
            ]}
            value={statusFilter}
          />
        </FilterBar>
        <Card className="admin-section-card">
          {rows.length ? (
            <Table
              columns={[
                { key: 'title', label: 'Event' },
                { key: 'organizationName', label: 'Organization' },
                { key: 'date', label: 'Date' },
                {
                  key: 'complianceFileName',
                  label: 'Compliance Document',
                  render: (val, row) => val || row.supportingDocuments?.[0] || '—',
                },
                {
                  key: 'capacity',
                  label: 'Participants',
                  render: (val, row) => `${row.registrations ?? row.registeredCount ?? 0} / ${val ?? 'No limit'}`,
                },
                { key: 'status', label: 'Status', render: (value) => <Status value={value} /> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (_, item) => (
                    <div className="admin-row-actions">
                      <Button onClick={() => setSelected(item)} variant="secondary">View</Button>
                      {!['PUBLISHED', 'COMPLETED', 'ARCHIVED'].includes(item.status) && (
                        <Button onClick={() => setSelected({ ...item, __event: true })}>Review</Button>
                      )}
                      {item.status === 'APPROVED' && (
                        <Button onClick={() => setPublishTarget(item)} variant="primary">Publish</Button>
                      )}
                    </div>
                  ),
                },
              ]}
              rows={rows}
              useDataTable
            />
          ) : (
            <EmptyState title="No campus events found" />
          )}
        </Card>
        <RecordModal
          canDecide={Boolean(selected?.__event)}
          decisionLabels={{
            APPROVED: 'Approve event',
            RETURNED: 'Return for revision',
            REJECTED: 'Reject proposal',
          }}
          item={selected}
          onClose={() => setSelected(null)}
          onDecision={(decision, comment) => decideEvent(selected, decision, comment)}
        />
        <ConfirmDialog
          confirmLabel="Publish event"
          message={`Publish "${publishTarget?.title ?? 'this event'}" to the public UNIDOS directory?`}
          onCancel={() => setPublishTarget(null)}
          onConfirm={async () => {
            const ok = await data.publishAdminEvent(publishTarget.id)
            setPublishTarget(null)
            showToast(
              ok ? 'Event published to the campus directory.' : 'Event cannot be published yet.',
              ok ? 'success' : 'error'
            )
          }}
          open={Boolean(publishTarget)}
          title="Publish event"
          tone="success"
        />
      </div>
    )
  }

  if (pathname.endsWith('/approvals')) {
    const approvals = [
      ...data.organizationApplications.map((item) => ({
        ...item,
        title: item.name,
        type: 'Organization application',
        entityKind: 'application',
        canReview: item.status !== 'APPROVED',
      })),
      ...adviserChangeRequests,
      ...orgDeactivationRequests,
      ...orgEvents
        .filter((item) => item.status !== 'DRAFT')
        .map((item) => ({
          ...item,
          type: 'Event proposal',
          entityKind: 'event',
          canReview: !['PUBLISHED', 'COMPLETED', 'ARCHIVED'].includes(item.status),
        })),
      ...data.adviserDocuments.map((item) => ({
        ...item,
        title: item.title,
        type: 'Document review',
        entityKind: 'document',
        canReview: true,
      })),
    ].filter((item) => matches(item, ['title', 'name', 'organizationName', 'type', 'status', 'complianceFileName']))

    return (
      <div className="admin-page">
        <PageHeader
          breadcrumbs={[
            { label: 'Admin Dashboard', to: '/admin/dashboard' },
            { label: 'Approval Center' },
          ]}
          description="Global approval queue for cross-campus organization applications, adviser change requests, event proposals, and compliance documents."
          title="Approval Center"
        />
        {(() => {
          const pendingCorList = (data.adminUsers || []).filter(
            (u) => ['STUDENT', 'OFFICER'].includes(u.rawRole) && u.status === 'PENDING'
          )
          if (pendingCorList.length === 0) return null
          return (
            <Card className="admin-section-card" style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '16px' }}>
                    Pending Student &amp; Officer COR Verifications ({pendingCorList.length})
                  </h2>
                  <p style={{ margin: '2px 0 0', fontSize: '13px', color: 'var(--muted)' }}>
                    {pendingCorList.slice(0, 3).map((u) => formatDisplayName(u)).join(', ')}
                    {pendingCorList.length > 3 ? ` and ${pendingCorList.length - 3} more` : ''} waiting for COR approval.
                  </p>
                </div>
                <Link className="button button-primary button-sm" to="/admin/users">
                  Review in Users &amp; Advisers
                </Link>
              </div>
            </Card>
          )
        })()}
        <FilterBar search={search} setSearch={setSearch}>
          <label className="admin-filter-field">
            <span>Status</span>
            <select
              aria-label="Filter approvals by status"
              onChange={(event) => setStatusFilter(event.target.value)}
              value={statusFilter}
            >
              {['All', 'PENDING', 'SUBMITTED', 'APPROVED', 'RETURNED', 'REJECTED'].map((value) => (
                <option key={value} value={value}>
                  {value === 'All' ? value : value.replace('_', ' ')}
                </option>
              ))}
            </select>
          </label>
        </FilterBar>
        <Card className="admin-section-card">
          {approvals.length ? (
            <Table
              columns={[
                { key: 'title', label: 'Request' },
                { key: 'type', label: 'Type' },
                { key: 'organizationName', label: 'Organization', render: (value, row) => value ?? row.name },
                {
                  key: 'submittedBy',
                  label: 'Submitted by',
                  render: (value, row) => value ?? row.submittedBy ?? 'Organization officer',
                },
                { key: 'status', label: 'Status', render: (value) => <Status value={value} /> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (_, item) => (
                    <div className="admin-row-actions">
                      <Button onClick={() => setSelected(item)} variant="secondary">View</Button>
                      {item.canReview && (
                        <Button onClick={() => setSelected({ ...item, __approval: item.entityKind })}>Review</Button>
                      )}
                    </div>
                  ),
                },
              ]}
              getRowKey={(row, idx) => `${row.entityKind || row.type}-${row.id ?? idx}`}
              rows={approvals}
              useDataTable
            />
          ) : (
            <EmptyState title="No approvals found" />
          )}
        </Card>
        <RecordModal
          allowedDecisions={
            ['adviser_change', 'org_request', 'document'].includes(selected?.__approval)
              ? ['APPROVED', 'REJECTED']
              : decisionOptions
          }
          canDecide={Boolean(selected?.__approval)}
          decisionLabels={{
            APPROVED: 'Approve',
            RETURNED: 'Return for revision',
            REJECTED: 'Reject',
          }}
          item={selected}
          onClose={() => setSelected(null)}
          onDecision={(decision, comment) =>
            selected?.__approval === 'application'
              ? decideApplication(selected, decision, comment)
              : selected?.__approval === 'adviser_change'
                ? decideAdviserChange(selected, decision, comment)
                : selected?.__approval === 'org_request'
                  ? decideOrgRequest(selected, decision, comment)
                  : selected?.__approval === 'event'
                    ? decideEvent(selected, decision, comment)
                    : selected?.__approval === 'document'
                      ? decideDocument(selected, decision, comment)
                      : false
          }
        />
      </div>
    )
  }

  if (pathname.endsWith('/documents')) {
    const rows = data.adviserDocuments.filter((item) =>
      matches(item, ['title', 'organizationName', 'type', 'status'])
    )
    return (
      <div className="admin-page">
        <PageHeader
          breadcrumbs={[
            { label: 'Admin Dashboard', to: '/admin/dashboard' },
            { label: 'Documents' },
          ]}
          description="Global Admin review access across all organization compliance documents and reports."
          title="Documents"
        />
        <FilterBar search={search} setSearch={setSearch}>
          <label className="admin-filter-field">
            <span>Status</span>
            <select
              aria-label="Filter document status"
              onChange={(event) => setStatusFilter(event.target.value)}
              value={statusFilter}
            >
              <option>All</option>
              {['PENDING', 'APPROVED', 'REJECTED'].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        </FilterBar>
        <Card className="admin-section-card">
          {rows.length ? (
            <Table
              columns={[
                { key: 'title', label: 'Document' },
                { key: 'type', label: 'Type' },
                { key: 'organizationName', label: 'Organization' },
                { key: 'submittedDate', label: 'Submitted' },
                { key: 'status', label: 'Status', render: (value) => <Status value={value} /> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (_, item) => (
                    <div className="admin-row-actions">
                      <Button onClick={() => setSelected(item)} variant="secondary">View</Button>
                      <Button onClick={() => setSelected({ ...item, __document: true })}>Review</Button>
                    </div>
                  ),
                },
              ]}
              rows={rows}
              useDataTable
            />
          ) : (
            <EmptyState description="Submitted compliance documents across campus will appear here." title="No documents found" />
          )}
        </Card>
        <RecordModal
          allowedDecisions={['APPROVED', 'REJECTED']}
          canDecide={Boolean(selected?.__document)}
          item={selected}
          onClose={() => setSelected(null)}
          onDecision={(decision, comment) => decideDocument(selected, decision, comment)}
        />
      </div>
    )
  }

  if (pathname.endsWith('/reports')) {
    const organizationById = (id) =>
      data.adminOrganizations.find((organization) => String(organization.id) === String(id))
    const activeOfficersCount = (data.officerMembers || []).filter((m) => m.status === 'ACTIVE').length
    const uniqueParticipantsCount = new Set(
      (data.studentRegistrations || [])
        .filter((r) => r.status !== 'CANCELLED')
        .map((r) => r.studentId)
        .filter(Boolean)
    ).size

    const allReportRows = [
      ...data.adminOrganizations.map((item) => ({
        type: 'Organization',
        name: item.name,
        status: item.status,
        count: item.memberCount ?? 0,
        organizationId: item.id,
        category: item.category,
        college: item.college,
      })),
      ...orgEvents.map((item) => ({
        type: 'Event',
        name: item.title,
        status: item.status,
        count: item.registrations ?? item.registeredCount ?? 0,
        organizationId: item.organizationId,
        category: organizationById(item.organizationId)?.category,
        college: organizationById(item.organizationId)?.college,
        eventCategory: item.category,
      })),
      ...data.adviserReports.map((item) => ({
        type: 'Accomplishment report',
        name: item.eventTitle,
        status: item.status,
        count: item.attendance ?? 0,
        organizationId: item.organizationId,
        category: organizationById(item.organizationId)?.category,
        college: organizationById(item.organizationId)?.college,
      })),
    ]
    const reportRows = allReportRows.filter(
      (item) =>
        matches(item, ['type', 'name', 'status']) &&
        (reportFilters.category === 'All Categories' || item.category === reportFilters.category) &&
        (reportFilters.college === 'All Colleges' || item.college === reportFilters.college) &&
        (reportFilters.eventType === 'All Event Types' || item.eventCategory === reportFilters.eventType)
    )

    return (
      <div className="admin-page">
        <PageHeader
          actions={
            <div className="admin-analytics-toolbar">
              <Button
                onClick={() => {
                  if (!reportRows.length) {
                    showToast('There is no report data to export.', 'error')
                    return
                  }
                  const exportRows = reportRows.map((row) => ({
                    'Record Type': row.type,
                    Name: row.name,
                    Status: row.status,
                    'Officers / Registrations': row.count,
                    Category: row.category || '—',
                    College: row.college || '—',
                  }))
                  setExportPreview({
                    format: 'csv',
                    baseFilename: 'unidos-campus-report',
                    title: 'Campus Report Export Preview',
                    rows: exportRows,
                  })
                }}
                variant="secondary"
              >
                <Icon name="download" size={14} /> Download CSV
              </Button>
              <Button
                onClick={() => {
                  if (!reportRows.length) {
                    showToast('There is no report data to export.', 'error')
                    return
                  }
                  const exportRows = reportRows.map((row) => ({
                    'Record Type': row.type,
                    Name: row.name,
                    Status: row.status,
                    'Officers / Registrations': row.count,
                    Category: row.category || '—',
                    College: row.college || '—',
                  }))
                  setExportPreview({
                    format: 'excel',
                    baseFilename: 'unidos-campus-report',
                    title: 'Campus Report Export Preview',
                    rows: exportRows,
                  })
                }}
                variant="primary"
              >
                <Icon name="download" size={14} /> Download Excel
              </Button>
            </div>
          }
          breadcrumbs={[
            { label: 'Admin Dashboard', to: '/admin/dashboard' },
            { label: 'Reports' },
          ]}
          description="Export institutional records for administrative compliance review."
          title="Reports"
        >
          <div className="admin-metrics-grid">
            <Metric
              label="Total Accredited Organizations"
              value={data.adminOrganizations.filter((o) => o.status === 'ACTIVE').length}
            />
            <Metric label="Active Organization Officers" value={activeOfficersCount} />
            <Metric label="Total Events Recorded" value={orgEvents.length} />
            <Metric label="Unique Event Participants" value={uniqueParticipantsCount} />
          </div>
        </PageHeader>

        <FilterBar className="admin-reports-filter-bar" search={search} setSearch={setSearch}>
          <label className="admin-filter-field">
            <span>Status</span>
            <select
              aria-label="Filter report status"
              onChange={(event) => setStatusFilter(event.target.value)}
              value={statusFilter}
            >
              <option>All</option>
              {[...new Set(allReportRows.map((row) => row.status).filter(Boolean))].map((value) => (
                <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>
              ))}
            </select>
          </label>
          <label className="admin-filter-field">
            <span>Academic Year</span>
            <select
              aria-label="Active academic year"
              disabled
              title="Active academic year configured in System Settings"
            >
              <option>{data.adminSettings.academicYear}</option>
            </select>
          </label>
          <label className="admin-filter-field">
            <span>Semester</span>
            <select
              aria-label="Active semester"
              disabled
              title="Active semester configured in System Settings"
            >
              <option>{data.adminSettings.semester}</option>
            </select>
          </label>
          <div className="admin-filter-field">
            <span>College</span>
            <SearchableSelect
              allowClear
              ariaLabel="Filter college"
              emptyOptionLabel="All Colleges"
              emptyOptionValue="All Colleges"
              onChange={(nextVal) => setReportFilters((current) => ({ ...current, college: nextVal || 'All Colleges' }))}
              options={['All Colleges', ...new Set((data.academicColleges || []).map((col) => col.name))]}
              placeholder="Search college…"
              value={reportFilters.college}
            />
          </div>
          <div className="admin-filter-field">
            <span>Category</span>
            <SearchableSelect
              allowClear
              ariaLabel="Filter organization category"
              emptyOptionLabel="All Categories"
              emptyOptionValue="All Categories"
              onChange={(nextVal) => setReportFilters((current) => ({ ...current, category: nextVal || 'All Categories' }))}
              options={['All Categories', ...new Set(data.adminOrganizations.map((organization) => organization.category).filter(Boolean))]}
              placeholder="Search category…"
              value={reportFilters.category}
            />
          </div>
          <label className="admin-filter-field">
            <span>Event Type</span>
            <select
              aria-label="Filter event type"
              onChange={(event) => setReportFilters((current) => ({ ...current, eventType: event.target.value }))}
              value={reportFilters.eventType}
            >
              {['All Event Types', ...new Set(orgEvents.map((event) => event.category).filter(Boolean))].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        </FilterBar>

        <Card className="admin-section-card">
          {reportRows.length ? (
            <Table
              columns={[
                { key: 'type', label: 'Record type' },
                { key: 'name', label: 'Name' },
                { key: 'status', label: 'Status', render: (value) => <Status value={value} /> },
                { key: 'count', label: 'Officers / registrations' },
              ]}
              getRowKey={(row, idx) => `${row.type}-${row.organizationId ?? ''}-${row.name}-${idx}`}
              rows={reportRows}
              useDataTable
            />
          ) : (
            <EmptyState title="No report records" />
          )}
        </Card>
        <ExportPreviewModal
          baseFilename={exportPreview?.baseFilename || 'unidos-campus-report'}
          format={exportPreview?.format || 'csv'}
          onClose={() => setExportPreview(null)}
          onDownloaded={({ ok, format }) => {
            showToast(
              ok
                ? format === 'excel'
                  ? 'Excel-compatible report downloaded.'
                  : 'CSV report downloaded.'
                : 'There is no report data to export.',
              ok ? 'success' : 'error'
            )
          }}
          onFormatChange={(nextFormat) =>
            setExportPreview((prev) => (prev ? { ...prev, format: nextFormat } : prev))
          }
          open={Boolean(exportPreview)}
          rows={exportPreview?.rows || []}
          title={exportPreview?.title || 'Campus Report Export Preview'}
        />
      </div>
    )
  }

  if (pathname.endsWith('/analytics')) {
    const orgTotal = data.adminOrganizations.length
    const activeOrgsCount = data.adminOrganizations.filter((item) => item.status === 'ACTIVE').length
    const approvedOrPublishedEvents = orgEvents.filter((item) =>
      ['APPROVED', 'PUBLISHED', 'ONGOING', 'COMPLETED'].includes(item.status)
    )
    const activeOfficersCount = (data.officerMembers || []).filter((m) => m.status === 'ACTIVE').length
    const validRegistrations = (data.studentRegistrations || []).filter((r) => r.status !== 'CANCELLED')
    const attendedRegistrations = validRegistrations.filter(
      (r) => r.attendanceStatus === 'ATTENDED' || r.status === 'ATTENDED' || r.status === 'COMPLETED'
    )
    const uniqueParticipantsCount = new Set(validRegistrations.map((r) => r.studentId).filter(Boolean)).size
    const turnoutPercent = validRegistrations.length
      ? Math.round((attendedRegistrations.length / validRegistrations.length) * 100)
      : 0

    const selectedMonthObj =
      analyticsMonthInterval === 'ALL_12M'
        ? null
        : monthIntervals.find((i) => i.key === analyticsMonthInterval) || null

    const isDateInSelectedMonth = (rawDate) => {
      if (!selectedMonthObj) return true
      const parsed = parseRecordDate(rawDate)
      return Boolean(parsed && parsed >= selectedMonthObj.startDate && parsed <= selectedMonthObj.endDate)
    }

    const periodEvents = orgEvents.filter((e) =>
      isDateInSelectedMonth(e.startDatetime || e.date || e.submittedDate || e.createdAt)
    )
    const periodAttended = attendedRegistrations.filter((r) =>
      isDateInSelectedMonth(r.checkInDate || r.registrationDate)
    )
    const periodRegistrations = validRegistrations.filter((r) =>
      isDateInSelectedMonth(r.registrationDate || r.checkInDate)
    )
    const periodTurnoutPercent = periodRegistrations.length
      ? Math.round((periodAttended.length / periodRegistrations.length) * 100)
      : 0

    const stats = [
      {
        label: 'Active organizations',
        value: activeOrgsCount,
        detail: `of ${orgTotal} recognized campus orgs`,
      },
      {
        label: selectedMonthObj ? `Events (${selectedMonthObj.shortLabel})` : 'Approved & published events',
        value: selectedMonthObj ? periodEvents.length : approvedOrPublishedEvents.length,
        detail: selectedMonthObj
          ? `all proposals in ${selectedMonthObj.shortLabel} (${orgEvents.length} total)`
          : `of ${orgEvents.length} total proposals`,
      },
      {
        label: 'Active organization officers',
        value: activeOfficersCount,
        detail: `${(data.advisers || []).length} prepared faculty advisers`,
      },
      {
        label: selectedMonthObj ? `Verified check-ins (${selectedMonthObj.shortLabel})` : 'Verified event turnout',
        value: selectedMonthObj ? periodAttended.length : `${turnoutPercent}%`,
        detail: selectedMonthObj
          ? `${periodRegistrations.length} registrations in interval`
          : `${attendedRegistrations.length} check-ins · ${uniqueParticipantsCount} unique participants`,
      },
    ]

    const orgById = new Map(data.adminOrganizations.map((org) => [String(org.id), org]))
    const categories = [...new Set(data.adminOrganizations.map((organization) => organization.category).filter(Boolean))]

    const standingStatuses = ['ACTIVE', 'PENDING', 'INACTIVE', 'SUSPENDED'].filter(
      (st) => st !== 'PENDING' || data.adminOrganizations.some((o) => o.status === 'PENDING')
    )
    const organizationStanding = standingStatuses.map((status) => ({
      label: status,
      value: data.adminOrganizations.filter((organization) => organization.status === status).length,
    }))

    const categoryRows = categories.map((cat) => {
      if (!selectedMonthObj) {
        return {
          label: cat,
          value: data.adminOrganizations.filter((org) => org.category === cat).length,
        }
      }
      const activeOrgIdsInMonth = new Set()
      periodEvents.forEach((ev) => {
        const parentOrg = orgById.get(String(ev.organizationId))
        if (parentOrg && parentOrg.category === cat) {
          activeOrgIdsInMonth.add(String(parentOrg.id))
        }
      })
      ;(data.officerAnnouncements || []).forEach((ann) => {
        if (isDateInSelectedMonth(ann.datePosted || ann.date)) {
          const parentOrg = orgById.get(String(ann.organizationId))
          if (parentOrg && parentOrg.category === cat) {
            activeOrgIdsInMonth.add(String(parentOrg.id))
          }
        }
      })
      return { label: cat, value: activeOrgIdsInMonth.size }
    })

    const chartTimeline = buildChartSlotsForInterval(analyticsMonthInterval, monthIntervals)

    const eventsCounts = {}
    orgEvents.forEach((event) => {
      const slotKey = findSlotForDate(
        event.startDatetime || event.date || event.submittedDate || event.createdAt,
        chartTimeline.slots
      )
      if (slotKey) {
        eventsCounts[slotKey] = (eventsCounts[slotKey] || 0) + 1
      }
    })
    const eventsChartData = chartTimeline.slots.map((slot) => ({
      label: slot.label,
      value: eventsCounts[slot.key] || 0,
    }))

    const attendanceCounts = {}
    attendedRegistrations.forEach((reg) => {
      const slotKey = findSlotForDate(
        reg.checkInDate || reg.registrationDate,
        chartTimeline.slots
      )
      if (slotKey) {
        attendanceCounts[slotKey] = (attendanceCounts[slotKey] || 0) + 1
      }
    })
    const attendanceTrends = chartTimeline.slots.map((slot) => ({
      label: slot.label,
      value: attendanceCounts[slot.key] || 0,
    }))

    const officerOnboardingCounts = {}
    ;(data.officerMembers || []).forEach((member) => {
      const slotKey = findSlotForDate(
        member.joinedDate || member.approvedDate || member.dateJoined,
        chartTimeline.slots
      )
      if (slotKey) {
        officerOnboardingCounts[slotKey] = (officerOnboardingCounts[slotKey] || 0) + 1
      }
    })
    const membershipTrends = chartTimeline.slots.map((slot) => ({
      label: slot.label,
      value: officerOnboardingCounts[slot.key] || 0,
    }))

    const buildAnalyticsExportRows = () => {
      const periodLabel = selectedMonthObj ? selectedMonthObj.label : 'Last 12 Months (1-Month Intervals)'
      const rows = [
        {
          Section: 'KPI Summary',
          Interval: periodLabel,
          Metric_or_Entity: 'Active Organizations',
          Category_or_Status: 'ACTIVE',
          Value: activeOrgsCount,
          Total_or_Capacity: orgTotal,
          Notes: `${orgTotal ? Math.round((activeOrgsCount / orgTotal) * 100) : 0}% active standing`,
        },
        {
          Section: 'KPI Summary',
          Interval: periodLabel,
          Metric_or_Entity: 'Campus Events',
          Category_or_Status: selectedMonthObj ? 'ALL STATUSES' : 'APPROVED / PUBLISHED',
          Value: selectedMonthObj ? periodEvents.length : approvedOrPublishedEvents.length,
          Total_or_Capacity: orgEvents.length,
          Notes: selectedMonthObj
            ? `All event proposals scheduled or submitted in ${selectedMonthObj.shortLabel}`
            : 'Approved & published events out of deduplicated proposals',
        },
        {
          Section: 'KPI Summary',
          Interval: periodLabel,
          Metric_or_Entity: 'Active Organization Officers',
          Category_or_Status: 'ACTIVE',
          Value: activeOfficersCount,
          Total_or_Capacity: (data.officerMembers || []).length,
          Notes: `${(data.advisers || []).length} prepared faculty advisers`,
        },
        {
          Section: 'KPI Summary',
          Interval: periodLabel,
          Metric_or_Entity: 'Verified Attendance Check-Ins',
          Category_or_Status: 'ATTENDED',
          Value: selectedMonthObj ? periodAttended.length : attendedRegistrations.length,
          Total_or_Capacity: selectedMonthObj ? periodRegistrations.length : validRegistrations.length,
          Notes: selectedMonthObj
            ? `${periodTurnoutPercent}% verified turnout in ${selectedMonthObj.shortLabel} (${periodRegistrations.length} registrations)`
            : `${turnoutPercent}% overall verified turnout (${uniqueParticipantsCount} unique participants)`,
        },
      ]

      chartTimeline.slots.forEach((slot, idx) => {
        rows.push({
          Section: 'Interval Trend',
          Interval: slot.label,
          Metric_or_Entity: 'Events / Check-Ins / Officer Onboarding',
          Category_or_Status: selectedMonthObj ? 'Weekly Slice (1-Month Window)' : '1-Month Interval',
          Value: eventsChartData[idx]?.value ?? 0,
          Total_or_Capacity: attendanceTrends[idx]?.value ?? 0,
          Notes: `Events: ${eventsChartData[idx]?.value ?? 0} | Verified Check-Ins: ${attendanceTrends[idx]?.value ?? 0} | Officers Onboarded: ${membershipTrends[idx]?.value ?? 0}`,
        })
      })

      categoryRows.forEach((cat) => {
        rows.push({
          Section: 'Category Distribution',
          Interval: periodLabel,
          Metric_or_Entity: cat.label,
          Category_or_Status: 'Organization Category',
          Value: cat.value,
          Total_or_Capacity: orgTotal,
          Notes: selectedMonthObj ? 'Organizations active during selected 1-month interval' : 'Recognized organizations in category',
        })
      })

      data.adminOrganizations.forEach((org) => {
        rows.push({
          Section: 'Organization Roster',
          Interval: periodLabel,
          Metric_or_Entity: `${org.acronym ? `${org.acronym} — ` : ''}${org.name}`,
          Category_or_Status: org.status,
          Value: org.memberCount ?? 0,
          Total_or_Capacity: org.accreditationStatus || 'ACCREDITED',
          Notes: `Category: ${org.category || '—'} | Adviser: ${org.adviser || 'Prepared'}`,
        })
      })

      return rows
    }

    const exportSlug = selectedMonthObj ? selectedMonthObj.key : 'last-12-months'

    const openAnalyticsExportPreview = async (format) => {
      const rows = buildAnalyticsExportRows()
      if (!rows.length) {
        showToast('No analytics rows to export.', 'error')
        return
      }

      const charts = []
      const categoryChartUrl = await buildHorizontalBarsPngDataUrl(categoryRows)
      if (categoryChartUrl) {
        const sortedCats = [...categoryRows].sort((a, b) => (b.value || 0) - (a.value || 0))
        const totalCatOrgs = sortedCats.reduce((sum, r) => sum + (r.value || 0), 0)
        charts.push({
          title: selectedMonthObj
            ? `Active categories (${selectedMonthObj.shortLabel})`
            : 'Organization category distribution',
          subtitle: selectedMonthObj
            ? `Active organizations across categories during ${selectedMonthObj.label}`
            : 'Distribution of recognized WMSU organizations across all categories',
          summary: `${totalCatOrgs} organizations across ${sortedCats.length} categories`,
          insights: sortedCats.slice(0, 4).map((cat) => `${cat.label}: ${cat.value} organization(s)`),
          dataUrl: categoryChartUrl,
        })
      }

      if (typeof document !== 'undefined') {
        const tfCards = document.querySelectorAll('.admin-analytics-grid .admin-tf-card')
        for (const card of tfCards) {
          const titleEl = card.querySelector('.admin-tf-title span') || card.querySelector('h2')
          const subtitleEl = card.querySelector('.admin-chart-subtitle')
          const totalEl = card.querySelector('.admin-tf-total-line')
          const pillEls = [...card.querySelectorAll('.admin-tf-pill')]
          const svgEl = card.querySelector('svg.admin-analytics-chart-graphic')
          if (svgEl) {
            const dataUrl = await svgElementToPngDataUrl(svgEl)
            if (dataUrl) {
              charts.push({
                title: titleEl?.textContent?.trim() || 'Analytics Chart',
                subtitle: subtitleEl?.textContent?.trim() || '',
                summary: totalEl?.textContent?.replace(/\s+/g, ' ').trim() || '',
                insights: pillEls.map((pill) => pill.textContent?.replace(/\s+/g, ' ').trim()).filter(Boolean),
                dataUrl,
              })
            }
          }
        }

        const standingSvg = document.querySelector('.admin-standing-card svg.admin-standing-donut')
        if (standingSvg) {
          const standingUrl = await svgElementToPngDataUrl(standingSvg)
          if (standingUrl) {
            const standingRate = orgTotal ? Math.round((activeOrgsCount / orgTotal) * 100) : 0
            charts.push({
              title: 'Organization standing & accreditation',
              subtitle: 'Institutional standing and active officer footprint across campus organizations.',
              summary: `${standingRate}% good standing (${activeOrgsCount} of ${orgTotal} organizations active)`,
              insights: organizationStanding.map((row) => `${humanize(row.label)}: ${row.value} organization(s)`),
              dataUrl: standingUrl,
            })
          }
        }
      }

      setExportPreview({
        format,
        baseFilename: `unidos-analytics-${exportSlug}`,
        title: 'Analytics Export Preview',
        rows,
        charts,
        reportMeta: {
          reportTitle: 'Institutional Analytics & Organization Standing Report',
          subtitle: 'Office of Student Affairs · Campus-Wide Organization, Event & Attendance Summary',
          periodLabel: selectedMonthObj ? selectedMonthObj.label : 'Last 12 Months (1-Month Intervals)',
          academicTerm: [data.adminSettings?.academicYear, data.adminSettings?.semester].filter(Boolean).join(' · '),
          preparedBy: formatDisplayName(data.currentUser) || 'Student Affairs Admin',
          summaryStats: stats,
        },
      })
    }

    return (
      <div className="admin-page">
        <PageHeader
          actions={
            <div className="admin-analytics-toolbar">
              <MonthIntervalDropdown
                ariaLabel="Filter analytics by 1-month interval"
                intervals={monthIntervals}
                onChange={setAnalyticsMonthInterval}
                value={analyticsMonthInterval}
              />
              <Button
                onClick={() => openAnalyticsExportPreview('csv')}
                variant="secondary"
              >
                <Icon name="download" size={14} /> Export CSV
              </Button>
              <Button
                onClick={() => openAnalyticsExportPreview('excel')}
                variant="primary"
              >
                <Icon name="download" size={14} /> Export Excel
              </Button>
            </div>
          }
          breadcrumbs={[
            { label: 'Admin Dashboard', to: '/admin/dashboard' },
            { label: 'Analytics' },
          ]}
          description="Reconciled institutional metrics across organizations, officer councils, events, and verified check-ins using clean 1-month intervals."
          title="Analytics"
        >
          <div className="admin-metrics-grid">
            {stats.map((stat) => (
              <Metric detail={stat.detail} key={stat.label} label={stat.label} value={stat.value} />
            ))}
          </div>
        </PageHeader>

        <div className="admin-analytics-grid">
          <AnalyticsChart
            fullWidth
            rows={categoryRows}
            subtitle={
              selectedMonthObj
                ? `Active organizations across categories during ${selectedMonthObj.label}`
                : 'Distribution of recognized WMSU organizations across all categories'
            }
            summary={`${categoryRows.reduce((s, r) => s + (r.value || 0), 0)} orgs · ${categoryRows.length} categories`}
            title={
              selectedMonthObj
                ? `Active categories (${selectedMonthObj.shortLabel})`
                : 'Organization category distribution'
            }
            type="horizontal-bars"
          />
          <TimeframedAnalyticsChart
            defaultMode="YEAR"
            emptyNoun="events"
            fullWidth
            getDate={(ev) => ev.startDatetime || ev.date || ev.submittedDate || ev.createdAt}
            lineColor="#8f1538"
            records={orgEvents}
            selectedMonthInterval={analyticsMonthInterval}
            streams={[
              { label: 'Published', color: '#8f1538', match: (ev) => ev.status === 'PUBLISHED' },
              { label: 'Approved', color: '#18794e', match: (ev) => ev.status === 'APPROVED' },
              { label: 'Pending / Draft', color: '#c08346', match: (ev) => ['PENDING', 'SUBMITTED', 'DRAFT'].includes(ev.status) },
            ]}
            title="Events by Timeframe"
            type="bar"
            unitPlural="events"
            unitSingular="event"
          />
          <TimeframedAnalyticsChart
            defaultMode="YEAR"
            emptyNoun="verified check-ins"
            getDate={(reg) => reg.checkInDate || reg.registrationDate}
            lineColor="#4a0b1f"
            records={attendedRegistrations}
            selectedMonthInterval={analyticsMonthInterval}
            streams={[
              { label: 'QR Scan', color: '#4a0b1f', match: (r) => r.method === 'QR_SCAN' },
              { label: 'Manual', color: '#18794e', match: (r) => r.method === 'MANUAL' },
              { label: 'Self Check-In', color: '#c08346', match: (r) => r.method === 'SELF_CHECKIN' || !r.method },
            ]}
            title="Verified Attendance Trends"
            type="line"
            unitPlural="check-ins"
            unitSingular="check-in"
          />
          <TimeframedAnalyticsChart
            defaultMode="YEAR"
            emptyNoun="officer records"
            getDate={(m) => m.joinedDate || m.approvedDate || m.dateJoined}
            lineColor="#c08346"
            records={data.officerMembers || []}
            selectedMonthInterval={analyticsMonthInterval}
            streams={[
              {
                label: 'Executive',
                color: '#8f1538',
                match: (m) => ['PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY', 'TREASURER', 'AUDITOR', 'PRO'].includes(m.rawPosition || m.position),
              },
              {
                label: 'Other Officers',
                color: '#c08346',
                match: (m) => (m.rawPosition || m.position) === 'OTHER_OFFICER',
              },
              {
                label: 'Members',
                color: '#18794e',
                match: (m) => (m.rawPosition || m.position) === 'MEMBER',
              },
            ]}
            title="Officer Onboarding Trends"
            type="line"
            unitPlural="officers"
            unitSingular="officer"
          />
        </div>

        <OrganizationStandingChart
          organizations={data.adminOrganizations}
          rows={organizationStanding}
          total={orgTotal}
        />
        <ExportPreviewModal
          baseFilename={exportPreview?.baseFilename || `unidos-analytics-${exportSlug}`}
          charts={exportPreview?.charts || []}
          format={exportPreview?.format || 'csv'}
          onClose={() => setExportPreview(null)}
          onDownloaded={({ ok, format }) => {
            showToast(
              ok
                ? format === 'excel'
                  ? 'Analytics Excel (.xls) exported.'
                  : 'Analytics CSV exported.'
                : 'No analytics rows to export.',
              ok ? 'success' : 'error'
            )
          }}
          onFormatChange={(nextFormat) =>
            setExportPreview((prev) => (prev ? { ...prev, format: nextFormat } : prev))
          }
          open={Boolean(exportPreview)}
          reportMeta={exportPreview?.reportMeta || null}
          rows={exportPreview?.rows || []}
          title={exportPreview?.title || 'Analytics Export Preview'}
        />
      </div>
    )
  }

  if (pathname.endsWith('/audit-logs')) {
    return <AuditLogTracker logs={data.adminAuditLogs} onRefresh={data.refreshAuditLogs} />
  }

  if (pathname.endsWith('/settings')) {
    return (
      <div className="admin-page">
        <PageHeader
          breadcrumbs={[
            { label: 'Admin Dashboard', to: '/admin/dashboard' },
            { label: 'System Settings' },
          ]}
          description="Update academic period, organization categories, and notification preferences."
          title="System Settings"
        />
        <Card className="admin-section-card admin-settings-form">
          <h2>System Information</h2>
          <p>
            <strong>UNIDOS</strong> — Student Organization Management System
            <br />
            Western Mindanao State University
          </p>
          <label>
            Academic year
            <input
              onChange={(event) =>
                setSettings((current) => ({ ...current, academicYear: event.target.value }))
              }
              value={settings.academicYear}
            />
          </label>
          <label>
            Current semester
            <select
              onChange={(event) =>
                setSettings((current) => ({ ...current, semester: event.target.value }))
              }
              value={settings.semester}
            >
              {['First Semester', 'Second Semester', 'Summer'].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <h2>Organization categories</h2>
          {(settings.organizationCategories ?? adminDefaultSettings.organizationCategories).map((category) => (
            <div className="admin-category-row" key={category}>
              <span>{category}</span>
              <Button onClick={() => handleRemoveCategory(category)} variant="danger">
                Remove
              </Button>
            </div>
          ))}
          <div className="admin-category-add">
            <input
              aria-label="New organization category"
              onChange={(event) => setNewCategory(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  handleAddCategory()
                }
              }}
              placeholder="Add a category"
              value={newCategory}
            />
            <Button onClick={handleAddCategory}>Add category</Button>
          </div>
          <h2>Notification preferences</h2>
          <div className="officer-settings-preferences">
            {Object.entries(settings.notifications || adminDefaultSettings.notifications).map(([key, checked]) => {
              const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())
              const isOn = Boolean(checked)
              return (
                <label className="officer-settings-preference" key={key}>
                  <span>{label}</span>
                  <span className={`officer-settings-toggle${isOn ? ' is-on' : ''}`}>
                    <span>{isOn ? 'ON' : 'OFF'}</span>
                    <input
                      aria-label={label}
                      checked={isOn}
                      onChange={(event) =>
                        setSettings((current) => ({
                          ...current,
                          notifications: {
                            ...adminDefaultSettings.notifications,
                            ...(current.notifications || {}),
                            [key]: event.target.checked,
                          },
                        }))
                      }
                      type="checkbox"
                    />
                  </span>
                </label>
              )
            })}
          </div>
          <div className="admin-settings-submit-row">
            <Button onClick={() => setSaveSettingsOpen(true)}>Save Settings</Button>
          </div>
        </Card>
        <Card className="admin-section-card admin-settings-card-gap">
          <h2 style={{ marginTop: 0, marginBottom: '12px' }}>Administrator Profile &amp; Security</h2>
          <UserProfileBanner
            actions={(
              <Button onClick={() => setChangePasswordOpen(true)} type="button" variant="secondary">
                Change Password
              </Button>
            )}
            activePortalRole="Student Affairs Admin"
            extraBadges={<Badge tone="success">ACTIVE</Badge>}
            user={data.currentUser}
          />
        </Card>

        <AcademicStructureCard
          colleges={data.academicColleges || []}
          departments={data.academicDepartments || []}
          onCreateCollege={data.createAcademicCollege}
          onCreateDepartment={data.createAcademicDepartment}
          onCreateProgram={data.createAcademicProgram}
          onDeleteCollege={data.deleteAcademicCollege}
          onDeleteDepartment={data.deleteAcademicDepartment}
          onDeleteProgram={data.deleteAcademicProgram}
          programs={data.academicPrograms || []}
          showToast={showToast}
        />

        <ConfirmDialog
          confirmLabel="Save settings"
          message="Are you sure you want to save these system settings? They apply to every user."
          onCancel={() => setSaveSettingsOpen(false)}
          onConfirm={async () => {
            const ok = await data.saveAdminSettings(settings)
            setSaveSettingsOpen(false)
            showToast(
              ok ? 'System settings saved.' : 'Unable to save system settings. Verify administrator access and try again.',
              ok ? 'success' : 'error'
            )
          }}
          open={saveSettingsOpen}
          title="Save system settings"
          tone="success"
        />
        <ChangePasswordModal
          onClose={() => setChangePasswordOpen(false)}
          onSubmit={async (payload) => {
            const res = await data.changeOwnPassword?.(payload)
            if (res?.ok) {
              showToast(res.message || 'Account password updated.', 'success')
            }
            return res
          }}
          open={changePasswordOpen}
          userEmail={data.currentUser?.email || ''}
        />
      </div>
    )
  }

  return <PageHeader description="This administration section is not available." title="Page not found" />
}
