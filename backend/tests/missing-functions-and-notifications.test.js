/**
 * Automated Verification Tests for Restored Missing Functions, Notification System,
 * and UI/Layout/Dropdown/Mobile Consistencies.
 *
 * Runs with Node's built-in test runner (`node --test backend/tests/missing-functions-and-notifications.test.js`).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');

const db = require('../db');
const { signSessionToken, attachAuth } = require('../auth');
const backendOfficerPermissions = require('../officerPermissions');
const { notifyAdmins } = require('../notificationsHelper');

const state = {
  nextNotifId: 100,
  users: [],
  students: [],
  advisers: [],
  organizations: [],
  organization_members: [],
  organization_requests: [],
  organization_role_permissions: [],
  events: [],
  documents: [],
  announcements: [],
  event_registrations: [],
  notifications: [],
  audit_logs: [],
};

function resetState() {
  state.nextNotifId = 100;
  state.users = [
    { id: 1, email: 'admin@wmsu.edu.ph', first_name: 'Elena', last_name: 'Reyes', role: 'ADMIN', status: 'ACTIVE' },
    { id: 2, email: 'coord@wmsu.edu.ph', first_name: 'Marco', last_name: 'Cruz', role: 'ADVISER', status: 'ACTIVE' },
    { id: 3, email: 'officer@wmsu.edu.ph', first_name: 'Juan', last_name: 'Dela Cruz', role: 'OFFICER', status: 'ACTIVE' },
    { id: 4, email: 'student.a@wmsu.edu.ph', first_name: 'Maria', last_name: 'Santos', role: 'STUDENT', status: 'ACTIVE' },
    { id: 5, email: 'student.b@wmsu.edu.ph', first_name: 'Pedro', last_name: 'Lim', role: 'STUDENT', status: 'ACTIVE' },
  ];
  state.advisers = [
    { id: 10, user_id: 2, is_coordinator: true, college_id: 1 },
  ];
  // Intentionally include ID overlap (students.id = 4 belongs to user 5 while user 4 has students.id = 40) to test COR collision fix
  state.students = [
    { id: 30, user_id: 3, student_number: '202400003', program_id: 1, year_level: 3, cor_file_name: 'off.png', cor_file_data: 'data:image/png;base64,OFF' },
    { id: 40, user_id: 4, student_number: '202400004', program_id: 1, year_level: 2, cor_file_name: 'student4.png', cor_file_data: 'data:image/png;base64,STU4' },
    { id: 4, user_id: 5, student_number: '202400005', program_id: 1, year_level: 1, cor_file_name: 'student5.png', cor_file_data: 'data:image/png;base64,STU5' },
  ];
  state.organizations = [
    { id: 1, name: 'WMSU Tech Society', acronym: 'WTS', status: 'ACTIVE' },
    { id: 2, name: 'WMSU Arts Guild', acronym: 'WAG', status: 'ACTIVE' },
  ];
  state.organization_members = [
    { id: 1, organization_id: 1, student_id: 30, position: 'PRESIDENT', status: 'ACTIVE', committee: 'Executive Committee' },
  ];
  state.organization_requests = [
    { id: 501, organization_id: 1, request_type: 'DEACTIVATION', requested_by: 3, reason: 'Temporary pause', status: 'PENDING', created_at: new Date().toISOString() },
    { id: 502, organization_id: 2, request_type: 'DEACTIVATION', requested_by: 1, reason: 'Other org pause', status: 'PENDING', created_at: new Date().toISOString() },
  ];
  state.organization_role_permissions = [];
  state.events = [
    {
      id: 20,
      organization_id: 1,
      title: 'Published Campus Event',
      status: 'PUBLISHED',
      start_date: '2026-12-20T09:00:00Z',
      approved_at: '2026-12-01T08:00:00Z',
      created_at: '2026-11-30T08:00:00Z',
      updated_at: '2026-12-01T08:00:00Z',
      created_by: 3,
    },
    {
      id: 21,
      organization_id: 1,
      title: 'Unpublished Endorsed Proposal',
      status: 'APPROVED',
      start_date: '2026-12-22T09:00:00Z',
      approved_at: '2026-12-02T08:00:00Z',
      created_at: '2026-12-01T08:00:00Z',
      updated_at: '2026-12-02T08:00:00Z',
      created_by: 3,
    },
    {
      id: 22,
      organization_id: 1,
      title: 'Draft Proposal Deletable',
      status: 'DRAFT',
      start_date: '2026-12-25T09:00:00Z',
      created_at: '2026-12-03T08:00:00Z',
      updated_at: '2026-12-03T08:00:00Z',
      created_by: 3,
    },
  ];
  state.documents = [
    {
      id: 70,
      organization_id: 1,
      uploaded_by: 3,
      title: 'Annual Financial Plan',
      doc_type: 'FINANCIAL',
      status: 'PENDING',
      review_remarks: null,
      reviewed_by: null,
      reviewed_at: null,
      created_at: new Date().toISOString(),
    },
  ];
  state.announcements = [
    {
      id: 80,
      organization_id: 1,
      title: 'General Assembly Notice',
      content: 'Join us this Friday at the gymnasium for our semester assembly.',
      status: 'PUBLISHED',
      published_at: '2026-12-05T10:00:00Z',
    },
  ];
  state.event_registrations = [
    {
      id: 901,
      event_id: 20,
      student_id: 40,
      qr_code: 'UNIDOS-EVT20-STU40',
      status: 'REGISTERED',
      registered_at: '2026-12-06T09:00:00Z',
    },
  ];
  state.notifications = [
    {
      id: 1,
      user_id: 4,
      type: 'MEMBERSHIP',
      title: 'Welcome to UNIDOS',
      message: 'Your student account is active.',
      read_at: null,
      created_at: '2026-12-04T09:00:00Z',
    },
    {
      id: 2,
      user_id: 3,
      type: 'APPROVAL',
      title: 'Officer-only notice',
      message: 'Private officer update.',
      read_at: null,
      created_at: '2026-12-04T09:30:00Z',
    },
  ];
  state.audit_logs = [];
}

function mockQuery(sql, params = []) {
  const text = String(sql).replace(/\s+/g, ' ').trim();

  // Audit logs
  if (text.startsWith('INSERT INTO audit_logs')) {
    state.audit_logs.push({ params });
    return Promise.resolve({ rows: [{ id: 1 }] });
  }

  // Auth actor lookup (loadAuthenticatedActor & resolveActorContext)
  if (text.includes('FROM users u LEFT JOIN advisers a') && text.includes('WHERE u.id = $1')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    if (!u) return Promise.resolve({ rows: [] });
    const adv = state.advisers.find((a) => a.user_id === u.id);
    const stu = state.students.find((s) => s.user_id === u.id);
    return Promise.resolve({
      rows: [
        {
          id: u.id,
          email: u.email,
          role: u.role,
          status: u.status,
          adviser_id: adv?.id || null,
          is_coordinator: Boolean(adv?.is_coordinator),
          student_id: stu?.id || null,
        },
      ],
    });
  }

  // notifyAdmins query (Admins + Coordinators)
  if (text.includes('SELECT DISTINCT u.id FROM users u LEFT JOIN advisers a')) {
    const rows = state.users
      .filter((u) => {
        if (u.status !== 'ACTIVE') return false;
        if (u.role === 'ADMIN') return true;
        return state.advisers.some((a) => a.user_id === u.id && a.is_coordinator);
      })
      .map((u) => ({ id: u.id }));
    return Promise.resolve({ rows });
  }

  // Officer membership / RBAC queries
  if (text.includes('FROM organization_members') && text.includes('WHERE student_id = $1 AND organization_id = $2')) {
    const m = state.organization_members.find(
      (x) => x.student_id === Number(params[0]) && x.organization_id === Number(params[1]) && x.status === 'ACTIVE'
    );
    return Promise.resolve({ rows: m ? [m] : [] });
  }
  if (text.includes('FROM organization_advisers') || text.includes('FROM organization_role_permissions')) {
    return Promise.resolve({ rows: [] });
  }

  // syncUserNotifications queries
  if (text.includes('SELECT u.id, u.role, s.id AS student_record_id')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    if (!u) return Promise.resolve({ rows: [] });
    const stu = state.students.find((s) => s.user_id === u.id);
    return Promise.resolve({
      rows: [{ id: u.id, role: u.role, student_record_id: stu?.id || null, student_college_id: 1, adviser_college_id: 1 }],
    });
  }
  if (text.includes('FROM announcements a JOIN organizations o')) {
    const rows = state.announcements
      .filter((a) => a.published_at && (a.status || 'PUBLISHED') === 'PUBLISHED')
      .map((a) => ({
        ...a,
        org_name: state.organizations.find((o) => o.id === a.organization_id)?.name || 'Org',
      }));
    return Promise.resolve({ rows });
  }
  if (text.includes('FROM events e JOIN organizations o') && text.includes("WHERE e.status = 'PUBLISHED'")) {
    const rows = state.events
      .filter((e) => e.status === 'PUBLISHED')
      .map((e) => ({
        ...e,
        org_name: state.organizations.find((o) => o.id === e.organization_id)?.name || 'Org',
      }));
    return Promise.resolve({ rows });
  }

  // Notifications CRUD
  if (text.startsWith('SELECT id FROM notifications WHERE user_id = $1 AND type = $2 AND LOWER(title) = LOWER($3)')) {
    const uid = Number(params[0]);
    const type = String(params[1]);
    const title = String(params[2]).toLowerCase();
    const match = state.notifications.find(
      (n) => n.user_id === uid && n.type === type && String(n.title).toLowerCase() === title
    );
    return Promise.resolve({ rows: match ? [{ id: match.id }] : [] });
  }
  if (text.startsWith('INSERT INTO notifications')) {
    const has4Params = params.length >= 4 && !text.includes("VALUES ($1, 'ANNOUNCEMENT'") && !text.includes("VALUES ($1, 'EVENT'");
    let row;
    if (text.includes("VALUES ($1, 'ANNOUNCEMENT'")) {
      row = {
        id: state.nextNotifId++,
        user_id: Number(params[0]),
        type: 'ANNOUNCEMENT',
        title: params[1],
        message: params[2],
        read_at: null,
        created_at: params[3] || new Date().toISOString(),
      };
    } else if (text.includes("VALUES ($1, 'EVENT'")) {
      row = {
        id: state.nextNotifId++,
        user_id: Number(params[0]),
        type: 'EVENT',
        title: params[1],
        message: params[2],
        read_at: null,
        created_at: params[3] || new Date().toISOString(),
      };
    } else if (has4Params) {
      row = {
        id: state.nextNotifId++,
        user_id: Number(params[0]),
        type: params[1],
        title: params[2],
        message: params[3],
        read_at: null,
        created_at: new Date().toISOString(),
      };
    } else {
      row = {
        id: state.nextNotifId++,
        user_id: Number(params[0]),
        type: 'SYSTEM',
        title: params[1],
        message: params[2],
        read_at: null,
        created_at: new Date().toISOString(),
      };
    }
    state.notifications.push(row);
    return Promise.resolve({ rows: [{ ...row }] });
  }
  if (text.includes('FROM notifications n LEFT JOIN users u')) {
    let rows = [...state.notifications];
    if (text.includes('AND n.user_id = $1')) {
      rows = rows.filter((n) => n.user_id === Number(params[0]));
    }
    if (text.includes('AND n.read_at IS NULL')) {
      rows = rows.filter((n) => !n.read_at);
    }
    rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return Promise.resolve({ rows });
  }
  if (text.startsWith('UPDATE notifications SET read_at = now() WHERE id = $1')) {
    const id = Number(params[0]);
    const uid = params.length > 1 ? Number(params[1]) : null;
    const n = state.notifications.find((x) => x.id === id && (!uid || x.user_id === uid));
    if (!n) return Promise.resolve({ rows: [] });
    n.read_at = new Date().toISOString();
    return Promise.resolve({ rows: [{ ...n }] });
  }
  if (text.startsWith('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL')) {
    const uid = Number(params[0]);
    const updated = [];
    for (const n of state.notifications) {
      if (n.user_id === uid && !n.read_at) {
        n.read_at = new Date().toISOString();
        updated.push({ id: n.id });
      }
    }
    return Promise.resolve({ rows: updated, rowCount: updated.length });
  }
  if (text.startsWith('DELETE FROM notifications WHERE id = $1')) {
    const id = Number(params[0]);
    const uid = params.length > 1 ? Number(params[1]) : null;
    const idx = state.notifications.findIndex((x) => x.id === id && (!uid || x.user_id === uid));
    if (idx < 0) return Promise.resolve({ rows: [] });
    const [removed] = state.notifications.splice(idx, 1);
    return Promise.resolve({ rows: [removed] });
  }

  // Documents review queries
  if (text === 'SELECT organization_id, review_remarks FROM documents WHERE id = $1') {
    const d = state.documents.find((x) => x.id === Number(params[0]));
    return Promise.resolve({ rows: d ? [{ organization_id: d.organization_id, review_remarks: d.review_remarks }] : [] });
  }
  if (text.startsWith('UPDATE documents SET status = $2')) {
    const d = state.documents.find((x) => x.id === Number(params[0]));
    if (!d) return Promise.resolve({ rows: [] });
    d.status = params[1];
    d.reviewed_by = params[2];
    d.review_remarks = params[3];
    d.reviewed_at = new Date().toISOString();
    return Promise.resolve({ rows: [{ id: d.id }] });
  }
  if (text.includes('FROM documents d') && text.includes('WHERE d.id = $1')) {
    const d = state.documents.find((x) => x.id === Number(params[0]));
    return Promise.resolve({ rows: d ? [{ ...d }] : [] });
  }

  // Organization requests scoped query
  if (text.includes('FROM organization_requests r JOIN organizations o')) {
    let rows = [...state.organization_requests];
    if (text.includes('SELECT om.organization_id FROM organization_members om')) {
      const uid = Number(params[0]);
      const stu = state.students.find((s) => s.user_id === uid);
      const allowedOrgIds = new Set(
        state.organization_members
          .filter((m) => m.student_id === stu?.id && m.status === 'ACTIVE' && m.position !== 'MEMBER')
          .map((m) => m.organization_id)
      );
      rows = rows.filter((r) => allowedOrgIds.has(r.organization_id));
      if (params[1] && text.includes('r.organization_id = $2')) {
        rows = rows.filter((r) => r.organization_id === Number(params[1]));
      }
    } else if (params[0] && text.includes('r.organization_id = $1')) {
      rows = rows.filter((r) => r.organization_id === Number(params[0]));
    }
    return Promise.resolve({ rows });
  }

  // Events DELETE queries
  if (text === 'SELECT title, organization_id, status, created_by FROM events WHERE id = $1') {
    const ev = state.events.find((e) => e.id === Number(params[0]));
    return Promise.resolve({ rows: ev ? [{ title: ev.title, organization_id: ev.organization_id, status: ev.status, created_by: ev.created_by }] : [] });
  }
  if (text === 'DELETE FROM events WHERE id = $1') {
    const idx = state.events.findIndex((e) => e.id === Number(params[0]));
    if (idx >= 0) state.events.splice(idx, 1);
    return Promise.resolve({ rows: [] });
  }

  // Guest registration lookup query
  if (text.includes('FROM event_registrations er') && text.includes('lower(er.qr_code) = lower($2)')) {
    const evId = Number(params[0]);
    const qr = String(params[1]).toLowerCase();
    const reg = state.event_registrations.find(
      (r) => r.event_id === evId && r.qr_code.toLowerCase() === qr && r.status !== 'CANCELLED'
    );
    if (!reg) return Promise.resolve({ rows: [] });
    const stu = state.students.find((s) => s.id === reg.student_id) || {};
    const u = state.users.find((x) => x.id === stu.user_id) || {};
    return Promise.resolve({
      rows: [
        {
          ...reg,
          qr_code_value: reg.qr_code,
          student_number: stu.student_number,
          student_name: `${u.last_name}, ${u.first_name}`,
          program_name: 'BS in Computer Science',
        },
      ],
    });
  }

  // COR collision lookup query (GET /api/users/:id/cor)
  if (text.includes('SELECT s.id AS student_id, u.id AS user_id, s.cor_file_name, s.cor_file_data FROM users u JOIN students s')) {
    const target = Number(params[0]);
    const matches = state.students
      .map((s) => ({
        student_id: s.id,
        user_id: s.user_id,
        cor_file_name: s.cor_file_name,
        cor_file_data: s.cor_file_data,
      }))
      .filter((r) => r.user_id === target || r.student_id === target)
      .sort((a, b) => (a.user_id === target ? 0 : 1) - (b.user_id === target ? 0 : 1));
    return Promise.resolve({ rows: matches.slice(0, 1) });
  }

  // Academic student lookup (GET /api/academic/students/:id)
  if (text.includes('FROM students s JOIN users u') && text.includes('WHERE s.id = $1 OR s.user_id = $1')) {
    const target = Number(params[0]);
    const matches = state.students
      .filter((s) => s.id === target || s.user_id === target)
      .sort((a, b) => (a.id === target ? 0 : 1) - (b.id === target ? 0 : 1));
    if (matches.length === 0) return Promise.resolve({ rows: [] });
    const s = matches[0];
    const u = state.users.find((x) => x.id === s.user_id) || {};
    return Promise.resolve({
      rows: [{ id: s.id, user_id: s.user_id, student_number: s.student_number, email: u.email, first_name: u.first_name, last_name: u.last_name }],
    });
  }

  return Promise.resolve({ rows: [] });
}

function authHeader(userId, role = 'ADMIN') {
  const token = signSessionToken({ userId, role });
  return { Authorization: `Bearer ${token}` };
}

async function apiJson(baseUrl, method, urlPath, body, headers = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test.describe('Restored Missing Functions, Notification System & UI/UX Consistencies', () => {
  let server;
  let baseUrl;
  const originalQuery = db.query;

  test.before(async () => {
    db.query = mockQuery;
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use(attachAuth);
    app.use('/api/notifications', require('../routes/notifications'));
    app.use('/api/documents', require('../routes/documents'));
    app.use('/api/organizations', require('../routes/organizations'));
    app.use('/api/events', require('../routes/events'));
    app.use('/api/attendance', require('../routes/attendance'));
    app.use('/api/users', require('../routes/users'));
    app.use('/api/academic', require('../routes/academic'));

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  test.after(async () => {
    db.query = originalQuery;
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  test.beforeEach(() => {
    resetState();
  });

  test('notification system delivers to Admins & Coordinators, syncs only PUBLISHED events, supports mark-read & non-resurrecting dismiss', async () => {
    // 1. notifyAdmins notifies BOTH Admin (#1) and Coordinator (#2)
    const sent = await notifyAdmins({
      type: 'STUDENT_COR_REGISTRATION',
      title: 'Pending Student COR Review: Santos, Maria',
      message: 'Please review COR.',
    });
    assert.equal(sent.length, 2);
    assert.deepEqual(sent.map((n) => n.user_id).sort(), [1, 2]);

    // 2. Admin GET /api/notifications without ?user_id defaults strictly to Admin (#1), never leaking user #3's private notice
    const adminNotifs = await apiJson(baseUrl, 'GET', '/api/notifications', undefined, authHeader(1, 'ADMIN'));
    assert.equal(adminNotifs.status, 200);
    assert.equal(adminNotifs.data.every((n) => n.user_id === 1), true);

    // 3. Student GET /api/notifications syncs PUBLISHED event (#20) and PUBLISHED announcement (#80), NOT un-published APPROVED event (#21)
    const studentNotifs = await apiJson(baseUrl, 'GET', '/api/notifications?user_id=4', undefined, authHeader(4, 'STUDENT'));
    assert.equal(studentNotifs.status, 200);
    const titles = studentNotifs.data.map((n) => n.title);
    assert.ok(titles.includes('New Event: Published Campus Event'), 'Should sync PUBLISHED event');
    assert.ok(titles.includes('New Announcement: General Assembly Notice'), 'Should sync PUBLISHED announcement');
    assert.equal(titles.includes('New Event: Unpublished Endorsed Proposal'), false, 'Must NOT sync un-published APPROVED event');

    // 4. Mark single notification read + mark all read
    const targetNotif = studentNotifs.data.find((n) => n.title === 'Welcome to UNIDOS');
    const markOne = await apiJson(baseUrl, 'PUT', `/api/notifications/${targetNotif.id}/read`, {}, authHeader(4, 'STUDENT'));
    assert.equal(markOne.status, 200);
    assert.ok(markOne.data.read_at);

    const markAll = await apiJson(baseUrl, 'PUT', '/api/notifications/user/4/read-all', {}, authHeader(4, 'STUDENT'));
    assert.equal(markAll.status, 200);
    assert.ok(markAll.data.updated_count >= 1);

    // 5. Dismissing a synced notification prevents syncUserNotifications from re-inserting it on next fetch
    const eventNotif = studentNotifs.data.find((n) => n.title === 'New Event: Published Campus Event');
    const delRes = await apiJson(baseUrl, 'DELETE', `/api/notifications/${eventNotif.id}`, undefined, authHeader(4, 'STUDENT'));
    assert.equal(delRes.status, 200);
    assert.equal(delRes.data.deleted, true);

    const afterDismiss = await apiJson(baseUrl, 'GET', '/api/notifications?user_id=4', undefined, authHeader(4, 'STUDENT'));
    assert.equal(afterDismiss.status, 200);
    assert.equal(
      afterDismiss.data.some((n) => n.title === 'New Event: Published Campus Event'),
      false,
      'Dismissed notification must not resurrect on subsequent fetches'
    );
  });

  test('restores document RETURNED status, officer org requests scoping, published event delete protection, guest Event Pass lookup & COR ID disambiguation', async () => {
    // 1. Returning a document for revision saves REJECTED (never resets to PENDING)
    const docReturn = await apiJson(
      baseUrl,
      'PUT',
      '/api/documents/70/review',
      { status: 'RETURNED', review_remarks: 'Attach signed budget breakdown.' },
      authHeader(1, 'ADMIN')
    );
    assert.equal(docReturn.status, 200);
    assert.equal(docReturn.data.status, 'REJECTED');

    // 2. Officer can fetch their own org's deactivation requests (org #1) but never org #2's
    const officerReqs = await apiJson(baseUrl, 'GET', '/api/organizations/requests', undefined, authHeader(3, 'OFFICER'));
    assert.equal(officerReqs.status, 200);
    assert.equal(officerReqs.data.length, 1);
    assert.equal(officerReqs.data[0].organization_id, 1);

    // 3. Officer cannot delete PUBLISHED event (#20), but can delete DRAFT event (#22)
    const delPublished = await apiJson(baseUrl, 'DELETE', '/api/events/20', undefined, authHeader(3, 'OFFICER'));
    assert.equal(delPublished.status, 400);
    assert.match(delPublished.data.error, /Cannot delete/i);

    const delDraft = await apiJson(baseUrl, 'DELETE', '/api/events/22', undefined, authHeader(3, 'OFFICER'));
    assert.equal(delDraft.status, 200);
    assert.equal(delDraft.data.deleted, true);

    // 4. Guest Event Pass lookup works with scoped event_id + qr_code
    const guestPass = await apiJson(
      baseUrl,
      'GET',
      '/api/attendance/registrations/lookup?event_id=20&qr_code=UNIDOS-EVT20-STU40'
    );
    assert.equal(guestPass.status, 200);
    assert.equal(guestPass.data.student_number, '202400004');
    assert.equal(guestPass.data.qr_code_value, 'UNIDOS-EVT20-STU40');

    // 5. GET /api/users/4/cor prioritizes user_id = 4 (student4.png) over colliding students.id = 4 (student5.png)
    const corRes = await apiJson(baseUrl, 'GET', '/api/users/4/cor', undefined, authHeader(4, 'STUDENT'));
    assert.equal(corRes.status, 200);
    assert.equal(corRes.data.user_id, 4);
    assert.equal(corRes.data.cor_file_name, 'student4.png');

    // 6. GET /api/academic/students/40 blocks another student (#5 -> 403) and allows owner (#4 -> 200)
    const forbiddenStu = await apiJson(baseUrl, 'GET', '/api/academic/students/40', undefined, authHeader(5, 'STUDENT'));
    assert.equal(forbiddenStu.status, 403);
    const ownStu = await apiJson(baseUrl, 'GET', '/api/academic/students/40', undefined, authHeader(4, 'STUDENT'));
    assert.equal(ownStu.status, 200);
    assert.equal(ownStu.data.student_number, '202400004');
  });

  test('verifies frontend RBAC parity, student notification wiring, dropdown arrow CSS, layout consistency & mobile touch rules', async () => {
    const rootDir = path.resolve(__dirname, '../..');
    const fePerms = await import(pathToFileURL(path.join(rootDir, 'src/data/officerPermissions.js')).href);
    const feEvents = await import(pathToFileURL(path.join(rootDir, 'src/data/studentEvents.js')).href);

    // 1. Frontend & backend PRESIDENT_LOCKED_PERMISSIONS match 1-to-1
    assert.deepEqual(
      [...fePerms.PRESIDENT_LOCKED_PERMISSIONS].sort(),
      [...backendOfficerPermissions.PRESIDENT_LOCKED_PERMISSIONS].sort()
    );

    // 2. officerEventToStudentEvent preserves explicit registrationDeadline
    const mapped = feEvents.officerEventToStudentEvent({
      id: 1,
      title: 'Hackathon',
      date: '2026-12-20',
      registrationDeadline: '2026-12-15',
      status: 'PUBLISHED',
    });
    assert.equal(mapped.registrationDeadline, '2026-12-15');

    // 3. PortalLayout reads studentNotifications, PortalDataContext reads rbacPayload.byOrganization & data.count
    const portalLayout = fs.readFileSync(path.join(rootDir, 'src/components/layout/PortalLayout.jsx'), 'utf8');
    assert.ok(portalLayout.includes('sharedPortalData.studentNotifications'));

    const portalContext = fs.readFileSync(path.join(rootDir, 'src/context/PortalDataContext.jsx'), 'utf8');
    assert.ok(portalContext.includes('rbacPayload.byOrganization'));
    assert.ok(portalContext.includes('data.count ?? data.createdCount'));

    // 4. Design system fixes: no .campus-events-grid typo, universal select chevron, .admin-month-dropdown suppression, mobile 44px targets
    const css = fs.readFileSync(path.join(rootDir, 'src/design-system.css'), 'utf8');
    assert.equal(css.includes('.campus-events-grid'), false, 'Stale .campus-events-grid typo must be removed');
    assert.ok(css.includes('.admin-month-dropdown:open'), 'MonthIntervalDropdown must suppress base-select double chevron');
    assert.ok(css.includes('.public-directory-shell > .fb-page'), 'Public directory routes must share portal vertical rhythm');
    assert.ok(css.includes('.officer-member-table-wrap tbody td.officer-member-row-actions'), 'Mobile officer table actions must be fixed');
  });
});
