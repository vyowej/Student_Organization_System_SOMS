import { useEffect, useRef, useState } from 'react'
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import Button from '../components/ui/Button.jsx'
import Card from '../components/ui/Card.jsx'
import ConfirmDialog from '../components/ui/ConfirmDialog.jsx'
import Icon from '../components/ui/Icon.jsx'
import Input from '../components/ui/Input.jsx'
import PageHeader from '../components/layout/PageHeader.jsx'
import PositionAccessNotice from '../components/officer/PositionAccessNotice.jsx'
import { useToast } from '../components/ui/useToast.js'
import { readFileAsDataUrl } from '../data/officerHierarchy.js'
import { validateUploadFile } from '../data/fileDownload.js'
import {
  EVENT_IMAGE_REQUIREMENTS_TEXT,
  validateEventImageFile,
} from '../data/eventImageValidation.js'
import { getOfficerPermissions } from '../data/officerPermissions.js'
import { FALLBACK_ORGANIZATION, resolveActiveOrganization } from '../data/orgWorkspace.js'

function toDateInputValue(value) {
  const parsed = value ? new Date(value) : null
  if (!parsed || Number.isNaN(parsed.getTime())) return ''
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`
}

function toTimeInputValue(value) {
  if (!value) return ''
  const trimmed = String(value).trim()
  const twelveHour = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (twelveHour) {
    let hours = Number(twelveHour[1]) % 12
    if (twelveHour[3].toUpperCase() === 'PM') hours += 12
    return `${String(hours).padStart(2, '0')}:${twelveHour[2]}`
  }
  const twentyFour = trimmed.match(/^(\d{2}:\d{2})(?::\d{2})?$/)
  return twentyFour ? twentyFour[1] : ''
}

function toDisplayTime(value) {
  const [hours, minutes] = value.split(':').map(Number)
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return value
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`
}

export default function OfficerEventFormPage() {
  const [searchParams] = useSearchParams()
  const editId = searchParams.get('edit')
  const {
    adminOrganizations = [],
    currentUser,
    officerEvents = [],
    officerMembers = [],
    officerPermissions: contextPermissions,
    rbacByOrganization = {},
    saveOfficerEvent,
  } = useOutletContext()
  const organization = resolveActiveOrganization(adminOrganizations, currentUser, FALLBACK_ORGANIZATION)
  const officerPermissions =
    contextPermissions ||
    getOfficerPermissions(currentUser, organization.id, officerMembers, rbacByOrganization)
  const { can } = officerPermissions

  const existing = officerEvents.find((event) => String(event.id) === String(editId))
  const initialDateValue = toDateInputValue(existing?.startDatetime || existing?.date)
  const existingTimes = existing?.time?.split('–').map((value) => value.trim()) ?? []
  const initialComplianceName =
    existing?.complianceFileName || existing?.supportingDocuments?.[0] || ''

  const [title, setTitle] = useState(existing?.title ?? '')
  const [date, setDate] = useState(initialDateValue)
  const [location, setLocation] = useState(existing?.location ?? '')
  const [description, setDescription] = useState(existing?.description ?? '')
  const [capacity, setCapacity] = useState(
    existing?.capacity !== undefined && existing?.capacity !== null ? String(existing.capacity) : ''
  )
  const [category, setCategory] = useState(existing?.category ?? 'Academic')
  const [startTime, setStartTime] = useState(toTimeInputValue(existing?.startTime ?? existingTimes[0]))
  const [endTime, setEndTime] = useState(toTimeInputValue(existing?.endTime ?? existingTimes[1]))
  const [targetAudience, setTargetAudience] = useState(existing?.targetAudience ?? '')
  const [registrationDeadline, setRegistrationDeadline] = useState(toDateInputValue(existing?.registrationDeadline))
  const [budget, setBudget] = useState(existing?.budget ?? '')
  const [complianceFileName, setComplianceFileName] = useState(initialComplianceName)
  const [complianceFileData, setComplianceFileData] = useState(undefined)
  const [imageName, setImageName] = useState(existing?.imageName ?? '')
  const [imageData, setImageData] = useState(existing?.imageData ?? '')
  const [imageDataDirty, setImageDataDirty] = useState(false)
  const [removeImage, setRemoveImage] = useState(false)
  const [imageDimensions, setImageDimensions] = useState(null)
  const [imageError, setImageError] = useState('')
  const imageInputRef = useRef(null)
  const [error, setError] = useState('')
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false)
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false)
  const { showToast } = useToast()

  const hydratedEditIdRef = useRef(existing ? String(existing.id) : null)
  useEffect(() => {
    if (!editId || !existing) return
    if (hydratedEditIdRef.current === String(existing.id)) return
    hydratedEditIdRef.current = String(existing.id)

    const loadedTimes = existing.time?.split('–').map((value) => value.trim()) ?? []
    setTitle(existing.title ?? '')
    setDate(toDateInputValue(existing.startDatetime || existing.date))
    setLocation(existing.location ?? '')
    setDescription(existing.description ?? '')
    setCapacity(existing.capacity !== undefined && existing.capacity !== null ? String(existing.capacity) : '')
    setCategory(existing.category ?? 'Academic')
    setStartTime(toTimeInputValue(existing.startTime ?? loadedTimes[0]))
    setEndTime(toTimeInputValue(existing.endTime ?? loadedTimes[1]))
    setTargetAudience(existing.targetAudience ?? '')
    setRegistrationDeadline(toDateInputValue(existing.registrationDeadline))
    setBudget(existing.budget ?? '')
    setComplianceFileName(existing.complianceFileName || existing.supportingDocuments?.[0] || '')
    setImageName(existing.imageName || '')
    setImageData(existing.imageData || '')
    setImageDataDirty(false)
    setRemoveImage(false)
    setImageDimensions(null)
    setImageError('')
  }, [editId, existing])
  const navigate = useNavigate()

  async function handleComplianceFileChange(event) {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }
    const validation = validateUploadFile(file)
    if (!validation.ok) {
      setError(validation.error)
      event.target.value = ''
      return
    }
    try {
      const dataUrl = await readFileAsDataUrl(file)
      setComplianceFileName(file.name)
      setComplianceFileData(dataUrl)
      setError('')
    } catch {
      setError('Unable to read the selected compliance document file.')
    }
  }

  async function handleEventImageChange(event) {
    const file = event.target.files?.[0]
    if (!file) return
    const validation = await validateEventImageFile(file)
    if (!validation.ok) {
      setImageError(validation.error)
      event.target.value = ''
      return
    }
    setImageName(validation.fileName)
    setImageData(validation.dataUrl)
    setImageDataDirty(true)
    setRemoveImage(false)
    setImageDimensions({ width: validation.width, height: validation.height })
    setImageError('')
    setError('')
  }

  function handleRemoveEventImage() {
    setImageName('')
    setImageData('')
    setImageDataDirty(false)
    setRemoveImage(true)
    setImageDimensions(null)
    setImageError('')
    if (imageInputRef.current) {
      imageInputRef.current.value = ''
    }
  }

  async function submit(status, confirmed = false) {
    if (status === 'SUBMITTED' && !can.submitEvents) {
      setError('Submitting event proposals for Faculty Adviser review requires the Submit Event Proposals RBAC permission. Save your work as a draft instead.')
      return
    }
    const trimmedCap = String(capacity).trim()
    const numericCapacity = trimmedCap === '' ? null : parseInt(trimmedCap, 10)
    if (!title.trim() || !date || !location.trim() || !description.trim()) {
      setError('Complete the event title, date, location, and description before saving.')
      return
    }
    if (startTime && endTime && endTime <= startTime) {
      setError('Event end time must be after the start time.')
      return
    }
    if (numericCapacity !== null && (!Number.isFinite(numericCapacity) || numericCapacity < 1)) {
      setError('Enter a valid maximum participant limit (minimum 1 participant) or leave blank if unrestricted.')
      return
    }
    if (imageError) {
      setError(imageError)
      return
    }
    if (status === 'SUBMITTED' && !complianceFileName.trim()) {
      setError('Please upload a compliance document file before submitting the event proposal for adviser review.')
      return
    }
    if (status === 'SUBMITTED' && !confirmed) {
      setError('')
      setConfirmSubmitOpen(true)
      return
    }
    setConfirmSubmitOpen(false)
    const exactFileName = complianceFileName.trim()
    const saved = await saveOfficerEvent(
      {
        ...(existing ?? {}),
        id: existing?.id,
        organizationId: organization.id,
        title: title.trim(),
        rawDate: date,
        date: new Date(`${date}T12:00:00`).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        }),
        startDatetime: `${date}T${startTime || '08:00'}:00`,
        endDatetime: `${date}T${endTime || startTime || '17:00'}:00`,
        location: location.trim(),
        description: description.trim(),
        capacity: numericCapacity,
        maxParticipants: numericCapacity,
        category,
        startTime,
        endTime,
        time: startTime && endTime ? `${toDisplayTime(startTime)} – ${toDisplayTime(endTime)}` : toDisplayTime(startTime),
        targetAudience: targetAudience.trim(),
        registrationDeadline,
        budget: budget ? Number(budget) : '',
        complianceFileName: exactFileName || null,
        complianceFileData,
        ...(removeImage
          ? { imageName: null, imageData: null, removeImage: true }
          : imageDataDirty
            ? { imageName: imageName || null, imageData }
            : {}),
        supportingDocuments: exactFileName ? [exactFileName] : [],
        registrations: existing?.registrations ?? 0,
      },
      status
    )
    if (!saved || saved.ok === false) {
      setError(saved?.error || 'Unable to save the event proposal to the database.')
      return
    }
    showToast(
      status === 'SUBMITTED'
        ? `Event proposal submitted for adviser review with "${exactFileName}".`
        : 'Event proposal saved as a draft.',
      'success'
    )
    navigate('/officer/events')
  }

  if (!can.accessEventForm) {
    return (
      <div className="officer-page">
        <PageHeader
          breadcrumbs={[
            { label: 'Officer Dashboard', to: '/officer/dashboard' },
            { label: 'Organization Events', to: '/officer/events' },
            { label: existing ? 'Edit Event Proposal' : 'Create Event Proposal' },
          ]}
          description={`Event proposal authoring for ${organization.name}.`}
          title={existing ? 'Edit Event Proposal' : 'Create Event Proposal'}
        />
        <PositionAccessNotice
          actionSummary="Creating and editing event proposals are not permitted for your current position."
          officerPermissions={officerPermissions}
          requiredRole="the Vice President (full creation & submission) or Committee Chairperson (draft preparation)"
        />
        <Card className="officer-page-card">
          <Button onClick={() => navigate('/officer/events')} variant="secondary">
            Back to Organization Events
          </Button>
        </Card>
      </div>
    )
  }

  return (
    <div className="officer-page">
      <PageHeader
        breadcrumbs={[
          { label: 'Officer Dashboard', to: '/officer/dashboard' },
          { label: 'Organization Events', to: '/officer/events' },
          { label: existing ? 'Edit Event Proposal' : 'Create Event Proposal' },
        ]}
        description={
          existing
            ? 'Address the adviser’s feedback, verify your compliance document attachment, and resubmit for review.'
            : `Create an event proposal for ${organization.name}. Attach your compliance document and set the maximum participant limit.`
        }
        title={existing ? 'Edit Event Proposal' : 'Create Event Proposal'}
      />
      {!can.submitEvents && (
        <PositionAccessNotice
          actionSummary="As Committee Chairperson, you can create and save Draft event proposals. Once ready, the Vice President reviews and submits the proposal to your Faculty Adviser."
          officerPermissions={officerPermissions}
          tone="info"
        />
      )}
      {existing?.revisionNote && (
        <div className="officer-revision-note">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
            <Icon name="alert-circle" size={18} />
            <strong>Adviser Feedback &amp; Revision Request</strong>
          </div>
          <p>{existing.revisionNote}</p>
        </div>
      )}
      <Card className="officer-event-form-card">
        <form className="officer-event-form" onSubmit={(event) => event.preventDefault()}>
          <Input
            id="officer-event-title"
            label={<>Event title <span aria-hidden="true" className="required-asterisk">*</span></>}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. WMSU Hackathon 2026"
            required
            value={title}
          />
          <Input
            id="officer-event-category"
            label="Activity category"
            onChange={(event) => setCategory(event.target.value)}
            value={category}
          />
          <Input
            id="officer-event-date"
            label={<>Event date <span aria-hidden="true" className="required-asterisk">*</span></>}
            onChange={(event) => setDate(event.target.value)}
            required
            type="date"
            value={date}
          />
          <Input
            id="officer-event-location"
            label={<>Location / Venue <span aria-hidden="true" className="required-asterisk">*</span></>}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="Venue or campus location"
            required
            value={location}
          />
          <Input
            id="officer-event-start-time"
            label="Start time"
            onChange={(event) => setStartTime(event.target.value)}
            type="time"
            value={startTime}
          />
          <Input
            id="officer-event-end-time"
            label="End time (registration closes automatically after end time)"
            onChange={(event) => setEndTime(event.target.value)}
            type="time"
            value={endTime}
          />
          <Input
            id="officer-event-capacity"
            label="Maximum participant limit"
            min="1"
            onChange={(event) => setCapacity(event.target.value.replace(/[^\d]/g, ''))}
            placeholder="e.g. 100 (optional)"
            type="number"
            value={capacity}
          />
          <Input
            id="officer-event-deadline"
            label="Registration deadline"
            onChange={(event) => setRegistrationDeadline(event.target.value)}
            type="date"
            value={registrationDeadline}
          />
          <Input
            id="officer-event-audience"
            label="Target audience"
            onChange={(event) => setTargetAudience(event.target.value)}
            placeholder="e.g. WMSU campus community"
            value={targetAudience}
          />
          <Input
            id="officer-event-budget"
            label="Proposed budget (PHP)"
            min="0"
            onChange={(event) => setBudget(event.target.value)}
            type="number"
            value={budget}
          />

          <div className="form-field officer-event-description">
            <label className="admin-field-label" htmlFor="officer-event-image-file">
              Event Cover Image (Optional)
            </label>
            <div className="event-image-upload-card">
              <div className="event-image-upload-controls">
                <input
                  accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                  className="input"
                  id="officer-event-image-file"
                  onChange={handleEventImageChange}
                  ref={imageInputRef}
                  type="file"
                />
                {imageData && (
                  <Button
                    onClick={handleRemoveEventImage}
                    size="sm"
                    type="button"
                    variant="secondary"
                  >
                    Remove Image
                  </Button>
                )}
              </div>
              <small className="officer-field-hint">
                {EVENT_IMAGE_REQUIREMENTS_TEXT}. Images that are too small (pixelated) or exceed the size/resolution limit are rejected automatically.
              </small>
              {imageError && (
                <p className="officer-form-error" role="alert" style={{ margin: 0 }}>
                  {imageError}
                </p>
              )}
              {imageData && (
                <div className="event-image-preview-wrap">
                  <div className="event-image-preview-frame">
                    <img
                      alt={title ? `${title} cover preview` : 'Event cover preview'}
                      className="event-image-preview"
                      src={imageData}
                    />
                  </div>
                  <div className="event-image-preview-meta">
                    <strong>{imageName || 'Uploaded cover image'}</strong>
                    <span>
                      {imageDimensions
                        ? `${imageDimensions.width}×${imageDimensions.height}px · Validated`
                        : 'Saved cover image'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="form-field officer-event-description">
            <label className="admin-field-label" htmlFor="officer-event-compliance-file">
              Compliance Document File Upload <span className="required-asterisk">*</span>
            </label>
            <input
              accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
              className="input"
              id="officer-event-compliance-file"
              onChange={handleComplianceFileChange}
              type="file"
            />
            {complianceFileName ? (
              <div className="compliance-upload-badge">
                <Icon name="file" size={16} />
                <span>
                  Attached file (shown identically to Adviser): <strong>{complianceFileName}</strong>
                </span>
              </div>
            ) : (
              <small className="officer-field-hint">
                Upload a single consolidated compliance document (PDF, DOCX, JPG, or PNG). Required when submitting for Faculty Adviser review (optional while saving a draft); the exact filename uploaded here will appear on your Faculty Adviser&apos;s review screen.
              </small>
            )}
          </div>

          <div className="form-field officer-event-description">
            <label className="admin-field-label" htmlFor="officer-event-description">
              Event description <span className="required-asterisk">*</span>
            </label>
            <textarea
              className="input"
              id="officer-event-description"
              onChange={(event) => setDescription(event.target.value)}
              required
              rows="5"
              value={description}
            />
          </div>

          {error && <p className="officer-form-error" role="alert">{error}</p>}
          <div className="officer-form-footer">
            <p>
              Submission sends this proposal and compliance file (<strong>{complianceFileName || 'none attached'}</strong>) to your Faculty Adviser. Registration closes automatically once the event ends{capacity ? ` or reaches ${capacity} participants` : ''}.
            </p>
            <div>
              <Button
                onClick={() =>
                  title.trim() || description.trim() || location.trim()
                    ? setConfirmLeaveOpen(true)
                    : navigate('/officer/events')
                }
                variant="secondary"
              >
                Cancel
              </Button>
              <Button onClick={() => submit('DRAFT')} variant={can.submitEvents ? 'secondary' : 'primary'}>
                Save Draft
              </Button>
              {can.submitEvents && (
                <Button onClick={() => submit('SUBMITTED')} variant="primary">
                  {existing ? 'Save and Resubmit' : 'Submit Proposal'}
                </Button>
              )}
            </div>
          </div>
        </form>
      </Card>

      <ConfirmDialog
        cancelLabel="Keep editing"
        confirmLabel="Discard and leave"
        message="Are you sure you want to leave? Anything you typed that hasn't been saved as a draft will be lost."
        onCancel={() => setConfirmLeaveOpen(false)}
        onConfirm={() => navigate('/officer/events')}
        open={confirmLeaveOpen}
        title="Discard this proposal?"
        tone="danger"
      />
      <ConfirmDialog
        confirmLabel={existing ? 'Resubmit proposal' : 'Submit proposal'}
        message={`Submit "${title.trim() || 'this event proposal'}" with compliance file "${complianceFileName}"${capacity ? ` and max participant limit of ${capacity}` : ''}?`}
        onCancel={() => setConfirmSubmitOpen(false)}
        onConfirm={() => submit('SUBMITTED', true)}
        open={confirmSubmitOpen}
        title="Submit event proposal"
        tone="success"
      />
    </div>
  )
}
