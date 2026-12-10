/**
 * Student Organizations Routes (backend/routes/organizations.js)
 *
 * Links to `organizations` and `organization_advisers` tables in
 * ../database/student_org_db.sql, enforcing `chk_org_scope` and
 * `fk_org_department_college`.
 */
const express = require('express');
const router = express.Router();
const db = require('../db');
const {
  notifyUser,
  notifyAdvisersForOrg,
  notifyAdmins,
  recordAuditLog,
} = require('../notificationsHelper');
const {
  extractActorUserId,
  resolveActorContext,
  requireOfficerPermission,
} = require('../officerPermissions');
const { requireAuth, requireAdmin, requireAdviserOrAdmin } = require('../auth');
const {
  loadStudentAcademicProfile,
  checkOrganizationAcademicEligibility,
} = require('../memberEligibility');

const VALID_ORG_TYPES = [
  'STUDENT_COUNCIL',
  'ACADEMIC',
  'RELIGIOUS',
  'CULTURAL',
  'SPORTS_RECREATION',
  'SPORTS',
  'SOCIO_CIVIC',
  'SPECIAL_INTEREST',
  'PUBLICATION',
  'TECHNOLOGY',
  'LEADERSHIP',
  'OTHER',
];

const VALID_ORG_SCOPES = ['UNIVERSITY', 'COLLEGE', 'DEPARTMENT'];
const VALID_ORG_STATUSES = ['PENDING', 'ACTIVE', 'INACTIVE', 'SUSPENDED'];
const VALID_EDUCATION_LEVELS = ['UNDERGRADUATE', 'GRADUATE'];
const VALID_PRIVATE_ACCESS_MODES = ['INVITE_ONLY', 'ACCESS_CODE', 'ELIGIBLE_ONLY'];

function normalizeMembershipType(input, fallback = 'WIDE') {
  if (input === undefined || input === null || String(input).trim() === '') {
    return { value: fallback || 'WIDE' };
  }
  const upper = String(input).trim().toUpperCase().replace(/[\s/-]+/g, '_');
  if (upper === 'WIDE' || upper === 'WIDE_ORGANIZATION' || upper === 'OPEN') {
    return { value: 'WIDE' };
  }
  if (upper === 'PRIVATE' || upper === 'PRIVATE_ORGANIZATION' || upper === 'RESTRICTED') {
    return { value: 'PRIVATE' };
  }
  if (
    upper === 'OFFICER_ONLY' ||
    upper === 'OFFICER_ACCEPTING_ONLY' ||
    upper === 'OFFICER_ACCEPTING_ONLY_ORGANIZATION' ||
    upper === 'OFFICERS_ONLY'
  ) {
    return { value: 'OFFICER_ONLY' };
  }
  return {
    error: "Invalid membership_type. Allowed values are 'WIDE', 'PRIVATE', or 'OFFICER_ONLY'.",
  };
}

function normalizePrivateAccessConfig(body = {}, fallback = {}, membershipType = 'WIDE') {
  const rawMode = body.private_access_mode !== undefined ? body.private_access_mode : body.privateAccessMode;
  const rawCode = body.private_access_code !== undefined ? body.private_access_code : body.privateAccessCode;
  const rawNotes = body.private_access_notes !== undefined ? body.private_access_notes : body.privateAccessNotes;

  if (membershipType !== 'PRIVATE') {
    return {
      private_access_mode: 'INVITE_ONLY',
      private_access_code: null,
      private_access_notes: rawNotes !== undefined ? (String(rawNotes || '').trim() || null) : null,
    };
  }

  let mode = fallback.private_access_mode || 'INVITE_ONLY';
  if (rawMode !== undefined && rawMode !== null && String(rawMode).trim() !== '') {
    const upper = String(rawMode).trim().toUpperCase().replace(/[\s/-]+/g, '_');
    if (!VALID_PRIVATE_ACCESS_MODES.includes(upper)) {
      return {
        error: "Invalid private_access_mode. Allowed values are 'INVITE_ONLY', 'ACCESS_CODE', or 'ELIGIBLE_ONLY'.",
      };
    }
    mode = upper;
  }

  let code = fallback.private_access_code ?? null;
  if (rawCode !== undefined) {
    code = rawCode ? String(rawCode).trim() : null;
  }
  if (mode === 'ACCESS_CODE') {
    if (!code || code.length < 4 || code.length > 64) {
      return {
        error: 'Private organizations with Access Code mode require an access code between 4 and 64 characters.',
      };
    }
  } else {
    code = null;
  }

  const notes = rawNotes !== undefined
    ? (String(rawNotes || '').trim() || null)
    : (fallback.private_access_notes ?? null);

  return {
    private_access_mode: mode,
    private_access_code: code,
    private_access_notes: notes,
  };
}

function sanitizeOrganizationRow(row, allowPrivateCode = false) {
  if (!row) return row;
  const hasCode = Boolean(
    row.has_private_access_code !== undefined
      ? row.has_private_access_code
      : (row.private_access_code && String(row.private_access_code).trim() !== '')
  );
  return {
    ...row,
    membership_type: row.membership_type || 'WIDE',
    private_access_mode: row.private_access_mode || 'INVITE_ONLY',
    has_private_access_code: hasCode,
    private_access_code: allowPrivateCode ? (row.private_access_code || null) : null,
  };
}

async function resolvePrivateCodeVisibility(req, specificOrgId = null) {
  const actorUserId = extractActorUserId(req);
  if (!actorUserId) {
    return { canSeeAll: false, allowedOrgIds: new Set() };
  }
  const actor = await resolveActorContext(actorUserId, specificOrgId);
  if (!actor || actor.inactive) {
    return { canSeeAll: false, allowedOrgIds: new Set() };
  }
  if (actor.isAdmin) {
    return { canSeeAll: true, allowedOrgIds: new Set() };
  }
  const allowedOrgIds = new Set();
  if (specificOrgId) {
    if (actor.effectivePermissions?.manageOrgSettings) {
      allowedOrgIds.add(Number(specificOrgId));
    }
    return { canSeeAll: false, allowedOrgIds };
  }
  if (actor.user.student_id) {
    const memRes = await db.query(
      `SELECT organization_id FROM organization_members
        WHERE student_id = $1 AND status = 'ACTIVE' AND position != 'MEMBER'`,
      [actor.user.student_id]
    );
    for (const row of memRes.rows || []) {
      const orgActor = await resolveActorContext(actorUserId, row.organization_id);
      if (orgActor?.effectivePermissions?.manageOrgSettings) {
        allowedOrgIds.add(Number(row.organization_id));
      }
    }
  }
  if (actor.user.adviser_id) {
    const advRes = await db.query(
      `SELECT organization_id FROM organization_advisers
        WHERE adviser_id = $1 AND ended_at IS NULL`,
      [actor.user.adviser_id]
    );
    for (const row of advRes.rows || []) {
      const orgActor = await resolveActorContext(actorUserId, row.organization_id);
      if (orgActor?.effectivePermissions?.manageOrgSettings) {
        allowedOrgIds.add(Number(row.organization_id));
      }
    }
  }
  return { canSeeAll: false, allowedOrgIds };
}

function resolvePositiveInt(val) {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function parseYearLevel(raw, fallback) {
  if (raw === undefined) return fallback ?? null;
  if (raw === null || String(raw).trim() === '') return null;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > 6) return NaN;
  return num;
}

function normalizeEligibility(body = {}, fallback = {}) {
  let eligibleLevel = fallback.eligible_level ?? 'UNDERGRADUATE';
  if (body.eligible_level !== undefined) {
    if (body.eligible_level === null || String(body.eligible_level).trim() === '') {
      eligibleLevel = null;
    } else {
      const upper = String(body.eligible_level).trim().toUpperCase();
      if (!VALID_EDUCATION_LEVELS.includes(upper)) {
        return { error: 'eligible_level must be UNDERGRADUATE or GRADUATE.' };
      }
      eligibleLevel = upper;
    }
  }

  const minYearLevel = parseYearLevel(body.min_year_level, fallback.min_year_level);
  const maxYearLevel = parseYearLevel(body.max_year_level, fallback.max_year_level);
  if (Number.isNaN(minYearLevel) || Number.isNaN(maxYearLevel)) {
    return { error: 'Year level eligibility bounds must be integers between 1 and 6.' };
  }
  if (minYearLevel !== null && maxYearLevel !== null && minYearLevel > maxYearLevel) {
    return { error: 'Minimum year level cannot exceed maximum year level.' };
  }

  const eligibilityNotes = body.eligibility_notes !== undefined
    ? (body.eligibility_notes ? String(body.eligibility_notes).trim() : null)
    : (fallback.eligibility_notes ?? null);

  return {
    eligible_level: eligibleLevel,
    min_year_level: minYearLevel,
    max_year_level: maxYearLevel,
    eligibility_notes: eligibilityNotes,
  };
}

function normalizeOrgType(input) {
  if (!input) return 'OTHER';
  const upper = String(input).trim().toUpperCase().replace(/[\s/-]+/g, '_');
  if (VALID_ORG_TYPES.includes(upper)) return upper;
  if (upper === 'SPORTS_AND_RECREATION' || upper === 'SPORTS_&_RECREATION' || upper === 'RECREATION') return 'SPORTS_RECREATION';
  if (upper === 'SPORTS') return 'SPORTS';
  if (upper === 'SOCIOCIVIC') return 'SOCIO_CIVIC';
  if (upper === 'COUNCIL') return 'STUDENT_COUNCIL';
  if (upper === 'TECH') return 'TECHNOLOGY';
  if (upper === 'LEADERS') return 'LEADERSHIP';
  return 'OTHER';
}

const ORG_SELECT_QUERY = `
  SELECT o.*,
         c.name AS college_name,
         c.acronym AS college_acronym,
         d.name AS department_name,
         d.acronym AS department_acronym,
         oa.adviser_id AS current_adviser_id,
         oa.adviser_id AS adviser_id,
         a.title AS adviser_title,
         au.id AS adviser_user_id,
         CASE 
           WHEN au.id IS NOT NULL THEN 
             TRIM(
               CONCAT_WS(' ', a.title, au.first_name, au.middle_name, au.last_name) || 
               CASE 
                 WHEN au.suffix IS NULL OR au.suffix = '' THEN ''
                 WHEN au.suffix ILIKE 'Jr%' OR au.suffix ILIKE 'Sr%' THEN ' ' || au.suffix
                 ELSE ', ' || au.suffix
               END
             )
           ELSE NULL 
         END AS adviser_name,
         au.email AS adviser_email,
         cu.email AS created_by_email,
         CASE WHEN cu.id IS NOT NULL THEN (cu.last_name || ', ' || cu.first_name || COALESCE(' ' || cu.suffix, '')) ELSE NULL END AS created_by_name,
         CASE WHEN apu.id IS NOT NULL THEN (apu.last_name || ', ' || apu.first_name || COALESCE(' ' || apu.suffix, '')) ELSE NULL END AS approved_by_name,
         (o.private_access_code IS NOT NULL AND o.private_access_code != '') AS has_private_access_code,
         (SELECT COUNT(*)::int FROM organization_members om WHERE om.organization_id = o.id AND om.status = 'ACTIVE') AS active_members,
         (SELECT COUNT(*)::int FROM organization_members om WHERE om.organization_id = o.id AND om.status = 'ACTIVE' AND om.position != 'MEMBER') AS active_officers,
         (SELECT COUNT(*)::int FROM organization_members om WHERE om.organization_id = o.id AND om.status = 'ACTIVE' AND om.position = 'MEMBER') AS regular_members,
         (SELECT COUNT(*)::int FROM events ev WHERE ev.organization_id = o.id AND ev.status IN ('APPROVED', 'PUBLISHED')) AS upcoming_events_count
    FROM organizations o
    LEFT JOIN colleges c ON c.id = o.college_id
    LEFT JOIN departments d ON d.id = o.department_id
    LEFT JOIN organization_advisers oa ON oa.organization_id = o.id AND oa.ended_at IS NULL
    LEFT JOIN advisers a ON a.id = oa.adviser_id
    LEFT JOIN users au ON au.id = a.user_id
    LEFT JOIN users cu ON cu.id = o.created_by
    LEFT JOIN users apu ON apu.id = o.approved_by
`;

// GET /api/organizations — Fetch organizations with college, department, and current adviser metadata
router.get('/', async (req, res) => {
  try {
    const {
      status,
      all,
      scope,
      org_type,
      membership_type,
      college_id,
      department_id,
      eligible_only,
      eligibleOnly,
    } = req.query;
    const filterEligibleOnly = String(eligible_only ?? eligibleOnly ?? '').toLowerCase() === 'true';

    let studentAcademicProfile = null;
    if (filterEligibleOnly) {
      const actorUserId = extractActorUserId(req);
      const actor = actorUserId ? await resolveActorContext(actorUserId, null) : null;
      if (!actor || actor.inactive) {
        return res.status(401).json({ error: 'Authentication is required to filter eligible organizations.' });
      }
      if (!actor.isAdmin && !actor.isAdviser) {
        if (!actor.user?.student_id) {
          return res.json([]);
        }
        studentAcademicProfile = await loadStudentAcademicProfile(actor.user.student_id);
        if (!studentAcademicProfile) {
          return res.json([]);
        }
      }
    }

    let queryText = ORG_SELECT_QUERY;
    const conditions = [];
    const params = [];

    if (all !== 'true' && status !== 'ALL') {
      const filterStatus = status || 'ACTIVE';
      params.push(filterStatus);
      conditions.push(`o.status = $${params.length}`);
    }
    if (scope) {
      params.push(String(scope).toUpperCase());
      conditions.push(`o.scope = $${params.length}`);
    }
    if (org_type) {
      params.push(normalizeOrgType(org_type));
      conditions.push(`o.org_type = $${params.length}`);
    }
    if (membership_type) {
      const normType = normalizeMembershipType(membership_type);
      if (normType.error) {
        return res.status(400).json({ error: normType.error });
      }
      params.push(normType.value);
      conditions.push(`o.membership_type = $${params.length}`);
    }
    if (college_id) {
      params.push(Number(college_id));
      conditions.push(`o.college_id = $${params.length}`);
    }
    if (department_id) {
      params.push(Number(department_id));
      conditions.push(`o.department_id = $${params.length}`);
    }

    if (conditions.length > 0) {
      queryText += ` WHERE ${conditions.join(' AND ')}`;
    }

    queryText += ' ORDER BY o.name ASC';

    const result = await db.query(queryText, params);
    let rows = result.rows;
    if (filterEligibleOnly && studentAcademicProfile) {
      rows = rows.filter((row) => checkOrganizationAcademicEligibility(row, studentAcademicProfile).ok);
    }
    const visibility = await resolvePrivateCodeVisibility(req);
    const sanitized = rows.map((row) =>
      sanitizeOrganizationRow(row, visibility.canSeeAll || visibility.allowedOrgIds.has(Number(row.id)))
    );
    res.json(sanitized);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/organizations/requests — List organization governance / deactivation requests
router.get('/requests', requireAuth, async (req, res) => {
  try {
    const { organization_id, status } = req.query;
    const isAdminOrAdviser = Boolean(req.actor?.isAdminOrCoordinator || req.actor?.isAdviser);
    const requestedOrgId = organization_id ? resolvePositiveInt(organization_id) : null;
    if (organization_id && !requestedOrgId) {
      return res.status(400).json({ error: 'Valid organization_id is required.' });
    }

    let queryText = `
      SELECT r.*,
             o.name AS organization_name,
             o.acronym AS organization_acronym,
             req_user.first_name AS requester_first_name,
             req_user.last_name  AS requester_last_name,
             CASE WHEN req_user.id IS NOT NULL THEN (req_user.last_name || ', ' || req_user.first_name || COALESCE(' ' || req_user.suffix, '')) ELSE NULL END AS requester_name,
             rev_user.first_name AS reviewer_first_name,
             rev_user.last_name  AS reviewer_last_name,
             CASE WHEN rev_user.id IS NOT NULL THEN (rev_user.last_name || ', ' || rev_user.first_name || COALESCE(' ' || rev_user.suffix, '')) ELSE NULL END AS reviewer_name
        FROM organization_requests r
        JOIN organizations o ON o.id = r.organization_id
   LEFT JOIN users req_user ON req_user.id = r.requested_by
   LEFT JOIN users rev_user ON rev_user.id = r.reviewed_by
       WHERE 1=1
    `;
    const params = [];

    if (!isAdminOrAdviser) {
      // Officers can view governance/deactivation requests strictly for organizations they actively serve
      params.push(req.actor.id);
      queryText += ` AND r.organization_id IN (
        SELECT om.organization_id
          FROM organization_members om
          JOIN students s ON s.id = om.student_id
         WHERE s.user_id = $${params.length}
           AND om.status = 'ACTIVE'
           AND om.position != 'MEMBER'::member_position
      )`;
    }

    if (requestedOrgId) {
      params.push(requestedOrgId);
      queryText += ` AND r.organization_id = $${params.length}`;
    }
    if (status) {
      params.push(String(status).toUpperCase());
      queryText += ` AND r.status = $${params.length}`;
    }
    queryText += ' ORDER BY r.created_at DESC';
    const result = await db.query(queryText, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/organizations/:id/requests — Submit a governance / deactivation request for approval
router.post('/:id/requests', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { request_type, requested_by, reason } = req.body || {};
    const cleanReason = String(reason || '').trim();
    const normalizedType = String(request_type || 'DEACTIVATION').trim().toUpperCase();

    if (!cleanReason) {
      return res.status(400).json({ error: 'A detailed reason is required.' });
    }

    const orgRes = await db.query('SELECT id, name FROM organizations WHERE id = $1', [id]);
    if (orgRes.rows.length === 0) {
      return res.status(404).json({ error: 'Organization not found.' });
    }
    const orgName = orgRes.rows[0].name;

    const permCheck = await requireOfficerPermission({
      actorUserId: extractActorUserId(req, [requested_by]),
      organizationId: id,
      permission: 'requestGovernanceChanges',
    });
    if (!permCheck.allowed) {
      return res.status(permCheck.status).json({ error: permCheck.error });
    }

    const result = await db.query(
      `INSERT INTO organization_requests (organization_id, request_type, requested_by, reason, status)
       VALUES ($1, $2, $3, $4, 'PENDING')
       RETURNING *`,
      [id, normalizedType, requested_by || null, cleanReason]
    );
    const created = result.rows[0];

    await notifyAdmins({
      type: 'APPROVAL',
      title: `Organization ${normalizedType === 'DEACTIVATION' ? 'Deactivation' : normalizedType} Request: ${orgName}`,
      message: `An officer of "${orgName}" requested organization ${normalizedType.toLowerCase()}. Reason: "${cleanReason}"`,
    });
    await notifyAdvisersForOrg(id, {
      type: 'ORGANIZATION_UPDATE',
      title: `Deactivation Requested: ${orgName}`,
      message: `An officer submitted an organization ${normalizedType.toLowerCase()} request for "${orgName}". Pending Student Affairs review.`,
    });
    if (requested_by) {
      await notifyUser(requested_by, {
        type: 'CONFIRMATION',
        title: `Request Submitted: ${orgName}`,
        message: `Your organization ${normalizedType.toLowerCase()} request for "${orgName}" (#REQ-${created.id}) is pending Student Affairs review.`,
      });
    }
    await recordAuditLog({
      userId: requested_by || null,
      action: `REQUEST_${normalizedType}`,
      entity: 'organization_requests',
      entityId: created.id,
      metadata: {
        organization_id: Number(id),
        request_type: normalizedType,
        reason: cleanReason,
        description: `Submitted ${normalizedType.toLowerCase()} request #${created.id} for "${orgName}"`,
      },
      req,
    });

    res.status(201).json(created);
  } catch (err) {
    console.error(err);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A pending request of this type already exists for this organization.' });
    }
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/organizations/requests/:requestId/review — Approve or reject a deactivation/governance request
router.put('/requests/:requestId/review', requireAdviserOrAdmin, async (req, res) => {
  const client = await db.pool.connect();
  try {
    const { requestId } = req.params;
    const { status, reviewed_by, review_remarks } = req.body || {};
    const normalizedStatus = String(status || '').trim().toUpperCase();

    if (!['APPROVED', 'REJECTED', 'CANCELLED'].includes(normalizedStatus)) {
      return res.status(400).json({ error: "status must be 'APPROVED', 'REJECTED', or 'CANCELLED'" });
    }

    const reviewActor = await resolveActorContext(extractActorUserId(req, [reviewed_by]), null);
    if (!reviewActor || reviewActor.inactive || (!reviewActor.isAdmin && !reviewActor.isCoordinator)) {
      return res.status(403).json({
        error: 'Action restricted: Reviewing organization governance/deactivation requests is reserved for Student Affairs Admin.',
      });
    }

    await client.query('BEGIN');
    const reqRes = await client.query(
      `UPDATE organization_requests
          SET status = $2,
              reviewed_by = $3,
              review_remarks = $4,
              reviewed_at = now()
        WHERE id = $1 AND status = 'PENDING'
        RETURNING *`,
      [requestId, normalizedStatus, reviewed_by || null, review_remarks ? String(review_remarks).trim() : null]
    );
    if (reqRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Pending organization request not found.' });
    }
    const requestRow = reqRes.rows[0];

    if (normalizedStatus === 'APPROVED' && requestRow.request_type === 'DEACTIVATION') {
      await client.query(
        `UPDATE organizations
            SET status = 'INACTIVE'::org_status,
                approved_by = COALESCE($2, approved_by),
                updated_at = now()
          WHERE id = $1`,
        [requestRow.organization_id, reviewed_by || null]
      );
    }
    await client.query('COMMIT');

    const orgRes = await db.query('SELECT name FROM organizations WHERE id = $1', [requestRow.organization_id]);
    const orgName = orgRes.rows[0]?.name || 'Organization';

    if (requestRow.requested_by) {
      await notifyUser(requestRow.requested_by, {
        type: 'ORGANIZATION_UPDATE',
        title: `Deactivation Request ${normalizedStatus}: ${orgName}`,
        message: `Your organization deactivation request for "${orgName}" was ${normalizedStatus.toLowerCase()} by Student Affairs.${review_remarks ? ` Remarks: ${review_remarks}` : ''}`,
      });
    }
    await notifyAdvisersForOrg(requestRow.organization_id, {
      type: 'ORGANIZATION_UPDATE',
      title: `Deactivation Request ${normalizedStatus}: ${orgName}`,
      message: `Organization "${orgName}" deactivation request was ${normalizedStatus.toLowerCase()}.`,
    });
    await recordAuditLog({
      userId: reviewed_by || null,
      action: `REVIEW_DEACTIVATION_${normalizedStatus}`,
      entity: 'organization_requests',
      entityId: requestRow.id,
      metadata: {
        organization_id: requestRow.organization_id,
        status: normalizedStatus,
        review_remarks,
        description: `Reviewed deactivation request #${requestRow.id} for "${orgName}": ${normalizedStatus}`,
      },
      req,
    });

    res.json({ ok: true, request: requestRow });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// GET /api/organizations/:id — Fetch a single organization by ID
router.get('/:id', async (req, res) => {
  try {
    const orgId = resolvePositiveInt(req.params.id);
    if (!orgId) {
      return res.status(400).json({ error: 'Valid organization ID is required' });
    }
    const result = await db.query(`${ORG_SELECT_QUERY} WHERE o.id = $1`, [orgId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Organization not found' });
    }
    const visibility = await resolvePrivateCodeVisibility(req, orgId);
    res.json(
      sanitizeOrganizationRow(
        result.rows[0],
        visibility.canSeeAll || visibility.allowedOrgIds.has(Number(orgId))
      )
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/organizations — Propose/create an organization respecting chk_org_scope in database/student_org_db.sql
router.post('/', requireAuth, async (req, res) => {
  try {
    const {
      name,
      acronym,
      description,
      mission,
      vision,
      official_email,
      contact_number,
      social_media,
      logo,
      org_type,
      category,
      scope,
      college_id,
      college,
      department_id,
      department,
      created_by,
      adviser_id,
      status,
      membership_type,
      membershipType,
    } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Organization name is required' });
    }

    const membershipTypeCheck = normalizeMembershipType(
      membership_type !== undefined ? membership_type : membershipType,
      'WIDE'
    );
    if (membershipTypeCheck.error) {
      return res.status(400).json({ error: membershipTypeCheck.error });
    }
    const membershipTypeVal = membershipTypeCheck.value;

    const privateAccess = normalizePrivateAccessConfig(req.body, {}, membershipTypeVal);
    if (privateAccess.error) {
      return res.status(400).json({ error: privateAccess.error });
    }

    const actorCreatorId = extractActorUserId(req) || resolvePositiveInt(created_by);

    const eligibility = normalizeEligibility(req.body);
    if (eligibility.error) {
      return res.status(400).json({ error: eligibility.error });
    }

    let collegeIdVal = null;
    if (college_id !== undefined && college_id !== null && String(college_id).trim() !== '') {
      collegeIdVal = resolvePositiveInt(college_id);
      if (!collegeIdVal) {
        return res.status(400).json({ error: 'Valid college_id is required' });
      }
    }
    let departmentIdVal = null;
    if (department_id !== undefined && department_id !== null && String(department_id).trim() !== '') {
      departmentIdVal = resolvePositiveInt(department_id);
      if (!departmentIdVal) {
        return res.status(400).json({ error: 'Valid department_id is required' });
      }
    }

    if (!collegeIdVal && college && college !== 'University-Wide') {
      const colLookup = await db.query(
        'SELECT id FROM colleges WHERE lower(name) = lower($1) OR lower(acronym) = lower($1) LIMIT 1',
        [String(college).trim()]
      );
      if (colLookup.rows.length > 0) collegeIdVal = colLookup.rows[0].id;
    }

    if (!departmentIdVal && department) {
      const deptLookup = await db.query(
        'SELECT id, college_id FROM departments WHERE lower(name) = lower($1) OR lower(acronym) = lower($1) LIMIT 1',
        [String(department).trim()]
      );
      if (deptLookup.rows.length > 0) {
        departmentIdVal = deptLookup.rows[0].id;
        if (!collegeIdVal) collegeIdVal = deptLookup.rows[0].college_id;
      }
    }

    // Infer or normalize scope so it satisfies chk_org_scope in database/student_org_db.sql:
    // UNIVERSITY -> college_id IS NULL AND department_id IS NULL
    // COLLEGE    -> college_id IS NOT NULL AND department_id IS NULL
    // DEPARTMENT -> college_id IS NOT NULL AND department_id IS NOT NULL
    let orgScope = scope ? String(scope).toUpperCase() : null;
    if (!VALID_ORG_SCOPES.includes(orgScope)) {
      if (departmentIdVal && collegeIdVal) orgScope = 'DEPARTMENT';
      else if (collegeIdVal) orgScope = 'COLLEGE';
      else orgScope = 'UNIVERSITY';
    }

    if (orgScope === 'UNIVERSITY') {
      collegeIdVal = null;
      departmentIdVal = null;
    } else if (orgScope === 'COLLEGE') {
      departmentIdVal = null;
      if (!collegeIdVal) {
        const firstCol = await db.query('SELECT id FROM colleges ORDER BY id ASC LIMIT 1');
        if (firstCol.rows.length > 0) {
          collegeIdVal = firstCol.rows[0].id;
        } else {
          orgScope = 'UNIVERSITY';
        }
      }
    } else if (orgScope === 'DEPARTMENT') {
      if (departmentIdVal && !collegeIdVal) {
        const deptRes = await db.query('SELECT college_id FROM departments WHERE id = $1', [departmentIdVal]);
        if (deptRes.rows.length > 0) {
          collegeIdVal = deptRes.rows[0].college_id;
        }
      }
      if (!departmentIdVal || !collegeIdVal) {
        orgScope = collegeIdVal ? 'COLLEGE' : 'UNIVERSITY';
        departmentIdVal = null;
      }
    }

    const orgTypeVal = normalizeOrgType(org_type || category);
    const requestedOrgStatus = String(status || '').toUpperCase();
    const orgStatusVal =
      req.actor?.isAdminOrCoordinator && VALID_ORG_STATUSES.includes(requestedOrgStatus)
        ? requestedOrgStatus
        : 'PENDING';

    // ============================================================
    // [GOOGLE DRIVE API PLACEHOLDER — ORGANIZATION LOGO UPLOAD]
    // Insert Google Drive API upload logic here to upload the
    // organization logo image to Google Drive and store the
    // resulting Google Drive file URL in `logoUrl`.
    //
    //
    //
    // ============================================================
    const logoUrl = logo || null;
    const isApproved = orgStatusVal === 'ACTIVE';

    const insertRes = await db.query(
      `INSERT INTO organizations (
        name, acronym, description, mission, vision, official_email, contact_number, social_media,
        logo, org_type, category, scope,
        membership_type, private_access_mode, private_access_code, private_access_notes,
        college_id, department_id, eligible_level, min_year_level, max_year_level, eligibility_notes,
        created_by, status, approved_by, approved_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26)
      RETURNING id`,
      [
        name.trim(),
        acronym ? acronym.trim() : null,
        description || null,
        mission || null,
        vision || null,
        official_email || null,
        contact_number || null,
        social_media || null,
        logoUrl,
        orgTypeVal,
        category ? String(category).trim() : null,
        orgScope,
        membershipTypeVal,
        privateAccess.private_access_mode,
        privateAccess.private_access_code,
        privateAccess.private_access_notes,
        collegeIdVal,
        departmentIdVal,
        eligibility.eligible_level,
        eligibility.min_year_level,
        eligibility.max_year_level,
        eligibility.eligibility_notes,
        actorCreatorId || null,
        orgStatusVal,
        isApproved ? (actorCreatorId || null) : null,
        isApproved ? new Date() : null,
      ]
    );

    const createdOrgId = insertRes.rows[0].id;

    // Optionally link an initial adviser in organization_advisers
    if (adviser_id) {
      try {
        await db.query(
          `INSERT INTO organization_advisers (organization_id, adviser_id, assigned_by)
           VALUES ($1, $2, $3)`,
          [createdOrgId, adviser_id, created_by || null]
        );
      } catch (advErr) {
        console.warn('Notice: Could not link adviser to organization:', advErr.message);
      }
    }

    const fullOrg = await db.query(`${ORG_SELECT_QUERY} WHERE o.id = $1`, [createdOrgId]);

    if (orgStatusVal === 'PENDING') {
      await notifyAdmins({
        type: 'APPROVAL',
        title: `New Organization Application: ${name.trim()}`,
        message: `Organization "${name.trim()}" (${acronym ? acronym.trim() : 'N/A'}) submitted an accreditation application for review.`,
      });
      if (created_by) {
        await notifyUser(created_by, {
          type: 'CONFIRMATION',
          title: `Application Submitted: ${name.trim()}`,
          message: `Your accreditation application for "${name.trim()}" has been submitted and is pending administrative review.`,
        });
      }
      await recordAuditLog({
        userId: created_by || null,
        action: 'SUBMIT_ORGANIZATION_ACCREDITATION',
        entity: 'organizations',
        entityId: createdOrgId,
        metadata: {
          name: name.trim(),
          scope: orgScope,
          description: `Submitted accreditation application for organization "${name.trim()}"`,
        },
        req,
      });
    } else {
      await recordAuditLog({
        userId: created_by || null,
        action: 'CREATE_ORGANIZATION',
        entity: 'organizations',
        entityId: createdOrgId,
        metadata: {
          name: name.trim(),
          scope: orgScope,
          status: orgStatusVal,
          description: `Created organization "${name.trim()}" (${orgStatusVal})`,
        },
        req,
      });
    }

    res.status(201).json(
      sanitizeOrganizationRow(fullOrg.rows[0], Boolean(req.actor?.isAdminOrCoordinator))
    );
  } catch (err) {
    console.error(err);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An organization with this name/acronym already exists in that scope' });
    }
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/organizations/:id/approve — Approve or change status of an organization
router.put(['/:id/approve', '/:id/status'], requireAdmin, async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid organization ID is required' });
    }
    const { approved_by, status, reason, review_remarks } = req.body || {};
    const actorUserId = extractActorUserId(req, [approved_by]);
    const actor = await resolveActorContext(actorUserId, id);
    if (!actor || actor.inactive || (!actor.isAdmin && !actor.isCoordinator)) {
      return res.status(403).json({
        error: 'Action restricted: Updating organization accreditation or active status is reserved for Student Affairs Admin.',
      });
    }
    const safeApprovedBy = resolvePositiveInt(approved_by) || actorUserId;
    const decisionReason = String(reason || review_remarks || '').trim();
    const targetStatus = VALID_ORG_STATUSES.includes(String(status || '').toUpperCase())
      ? String(status).toUpperCase()
      : 'ACTIVE';

    const result = await db.query(
      `UPDATE organizations
          SET status = $2::org_status,
              approved_by = COALESCE($3, approved_by),
              approved_at = CASE WHEN $2 = 'ACTIVE'::org_status THEN now() ELSE approved_at END,
              updated_at = now()
        WHERE id = $1
        RETURNING id`,
      [id, targetStatus, safeApprovedBy]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    const fullOrg = await db.query(`${ORG_SELECT_QUERY} WHERE o.id = $1`, [id]);
    const orgRow = fullOrg.rows[0];
    const reasonSuffix = decisionReason ? ` (${decisionReason})` : '';

    // Notify active advisers
    await notifyAdvisersForOrg(id, {
      type: 'MEMBERSHIP',
      title: `Organization Accreditation ${targetStatus === 'ACTIVE' ? 'Approved' : 'Updated'}: ${orgRow.name}`,
      message: `Accreditation status for "${orgRow.name}" was updated to ${targetStatus}${reasonSuffix}.`,
    });

    if (orgRow?.created_by) {
      await notifyUser(orgRow.created_by, {
        type: 'MEMBERSHIP',
        title: `Organization Accreditation ${targetStatus === 'ACTIVE' ? 'Approved' : 'Updated'}: ${orgRow.name}`,
        message: `Your organization accreditation application for "${orgRow.name}" has been ${targetStatus === 'ACTIVE' ? 'approved' : targetStatus.toLowerCase()}${reasonSuffix}.`,
      });
    }

    await recordAuditLog({
      userId: safeApprovedBy || resolvePositiveInt(req.body?.user_id),
      action: `APPROVE_ORGANIZATION_${targetStatus}`,
      entity: 'organizations',
      entityId: orgRow.id,
      metadata: {
        name: orgRow.name,
        status: targetStatus,
        ...(decisionReason ? { reason: decisionReason } : {}),
        description: `Updated accreditation status for "${orgRow.name}" to ${targetStatus}${reasonSuffix}`,
      },
      req,
    });

    res.json(orgRow);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/organizations/:id — Update organization profile, academic scope, adviser, or logo
router.put('/:id', async (req, res) => {
  let client;
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid organization ID is required' });
    }

    const {
      name,
      acronym,
      description,
      mission,
      vision,
      official_email,
      contact_number,
      social_media,
      logo,
      org_type,
      category,
      scope,
      college_id,
      department_id,
      status,
      approved_by,
      adviser_id,
      membership_type,
      membershipType,
    } = req.body;

    const safeApprovedBy = resolvePositiveInt(approved_by);

    const existingRes = await db.query('SELECT * FROM organizations WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'Organization not found' });
    }
    const current = existingRes.rows[0];

    const currentMembershipType = current.membership_type || 'WIDE';
    const rawMembershipType = membership_type !== undefined ? membership_type : membershipType;
    const membershipTypeCheck = normalizeMembershipType(rawMembershipType, currentMembershipType);
    if (membershipTypeCheck.error) {
      return res.status(400).json({ error: membershipTypeCheck.error });
    }
    const nextMembershipType = membershipTypeCheck.value;

    const privateAccess = normalizePrivateAccessConfig(req.body, current, nextMembershipType);
    if (privateAccess.error) {
      return res.status(400).json({ error: privateAccess.error });
    }

    const eligibility = normalizeEligibility(req.body, current);
    if (eligibility.error) {
      return res.status(400).json({ error: eligibility.error });
    }

    let adviserMode = 'unchanged';
    let targetAdviserId = null;
    if (adviser_id !== undefined) {
      if (adviser_id === null || adviser_id === '') {
        adviserMode = 'clear';
      } else {
        targetAdviserId = resolvePositiveInt(adviser_id);
        if (!targetAdviserId) {
          return res.status(400).json({ error: 'Valid adviser_id is required' });
        }
        const advCheck = await db.query('SELECT id FROM advisers WHERE id = $1', [targetAdviserId]);
        if (advCheck.rows.length === 0) {
          return res.status(404).json({ error: 'Faculty adviser not found' });
        }
        adviserMode = 'assign';
      }
    }

    let nextScope = scope ? String(scope).toUpperCase() : current.scope;
    if (!VALID_ORG_SCOPES.includes(nextScope)) nextScope = current.scope;

    let nextCollegeId = current.college_id;
    if (college_id !== undefined) {
      if (college_id === null || String(college_id).trim() === '') {
        nextCollegeId = null;
      } else {
        nextCollegeId = resolvePositiveInt(college_id);
        if (!nextCollegeId) {
          return res.status(400).json({ error: 'Valid college_id is required' });
        }
      }
    }
    let nextDepartmentId = current.department_id;
    if (department_id !== undefined) {
      if (department_id === null || String(department_id).trim() === '') {
        nextDepartmentId = null;
      } else {
        nextDepartmentId = resolvePositiveInt(department_id);
        if (!nextDepartmentId) {
          return res.status(400).json({ error: 'Valid department_id is required' });
        }
      }
    }

    if (nextScope === 'UNIVERSITY') {
      nextCollegeId = null;
      nextDepartmentId = null;
    } else if (nextScope === 'COLLEGE') {
      nextDepartmentId = null;
      if (!nextCollegeId) nextScope = 'UNIVERSITY';
    } else if (nextScope === 'DEPARTMENT') {
      if (nextDepartmentId && !nextCollegeId) {
        const deptRes = await db.query('SELECT college_id FROM departments WHERE id = $1', [nextDepartmentId]);
        if (deptRes.rows.length > 0) nextCollegeId = deptRes.rows[0].college_id;
      }
      if (!nextDepartmentId || !nextCollegeId) {
        nextScope = nextCollegeId ? 'COLLEGE' : 'UNIVERSITY';
        nextDepartmentId = null;
      }
    }

    const nextOrgType = (org_type || category) ? normalizeOrgType(org_type || category) : current.org_type;
    const nextCategory = category !== undefined ? (category ? String(category).trim() : null) : current.category;
    const nextStatus = status && VALID_ORG_STATUSES.includes(String(status).toUpperCase())
      ? String(status).toUpperCase()
      : current.status;

    // ============================================================
    // [GOOGLE DRIVE API PLACEHOLDER — UPDATE ORGANIZATION LOGO]
    // Insert Google Drive API image upload / replacement logic here
    // when updating an organization's logo image.
    //
    //
    //
    // ============================================================
    const nextLogo = logo !== undefined ? logo : current.logo;

    const actorUserId = extractActorUserId(req);
    const membershipTypeChanged = nextMembershipType !== currentMembershipType;
    const privateSettingsChanged =
      privateAccess.private_access_mode !== (current.private_access_mode || 'INVITE_ONLY') ||
      (privateAccess.private_access_code || null) !== (current.private_access_code || null) ||
      (privateAccess.private_access_notes || null) !== (current.private_access_notes || null);
    const hasPrivateSettingsKeys =
      req.body.private_access_mode !== undefined ||
      req.body.privateAccessMode !== undefined ||
      req.body.private_access_code !== undefined ||
      req.body.privateAccessCode !== undefined ||
      req.body.private_access_notes !== undefined ||
      req.body.privateAccessNotes !== undefined;

    const isAdminOnlyChange =
      adviserMode !== 'unchanged' ||
      membershipTypeChanged ||
      (status !== undefined && nextStatus !== current.status);

    const hasContactKeys =
      official_email !== undefined ||
      contact_number !== undefined ||
      social_media !== undefined;
    const hasProfileKeys =
      name !== undefined ||
      acronym !== undefined ||
      description !== undefined ||
      mission !== undefined ||
      vision !== undefined ||
      logo !== undefined ||
      org_type !== undefined ||
      category !== undefined ||
      scope !== undefined ||
      college_id !== undefined ||
      department_id !== undefined ||
      req.body.eligible_level !== undefined ||
      req.body.min_year_level !== undefined ||
      req.body.max_year_level !== undefined ||
      req.body.eligibility_notes !== undefined;

    const profileChanged =
      (typeof name === 'string' && name.trim() !== current.name) ||
      (acronym !== undefined && (typeof acronym === 'string' && acronym.trim() ? acronym.trim() : null) !== current.acronym) ||
      (description !== undefined && description !== current.description) ||
      (mission !== undefined && mission !== current.mission) ||
      (vision !== undefined && vision !== current.vision) ||
      (logo !== undefined && nextLogo !== current.logo) ||
      (nextOrgType !== current.org_type) ||
      (nextCategory !== current.category) ||
      (nextScope !== current.scope) ||
      (nextCollegeId !== current.college_id) ||
      (nextDepartmentId !== current.department_id) ||
      (eligibility.eligible_level !== current.eligible_level) ||
      (eligibility.min_year_level !== current.min_year_level) ||
      (eligibility.max_year_level !== current.max_year_level) ||
      (eligibility.eligibility_notes !== current.eligibility_notes);

    const contactChanged =
      (official_email !== undefined && official_email !== current.official_email) ||
      (contact_number !== undefined && contact_number !== current.contact_number) ||
      (social_media !== undefined && social_media !== current.social_media);

    let canReturnPrivateCode = false;
    if (isAdminOnlyChange) {
      const actor = await resolveActorContext(actorUserId, id);
      if (!actor || actor.inactive || !actor.isAdmin) {
        return res.status(403).json({
          error: 'Action restricted: Changing organization status, organization membership type, or faculty adviser assignment is reserved for Student Affairs Admin.',
        });
      }
      canReturnPrivateCode = true;
    } else {
      const requiredPerms = new Set();
      if (profileChanged) requiredPerms.add('editOrgProfile');
      if (contactChanged) requiredPerms.add('editOrgContact');
      if (privateSettingsChanged) requiredPerms.add('manageOrgSettings');

      if (requiredPerms.size === 0) {
        if (hasPrivateSettingsKeys) requiredPerms.add('manageOrgSettings');
        else if (hasProfileKeys && !hasContactKeys) requiredPerms.add('editOrgProfile');
        else if (hasContactKeys && !hasProfileKeys) requiredPerms.add('editOrgContact');
        else requiredPerms.add('editOrgProfile');
      }

      for (const perm of requiredPerms) {
        const permCheck = await requireOfficerPermission({
          actorUserId,
          organizationId: id,
          permission: perm,
        });
        if (!permCheck.allowed) {
          return res.status(permCheck.status).json({ error: permCheck.error });
        }
        if (permCheck.actor?.isAdmin || permCheck.actor?.effectivePermissions?.manageOrgSettings) {
          canReturnPrivateCode = true;
        }
      }
    }

    client = await db.pool.connect();
    await client.query('BEGIN');

    await client.query(
      `UPDATE organizations
          SET name = $2,
              acronym = $3,
              description = $4,
              mission = $5,
              vision = $6,
              official_email = $7,
              contact_number = $8,
              social_media = $9,
              logo = $10,
              org_type = $11,
              category = $12,
              scope = $13,
              membership_type = $14,
              private_access_mode = $15,
              private_access_code = $16,
              private_access_notes = $17,
              college_id = $18,
              department_id = $19,
              eligible_level = $20::education_level,
              min_year_level = $21,
              max_year_level = $22,
              eligibility_notes = $23,
              status = $24::org_status,
              approved_by = COALESCE($25, approved_by),
              approved_at = CASE WHEN $24 = 'ACTIVE'::org_status AND approved_at IS NULL THEN now() ELSE approved_at END,
              updated_at = now()
        WHERE id = $1`,
      [
        id,
        name ? name.trim() : current.name,
        acronym !== undefined ? (acronym ? acronym.trim() : null) : current.acronym,
        description !== undefined ? description : current.description,
        mission !== undefined ? mission : current.mission,
        vision !== undefined ? vision : current.vision,
        official_email !== undefined ? official_email : current.official_email,
        contact_number !== undefined ? contact_number : current.contact_number,
        social_media !== undefined ? social_media : current.social_media,
        nextLogo,
        nextOrgType,
        nextCategory,
        nextScope,
        nextMembershipType,
        privateAccess.private_access_mode,
        privateAccess.private_access_code,
        privateAccess.private_access_notes,
        nextCollegeId,
        nextDepartmentId,
        eligibility.eligible_level,
        eligibility.min_year_level,
        eligibility.max_year_level,
        eligibility.eligibility_notes,
        nextStatus,
        safeApprovedBy,
      ]
    );

    if (adviserMode === 'clear') {
      await client.query('SELECT id FROM organizations WHERE id = $1 FOR UPDATE', [id]);
      await client.query(
        'UPDATE organization_advisers SET ended_at = now() WHERE organization_id = $1 AND ended_at IS NULL',
        [id]
      );
    } else if (adviserMode === 'assign') {
      await client.query('SELECT id FROM organizations WHERE id = $1 FOR UPDATE', [id]);
      await client.query(
        'UPDATE organization_advisers SET ended_at = now() WHERE organization_id = $1 AND ended_at IS NULL',
        [id]
      );
      await client.query(
        `INSERT INTO organization_advisers (organization_id, adviser_id, assigned_by)
         VALUES ($1, $2, $3)`,
        [id, targetAdviserId, safeApprovedBy]
      );
    }

    await client.query('COMMIT');
    client.release();
    client = null;

    const fullOrg = await db.query(`${ORG_SELECT_QUERY} WHERE o.id = $1`, [id]);
    const orgRow = fullOrg.rows[0];

    // 1. Notify active faculty adviser(s) that profile details were updated
    await notifyAdvisersForOrg(id, {
      type: 'ORGANIZATION_UPDATE',
      title: `Organization Details Updated: ${orgRow.name}`,
      message: `The profile and settings for "${orgRow.name}" were updated by an officer.`,
    });

    // 2. Dispatch confirmation to officer who performed update
    if (safeApprovedBy) {
      await notifyUser(safeApprovedBy, {
        type: 'CONFIRMATION',
        title: `Profile Updated: ${orgRow.name}`,
        message: `Organization details and profile for "${orgRow.name}" were updated successfully.`,
      });
    }

    // 3. Record audit log
    await recordAuditLog({
      userId: actorUserId || safeApprovedBy || resolvePositiveInt(req.body?.updated_by) || resolvePositiveInt(req.body?.user_id),
      action: 'UPDATE_ORGANIZATION',
      entity: 'organizations',
      entityId: orgRow.id,
      metadata: {
        name: orgRow.name,
        status: nextStatus,
        membership_type: nextMembershipType,
        private_access_mode: privateAccess.private_access_mode,
        description: `Updated profile details and settings for "${orgRow.name}"`,
      },
      req,
    });

    res.json(sanitizeOrganizationRow(orgRow, canReturnPrivateCode));
  } catch (err) {
    if (client) {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
    console.error(err);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An organization with this name/acronym already exists in that scope' });
    }
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
