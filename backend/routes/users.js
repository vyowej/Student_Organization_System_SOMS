/**
 * Users & Authentication Routes (backend/routes/users.js)
 *
 * Links to the `users`, `students`, `advisers`, `programs`, `departments`,
 * `colleges`, `organization_members`, and `organization_advisers` tables
 * (`user_role` and `user_status` ENUMs) in ../database/student_org_db.sql.
 */
const crypto = require('node:crypto');
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const db = require('../db');
const { resolvePositiveInt } = require('../utils');
const {
  extractActorUserId,
  resolveActorContext,
  requireOfficerPermission,
} = require('../officerPermissions');
const { notifyAdmins, notifyUser, recordAuditLog } = require('../notificationsHelper');
const { isMailerConfigured, sendPasswordResetOtpEmail } = require('../mailer');
const {
  DEFAULT_TTL_SECONDS,
  REMEMBER_TTL_SECONDS,
  signSessionToken,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  requireAuthAllowInactive,
  requireAdmin,
} = require('../auth');
const {
  loadStudentAcademicProfile,
  checkOrganizationAcademicEligibility,
  checkDirectEnrollmentEligibility,
} = require('../memberEligibility');

const DUPLICATE_EMAIL_MESSAGE =
  'This email address is already registered. Please use another email address or log in to your existing account.';

const MAX_COR_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_COR_EXT_RE = /\.(jpe?g|png|webp)$/i;
const COR_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i;

function validateCorImagePayload(fileName, dataUrl) {
  const cleanName = String(fileName || '').trim();
  if (!cleanName || !ALLOWED_COR_EXT_RE.test(cleanName)) {
    return { ok: false, error: 'COR must be a valid image file (JPG, JPEG, PNG, or WEBP).' };
  }
  const rawData = String(dataUrl || '').trim();
  const match = rawData.match(COR_DATA_URL_RE);
  if (!match) {
    return { ok: false, error: 'COR image data must be a valid JPG, PNG, or WEBP image.' };
  }
  const base64Body = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Body, 'base64');
  if (!buffer.length || buffer.length > MAX_COR_FILE_BYTES) {
    return { ok: false, error: 'COR image must be non-empty and smaller than 5 MB.' };
  }
  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (!isJpeg && !isPng && !isWebp) {
    return { ok: false, error: 'Uploaded COR file is not a valid JPG, PNG, or WEBP image.' };
  }
  return { ok: true, cleanName, cleanData: `data:image/${match[1].toLowerCase()};base64,${base64Body}` };
}

function formatYearLevelLabel(yearNum) {
  const n = Number(yearNum);
  if (!Number.isFinite(n) || n < 1) return null;
  if (n === 1) return '1st Year';
  if (n === 2) return '2nd Year';
  if (n === 3) return '3rd Year';
  return `${n}th Year`;
}

function parseYearLevelNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.min(Math.max(Math.trunc(value), 1), 6);
  }
  const match = String(value || '').match(/\d+/);
  const parsed = match ? parseInt(match[0], 10) : 1;
  return Math.min(Math.max(parsed || 1, 1), 6);
}

/**
 * Resolves a program_id by ID, acronym, or name. If the database has no
 * programs yet, creates the college/department/program entry so student
 * registration links cleanly to `programs` in student_org_db.sql.
 */
async function resolveOrEnsureProgramId(programIdInput, programLabelInput, queryable = db) {
  const safeProgId = resolvePositiveInt(programIdInput);
  if (safeProgId) {
    const check = await queryable.query('SELECT id FROM programs WHERE id = $1', [safeProgId]);
    if (check.rows.length > 0) return check.rows[0].id;
  }

  const label = String(programLabelInput || 'BSCS').trim();
  if (label) {
    const parenMatch = label.match(/\(([^)]+)\)\s*$/);
    const extractedCode = parenMatch ? parenMatch[1].trim() : label.split('—')[0].trim();
    const found = await queryable.query(
      'SELECT id FROM programs WHERE lower(acronym) = lower($1) OR lower(name) = lower($1) OR lower(acronym) = lower($2) LIMIT 1',
      [label, extractedCode]
    );
    if (found.rows.length > 0) return found.rows[0].id;
  }

  const existingAny = await queryable.query('SELECT id FROM programs ORDER BY id ASC LIMIT 1');
  if (existingAny.rows.length > 0 && !label) {
    return existingAny.rows[0].id;
  }

  // Ensure a parent college & department exist for this program acronym/name
  let collegeId;
  const colRes = await queryable.query('SELECT id FROM colleges ORDER BY id ASC LIMIT 1');
  if (colRes.rows.length > 0) {
    collegeId = colRes.rows[0].id;
  } else {
    const newCol = await queryable.query(
      `INSERT INTO colleges (name, acronym)
       VALUES ('College of Computing Studies', 'CCS')
       ON CONFLICT (acronym) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`
    );
    collegeId = newCol.rows[0].id;
  }

  let deptId;
  const deptRes = await queryable.query('SELECT id FROM departments WHERE college_id = $1 ORDER BY id ASC LIMIT 1', [collegeId]);
  if (deptRes.rows.length > 0) {
    deptId = deptRes.rows[0].id;
  } else {
    const newDept = await queryable.query(
      `INSERT INTO departments (college_id, name, acronym)
       VALUES ($1, 'Department of Computer Science', 'DCS')
       ON CONFLICT (college_id, name) DO UPDATE SET acronym = EXCLUDED.acronym
       RETURNING id`,
      [collegeId]
    );
    deptId = newDept.rows[0].id;
  }

  const acronym = label.length <= 20 ? label.toUpperCase() : label.slice(0, 20).toUpperCase();
  const progName = label.length <= 10 ? `Bachelor of Science in ${acronym}` : label;
  const createdProg = await queryable.query(
    `INSERT INTO programs (department_id, name, acronym)
     VALUES ($1, $2, $3)
     ON CONFLICT (acronym) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [deptId, progName, acronym]
  );
  return createdProg.rows[0].id;
}

/**
 * Builds a complete user profile with linked student, adviser, academic,
 * and organization membership/adviser records. Accepts an integer ID, string ID,
 * email, or student/employee number.
 */
async function buildUserProfile(target) {
  if (!target) return null;
  const raw = String(target).trim();
  const isNumeric = /^\d+$/.test(raw);

  const userRes = await db.query(
    `SELECT u.id, u.email, u.first_name, u.middle_name, u.last_name, u.suffix, u.role, u.status,
            COALESCE(u.must_change_password, false) AS must_change_password,
            u.created_at, u.updated_at,
            s.id AS student_db_id, s.student_number, s.program_id, s.year_level,
            s.cor_file_name, (s.cor_file_data IS NOT NULL) AS has_cor,
            s.cor_rejection_reason, s.cor_reviewed_at,
            p.name AS program_name, p.acronym AS program_acronym,
            d.id AS department_id, d.name AS department_name, d.acronym AS department_acronym,
            c.id AS student_college_id, c.name AS student_college_name, c.acronym AS student_college_acronym,
            a.id AS adviser_db_id, a.employee_number, a.title AS adviser_title, a.is_coordinator, a.college_id AS adviser_college_id,
            ac.name AS adviser_college_name, ac.acronym AS adviser_college_acronym
       FROM users u
  LEFT JOIN students s ON s.user_id = u.id
  LEFT JOIN programs p ON p.id = s.program_id
  LEFT JOIN departments d ON d.id = p.department_id
  LEFT JOIN colleges c ON c.id = d.college_id
  LEFT JOIN advisers a ON a.user_id = u.id
  LEFT JOIN colleges ac ON ac.id = a.college_id
      WHERE ($1::boolean AND u.id = $2::integer)
         OR lower(u.email) = lower($3)
         OR lower(COALESCE(s.student_number, '')) = lower($3)
         OR lower(COALESCE(a.employee_number, '')) = lower($3)
      LIMIT 1`,
    [isNumeric, isNumeric ? parseInt(raw, 10) : 0, raw]
  );

  if (userRes.rows.length === 0) return null;
  const row = userRes.rows[0];

  const isCoordinator = Boolean(row.is_coordinator);
  const effectivePrimaryRole = row.role || 'STUDENT';
  const roles = [effectivePrimaryRole];
  if (effectivePrimaryRole === 'ADMIN') {
    roles.push('ADVISER', 'OFFICER', 'STUDENT');
  } else if (effectivePrimaryRole === 'ADVISER' && isCoordinator && !roles.includes('ADMIN')) {
    roles.push('ADMIN');
  } else if (effectivePrimaryRole === 'OFFICER' && !roles.includes('STUDENT')) {
    roles.push('STUDENT');
  }

  let organizationRoles = [];
  let organizationIds = [];
  let organizationId = null;
  let organizationName = null;
  let position = null;
  let customTitle = null;
  let committee = null;
  let allMemberships = [];
  let hasActiveOrg = false;

  if (row.student_db_id) {
    const memberRes = await db.query(
      `SELECT om.id, om.organization_id, om.position, om.custom_title, om.committee, om.status,
              o.name AS organization_name, o.acronym AS organization_acronym
         FROM organization_members om
         JOIN organizations o ON o.id = om.organization_id
        WHERE om.student_id = $1 AND om.status = 'ACTIVE'
        ORDER BY CASE WHEN om.position != 'MEMBER' THEN 0 ELSE 1 END, om.joined_at ASC`,
      [row.student_db_id]
    );

    const activeMemberships = memberRes.rows.filter(
      (m) => m.status === 'ACTIVE'
    );
    const activeOfficerMemberships = activeMemberships.filter(
      (m) => m.position && m.position !== 'MEMBER'
    );

    // Only active officer seats (Ranks 1–7) grant Officer portal roles; regular MEMBERs stay Students
    organizationRoles = activeOfficerMemberships.map((m) => ({
      id: m.id,
      organizationId: m.organization_id,
      organizationName: m.organization_name,
      organizationAcronym: m.organization_acronym,
      rawPosition: m.position,
      position: m.custom_title || m.position,
      customTitle: m.custom_title,
      committee: m.committee || null,
      positions: [m.custom_title || m.position],
    }));

    allMemberships = memberRes.rows.map((m) => ({
      id: m.id,
      organizationId: m.organization_id,
      organizationName: m.organization_name,
      organizationAcronym: m.organization_acronym,
      rawPosition: m.position,
      position: m.position,
      positionTitle: m.custom_title || (m.position === 'MEMBER' ? 'Regular Member' : m.position),
      isOfficer: Boolean(m.position && m.position !== 'MEMBER'),
      customTitle: m.custom_title,
      committee: m.committee || null,
      positions: [m.custom_title || (m.position === 'MEMBER' ? 'Regular Member' : m.position)],
      status: m.status,
    }));

    const primaryOfficerMembership = activeOfficerMemberships[0] || null;
    if (primaryOfficerMembership) {
      organizationId = primaryOfficerMembership.organization_id;
      organizationName = primaryOfficerMembership.organization_name;
      position = primaryOfficerMembership.position;
      customTitle = primaryOfficerMembership.custom_title;
      committee = primaryOfficerMembership.committee || null;
    }
    organizationIds = activeOfficerMemberships.map((m) => m.organization_id);

    hasActiveOrg = activeOfficerMemberships.length > 0;
    if (hasActiveOrg && effectivePrimaryRole !== 'ADMIN' && effectivePrimaryRole !== 'ADVISER') {
      if (!roles.includes('OFFICER')) roles.push('OFFICER');
      if (!roles.includes('STUDENT')) roles.push('STUDENT');
    }
  }

  let advisedOrganizations = [];
  if (row.adviser_db_id) {
    const advRes = await db.query(
      `SELECT oa.organization_id, o.name AS organization_name, o.acronym AS organization_acronym
         FROM organization_advisers oa
         JOIN organizations o ON o.id = oa.organization_id
        WHERE oa.adviser_id = $1 AND oa.ended_at IS NULL
        ORDER BY oa.assigned_at DESC`,
      [row.adviser_db_id]
    );
    if (advRes.rows.length > 0) {
      organizationId = advRes.rows[0].organization_id;
      organizationName = advRes.rows[0].organization_name;
      organizationIds = advRes.rows.map((a) => a.organization_id);
      advisedOrganizations = advRes.rows.map((a) => ({
        organization_id: a.organization_id,
        organizationId: a.organization_id,
        organization_name: a.organization_name,
        organizationName: a.organization_name,
        organization_acronym: a.organization_acronym,
        organizationAcronym: a.organization_acronym,
      }));
      organizationRoles = advRes.rows.map((a) => ({
        organizationId: a.organization_id,
        organizationName: a.organization_name,
        organizationAcronym: a.organization_acronym,
        positions: ['ADVISER'],
      }));
    }
  }

  const collegeId = row.student_college_id || row.adviser_college_id || null;
  const collegeName = row.student_college_name || row.adviser_college_name || null;
  const collegeAcronym = row.student_college_acronym || row.adviser_college_acronym || null;

  return {
    id: row.id,
    user_id: row.id,
    userId: row.student_number || row.employee_number || String(row.id),
    email: row.email,
    first_name: row.first_name,
    middle_name: row.middle_name || null,
    last_name: row.last_name,
    suffix: row.suffix || null,
    firstName: row.first_name,
    middleName: row.middle_name || null,
    lastName: row.last_name,
    displayName: `${row.last_name}, ${row.first_name}${row.middle_name ? ` ${row.middle_name}` : ''}${row.suffix ? ` ${row.suffix}` : ''}`,
    name: `${row.last_name}, ${row.first_name}${row.middle_name ? ` ${row.middle_name}` : ''}${row.suffix ? ` ${row.suffix}` : ''}`,
    role: effectivePrimaryRole,
    roles,
    isCoordinator,
    isGlobalAdmin: effectivePrimaryRole === 'ADMIN',
    status: row.status,
    student_id: row.student_db_id || null,
    studentDbId: row.student_db_id || null,
    studentRecordId: row.student_db_id || null,
    studentId: row.student_number || null,
    student_number: row.student_number || null,
    corFileName: row.cor_file_name || null,
    hasCor: Boolean(row.cor_file_name || row.has_cor),
    adviser_id: row.adviser_db_id || null,
    adviserDbId: row.adviser_db_id || null,
    adviserRecordId: row.adviser_db_id || null,
    employeeNumber: row.employee_number || null,
    employee_number: row.employee_number || null,
    title: row.adviser_title || null,
    adviserTitle: row.adviser_title || null,
    adviser_title: row.adviser_title || null,
    programId: row.program_id || null,
    program: row.program_acronym || row.program_name || null,
    programName: row.program_name || null,
    programAcronym: row.program_acronym || null,
    departmentId: row.department_id || null,
    department: row.department_name || null,
    departmentAcronym: row.department_acronym || null,
    collegeId,
    college: collegeName,
    collegeAcronym,
    year_level: row.year_level || null,
    yearLevelNumber: row.year_level || null,
    yearLevel: formatYearLevelLabel(row.year_level),
    organizationId,
    organizationIds,
    organizationName,
    position,
    customTitle,
    committee,
    organizationRoles,
    memberships: allMemberships,
    advisedOrganizations,
    advised_organizations: advisedOrganizations,
    mustChangePassword: Boolean(row.must_change_password),
    onboardingRequired: row.status === 'INACTIVE',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// GET /api/users/me — Return the currently authenticated user profile (including INACTIVE onboarding accounts)
router.get('/me', requireAuthAllowInactive, async (req, res) => {
  try {
    const profile = await buildUserProfile(req.actor.id);
    if (!profile) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(profile);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/users — List all users with joined student, adviser, academic, and organization details
router.get('/', requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT u.id, u.email, u.first_name, u.middle_name, u.last_name, u.suffix,
              u.role,
              u.status, u.created_at, u.updated_at,
              s.id AS student_db_id, s.student_number, s.program_id, s.year_level, s.cor_file_name,
              (s.cor_file_data IS NOT NULL AND s.cor_file_data != '') AS has_cor,
              s.cor_rejection_reason, s.cor_reviewed_at,
              p.name AS program_name, p.acronym AS program_acronym,
              d.id AS department_id, d.name AS department_name, d.acronym AS department_acronym,
              c.id AS student_college_id, c.name AS student_college_name, c.acronym AS student_college_acronym,
              a.id AS adviser_db_id, a.employee_number, a.title AS adviser_title, a.is_coordinator, a.college_id AS adviser_college_id,
              ac.name AS adviser_college_name, ac.acronym AS adviser_college_acronym,
              COALESCE(
                (SELECT string_agg(
                  o.name || ' (' || CASE
                    WHEN om.custom_title IS NOT NULL AND om.custom_title != '' THEN om.custom_title
                    WHEN om.position = 'PRESIDENT' THEN 'President'
                    WHEN om.position = 'VICE_PRESIDENT' THEN 'Vice President'
                    WHEN om.position = 'SECRETARY' THEN 'Secretary'
                    WHEN om.position = 'TREASURER' THEN 'Treasurer'
                    WHEN om.position = 'AUDITOR' THEN 'Auditor'
                    WHEN om.position = 'PRO' THEN 'Public Relations Officer'
                    WHEN om.position = 'MEMBER' THEN 'Regular Member'
                    ELSE initcap(replace(om.position::text, '_', ' '))
                  END || ')',
                  ', '
                )
                   FROM organization_members om
                   JOIN organizations o ON o.id = om.organization_id
                  WHERE om.student_id = s.id AND om.status = 'ACTIVE'),
                (SELECT string_agg(o.name || ' (Adviser)', ', ')
                   FROM organization_advisers oa
                   JOIN organizations o ON o.id = oa.organization_id
                  WHERE oa.adviser_id = a.id AND oa.ended_at IS NULL)
              ) AS organization_names
         FROM users u
    LEFT JOIN students s ON s.user_id = u.id
    LEFT JOIN programs p ON p.id = s.program_id
    LEFT JOIN departments d ON d.id = p.department_id
    LEFT JOIN colleges c ON c.id = d.college_id
    LEFT JOIN advisers a ON a.user_id = u.id
    LEFT JOIN colleges ac ON ac.id = a.college_id
        ORDER BY u.id ASC`
    );

    const rows = result.rows.map((r) => ({
      id: r.id,
      userId: r.student_number || r.employee_number || String(r.id),
      email: r.email,
      first_name: r.first_name,
      middle_name: r.middle_name || null,
      last_name: r.last_name,
      suffix: r.suffix || null,
      firstName: r.first_name,
      middleName: r.middle_name || null,
      lastName: r.last_name,
      name: `${r.last_name}, ${r.first_name}${r.middle_name ? ` ${r.middle_name}` : ''}${r.suffix ? ` ${r.suffix}` : ''}`,
      displayName: `${r.last_name}, ${r.first_name}${r.middle_name ? ` ${r.middle_name}` : ''}${r.suffix ? ` ${r.suffix}` : ''}`,
      role: r.role,
      status: r.status,
      studentDbId: r.student_db_id || null,
      studentId: r.student_number || null,
      student_number: r.student_number || null,
      corFileName: r.cor_file_name || null,
      hasCor: Boolean(r.has_cor),
      corRejectionReason: r.cor_rejection_reason || null,
      corReviewedAt: r.cor_reviewed_at || null,
      adviserDbId: r.adviser_db_id || null,
      isCoordinator: Boolean(r.is_coordinator),
      employee_number: r.employee_number || null,
      programId: r.program_id || null,
      program: r.program_acronym || r.program_name || null,
      programName: r.program_name || null,
      departmentId: r.department_id || null,
      department: r.department_name || null,
      collegeId: r.student_college_id || r.adviser_college_id || null,
      college: r.student_college_name || r.adviser_college_name || null,
      year_level: r.year_level || null,
      yearLevel: formatYearLevelLabel(r.year_level),
      organization: r.organization_names || 'Unassigned',
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));

    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/users/check-email — Case-insensitive email uniqueness check for registration
router.get('/check-email', async (req, res) => {
  try {
    const cleanEmail = String(req.query?.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      return res.status(400).json({ available: false, error: 'Email is required.' });
    }
    const existing = await db.query(
      'SELECT id, status FROM users WHERE lower(email) = lower($1) LIMIT 1',
      [cleanEmail]
    );
    if (existing.rows.length > 0) {
      return res.json({
        available: false,
        status: existing.rows[0].status,
        error: DUPLICATE_EMAIL_MESSAGE,
      });
    }
    return res.json({ available: true });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ available: false, error: 'Unable to verify email availability.' });
  }
});

// GET /api/users/pending-students — List pending/rejected student registrations for Admin COR verification
router.get('/pending-students', requireAdmin, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT u.id, u.email, u.first_name, u.middle_name, u.last_name, u.suffix,
              u.role, u.status, u.created_at, u.updated_at,
              s.id AS student_db_id, s.student_number, s.program_id, s.year_level,
              s.cor_file_name, (s.cor_file_data IS NOT NULL AND s.cor_file_data != '') AS has_cor,
              s.cor_rejection_reason, s.cor_reviewed_at,
              p.name AS program_name, p.acronym AS program_acronym,
              d.name AS department_name, c.name AS college_name
         FROM users u
         JOIN students s ON s.user_id = u.id
    LEFT JOIN programs p ON p.id = s.program_id
    LEFT JOIN departments d ON d.id = p.department_id
    LEFT JOIN colleges c ON c.id = d.college_id
        WHERE u.role IN ('STUDENT', 'OFFICER') AND u.status IN ('PENDING', 'REJECTED')
        ORDER BY CASE WHEN u.status = 'PENDING' THEN 0 ELSE 1 END, u.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/users/password-reset-requests — List tracked password reset requests for Student Affairs Admin
router.get('/password-reset-requests', requireAdmin, async (req, res) => {
  try {
    const result = await db.query(`
      SELECT prr.*,
             u.first_name,
             u.last_name,
             u.role,
             u.status AS user_status,
             CASE WHEN u.id IS NOT NULL THEN (u.last_name || ', ' || u.first_name || COALESCE(' ' || u.suffix, '')) ELSE NULL END AS user_name,
             CASE WHEN ru.id IS NOT NULL THEN (ru.last_name || ', ' || ru.first_name || COALESCE(' ' || ru.suffix, '')) ELSE NULL END AS resolved_by_name
        FROM password_reset_requests prr
   LEFT JOIN users u ON u.id = prr.user_id
   LEFT JOIN users ru ON ru.id = prr.resolved_by
       ORDER BY CASE WHEN prr.status = 'PENDING' THEN 0 ELSE 1 END, prr.created_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/users/forgot-password/send-otp — Issue a 6-digit password reset code in email_otp_codes (10m expiry) and send via Gmail SMTP to @wmsu.edu.ph
router.post('/forgot-password/send-otp', async (req, res) => {
  const client = await db.pool.connect();
  try {
    const cleanEmail = String(req.body?.email || req.body?.identifier || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Enter a valid WMSU email address.' });
    }
    if (!cleanEmail.endsWith('@wmsu.edu.ph')) {
      return res.status(400).json({ error: 'Only official @wmsu.edu.ph email addresses are supported for OTP reset.' });
    }

    if (!isMailerConfigured()) {
      return res.status(503).json({
        error:
          'Gmail OTP email delivery is not configured on the server yet. Set GMAIL_USER and GMAIL_APP_PASSWORD in backend/.env to send real OTP codes to @wmsu.edu.ph.',
        code: 'MAILER_NOT_CONFIGURED',
      });
    }

    const userRes = await client.query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.status, u.role,
              s.student_number, a.employee_number
         FROM users u
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN advisers a ON a.user_id = u.id
        WHERE lower(u.email) = $1
        LIMIT 1`,
      [cleanEmail]
    );
    const matchedUser = userRes.rows[0] || null;

    if (!matchedUser) {
      return res.status(404).json({
        error: 'No active UNIDOS account was found for that @wmsu.edu.ph email address.',
      });
    }

    if (matchedUser.status === 'SUSPENDED') {
      return res.status(403).json({
        error: 'This account is suspended. Please contact Student Affairs for assistance.',
      });
    }

    const otpCode = String(crypto.randomInt(100000, 1000000));
    const recipientName = [matchedUser.first_name, matchedUser.last_name].filter(Boolean).join(' ').trim();

    await client.query('BEGIN');
    await client.query(
      `UPDATE email_otp_codes
          SET used = true
        WHERE lower(email) = $1 AND purpose = 'PASSWORD_RESET' AND used = false`,
      [cleanEmail]
    );
    const otpInsertRes = await client.query(
      `INSERT INTO email_otp_codes (email, otp_code, purpose, expires_at, used)
       VALUES ($1, $2, 'PASSWORD_RESET', now() + interval '10 minutes', false)
       RETURNING id`,
      [matchedUser.email, otpCode]
    );
    await client.query('COMMIT');

    // Send real OTP email outside the DB transaction so SMTP latency does not hold locks.
    try {
      await sendPasswordResetOtpEmail({
        to: matchedUser.email,
        recipientName,
        otpCode,
        expiresInMinutes: 10,
      });
    } catch (mailErr) {
      if (otpInsertRes.rows[0]?.id) {
        await db.query('UPDATE email_otp_codes SET used = true WHERE id = $1', [otpInsertRes.rows[0].id]).catch(() => null);
      }
      throw mailErr;
    }

    await notifyUser(matchedUser.id, {
      type: 'SECURITY',
      title: 'Password Reset Verification Code',
      message: `A 6-digit password reset code was emailed to ${matchedUser.email}. It expires in 10 minutes.`,
    });
    await recordAuditLog({
      userId: matchedUser.id,
      action: 'PASSWORD_RESET_OTP_SENT',
      entity: 'email_otp_codes',
      entityId: matchedUser.id,
      metadata: {
        email: matchedUser.email,
        deliveryChannel: 'GMAIL_SMTP',
        description: `Sent password reset verification code via Gmail SMTP to ${matchedUser.email}`,
      },
      req,
    });

    const requiresIdVerification = Boolean(matchedUser.student_number || matchedUser.employee_number);
    const idLabel = matchedUser.student_number
      ? 'Student Number'
      : matchedUser.employee_number
        ? 'Employee Number'
        : 'Student Number or Employee Number';
    return res.status(201).json({
      ok: true,
      expiresInMinutes: 10,
      requiresIdVerification,
      idLabel,
      deliveryChannel: 'GMAIL_SMTP',
      message: `A 6-digit verification code was sent to ${matchedUser.email}. Check your WMSU Gmail inbox (and spam folder), then enter the code and verify your ${idLabel} below.`,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[FORGOT PASSWORD SEND OTP ERROR]', err);
    if (err.code === 'MAILER_NOT_CONFIGURED') {
      return res.status(503).json({
        error: err.message,
        code: 'MAILER_NOT_CONFIGURED',
      });
    }
    if (err.code === 'MAILER_SEND_FAILED') {
      return res.status(502).json({
        error: 'Unable to deliver the verification code via Gmail SMTP. Please verify GMAIL_USER and GMAIL_APP_PASSWORD in backend/.env and try again.',
        code: 'MAILER_SEND_FAILED',
      });
    }
    return res.status(500).json({ error: 'Unable to send verification code right now.' });
  } finally {
    client.release();
  }
});

// POST /api/users/forgot-password/verify-otp — Verify 6-digit code + Student/Employee ID and reset password atomically
router.post('/forgot-password/verify-otp', async (req, res) => {
  const client = await db.pool.connect();
  try {
    const cleanEmail = String(req.body?.email || req.body?.identifier || '').trim().toLowerCase();
    const rawOtp = String(req.body?.otp_code || req.body?.otpCode || '').trim().replace(/\s+/g, '');
    const rawId = String(
      req.body?.student_or_employee_id || req.body?.studentOrEmployeeId || req.body?.verification_code || ''
    ).trim();
    const cleanId = rawId.toLowerCase();
    const nextPassword = String(req.body?.new_password || req.body?.newPassword || '');

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Enter your WMSU email address.' });
    }
    if (!/^\d{6}$/.test(rawOtp)) {
      return res.status(400).json({ error: 'Enter the 6-digit verification code.' });
    }
    if (nextPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }

    await client.query('BEGIN');
    const otpRes = await client.query(
      `SELECT id, email
         FROM email_otp_codes
        WHERE lower(email) = $1
          AND purpose = 'PASSWORD_RESET'
          AND otp_code = $2
          AND used = false
          AND expires_at > now()
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE`,
      [cleanEmail, rawOtp]
    );
    if (otpRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Invalid or expired verification code. Request a new code and try again.' });
    }

    const userRes = await client.query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.status,
              s.student_number, a.employee_number
         FROM users u
         LEFT JOIN students s ON s.user_id = u.id
         LEFT JOIN advisers a ON a.user_id = u.id
        WHERE lower(u.email) = $1
        LIMIT 1
        FOR UPDATE OF u`,
      [cleanEmail]
    );
    const matchedUser = userRes.rows[0] || null;
    if (!matchedUser) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Account not found for this email.' });
    }

    const expectedIds = [matchedUser.student_number, matchedUser.employee_number]
      .filter(Boolean)
      .map((v) => String(v).trim().toLowerCase());
    if (expectedIds.length > 0) {
      if (!cleanId) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Enter your Student Number or Employee Number to verify your identity.' });
      }
      if (!expectedIds.includes(cleanId)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Student Number or Employee Number does not match this account.' });
      }
    }

    const passwordHash = await bcrypt.hash(nextPassword, 10);
    await client.query('UPDATE email_otp_codes SET used = true WHERE id = $1', [otpRes.rows[0].id]);
    await client.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [
      matchedUser.id,
      passwordHash,
    ]);
    const verificationNote = expectedIds.length > 0
      ? 'Verified via 6-digit email code and Student/Employee ID'
      : 'Verified via 6-digit email verification code';
    const ticketRes = await client.query(
      `INSERT INTO password_reset_requests (user_id, email, requested_identifier, status, reason, resolved_by, review_remarks, resolved_at)
       VALUES ($1, $2, $3, 'COMPLETED', 'Email OTP + ID self-service password reset', $1, $4, now())
       RETURNING id`,
      [matchedUser.id, matchedUser.email, rawId || 'OTP', verificationNote]
    );
    await client.query(
      `UPDATE password_reset_requests
          SET status = 'COMPLETED', resolved_by = $2, review_remarks = 'Superseded by OTP verification reset', resolved_at = now()
        WHERE user_id = $1 AND status = 'PENDING'`,
      [matchedUser.id, matchedUser.id]
    );
    await client.query('COMMIT');

    await notifyUser(matchedUser.id, {
      type: 'SECURITY',
      title: 'Password Reset Completed',
      message: 'Your UNIDOS account password was updated using email code verification. You may now sign in.',
    });
    await notifyAdmins({
      type: 'SECURITY',
      title: `Password Reset via OTP: ${matchedUser.email}`,
      message: `${matchedUser.last_name}, ${matchedUser.first_name} completed an email-code password reset.`,
    });
    await recordAuditLog({
      userId: matchedUser.id,
      action: 'PASSWORD_RESET_OTP_COMPLETED',
      entity: 'users',
      entityId: matchedUser.id,
      metadata: {
        email: matchedUser.email,
        request_id: ticketRes.rows[0]?.id,
        description: `Completed OTP-verified password reset for ${matchedUser.email}`,
      },
      req,
    });

    return res.json({
      ok: true,
      mode: 'OTP_RESET',
      requestId: ticketRes.rows[0]?.id,
      message: 'Password updated successfully. You may now sign in with your new password.',
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[FORGOT PASSWORD VERIFY OTP ERROR]', err);
    return res.status(500).json({ error: 'Unable to verify code and reset password.' });
  } finally {
    client.release();
  }
});

// POST /api/users/forgot-password — Submit tracked reset ticket or perform ID-verified self-service reset
router.post('/forgot-password', async (req, res) => {
  const client = await db.pool.connect();
  try {
    const {
      email,
      identifier,
      student_or_employee_id,
      studentOrEmployeeId,
      mode,
      reason,
    } = req.body || {};

    const cleanEmail = String(email || identifier || '').trim().toLowerCase();
    const idCheck = String(student_or_employee_id || studentOrEmployeeId || '').trim();

    if (!cleanEmail || !cleanEmail.endsWith('@wmsu.edu.ph')) {
      return res.status(400).json({ error: 'Enter your valid WMSU email address ending in @wmsu.edu.ph.' });
    }

    const userRes = await client.query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.role, u.status,
              s.student_number, a.employee_number
         FROM users u
    LEFT JOIN students s ON s.user_id = u.id
    LEFT JOIN advisers a ON a.user_id = u.id
        WHERE lower(u.email) = $1
        LIMIT 1`,
      [cleanEmail]
    );

    const matchedUser = userRes.rows[0] || null;

    // Direct ID-based password reset without OTP is disabled for security; require Email OTP or Admin request.
    if (mode === 'VERIFY_ID') {
      return res.status(403).json({
        error: 'Direct password reset without email OTP verification is disabled. Please request a 6-digit OTP sent to your WMSU email or submit an admin reset request.',
      });
    }

    if (!matchedUser) {
      await recordAuditLog({
        userId: null,
        action: 'PASSWORD_RESET_UNMATCHED',
        entity: 'users',
        entityId: null,
        metadata: {
          email: cleanEmail,
          description: `Password reset requested for unrecognized email ${cleanEmail}`,
        },
        req,
      });
      return res.json({
        ok: true,
        mode: 'REQUESTED',
        requestId: null,
        message: 'If this WMSU email matches an account, a password reset ticket has been forwarded to Student Affairs.',
      });
    }

    const reqInsert = await client.query(
      `INSERT INTO password_reset_requests (user_id, email, requested_identifier, status, reason)
       VALUES ($1, $2, $3, 'PENDING', $4)
       RETURNING id, created_at`,
      [matchedUser.id, matchedUser.email, idCheck || null, String(reason || 'Forgot password assistance requested').trim()]
    );
    const ticket = reqInsert.rows[0];

    await notifyAdmins({
      type: 'SECURITY',
      title: `Password Reset Requested: ${matchedUser.last_name}, ${matchedUser.first_name}`,
      message: `${matchedUser.email} (${matchedUser.role}) submitted password reset ticket #${ticket.id}. Open Users & Advisers to reset their password.`,
    });
    await recordAuditLog({
      userId: matchedUser.id,
      action: 'PASSWORD_RESET_REQUESTED',
      entity: 'password_reset_requests',
      entityId: ticket.id,
      metadata: {
        email: matchedUser.email,
        user_id: matchedUser.id,
        description: `Submitted password reset ticket #${ticket.id} for ${matchedUser.email}`,
      },
      req,
    });

    res.status(201).json({
      ok: true,
      mode: 'REQUESTED',
      requestId: ticket.id,
      message: `Password reset ticket #PRR-${ticket.id} submitted to Student Affairs Admin for review.`,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[FORGOT PASSWORD ERROR]', err);
    res.status(500).json({ error: 'Unable to process password reset request.' });
  } finally {
    client.release();
  }
});

// PUT /api/users/password-reset-requests/:reqId/reject — Reject/dismiss a pending password reset request
router.put('/password-reset-requests/:reqId/reject', requireAdmin, async (req, res) => {
  try {
    const reqId = resolvePositiveInt(req.params.reqId);
    if (!reqId) {
      return res.status(400).json({ error: 'Valid password reset request ID is required.' });
    }
    const { review_remarks } = req.body || {};
    const safeResolvedBy = req.actor.id;
    const result = await db.query(
      `UPDATE password_reset_requests
          SET status = 'REJECTED',
              resolved_by = $2,
              review_remarks = $3,
              resolved_at = now()
        WHERE id = $1 AND status = 'PENDING'
        RETURNING *`,
      [reqId, safeResolvedBy, String(review_remarks || 'Closed by Student Affairs Admin').trim()]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Pending password reset request not found.' });
    }
    const row = result.rows[0];
    if (row.user_id) {
      await notifyUser(row.user_id, {
        type: 'SECURITY',
        title: `Password Reset Request #${row.id} Closed`,
        message: `Your password reset request #${row.id} was closed by Student Affairs.${review_remarks ? ` Note: ${review_remarks}` : ''}`,
      });
    }
    await recordAuditLog({
      userId: safeResolvedBy,
      action: 'REJECT_PASSWORD_RESET',
      entity: 'password_reset_requests',
      entityId: row.id,
      metadata: {
        email: row.email,
        review_remarks,
        description: `Rejected password reset request #${row.id} for ${row.email}`,
      },
      req,
    });
    res.json({ ok: true, request: row });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/users/:id/password — Admin password reset or authenticated self-service password change
router.put('/:id/password', requireAuth, async (req, res) => {
  const id = resolvePositiveInt(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Valid user ID is required.' });
  }
  const client = await db.pool.connect();
  try {
    const {
      current_password,
      currentPassword,
      new_password,
      newPassword,
      request_id,
      review_remarks,
      self_service,
    } = req.body || {};
    const safeUpdatedBy = req.actor.id;
    const safeRequestId = resolvePositiveInt(request_id);
    const currentPasswordValue = String(current_password ?? currentPassword ?? '');
    const isSelf = req.actor.id === id;
    const isAdminActor = Boolean(req.actor.isAdminOrCoordinator);

    if (!isAdminActor && !isSelf) {
      return res.status(403).json({ error: 'You can only change your own password.' });
    }

    const isSelfService =
      !isAdminActor ||
      Boolean(self_service) ||
      current_password !== undefined ||
      currentPassword !== undefined;
    if (isSelfService && !isSelf) {
      return res.status(403).json({ error: 'Self-service password changes can only target your own account.' });
    }
    const passwordValue = String(new_password || newPassword || '');
    if (!passwordValue || passwordValue.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }

    const userRes = await client.query(
      'SELECT id, email, first_name, last_name, password_hash FROM users WHERE id = $1',
      [id]
    );
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const target = userRes.rows[0];

    if (isSelfService) {
      if (!currentPasswordValue) {
        return res.status(400).json({ error: 'Current password is required.' });
      }
      const matchesCurrent = target.password_hash
        ? await bcrypt.compare(currentPasswordValue, target.password_hash)
        : false;
      if (!matchesCurrent) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }
      if (passwordValue === currentPasswordValue) {
        return res.status(400).json({ error: 'New password must be different from your current password.' });
      }
    }

    const hashed = await bcrypt.hash(passwordValue, 10);

    await client.query('BEGIN');
    await client.query(
      'UPDATE users SET password_hash = $2, must_change_password = CASE WHEN $3 THEN false ELSE must_change_password END, updated_at = now() WHERE id = $1',
      [id, hashed, isSelfService]
    );
    if (!isSelfService) {
      if (safeRequestId) {
        await client.query(
          `UPDATE password_reset_requests
              SET status = 'COMPLETED',
                  resolved_by = $2,
                  review_remarks = COALESCE($3, 'Password reset by Student Affairs Admin'),
                  resolved_at = now()
            WHERE id = $1`,
          [safeRequestId, safeUpdatedBy, review_remarks || null]
        );
      } else {
        await client.query(
          `UPDATE password_reset_requests
              SET status = 'COMPLETED',
                  resolved_by = $2,
                  review_remarks = COALESCE($3, 'Password reset by Student Affairs Admin'),
                  resolved_at = now()
            WHERE user_id = $1 AND status = 'PENDING'`,
          [id, safeUpdatedBy, review_remarks || null]
        );
      }
    }
    await client.query('COMMIT');

    await notifyUser(target.id, {
      type: 'SECURITY',
      title: isSelfService ? 'Account Password Updated' : 'Account Password Reset by Administration',
      message: isSelfService
        ? 'Your UNIDOS account password was changed. Contact Student Affairs immediately if you did not authorize this update.'
        : 'Your UNIDOS password was reset by Student Affairs Admin. Sign in with your updated credentials and keep them secure.',
    });
    await recordAuditLog({
      userId: safeUpdatedBy || target.id,
      action: isSelfService ? 'USER_CHANGE_PASSWORD' : 'ADMIN_RESET_PASSWORD',
      entity: 'users',
      entityId: target.id,
      metadata: {
        email: target.email,
        request_id: request_id || null,
        description: isSelfService
          ? `Changed account password for ${target.email}`
          : `Reset password for ${target.last_name}, ${target.first_name} (${target.email})`,
      },
      req,
    });

    res.json({
      ok: true,
      message: isSelfService
        ? 'Your account password has been updated.'
        : `Password updated for ${target.email}.`,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// PUT /api/users/:id/verify-student — Admin approves or rejects a pending student COR registration
router.put('/:id/verify-student', requireAdmin, async (req, res) => {
  const id = resolvePositiveInt(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Valid student user ID is required.' });
  }
  const client = await db.pool.connect();
  try {
    const rawDecision = String(req.body?.decision || '').trim().toUpperCase();
    const rejectionReason = String(req.body?.rejection_reason ?? req.body?.rejectionReason ?? '').trim();

    if (!['APPROVE', 'APPROVED', 'REJECT', 'REJECTED'].includes(rawDecision)) {
      return res.status(400).json({ error: 'Decision must be APPROVE or REJECT.' });
    }
    const isApprove = rawDecision.startsWith('APPROV');
    if (!isApprove && !rejectionReason) {
      return res.status(400).json({ error: 'A rejection reason is required when rejecting a student registration.' });
    }

    await client.query('BEGIN');
    const userRes = await client.query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.role, u.status, s.id AS student_id
         FROM users u
         JOIN students s ON s.user_id = u.id
        WHERE u.id = $1
        LIMIT 1
        FOR UPDATE`,
      [id]
    );
    if (userRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Student registration not found.' });
    }
    const target = userRes.rows[0];
    if (!['STUDENT', 'OFFICER'].includes(target.role)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Only student registrations can be verified here.' });
    }

    if (isApprove) {
      await client.query(
        `UPDATE users
            SET status = 'ACTIVE'::user_status,
                updated_at = now()
          WHERE id = $1`,
        [id]
      );
      await client.query(
        `UPDATE students
            SET cor_rejection_reason = NULL,
                cor_reviewed_by = $2,
                cor_reviewed_at = now()
          WHERE user_id = $1`,
        [id, req.actor.id]
      );
    } else {
      await client.query(
        `UPDATE users
            SET status = 'REJECTED'::user_status,
                updated_at = now()
          WHERE id = $1`,
        [id]
      );
      await client.query(
        `UPDATE students
            SET cor_rejection_reason = $2,
                cor_reviewed_by = $3,
                cor_reviewed_at = now()
          WHERE user_id = $1`,
        [id, rejectionReason, req.actor.id]
      );
    }

    await client.query('COMMIT');

    await notifyUser(id, {
      type: 'REGISTRATION',
      title: isApprove ? 'Student Registration Approved' : 'Student Registration Rejected',
      message: isApprove
        ? 'Your Certificate of Registration (COR) has been verified and your student account is now active.'
        : `Your registration was rejected: ${rejectionReason}. Please sign in on the registration page to update your details or upload a clearer COR.`,
    });

    await recordAuditLog({
      userId: req.actor.id,
      action: isApprove ? 'APPROVE_STUDENT_REGISTRATION' : 'REJECT_STUDENT_REGISTRATION',
      entity: 'users',
      entityId: id,
      metadata: {
        email: target.email,
        decision: isApprove ? 'APPROVED' : 'REJECTED',
        rejection_reason: isApprove ? null : rejectionReason,
        description: `${isApprove ? 'Approved' : 'Rejected'} student COR registration for ${target.email}.`,
      },
      req,
    });

    const fullProfile = await buildUserProfile(id);
    return res.json({ ok: true, user: fullProfile });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// GET /api/users/:id/cor — Retrieve stored student COR file bytes & filename
router.get('/:id/cor', requireAuth, async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid user ID is required.' });
    }
    const result = await db.query(
      `SELECT s.id AS student_id, u.id AS user_id, s.cor_file_name, s.cor_file_data
         FROM users u
         JOIN students s ON s.user_id = u.id
        WHERE u.id = $1 OR s.id = $1
        ORDER BY CASE WHEN u.id = $1 THEN 0 ELSE 1 END
        LIMIT 1`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'COR record not found.' });
    }
    const record = result.rows[0];
    if (!req.actor.isAdminOrCoordinator && req.actor.id !== record.user_id) {
      return res.status(403).json({ error: 'You are not authorized to access this COR document.' });
    }
    res.json(record);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/users/:id — Get a single user profile by ID
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const profile = await buildUserProfile(req.params.id);
    if (!profile) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (!req.actor.isAdminOrCoordinator && !req.actor.isAdviser && req.actor.id !== profile.id) {
      return res.status(403).json({ error: 'You are not authorized to view this user profile.' });
    }
    res.json(profile);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/users/register — Register a new Student, Officer, or Teacher (Faculty Adviser) account
router.post('/register', async (req, res) => {
  const client = await db.pool.connect();
  try {
    const {
      email,
      password,
      role,
      account_type,
      accountType,
      first_name,
      firstName,
      middle_name,
      middleName,
      last_name,
      lastName,
      suffix,
      title,
      academic_rank,
      academicRank,
      status,
      student_number,
      studentId,
      program_id,
      program,
      year_level,
      yearLevel,
      cor_file_name,
      corFileName,
      cor_file_data,
      corFileData,
      cor_confirmed,
      corConfirmed,
      require_cor,
      organization_id,
      organizationId,
      position,
      custom_title,
      customTitle,
      committee,
      direct_enroll,
      directEnroll,
      employee_number,
      employeeNumber,
      college_id,
      collegeId,
      department_id,
      departmentId,
    } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const fName = (first_name || firstName || cleanEmail.split('@')[0]).trim();
    const lName = (last_name || lastName || 'User').trim();
    const mName = (middle_name || middleName || '').trim() || null;
    const sfx = (suffix || '').trim() || null;
    const acctType = String(account_type || accountType || '').trim().toUpperCase();
    const rawRole = String(role || '').trim().toUpperCase();

    const preTargetOrgId = resolvePositiveInt(organization_id || organizationId) || 0;
    const isDirectEnroll = Boolean(direct_enroll || directEnroll);
    const actor = await resolveActorContext(extractActorUserId(req), preTargetOrgId || null);

    const validDirectPositions = ['PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY', 'TREASURER', 'AUDITOR', 'PRO', 'OTHER_OFFICER', 'MEMBER'];
    const rawDirectPos = String(position || 'OTHER_OFFICER').trim().toUpperCase().replace(/[\s.-]+/g, '_');
    const resolvedDirectPos =
      rawDirectPos === 'PIO'
        ? 'PRO'
        : rawDirectPos === 'REGULAR_MEMBER' || rawDirectPos === 'GENERAL_MEMBER'
          ? 'MEMBER'
          : (validDirectPositions.includes(rawDirectPos) ? rawDirectPos : 'OTHER_OFFICER');

    let userRole = 'STUDENT';
    if (acctType === 'TEACHER' || rawRole === 'ADVISER' || rawRole === 'TEACHER') {
      if (!actor || actor.inactive || !actor.isAdmin) {
        return res.status(403).json({
          error: 'Faculty Adviser accounts can only be created by Student Affairs Administration.',
        });
      }
      userRole = 'ADVISER';
    } else if (rawRole === 'ADMIN') {
      userRole = actor && !actor.inactive && actor.isAdmin ? 'ADMIN' : 'STUDENT';
    } else if (isDirectEnroll && preTargetOrgId > 0) {
      userRole = resolvedDirectPos === 'MEMBER' ? 'STUDENT' : 'OFFICER';
    } else {
      userRole = 'STUDENT';
    }

    const isPublicStudentRegistration = userRole === 'STUDENT' && !isDirectEnroll;
    const isPublicAdviserRegistration = userRole === 'ADVISER' && !(actor && !actor.inactive && actor.isAdmin);
    const requestedStatus = String(status || '').toUpperCase();
    const userStatus =
      actor && !actor.inactive && actor.isAdmin && ['ACTIVE', 'SUSPENDED', 'PENDING', 'REJECTED', 'INACTIVE'].includes(requestedStatus)
        ? requestedStatus
        : (isPublicStudentRegistration || isPublicAdviserRegistration)
          ? 'PENDING'
          : 'ACTIVE';

    const stdNumber = String(student_number || studentId || '').trim();
    if (stdNumber && !/^\d+$/.test(stdNumber)) {
      return res.status(400).json({ error: 'Student ID must contain digits only.' });
    }

    const empNumber = String(employee_number || employeeNumber || '').trim();
    if (userRole === 'ADVISER' && acctType === 'TEACHER' && !empNumber) {
      return res.status(400).json({ error: 'Employee number is required for teacher registration.' });
    }

    let resolvedCorName = String(cor_file_name || corFileName || '').trim() || null;
    let resolvedCorData = cor_file_data || corFileData || null;
    const isCorConfirmed = Boolean(cor_confirmed ?? corConfirmed);

    if ((require_cor || isPublicStudentRegistration) && userRole !== 'ADVISER') {
      const corCheck = validateCorImagePayload(resolvedCorName, resolvedCorData);
      if (!corCheck.ok) {
        return res.status(400).json({ error: corCheck.error });
      }
      if (isPublicStudentRegistration && !isCorConfirmed) {
        return res.status(400).json({
          error: 'Please review your uploaded COR image preview and confirm it before submitting.',
        });
      }
      resolvedCorName = corCheck.cleanName;
      resolvedCorData = corCheck.cleanData;
    }

    if (isDirectEnroll && preTargetOrgId > 0) {
      const permCheck = await requireOfficerPermission({
        actorUserId: extractActorUserId(req),
        organizationId: preTargetOrgId,
        permission: 'enrollOfficers',
        allowAdviser: true,
        targetAssignPosition: resolvedDirectPos,
      });
      if (!permCheck.allowed) {
        return res.status(permCheck.status).json({ error: permCheck.error });
      }
    }

    const needsStudentRecord = userRole !== 'ADVISER' && (Boolean(stdNumber) || userRole === 'STUDENT' || userRole === 'OFFICER');
    const password_hash = await bcrypt.hash(password, 10);

    let resolvedCollegeId = resolvePositiveInt(college_id || collegeId);
    const resolvedDeptId = resolvePositiveInt(department_id || departmentId);
    if (!resolvedCollegeId && resolvedDeptId) {
      const deptRes = await client.query('SELECT college_id FROM departments WHERE id = $1', [resolvedDeptId]);
      resolvedCollegeId = deptRes.rows[0]?.college_id || null;
    }

    let adviserRequestPending = false;
    let assignedAdviserOrgName = null;

    await client.query('BEGIN');

    const existingEmailRes = await client.query(
      'SELECT id FROM users WHERE lower(email) = lower($1) LIMIT 1',
      [cleanEmail]
    );
    if (existingEmailRes.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: DUPLICATE_EMAIL_MESSAGE });
    }

    const progId = needsStudentRecord ? await resolveOrEnsureProgramId(program_id, program, client) : null;

    const userRes = await client.query(
      `INSERT INTO users (email, password_hash, first_name, middle_name, last_name, suffix, role, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [cleanEmail, password_hash, fName, mName, lName, sfx, userRole, userStatus]
    );
    const createdUserId = userRes.rows[0].id;

    if (needsStudentRecord) {
      const resolvedStdNum = stdNumber || String(20260000 + createdUserId);
      const validYear = parseYearLevelNumber(year_level ?? yearLevel ?? 1);

      const stdInsert = await client.query(
        `INSERT INTO students (user_id, student_number, program_id, year_level, cor_file_name, cor_file_data)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id) DO UPDATE
           SET student_number = EXCLUDED.student_number,
               program_id = EXCLUDED.program_id,
               year_level = EXCLUDED.year_level,
               cor_file_name = COALESCE(EXCLUDED.cor_file_name, students.cor_file_name),
               cor_file_data = COALESCE(EXCLUDED.cor_file_data, students.cor_file_data)
         RETURNING id`,
        [createdUserId, resolvedStdNum, progId, validYear, resolvedCorName, resolvedCorData]
      );

      if (preTargetOrgId > 0 && stdInsert.rows[0]?.id) {
        const studentDbId = stdInsert.rows[0].id;
        const targetOrgRes = await client.query(
          `SELECT o.id, o.name, o.status, o.scope, o.college_id, o.department_id,
                  o.eligible_level, o.min_year_level, o.max_year_level,
                  COALESCE(o.membership_type, 'WIDE') AS membership_type,
                  c.name AS college_name,
                  d.name AS department_name
             FROM organizations o
        LEFT JOIN colleges c ON c.id = o.college_id
        LEFT JOIN departments d ON d.id = o.department_id
            WHERE o.id = $1
            LIMIT 1`,
          [preTargetOrgId]
        );
        const targetOrg = targetOrgRes.rows[0] || null;
        if (!targetOrg) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'Selected organization not found.' });
        }
        const studentAcademicProfile = await loadStudentAcademicProfile(studentDbId, client);
        const regElig = (direct_enroll || directEnroll)
          ? checkDirectEnrollmentEligibility(targetOrg, studentAcademicProfile, resolvedDirectPos)
          : checkOrganizationAcademicEligibility(targetOrg, studentAcademicProfile);
        if (!regElig.ok) {
          await client.query('ROLLBACK');
          return res.status(403).json({ error: regElig.error });
        }

        if (direct_enroll || directEnroll) {
          const resolvedPos = resolvedDirectPos;
          const resolvedCustomTitle = resolvedPos === 'MEMBER'
            ? null
            : ((custom_title || customTitle || '').trim() || (resolvedPos === 'OTHER_OFFICER' && position && !validDirectPositions.includes(rawDirectPos) ? String(position).trim() : null));
          const SINGLE_SEAT_ROLES = ['PRESIDENT', 'VICE_PRESIDENT', 'SECRETARY', 'TREASURER', 'AUDITOR', 'PRO'];
          const displacedStudentIds = [];
          if (SINGLE_SEAT_ROLES.includes(resolvedPos)) {
            const displacedRes = await client.query(
              `UPDATE organization_members
                  SET position = 'MEMBER'::member_position,
                      custom_title = NULL
                WHERE organization_id = $1 AND position = $2::member_position AND status = 'ACTIVE' AND student_id != $3
                RETURNING student_id`,
              [preTargetOrgId, resolvedPos, studentDbId]
            );
            for (const row of displacedRes.rows || []) {
              if (row.student_id) displacedStudentIds.push(row.student_id);
            }
          }
          await client.query(
            `INSERT INTO organization_members (organization_id, student_id, position, custom_title, committee, status)
             VALUES ($1, $2, $3, $4, $5, 'ACTIVE')
             ON CONFLICT (organization_id, student_id)
             DO UPDATE SET position = EXCLUDED.position,
                           custom_title = EXCLUDED.custom_title,
                           committee = EXCLUDED.committee,
                           status = 'ACTIVE'`,
            [
              preTargetOrgId,
              studentDbId,
              resolvedPos,
              resolvedCustomTitle,
              committee || (resolvedPos === 'MEMBER' ? 'General Membership' : 'General Operations Committee'),
            ]
          );
          // Sync users.role back to STUDENT for any displaced holder who has no other active officer seat
          for (const displacedId of displacedStudentIds) {
            const otherSeats = await client.query(
              `SELECT 1 FROM organization_members
                WHERE student_id = $1 AND status = 'ACTIVE' AND position != 'MEMBER'::member_position
                LIMIT 1`,
              [displacedId]
            );
            if (otherSeats.rows.length === 0) {
              await client.query(
                `UPDATE users u
                    SET role = 'STUDENT'::user_role
                   FROM students s
                  WHERE s.id = $1 AND u.id = s.user_id AND u.role = 'OFFICER'::user_role`,
                [displacedId]
              );
            }
          }
        } else {
          await client.query(
            `INSERT INTO organization_applications (organization_id, applicant_id, message, cor_file_name, cor_file_data, status)
             VALUES ($1, $2, $3, $4, $5, 'PENDING')
             ON CONFLICT (organization_id, applicant_id) WHERE status = 'PENDING'
             DO UPDATE SET cor_file_name = COALESCE(EXCLUDED.cor_file_name, organization_applications.cor_file_name),
                           cor_file_data = COALESCE(EXCLUDED.cor_file_data, organization_applications.cor_file_data)`,
            [
              preTargetOrgId,
              studentDbId,
              `Student membership application${position ? ` (${position}${committee ? ` — ${committee}` : ''})` : ''}.`,
              resolvedCorName,
              resolvedCorData,
            ]
          );
        }
      }
    }

    if (empNumber || userRole === 'ADVISER') {
      const resolvedEmpNum = empNumber || `ADV-${createdUserId}`;
      const advTitle = String(title || academic_rank || academicRank || '').trim() || null;
      const advInsert = await client.query(
        `INSERT INTO advisers (user_id, employee_number, title, college_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id) DO UPDATE
           SET employee_number = EXCLUDED.employee_number,
               title = COALESCE(EXCLUDED.title, advisers.title),
               college_id = COALESCE(EXCLUDED.college_id, advisers.college_id)
         RETURNING id`,
        [createdUserId, resolvedEmpNum, advTitle, resolvedCollegeId]
      );
      const createdAdviserId = advInsert.rows[0]?.id;

      // Only admins may directly assign an adviser during registration; self-registered teachers always create a pending request
      if (preTargetOrgId > 0 && createdAdviserId) {
        const orgRes = await client.query('SELECT id, name FROM organizations WHERE id = $1', [preTargetOrgId]);
        if (orgRes.rows.length > 0) {
          assignedAdviserOrgName = orgRes.rows[0].name;
          const activeAdvRes = await client.query(
            'SELECT adviser_id FROM organization_advisers WHERE organization_id = $1 AND ended_at IS NULL LIMIT 1',
            [preTargetOrgId]
          );
          if (actor && !actor.inactive && actor.isAdmin && activeAdvRes.rows.length === 0) {
            await client.query(
              `INSERT INTO organization_advisers (organization_id, adviser_id, assigned_by, assigned_at)
               VALUES ($1, $2, $3, now())`,
              [preTargetOrgId, createdAdviserId, actor.user.id]
            );
          } else {
            const existingPendingReq = await client.query(
              `SELECT id FROM adviser_change_requests
                WHERE organization_id = $1 AND status = 'PENDING'
                LIMIT 1`,
              [preTargetOrgId]
            );
            if (existingPendingReq.rows.length === 0) {
              await client.query(
                `INSERT INTO adviser_change_requests (organization_id, current_adviser_id, proposed_adviser_id, requested_by, reason, status)
                 VALUES ($1, $2, $3, $4, $5, 'PENDING')`,
                [
                  preTargetOrgId,
                  activeAdvRes.rows[0]?.adviser_id || null,
                  createdAdviserId,
                  createdUserId,
                  'Self-registered teacher requested faculty adviser assignment.',
                ]
              );
              adviserRequestPending = true;
            }
          }
        }
      }
    }

    await client.query('COMMIT');

    const fullProfile = await buildUserProfile(createdUserId);

    if (userRole === 'ADVISER') {
      await notifyAdmins({
        type: 'ADVISER',
        title: `New Teacher Registered: ${lName}, ${fName}`,
        message: `${fName} ${lName} (${cleanEmail}) registered as a Faculty Teacher/Adviser${assignedAdviserOrgName ? (adviserRequestPending ? ` and requested assignment to ${assignedAdviserOrgName}` : ` assigned to ${assignedAdviserOrgName}`) : ''}.`,
      });
    } else if (userRole === 'STUDENT' && userStatus === 'PENDING') {
      await notifyAdmins({
        type: 'STUDENT_COR_REGISTRATION',
        title: `Pending Student COR Review: ${lName}, ${fName}`,
        message: `${fName} ${lName} (${cleanEmail}) submitted a student registration and COR for administrator verification.`,
      });
    }

    await recordAuditLog({
      userId: createdUserId,
      action: userRole === 'ADVISER' ? 'TEACHER_REGISTER' : 'USER_REGISTER',
      entity: 'users',
      entityId: createdUserId,
      metadata: {
        name: `${lName}, ${fName}`,
        email: cleanEmail,
        role: userRole,
        status: userStatus,
        account_type: acctType || userRole,
        description: `New ${userRole === 'ADVISER' ? 'teacher / faculty adviser' : 'student'} account registered for ${fName} ${lName} (${cleanEmail}).`,
      },
      req,
    });

    const isPendingAccount = userStatus !== 'ACTIVE';
    let sessionToken = null;
    if (!isDirectEnroll && !isPendingAccount && fullProfile?.id) {
      sessionToken = signSessionToken({ userId: fullProfile.id, role: fullProfile.role }, DEFAULT_TTL_SECONDS);
      setSessionCookie(res, req, sessionToken, false);
    }

    return res.status(201).json({
      ...fullProfile,
      ...(sessionToken ? { token: sessionToken } : {}),
      pendingApproval: isPendingAccount,
      adviserRequestPending,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    if (err.code === '23505') {
      const detail = String(err.constraint || err.detail || '').toLowerCase();
      if (detail.includes('email')) {
        return res.status(409).json({ error: DUPLICATE_EMAIL_MESSAGE });
      }
      if (detail.includes('adviser_change') || detail.includes('pending_change_request')) {
        return res.status(409).json({
          error: 'This organization already has a pending faculty adviser change request. Register without selecting that organization or contact Student Affairs.',
        });
      }
      return res.status(409).json({ error: 'An account with this email or student/employee number already exists.' });
    }
    return res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// POST /api/users/register/resubmit — Allow a rejected student to correct details / replace COR and resubmit
router.post('/register/resubmit', async (req, res) => {
  const client = await db.pool.connect();
  try {
    const {
      email,
      password,
      first_name,
      firstName,
      middle_name,
      middleName,
      last_name,
      lastName,
      student_number,
      studentId,
      program_id,
      program,
      year_level,
      yearLevel,
      cor_file_name,
      corFileName,
      cor_file_data,
      corFileData,
      cor_confirmed,
      corConfirmed,
    } = req.body || {};

    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPassword = typeof password === 'string' ? password : String(password || '');
    if (!cleanEmail || !rawPassword) {
      return res.status(400).json({ error: 'Email and password are required to resubmit your registration.' });
    }

    const corCheck = validateCorImagePayload(cor_file_name || corFileName, cor_file_data || corFileData);
    if (!corCheck.ok) {
      return res.status(400).json({ error: corCheck.error });
    }
    if (!(cor_confirmed ?? corConfirmed)) {
      return res.status(400).json({ error: 'Please review and confirm your updated COR image before resubmitting.' });
    }

    const userRes = await client.query(
      `SELECT u.id, u.email, u.password_hash, u.role, u.status, u.first_name, u.middle_name, u.last_name,
              s.id AS student_db_id, s.student_number, s.program_id, s.year_level
         FROM users u
         JOIN students s ON s.user_id = u.id
        WHERE lower(u.email) = lower($1)
        LIMIT 1`,
      [cleanEmail]
    );
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'No student registration found for that email address.' });
    }
    const existing = userRes.rows[0];
    const isMatch = existing.password_hash?.startsWith('$2')
      ? await bcrypt.compare(rawPassword, existing.password_hash)
      : false;
    if (!isMatch) {
      return res.status(401).json({ error: 'Incorrect password. Please enter the password you used during registration.' });
    }
    if (existing.role !== 'STUDENT' || existing.status !== 'REJECTED') {
      return res.status(400).json({ error: 'Only rejected student registrations can be resubmitted here.' });
    }

    const nextStdNum = String(student_number || studentId || existing.student_number || '').trim();
    if (!/^\d+$/.test(nextStdNum)) {
      return res.status(400).json({ error: 'Student ID must contain digits only.' });
    }

    await client.query('BEGIN');
    const progId = (program_id || program)
      ? await resolveOrEnsureProgramId(program_id, program, client)
      : existing.program_id;
    const validYear = (year_level ?? yearLevel) !== undefined
      ? parseYearLevelNumber(year_level ?? yearLevel)
      : existing.year_level;

    await client.query(
      `UPDATE users
          SET first_name = $2,
              middle_name = $3,
              last_name = $4,
              status = 'PENDING'::user_status,
              updated_at = now()
        WHERE id = $1`,
      [
        existing.id,
        String(first_name || firstName || existing.first_name).trim(),
        middle_name !== undefined || middleName !== undefined
          ? (String(middle_name ?? middleName ?? '').trim() || null)
          : existing.middle_name,
        String(last_name || lastName || existing.last_name).trim(),
      ]
    );

    await client.query(
      `UPDATE students
          SET student_number = $2,
              program_id = $3,
              year_level = $4,
              cor_file_name = $5,
              cor_file_data = $6,
              cor_rejection_reason = NULL,
              cor_reviewed_by = NULL,
              cor_reviewed_at = NULL
        WHERE user_id = $1`,
      [existing.id, nextStdNum, progId, validYear, corCheck.cleanName, corCheck.cleanData]
    );
    await client.query('COMMIT');

    await notifyAdmins({
      type: 'STUDENT_COR_REGISTRATION',
      title: `Resubmitted Student COR: ${cleanEmail}`,
      message: `${cleanEmail} updated their registration and uploaded a new COR for review.`,
    });

    await recordAuditLog({
      userId: existing.id,
      action: 'STUDENT_RESUBMIT_REGISTRATION',
      entity: 'users',
      entityId: existing.id,
      metadata: {
        email: cleanEmail,
        description: `Student ${cleanEmail} resubmitted registration with a new COR image.`,
      },
      req,
    });

    const fullProfile = await buildUserProfile(existing.id);
    return res.json({
      ok: true,
      pendingApproval: true,
      user: fullProfile,
      message: 'Your updated registration and COR have been resubmitted for administrator approval.',
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(err);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Student ID is already assigned to another account.' });
    }
    return res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// POST /api/users/login — Authenticate user by email, student number, or employee number
router.post('/login', async (req, res) => {
  try {
    const body = req.body || {};
    const rawIdentifier = body.identifier || body.email || '';
    const identifier = String(rawIdentifier).trim();
    const password = typeof body.password === 'string' ? body.password : String(body.password || '');

    console.log(`[LOGIN ATTEMPT] Identifier: "${identifier}", Password provided: ${Boolean(password)}`);

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Email or ID, and password are required' });
    }

    const result = await db.query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.suffix, u.password_hash, u.role, u.status,
              s.cor_rejection_reason
         FROM users u
    LEFT JOIN students s ON s.user_id = u.id
    LEFT JOIN advisers a ON a.user_id = u.id
        WHERE lower(trim(u.email)) = lower($1)
           OR lower(trim(COALESCE(s.student_number, ''))) = lower($1)
           OR lower(trim(COALESCE(a.employee_number, ''))) = lower($1)
        LIMIT 1`,
      [identifier]
    );

    if (result.rows.length === 0) {
      await recordAuditLog({
        userId: null,
        action: 'LOGIN_FAILED',
        entity: 'users',
        metadata: {
          identifier,
          reason: 'No account found with this email or ID',
          description: `Failed login attempt for identifier "${identifier}" (Account not found).`,
        },
        req,
      });
      return res.status(401).json({ error: 'No account found with this email or ID. Please check your credentials or register.' });
    }

    const user = result.rows[0];
    const isMatch =
      user.password_hash && user.password_hash.startsWith('$2')
        ? await bcrypt.compare(password, user.password_hash)
        : false;

    if (!isMatch) {
      await recordAuditLog({
        userId: user.id,
        action: 'LOGIN_FAILED',
        entity: 'users',
        entityId: user.id,
        metadata: {
          identifier,
          email: user.email,
          role: user.role,
          reason: 'Incorrect password',
          description: `Failed login attempt for ${user.email} (Incorrect password).`,
        },
        req,
      });
      return res.status(401).json({ error: 'Incorrect password. Please verify and try again.' });
    }

    if (user.status !== 'ACTIVE' && user.status !== 'INACTIVE') {
      await recordAuditLog({
        userId: user.id,
        action: 'LOGIN_BLOCKED',
        entity: 'users',
        entityId: user.id,
        metadata: {
          email: user.email,
          role: user.role,
          status: user.status,
          description: `Login blocked for ${user.email}: account is ${user.status.toLowerCase()}.`,
        },
        req,
      });
      if (user.status === 'PENDING') {
        return res.status(403).json({
          code: 'PENDING_APPROVAL',
          error: 'Your registration and Certificate of Registration (COR) are still pending administrator review. You can sign in once approved.',
        });
      }
      if (user.status === 'REJECTED') {
        return res.status(403).json({
          code: 'REGISTRATION_REJECTED',
          canResubmit: true,
          email: user.email,
          rejectionReason: user.cor_rejection_reason || 'Please review your registration details and upload a clear COR image.',
          error: `Your registration was rejected: ${user.cor_rejection_reason || 'Please upload a clearer COR image and resubmit.'}`,
        });
      }
      return res.status(403).json({ error: `This account is ${user.status.toLowerCase()}. Please contact Student Affairs.` });
    }

    const fullProfile = await buildUserProfile(user.id);
    if (!fullProfile) {
      return res.status(500).json({ error: 'Failed to construct user profile.' });
    }

    const onboardingRequired = user.status === 'INACTIVE';

    // Record successful login in audit logs
    const actorDisplayName = `${user.last_name}, ${user.first_name}${user.suffix ? ` ${user.suffix}` : ''}`;
    await recordAuditLog({
      userId: user.id,
      action: onboardingRequired ? 'USER_ONBOARDING_LOGIN' : 'USER_LOGIN',
      entity: 'users',
      entityId: user.id,
      metadata: {
        name: actorDisplayName,
        email: user.email,
        role: user.role,
        onboardingRequired,
        description: onboardingRequired
          ? `Signed in to complete first-login account activation & COR upload (${user.email}).`
          : `Signed in to the UNIDOS ${user.role} portal (${user.email}).`,
      },
      req,
    });

    const rememberMe = Boolean(body.rememberMe ?? body.remember_me);
    const token = signSessionToken(
      { userId: fullProfile.id, role: fullProfile.role },
      rememberMe ? REMEMBER_TTL_SECONDS : DEFAULT_TTL_SECONDS
    );
    setSessionCookie(res, req, token, rememberMe);

    res.json({ ...fullProfile, onboardingRequired, token });
  } catch (err) {
    console.error('[LOGIN ERROR]', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/users/onboarding/complete — First-login activation for adviser-created INACTIVE student accounts
// Student sets a new personal password and uploads their COR, transitioning INACTIVE -> PENDING admin approval.
router.post('/onboarding/complete', requireAuthAllowInactive, async (req, res) => {
  const client = await db.pool.connect();
  try {
    if (req.actor.status !== 'INACTIVE') {
      return res.status(400).json({ error: 'This account does not require first-login onboarding.' });
    }
    const body = req.body || {};
    const newPassword = String(body.new_password ?? body.newPassword ?? '');
    const corFileName = body.cor_file_name ?? body.corFileName;
    const corFileData = body.cor_file_data ?? body.corFileData;
    const corConfirmed = Boolean(body.cor_confirmed ?? body.corConfirmed);

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }

    const corCheck = validateCorImagePayload(corFileName, corFileData);
    if (!corCheck.ok) {
      return res.status(400).json({ error: corCheck.error });
    }
    if (!corConfirmed) {
      return res.status(400).json({
        error: 'Please review your uploaded COR image preview and confirm it before submitting.',
      });
    }

    await client.query('BEGIN');
    const userRes = await client.query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.password_hash, u.status, u.role, s.id AS student_db_id
         FROM users u
         JOIN students s ON s.user_id = u.id
        WHERE u.id = $1
        LIMIT 1
        FOR UPDATE`,
      [req.actor.id]
    );
    if (userRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Student profile not found.' });
    }
    const target = userRes.rows[0];
    if (target.status !== 'INACTIVE') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'This account has already completed onboarding.' });
    }

    const sameAsTemp = target.password_hash ? await bcrypt.compare(newPassword, target.password_hash) : false;
    if (sameAsTemp) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Please choose a new password different from your temporary password.' });
    }

    const nextHash = await bcrypt.hash(newPassword, 10);
    await client.query(
      `UPDATE users
          SET password_hash = $2,
              must_change_password = false,
              status = 'PENDING'::user_status,
              updated_at = now()
        WHERE id = $1`,
      [target.id, nextHash]
    );
    await client.query(
      `UPDATE students
          SET cor_file_name = $2,
              cor_file_data = $3,
              cor_rejection_reason = NULL,
              cor_reviewed_by = NULL,
              cor_reviewed_at = NULL
        WHERE user_id = $1`,
      [target.id, corCheck.cleanName, corCheck.cleanData]
    );
    await client.query('COMMIT');

    await notifyAdmins({
      type: 'STUDENT_COR_REGISTRATION',
      title: `Pending Student COR Review: ${target.last_name}, ${target.first_name}`,
      message: `${target.first_name} ${target.last_name} (${target.email}) activated their adviser-created account and uploaded their COR for administrator verification.`,
    });

    await recordAuditLog({
      userId: target.id,
      action: 'STUDENT_ONBOARDING_COMPLETE',
      entity: 'users',
      entityId: target.id,
      metadata: {
        email: target.email,
        cor_file_name: corCheck.cleanName,
        description: `Completed first-login password setup and COR upload for ${target.email}; awaiting Student Affairs Admin verification.`,
      },
      req,
    });

    clearSessionCookie(res, req);
    return res.json({
      ok: true,
      status: 'PENDING',
      message: 'Your password has been updated and your COR has been submitted for Student Affairs Admin verification. You will be able to access your full portal once approved.',
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[ONBOARDING COMPLETE ERROR]', err);
    return res.status(500).json({ error: 'Server error while completing account activation.' });
  } finally {
    client.release();
  }
});

// POST /api/users/logout — Record user sign-out
router.post('/logout', async (req, res) => {
  try {
    const authUserId = resolvePositiveInt(req.auth?.userId);
    if (authUserId) {
      const uRes = await db.query('SELECT id, email, first_name, last_name, role FROM users WHERE id = $1', [authUserId]);
      if (uRes.rows.length > 0) {
        const u = uRes.rows[0];
        await recordAuditLog({
          userId: u.id,
          action: 'USER_LOGOUT',
          entity: 'users',
          entityId: u.id,
          metadata: {
            email: u.email,
            role: u.role,
            description: `Signed out of the UNIDOS portal (${u.email}).`,
          },
          req,
        });
      }
    }
    clearSessionCookie(res, req);
    res.json({ ok: true, message: 'Logged out successfully' });
  } catch (err) {
    console.error('[LOGOUT ERROR]', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/users/:id — Update user account details, role, status, and linked student/adviser profile
router.put('/:id', requireAuth, async (req, res) => {
  try {
    const id = resolvePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Valid user ID is required.' });
    }
    const isAdminActor = Boolean(req.actor?.isAdminOrCoordinator);
    if (!isAdminActor && req.actor.id !== id) {
      return res.status(403).json({ error: 'You are not authorized to update this user account.' });
    }
    const {
      email,
      first_name,
      firstName,
      middle_name,
      middleName,
      last_name,
      lastName,
      suffix,
      role,
      status,
      student_number,
      studentId,
      program_id,
      program,
      year_level,
      yearLevel,
      employee_number,
      employeeNumber,
      title,
      adviser_title,
      adviserTitle,
      college_id,
      collegeId,
    } = req.body;

    const existingRes = await db.query('SELECT * FROM users WHERE id = $1', [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const current = existingRes.rows[0];

    const requestedRawRole = isAdminActor && role ? String(role).toUpperCase() : current.role;
    const isDemotingToStudent = isAdminActor && requestedRawRole === 'STUDENT';
    const validRole = isAdminActor && ['STUDENT', 'OFFICER', 'ADVISER', 'ADMIN'].includes(requestedRawRole)
      ? requestedRawRole
      : current.role;
    const roleChanged = isAdminActor && Boolean(role) && validRole !== current.role;

    // Map UI status 'INACTIVE' to 'PENDING' if passed
    let statusUpper = isAdminActor && status ? String(status).toUpperCase() : current.status;
    if (statusUpper === 'INACTIVE') statusUpper = 'PENDING';
    const validStatus = isAdminActor && ['ACTIVE', 'SUSPENDED', 'PENDING', 'REJECTED'].includes(statusUpper) ? statusUpper : current.status;

    const nextFirstName = String(first_name ?? firstName ?? current.first_name ?? '').trim();
    const nextLastName = String(last_name ?? lastName ?? current.last_name ?? '').trim();
    if (!nextFirstName || !nextLastName) {
      return res.status(400).json({ error: 'First name and last name are required.' });
    }
    const nextEmail = isAdminActor
      ? String(email || current.email || '').trim()
      : String(current.email || '').trim();

    await db.query(
      `UPDATE users
          SET email = $1,
              first_name = $2,
              middle_name = $3,
              last_name = $4,
              suffix = $5,
              role = $6,
              status = $7
        WHERE id = $8`,
      [
        nextEmail,
        nextFirstName,
        middle_name !== undefined ? (String(middle_name || '').trim() || null) : middleName !== undefined ? (String(middleName || '').trim() || null) : current.middle_name,
        nextLastName,
        suffix !== undefined ? (String(suffix || '').trim() || null) : current.suffix,
        validRole,
        validStatus,
        id,
      ]
    );

    // Sync organization_members position and status only when an admin explicitly changes the user's role
    if (roleChanged && isDemotingToStudent) {
      const studentRes = await db.query('SELECT id FROM students WHERE user_id = $1', [id]);
      if (studentRes.rows.length > 0) {
        const studentId = studentRes.rows[0].id;
        // Deactivate organization memberships so student does not reflect in any organization
        await db.query(
          "UPDATE organization_members SET status = 'INACTIVE'::member_status, position = 'MEMBER'::member_position, custom_title = NULL, left_at = now() WHERE student_id = $1",
          [studentId]
        );
        // Cancel approved applications so they no longer reflect as active approvals
        await db.query(
          "UPDATE organization_applications SET status = 'CANCELLED'::application_status WHERE applicant_id = $1 AND status = 'APPROVED'",
          [studentId]
        );
      }
    } else if (roleChanged && validRole === 'OFFICER') {
      const studentRes = await db.query('SELECT id FROM students WHERE user_id = $1', [id]);
      if (studentRes.rows.length > 0) {
        const studentId = studentRes.rows[0].id;
        const orgMem = await db.query(
          'SELECT id, organization_id, position, status FROM organization_members WHERE student_id = $1 ORDER BY id DESC LIMIT 1',
          [studentId]
        );
        if (orgMem.rows.length > 0) {
          const targetMem = orgMem.rows[0];
          await db.query(
            `UPDATE organization_members
                SET status = 'ACTIVE'::member_status,
                    left_at = NULL
              WHERE id = $1`,
            [targetMem.id]
          );
        }
      }
    }

    if (student_number !== undefined || studentId !== undefined || program_id !== undefined || program !== undefined || year_level !== undefined || yearLevel !== undefined) {
      const stdRes = await db.query('SELECT * FROM students WHERE user_id = $1', [id]);
      const rawStdNum = isAdminActor ? String(student_number ?? studentId ?? '').trim() : '';
      if (rawStdNum && !/^\d+$/.test(rawStdNum)) {
        return res.status(400).json({ error: 'Student ID must contain digits only.' });
      }
      const explicitProgId = resolvePositiveInt(program_id);
      const progId = await resolveOrEnsureProgramId(
        explicitProgId ?? (program ? null : stdRes.rows[0]?.program_id),
        program
      );
      const validYear = parseYearLevelNumber(year_level ?? yearLevel ?? stdRes.rows[0]?.year_level ?? 1);
      const resolvedStdNum = (rawStdNum || stdRes.rows[0]?.student_number || String(20260000 + Number(id))).trim();

      await db.query(
        `INSERT INTO students (user_id, student_number, program_id, year_level)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id) DO UPDATE
           SET student_number = EXCLUDED.student_number,
               program_id = EXCLUDED.program_id,
               year_level = EXCLUDED.year_level`,
        [id, resolvedStdNum, progId, validYear]
      );
    }

    if (
      validRole === 'ADVISER' ||
      employee_number !== undefined ||
      employeeNumber !== undefined ||
      title !== undefined ||
      adviser_title !== undefined ||
      adviserTitle !== undefined ||
      college_id !== undefined ||
      collegeId !== undefined
    ) {
      const advRes = await db.query('SELECT * FROM advisers WHERE user_id = $1', [id]);
      const rawEmpNum = isAdminActor ? String(employee_number ?? employeeNumber ?? '').trim() : '';
      const resolvedEmpNum = (rawEmpNum || advRes.rows[0]?.employee_number || `ADV-${id}`).trim();
      const rawTitleInput = title !== undefined ? title : (adviser_title !== undefined ? adviser_title : adviserTitle);
      const resolvedTitle =
        rawTitleInput !== undefined
          ? (String(rawTitleInput || '').trim() || null)
          : (advRes.rows[0]?.title ?? null);
      const hasExplicitCollege = college_id !== undefined || collegeId !== undefined;
      const rawCollegeVal = college_id !== undefined ? college_id : collegeId;
      const resolvedColId = hasExplicitCollege
        ? (rawCollegeVal === '' || rawCollegeVal === null ? null : (resolvePositiveInt(rawCollegeVal) ?? advRes.rows[0]?.college_id ?? null))
        : (advRes.rows[0]?.college_id ?? null);

      await db.query(
        `INSERT INTO advisers (user_id, employee_number, title, college_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id) DO UPDATE
           SET employee_number = EXCLUDED.employee_number,
               title = EXCLUDED.title,
               college_id = EXCLUDED.college_id`,
        [id, resolvedEmpNum, resolvedTitle, resolvedColId]
      );
    }

    const updatedProfile = await buildUserProfile(id);

    const changedRole = validRole !== current.role;
    const changedStatus = validStatus !== current.status;
    let updateDesc = `Updated account profile for ${updatedProfile?.name || updatedProfile?.email || `User #${id}`}`;
    if (changedRole && changedStatus) {
      updateDesc = `Updated ${updatedProfile?.name || updatedProfile?.email}: role changed from ${current.role} to ${validRole}, status changed from ${current.status} to ${validStatus}`;
    } else if (changedRole) {
      updateDesc = `Changed role of ${updatedProfile?.name || updatedProfile?.email} from ${current.role} to ${validRole}`;
    } else if (changedStatus) {
      updateDesc = `Changed status of ${updatedProfile?.name || updatedProfile?.email} from ${current.status} to ${validStatus}`;
    }

    await recordAuditLog({
      userId: resolvePositiveInt(req.body.updated_by || req.body.admin_id) || id,
      action: changedRole ? 'UPDATE_USER_ROLE' : (changedStatus ? 'UPDATE_USER_STATUS' : 'UPDATE_USER_PROFILE'),
      entity: 'users',
      entityId: id,
      metadata: {
        target_user_id: id,
        target_email: updatedProfile?.email,
        previous_role: current.role,
        new_role: validRole,
        previous_status: current.status,
        new_status: validStatus,
        description: updateDesc,
      },
      req,
    }).catch(() => null);

    res.json(updatedProfile);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account or student number with that value already exists.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

router.buildUserProfile = buildUserProfile;
router.validateCorImagePayload = validateCorImagePayload;

module.exports = router;
