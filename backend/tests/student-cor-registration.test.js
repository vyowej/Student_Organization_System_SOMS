const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const bcrypt = require('bcryptjs');

// Valid 1x1 PNG & JPEG base64 fixtures
const VALID_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_B64}`;
const SPOOFED_PDF_DATA_URL = `data:image/png;base64,${Buffer.from('%PDF-1.4 fake pdf').toString('base64')}`;

// Mock db before requiring app/routes so tests run deterministically without a live Postgres instance
const db = require('../db');
const { signSessionToken } = require('../auth');

const state = {
  nextUserId: 10,
  nextStudentId: 10,
  users: [],
  students: [],
  programs: [{ id: 1, department_id: 1, name: 'Bachelor of Science in Computer Science', acronym: 'BSCS' }],
};

function resetState() {
  state.nextUserId = 10;
  state.nextStudentId = 10;
  state.users = [
    {
      id: 1,
      email: 'admin@wmsu.edu.ph',
      password_hash: bcrypt.hashSync('admin123', 4),
      first_name: 'System',
      middle_name: null,
      last_name: 'Administrator',
      suffix: null,
      role: 'ADMIN',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: 2,
      email: 'other.student@wmsu.edu.ph',
      password_hash: bcrypt.hashSync('pass123', 4),
      first_name: 'Other',
      middle_name: null,
      last_name: 'Student',
      suffix: null,
      role: 'STUDENT',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
  state.students = [
    {
      id: 2,
      user_id: 2,
      student_number: '202400002',
      program_id: 1,
      year_level: 2,
      cor_file_name: 'other-cor.png',
      cor_file_data: VALID_PNG_DATA_URL,
      cor_rejection_reason: null,
      cor_reviewed_by: 1,
      cor_reviewed_at: new Date().toISOString(),
    },
  ];
}

function mockQuery(sql, params = []) {
  const text = String(sql).replace(/\s+/g, ' ').trim();

  // Transaction control
  if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(text)) {
    return Promise.resolve({ rows: [], rowCount: 0 });
  }

  // loadAuthenticatedActor in backend/auth.js
  if (text.includes('FROM users u') && text.includes('LEFT JOIN advisers a') && text.includes('WHERE u.id = $1')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    if (!u) return Promise.resolve({ rows: [] });
    const s = state.students.find((x) => x.user_id === u.id);
    return Promise.resolve({
      rows: [{ ...u, adviser_id: null, is_coordinator: false, student_id: s?.id || null }],
    });
  }

  // check-email & duplicate email check
  if (text.startsWith('SELECT id, status FROM users WHERE lower(email) = lower($1)') ||
      text.startsWith('SELECT id FROM users WHERE lower(email) = lower($1)')) {
    const target = String(params[0] || '').toLowerCase();
    const found = state.users.find((u) => u.email.toLowerCase() === target);
    return Promise.resolve({ rows: found ? [{ id: found.id, status: found.status }] : [] });
  }

  // programs lookup
  if (text.startsWith('SELECT id FROM programs WHERE id = $1')) {
    const p = state.programs.find((x) => x.id === Number(params[0]));
    return Promise.resolve({ rows: p ? [{ id: p.id }] : [] });
  }
  if (text.startsWith('SELECT id FROM programs WHERE lower(acronym)')) {
    return Promise.resolve({ rows: [{ id: 1 }] });
  }

  // INSERT INTO users
  if (text.startsWith('INSERT INTO users (')) {
    const [email, password_hash, first_name, middle_name, last_name, suffix, role, status] = params;
    if (state.users.some((u) => u.email.toLowerCase() === String(email).toLowerCase())) {
      const err = new Error('duplicate key value violates unique constraint "uq_users_email"');
      err.code = '23505';
      err.constraint = 'uq_users_email';
      return Promise.reject(err);
    }
    const id = state.nextUserId++;
    state.users.push({
      id,
      email,
      password_hash,
      first_name,
      middle_name,
      last_name,
      suffix,
      role,
      status,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    return Promise.resolve({ rows: [{ id }] });
  }

  // INSERT INTO students
  if (text.startsWith('INSERT INTO students (')) {
    const [user_id, student_number, program_id, year_level, cor_file_name, cor_file_data] = params;
    const id = state.nextStudentId++;
    state.students.push({
      id,
      user_id,
      student_number,
      program_id,
      year_level,
      cor_file_name,
      cor_file_data,
      cor_rejection_reason: null,
      cor_reviewed_by: null,
      cor_reviewed_at: null,
    });
    return Promise.resolve({ rows: [{ id }] });
  }

  // buildUserProfile
  if (text.includes('s.cor_rejection_reason, s.cor_reviewed_at') && text.includes('WHERE ($1::boolean AND u.id = $2::integer)')) {
    const isNum = Boolean(params[0]);
    const numId = Number(params[1]);
    const raw = String(params[2] || '').toLowerCase();
    const u = state.users.find(
      (x) => (isNum && x.id === numId) || x.email.toLowerCase() === raw
    );
    if (!u) return Promise.resolve({ rows: [] });
    const s = state.students.find((x) => x.user_id === u.id);
    const p = state.programs.find((x) => x.id === s?.program_id);
    return Promise.resolve({
      rows: [
        {
          ...u,
          student_db_id: s?.id || null,
          student_number: s?.student_number || null,
          program_id: s?.program_id || null,
          year_level: s?.year_level || null,
          cor_file_name: s?.cor_file_name || null,
          has_cor: Boolean(s?.cor_file_data),
          cor_rejection_reason: s?.cor_rejection_reason || null,
          cor_reviewed_at: s?.cor_reviewed_at || null,
          program_name: p?.name || null,
          program_acronym: p?.acronym || null,
          department_id: 1,
          department_name: 'Department of Computer Science',
          department_acronym: 'DCS',
          student_college_id: 1,
          student_college_name: 'College of Computing Studies',
          student_college_acronym: 'CCS',
          adviser_db_id: null,
          employee_number: null,
          is_coordinator: false,
          adviser_college_id: null,
          adviser_college_name: null,
          adviser_college_acronym: null,
        },
      ],
    });
  }

  // organization_members & organization_advisers lookups inside buildUserProfile
  if (text.includes('FROM organization_members om') || text.includes('FROM organization_advisers oa')) {
    return Promise.resolve({ rows: [] });
  }

  // GET /pending-students
  if (text.includes("WHERE u.role = 'STUDENT' AND u.status IN ('PENDING', 'REJECTED')")) {
    const rows = state.users
      .filter((u) => u.role === 'STUDENT' && ['PENDING', 'REJECTED'].includes(u.status))
      .map((u) => {
        const s = state.students.find((x) => x.user_id === u.id) || {};
        return {
          ...u,
          student_db_id: s.id,
          student_number: s.student_number,
          program_id: s.program_id,
          year_level: s.year_level,
          cor_file_name: s.cor_file_name,
          has_cor: Boolean(s.cor_file_data),
          cor_rejection_reason: s.cor_rejection_reason,
          cor_reviewed_at: s.cor_reviewed_at,
          program_name: 'BSCS',
          program_acronym: 'BSCS',
          department_name: 'DCS',
          college_name: 'CCS',
        };
      });
    return Promise.resolve({ rows });
  }

  // PUT /:id/verify-student SELECT FOR UPDATE
  if (text.includes('JOIN students s ON s.user_id = u.id WHERE u.id = $1 LIMIT 1 FOR UPDATE')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    if (!u) return Promise.resolve({ rows: [] });
    const s = state.students.find((x) => x.user_id === u.id);
    if (!s) return Promise.resolve({ rows: [] });
    return Promise.resolve({ rows: [{ ...u, student_id: s.id }] });
  }

  // PUT /:id/verify-student UPDATE users
  if (text.startsWith("UPDATE users SET status = 'ACTIVE'::user_status, role = 'STUDENT'::user_role")) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    if (u) {
      u.status = 'ACTIVE';
      u.role = 'STUDENT';
    }
    return Promise.resolve({ rows: [], rowCount: u ? 1 : 0 });
  }
  if (text.startsWith("UPDATE users SET status = 'REJECTED'::user_status")) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    if (u) u.status = 'REJECTED';
    return Promise.resolve({ rows: [], rowCount: u ? 1 : 0 });
  }
  if (text.startsWith('UPDATE students SET cor_rejection_reason = NULL')) {
    const s = state.students.find((x) => x.user_id === Number(params[0]));
    if (s) {
      s.cor_rejection_reason = null;
      s.cor_reviewed_by = params[1];
      s.cor_reviewed_at = new Date().toISOString();
    }
    return Promise.resolve({ rows: [], rowCount: s ? 1 : 0 });
  }
  if (text.startsWith('UPDATE students SET cor_rejection_reason = $2')) {
    const s = state.students.find((x) => x.user_id === Number(params[0]));
    if (s) {
      s.cor_rejection_reason = params[1];
      s.cor_reviewed_by = params[2];
      s.cor_reviewed_at = new Date().toISOString();
    }
    return Promise.resolve({ rows: [], rowCount: s ? 1 : 0 });
  }

  // GET /:id/cor
  if (text.includes('SELECT s.id AS student_id, u.id AS user_id, s.cor_file_name, s.cor_file_data')) {
    const targetId = Number(params[0]);
    const s = state.students.find((x) => x.user_id === targetId || x.id === targetId);
    if (!s) return Promise.resolve({ rows: [] });
    return Promise.resolve({
      rows: [{ student_id: s.id, user_id: s.user_id, cor_file_name: s.cor_file_name, cor_file_data: s.cor_file_data }],
    });
  }

  // POST /login
  if (text.includes('s.cor_rejection_reason') && text.includes('WHERE lower(trim(u.email)) = lower($1)')) {
    const iden = String(params[0] || '').trim().toLowerCase();
    const u = state.users.find((x) => {
      const s = state.students.find((st) => st.user_id === x.id);
      return x.email.toLowerCase() === iden || (s?.student_number && s.student_number.toLowerCase() === iden);
    });
    if (!u) return Promise.resolve({ rows: [] });
    const s = state.students.find((x) => x.user_id === u.id);
    return Promise.resolve({ rows: [{ ...u, cor_rejection_reason: s?.cor_rejection_reason || null }] });
  }

  // POST /register/resubmit
  if (text.includes('JOIN students s ON s.user_id = u.id WHERE lower(u.email) = lower($1)')) {
    const u = state.users.find((x) => x.email.toLowerCase() === String(params[0] || '').toLowerCase());
    if (!u) return Promise.resolve({ rows: [] });
    const s = state.students.find((x) => x.user_id === u.id);
    if (!s) return Promise.resolve({ rows: [] });
    return Promise.resolve({ rows: [{ ...u, student_db_id: s.id, student_number: s.student_number, program_id: s.program_id, year_level: s.year_level }] });
  }
  if (text.startsWith("UPDATE users SET first_name = $2, middle_name = $3, last_name = $4, status = 'PENDING'::user_status")) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    if (u) {
      u.first_name = params[1];
      u.middle_name = params[2];
      u.last_name = params[3];
      u.status = 'PENDING';
    }
    return Promise.resolve({ rows: [], rowCount: 1 });
  }
  if (text.startsWith('UPDATE students SET student_number = $2, program_id = $3')) {
    const s = state.students.find((x) => x.user_id === Number(params[0]));
    if (s) {
      s.student_number = params[1];
      s.program_id = params[2];
      s.year_level = params[3];
      s.cor_file_name = params[4];
      s.cor_file_data = params[5];
      s.cor_rejection_reason = null;
      s.cor_reviewed_by = null;
      s.cor_reviewed_at = null;
    }
    return Promise.resolve({ rows: [], rowCount: 1 });
  }

  // Notifications & audit logs no-op
  if (text.includes('INTO notifications') || text.includes('INTO audit_logs') || text.includes("role = 'ADMIN'")) {
    return Promise.resolve({ rows: [], rowCount: 0 });
  }

  return Promise.resolve({ rows: [], rowCount: 0 });
}

db.query = mockQuery;
db.pool.query = mockQuery;
db.pool.connect = async () => ({
  query: mockQuery,
  release: () => {},
});

const app = require('../server');
const usersRouter = require('../routes/users');

describe('Student COR Upload, Admin Verification, Role Assignment & Email Uniqueness', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    resetState();
  });

  it('validates COR image payloads and rejects invalid or spoofed file types', () => {
    const valid = usersRouter.validateCorImagePayload('my-cor.png', VALID_PNG_DATA_URL);
    assert.equal(valid.ok, true);

    const invalidExt = usersRouter.validateCorImagePayload('cor.pdf', VALID_PNG_DATA_URL);
    assert.equal(invalidExt.ok, false);

    const spoofedBytes = usersRouter.validateCorImagePayload('cor.png', SPOOFED_PDF_DATA_URL);
    assert.equal(spoofedBytes.ok, false);

    const emptyData = usersRouter.validateCorImagePayload('cor.jpg', '');
    assert.equal(emptyData.ok, false);
  });

  it('requires explicit COR confirmation and valid image during student registration, saving as PENDING STUDENT', async () => {
    // Missing confirmation
    const noConfirmRes = await fetch(`${baseUrl}/api/users/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'NewStudent@wmsu.edu.ph',
        password: 'password123',
        first_name: 'Juan',
        last_name: 'Dela Cruz',
        student_number: '202600111',
        program: 'BSCS',
        year_level: '1st Year',
        cor_file_name: 'cor.png',
        cor_file_data: VALID_PNG_DATA_URL,
        cor_confirmed: false,
        require_cor: true,
      }),
    });
    assert.equal(noConfirmRes.status, 400);

    // Valid confirmed registration
    const regRes = await fetch(`${baseUrl}/api/users/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'NewStudent@wmsu.edu.ph',
        password: 'password123',
        first_name: 'Juan',
        last_name: 'Dela Cruz',
        student_number: '202600111',
        program: 'BSCS',
        year_level: '1st Year',
        cor_file_name: 'cor.png',
        cor_file_data: VALID_PNG_DATA_URL,
        cor_confirmed: true,
        require_cor: true,
      }),
    });
    assert.equal(regRes.status, 201);
    const body = await regRes.json();
    assert.equal(body.pendingApproval, true);
    assert.equal(body.status, 'PENDING');
    assert.equal(body.role, 'STUDENT');
    assert.equal(body.token, undefined, 'Pending students must not receive an active auth token');

    // Pending student cannot log in before admin approval
    const pendingLoginRes = await fetch(`${baseUrl}/api/users/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'newstudent@wmsu.edu.ph', password: 'password123' }),
    });
    assert.equal(pendingLoginRes.status, 403);
    const pendingLoginBody = await pendingLoginRes.json();
    assert.equal(pendingLoginBody.code, 'PENDING_APPROVAL');
  });

  it('prevents duplicate email registration case-insensitively including pending accounts', async () => {
    // Register pending student
    const first = await fetch(`${baseUrl}/api/users/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'DupTest@wmsu.edu.ph',
        password: 'password123',
        first_name: 'Maria',
        last_name: 'Santos',
        student_number: '202600222',
        program: 'BSCS',
        year_level: '2nd Year',
        cor_file_name: 'cor.png',
        cor_file_data: VALID_PNG_DATA_URL,
        cor_confirmed: true,
        require_cor: true,
      }),
    });
    assert.equal(first.status, 201);

    // Check email endpoint reports unavailable case-insensitively
    const checkRes = await fetch(`${baseUrl}/api/users/check-email?email=${encodeURIComponent('duptest@wmsu.edu.ph')}`);
    const checkBody = await checkRes.json();
    assert.equal(checkBody.available, false);
    assert.match(checkBody.error, /already registered/i);

    // Second registration with different case is rejected with 409
    const dupRes = await fetch(`${baseUrl}/api/users/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'duptest@WMSU.EDU.PH',
        password: 'password123',
        first_name: 'Maria',
        last_name: 'Santos',
        student_number: '202600223',
        program: 'BSCS',
        year_level: '2nd Year',
        cor_file_name: 'cor.png',
        cor_file_data: VALID_PNG_DATA_URL,
        cor_confirmed: true,
        require_cor: true,
      }),
    });
    assert.equal(dupRes.status, 409);
    const dupBody = await dupRes.json();
    assert.match(dupBody.error, /already registered/i);
  });

  it('enforces Admin-only COR verification, rejection reason, resubmission, and STUDENT role on approval', async () => {
    const regRes = await fetch(`${baseUrl}/api/users/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'verifyme@wmsu.edu.ph',
        password: 'password123',
        first_name: 'Ana',
        last_name: 'Reyes',
        student_number: '202600333',
        program: 'BSCS',
        year_level: '3rd Year',
        cor_file_name: 'cor.png',
        cor_file_data: VALID_PNG_DATA_URL,
        cor_confirmed: true,
        require_cor: true,
      }),
    });
    const created = await regRes.json();
    const adminToken = signSessionToken({ userId: 1, role: 'ADMIN' }, 300);
    const studentToken = signSessionToken({ userId: 2, role: 'STUDENT' }, 300);

    // Unauthorized & non-admin users cannot verify registrations or read another student's COR
    const unauthVerify = await fetch(`${baseUrl}/api/users/${created.id}/verify-student`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'APPROVE' }),
    });
    assert.equal(unauthVerify.status, 401);

    const nonAdminVerify = await fetch(`${baseUrl}/api/users/${created.id}/verify-student`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
      body: JSON.stringify({ decision: 'APPROVE' }),
    });
    assert.equal(nonAdminVerify.status, 403);

    const otherCorRes = await fetch(`${baseUrl}/api/users/${created.id}/cor`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(otherCorRes.status, 403);

    // Admin can view pending students & COR
    const pendingListRes = await fetch(`${baseUrl}/api/users/pending-students`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(pendingListRes.status, 200);
    const pendingList = await pendingListRes.json();
    assert.ok(pendingList.some((u) => u.id === created.id));

    const adminCorRes = await fetch(`${baseUrl}/api/users/${created.id}/cor`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminCorRes.status, 200);
    const adminCor = await adminCorRes.json();
    assert.equal(adminCor.cor_file_data, VALID_PNG_DATA_URL);

    // Reject requires reason
    const rejectNoReason = await fetch(`${baseUrl}/api/users/${created.id}/verify-student`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ decision: 'REJECT', rejection_reason: '' }),
    });
    assert.equal(rejectNoReason.status, 400);

    // Reject with reason
    const rejectRes = await fetch(`${baseUrl}/api/users/${created.id}/verify-student`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ decision: 'REJECT', rejection_reason: 'Blurry COR image' }),
    });
    assert.equal(rejectRes.status, 200);

    // Rejected student sees rejection reason on login attempt
    const rejectedLogin = await fetch(`${baseUrl}/api/users/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'verifyme@wmsu.edu.ph', password: 'password123' }),
    });
    assert.equal(rejectedLogin.status, 403);
    const rejectedLoginBody = await rejectedLogin.json();
    assert.equal(rejectedLoginBody.code, 'REGISTRATION_REJECTED');
    assert.equal(rejectedLoginBody.rejectionReason, 'Blurry COR image');

    // Rejected student resubmits with updated COR
    const resubmitRes = await fetch(`${baseUrl}/api/users/register/resubmit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'verifyme@wmsu.edu.ph',
        password: 'password123',
        cor_file_name: 'clear-cor.png',
        cor_file_data: VALID_PNG_DATA_URL,
        cor_confirmed: true,
      }),
    });
    assert.equal(resubmitRes.status, 200);

    // Admin approves registration -> role MUST be STUDENT
    const approveRes = await fetch(`${baseUrl}/api/users/${created.id}/verify-student`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ decision: 'APPROVE' }),
    });
    assert.equal(approveRes.status, 200);
    const approvedBody = await approveRes.json();
    assert.equal(approvedBody.user.status, 'ACTIVE');
    assert.equal(approvedBody.user.role, 'STUDENT');
    assert.deepEqual(approvedBody.user.roles, ['STUDENT']);

    // Approved student logs in and receives STUDENT role
    const loginRes = await fetch(`${baseUrl}/api/users/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'verifyme@wmsu.edu.ph', password: 'password123' }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    assert.equal(loginBody.role, 'STUDENT');
    assert.ok(!loginBody.roles.includes('OFFICER'));
    assert.ok(!loginBody.roles.includes('ADMIN'));
  });
});
