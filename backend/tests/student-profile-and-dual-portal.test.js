/**
 * Automated Verification Tests for Student Profile Page & Dual Officer–Student Portal Access.
 *
 * Runs with Node's built-in test runner (`node --test backend/tests/student-profile-and-dual-portal.test.js`).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');

const db = require('../db');
const { signSessionToken, attachAuth } = require('../auth');

const state = {
  users: [],
  students: [],
  advisers: [],
  programs: [],
  departments: [],
  colleges: [],
  organizations: [],
  organization_members: [],
  organization_advisers: [],
  audit_logs: [],
};

function resetState() {
  state.colleges = [
    { id: 1, name: 'College of Computing Studies', acronym: 'CCS' },
    { id: 2, name: 'College of Engineering', acronym: 'COE' },
  ];
  state.departments = [{ id: 1, college_id: 1, name: 'Department of Computer Science', acronym: 'DCS' }];
  state.programs = [
    { id: 1, department_id: 1, name: 'Bachelor of Science in Computer Science', acronym: 'BSCS' },
    { id: 2, department_id: 1, name: 'Bachelor of Science in Information Technology', acronym: 'BSIT' },
  ];
  state.organizations = [
    { id: 10, name: 'Computer Science Society', acronym: 'CSS', status: 'ACTIVE' },
    { id: 11, name: 'Campus Debate Union', acronym: 'CDU', status: 'ACTIVE' },
  ];
  state.users = [
    {
      id: 1,
      email: 'admin@wmsu.edu.ph',
      first_name: 'Elena',
      middle_name: null,
      last_name: 'Reyes',
      suffix: null,
      role: 'ADMIN',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: 2,
      email: 'officer@wmsu.edu.ph',
      first_name: 'Maria',
      middle_name: 'L',
      last_name: 'Santos',
      suffix: null,
      role: 'OFFICER',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: 3,
      email: 'student.officer@wmsu.edu.ph',
      first_name: 'Van',
      middle_name: 'C',
      last_name: 'Valeros',
      suffix: null,
      role: 'STUDENT',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: 4,
      email: 'regular.student@wmsu.edu.ph',
      first_name: 'Ana',
      middle_name: null,
      last_name: 'Cruz',
      suffix: null,
      role: 'STUDENT',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: 5,
      email: 'adviser@wmsu.edu.ph',
      first_name: 'Guiller',
      middle_name: null,
      last_name: 'Ellomer',
      suffix: null,
      role: 'ADVISER',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
  state.students = [
    {
      id: 20,
      user_id: 2,
      student_number: '202300102',
      program_id: 1,
      year_level: 3,
      cor_file_name: 'maria-cor.png',
      cor_file_data: 'data:image/png;base64,MARIA',
      cor_rejection_reason: null,
      cor_reviewed_at: new Date().toISOString(),
    },
    {
      id: 30,
      user_id: 3,
      student_number: '202400103',
      program_id: 1,
      year_level: 2,
      cor_file_name: 'van-cor.png',
      cor_file_data: 'data:image/png;base64,VAN',
      cor_rejection_reason: null,
      cor_reviewed_at: new Date().toISOString(),
    },
    {
      id: 40,
      user_id: 4,
      student_number: '202500104',
      program_id: 1,
      year_level: 1,
      cor_file_name: 'ana-cor.png',
      cor_file_data: 'data:image/png;base64,ANA',
      cor_rejection_reason: null,
      cor_reviewed_at: new Date().toISOString(),
    },
  ];
  state.advisers = [
    {
      id: 50,
      user_id: 5,
      employee_number: 'EMP-ADV-501',
      title: 'Mr.',
      is_coordinator: false,
      college_id: 1,
    },
  ];
  state.organization_advisers = [
    {
      id: 500,
      organization_id: 10,
      adviser_id: 50,
      ended_at: null,
      assigned_at: new Date().toISOString(),
    },
  ];
  state.organization_members = [
    {
      id: 100,
      organization_id: 10,
      student_id: 20,
      position: 'PRESIDENT',
      custom_title: null,
      committee: 'Executive Committee',
      status: 'ACTIVE',
      joined_at: new Date().toISOString(),
    },
    {
      id: 101,
      organization_id: 11,
      student_id: 30,
      position: 'SECRETARY',
      custom_title: null,
      committee: 'Secretariat',
      status: 'ACTIVE',
      joined_at: new Date().toISOString(),
    },
    {
      id: 102,
      organization_id: 10,
      student_id: 40,
      position: 'MEMBER',
      custom_title: null,
      committee: null,
      status: 'ACTIVE',
      joined_at: new Date().toISOString(),
    },
  ];
  state.audit_logs = [];
}

function mockQuery(sql, params = []) {
  const text = String(sql).replace(/\s+/g, ' ').trim();

  // loadAuthenticatedActor
  if (text.includes('SELECT u.id, u.email, u.role, u.status') && text.includes('LEFT JOIN advisers a')) {
    const user = state.users.find((u) => u.id === Number(params[0]));
    if (!user) return Promise.resolve({ rows: [] });
    const adv = state.advisers.find((a) => a.user_id === user.id);
    const std = state.students.find((s) => s.user_id === user.id);
    return Promise.resolve({
      rows: [
        {
          id: user.id,
          email: user.email,
          role: user.role,
          status: user.status,
          adviser_id: adv?.id || null,
          is_coordinator: Boolean(adv?.is_coordinator),
          student_id: std?.id || null,
        },
      ],
    });
  }

  // buildUserProfile main lookup
  if (text.includes('SELECT u.id, u.email, u.first_name, u.middle_name, u.last_name, u.suffix, u.role, u.status')) {
    const isNumeric = Boolean(params[0]);
    const numVal = Number(params[1]);
    const rawStr = String(params[2] || '').toLowerCase();
    const user = state.users.find((u) => {
      if (isNumeric && u.id === numVal) return true;
      if (u.email.toLowerCase() === rawStr) return true;
      const std = state.students.find((s) => s.user_id === u.id);
      if (std && std.student_number.toLowerCase() === rawStr) return true;
      return false;
    });
    if (!user) return Promise.resolve({ rows: [] });
    const std = state.students.find((s) => s.user_id === user.id);
    const prog = std ? state.programs.find((p) => p.id === std.program_id) : null;
    const dept = prog ? state.departments.find((d) => d.id === prog.department_id) : null;
    const col = dept ? state.colleges.find((c) => c.id === dept.college_id) : null;
    const adv = state.advisers.find((a) => a.user_id === user.id);
    const advCol = adv?.college_id ? state.colleges.find((c) => c.id === adv.college_id) : null;
    return Promise.resolve({
      rows: [
        {
          ...user,
          student_db_id: std?.id || null,
          student_number: std?.student_number || null,
          program_id: std?.program_id || null,
          year_level: std?.year_level || null,
          cor_file_name: std?.cor_file_name || null,
          has_cor: Boolean(std?.cor_file_data),
          cor_rejection_reason: std?.cor_rejection_reason || null,
          cor_reviewed_at: std?.cor_reviewed_at || null,
          program_name: prog?.name || null,
          program_acronym: prog?.acronym || null,
          department_id: dept?.id || null,
          department_name: dept?.name || null,
          department_acronym: dept?.acronym || null,
          student_college_id: col?.id || null,
          student_college_name: col?.name || null,
          student_college_acronym: col?.acronym || null,
          adviser_db_id: adv?.id || null,
          employee_number: adv?.employee_number || null,
          adviser_title: adv?.title || null,
          is_coordinator: Boolean(adv?.is_coordinator),
          adviser_college_id: adv?.college_id || null,
          adviser_college_name: advCol?.name || null,
          adviser_college_acronym: advCol?.acronym || null,
        },
      ],
    });
  }

  // buildUserProfile memberships
  if (text.includes('FROM organization_members om JOIN organizations o ON o.id = om.organization_id WHERE om.student_id = $1')) {
    const studentId = Number(params[0]);
    const rows = state.organization_members
      .filter((m) => m.student_id === studentId && m.status === 'ACTIVE')
      .map((m) => {
        const org = state.organizations.find((o) => o.id === m.organization_id);
        return {
          ...m,
          organization_name: org?.name || 'Org',
          organization_acronym: org?.acronym || 'ORG',
        };
      });
    return Promise.resolve({ rows });
  }

  // SELECT * FROM users WHERE id = $1
  if (text === 'SELECT * FROM users WHERE id = $1') {
    const user = state.users.find((u) => u.id === Number(params[0]));
    return Promise.resolve({ rows: user ? [{ ...user }] : [] });
  }

  // UPDATE users SET email = $1 ...
  if (text.startsWith('UPDATE users SET email = $1')) {
    const id = Number(params[7]);
    const user = state.users.find((u) => u.id === id);
    if (user) {
      user.email = params[0];
      user.first_name = params[1];
      user.middle_name = params[2];
      user.last_name = params[3];
      user.suffix = params[4];
      user.role = params[5];
      user.status = params[6];
      user.updated_at = new Date().toISOString();
    }
    return Promise.resolve({ rows: [] });
  }

  // SELECT * FROM students WHERE user_id = $1
  if (text === 'SELECT * FROM students WHERE user_id = $1') {
    const std = state.students.find((s) => s.user_id === Number(params[0]));
    return Promise.resolve({ rows: std ? [{ ...std }] : [] });
  }

  // Program lookup by ID or label
  if (text === 'SELECT id FROM programs WHERE id = $1') {
    const prog = state.programs.find((p) => p.id === Number(params[0]));
    return Promise.resolve({ rows: prog ? [{ id: prog.id }] : [] });
  }
  if (text.startsWith('SELECT id FROM programs WHERE lower(acronym)')) {
    const label = String(params[0] || '').toLowerCase();
    const code = String(params[1] || '').toLowerCase();
    const prog = state.programs.find(
      (p) =>
        p.acronym.toLowerCase() === label ||
        p.name.toLowerCase() === label ||
        p.acronym.toLowerCase() === code
    );
    return Promise.resolve({ rows: prog ? [{ id: prog.id }] : [] });
  }

  // Upsert students
  if (text.startsWith('INSERT INTO students (user_id, student_number, program_id, year_level)')) {
    const userId = Number(params[0]);
    const existing = state.students.find((s) => s.user_id === userId);
    if (existing) {
      existing.student_number = params[1];
      existing.program_id = Number(params[2]);
      existing.year_level = Number(params[3]);
    } else {
      state.students.push({
        id: state.students.length + 100,
        user_id: userId,
        student_number: params[1],
        program_id: Number(params[2]),
        year_level: Number(params[3]),
      });
    }
    return Promise.resolve({ rows: [] });
  }

  // buildUserProfile advised organizations
  if (text.includes('FROM organization_advisers oa JOIN organizations o ON o.id = oa.organization_id WHERE oa.adviser_id = $1')) {
    const advId = Number(params[0]);
    const rows = state.organization_advisers
      .filter((oa) => oa.adviser_id === advId && !oa.ended_at)
      .map((oa) => {
        const org = state.organizations.find((o) => o.id === oa.organization_id);
        return {
          organization_id: oa.organization_id,
          organization_name: org?.name || 'Org',
          organization_acronym: org?.acronym || 'ORG',
        };
      });
    return Promise.resolve({ rows });
  }

  // SELECT * FROM advisers WHERE user_id = $1
  if (text === 'SELECT * FROM advisers WHERE user_id = $1') {
    const adv = state.advisers.find((a) => a.user_id === Number(params[0]));
    return Promise.resolve({ rows: adv ? [{ ...adv }] : [] });
  }

  // Upsert advisers
  if (text.startsWith('INSERT INTO advisers (user_id, employee_number, title, college_id)')) {
    const userId = Number(params[0]);
    const existing = state.advisers.find((a) => a.user_id === userId);
    if (existing) {
      existing.employee_number = params[1];
      existing.title = params[2];
      existing.college_id = params[3] !== null ? Number(params[3]) : null;
    } else {
      state.advisers.push({
        id: state.advisers.length + 200,
        user_id: userId,
        employee_number: params[1],
        title: params[2],
        is_coordinator: false,
        college_id: params[3] !== null ? Number(params[3]) : null,
      });
    }
    return Promise.resolve({ rows: [] });
  }

  // Audit log insert
  if (text.startsWith('INSERT INTO audit_logs')) {
    state.audit_logs.push({ sql: text, params });
    return Promise.resolve({ rows: [{ id: state.audit_logs.length }] });
  }

  return Promise.resolve({ rows: [] });
}

function authHeader(userId, role) {
  const token = signSessionToken({ userId, role });
  return { Authorization: `Bearer ${token}` };
}

async function apiJson(baseUrl, method, routePath, body, headers = {}) {
  const res = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test.describe('Student Profile Page & Dual Officer–Student Portal Access', () => {
  const origQuery = db.query;
  let server;
  let baseUrl;

  test.before(async () => {
    db.query = mockQuery;
    const usersRouter = require('../routes/users');
    const app = express();
    app.use(express.json());
    app.use(attachAuth);
    app.use('/api/users', usersRouter);
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  test.after(async () => {
    db.query = origQuery;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test.beforeEach(() => {
    resetState();
  });

  test('grants dual OFFICER + STUDENT roles to officers while keeping regular students scoped to STUDENT', async () => {
    // 1. Primary OFFICER (user 2) receives BOTH OFFICER and STUDENT roles
    const officerMe = await apiJson(baseUrl, 'GET', '/api/users/me', undefined, authHeader(2, 'OFFICER'));
    assert.equal(officerMe.status, 200);
    assert.equal(officerMe.data.role, 'OFFICER');
    assert.ok(officerMe.data.roles.includes('OFFICER'));
    assert.ok(officerMe.data.roles.includes('STUDENT'));
    assert.equal(officerMe.data.organizationId, 10);
    assert.equal(officerMe.data.organizationRoles.length, 1);

    // 2. Primary STUDENT holding active SECRETARY seat (user 3) receives BOTH STUDENT and OFFICER roles
    const studentOfficerMe = await apiJson(baseUrl, 'GET', '/api/users/me', undefined, authHeader(3, 'STUDENT'));
    assert.equal(studentOfficerMe.status, 200);
    assert.equal(studentOfficerMe.data.role, 'STUDENT');
    assert.ok(studentOfficerMe.data.roles.includes('STUDENT'));
    assert.ok(studentOfficerMe.data.roles.includes('OFFICER'));
    assert.equal(studentOfficerMe.data.organizationId, 11);

    // 3. Regular STUDENT with MEMBER seat only (user 4) stays strictly STUDENT (no OFFICER role)
    const regularStudentMe = await apiJson(baseUrl, 'GET', '/api/users/me', undefined, authHeader(4, 'STUDENT'));
    assert.equal(regularStudentMe.status, 200);
    assert.equal(regularStudentMe.data.role, 'STUDENT');
    assert.ok(regularStudentMe.data.roles.includes('STUDENT'));
    assert.ok(!regularStudentMe.data.roles.includes('OFFICER'));

    // 4. Global ADMIN (user 1) includes STUDENT alongside ADMIN, ADVISER, OFFICER
    const adminMe = await apiJson(baseUrl, 'GET', '/api/users/me', undefined, authHeader(1, 'ADMIN'));
    assert.equal(adminMe.status, 200);
    assert.ok(adminMe.data.roles.includes('STUDENT'));
    assert.ok(adminMe.data.roles.includes('OFFICER'));
  });

  test('allows student self-profile updates while locking verified email and student number against spoofing', async () => {
    // Student 3 updates own name, suffix, program (BSIT), and year level (3rd Year) while attempting to spoof email/student_number
    const updateRes = await apiJson(
      baseUrl,
      'PUT',
      '/api/users/3',
      {
        first_name: 'Van',
        middle_name: 'Carlos',
        last_name: 'Valeros',
        suffix: 'Jr.',
        email: 'spoofed@wmsu.edu.ph',
        student_number: '999999999',
        program: 'BSIT',
        year_level: '3rd Year',
      },
      authHeader(3, 'STUDENT')
    );

    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.middleName, 'Carlos');
    assert.equal(updateRes.data.suffix, 'Jr.');
    assert.equal(updateRes.data.programAcronym, 'BSIT');
    assert.equal(updateRes.data.yearLevel, '3rd Year');
    // Verified WMSU email & Student Number remain locked for non-admin self-updates
    assert.equal(updateRes.data.email, 'student.officer@wmsu.edu.ph');
    assert.equal(updateRes.data.student_number, '202400103');

    // Blank first/last name rejected with 400
    const blankRes = await apiJson(
      baseUrl,
      'PUT',
      '/api/users/3',
      { first_name: '   ', last_name: 'Valeros' },
      authHeader(3, 'STUDENT')
    );
    assert.equal(blankRes.status, 400);

    // Editing another student's profile rejected with 403
    const otherRes = await apiJson(
      baseUrl,
      'PUT',
      '/api/users/4',
      { first_name: 'Unauthorized' },
      authHeader(3, 'STUDENT')
    );
    assert.equal(otherRes.status, 403);
  });

  test('verifies frontend Student Profile route, navigation, workspace helpers, and Officer-Student switchers', async () => {
    const root = path.resolve(__dirname, '..', '..');
    const orgWorkspaceMod = await import(pathToFileURL(path.join(root, 'src', 'data', 'orgWorkspace.js')).href);
    const navMod = await import(pathToFileURL(path.join(root, 'src', 'data', 'navigation.js')).href);

    // 1. orgWorkspace dual-access helpers
    const regularStudent = { role: 'STUDENT', roles: ['STUDENT'], studentRecordId: 40, organizationId: null, organizationRoles: [] };
    const studentOfficer = {
      role: 'STUDENT',
      roles: ['STUDENT', 'OFFICER'],
      studentRecordId: 30,
      organizationId: 11,
      organizationRoles: [{ organizationId: 11, position: 'Secretary' }],
    };
    const primaryOfficer = {
      role: 'OFFICER',
      roles: ['OFFICER', 'STUDENT'],
      studentRecordId: 20,
      organizationId: 10,
      organizationRoles: [{ organizationId: 10, position: 'President' }],
    };

    assert.equal(orgWorkspaceMod.hasStudentAccess(regularStudent), true);
    assert.equal(orgWorkspaceMod.hasOfficerAccess(regularStudent), false);

    assert.equal(orgWorkspaceMod.hasStudentAccess(studentOfficer), true);
    assert.equal(orgWorkspaceMod.hasOfficerAccess(studentOfficer), true);

    assert.equal(orgWorkspaceMod.hasStudentAccess(primaryOfficer), true);
    assert.equal(orgWorkspaceMod.hasOfficerAccess(primaryOfficer), true);

    // 2. Student navigation includes My Profile -> /student/profile
    assert.ok(navMod.studentPages.some((p) => p.path === 'profile' && p.to === '/student/profile'));
    assert.equal(navMod.roleNavigation.Student.profile, '/student/profile');

    // 3. App routes, StudentProfilePage, Navbar, Sidebar, RequireRole wiring
    const appSrc = fs.readFileSync(path.join(root, 'src', 'App.jsx'), 'utf8');
    const profileSrc = fs.readFileSync(path.join(root, 'src', 'pages', 'StudentProfilePage.jsx'), 'utf8');
    const navbarSrc = fs.readFileSync(path.join(root, 'src', 'components', 'layout', 'Navbar.jsx'), 'utf8');
    const sidebarSrc = fs.readFileSync(path.join(root, 'src', 'components', 'layout', 'Sidebar.jsx'), 'utf8');
    const requireRoleSrc = fs.readFileSync(path.join(root, 'src', 'components', 'auth', 'RequireRole.jsx'), 'utf8');

    assert.ok(appSrc.includes('<Route path="profile" element={<StudentProfilePage />} />'));
    assert.ok(!appSrc.includes('<Route path="student/profile"'));
    assert.ok(profileSrc.includes('ChangePasswordModal'));
    assert.ok(profileSrc.includes('CorDocumentPreview'));
    assert.ok(profileSrc.includes('updateOwnProfile'));
    assert.ok(profileSrc.includes('Switch to Officer Portal'));
    assert.ok(navbarSrc.includes('Officer Portal') && navbarSrc.includes('Student Portal'));
    assert.ok(sidebarSrc.includes('Officer Portal') && sidebarSrc.includes('Student Portal'));
    assert.ok(requireRoleSrc.includes('hasOfficerAccess') && requireRoleSrc.includes('hasStudentAccess'));

    // 4. Adviser Profile navigation, routing, Employee ID mapping & component wiring
    const displayNameMod = await import(pathToFileURL(path.join(root, 'src', 'data', 'displayName.js')).href);
    const adviserProfileSummary = displayNameMod.getUserProfileSummary(
      {
        firstName: 'Guiller',
        lastName: 'Ellomer',
        email: 'adviser@wmsu.edu.ph',
        role: 'ADVISER',
        employeeNumber: 'EMP-ADV-501',
      },
      { activePortalRole: 'Organization Adviser' }
    );
    assert.equal(adviserProfileSummary.identifierLabel, 'Employee ID');
    assert.equal(adviserProfileSummary.identifierValue, 'EMP-ADV-501');

    assert.ok(navMod.adviserPages.some((p) => p.path === 'profile' && p.to === '/adviser/profile'));
    assert.equal(navMod.roleNavigation['Organization Adviser'].profile, '/adviser/profile');
    assert.ok(appSrc.includes('<Route path="profile" element={<AdviserProfilePage />} />'));

    const adviserProfileSrc = fs.readFileSync(path.join(root, 'src', 'pages', 'AdviserProfilePage.jsx'), 'utf8');
    const authCtxSrc = fs.readFileSync(path.join(root, 'src', 'context', 'AuthContext.jsx'), 'utf8');
    assert.ok(adviserProfileSrc.includes('ChangePasswordModal'));
    assert.ok(adviserProfileSrc.includes('updateOwnProfile'));
    assert.ok(adviserProfileSrc.includes('Organizations Under Advisement'));
    assert.ok(authCtxSrc.includes('employeeNumber: resolvedEmployeeNumber'));
  });

  test('allows adviser self-profile updates (name, title, college) while locking email and employee ID', async () => {
    const meRes = await apiJson(baseUrl, 'GET', '/api/users/me', undefined, authHeader(5, 'ADVISER'));
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.employeeNumber, 'EMP-ADV-501');
    assert.equal(meRes.data.adviserTitle, 'Mr.');
    assert.equal(meRes.data.collegeId, 1);

    const updateRes = await apiJson(
      baseUrl,
      'PUT',
      '/api/users/5',
      {
        title: 'Prof.',
        first_name: 'Guiller',
        middle_name: 'M',
        last_name: 'Ellomer',
        suffix: 'PhD',
        email: 'hijack@wmsu.edu.ph',
        employee_number: 'EMP-SPOOF-999',
        college_id: 2,
      },
      authHeader(5, 'ADVISER')
    );

    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.adviserTitle, 'Prof.');
    assert.equal(updateRes.data.middleName, 'M');
    assert.equal(updateRes.data.suffix, 'PhD');
    assert.equal(updateRes.data.collegeId, 2);
    assert.equal(updateRes.data.college, 'College of Engineering');
    // Verified WMSU email & Employee ID remain locked for non-admin self-updates
    assert.equal(updateRes.data.email, 'adviser@wmsu.edu.ph');
    assert.equal(updateRes.data.employeeNumber, 'EMP-ADV-501');
  });
});
