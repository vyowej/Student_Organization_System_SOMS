/**
 * Organization Events Routes (backend/routes/events.js)
 *
 * Links to the `events` table (`event_status` ENUM) in
 * ../database/student_org_db.sql.
 */
const express = require('express');
const router = express.Router();
const db = require('../db');
const { resolvePositiveInt } = require('../utils');
const {
  extractActorUserId,
  resolveActorContext,
  requireOfficerPermission,
} = require('../officerPermissions');
const {
  notifyUser,
  notifyAdvisersForOrg,
  notifyAdmins,
  recordAuditLog,
} = require('../notificationsHelper');
const { validateEventImagePayload } = require('../eventImageValidation');

const VALID_EVENT_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'APPROVED',
  'PUBLISHED',
  'COMPLETED',
  'CANCELLED',
];

function normalizeEventStatus(input) {
  if (!input) return 'DRAFT';
  const upper = String(input).trim().toUpperCase();
  if (VALID_EVENT_STATUSES.includes(upper)) return upper;
  if (upper === 'UNDER_REVIEW' || upper === 'PENDING') return 'SUBMITTED';
  if (upper === 'ONGOING') return 'PUBLISHED';
  if (upper === 'ARCHIVED') return 'COMPLETED';
  if (upper === 'RETURNED' || upper === 'RETURNED_FOR_REVISION') return 'DRAFT';
  if (upper === 'REJECTED') return 'CANCELLED';
  return 'DRAFT';
}

const EVENT_SELECT_QUERY = `
  SELECT e.id,
         e.organization_id,
         e.title,
         e.description,
         e.category,
         e.location,
         e.start_date,
         e.end_date,
         e.drive_folder_id,
         e.compliance_file_name,
         (e.compliance_file_data IS NOT NULL AND e.compliance_file_data != '') AS has_compliance_file,
         e.image_name,
         e.image_data,
         (e.image_data IS NOT NULL AND e.image_data != '') AS has_image,
         e.supporting_documents,
         e.status,
         e.max_participants,
         e.target_audience,
         e.registration_deadline,
         e.budget,
         e.review_remarks,
         e.created_by,
         e.approved_by,
         e.approved_at,
         e.created_at,
         e.updated_at,
         (e.end_date <= now() OR e.status IN ('COMPLETED', 'CANCELLED')) AS registration_closed,
         o.name AS organization_name,
         o.acronym AS organization_acronym,
         o.org_type AS organization_type,
         o.scope AS organization_scope,
         o.college_id AS organization_college_id,
         CASE WHEN cu.id IS NOT NULL THEN (cu.last_name || ', ' || cu.first_name || COALESCE(' ' || cu.suffix, '')) ELSE NULL END AS created_by_name,
         CASE WHEN au.id IS NOT NULL THEN (au.last_name || ', ' || au.first_name || COALESCE(' ' || au.suffix, '')) ELSE NULL END AS approved_by_name,
         au.role AS approved_by_role,
         (SELECT COUNT(*)::int FROM event_registrations er WHERE er.event_id = e.id AND er.status != 'CANCELLED') AS registered_count,
         (SELECT COUNT(*)::int FROM attendance att WHERE att.event_id = e.id) AS attended_count
    FROM events e
    JOIN organizations o ON o.id = e.organization_id
    LEFT JOIN users cu ON cu.id = e.created_by
    LEFT JOIN users au ON au.id = e.approved_by
`;

function normalizeSupportingDocs(supportingDocsInput, complianceFileName) {
  const trimmedCompliance = complianceFileName ? String(complianceFileName).trim() : '';
  if (trimmedCompliance) {
    const rest = Array.isArray(supportingDocsInput)
      ? supportingDocsInput.map((d) => String(d || '').trim()).filter((d) => d && d !== trimmedCompliance)
      : [];
    return [trimmedCompliance, ...rest];
  }
  if (Array.isArray(supportingDocsInput)) {
    return supportingDocsInput.map((d) => String(d || '').trim()).filter(Boolean);
  }
  if (typeof supportingDocsInput === 'string' && supportingDocsInput.trim()) {
    return supportingDocsInput
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Dispatches notifications to eligible student users when an event is published.
 */
async function notifyStudentsForEvent(event) {
  if (!event || !event.id) return;
  try {
    const orgId = event.organization_id;
    const orgName = event.organization_name || event.organization_acronym || 'Student Organization';
    const eventTitle = event.title;
    const startDate = event.start_date
      ? new Date(event.start_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : 'Upcoming';

    // Notify all active students & officers so every student sees new approved/published campus events
    const studentsRes = await db.query(`
      SELECT DISTINCT id AS user_id
        FROM users
       WHERE status = 'ACTIVE' AND role IN ('STUDENT', 'OFFICER')
      UNION
      SELECT DISTINCT user_id
        FROM students
       WHERE user_id IS NOT NULL
    `);

    // Also notify active Admins and Advisers
    const staffRes = await db.query(
      "SELECT id AS user_id FROM users WHERE role IN ('ADMIN', 'ADVISER') AND status = 'ACTIVE'"
    );

    const recipientUserIds = new Set([
      ...studentsRes.rows.map((r) => r.user_id).filter(Boolean),
      ...staffRes.rows.map((r) => r.user_id).filter(Boolean),
    ]);

    const title = `New Event: ${eventTitle}`;
    const message = `${orgName} published a new event: "${eventTitle}" on ${startDate}. Registration is now open!`;

    for (const userId of recipientUserIds) {
      const existing = await db.query(
        'SELECT id FROM notifications WHERE user_id = $1 AND type = $2 AND LOWER(title) = LOWER($3) LIMIT 1',
        [userId, 'EVENT', title]
      );
      if (existing.rows.length === 0) {
        await db.query(
          `INSERT INTO notifications (user_id, type, title, message, created_at)
           VALUES ($1, 'EVENT', $2, $3, now())`,
          [userId, title, message]
        );
      }
    }

    // Record publication in audit_logs
    await recordAuditLog({
      userId: event.approved_by || event.created_by || null,
      action: 'PUBLISH_EVENT',
      entity: 'events',
      entityId: event.id,
      metadata: {
        title: eventTitle,
        organization_id: orgId,
        description: `Published campus event "${eventTitle}" for ${orgName}`,
      },
    }).catch(() => null);

  } catch (err) {
    console.error('[EVENT NOTIFICATION ERROR]', err);
  }
}

// GET /api/events — Retrieve events joined with organization details and attendance/registration counts
router.get('/', async (req, res) => {
  try {
    const { organization_id, status, all } = req.query;
    let queryText = `${EVENT_SELECT_QUERY} WHERE 1=1`;
    const params = [];

    if (organization_id) {
      const orgIdNum = resolvePositiveInt(organization_id);
      if (!orgIdNum) {
        return res.status(400).json({ error: 'Valid organization_id is required' });
      }
      params.push(orgIdNum);
      queryText += ` AND e.organization_id = $${params.length}`;
    }

    if (all !== 'true' && status !== 'ALL') {
      const filterStatus = status ? normalizeEventStatus(status) : (organization_id ? null : 'PUBLISHED');
      if (filterStatus) {
        params.push(filterStatus);
        queryText += ` AND e.status = $${params.length}`;
      }
    }

    queryText += ' ORDER BY e.start_date ASC';

    const result = await db.query(queryText, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/events/:id/compliance-file — Retrieve uploaded compliance document metadata & base64 data
router.get('/:id/compliance-file', async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid event ID is required' });
    }
    const result = await db.query(
      'SELECT id, title, compliance_file_name, compliance_file_data, supporting_documents FROM events WHERE id = $1',
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/events/:id/image — Retrieve uploaded event cover image metadata & base64 data
router.get('/:id/image', async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid event ID is required' });
    }
    const result = await db.query(
      'SELECT id, title, image_name, image_data FROM events WHERE id = $1',
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/events/:id — Retrieve a single event by ID
router.get('/:id', async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid event ID is required' });
    }
    const result = await db.query(`${EVENT_SELECT_QUERY} WHERE e.id = $1`, [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/events — Create or propose a new organization event
router.post('/', async (req, res) => {
  try {
    const {
      organization_id,
      title,
      description,
      category,
      location,
      venue,
      start_date,
      start_datetime,
      end_date,
      end_datetime,
      max_participants,
      capacity,
      target_audience,
      targetAudience,
      registration_deadline,
      registrationDeadline,
      budget,
      compliance_file_name,
      complianceFileName,
      compliance_file_data,
      complianceFileData,
      image_name,
      imageName,
      image_data,
      imageData,
      supporting_documents,
      supportingDocuments,
      created_by,
      user_id,
      status,
    } = req.body;

    const resolvedTitle = title ? title.trim() : '';
    const resolvedStartDate = start_date || start_datetime;
    const resolvedEndDate = end_date || end_datetime;
    const resolvedLocation = location || venue || 'WMSU Campus';
    const resolvedMaxParticipants = max_participants !== undefined ? max_participants : capacity;
    const resolvedAudience = target_audience !== undefined ? target_audience : targetAudience;
    const resolvedDeadline = registration_deadline !== undefined ? registration_deadline : registrationDeadline;
    const resolvedBudgetNum = budget !== undefined && budget !== null && budget !== '' ? Number(budget) : null;
    const validBudget = Number.isFinite(resolvedBudgetNum) && resolvedBudgetNum >= 0 ? resolvedBudgetNum : null;
    const validDeadline = resolvedDeadline && !Number.isNaN(new Date(resolvedDeadline).getTime())
      ? String(resolvedDeadline).slice(0, 10)
      : null;
    const actorUserId = extractActorUserId(req);
    const resolvedCreatedBy = actorUserId || resolvePositiveInt(created_by || user_id);
    const rawSupporting = supporting_documents !== undefined ? supporting_documents : supportingDocuments;
    const rawComplianceName = compliance_file_name || complianceFileName || (Array.isArray(rawSupporting) && rawSupporting[0] ? String(rawSupporting[0]).trim() : null);
    const resolvedComplianceData = compliance_file_data || complianceFileData || null;
    const resolvedSupportingDocs = normalizeSupportingDocs(rawSupporting, rawComplianceName);
    const resolvedComplianceName = rawComplianceName || resolvedSupportingDocs[0] || null;
    const resolvedOrgId = resolvePositiveInt(organization_id);

    if (!resolvedOrgId || !resolvedTitle || !resolvedStartDate) {
      return res.status(400).json({
        error: 'Valid organization_id, title, and start_date are required',
      });
    }

    const orgExistsRes = await db.query('SELECT id FROM organizations WHERE id = $1', [resolvedOrgId]);
    if (orgExistsRes.rows.length === 0) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    const startDateVal = new Date(resolvedStartDate);
    if (Number.isNaN(startDateVal.getTime())) {
      return res.status(400).json({ error: 'Invalid event start date or time.' });
    }
    const endDateVal = resolvedEndDate
      ? new Date(resolvedEndDate)
      : new Date(startDateVal.getTime() + 2 * 60 * 60 * 1000);
    if (Number.isNaN(endDateVal.getTime())) {
      return res.status(400).json({ error: 'Invalid event end date or time.' });
    }
    // Matches CHECK (end_date >= start_date) in database/student_org_db.sql
    if (endDateVal < startDateVal) {
      return res.status(400).json({ error: 'Event end date and time must be on or after the start date and time.' });
    }

    const eventStatus = normalizeEventStatus(status);

    if (eventStatus === 'PUBLISHED') {
      const actor = await resolveActorContext(actorUserId, resolvedOrgId);
      if (!actor || actor.inactive || !actor.isAdmin) {
        return res.status(403).json({
          error: 'Action restricted: Only Student Affairs Admin can directly publish events.',
        });
      }
    } else {
      const requiredPerm = eventStatus === 'SUBMITTED' ? 'submitEvents' : 'draftEvents';
      const permCheck = await requireOfficerPermission({
        actorUserId,
        organizationId: resolvedOrgId,
        permission: requiredPerm,
      });
      if (!permCheck.allowed) {
        return res.status(permCheck.status).json({ error: permCheck.error });
      }
    }

    const rawImageName = image_name !== undefined ? image_name : imageName;
    const rawImageData = image_data !== undefined ? image_data : imageData;
    let resolvedImageName = null;
    let resolvedImageData = null;
    if (rawImageData !== undefined && rawImageData !== null && rawImageData !== '') {
      const imageValidation = validateEventImagePayload(rawImageName, rawImageData);
      if (!imageValidation.ok) {
        return res.status(400).json({ error: imageValidation.error });
      }
      resolvedImageName = imageValidation.fileName;
      resolvedImageData = imageValidation.dataUrl;
    }

    const maxPartVal = resolvedMaxParticipants && Number(resolvedMaxParticipants) > 0 ? Number(resolvedMaxParticipants) : null;

    const insertRes = await db.query(
      `INSERT INTO events (
        organization_id, title, description, category, location,
        start_date, end_date, max_participants,
        target_audience, registration_deadline, budget,
        compliance_file_name, compliance_file_data, supporting_documents,
        created_by, status, image_name, image_data
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16, $17, $18)
      RETURNING id`,
      [
        resolvedOrgId,
        resolvedTitle,
        description || null,
        category ? String(category).trim() : null,
        resolvedLocation ? resolvedLocation.trim() : null,
        startDateVal.toISOString(),
        endDateVal.toISOString(),
        maxPartVal,
        resolvedAudience ? String(resolvedAudience).trim() : null,
        validDeadline,
        validBudget,
        resolvedComplianceName,
        resolvedComplianceData,
        JSON.stringify(resolvedSupportingDocs),
        resolvedCreatedBy,
        eventStatus,
        resolvedImageName,
        resolvedImageData,
      ]
    );

    const fullEvent = await db.query(`${EVENT_SELECT_QUERY} WHERE e.id = $1`, [insertRes.rows[0].id]);
    const eventRow = fullEvent.rows[0];
    const orgDisplayName = eventRow.organization_name || eventRow.organization_acronym || 'Student Organization';

    // If created immediately with PUBLISHED status, notify eligible students & advisers
    if (eventStatus === 'PUBLISHED') {
      await notifyStudentsForEvent(eventRow);
      await notifyAdvisersForOrg(resolvedOrgId, {
        type: 'EVENT',
        title: `New Event Published: ${resolvedTitle}`,
        message: `An event "${resolvedTitle}" has been scheduled and published for ${orgDisplayName}.`,
      });
      if (resolvedCreatedBy) {
        await notifyUser(resolvedCreatedBy, {
          type: 'CONFIRMATION',
          title: `Event Published: ${resolvedTitle}`,
          message: `Your event "${resolvedTitle}" has been published and is now open for student registrations.`,
        });
      }
      await recordAuditLog({
        userId: resolvedCreatedBy,
        action: 'PUBLISH_EVENT',
        entity: 'events',
        entityId: eventRow.id,
        metadata: {
          title: resolvedTitle,
          organization_id: resolvedOrgId,
          description: `Created and published event "${resolvedTitle}" for ${orgDisplayName}`,
        },
        req,
      });
    } else if (eventStatus === 'SUBMITTED') {
      // 1. Notify assigned adviser(s) that an officer submitted an event proposal
      await notifyAdvisersForOrg(resolvedOrgId, {
        type: 'APPROVAL',
        title: `Event Proposal Submitted: ${resolvedTitle}`,
        message: `An officer from ${orgDisplayName} submitted event proposal "${resolvedTitle}" for your review and endorsement.`,
      });

      // 2. Dispatch submission confirmation to the submitting officer
      if (resolvedCreatedBy) {
        await notifyUser(resolvedCreatedBy, {
          type: 'CONFIRMATION',
          title: `Submission Confirmed: ${resolvedTitle}`,
          message: `Your event proposal "${resolvedTitle}" for ${orgDisplayName} has been submitted successfully and is queued for faculty adviser review.`,
        });
      }

      // 3. Record audit log
      await recordAuditLog({
        userId: resolvedCreatedBy,
        action: 'SUBMIT_EVENT_PROPOSAL',
        entity: 'events',
        entityId: eventRow.id,
        metadata: {
          title: resolvedTitle,
          organization_id: resolvedOrgId,
          status: eventStatus,
          description: `Submitted event proposal "${resolvedTitle}" for ${orgDisplayName}`,
        },
        req,
      });
    } else {
      // DRAFT event creation
      await recordAuditLog({
        userId: resolvedCreatedBy,
        action: 'CREATE_EVENT_DRAFT',
        entity: 'events',
        entityId: eventRow.id,
        metadata: {
          title: resolvedTitle,
          organization_id: resolvedOrgId,
          status: eventStatus,
          description: `Saved draft event "${resolvedTitle}" for ${orgDisplayName}`,
        },
        req,
      });
    }

    res.status(201).json(eventRow);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/events/:id/publish — Transition an event status to PUBLISHED and notify students
router.put('/:id/publish', async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid event ID is required.' });
    }
    const { approved_by } = req.body || {};
    const safeApprovedBy = resolvePositiveInt(approved_by);
    const actorUserId = extractActorUserId(req, [approved_by]);
    const existingPublishRes = await db.query('SELECT id, organization_id FROM events WHERE id = $1', [id]);
    if (existingPublishRes.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    const actor = await resolveActorContext(actorUserId, existingPublishRes.rows[0].organization_id);
    if (!actor || actor.inactive || !actor.isAdmin) {
      return res.status(403).json({
        error: 'Action restricted: Publishing events is reserved for Student Affairs Admin.',
      });
    }
    const result = await db.query(
      `UPDATE events
          SET status = 'PUBLISHED',
              approved_by = COALESCE($2, approved_by),
              approved_at = COALESCE(approved_at, now())
        WHERE id = $1
        RETURNING id`,
      [id, safeApprovedBy]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const fullEvent = await db.query(`${EVENT_SELECT_QUERY} WHERE e.id = $1`, [id]);
    const eventRow = fullEvent.rows[0];

    // Dispatch notifications to students
    await notifyStudentsForEvent(eventRow);

    // Notify creating officer
    if (eventRow.created_by) {
      await notifyUser(eventRow.created_by, {
        type: 'EVENT',
        title: `Event Approved & Published: ${eventRow.title}`,
        message: `Your event proposal "${eventRow.title}" has been approved and published. Student registrations are open!`,
      });
    }

    // Notify assigned faculty adviser
    await notifyAdvisersForOrg(eventRow.organization_id, {
      type: 'EVENT',
      title: `Event Published: ${eventRow.title}`,
      message: `Event "${eventRow.title}" for ${eventRow.organization_name || 'Organization'} is now officially published.`,
    });

    await recordAuditLog({
      userId: safeApprovedBy,
      action: 'PUBLISH_EVENT',
      entity: 'events',
      entityId: eventRow.id,
      metadata: {
        title: eventRow.title,
        organization_id: eventRow.organization_id,
        description: `Published event "${eventRow.title}" for ${eventRow.organization_name || 'Organization'}`,
      },
      req,
    });

    res.json(eventRow);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/events/:id/status — Transition event status (APPROVED, PUBLISHED, REJECTED, CANCELLED)
router.put('/:id/status', async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid event ID is required.' });
    }
    const { status, approved_by, is_published, review_remarks } = req.body || {};
    const safeApprovedBy = resolvePositiveInt(approved_by);

    let targetStatus = status ? normalizeEventStatus(status) : 'APPROVED';
    if (is_published || status === 'PUBLISHED') {
      targetStatus = 'PUBLISHED';
    }

    const existingRes = await db.query('SELECT * FROM events WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    const current = existingRes.rows[0];

    const actorUserId = extractActorUserId(req);
    const effectiveApprovedBy = actorUserId || safeApprovedBy;
    if (targetStatus === 'PUBLISHED') {
      const actor = await resolveActorContext(actorUserId, current.organization_id);
      if (!actor || actor.inactive || !actor.isAdmin) {
        return res.status(403).json({
          error: 'Action restricted: Publishing events is reserved for Student Affairs Admin.',
        });
      }
    } else {
      const permCheck = await requireOfficerPermission({
        actorUserId,
        organizationId: current.organization_id,
        permission: 'reviewEvents',
        allowAdviser: true,
      });
      if (!permCheck.allowed) {
        return res.status(permCheck.status).json({ error: permCheck.error });
      }
    }

    await db.query(
      `UPDATE events
          SET status = $2::event_status,
              approved_by = COALESCE($3, approved_by),
              approved_at = CASE WHEN $2 IN ('APPROVED'::event_status, 'PUBLISHED'::event_status) THEN COALESCE(approved_at, now()) ELSE approved_at END,
              review_remarks = CASE WHEN $4::text IS NOT NULL AND $4::text != '' THEN $4 ELSE review_remarks END
        WHERE id = $1`,
      [id, targetStatus, effectiveApprovedBy, review_remarks ? String(review_remarks).trim() : null]
    );

    const fullEvent = await db.query(`${EVENT_SELECT_QUERY} WHERE e.id = $1`, [id]);
    const eventRow = fullEvent.rows[0];
    const orgDisplayName = eventRow.organization_name || eventRow.organization_acronym || 'Organization';

    // If transitioned to PUBLISHED and wasn't already PUBLISHED, notify students, officer, adviser
    if (targetStatus === 'PUBLISHED' && current.status !== 'PUBLISHED') {
      await notifyStudentsForEvent(eventRow);
      if (eventRow.created_by) {
        await notifyUser(eventRow.created_by, {
          type: 'EVENT',
          title: `Event Approved & Published: ${eventRow.title}`,
          message: `Your event proposal "${eventRow.title}" has been approved and published!`,
        });
      }
      await notifyAdvisersForOrg(eventRow.organization_id, {
        type: 'EVENT',
        title: `Event Published: ${eventRow.title}`,
        message: `Event "${eventRow.title}" for ${orgDisplayName} is now published on the portal.`,
      });
      await recordAuditLog({
        userId: safeApprovedBy,
        action: 'PUBLISH_EVENT',
        entity: 'events',
        entityId: eventRow.id,
        metadata: {
          title: eventRow.title,
          organization_id: eventRow.organization_id,
          description: `Published event "${eventRow.title}" for ${orgDisplayName}`,
        },
        req,
      });
    } else if (targetStatus === 'APPROVED' && current.status !== 'APPROVED') {
      // 1. Notify officer that adviser endorsed the event proposal
      if (eventRow.created_by) {
        await notifyUser(eventRow.created_by, {
          type: 'EVENT_REVIEW',
          title: `Event Proposal Endorsed: ${eventRow.title}`,
          message: `Faculty adviser approved/endorsed your event "${eventRow.title}". It has been submitted for administration review.`,
        });
      }
      // 2. Notify admins that event is endorsed and awaiting admin action
      await notifyAdmins({
        type: 'APPROVAL',
        title: `Event Proposal Endorsed: ${eventRow.title}`,
        message: `Faculty adviser endorsed event proposal "${eventRow.title}" for ${orgDisplayName}. Awaiting admin review.`,
      });
      await recordAuditLog({
        userId: safeApprovedBy || null,
        action: 'ENDORSE_EVENT',
        entity: 'events',
        entityId: eventRow.id,
        metadata: {
          title: eventRow.title,
          organization_id: eventRow.organization_id,
          description: `Endorsed event proposal "${eventRow.title}" for ${orgDisplayName}`,
        },
        req,
      });
    } else if ((targetStatus === 'CANCELLED' || targetStatus === 'DRAFT') && current.status !== targetStatus) {
      // Event returned or rejected
      if (eventRow.created_by) {
        await notifyUser(eventRow.created_by, {
          type: 'EVENT_REVIEW',
          title: `Event Proposal Returned: ${eventRow.title}`,
          message: `Your event proposal "${eventRow.title}" was returned by the faculty adviser for revisions.${review_remarks ? ` Remarks: ${review_remarks}` : ''}`,
        });
      }
      await recordAuditLog({
        userId: safeApprovedBy || null,
        action: 'RETURN_EVENT',
        entity: 'events',
        entityId: eventRow.id,
        metadata: {
          title: eventRow.title,
          organization_id: eventRow.organization_id,
          status: targetStatus,
          remarks: review_remarks,
          description: `Returned event proposal "${eventRow.title}" for revisions${review_remarks ? `: ${review_remarks}` : ''}`,
        },
        req,
      });
    }

    res.json(eventRow);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/events/:id — Update event information, approval metadata, or status
router.put('/:id', async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid event ID is required.' });
    }
    const {
      title,
      description,
      category,
      location,
      venue,
      start_date,
      start_datetime,
      end_date,
      end_datetime,
      max_participants,
      capacity,
      target_audience,
      targetAudience,
      registration_deadline,
      registrationDeadline,
      budget,
      compliance_file_name,
      complianceFileName,
      compliance_file_data,
      complianceFileData,
      image_name,
      imageName,
      image_data,
      imageData,
      remove_image,
      removeImage,
      supporting_documents,
      supportingDocuments,
      status,
      approved_by,
      approved_at,
    } = req.body;

    const existingRes = await db.query('SELECT * FROM events WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    const current = existingRes.rows[0];

    const inputStart = start_date || start_datetime;
    const inputEnd = end_date || end_datetime;
    const inputLoc = location !== undefined ? location : venue;
    const inputMax = max_participants !== undefined ? max_participants : capacity;

    const nextStart = inputStart ? new Date(inputStart) : new Date(current.start_date);
    if (Number.isNaN(nextStart.getTime())) {
      return res.status(400).json({ error: 'Invalid event start date or time.' });
    }
    const nextEnd = inputEnd ? new Date(inputEnd) : new Date(current.end_date);
    if (Number.isNaN(nextEnd.getTime())) {
      return res.status(400).json({ error: 'Invalid event end date or time.' });
    }
    if (nextEnd < nextStart) {
      return res.status(400).json({ error: 'Event end date and time must be on or after the start date and time.' });
    }

    const nextStatus = status ? normalizeEventStatus(status) : current.status;
    const nextMaxPart = inputMax !== undefined
      ? (inputMax && Number(inputMax) > 0 ? Number(inputMax) : null)
      : current.max_participants;
    const rawAud = target_audience !== undefined ? target_audience : targetAudience;
    const nextAudience = rawAud !== undefined ? (rawAud ? String(rawAud).trim() : null) : current.target_audience;
    const rawDeadline = registration_deadline !== undefined ? registration_deadline : registrationDeadline;
    const nextDeadline = rawDeadline !== undefined
      ? (rawDeadline && !Number.isNaN(new Date(rawDeadline).getTime()) ? String(rawDeadline).slice(0, 10) : null)
      : current.registration_deadline;
    const nextBudget = budget !== undefined
      ? (budget !== null && budget !== '' && Number.isFinite(Number(budget)) ? Number(budget) : null)
      : current.budget;
    const nextRemarks = nextStatus === 'SUBMITTED' && current.status === 'DRAFT' ? null : current.review_remarks;

    const rawComplianceName = compliance_file_name !== undefined ? compliance_file_name : complianceFileName;
    const rawComplianceData = compliance_file_data !== undefined ? compliance_file_data : complianceFileData;
    const rawImageName = image_name !== undefined ? image_name : imageName;
    const rawImageData = image_data !== undefined ? image_data : imageData;
    const shouldRemoveImage = Boolean(remove_image || removeImage) || rawImageData === null;
    const rawSupporting = supporting_documents !== undefined ? supporting_documents : supportingDocuments;

    const nextComplianceName = rawComplianceName !== undefined
      ? (rawComplianceName ? String(rawComplianceName).trim() : null)
      : current.compliance_file_name;
    // Preserve stored file bytes on metadata edits unless replaced or cleared
    const nextComplianceData = rawComplianceData
      ? rawComplianceData
      : (!nextComplianceName || nextComplianceName !== current.compliance_file_name
        ? null
        : current.compliance_file_data);
    const nextSupportingDocs = (rawSupporting !== undefined || rawComplianceName !== undefined)
      ? normalizeSupportingDocs(rawSupporting !== undefined ? rawSupporting : current.supporting_documents, nextComplianceName)
      : (Array.isArray(current.supporting_documents) ? current.supporting_documents : []);

    let nextImageName = current.image_name || null;
    let nextImageData = current.image_data || null;
    if (shouldRemoveImage) {
      nextImageName = null;
      nextImageData = null;
    } else if (rawImageData !== undefined && rawImageData !== '') {
      const imageValidation = validateEventImagePayload(
        rawImageName !== undefined ? rawImageName : current.image_name,
        rawImageData
      );
      if (!imageValidation.ok) {
        return res.status(400).json({ error: imageValidation.error });
      }
      nextImageName = imageValidation.fileName;
      nextImageData = imageValidation.dataUrl;
    }

    const nextApprovedBy = approved_by !== undefined ? resolvePositiveInt(approved_by) : current.approved_by;
    const nextApprovedAt = approved_at !== undefined
      ? approved_at
      : (['APPROVED', 'PUBLISHED'].includes(nextStatus) && !current.approved_at ? new Date().toISOString() : current.approved_at);

    const actorUserId = extractActorUserId(req, [req.body?.updated_by, req.body?.user_id, req.body?.created_by, approved_by]);
    const isBudgetOnlyUpdate =
      budget !== undefined &&
      title === undefined &&
      description === undefined &&
      category === undefined &&
      inputLoc === undefined &&
      inputStart === undefined &&
      inputEnd === undefined &&
      inputMax === undefined &&
      rawAud === undefined &&
      rawDeadline === undefined &&
      rawComplianceName === undefined &&
      rawComplianceData === undefined &&
      rawImageName === undefined &&
      rawImageData === undefined &&
      !shouldRemoveImage &&
      rawSupporting === undefined &&
      status === undefined;

    if (nextStatus === 'PUBLISHED') {
      const actor = await resolveActorContext(actorUserId, current.organization_id);
      if (!actor || actor.inactive || !actor.isAdmin) {
        return res.status(403).json({
          error: 'Action restricted: Publishing events is reserved for Student Affairs Admin.',
        });
      }
    } else if (nextStatus === 'APPROVED' && current.status !== 'APPROVED') {
      const permCheck = await requireOfficerPermission({
        actorUserId,
        organizationId: current.organization_id,
        permission: 'reviewEvents',
        allowAdviser: true,
      });
      if (!permCheck.allowed) {
        return res.status(permCheck.status).json({ error: permCheck.error });
      }
    } else if (
      ['APPROVED', 'PUBLISHED', 'COMPLETED', 'CANCELLED'].includes(current.status) ||
      ['COMPLETED', 'CANCELLED'].includes(nextStatus)
    ) {
      const permCheck = await requireOfficerPermission({
        actorUserId,
        organizationId: current.organization_id,
        permission: 'reviewEvents',
        allowAdviser: true,
      });
      if (!permCheck.allowed) {
        return res.status(permCheck.status).json({ error: permCheck.error });
      }
    } else if (isBudgetOnlyUpdate) {
      if (current.status !== 'DRAFT') {
        return res.status(400).json({
          error: 'Proposed budget can only be updated while an event proposal is in Draft or Returned status.',
        });
      }
      const permCheck = await requireOfficerPermission({
        actorUserId,
        organizationId: current.organization_id,
        permission: 'editEventBudget',
      });
      if (!permCheck.allowed) {
        return res.status(permCheck.status).json({ error: permCheck.error });
      }
    } else {
      const requiredPerm = nextStatus === 'SUBMITTED' ? 'submitEvents' : 'draftEvents';
      const permCheck = await requireOfficerPermission({
        actorUserId,
        organizationId: current.organization_id,
        permission: requiredPerm,
      });
      if (!permCheck.allowed) {
        return res.status(permCheck.status).json({ error: permCheck.error });
      }
    }

    await db.query(
      `UPDATE events
          SET title = $2,
              description = $3,
              category = $4,
              location = $5,
              start_date = $6,
              end_date = $7,
              max_participants = $8,
              target_audience = $9,
              registration_deadline = $10,
              budget = $11,
              review_remarks = $12,
              compliance_file_name = $13,
              compliance_file_data = $14,
              supporting_documents = $15::jsonb,
              status = $16::event_status,
              approved_by = $17,
              approved_at = $18,
              image_name = $19,
              image_data = $20,
              updated_at = now()
        WHERE id = $1`,
      [
        id,
        title ? title.trim() : current.title,
        description !== undefined ? description : current.description,
        category !== undefined ? (category ? String(category).trim() : null) : current.category,
        inputLoc !== undefined ? (inputLoc ? inputLoc.trim() : null) : current.location,
        nextStart.toISOString(),
        nextEnd.toISOString(),
        nextMaxPart,
        nextAudience,
        nextDeadline,
        nextBudget,
        nextRemarks,
        nextComplianceName,
        nextComplianceData,
        JSON.stringify(nextSupportingDocs),
        nextStatus,
        nextApprovedBy,
        nextApprovedAt,
        nextImageName,
        nextImageData,
      ]
    );

    const fullEvent = await db.query(`${EVENT_SELECT_QUERY} WHERE e.id = $1`, [id]);
    const eventRow = fullEvent.rows[0];

    // If transitioned to PUBLISHED, notify students, officer, adviser
    if (nextStatus === 'PUBLISHED' && current.status !== 'PUBLISHED') {
      await notifyStudentsForEvent(eventRow);
      if (eventRow.created_by) {
        await notifyUser(eventRow.created_by, {
          type: 'EVENT',
          title: `Event Approved & Published: ${eventRow.title}`,
          message: `Your event proposal "${eventRow.title}" has been published.`,
        });
      }
      await notifyAdvisersForOrg(eventRow.organization_id, {
        type: 'EVENT',
        title: `Event Published: ${eventRow.title}`,
        message: `Event "${eventRow.title}" for ${eventRow.organization_name || 'Organization'} is now published.`,
      });
    } else if (nextStatus === 'SUBMITTED' && current.status !== 'SUBMITTED') {
      // Re-submitted proposal
      await notifyAdvisersForOrg(eventRow.organization_id, {
        type: 'APPROVAL',
        title: `Event Proposal Submitted: ${eventRow.title}`,
        message: `An updated event proposal "${eventRow.title}" for ${eventRow.organization_name || 'Organization'} was submitted for review.`,
      });
      if (eventRow.created_by) {
        await notifyUser(eventRow.created_by, {
          type: 'CONFIRMATION',
          title: `Submission Confirmed: ${eventRow.title}`,
          message: `Your updated event proposal "${eventRow.title}" was submitted for faculty adviser review.`,
        });
      }
    }

    await recordAuditLog({
      userId: resolvePositiveInt(approved_by || req.body?.user_id || req.body?.updated_by) || eventRow.created_by || null,
      action: nextStatus !== current.status ? 'UPDATE_EVENT_STATUS' : 'UPDATE_EVENT',
      entity: 'events',
      entityId: eventRow.id,
      metadata: {
        title: eventRow.title,
        organization_id: eventRow.organization_id,
        status: nextStatus,
        previous_status: current.status,
        description: nextStatus !== current.status
          ? `Updated event "${eventRow.title}" status to ${nextStatus}`
          : `Updated details for event "${eventRow.title}"`,
      },
      req,
    });

    res.json(eventRow);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/events/:id — Delete an event
router.delete('/:id', async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid event ID is required.' });
    }
    const existing = await db.query('SELECT title, organization_id, status, created_by FROM events WHERE id = $1', [id]);
    const eventData = existing.rows[0];
    if (!eventData) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const actorUserId = extractActorUserId(req);
    const permCheck = await requireOfficerPermission({
      actorUserId,
      organizationId: eventData.organization_id,
      permission: 'deleteEvents',
    });
    if (!permCheck.allowed) {
      return res.status(permCheck.status).json({ error: permCheck.error });
    }

    const currentStatus = String(eventData.status || '').toUpperCase();
    if (!permCheck.actor?.isAdmin && ['APPROVED', 'PUBLISHED', 'COMPLETED'].includes(currentStatus)) {
      return res.status(400).json({
        error: `Cannot delete an event that is already ${currentStatus}. Only Draft, Submitted, or Cancelled events may be deleted by officers.`,
      });
    }

    await db.query('DELETE FROM events WHERE id = $1', [id]);

    await recordAuditLog({
      userId: actorUserId || null,
      action: 'DELETE_EVENT',
      entity: 'events',
      entityId: id,
      metadata: {
        title: eventData.title,
        organization_id: eventData.organization_id,
        status: eventData.status,
        description: `Deleted event "${eventData.title}"`,
      },
      req,
    });

    res.json({ deleted: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
