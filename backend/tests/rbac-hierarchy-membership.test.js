const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');

// Mock db before requiring routes so every test exercises real Express routes + real RBAC engine deterministically
const db = require('../db');
const { attachAuth, signSessionToken } = require('../auth');

const state = {
  nextOrgId: 10,
  nextMemberId: 100,
  nextAppId: 200,
  nextEventId: 300,
  nextDocId: 400,
  nextAnnouncementId: 500,
  users: [],
  students: [],
  advisers: [],
  colleges: [],
  departments: [],
  programs: [],
  organizations: [],
  organization_advisers: [],
  organization_members: [],
  organization_applications: [],
  organization_role_permissions: [],
  events: [],
  documents: [],
  announcements: [],
};

function resetState() {
  state.nextOrgId = 10;
  state.nextMemberId = 100;
  state.nextAppId = 200;
  state.nextEventId = 300;
  state.nextDocId = 400;
  state.nextAnnouncementId = 500;

  state.colleges = [
    { id: 1, name: 'College of Computing Studies', acronym: 'CCS' },
    { id: 2, name: 'College of Engineering', acronym: 'COE' },
  ];
  state.departments = [
    { id: 1, college_id: 1, name: 'Department of Computer Science', acronym: 'DCS' },
    { id: 2, college_id: 2, name: 'Department of Civil Engineering', acronym: 'DCE' },
  ];
  state.programs = [
    { id: 1, department_id: 1, name: 'BS Computer Science', acronym: 'BSCS', level: 'UNDERGRADUATE' },
    { id: 2, department_id: 2, name: 'BS Civil Engineering', acronym: 'BSCE', level: 'UNDERGRADUATE' },
  ];

  // Users:
  // 1: Admin
  // 2: Assigned Adviser (Org 1, 2, 3, 4)
  // 3: Unassigned Adviser
  // 4: President of Org 1 (Student 4)
  // 5: Vice President of Org 1 (Student 5)
  // 6: Secretary of Org 1 (Student 6)
  // 7: Treasurer of Org 1 (Student 7)
  // 8: CCS Year 3 Applicant Student (Student 8)
  // 9: COE Year 1 Applicant Student (Student 9)
  // 10: President of Org 4 (OFFICER_ONLY) (Student 10)
  state.users = [
    { id: 1, email: 'admin@wmsu.edu.ph', first_name: 'Office', last_name: 'Admin', suffix: null, role: 'ADMIN', status: 'ACTIVE' },
    { id: 2, email: 'adviser@wmsu.edu.ph', first_name: 'Maria', last_name: 'Santos', suffix: null, role: 'ADVISER', status: 'ACTIVE' },
    { id: 3, email: 'other.adviser@wmsu.edu.ph', first_name: 'Jose', last_name: 'Cruz', suffix: null, role: 'ADVISER', status: 'ACTIVE' },
    { id: 4, email: 'president@wmsu.edu.ph', first_name: 'Elena', last_name: 'Reyes', suffix: null, role: 'OFFICER', status: 'ACTIVE' },
    { id: 5, email: 'vp@wmsu.edu.ph', first_name: 'Marco', last_name: 'Dela', suffix: null, role: 'OFFICER', status: 'ACTIVE' },
    { id: 6, email: 'secretary@wmsu.edu.ph', first_name: 'Lia', last_name: 'Mendoza', suffix: null, role: 'OFFICER', status: 'ACTIVE' },
    { id: 7, email: 'treasurer@wmsu.edu.ph', first_name: 'Noah', last_name: 'Lim', suffix: null, role: 'OFFICER', status: 'ACTIVE' },
    { id: 8, email: 'student.ccs@wmsu.edu.ph', first_name: 'Aira', last_name: 'Torres', suffix: null, role: 'STUDENT', status: 'ACTIVE' },
    { id: 9, email: 'student.coe@wmsu.edu.ph', first_name: 'Ben', last_name: 'Ramos', suffix: null, role: 'STUDENT', status: 'ACTIVE' },
    { id: 10, email: 'org4.pres@wmsu.edu.ph', first_name: 'Cara', last_name: 'Diaz', suffix: null, role: 'OFFICER', status: 'ACTIVE' },
  ];

  state.advisers = [
    { id: 1, user_id: 2, employee_number: 'EMP-001', is_coordinator: false, college_id: 1 },
    { id: 2, user_id: 3, employee_number: 'EMP-002', is_coordinator: false, college_id: 2 },
  ];

  state.students = [
    { id: 4, user_id: 4, student_number: '202300004', program_id: 1, year_level: 4 },
    { id: 5, user_id: 5, student_number: '202300005', program_id: 1, year_level: 3 },
    { id: 6, user_id: 6, student_number: '202300006', program_id: 1, year_level: 3 },
    { id: 7, user_id: 7, student_number: '202300007', program_id: 1, year_level: 2 },
    { id: 8, user_id: 8, student_number: '202400008', program_id: 1, year_level: 3 },
    { id: 9, user_id: 9, student_number: '202400009', program_id: 2, year_level: 1 },
    { id: 10, user_id: 10, student_number: '202300010', program_id: 1, year_level: 4 },
  ];

  state.organizations = [
    {
      id: 1,
      name: 'Computing Society',
      acronym: 'CSOC',
      description: 'Wide student computing organization',
      mission: 'Build together',
      vision: 'Innovate together',
      official_email: 'csoc@wmsu.edu.ph',
      contact_number: '09171234567',
      social_media: null,
      logo: null,
      org_type: 'ACADEMIC',
      category: 'Academic',
      scope: 'UNIVERSITY',
      membership_type: 'WIDE',
      private_access_mode: 'INVITE_ONLY',
      private_access_code: null,
      private_access_notes: null,
      college_id: 1,
      department_id: 1,
      eligible_level: null,
      min_year_level: null,
      max_year_level: null,
      eligibility_notes: null,
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
    },
    {
      id: 2,
      name: 'Honors Private Circle',
      acronym: 'HPC',
      description: 'Private invite-only org',
      mission: null,
      vision: null,
      official_email: 'hpc@wmsu.edu.ph',
      contact_number: null,
      social_media: null,
      logo: null,
      org_type: 'LEADERSHIP',
      category: 'Leadership',
      scope: 'UNIVERSITY',
      membership_type: 'PRIVATE',
      private_access_mode: 'INVITE_ONLY',
      private_access_code: null,
      private_access_notes: 'Invitation required from adviser',
      college_id: null,
      department_id: null,
      eligible_level: null,
      min_year_level: null,
      max_year_level: null,
      eligibility_notes: null,
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
    },
    {
      id: 3,
      name: 'Cyber Lab Private',
      acronym: 'CLP',
      description: 'Private access-code org',
      mission: null,
      vision: null,
      official_email: 'clp@wmsu.edu.ph',
      contact_number: null,
      social_media: null,
      logo: null,
      org_type: 'TECHNOLOGY',
      category: 'Technology',
      scope: 'COLLEGE',
      membership_type: 'PRIVATE',
      private_access_mode: 'ACCESS_CODE',
      private_access_code: 'CYBER-2026',
      private_access_notes: 'Obtain code at CCS office',
      college_id: 1,
      department_id: 1,
      eligible_level: 'UNDERGRADUATE',
      min_year_level: 2,
      max_year_level: 4,
      eligibility_notes: 'CCS Year 2-4 only',
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
    },
    {
      id: 4,
      name: 'Student Parliament Council',
      acronym: 'SPC',
      description: 'Officer-accepting-only council',
      mission: null,
      vision: null,
      official_email: 'spc@wmsu.edu.ph',
      contact_number: null,
      social_media: null,
      logo: null,
      org_type: 'LEADERSHIP',
      category: 'Leadership',
      scope: 'UNIVERSITY',
      membership_type: 'OFFICER_ONLY',
      private_access_mode: 'INVITE_ONLY',
      private_access_code: null,
      private_access_notes: null,
      college_id: null,
      department_id: null,
      eligible_level: null,
      min_year_level: null,
      max_year_level: null,
      eligibility_notes: null,
      status: 'ACTIVE',
      created_at: new Date().toISOString(),
    },
  ];

  state.organization_advisers = [
    { id: 1, organization_id: 1, adviser_id: 1, ended_at: null },
    { id: 2, organization_id: 2, adviser_id: 1, ended_at: null },
    { id: 3, organization_id: 3, adviser_id: 1, ended_at: null },
    { id: 4, organization_id: 4, adviser_id: 1, ended_at: null },
  ];

  state.organization_members = [
    { id: 1, organization_id: 1, student_id: 4, position: 'PRESIDENT', custom_title: null, committee: 'Executive Committee', status: 'ACTIVE', left_at: null, joined_at: new Date().toISOString() },
    { id: 2, organization_id: 1, student_id: 5, position: 'VICE_PRESIDENT', custom_title: null, committee: 'Internal & External Affairs Committee', status: 'ACTIVE', left_at: null, joined_at: new Date().toISOString() },
    { id: 3, organization_id: 1, student_id: 6, position: 'SECRETARY', custom_title: null, committee: 'Documentation & Secretariat Committee', status: 'ACTIVE', left_at: null, joined_at: new Date().toISOString() },
    { id: 4, organization_id: 1, student_id: 7, position: 'TREASURER', custom_title: null, committee: 'Finance & Budget Committee', status: 'ACTIVE', left_at: null, joined_at: new Date().toISOString() },
    { id: 5, organization_id: 4, student_id: 10, position: 'PRESIDENT', custom_title: null, committee: 'Executive Committee', status: 'ACTIVE', left_at: null, joined_at: new Date().toISOString() },
  ];

  state.organization_applications = [];
  state.organization_role_permissions = [];

  state.events = [
    {
      id: 1,
      organization_id: 1,
      title: 'Annual Tech Symposium',
      description: 'Campus seminar',
      category: 'Academic',
      location: 'WMSU Gym',
      start_date: '2027-02-15T09:00:00.000Z',
      end_date: '2027-02-15T17:00:00.000Z',
      max_participants: 150,
      target_audience: 'All Students',
      registration_deadline: null,
      budget: 5000,
      compliance_file_name: null,
      compliance_file_data: null,
      supporting_documents: [],
      created_by: 4,
      approved_by: null,
      approved_at: null,
      review_remarks: null,
      status: 'SUBMITTED',
      created_at: new Date().toISOString(),
    },
  ];

  state.documents = [
    {
      id: 1,
      organization_id: 1,
      title: 'Constitution 2026',
      doc_type: 'OTHER',
      file_name: 'constitution.pdf',
      file_path: null,
      uploaded_by: 6,
      reviewed_by: null,
      review_remarks: null,
      reviewed_at: null,
      status: 'PENDING',
      created_at: new Date().toISOString(),
    },
  ];

  state.announcements = [];
}

function hydrateOrgRow(org) {
  const college = state.colleges.find((c) => c.id === org.college_id) || null;
  const dept = state.departments.find((d) => d.id === org.department_id) || null;
  const oa = state.organization_advisers.find((x) => x.organization_id === org.id && !x.ended_at);
  const adv = oa ? state.advisers.find((a) => a.id === oa.adviser_id) : null;
  const advUser = adv ? state.users.find((u) => u.id === adv.user_id) : null;
  const activeMembers = state.organization_members.filter((m) => m.organization_id === org.id && m.status === 'ACTIVE');
  const activeOfficers = activeMembers.filter((m) => m.position !== 'MEMBER');
  const regularMembers = activeMembers.filter((m) => m.position === 'MEMBER');
  return {
    ...org,
    college_name: college?.name || null,
    college_acronym: college?.acronym || null,
    department_name: dept?.name || null,
    department_acronym: dept?.acronym || null,
    adviser_id: adv?.id || null,
    adviser_user_id: advUser?.id || null,
    adviser_name: advUser ? `${advUser.last_name}, ${advUser.first_name}` : null,
    adviser_email: advUser?.email || null,
    active_members: activeMembers.length,
    active_officers: activeOfficers.length,
    regular_members: regularMembers.length,
    total_events: state.events.filter((e) => e.organization_id === org.id).length,
    pending_applications: state.organization_applications.filter((a) => a.organization_id === org.id && a.status === 'PENDING').length,
  };
}

function hydrateMemberRow(m) {
  const s = state.students.find((x) => x.id === m.student_id);
  const u = s ? state.users.find((x) => x.id === s.user_id) : null;
  const p = s ? state.programs.find((x) => x.id === s.program_id) : null;
  const org = state.organizations.find((x) => x.id === m.organization_id);
  return {
    ...m,
    is_officer: m.position !== 'MEMBER',
    organization_name: org?.name || null,
    organization_acronym: org?.acronym || null,
    organization_membership_type: org?.membership_type || 'WIDE',
    student_number: s?.student_number || null,
    year_level: s?.year_level || null,
    user_id: u?.id || null,
    email: u?.email || null,
    first_name: u?.first_name || null,
    last_name: u?.last_name || null,
    name: u ? `${u.last_name}, ${u.first_name}` : null,
    program_name: p?.name || null,
    program_acronym: p?.acronym || null,
  };
}

function hydrateApplicationRow(a) {
  const s = state.students.find((x) => x.id === a.applicant_id);
  const u = s ? state.users.find((x) => x.id === s.user_id) : null;
  const p = s ? state.programs.find((x) => x.id === s.program_id) : null;
  const org = state.organizations.find((x) => x.id === a.organization_id);
  return {
    ...a,
    organization_name: org?.name || null,
    organization_acronym: org?.acronym || null,
    organization_membership_type: org?.membership_type || 'WIDE',
    student_number: s?.student_number || null,
    year_level: s?.year_level || null,
    user_id: u?.id || null,
    email: u?.email || null,
    first_name: u?.first_name || null,
    last_name: u?.last_name || null,
    name: u ? `${u.last_name}, ${u.first_name}` : null,
    program_name: p?.name || null,
    program_acronym: p?.acronym || null,
  };
}

function mockQuery(sql, params = []) {
  const text = String(sql).replace(/\s+/g, ' ').trim();

  if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(text)) {
    return Promise.resolve({ rows: [], rowCount: 0 });
  }

  // Notifications & audit logs no-op
  if (
    text.startsWith('INSERT INTO notifications') ||
    text.startsWith('INSERT INTO audit_logs') ||
    text.includes('FROM notifications')
  ) {
    return Promise.resolve({ rows: [], rowCount: 1 });
  }

  // loadAuthenticatedActor (backend/auth.js) & resolveActorContext (backend/officerPermissions.js)
  if (text.includes('FROM users u') && text.includes('LEFT JOIN advisers a') && text.includes('WHERE u.id = $1')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    if (!u) return Promise.resolve({ rows: [] });
    const a = state.advisers.find((x) => x.user_id === u.id);
    const s = state.students.find((x) => x.user_id === u.id);
    return Promise.resolve({
      rows: [{
        ...u,
        adviser_id: a?.id || null,
        is_coordinator: Boolean(a?.is_coordinator),
        student_id: s?.id || null,
      }],
    });
  }

  // buildUserProfile in backend/routes/users.js
  if (text.includes('s.cor_rejection_reason, s.cor_reviewed_at') && text.includes('WHERE ($1::boolean AND u.id = $2::integer)')) {
    const isNum = Boolean(params[0]);
    const numId = Number(params[1]);
    const raw = String(params[2] || '').toLowerCase();
    const u = state.users.find((x) => (isNum && x.id === numId) || x.email.toLowerCase() === raw);
    if (!u) return Promise.resolve({ rows: [] });
    const s = state.students.find((x) => x.user_id === u.id);
    const p = s ? state.programs.find((x) => x.id === s.program_id) : null;
    const d = p ? state.departments.find((x) => x.id === p.department_id) : null;
    const c = d ? state.colleges.find((x) => x.id === d.college_id) : null;
    const a = state.advisers.find((x) => x.user_id === u.id);
    return Promise.resolve({
      rows: [{
        ...u,
        student_db_id: s?.id || null,
        student_number: s?.student_number || null,
        program_id: s?.program_id || null,
        year_level: s?.year_level || null,
        cor_file_name: null,
        has_cor: false,
        cor_rejection_reason: null,
        cor_reviewed_at: null,
        program_name: p?.name || null,
        program_acronym: p?.acronym || null,
        department_id: d?.id || null,
        department_name: d?.name || null,
        department_acronym: d?.acronym || null,
        student_college_id: c?.id || null,
        student_college_name: c?.name || null,
        student_college_acronym: c?.acronym || null,
        adviser_db_id: a?.id || null,
        employee_number: a?.employee_number || null,
        is_coordinator: Boolean(a?.is_coordinator),
        adviser_college_id: a?.college_id || null,
        adviser_college_name: null,
        adviser_college_acronym: null,
      }],
    });
  }

  // buildUserProfile memberships lookup
  if (text.includes('FROM organization_members om JOIN organizations o ON o.id = om.organization_id WHERE om.student_id = $1')) {
    const rows = state.organization_members
      .filter((m) => m.student_id === Number(params[0]) && m.status === 'ACTIVE')
      .map((m) => {
        const org = state.organizations.find((o) => o.id === m.organization_id);
        return {
          organization_id: m.organization_id,
          position: m.position,
          custom_title: m.custom_title,
          committee: m.committee,
          status: m.status,
          organization_name: org?.name,
          organization_acronym: org?.acronym,
        };
      });
    return Promise.resolve({ rows });
  }

  // buildUserProfile adviser org lookup
  if (text.includes('FROM organization_advisers oa JOIN organizations o ON o.id = oa.organization_id WHERE oa.adviser_id = $1')) {
    const rows = state.organization_advisers
      .filter((oa) => oa.adviser_id === Number(params[0]) && !oa.ended_at)
      .map((oa) => {
        const org = state.organizations.find((o) => o.id === oa.organization_id);
        return {
          organization_id: oa.organization_id,
          organization_name: org?.name,
          organization_acronym: org?.acronym,
        };
      });
    return Promise.resolve({ rows });
  }

  // RBAC: loadOrganizationRoleOverrides
  if (text.includes('FROM organization_role_permissions orp')) {
    const orgId = Number(params[0]);
    const rows = state.organization_role_permissions
      .filter((r) => r.organization_id === orgId)
      .map((r) => {
        const u = state.users.find((x) => x.id === r.updated_by);
        return {
          ...r,
          updated_by_name: u ? `${u.last_name}, ${u.first_name}` : null,
        };
      });
    return Promise.resolve({ rows });
  }

  if (text.startsWith('SELECT permissions, presidential_grant FROM organization_role_permissions')) {
    const row = state.organization_role_permissions.find(
      (r) => r.organization_id === Number(params[0]) && r.role_code === String(params[1])
    );
    return Promise.resolve({ rows: row ? [row] : [] });
  }

  if (text.startsWith('DELETE FROM organization_role_permissions WHERE organization_id = $1 AND role_code = $2')) {
    state.organization_role_permissions = state.organization_role_permissions.filter(
      (r) => !(r.organization_id === Number(params[0]) && r.role_code === String(params[1]))
    );
    return Promise.resolve({ rows: [], rowCount: 1 });
  }

  if (text.startsWith('INSERT INTO organization_role_permissions')) {
    const [orgId, roleCode, permsJson, presGrant, updatedBy] = params;
    const parsed = typeof permsJson === 'string' ? JSON.parse(permsJson) : permsJson;
    const existing = state.organization_role_permissions.find(
      (r) => r.organization_id === Number(orgId) && r.role_code === String(roleCode)
    );
    if (existing) {
      existing.permissions = parsed;
      existing.presidential_grant = Boolean(presGrant);
      existing.updated_by = updatedBy;
      existing.updated_at = new Date().toISOString();
    } else {
      state.organization_role_permissions.push({
        id: state.organization_role_permissions.length + 1,
        organization_id: Number(orgId),
        role_code: String(roleCode),
        permissions: parsed,
        presidential_grant: Boolean(presGrant),
        updated_by: updatedBy,
        updated_at: new Date().toISOString(),
      });
    }
    return Promise.resolve({ rows: [], rowCount: 1 });
  }

  // RBAC: list org IDs
  if (text === 'SELECT id FROM organizations ORDER BY id ASC') {
    return Promise.resolve({ rows: state.organizations.map((o) => ({ id: o.id })) });
  }
  if (text.startsWith('SELECT organization_id FROM organization_advisers WHERE adviser_id = $1')) {
    const rows = state.organization_advisers
      .filter((oa) => oa.adviser_id === Number(params[0]) && !oa.ended_at)
      .map((oa) => ({ organization_id: oa.organization_id }));
    return Promise.resolve({ rows });
  }
  if (text.startsWith("SELECT organization_id FROM organization_members WHERE student_id = $1 AND status = 'ACTIVE' AND position != 'MEMBER'")) {
    const rows = state.organization_members
      .filter((m) => m.student_id === Number(params[0]) && m.status === 'ACTIVE' && m.position !== 'MEMBER')
      .map((m) => ({ organization_id: m.organization_id }));
    return Promise.resolve({ rows });
  }

  // resolveActorContext adviser & member checks
  if (text.startsWith('SELECT id FROM organization_advisers WHERE adviser_id = $1 AND organization_id = $2')) {
    const found = state.organization_advisers.find(
      (oa) => oa.adviser_id === Number(params[0]) && oa.organization_id === Number(params[1]) && !oa.ended_at
    );
    return Promise.resolve({ rows: found ? [{ id: found.id }] : [] });
  }
  if (text.includes('SELECT id, organization_id, student_id, position, custom_title, committee, status FROM organization_members WHERE student_id = $1 AND organization_id = $2')) {
    const found = state.organization_members.find(
      (m) => m.student_id === Number(params[0]) && m.organization_id === Number(params[1]) && m.status === 'ACTIVE'
    );
    return Promise.resolve({ rows: found ? [found] : [] });
  }

  // Helper queries for notifications / role holders
  if (text.includes('SELECT DISTINCT s.user_id FROM organization_members om')) {
    return Promise.resolve({ rows: [] });
  }
  if (
    text.includes('SELECT s.user_id, om.position FROM organization_members om') ||
    text.includes('SELECT om.position, s.user_id FROM organization_members om')
  ) {
    return Promise.resolve({ rows: [] });
  }
  if (text.includes('FROM organization_advisers oa JOIN advisers a')) {
    return Promise.resolve({ rows: [] });
  }
  if (text.includes("SELECT id FROM users WHERE role = 'ADMIN'")) {
    return Promise.resolve({ rows: [{ id: 1 }] });
  }
  if (text.startsWith('SELECT id FROM users WHERE id = $1')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    return Promise.resolve({ rows: u ? [{ id: u.id }] : [] });
  }

  // Organizations queries
  if (text === 'SELECT id FROM organizations WHERE id = $1') {
    const org = state.organizations.find((o) => o.id === Number(params[0]));
    return Promise.resolve({ rows: org ? [{ id: org.id }] : [] });
  }
  if (text === 'SELECT id, name FROM organizations WHERE id = $1') {
    const org = state.organizations.find((o) => o.id === Number(params[0]));
    return Promise.resolve({ rows: org ? [{ id: org.id, name: org.name }] : [] });
  }
  if (text === 'SELECT id FROM organizations WHERE id = $1 FOR UPDATE') {
    const org = state.organizations.find((o) => o.id === Number(params[0]));
    return Promise.resolve({ rows: org ? [{ id: org.id }] : [] });
  }
  if (text === 'SELECT * FROM organizations WHERE id = $1') {
    const org = state.organizations.find((o) => o.id === Number(params[0]));
    return Promise.resolve({ rows: org ? [org] : [] });
  }
  if (text.includes("COALESCE(membership_type, 'WIDE') AS membership_type") && text.includes('FROM organizations WHERE id = $1')) {
    const org = state.organizations.find((o) => o.id === Number(params[0]));
    return Promise.resolve({ rows: org ? [org] : [] });
  }
  if (text.startsWith('SELECT name, acronym, scope, college_id FROM organizations WHERE id = $1')) {
    const org = state.organizations.find((o) => o.id === Number(params[0]));
    return Promise.resolve({ rows: org ? [org] : [] });
  }
  if (text.startsWith('SELECT id FROM organizations WHERE lower(name) = lower($1)')) {
    const name = String(params[0] || '').toLowerCase();
    const excludeId = params.length > 1 ? Number(params[1]) : null;
    const found = state.organizations.find((o) => o.name.toLowerCase() === name && (!excludeId || o.id !== excludeId));
    return Promise.resolve({ rows: found ? [{ id: found.id }] : [] });
  }
  if (text.startsWith('INSERT INTO organizations (')) {
    const id = state.nextOrgId++;
    const newOrg = {
      id,
      name: params[0],
      acronym: params[1],
      description: params[2],
      mission: params[3],
      vision: params[4],
      official_email: params[5],
      contact_number: params[6],
      social_media: params[7],
      logo: params[8],
      org_type: params[9],
      category: params[10],
      scope: params[11],
      membership_type: params[12],
      private_access_mode: params[13],
      private_access_code: params[14],
      private_access_notes: params[15],
      college_id: params[16],
      department_id: params[17],
      eligible_level: params[18],
      min_year_level: params[19],
      max_year_level: params[20],
      eligibility_notes: params[21],
      created_by: params[22],
      status: params[23],
      created_at: new Date().toISOString(),
    };
    state.organizations.push(newOrg);
    return Promise.resolve({ rows: [{ id }] });
  }
  if (text.startsWith('UPDATE organizations SET name = $2')) {
    const org = state.organizations.find((o) => o.id === Number(params[0]));
    if (!org) return Promise.resolve({ rows: [] });
    org.name = params[1];
    org.acronym = params[2];
    org.description = params[3];
    org.mission = params[4];
    org.vision = params[5];
    org.official_email = params[6];
    org.contact_number = params[7];
    org.social_media = params[8];
    org.logo = params[9];
    org.org_type = params[10];
    org.category = params[11];
    org.scope = params[12];
    org.membership_type = params[13];
    org.private_access_mode = params[14];
    org.private_access_code = params[15];
    org.private_access_notes = params[16];
    org.college_id = params[17];
    org.department_id = params[18];
    org.eligible_level = params[19];
    org.min_year_level = params[20];
    org.max_year_level = params[21];
    org.eligibility_notes = params[22];
    org.status = params[23];
    return Promise.resolve({ rows: [org] });
  }
  if (text.includes('FROM organizations o LEFT JOIN colleges c ON c.id = o.college_id')) {
    if (text.includes('WHERE o.id = $1')) {
      const org = state.organizations.find((o) => o.id === Number(params[0]));
      return Promise.resolve({ rows: org ? [hydrateOrgRow(org)] : [] });
    }
    let rows = state.organizations.map(hydrateOrgRow);
    // Support membership_type filter
    if (text.includes('o.membership_type =')) {
      const mIdx = params.findIndex((p) => ['WIDE', 'PRIVATE', 'OFFICER_ONLY'].includes(String(p)));
      if (mIdx >= 0) {
        rows = rows.filter((r) => r.membership_type === params[mIdx]);
      }
    }
    return Promise.resolve({ rows });
  }

  // Events queries
  if (text.startsWith('INSERT INTO events (')) {
    const id = state.nextEventId++;
    const ev = {
      id,
      organization_id: Number(params[0]),
      title: params[1],
      description: params[2],
      category: params[3],
      location: params[4],
      start_date: params[5],
      end_date: params[6],
      max_participants: params[7],
      target_audience: params[8],
      registration_deadline: params[9],
      budget: params[10],
      compliance_file_name: params[11],
      compliance_file_data: params[12],
      supporting_documents: params[13],
      created_by: params[14],
      status: params[15],
      created_at: new Date().toISOString(),
    };
    state.events.push(ev);
    return Promise.resolve({ rows: [{ id }] });
  }
  if (text === 'SELECT * FROM events WHERE id = $1') {
    const ev = state.events.find((e) => e.id === Number(params[0]));
    return Promise.resolve({ rows: ev ? [ev] : [] });
  }
  if (text.startsWith('UPDATE events SET status = $2')) {
    const ev = state.events.find((e) => e.id === Number(params[0]));
    if (ev) {
      ev.status = params[1];
      if (params[2]) ev.approved_by = params[2];
      if (params[3]) ev.review_remarks = params[3];
    }
    return Promise.resolve({ rows: ev ? [ev] : [] });
  }
  if (text.includes('FROM events e') && text.includes('WHERE e.id = $1')) {
    const ev = state.events.find((e) => e.id === Number(params[0]));
    if (!ev) return Promise.resolve({ rows: [] });
    const org = state.organizations.find((o) => o.id === ev.organization_id);
    return Promise.resolve({
      rows: [{ ...ev, organization_name: org?.name, organization_acronym: org?.acronym }],
    });
  }

  // Documents queries
  if (text === 'SELECT organization_id, review_remarks FROM documents WHERE id = $1') {
    const d = state.documents.find((x) => x.id === Number(params[0]));
    return Promise.resolve({ rows: d ? [{ organization_id: d.organization_id, review_remarks: d.review_remarks }] : [] });
  }
  if (text.startsWith('UPDATE documents SET status = $2')) {
    const d = state.documents.find((x) => x.id === Number(params[0]));
    if (!d) return Promise.resolve({ rows: [] });
    d.status = params[1];
    if (params[2]) d.reviewed_by = params[2];
    if (params[3] !== null && params[3] !== undefined) d.review_remarks = params[3];
    return Promise.resolve({ rows: [{ id: d.id }] });
  }
  if (text.includes('FROM documents d') && text.includes('WHERE d.id = $1')) {
    const d = state.documents.find((x) => x.id === Number(params[0]));
    if (!d) return Promise.resolve({ rows: [] });
    const org = state.organizations.find((o) => o.id === d.organization_id);
    return Promise.resolve({
      rows: [{ ...d, organization_name: org?.name, organization_acronym: org?.acronym }],
    });
  }

  // Announcements queries
  if (text.startsWith('INSERT INTO announcements (')) {
    const id = state.nextAnnouncementId++;
    const ann = {
      id,
      organization_id: Number(params[0]),
      title: params[1],
      content: params[2],
      author_id: params[3],
      created_by: params[3],
      status: params[4],
      is_pinned: Boolean(params[5]),
      published_at: params[6],
      created_at: new Date().toISOString(),
    };
    state.announcements.push(ann);
    return Promise.resolve({ rows: [ann] });
  }
  if (text.includes('FROM announcements a') && text.includes('WHERE a.id = $1')) {
    const ann = state.announcements.find((x) => x.id === Number(params[0]));
    if (!ann) return Promise.resolve({ rows: [] });
    const org = state.organizations.find((o) => o.id === ann.organization_id);
    const author = state.users.find((u) => u.id === (ann.created_by || ann.author_id));
    return Promise.resolve({
      rows: [{
        ...ann,
        organization_name: org?.name || null,
        organization_acronym: org?.acronym || null,
        organization_logo: org?.logo || null,
        author_first_name: author?.first_name || null,
        author_last_name: author?.last_name || null,
        author_suffix: author?.suffix || null,
      }],
    });
  }

  // Members & Applications queries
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

  if (text.includes("AND om.position = 'PRESIDENT'") && text.includes('AND om.student_id != $2')) {
    const found = state.organization_members.find(
      (m) => m.organization_id === Number(params[0]) && m.position === 'PRESIDENT' && m.status === 'ACTIVE' && m.student_id !== Number(params[1])
    );
    if (!found) return Promise.resolve({ rows: [] });
    const s = state.students.find((x) => x.id === found.student_id);
    const u = s ? state.users.find((x) => x.id === s.user_id) : null;
    return Promise.resolve({ rows: [{ id: found.id, first_name: u?.first_name, last_name: u?.last_name }] });
  }

  if (text.startsWith('SELECT id, position FROM organization_members WHERE organization_id = $1 AND student_id = $2')) {
    const found = state.organization_members.find(
      (m) => m.organization_id === Number(params[0]) && m.student_id === Number(params[1]) && m.status === 'ACTIVE'
    );
    return Promise.resolve({ rows: found ? [{ id: found.id, position: found.position }] : [] });
  }

  if (text.startsWith('INSERT INTO organization_applications (')) {
    const dup = state.organization_applications.find(
      (a) => a.organization_id === Number(params[0]) && a.applicant_id === Number(params[1]) && a.status === 'PENDING'
    );
    if (dup) {
      const err = new Error('duplicate pending application');
      err.code = '23505';
      return Promise.reject(err);
    }
    const id = state.nextAppId++;
    const row = {
      id,
      organization_id: Number(params[0]),
      applicant_id: Number(params[1]),
      application_type: params[2],
      desired_position: params[3],
      desired_committee: params[4],
      message: params[5],
      cor_file_name: params[6],
      cor_file_data: params[7],
      status: 'PENDING',
      reviewed_by: null,
      review_remarks: null,
      reviewed_at: null,
      created_at: new Date().toISOString(),
    };
    state.organization_applications.push(row);
    return Promise.resolve({ rows: [{ id }] });
  }

  if (text.includes('SELECT oa.*, s.user_id AS applicant_user_id FROM organization_applications oa')) {
    const app = state.organization_applications.find((a) => a.id === Number(params[0]));
    if (!app) return Promise.resolve({ rows: [] });
    const s = state.students.find((x) => x.id === app.applicant_id);
    return Promise.resolve({ rows: [{ ...app, applicant_user_id: s?.user_id || null }] });
  }

  if (text.startsWith('UPDATE organization_applications SET status = $2')) {
    const app = state.organization_applications.find((a) => a.id === Number(params[0]));
    if (!app) return Promise.resolve({ rows: [] });
    app.status = params[1];
    app.reviewed_by = params[2];
    app.review_remarks = params[3];
    app.reviewed_at = new Date().toISOString();
    return Promise.resolve({ rows: [app] });
  }

  if (text.includes('FROM organization_applications oa') && text.includes('JOIN organizations o ON o.id = oa.organization_id')) {
    if (text.includes('WHERE oa.id = $1')) {
      const app = state.organization_applications.find((a) => a.id === Number(params[0]));
      return Promise.resolve({ rows: app ? [hydrateApplicationRow(app)] : [] });
    }
    if (text.includes('WHERE oa.organization_id = $1')) {
      const rows = state.organization_applications
        .filter((a) => a.organization_id === Number(params[0]))
        .map(hydrateApplicationRow);
      return Promise.resolve({ rows });
    }
    let rows = [...state.organization_applications];
    // Handle RBAC-scoped GET /applications filters
    if (text.includes('oa.applicant_id = $1') && params.length >= 1) {
      const appId = Number(params[0]);
      if (text.includes('oa.organization_id = ANY(')) {
        const allowedOrgIds = Array.isArray(params[1]) ? params[1].map(Number) : [];
        rows = rows.filter((a) => a.applicant_id === appId || allowedOrgIds.includes(a.organization_id));
      } else {
        rows = rows.filter((a) => a.applicant_id === appId);
      }
    } else if (text.includes('oa.organization_id = ANY($1::int[])')) {
      const allowedOrgIds = Array.isArray(params[0]) ? params[0].map(Number) : [];
      rows = rows.filter((a) => allowedOrgIds.includes(a.organization_id));
    }
    return Promise.resolve({ rows: rows.map(hydrateApplicationRow) });
  }

  if (text.startsWith('SELECT * FROM organization_members WHERE id = $1 FOR UPDATE')) {
    const m = state.organization_members.find((x) => x.id === Number(params[0]));
    return Promise.resolve({ rows: m ? [m] : [] });
  }

  if (text.startsWith("UPDATE organization_members SET position = 'MEMBER', custom_title = NULL")) {
    const orgId = Number(params[0]);
    const pos = String(params[1]);
    const excludeVal = Number(params[2]);
    const isExcludeStudent = text.includes('AND student_id != $3');
    const displaced = [];
    for (const m of state.organization_members) {
      if (
        m.organization_id === orgId &&
        m.position === pos &&
        m.status === 'ACTIVE' &&
        (isExcludeStudent ? m.student_id !== excludeVal : m.id !== excludeVal)
      ) {
        m.position = 'MEMBER';
        m.custom_title = null;
        displaced.push({ student_id: m.student_id });
      }
    }
    return Promise.resolve({ rows: displaced });
  }

  if (text.startsWith('INSERT INTO organization_members (')) {
    const [orgId, studentId, position, customTitle, committee] = params;
    const existing = state.organization_members.find(
      (m) => m.organization_id === Number(orgId) && m.student_id === Number(studentId)
    );
    if (existing) {
      existing.position = position;
      existing.custom_title = customTitle;
      existing.committee = committee || existing.committee;
      existing.status = 'ACTIVE';
      existing.left_at = null;
      return Promise.resolve({ rows: [{ id: existing.id }] });
    }
    const id = state.nextMemberId++;
    state.organization_members.push({
      id,
      organization_id: Number(orgId),
      student_id: Number(studentId),
      position,
      custom_title: customTitle,
      committee,
      status: 'ACTIVE',
      left_at: null,
      joined_at: new Date().toISOString(),
    });
    return Promise.resolve({ rows: [{ id }] });
  }

  if (text.startsWith('UPDATE organization_members SET position = $2')) {
    const m = state.organization_members.find((x) => x.id === Number(params[0]));
    if (m) {
      m.position = params[1];
      m.custom_title = params[2];
      m.committee = params[3];
      m.status = params[4];
      m.left_at = params[5];
    }
    return Promise.resolve({ rows: m ? [m] : [] });
  }

  if (text.includes('FROM organization_members om') && text.includes('WHERE om.id = $1')) {
    const m = state.organization_members.find((x) => x.id === Number(params[0]));
    return Promise.resolve({ rows: m ? [hydrateMemberRow(m)] : [] });
  }

  // syncUserOfficerRole queries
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
    return Promise.resolve({ rows: [], rowCount: u ? 1 : 0 });
  }

  // Fallback for unexpected query: fail loud so tests never hide SQL mismatches
  return Promise.reject(new Error(`Unhandled mock SQL: ${text} | params=${JSON.stringify(params)}`));
}

let server;
let baseUrl;
let originalDbQuery;
let originalPoolConnect;

async function apiRequest(method, urlPath, { userId = null, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body !== null ? JSON.stringify(body) : null;
    const headers = {};
    if (payload !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (userId) {
      const u = state.users.find((x) => x.id === userId);
      const token = signSessionToken({ userId, role: u?.role || 'STUDENT', email: u?.email || '' });
      headers.Authorization = `Bearer ${token}`;
    }

    const req = http.request(`${baseUrl}${urlPath}`, { method, headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed = null;
        try {
          parsed = data ? JSON.parse(data) : null;
        } catch {
          parsed = data;
        }
        resolve({ status: res.statusCode, body: parsed });
      });
    });
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

describe('Officer Hierarchy, Dynamic RBAC, Adviser Integration, Membership Applications & Organization Types', () => {
  before(async () => {
    originalDbQuery = db.query;
    originalPoolConnect = db.pool.connect;
    db.query = mockQuery;
    db.pool.connect = async () => ({
      query: mockQuery,
      release: () => {},
    });

    const app = express();
    app.use(express.json());
    app.use(attachAuth);
    app.use('/api/rbac', require('../routes/rbac'));
    app.use('/api/organizations', require('../routes/organizations'));
    app.use('/api/members', require('../routes/members'));
    app.use('/api/events', require('../routes/events'));
    app.use('/api/documents', require('../routes/documents'));
    app.use('/api/announcements', require('../routes/announcements'));
    app.use('/api/users', require('../routes/users'));

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    db.query = originalDbQuery;
    db.pool.connect = originalPoolConnect;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    resetState();
  });

  it('allows BOTH President and Vice President to edit org profile, create event drafts, and create announcement drafts', async () => {
    // President edits org profile & creates event draft & announcement draft
    const presOrgEdit = await apiRequest('PUT', '/api/organizations/1', {
      userId: 4,
      body: { description: 'Updated by President' },
    });
    assert.equal(presOrgEdit.status, 200);
    assert.equal(presOrgEdit.body.description, 'Updated by President');

    const presEventDraft = await apiRequest('POST', '/api/events', {
      userId: 4,
      body: {
        organization_id: 1,
        title: 'President Hackathon Draft',
        start_date: '2027-03-01T09:00:00.000Z',
        end_date: '2027-03-01T17:00:00.000Z',
        status: 'DRAFT',
      },
    });
    assert.equal(presEventDraft.status, 201);
    assert.equal(presEventDraft.body.status, 'DRAFT');

    const presAnnDraft = await apiRequest('POST', '/api/announcements', {
      userId: 4,
      body: { organization_id: 1, title: 'President Draft Notice', content: 'Draft text', status: 'DRAFT' },
    });
    assert.equal(presAnnDraft.status, 201);
    assert.equal(presAnnDraft.body.status, 'DRAFT');

    // Vice President edits org profile & creates event draft & announcement draft
    const vpOrgEdit = await apiRequest('PUT', '/api/organizations/1', {
      userId: 5,
      body: { description: 'Updated by Vice President' },
    });
    assert.equal(vpOrgEdit.status, 200);
    assert.equal(vpOrgEdit.body.description, 'Updated by Vice President');

    const vpEventDraft = await apiRequest('POST', '/api/events', {
      userId: 5,
      body: {
        organization_id: 1,
        title: 'VP Seminar Draft',
        start_date: '2027-03-10T09:00:00.000Z',
        end_date: '2027-03-10T15:00:00.000Z',
        status: 'DRAFT',
      },
    });
    assert.equal(vpEventDraft.status, 201);
    assert.equal(vpEventDraft.body.status, 'DRAFT');

    const vpAnnDraft = await apiRequest('POST', '/api/announcements', {
      userId: 5,
      body: { organization_id: 1, title: 'VP Draft Notice', content: 'VP draft text', status: 'DRAFT' },
    });
    assert.equal(vpAnnDraft.status, 201);
    assert.equal(vpAnnDraft.body.status, 'DRAFT');
  });

  it('enforces Presidential delegation (grant & revoke) and live VP RBAC restrictions', async () => {
    // Secretary is initially blocked from editing org profile & creating event drafts
    const secDeniedBefore = await apiRequest('PUT', '/api/organizations/1', {
      userId: 6,
      body: { description: 'Should fail' },
    });
    assert.equal(secDeniedBefore.status, 403);

    // Non-President officer (Treasurer) cannot modify RBAC
    const treasRbacDenied = await apiRequest('PUT', '/api/rbac/organization/1/roles/SECRETARY', {
      userId: 7,
      body: { presidential_grant: true },
    });
    assert.equal(treasRbacDenied.status, 403);

    // President grants President-level authority to Secretary
    const grantRes = await apiRequest('PUT', '/api/rbac/organization/1/roles/SECRETARY', {
      userId: 4,
      body: { presidential_grant: true },
    });
    assert.equal(grantRes.status, 200);
    assert.equal(grantRes.body.role.presidentialGrant, true);
    assert.equal(grantRes.body.role.effectivePermissions.editOrgProfile, true);
    assert.equal(grantRes.body.role.effectivePermissions.draftEvents, true);
    assert.equal(grantRes.body.role.effectivePermissions.manageOfficerHierarchy, true);

    // Secretary can now edit org profile, draft events, and update Treasurer seat
    const secEditAllowed = await apiRequest('PUT', '/api/organizations/1', {
      userId: 6,
      body: { description: 'Updated via Presidential Delegation' },
    });
    assert.equal(secEditAllowed.status, 200);

    const secDraftAllowed = await apiRequest('POST', '/api/events', {
      userId: 6,
      body: {
        organization_id: 1,
        title: 'Delegated Event Draft',
        start_date: '2027-04-01T09:00:00.000Z',
        end_date: '2027-04-01T12:00:00.000Z',
        status: 'DRAFT',
      },
    });
    assert.equal(secDraftAllowed.status, 201);

    // Delegated Secretary STILL cannot modify the President's seat
    const secTouchPresidentDenied = await apiRequest('PUT', '/api/members/1/position', {
      userId: 6,
      body: { position: 'MEMBER' },
    });
    assert.equal(secTouchPresidentDenied.status, 403);

    // President revokes Presidential authority from Secretary -> immediately blocked again
    const revokeRes = await apiRequest('PUT', '/api/rbac/organization/1/roles/SECRETARY', {
      userId: 4,
      body: { presidential_grant: false },
    });
    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.body.role.presidentialGrant, false);

    const secDeniedAfter = await apiRequest('PUT', '/api/organizations/1', {
      userId: 6,
      body: { description: 'Should fail again' },
    });
    assert.equal(secDeniedAfter.status, 403);

    // President restricts VP's draftEvents & editOrgProfile -> VP immediately blocked
    const restrictVpRes = await apiRequest('PUT', '/api/rbac/organization/1/roles/VICE_PRESIDENT', {
      userId: 4,
      body: { permissions: { draftEvents: false, editOrgProfile: false } },
    });
    assert.equal(restrictVpRes.status, 200);

    const vpDraftBlocked = await apiRequest('POST', '/api/events', {
      userId: 5,
      body: {
        organization_id: 1,
        title: 'Restricted VP Draft',
        start_date: '2027-04-05T09:00:00.000Z',
        end_date: '2027-04-05T12:00:00.000Z',
        status: 'DRAFT',
      },
    });
    assert.equal(vpDraftBlocked.status, 403);

    // Reset VP back to default -> VP can draft again
    const resetVpRes = await apiRequest('PUT', '/api/rbac/organization/1/roles/VICE_PRESIDENT', {
      userId: 4,
      body: { reset_to_default: true },
    });
    assert.equal(resetVpRes.status, 200);
    assert.equal(resetVpRes.body.role.effectivePermissions.draftEvents, true);

    const vpDraftRestored = await apiRequest('POST', '/api/events', {
      userId: 5,
      body: {
        organization_id: 1,
        title: 'Restored VP Draft',
        start_date: '2027-04-06T09:00:00.000Z',
        end_date: '2027-04-06T12:00:00.000Z',
        status: 'DRAFT',
      },
    });
    assert.equal(vpDraftRestored.status, 201);
  });

  it('integrates Faculty Adviser (Tier 0) into RBAC and enforces configurable Adviser permissions', async () => {
    // Adviser is present in RBAC matrix
    const matrixRes = await apiRequest('GET', '/api/rbac/organization/1', { userId: 2 });
    assert.equal(matrixRes.status, 200);
    const adviserEntry = matrixRes.body.roles.find((r) => r.roleCode === 'ADVISER');
    assert.ok(adviserEntry);
    assert.equal(adviserEntry.rank, 0);
    assert.equal(adviserEntry.effectivePermissions.reviewEvents, true);
    assert.equal(adviserEntry.effectivePermissions.reviewDocuments, true);
    assert.equal(adviserEntry.effectivePermissions.draftEvents, false);

    // Unassigned Adviser is rejected
    const unassignedDenied = await apiRequest('PUT', '/api/events/1/status', {
      userId: 3,
      body: { status: 'APPROVED' },
    });
    assert.equal(unassignedDenied.status, 403);

    // Assigned Adviser can endorse event & review document by default, but cannot draft events
    const advEventOk = await apiRequest('PUT', '/api/events/1/status', {
      userId: 2,
      body: { status: 'APPROVED', review_remarks: 'Endorsed by adviser' },
    });
    assert.equal(advEventOk.status, 200);

    const advDocOk = await apiRequest('PUT', '/api/documents/1/review', {
      userId: 2,
      body: { status: 'APPROVED', review_remarks: 'Verified' },
    });
    assert.equal(advDocOk.status, 200);

    const advDraftBlocked = await apiRequest('POST', '/api/events', {
      userId: 2,
      body: {
        organization_id: 1,
        title: 'Adviser Draft Blocked',
        start_date: '2027-05-01T09:00:00.000Z',
        end_date: '2027-05-01T12:00:00.000Z',
        status: 'DRAFT',
      },
    });
    assert.equal(advDraftBlocked.status, 403);

    // President revokes reviewEvents & reviewDocuments from Adviser, and grants draftEvents
    const updateAdvRbac = await apiRequest('PUT', '/api/rbac/organization/1/roles/ADVISER', {
      userId: 4,
      body: { permissions: { reviewEvents: false, reviewDocuments: false, draftEvents: true } },
    });
    assert.equal(updateAdvRbac.status, 200);

    const advEventDenied = await apiRequest('PUT', '/api/events/1/status', {
      userId: 2,
      body: { status: 'REJECTED' },
    });
    assert.equal(advEventDenied.status, 403);

    const advDocDenied = await apiRequest('PUT', '/api/documents/1/review', {
      userId: 2,
      body: { status: 'REJECTED' },
    });
    assert.equal(advDocDenied.status, 403);

    const advDraftAllowed = await apiRequest('POST', '/api/events', {
      userId: 2,
      body: {
        organization_id: 1,
        title: 'Adviser Draft Permitted via RBAC',
        start_date: '2027-05-02T09:00:00.000Z',
        end_date: '2027-05-02T12:00:00.000Z',
        status: 'DRAFT',
      },
    });
    assert.equal(advDraftAllowed.status, 201);
  });

  it('handles Wide Organization regular member applications without ever promoting applicants to Officer', async () => {
    // Wide org rejects direct officer applications
    const wideOfficerBlocked = await apiRequest('POST', '/api/members/applications', {
      userId: 8,
      body: { organization_id: 1, application_type: 'OFFICER', desired_position: 'SECRETARY', message: 'Want to be officer' },
    });
    assert.equal(wideOfficerBlocked.status, 403);

    // Student applies as regular member
    const applyRes = await apiRequest('POST', '/api/members/applications', {
      userId: 8,
      body: { organization_id: 1, application_type: 'MEMBER', message: 'Excited to join CSOC' },
    });
    assert.equal(applyRes.status, 201);
    assert.equal(applyRes.body.application_type, 'MEMBER');
    assert.equal(applyRes.body.desired_position, 'MEMBER');
    assert.equal(applyRes.body.status, 'PENDING');
    const appId = applyRes.body.id;

    // Pending student is NOT an officer
    const pendingStudentUser = state.users.find((u) => u.id === 8);
    assert.equal(pendingStudentUser.role, 'STUDENT');

    // Treasurer (no reviewApplications permission) cannot view org applications or approve
    const treasListDenied = await apiRequest('GET', '/api/members/applications/org/1', { userId: 7 });
    assert.equal(treasListDenied.status, 403);

    const treasApproveDenied = await apiRequest('PUT', `/api/members/applications/${appId}/review`, {
      userId: 7,
      body: { status: 'APPROVED' },
    });
    assert.equal(treasApproveDenied.status, 403);

    // President cannot approve a Regular Member application as an Officer role (400)
    const officerAssignRejected = await apiRequest('PUT', `/api/members/applications/${appId}/review`, {
      userId: 4,
      body: { status: 'APPROVED', position: 'SECRETARY' },
    });
    assert.equal(officerAssignRejected.status, 400);

    // VP approves the Regular Member application -> student becomes MEMBER and stays role='STUDENT'
    const approveRes = await apiRequest('PUT', `/api/members/applications/${appId}/review`, {
      userId: 5,
      body: { status: 'APPROVED', position: 'MEMBER' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.application.status, 'APPROVED');
    assert.equal(approveRes.body.member.position, 'MEMBER');
    assert.equal(approveRes.body.member.is_officer, false);

    // Verify users.role remains STUDENT and /api/users/me grants NO OFFICER role
    assert.equal(state.users.find((u) => u.id === 8).role, 'STUDENT');
    const meRes = await apiRequest('GET', '/api/users/me', { userId: 8 });
    assert.equal(meRes.status, 200);
    assert.deepEqual(meRes.body.roles, ['STUDENT']);
    assert.deepEqual(meRes.body.organizationRoles, []);
    assert.equal(meRes.body.memberships.length, 1);
    assert.equal(meRes.body.memberships[0].position, 'MEMBER');
    assert.equal(meRes.body.memberships[0].isOfficer, false);

    // Approved Regular Member is strictly blocked from officer actions
    const memberDraftBlocked = await apiRequest('POST', '/api/events', {
      userId: 8,
      body: {
        organization_id: 1,
        title: 'Member Attempt',
        start_date: '2027-06-01T09:00:00.000Z',
        end_date: '2027-06-01T12:00:00.000Z',
        status: 'DRAFT',
      },
    });
    assert.equal(memberDraftBlocked.status, 403);

    // Rejection flow: Student 9 applies & President rejects with remarks
    const applyRes2 = await apiRequest('POST', '/api/members/applications', {
      userId: 9,
      body: { organization_id: 1, message: 'Joining from COE' },
    });
    assert.equal(applyRes2.status, 201);
    const rejectRes = await apiRequest('PUT', `/api/members/applications/${applyRes2.body.id}/review`, {
      userId: 4,
      body: { status: 'REJECTED', review_remarks: 'Incomplete orientation requirements' },
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.body.application.status, 'REJECTED');
    assert.equal(rejectRes.body.application.review_remarks, 'Incomplete orientation requirements');
  });

  it('enforces Private (INVITE_ONLY, ACCESS_CODE, ELIGIBLE_ONLY) and Officer-Only organization rules and Admin type management', async () => {
    // 1. Admin creates an OFFICER_ONLY organization
    const createOrgRes = await apiRequest('POST', '/api/organizations', {
      userId: 1,
      body: {
        name: 'Executive Debate Board',
        acronym: 'EDB',
        org_type: 'ACADEMIC',
        scope: 'UNIVERSITY',
        membership_type: 'OFFICER_ONLY',
        status: 'ACTIVE',
      },
    });
    assert.equal(createOrgRes.status, 201);
    assert.equal(createOrgRes.body.membership_type, 'OFFICER_ONLY');

    // 2. Non-admin President cannot change membership_type (403), Admin can (200)
    const presTypeBlocked = await apiRequest('PUT', '/api/organizations/1', {
      userId: 4,
      body: { membership_type: 'PRIVATE' },
    });
    assert.equal(presTypeBlocked.status, 403);

    const adminTypeEdit = await apiRequest('PUT', `/api/organizations/${createOrgRes.body.id}`, {
      userId: 1,
      body: {
        membership_type: 'PRIVATE',
        private_access_mode: 'ELIGIBLE_ONLY',
        scope: 'COLLEGE',
        college_id: 1,
        min_year_level: 2,
      },
    });
    assert.equal(adminTypeEdit.status, 200);
    assert.equal(adminTypeEdit.body.membership_type, 'PRIVATE');
    assert.equal(adminTypeEdit.body.private_access_mode, 'ELIGIBLE_ONLY');

    // 3. PRIVATE (INVITE_ONLY) — Org 2 blocks all student open applications
    const inviteOnlyBlocked = await apiRequest('POST', '/api/members/applications', {
      userId: 8,
      body: { organization_id: 2, message: 'Let me in' },
    });
    assert.equal(inviteOnlyBlocked.status, 403);

    // 4. PRIVATE (ACCESS_CODE) — Org 3 hides raw code from students, blocks invalid code, accepts valid code
    const studentOrgList = await apiRequest('GET', '/api/organizations', { userId: 8 });
    assert.equal(studentOrgList.status, 200);
    const org3ForStudent = studentOrgList.body.find((o) => o.id === 3);
    assert.equal(org3ForStudent.private_access_code, null);
    assert.equal(org3ForStudent.has_private_access_code, true);

    const adminOrgList = await apiRequest('GET', '/api/organizations', { userId: 1 });
    const org3ForAdmin = adminOrgList.body.find((o) => o.id === 3);
    assert.equal(org3ForAdmin.private_access_code, 'CYBER-2026');

    const badCodeRes = await apiRequest('POST', '/api/members/applications', {
      userId: 8,
      body: { organization_id: 3, access_code: 'WRONG-CODE' },
    });
    assert.equal(badCodeRes.status, 403);

    const goodCodeRes = await apiRequest('POST', '/api/members/applications', {
      userId: 8,
      body: { organization_id: 3, access_code: 'CYBER-2026', message: 'Have access code' },
    });
    assert.equal(goodCodeRes.status, 201);
    assert.equal(goodCodeRes.body.application_type, 'MEMBER');

    // 5. PRIVATE (ELIGIBLE_ONLY) — newly edited org requires CCS (college 1) Year >= 2
    const ineligibleRes = await apiRequest('POST', '/api/members/applications', {
      userId: 9, // COE Year 1
      body: { organization_id: createOrgRes.body.id, message: 'COE applicant' },
    });
    assert.equal(ineligibleRes.status, 403);

    const eligibleRes = await apiRequest('POST', '/api/members/applications', {
      userId: 8, // CCS Year 3
      body: { organization_id: createOrgRes.body.id, message: 'Eligible CCS applicant' },
    });
    assert.equal(eligibleRes.status, 201);

    // 6. OFFICER_ONLY — Org 4 blocks regular member applications, accepts officer applications, promotes role on approval & reverts on demotion
    const officerOnlyMemberBlocked = await apiRequest('POST', '/api/members/applications', {
      userId: 8,
      body: { organization_id: 4, application_type: 'MEMBER', message: 'Regular member attempt' },
    });
    assert.equal(officerOnlyMemberBlocked.status, 403);

    const officerApplyOk = await apiRequest('POST', '/api/members/applications', {
      userId: 8,
      body: { organization_id: 4, application_type: 'OFFICER', desired_position: 'SECRETARY', message: 'Applying for Secretary' },
    });
    assert.equal(officerApplyOk.status, 201);
    assert.equal(officerApplyOk.body.application_type, 'OFFICER');
    assert.equal(officerApplyOk.body.desired_position, 'SECRETARY');

    // Org 4 President approves officer application -> student promoted to OFFICER
    const officerApproveOk = await apiRequest('PUT', `/api/members/applications/${officerApplyOk.body.id}/review`, {
      userId: 10,
      body: { status: 'APPROVED', position: 'SECRETARY' },
    });
    assert.equal(officerApproveOk.status, 200);
    assert.equal(officerApproveOk.body.member.position, 'SECRETARY');
    assert.equal(state.users.find((u) => u.id === 8).role, 'OFFICER');

    const promotedMe = await apiRequest('GET', '/api/users/me', { userId: 8 });
    assert.ok(promotedMe.body.roles.includes('OFFICER'));
    assert.equal(promotedMe.body.organizationRoles.length, 1);
    assert.equal(promotedMe.body.organizationRoles[0].position, 'SECRETARY');

    // Demoting the officer to MEMBER reverts users.role back to STUDENT
    const demoteRes = await apiRequest('PUT', `/api/members/${officerApproveOk.body.member.id}/position`, {
      userId: 10,
      body: { position: 'MEMBER', action_type: 'DEMOTE' },
    });
    assert.equal(demoteRes.status, 200);
    assert.equal(state.users.find((u) => u.id === 8).role, 'STUDENT');
  });

  it('synchronizes frontend RBAC helpers, Officer Navigation Bar filtering, route guards, and org type eligibility checks', async () => {
    const permsMod = await import(pathToFileURL(path.resolve(__dirname, '../../src/data/officerPermissions.js')).href);
    const navMod = await import(pathToFileURL(path.resolve(__dirname, '../../src/data/navigation.js')).href);
    const orgTypesMod = await import(pathToFileURL(path.resolve(__dirname, '../../src/data/organizationTypes.js')).href);

    const { getOfficerPermissions, getAdviserPermissions, getAuthorizedOfficerPages, canAccessOfficerRoute } = permsMod;
    const { officerPages } = navMod;
    const { checkStudentPrivateEligibility } = orgTypesMod;

    // 1. Treasurer default navigation omits restricted pages (members, membership-requests, announcements, settings)
    const treasurerUser = {
      id: 7,
      role: 'OFFICER',
      roles: ['OFFICER'],
      organizationId: 1,
      position: 'TREASURER',
      organizationRoles: [{ organizationId: 1, position: 'TREASURER', status: 'ACTIVE' }],
    };
    const treasPerms = getOfficerPermissions(treasurerUser, 1, [], {});
    const treasNavPaths = getAuthorizedOfficerPages(treasPerms, officerPages).map((p) => p.to);
    assert.ok(treasNavPaths.includes('/officer/dashboard'));
    assert.ok(treasNavPaths.includes('/officer/events'));
    assert.ok(treasNavPaths.includes('/officer/documents'));
    assert.equal(treasNavPaths.includes('/officer/members'), false);
    assert.equal(treasNavPaths.includes('/officer/membership-requests'), false);
    assert.equal(treasNavPaths.includes('/officer/announcements'), false);
    assert.equal(treasNavPaths.includes('/officer/settings'), false);
    assert.equal(canAccessOfficerRoute(treasPerms, 'settings'), false);

    // 2. When RBAC grants Presidential authority to Treasurer, nav items & route access unlock immediately
    const liveRbac = {
      '1': {
        organizationId: 1,
        roles: [
          {
            roleCode: 'TREASURER',
            presidentialGrant: true,
            effectivePermissions: {
              ...treasPerms.can,
              manageOfficerHierarchy: true,
              editOrgProfile: true,
              editOrgContact: true,
              manageOrgSettings: true,
              reviewApplications: true,
              manageAnnouncements: true,
              draftEvents: true,
              submitEvents: true,
            },
          },
          {
            roleCode: 'ADVISER',
            presidentialGrant: false,
            effectivePermissions: {
              reviewEvents: false,
              reviewDocuments: true,
              reviewApplications: false,
              manageOfficerHierarchy: false,
            },
          },
        ],
      },
    };
    const delegatedPerms = getOfficerPermissions(treasurerUser, 1, [], liveRbac);
    assert.equal(delegatedPerms.presidentialGrant, true);
    assert.equal(canAccessOfficerRoute(delegatedPerms, 'members'), true);
    assert.equal(canAccessOfficerRoute(delegatedPerms, 'membership-requests'), true);
    assert.equal(canAccessOfficerRoute(delegatedPerms, 'announcements'), true);
    assert.equal(canAccessOfficerRoute(delegatedPerms, 'settings'), true);
    const delegatedNavPaths = getAuthorizedOfficerPages(delegatedPerms, officerPages).map((p) => p.to);
    assert.ok(delegatedNavPaths.includes('/officer/members'));
    assert.ok(delegatedNavPaths.includes('/officer/membership-requests'));
    assert.ok(delegatedNavPaths.includes('/officer/settings'));

    // 3. Adviser RBAC helper reflects revoked reviewEvents / reviewApplications
    const advUser = { id: 2, role: 'ADVISER', roles: ['ADVISER'], adviserOrganizations: [{ id: 1 }] };
    const advPerms = getAdviserPermissions(advUser, 1, liveRbac);
    assert.equal(advPerms.can.reviewEvents, false);
    assert.equal(advPerms.can.reviewDocuments, true);
    assert.equal(advPerms.can.reviewApplications, false);
    assert.equal(advPerms.can.manageOfficerHierarchy, false);

    // 4. Private eligibility helper checks college and year bounds
    const privateEligibleOrg = {
      membershipType: 'PRIVATE',
      privateAccessMode: 'ELIGIBLE_ONLY',
      scope: 'COLLEGE',
      collegeId: 1,
      minYearLevel: 2,
      maxYearLevel: 4,
    };
    assert.equal(
      checkStudentPrivateEligibility({ collegeId: 2, yearLevel: 3 }, privateEligibleOrg).eligible,
      false
    );
    assert.equal(
      checkStudentPrivateEligibility({ collegeId: 1, yearLevel: 1 }, privateEligibleOrg).eligible,
      false
    );
    assert.equal(
      checkStudentPrivateEligibility({ collegeId: 1, yearLevel: 3 }, privateEligibleOrg).eligible,
      true
    );
  });
});
