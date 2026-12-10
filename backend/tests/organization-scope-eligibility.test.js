const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const db = require('../db');
const { attachAuth, signSessionToken } = require('../auth');
const { checkOrganizationAcademicEligibility } = require('../memberEligibility');

const state = {
  nextMemberId: 100,
  nextAppId: 200,
  users: [],
  students: [],
  colleges: [],
  departments: [],
  programs: [],
  organizations: [],
  organization_members: [],
  organization_applications: [],
};

function resetState() {
  state.nextMemberId = 100;
  state.nextAppId = 200;

  state.colleges = [
    { id: 1, name: 'College of Computing Studies', acronym: 'CCS' },
    { id: 2, name: 'College of Engineering', acronym: 'COE' },
  ];
  state.departments = [
    { id: 1, college_id: 1, name: 'Department of Computer Science', acronym: 'DCS' },
    { id: 2, college_id: 1, name: 'Department of Information Technology', acronym: 'DIT' },
    { id: 3, college_id: 2, name: 'Department of Civil Engineering', acronym: 'DCE' },
  ];
  state.programs = [
    { id: 1, department_id: 1, name: 'BS Computer Science', acronym: 'BSCS', level: 'UNDERGRADUATE' },
    { id: 2, department_id: 2, name: 'BS Information Technology', acronym: 'BSIT', level: 'UNDERGRADUATE' },
    { id: 3, department_id: 3, name: 'BS Civil Engineering', acronym: 'BSCE', level: 'UNDERGRADUATE' },
  ];

  state.users = [
    { id: 1, email: 'admin@wmsu.edu.ph', first_name: 'System', last_name: 'Admin', suffix: null, role: 'ADMIN', status: 'ACTIVE' },
    { id: 10, email: 'ccs.student@wmsu.edu.ph', first_name: 'Juan', last_name: 'Dela Cruz', suffix: null, role: 'STUDENT', status: 'ACTIVE' },
  ];

  state.students = [
    { id: 10, user_id: 10, student_number: '202600010', program_id: 1, year_level: 2 }, // CCS -> DCS -> BSCS
  ];

  state.organizations = [
    {
      id: 1,
      name: 'University Student Council',
      acronym: 'USC',
      scope: 'UNIVERSITY',
      membership_type: 'WIDE',
      private_access_mode: 'INVITE_ONLY',
      private_access_code: null,
      college_id: null,
      department_id: null,
      eligible_level: null,
      min_year_level: null,
      max_year_level: null,
      status: 'ACTIVE',
    },
    {
      id: 2,
      name: 'CCS Student Council',
      acronym: 'CCS-SC',
      scope: 'COLLEGE',
      membership_type: 'WIDE',
      private_access_mode: 'INVITE_ONLY',
      private_access_code: null,
      college_id: 1,
      department_id: null,
      eligible_level: 'UNDERGRADUATE',
      min_year_level: null,
      max_year_level: null,
      status: 'ACTIVE',
    },
    {
      id: 3,
      name: 'Computer Science Society',
      acronym: 'CSSOC',
      scope: 'DEPARTMENT',
      membership_type: 'WIDE',
      private_access_mode: 'INVITE_ONLY',
      private_access_code: null,
      college_id: 1,
      department_id: 1,
      eligible_level: 'UNDERGRADUATE',
      min_year_level: null,
      max_year_level: null,
      status: 'ACTIVE',
    },
    {
      id: 4,
      name: 'IT Students Society',
      acronym: 'PSITS',
      scope: 'DEPARTMENT',
      membership_type: 'WIDE',
      private_access_mode: 'INVITE_ONLY',
      private_access_code: null,
      college_id: 1,
      department_id: 2,
      eligible_level: 'UNDERGRADUATE',
      min_year_level: null,
      max_year_level: null,
      status: 'ACTIVE',
    },
    {
      id: 5,
      name: 'COE Student Council',
      acronym: 'COE-SC',
      scope: 'COLLEGE',
      membership_type: 'WIDE',
      private_access_mode: 'INVITE_ONLY',
      private_access_code: null,
      college_id: 2,
      department_id: null,
      eligible_level: 'UNDERGRADUATE',
      min_year_level: null,
      max_year_level: null,
      status: 'ACTIVE',
    },
    {
      id: 6,
      name: 'Civil Engineering Society',
      acronym: 'PICE',
      scope: 'DEPARTMENT',
      membership_type: 'WIDE',
      private_access_mode: 'INVITE_ONLY',
      private_access_code: null,
      college_id: 2,
      department_id: 3,
      eligible_level: 'UNDERGRADUATE',
      min_year_level: null,
      max_year_level: null,
      status: 'ACTIVE',
    },
    {
      id: 7,
      name: 'COE Executive Board',
      acronym: 'COE-EB',
      scope: 'COLLEGE',
      membership_type: 'OFFICER_ONLY',
      private_access_mode: 'INVITE_ONLY',
      private_access_code: null,
      college_id: 2,
      department_id: null,
      eligible_level: 'UNDERGRADUATE',
      min_year_level: null,
      max_year_level: null,
      status: 'ACTIVE',
    },
    {
      id: 8,
      name: 'COE Private Lab',
      acronym: 'COE-PL',
      scope: 'COLLEGE',
      membership_type: 'PRIVATE',
      private_access_mode: 'ACCESS_CODE',
      private_access_code: 'ENG-2026',
      college_id: 2,
      department_id: null,
      eligible_level: 'UNDERGRADUATE',
      min_year_level: null,
      max_year_level: null,
      status: 'ACTIVE',
    },
  ];

  state.organization_members = [];
  state.organization_applications = [];
}

function hydrateOrg(org) {
  const college = state.colleges.find((c) => c.id === org.college_id);
  const dept = state.departments.find((d) => d.id === org.department_id);
  return {
    ...org,
    college_name: college?.name || null,
    college_acronym: college?.acronym || null,
    department_name: dept?.name || null,
    department_acronym: dept?.acronym || null,
    has_private_access_code: Boolean(org.private_access_code),
  };
}

function mockQuery(sql, params = []) {
  const text = String(sql || '').replace(/\s+/g, ' ').trim();

  if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(text)) {
    return Promise.resolve({ rows: [] });
  }
  if (text.startsWith('INSERT INTO notifications') || text.startsWith('INSERT INTO audit_logs')) {
    return Promise.resolve({ rows: [{ id: 1 }] });
  }

  // Actor context lookup (auth.js / officerPermissions.js)
  if (text.includes('FROM users u') && text.includes('LEFT JOIN students s') && text.includes('WHERE u.id = $1')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    if (!u) return Promise.resolve({ rows: [] });
    const s = state.students.find((x) => x.user_id === u.id);
    return Promise.resolve({
      rows: [{
        ...u,
        student_id: s?.id || null,
        adviser_id: null,
        is_coordinator: false,
      }],
    });
  }

  if (text === 'SELECT id FROM users WHERE id = $1') {
    const u = state.users.find((x) => x.id === Number(params[0]));
    return Promise.resolve({ rows: u ? [{ id: u.id }] : [] });
  }

  // resolveStudentDbId
  if (text.startsWith('SELECT id FROM students WHERE id = $1 OR user_id = $1')) {
    const num = Number(params[0]);
    const s = state.students.find((x) => x.id === num || x.user_id === num);
    return Promise.resolve({ rows: s ? [{ id: s.id }] : [] });
  }

  // loadStudentAcademicProfile
  if (text.startsWith('SELECT s.year_level, p.level AS program_level, d.id AS department_id, c.id AS college_id FROM students s')) {
    const s = state.students.find((x) => x.id === Number(params[0]));
    if (!s) return Promise.resolve({ rows: [] });
    const p = state.programs.find((x) => x.id === s.program_id);
    const d = p ? state.departments.find((x) => x.id === p.department_id) : null;
    const c = d ? state.colleges.find((x) => x.id === d.college_id) : null;
    return Promise.resolve({
      rows: [{
        year_level: s.year_level,
        program_level: p?.level || 'UNDERGRADUATE',
        department_id: d?.id || null,
        college_id: c?.id || null,
      }],
    });
  }

  // Organizations lookups
  if (text === 'SELECT id FROM organizations WHERE id = $1 FOR UPDATE') {
    const org = state.organizations.find((o) => o.id === Number(params[0]));
    return Promise.resolve({ rows: org ? [{ id: org.id }] : [] });
  }

  if (text.includes('FROM organizations o LEFT JOIN colleges c ON c.id = o.college_id')) {
    if (text.includes('WHERE o.id = $1')) {
      const org = state.organizations.find((o) => o.id === Number(params[0]));
      return Promise.resolve({ rows: org ? [hydrateOrg(org)] : [] });
    }
    return Promise.resolve({ rows: state.organizations.map(hydrateOrg) });
  }

  // Active membership duplicate check
  if (text.startsWith("SELECT id, position FROM organization_members WHERE organization_id = $1 AND student_id = $2 AND status = 'ACTIVE'")) {
    const m = state.organization_members.find(
      (x) => x.organization_id === Number(params[0]) && x.student_id === Number(params[1]) && x.status === 'ACTIVE'
    );
    return Promise.resolve({ rows: m ? [{ id: m.id, position: m.position }] : [] });
  }

  // Reviewers / advisers notifications
  if (text.includes('FROM organization_members om JOIN students s ON s.id = om.student_id WHERE om.organization_id = $1')) {
    return Promise.resolve({ rows: [] });
  }
  if (text.includes('FROM organization_advisers')) {
    return Promise.resolve({ rows: [] });
  }

  // Insert application
  if (text.startsWith('INSERT INTO organization_applications')) {
    const row = {
      id: state.nextAppId++,
      organization_id: Number(params[0]),
      applicant_id: Number(params[1]),
      application_type: params[2] || 'MEMBER',
      desired_position: params[3] || 'MEMBER',
      desired_committee: params[4] || null,
      message: params[5] || null,
      cor_file_name: params[6] || null,
      cor_file_data: params[7] || null,
      status: 'PENDING',
      reviewed_by: null,
      review_remarks: null,
      created_at: new Date().toISOString(),
    };
    state.organization_applications.push(row);
    return Promise.resolve({ rows: [{ id: row.id }] });
  }

  // Select application by id
  if (text.includes('FROM organization_applications oa') && text.includes('WHERE oa.id = $1')) {
    const app = state.organization_applications.find((a) => a.id === Number(params[0]));
    if (!app) return Promise.resolve({ rows: [] });
    const org = state.organizations.find((o) => o.id === app.organization_id);
    const s = state.students.find((x) => x.id === app.applicant_id);
    const u = s ? state.users.find((x) => x.id === s.user_id) : null;
    return Promise.resolve({
      rows: [{
        ...app,
        applicant_user_id: s?.user_id || null,
        user_id: s?.user_id || null,
        organization_name: org?.name || null,
        name: u ? `${u.last_name}, ${u.first_name}` : null,
      }],
    });
  }

  // Update application review
  if (text.startsWith('UPDATE organization_applications SET status = $2')) {
    const app = state.organization_applications.find((a) => a.id === Number(params[0]));
    if (!app) return Promise.resolve({ rows: [] });
    app.status = params[1];
    app.reviewed_by = params[2];
    app.review_remarks = params[3];
    return Promise.resolve({ rows: [app] });
  }

  // Insert organization_members
  if (text.startsWith('INSERT INTO organization_members')) {
    const existing = state.organization_members.find(
      (m) => m.organization_id === Number(params[0]) && m.student_id === Number(params[1])
    );
    if (existing) {
      existing.position = params[2];
      existing.status = 'ACTIVE';
      return Promise.resolve({ rows: [{ id: existing.id }] });
    }
    const row = {
      id: state.nextMemberId++,
      organization_id: Number(params[0]),
      student_id: Number(params[1]),
      position: params[2],
      custom_title: params[3] || null,
      committee: params[4] || null,
      status: 'ACTIVE',
    };
    state.organization_members.push(row);
    return Promise.resolve({ rows: [{ id: row.id }] });
  }

  // Select member by id
  if (text.includes('FROM organization_members om') && text.includes('WHERE om.id = $1')) {
    const m = state.organization_members.find((x) => x.id === Number(params[0]));
    if (!m) return Promise.resolve({ rows: [] });
    const org = state.organizations.find((o) => o.id === m.organization_id);
    const s = state.students.find((x) => x.id === m.student_id);
    const u = s ? state.users.find((x) => x.id === s.user_id) : null;
    return Promise.resolve({
      rows: [{
        ...m,
        organization_name: org?.name || null,
        name: u ? `${u.last_name}, ${u.first_name}` : null,
      }],
    });
  }

  // syncUserOfficerRole
  if (text.startsWith('SELECT s.user_id, u.role FROM students s JOIN users u ON u.id = s.user_id WHERE s.id = $1')) {
    const s = state.students.find((x) => x.id === Number(params[0]));
    const u = s ? state.users.find((x) => x.id === s.user_id) : null;
    return Promise.resolve({ rows: u ? [{ user_id: u.id, role: u.role }] : [] });
  }
  if (text.includes("SELECT 1 FROM organization_members WHERE student_id = $1 AND status = 'ACTIVE' AND position != 'MEMBER'")) {
    const hasOfficer = state.organization_members.some(
      (m) => m.student_id === Number(params[0]) && m.status === 'ACTIVE' && m.position !== 'MEMBER'
    );
    return Promise.resolve({ rows: hasOfficer ? [{ '?column?': 1 }] : [] });
  }
  if (text.startsWith('UPDATE users SET role = $2')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    if (u) u.role = params[1];
    return Promise.resolve({ rows: [] });
  }

  return Promise.resolve({ rows: [] });
}

describe('Organization Scope Eligibility Enforcement (College, Department & University-Wide)', () => {
  const originalQuery = db.query;
  const originalConnect = db.pool.connect;
  let server;
  let baseUrl;

  before(async () => {
    db.query = mockQuery;
    db.pool.connect = async () => ({
      query: mockQuery,
      release: () => {},
    });

    const app = express();
    app.use(express.json());
    app.use(attachAuth);
    app.use('/api/members', require('../routes/members'));
    app.use('/api/organizations', require('../routes/organizations'));

    await new Promise((resolve) => {
      server = http.createServer(app).listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    db.query = originalQuery;
    db.pool.connect = originalConnect;
  });

  beforeEach(() => {
    resetState();
  });

  async function apiRequest(method, urlPath, { userId, body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (userId) {
      const token = signSessionToken({ userId });
      headers.Cookie = `soms_session=${token}`;
    }
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, body: json };
  }

  it('validates college, department, university-wide, and fail-closed scope rules in checkOrganizationAcademicEligibility', () => {
    const ccsStudent = { collegeId: 1, departmentId: 1, programLevel: 'UNDERGRADUATE', yearLevel: 2 };

    assert.equal(checkOrganizationAcademicEligibility({ name: 'USC', scope: 'UNIVERSITY' }, ccsStudent).ok, true);
    assert.equal(checkOrganizationAcademicEligibility({ name: 'CCS-SC', scope: 'COLLEGE', college_id: 1 }, ccsStudent).ok, true);
    assert.equal(checkOrganizationAcademicEligibility({ name: 'CSSOC', scope: 'DEPARTMENT', college_id: 1, department_id: 1 }, ccsStudent).ok, true);

    assert.equal(checkOrganizationAcademicEligibility({ name: 'COE-SC', scope: 'COLLEGE', college_id: 2 }, ccsStudent).ok, false);
    assert.equal(checkOrganizationAcademicEligibility({ name: 'PSITS', scope: 'DEPARTMENT', college_id: 1, department_id: 2 }, ccsStudent).ok, false);
    assert.equal(checkOrganizationAcademicEligibility({ name: 'PICE', scope: 'DEPARTMENT', college_id: 2, department_id: 3 }, ccsStudent).ok, false);

    // Fail-closed when org scope metadata is incomplete
    assert.equal(checkOrganizationAcademicEligibility({ name: 'Broken College Org', scope: 'COLLEGE', college_id: null }, ccsStudent).ok, false);
    assert.equal(checkOrganizationAcademicEligibility({ name: 'Broken Dept Org', scope: 'DEPARTMENT', college_id: 1, department_id: null }, ccsStudent).ok, false);
  });

  it('allows a CCS/DCS student to apply ONLY to University-Wide, CCS College, and DCS Department orgs', async () => {
    // Allowed: University-Wide (1), CCS College (2), CCS/DCS Department (3)
    for (const orgId of [1, 2, 3]) {
      const res = await apiRequest('POST', '/api/members/applications', {
        userId: 10,
        body: { organization_id: orgId, message: 'Applying' },
      });
      assert.equal(res.status, 201, `Expected CCS/DCS student to be allowed for org ${orgId}, got ${res.status}: ${JSON.stringify(res.body)}`);
    }

    // Blocked: CCS/DIT other department (4), COE College (5), COE/DCE department (6)
    for (const orgId of [4, 5, 6]) {
      const res = await apiRequest('POST', '/api/members/applications', {
        userId: 10,
        body: { organization_id: orgId, message: 'Trying ineligible org' },
      });
      assert.equal(res.status, 403, `Expected CCS/DCS student to be blocked for org ${orgId}, got ${res.status}`);
      assert.match(res.body.error, /eligibility mismatch/i);
    }

    // Blocked even for OFFICER_ONLY (7) and PRIVATE ACCESS_CODE with valid code (8) in another college
    const officerOtherCollege = await apiRequest('POST', '/api/members/applications', {
      userId: 10,
      body: { organization_id: 7, application_type: 'OFFICER', desired_position: 'SECRETARY' },
    });
    assert.equal(officerOtherCollege.status, 403);

    const privateCodeOtherCollege = await apiRequest('POST', '/api/members/applications', {
      userId: 10,
      body: { organization_id: 8, access_code: 'ENG-2026' },
    });
    assert.equal(privateCodeOtherCollege.status, 403);
  });

  it('blocks direct enrollment and application approval when student college/department does not match org scope', async () => {
    // Admin trying to directly enroll CCS student into COE org -> 403
    const directBlocked = await apiRequest('POST', '/api/members', {
      userId: 1,
      body: { organization_id: 5, student_id: 10, position: 'MEMBER' },
    });
    assert.equal(directBlocked.status, 403);

    // Admin directly enrolling CCS student into CCS org -> 201
    const directAllowed = await apiRequest('POST', '/api/members', {
      userId: 1,
      body: { organization_id: 2, student_id: 10, position: 'MEMBER' },
    });
    assert.equal(directAllowed.status, 201);

    // Pre-existing pending application for an ineligible org cannot be approved -> 403
    state.organization_applications.push({
      id: 999,
      organization_id: 5, // COE
      applicant_id: 10, // CCS
      application_type: 'MEMBER',
      desired_position: 'MEMBER',
      status: 'PENDING',
    });
    const approveBlocked = await apiRequest('PUT', '/api/members/applications/999/review', {
      userId: 1,
      body: { status: 'APPROVED' },
    });
    assert.equal(approveBlocked.status, 403);
  });

  it('filters GET /api/organizations?eligible_only=true to only eligible orgs for the signed-in student', async () => {
    const unauthRes = await apiRequest('GET', '/api/organizations?eligible_only=true');
    assert.equal(unauthRes.status, 401);

    const studentEligibleRes = await apiRequest('GET', '/api/organizations?eligible_only=true', { userId: 10 });
    assert.equal(studentEligibleRes.status, 200);
    const eligibleIds = studentEligibleRes.body.map((o) => o.id).sort((a, b) => a - b);
    assert.deepEqual(eligibleIds, [1, 2, 3]);

    // Admin still receives all organizations
    const adminRes = await apiRequest('GET', '/api/organizations?eligible_only=true', { userId: 1 });
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.body.length, 8);
  });

  it('defines real scope/college/department validation inside PostgreSQL student_can_join in both SQL schema and init-db.js', () => {
    const schemaSql = fs.readFileSync(path.join(__dirname, '../../database/student_org_db.sql'), 'utf8');
    const initDbJs = fs.readFileSync(path.join(__dirname, '../init-db.js'), 'utf8');

    for (const [label, content] of [['database/student_org_db.sql', schemaSql], ['backend/init-db.js', initDbJs]]) {
      assert.match(content, /v_org\.scope\s*=\s*'COLLEGE'/, `${label} must enforce COLLEGE scope in student_can_join`);
      assert.match(content, /v_org\.scope\s*=\s*'DEPARTMENT'/, `${label} must enforce DEPARTMENT scope in student_can_join`);
      assert.match(content, /v_stu\.college_id IS DISTINCT FROM v_org\.college_id/, `${label} must compare college_id in student_can_join`);
      assert.match(content, /v_stu\.department_id IS DISTINCT FROM v_org\.department_id/, `${label} must compare department_id in student_can_join`);
    }
  });
});
