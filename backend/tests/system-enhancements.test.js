/**
 * Automated Verification Tests for System Enhancements
 * Covers:
 *  1. QR-first Event Attendance + strict one-time access + non-bypassable fallback one-time code
 *  2. Event Cover Image upload validation (backend binary header + size/min/max resolution & frontend helper parity)
 *  3. Unified User Profile display helpers across roles & portals
 *  4. Registration label ("Register") and Admin navigation cleanup verification
 *
 * Runs with Node's built-in test runner (`node --test backend/tests/system-enhancements.test.js`).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');

const db = require('../db');
const {
  MAX_EVENT_IMAGE_BYTES,
  MIN_EVENT_IMAGE_WIDTH,
  MIN_EVENT_IMAGE_HEIGHT,
  MAX_EVENT_IMAGE_WIDTH,
  MAX_EVENT_IMAGE_HEIGHT,
  parseImageDimensions,
  validateEventImagePayload,
} = require('../eventImageValidation');

// ---------------------------------------------------------------------------
// Synthetic binary image helpers (PNG / JPEG / WEBP headers) for exact tests
// ---------------------------------------------------------------------------
function makePngBuffer(width, height, extraPayloadBytes = 0) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrLen = Buffer.alloc(4);
  ihdrLen.writeUInt32BE(13, 0);
  const ihdrType = Buffer.from('IHDR', 'ascii');
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // color type RGB
  const ihdrCrc = Buffer.alloc(4);
  const filler = extraPayloadBytes > 0 ? Buffer.alloc(extraPayloadBytes, 0x41) : Buffer.alloc(0);
  const iend = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  return Buffer.concat([sig, ihdrLen, ihdrType, ihdrData, ihdrCrc, filler, iend]);
}

function makeJpegBuffer(width, height) {
  const soi = Buffer.from([0xff, 0xd8]);
  // SOF0 marker (0xFF 0xC0), length 11, precision 8, height (2B), width (2B), 1 component (3B)
  const sof0 = Buffer.alloc(13);
  sof0[0] = 0xff;
  sof0[1] = 0xc0;
  sof0.writeUInt16BE(11, 2);
  sof0[4] = 8;
  sof0.writeUInt16BE(height, 5);
  sof0.writeUInt16BE(width, 7);
  sof0[9] = 1;
  sof0[10] = 1;
  sof0[11] = 0x11;
  sof0[12] = 0;
  const eoi = Buffer.from([0xff, 0xd9]);
  return Buffer.concat([soi, sof0, eoi]);
}

function makeWebpVp8xBuffer(width, height) {
  const buf = Buffer.alloc(30, 0);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  const wMinus1 = width - 1;
  const hMinus1 = height - 1;
  buf[24] = wMinus1 & 0xff;
  buf[25] = (wMinus1 >> 8) & 0xff;
  buf[26] = (wMinus1 >> 16) & 0xff;
  buf[27] = hMinus1 & 0xff;
  buf[28] = (hMinus1 >> 8) & 0xff;
  buf[29] = (hMinus1 >> 16) & 0xff;
  return buf;
}

function toDataUrl(mime, buffer) {
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

// ---------------------------------------------------------------------------
// In-memory PostgreSQL mock for Attendance & Event Image route tests
// ---------------------------------------------------------------------------
const state = {
  nextEventId: 100,
  nextAttendanceId: 500,
  nextRegId: 700,
  users: [],
  students: [],
  organizations: [],
  memberships: [],
  organization_role_permissions: [],
  events: [],
  attendance_session_codes: [],
  attendance: [],
  event_registrations: [],
  notifications: [],
  audit_logs: [],
};

function resetState() {
  state.nextEventId = 100;
  state.nextAttendanceId = 500;
  state.nextRegId = 700;
  state.users = [
    { id: 1, email: 'admin@wmsu.edu.ph', first_name: 'Elena', last_name: 'Reyes', role: 'ADMIN', status: 'ACTIVE' },
    { id: 2, email: 'officer@wmsu.edu.ph', first_name: 'Juan', last_name: 'Dela Cruz', role: 'OFFICER', status: 'ACTIVE' },
    { id: 3, email: 'student.a@wmsu.edu.ph', first_name: 'Maria', last_name: 'Santos', role: 'STUDENT', status: 'ACTIVE' },
    { id: 4, email: 'student.b@wmsu.edu.ph', first_name: 'Carlo', last_name: 'Mendoza', role: 'STUDENT', status: 'ACTIVE' },
    { id: 5, email: 'student.c@wmsu.edu.ph', first_name: 'Liza', last_name: 'Tan', role: 'STUDENT', status: 'ACTIVE' },
  ];
  state.students = [
    { id: 20, user_id: 2, student_number: '202400002', program_id: 1, year_level: 3 },
    { id: 30, user_id: 3, student_number: '202400030', program_id: 1, year_level: 2 },
    { id: 40, user_id: 4, student_number: '202400040', program_id: 1, year_level: 2 },
    { id: 50, user_id: 5, student_number: '202400050', program_id: 1, year_level: 1 },
  ];
  state.organizations = [
    { id: 1, name: 'WMSU Tech Society', acronym: 'WTS', org_type: 'ACADEMIC', scope: 'UNIVERSITY', status: 'ACTIVE' },
  ];
  state.memberships = [
    {
      id: 1,
      organization_id: 1,
      student_id: 20,
      position: 'PRESIDENT',
      status: 'ACTIVE',
      custom_title: null,
      committee: 'Executive Committee',
    },
  ];
  state.organization_role_permissions = [];
  state.events = [
    {
      id: 10,
      organization_id: 1,
      title: 'WMSU Tech Summit 2026',
      description: 'Annual student tech conference',
      category: 'Academic',
      location: 'WMSU Gymnasium',
      start_date: new Date(Date.now() + 86400000).toISOString(),
      end_date: new Date(Date.now() + 93600000).toISOString(),
      max_participants: 200,
      target_audience: 'All WMSU Students',
      registration_deadline: null,
      budget: 15000,
      compliance_file_name: null,
      compliance_file_data: null,
      image_name: null,
      image_data: null,
      supporting_documents: [],
      created_by: 2,
      approved_by: 1,
      approved_at: new Date().toISOString(),
      status: 'PUBLISHED',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: 11,
      organization_id: 1,
      title: 'Other Campus Event',
      description: 'Second event for cross-event QR tests',
      category: 'Cultural',
      location: 'Auditorium',
      start_date: new Date(Date.now() + 86400000).toISOString(),
      end_date: new Date(Date.now() + 93600000).toISOString(),
      max_participants: 100,
      target_audience: 'All WMSU Students',
      registration_deadline: null,
      budget: 5000,
      compliance_file_name: null,
      compliance_file_data: null,
      image_name: null,
      image_data: null,
      supporting_documents: [],
      created_by: 2,
      approved_by: 1,
      approved_at: new Date().toISOString(),
      status: 'PUBLISHED',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
  state.attendance_session_codes = [];
  state.attendance = [];
  state.event_registrations = [
    { id: 701, event_id: 10, student_id: 30, qr_code: 'UNIDOS-EVT10-STU30', status: 'REGISTERED', registered_at: new Date().toISOString() },
    { id: 702, event_id: 10, student_id: 40, qr_code: 'UNIDOS-EVT10-STU40', status: 'REGISTERED', registered_at: new Date().toISOString() },
    { id: 703, event_id: 10, student_id: 50, qr_code: 'UNIDOS-EVT10-STU50', status: 'REGISTERED', registered_at: new Date().toISOString() },
  ];
  state.notifications = [];
  state.audit_logs = [];
}

function hydrateEventRow(ev) {
  const org = state.organizations.find((o) => o.id === ev.organization_id) || {};
  return {
    ...ev,
    has_compliance_file: Boolean(ev.compliance_file_data),
    has_image: Boolean(ev.image_data),
    organization_name: org.name || 'Campus Organization',
    organization_acronym: org.acronym || 'ORG',
    organization_type: org.org_type || 'ACADEMIC',
    organization_scope: org.scope || 'UNIVERSITY',
    registered_count: state.event_registrations.filter((r) => r.event_id === ev.id && r.status !== 'CANCELLED').length,
    attended_count: state.attendance.filter((a) => a.event_id === ev.id).length,
  };
}

function hydrateRegistrationRow(reg) {
  const stu = state.students.find((s) => s.id === reg.student_id) || {};
  const user = state.users.find((u) => u.id === stu.user_id) || {};
  const ev = state.events.find((e) => e.id === reg.event_id) || {};
  const att = state.attendance.find((a) => a.event_id === reg.event_id && a.student_id === reg.student_id) || null;
  return {
    ...reg,
    qr_code_value: reg.qr_code,
    event_title: ev.title,
    organization_id: ev.organization_id,
    user_id: stu.user_id,
    student_number: stu.student_number,
    first_name: user.first_name,
    last_name: user.last_name,
    student_name: `${user.last_name || ''}, ${user.first_name || ''}`,
    email: user.email,
    attendance_id: att?.id || null,
    checked_in_at: att?.checked_in_at || null,
    scanned_at: att?.scanned_at || null,
    checkin_method: att?.method || null,
  };
}

function mockQuery(sql, params = []) {
  const text = String(sql).replace(/\s+/g, ' ').trim();

  // DDL table setup
  if (text.startsWith('CREATE TABLE IF NOT EXISTS')) {
    return Promise.resolve({ rows: [] });
  }

  // Notifications & Audit logs
  if (text.startsWith('INSERT INTO notifications') || text.startsWith('INSERT INTO audit_logs')) {
    if (text.startsWith('INSERT INTO notifications')) state.notifications.push({ params });
    if (text.startsWith('INSERT INTO audit_logs')) state.audit_logs.push({ params });
    return Promise.resolve({ rows: [{ id: 1 }] });
  }

  // Actor / Officer RBAC resolution queries
  if (text.includes('FROM users u LEFT JOIN advisers a') && text.includes('WHERE u.id = $1')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    if (!u) return Promise.resolve({ rows: [] });
    const stu = state.students.find((s) => s.user_id === u.id);
    return Promise.resolve({
      rows: [
        {
          id: u.id,
          role: u.role,
          status: u.status,
          email: u.email,
          adviser_id: null,
          is_coordinator: false,
          student_id: stu?.id || null,
        },
      ],
    });
  }
  if (text.startsWith('SELECT id, role, status, first_name, last_name FROM users WHERE id = $1')) {
    const u = state.users.find((x) => x.id === Number(params[0]));
    return Promise.resolve({ rows: u ? [u] : [] });
  }
  if (text.startsWith('SELECT id FROM students WHERE user_id = $1')) {
    const s = state.students.find((x) => x.user_id === Number(params[0]));
    return Promise.resolve({ rows: s ? [{ id: s.id }] : [] });
  }
  if (text.includes('FROM organization_members') && text.includes('WHERE student_id = $1 AND organization_id = $2')) {
    const m = state.memberships.find(
      (x) => x.student_id === Number(params[0]) && x.organization_id === Number(params[1]) && x.status === 'ACTIVE'
    );
    return Promise.resolve({ rows: m ? [m] : [] });
  }
  if (text.includes('FROM organization_advisers')) {
    return Promise.resolve({ rows: [] });
  }
  if (text.includes('FROM organization_role_permissions')) {
    return Promise.resolve({ rows: [] });
  }

  // Student ID resolution queries
  if (text.startsWith('SELECT id FROM students WHERE lower(student_number) = lower($1)')) {
    const target = String(params[0] || '').toLowerCase();
    const s = state.students.find((x) => String(x.student_number || '').toLowerCase() === target);
    return Promise.resolve({ rows: s ? [{ id: s.id }] : [] });
  }
  if (text.startsWith('SELECT id FROM students WHERE id = $1 OR user_id = $1')) {
    const n = Number(params[0]);
    const s = state.students.find((x) => x.id === n) || state.students.find((x) => x.user_id === n);
    return Promise.resolve({ rows: s ? [{ id: s.id }] : [] });
  }
  if (text.startsWith('SELECT student_id FROM event_registrations WHERE lower(qr_code) = lower($1)')) {
    const target = String(params[0] || '').toLowerCase();
    const r = state.event_registrations.find((x) => String(x.qr_code || '').toLowerCase() === target);
    return Promise.resolve({ rows: r ? [{ student_id: r.student_id }] : [] });
  }
  if (text.startsWith('SELECT student_id FROM event_registrations WHERE id = $1')) {
    const r = state.event_registrations.find((x) => x.id === Number(params[0]));
    return Promise.resolve({ rows: r ? [{ student_id: r.student_id }] : [] });
  }

  // Organization exists check
  if (text === 'SELECT id FROM organizations WHERE id = $1') {
    const org = state.organizations.find((o) => o.id === Number(params[0]));
    return Promise.resolve({ rows: org ? [{ id: org.id }] : [] });
  }

  // Attendance session codes queries
  if (text.startsWith('INSERT INTO attendance_session_codes')) {
    const eventId = Number(params[0]);
    const exists = state.attendance_session_codes.find((c) => c.event_id === eventId);
    if (!exists) {
      state.attendance_session_codes.push({
        event_id: eventId,
        code: params[1],
        qr_token: params[2],
        active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
    return Promise.resolve({ rows: [] });
  }
  if (text.startsWith('SELECT event_id, code, qr_token, active, created_at, updated_at FROM attendance_session_codes WHERE event_id = $1')) {
    const row = state.attendance_session_codes.find((c) => c.event_id === Number(params[0]));
    return Promise.resolve({ rows: row ? [{ ...row }] : [] });
  }
  if (text.startsWith('UPDATE attendance_session_codes SET code = COALESCE($2, code)')) {
    const row = state.attendance_session_codes.find((c) => c.event_id === Number(params[0]));
    if (!row) return Promise.resolve({ rows: [] });
    if (params[1] !== null && params[1] !== undefined) row.code = params[1];
    if (params[2] !== null && params[2] !== undefined) row.qr_token = params[2];
    if (params[3] !== null && params[3] !== undefined) row.active = Boolean(params[3]);
    row.updated_at = new Date().toISOString();
    return Promise.resolve({ rows: [{ ...row }] });
  }
  if (text.startsWith('UPDATE attendance_session_codes SET qr_token = $2')) {
    const row = state.attendance_session_codes.find((c) => c.event_id === Number(params[0]));
    if (!row) return Promise.resolve({ rows: [] });
    row.qr_token = params[1];
    row.updated_at = new Date().toISOString();
    return Promise.resolve({ rows: [{ ...row }] });
  }

  // Attendance table queries
  if (text.startsWith('SELECT id, checked_in_at, scanned_at, method FROM attendance WHERE event_id = $1 AND student_id = $2')) {
    const row = state.attendance.find(
      (a) => a.event_id === Number(params[0]) && a.student_id === Number(params[1])
    );
    return Promise.resolve({ rows: row ? [{ ...row }] : [] });
  }
  if (text.startsWith('INSERT INTO attendance (')) {
    const eventId = Number(params[0]);
    const studentId = Number(params[1]);
    const existing = state.attendance.find((a) => a.event_id === eventId && a.student_id === studentId);
    if (existing) {
      // ON CONFLICT (event_id, student_id) DO NOTHING
      return Promise.resolve({ rows: [] });
    }
    const method = text.includes("'QR_SCAN'")
      ? 'QR_SCAN'
      : text.includes("'SELF_CHECKIN'")
        ? 'SELF_CHECKIN'
        : params[2] || 'QR_SCAN';
    const recordedBy = params.length >= 4 ? params[3] : null;
    const rec = {
      id: state.nextAttendanceId++,
      event_id: eventId,
      student_id: studentId,
      method,
      verified_by: recordedBy,
      recorded_by: recordedBy,
      scanned_at: new Date().toISOString(),
      checked_in_at: new Date().toISOString(),
    };
    state.attendance.push(rec);
    return Promise.resolve({ rows: [{ ...rec }] });
  }

  // Event registrations upsert & hydrated select
  if (text.startsWith('INSERT INTO event_registrations (')) {
    const eventId = Number(params[0]);
    const studentId = Number(params[1]);
    const qrCode = params[2];
    let reg = state.event_registrations.find((r) => r.event_id === eventId && r.student_id === studentId);
    if (reg) {
      reg.status = 'ATTENDED';
      reg.qr_code = reg.qr_code || qrCode;
    } else {
      reg = {
        id: state.nextRegId++,
        event_id: eventId,
        student_id: studentId,
        qr_code: qrCode,
        status: 'ATTENDED',
        registered_at: new Date().toISOString(),
      };
      state.event_registrations.push(reg);
    }
    return Promise.resolve({ rows: [{ id: reg.id }] });
  }
  if (text.includes('FROM event_registrations er') && text.includes('WHERE er.id = $1')) {
    const reg = state.event_registrations.find((r) => r.id === Number(params[0]));
    return Promise.resolve({ rows: reg ? [hydrateRegistrationRow(reg)] : [] });
  }

  // Events queries
  if (text === 'SELECT id FROM events WHERE id = $1' || text === 'SELECT id, organization_id FROM events WHERE id = $1') {
    const ev = state.events.find((e) => e.id === Number(params[0]));
    return Promise.resolve({ rows: ev ? [{ id: ev.id, organization_id: ev.organization_id }] : [] });
  }
  if (text === 'SELECT id, organization_id, title, status FROM events WHERE id = $1' || text === 'SELECT id, title, status FROM events WHERE id = $1') {
    const ev = state.events.find((e) => e.id === Number(params[0]));
    return Promise.resolve({ rows: ev ? [{ id: ev.id, organization_id: ev.organization_id, title: ev.title, status: ev.status }] : [] });
  }
  if (text === 'SELECT * FROM events WHERE id = $1') {
    const ev = state.events.find((e) => e.id === Number(params[0]));
    return Promise.resolve({ rows: ev ? [{ ...ev }] : [] });
  }
  if (text === 'SELECT id, title, image_name, image_data FROM events WHERE id = $1') {
    const ev = state.events.find((e) => e.id === Number(params[0]));
    return Promise.resolve({
      rows: ev ? [{ id: ev.id, title: ev.title, image_name: ev.image_name, image_data: ev.image_data }] : [],
    });
  }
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
      supporting_documents: JSON.parse(params[13] || '[]'),
      created_by: params[14],
      status: params[15],
      image_name: params[16] ?? null,
      image_data: params[17] ?? null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    state.events.push(ev);
    return Promise.resolve({ rows: [{ id }] });
  }
  if (text.startsWith('UPDATE events SET title = $2')) {
    const ev = state.events.find((e) => e.id === Number(params[0]));
    if (!ev) return Promise.resolve({ rows: [] });
    ev.title = params[1];
    ev.description = params[2];
    ev.category = params[3];
    ev.location = params[4];
    ev.start_date = params[5];
    ev.end_date = params[6];
    ev.max_participants = params[7];
    ev.target_audience = params[8];
    ev.registration_deadline = params[9];
    ev.budget = params[10];
    ev.review_remarks = params[11];
    ev.compliance_file_name = params[12];
    ev.compliance_file_data = params[13];
    ev.supporting_documents = JSON.parse(params[14] || '[]');
    ev.status = params[15];
    ev.approved_by = params[16];
    ev.approved_at = params[17];
    ev.image_name = params[18] ?? null;
    ev.image_data = params[19] ?? null;
    ev.updated_at = new Date().toISOString();
    return Promise.resolve({ rows: [{ id: ev.id }] });
  }
  if (text.includes('FROM events e') && text.includes('WHERE e.id = $1')) {
    const ev = state.events.find((e) => e.id === Number(params[0]));
    return Promise.resolve({ rows: ev ? [hydrateEventRow(ev)] : [] });
  }

  return Promise.resolve({ rows: [] });
}

async function apiJson(baseUrl, method, urlPath, body, headers = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test.describe('System Enhancements: QR Attendance, Event Images, Profile Consistency & UI Hygiene', () => {
  let server;
  let baseUrl;
  const originalQuery = db.query;

  test.before(async () => {
    db.query = mockQuery;
    const attendanceRoutes = require('../routes/attendance');
    const eventsRoutes = require('../routes/events');

    const app = express();
    app.use(express.json({ limit: '10mb' }));
    // Lightweight auth middleware matching backend/auth.js attachAuth behavior for tests
    app.use((req, _res, next) => {
      const uid = req.headers['x-test-user-id'];
      const sid = req.headers['x-test-student-id'];
      if (uid) {
        req.auth = { userId: Number(uid) };
        if (sid) {
          req.actor = {
            id: Number(uid),
            studentId: Number(sid),
          };
        }
      }
      next();
    });
    app.use('/api/attendance', attendanceRoutes);
    app.use('/api/events', eventsRoutes);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  test.after(async () => {
    db.query = originalQuery;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test.beforeEach(() => {
    resetState();
  });

  // -------------------------------------------------------------------------
  // 1. QR-First Attendance & Non-Bypassable One-Time Fallback Code
  // -------------------------------------------------------------------------
  test('enforces QR-first attendance with strict one-time access and blocks QR + fallback code bypass', async () => {
    // Regular student cannot scrape secret live attendance QR/code from officer endpoint (403)
    const studentCodeAttempt = await apiJson(
      baseUrl,
      'GET',
      '/api/attendance/event/10/code',
      undefined,
      { 'x-test-user-id': '3', 'x-test-student-id': '30' }
    );
    assert.equal(studentCodeAttempt.status, 403);

    // Authorized attendance officer retrieves live session — must include BOTH QR payload/token and fallback code
    const sessionRes = await apiJson(
      baseUrl,
      'GET',
      '/api/attendance/event/10/code',
      undefined,
      { 'x-test-user-id': '2' }
    );
    assert.equal(sessionRes.status, 200);
    assert.ok(sessionRes.data.qr_token, 'Session must include qr_token');
    assert.ok(sessionRes.data.qr_payload, 'Session must include qr_payload');
    assert.ok(sessionRes.data.code, 'Session must include fallback one-time code');
    const parsedQr = JSON.parse(sessionRes.data.qr_payload);
    assert.equal(parsedQr.type, 'UNIDOS_EVENT_ATTENDANCE_QR');
    assert.equal(parsedQr.eventId, 10);
    assert.equal(parsedQr.token, sessionRes.data.qr_token);

    // Student A checks in via PRIMARY QR scan -> 201 Created, method = QR_SCAN
    const qrCheckIn = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/verify-qr',
      { event_id: 10, qr_payload: sessionRes.data.qr_payload },
      { 'x-test-user-id': '3', 'x-test-student-id': '30' }
    );
    assert.equal(qrCheckIn.status, 201);
    assert.equal(qrCheckIn.data.ok, true);
    assert.equal(qrCheckIn.data.method, 'QR_SCAN');
    assert.equal(qrCheckIn.data.attendance.method, 'QR_SCAN');

    // Duplicate QR scan for Student A -> 409 Conflict
    const dupQr = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/verify-qr',
      { event_id: 10, qr_payload: sessionRes.data.qr_payload },
      { 'x-test-user-id': '3', 'x-test-student-id': '30' }
    );
    assert.equal(dupQr.status, 409);
    assert.equal(dupQr.data.alreadyCheckedIn, true);

    // Attempt to bypass one-time limit using fallback one-time code AFTER QR check-in -> 409 Conflict
    const bypassCode = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/verify-code',
      { event_id: 10, code: sessionRes.data.code },
      { 'x-test-user-id': '3', 'x-test-student-id': '30' }
    );
    assert.equal(bypassCode.status, 409);
    assert.equal(bypassCode.data.alreadyCheckedIn, true);
    assert.match(bypassCode.data.error, /QR scan/i);

    // Attempt officer duplicate check-in for Student A -> 409 Conflict
    const officerDup = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/check-in',
      { event_id: 10, student_number: '202400030', method: 'QR_SCAN' },
      { 'x-test-user-id': '2' }
    );
    assert.equal(officerDup.status, 409);
    assert.equal(officerDup.data.alreadyCheckedIn, true);

    // Only ONE attendance record should exist for Student A on Event 10
    assert.equal(state.attendance.filter((a) => a.event_id === 10 && a.student_id === 30).length, 1);

    // Wrong-event QR payload rejected (400)
    const otherSession = await apiJson(
      baseUrl,
      'GET',
      '/api/attendance/event/11/code',
      undefined,
      { 'x-test-user-id': '2' }
    );
    const wrongEventQr = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/verify-qr',
      { event_id: 10, qr_payload: otherSession.data.qr_payload },
      { 'x-test-user-id': '4', 'x-test-student-id': '40' }
    );
    assert.equal(wrongEventQr.status, 400);
    assert.match(wrongEventQr.data.error, /different event/i);

    // Cross-event Event Pass JSON rejected on officer check-in (400)
    const wrongPass = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/check-in',
      {
        event_id: 10,
        student_number: JSON.stringify({ type: 'UNIDOS_EVENT_PASS', eventId: 11, studentId: '202400040' }),
        method: 'QR_SCAN',
      },
      { 'x-test-user-id': '2' }
    );
    assert.equal(wrongPass.status, 400);
    assert.match(wrongPass.data.error, /different event/i);
  });

  test('retains fallback one-time code when QR fails and blocks subsequent QR or code reuse', async () => {
    const sessionRes = await apiJson(
      baseUrl,
      'GET',
      '/api/attendance/event/10/code',
      undefined,
      { 'x-test-user-id': '2' }
    );
    assert.equal(sessionRes.status, 200);

    // Student B checks in using fallback one-time code -> 200 OK
    const codeCheckIn = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/verify-code',
      { event_id: 10, code: sessionRes.data.code },
      { 'x-test-user-id': '4', 'x-test-student-id': '40' }
    );
    assert.equal(codeCheckIn.status, 200);
    assert.equal(codeCheckIn.data.ok, true);
    assert.equal(codeCheckIn.data.attendance.method, 'SELF_CHECKIN');

    // Student B tries QR scan AFTER fallback code -> 409 Conflict (cannot double-check-in)
    const qrAfterCode = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/verify-qr',
      { event_id: 10, qr_payload: sessionRes.data.qr_payload },
      { 'x-test-user-id': '4', 'x-test-student-id': '40' }
    );
    assert.equal(qrAfterCode.status, 409);
    assert.equal(qrAfterCode.data.alreadyCheckedIn, true);

    // Student B tries fallback code again -> 409 Conflict
    const dupCode = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/verify-code',
      { event_id: 10, code: sessionRes.data.code },
      { 'x-test-user-id': '4', 'x-test-student-id': '40' }
    );
    assert.equal(dupCode.status, 409);
    assert.equal(dupCode.data.alreadyCheckedIn, true);

    // Officer pauses attendance session -> blocks BOTH QR and fallback code for Student C
    const pauseRes = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/event/10/code',
      { action: 'toggle', active: false },
      { 'x-test-user-id': '2' }
    );
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.data.active, false);

    const pausedQr = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/verify-qr',
      { event_id: 10, qr_payload: sessionRes.data.qr_payload },
      { 'x-test-user-id': '5', 'x-test-student-id': '50' }
    );
    assert.equal(pausedQr.status, 400);

    const pausedCode = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/verify-code',
      { event_id: 10, code: sessionRes.data.code },
      { 'x-test-user-id': '5', 'x-test-student-id': '50' }
    );
    assert.equal(pausedCode.status, 400);

    // Officer regenerates & resumes session -> old QR rejected, new QR accepted for Student C
    const regenRes = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/event/10/code',
      { action: 'regenerate', active: true },
      { 'x-test-user-id': '2' }
    );
    assert.equal(regenRes.status, 200);
    assert.equal(regenRes.data.active, true);
    assert.notEqual(regenRes.data.qr_token, sessionRes.data.qr_token);

    const staleQr = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/verify-qr',
      { event_id: 10, qr_payload: sessionRes.data.qr_payload },
      { 'x-test-user-id': '5', 'x-test-student-id': '50' }
    );
    assert.equal(staleQr.status, 400);

    const freshQr = await apiJson(
      baseUrl,
      'POST',
      '/api/attendance/verify-qr',
      { event_id: 10, qr_payload: regenRes.data.qr_payload },
      { 'x-test-user-id': '5', 'x-test-student-id': '50' }
    );
    assert.equal(freshQr.status, 201);
    assert.equal(freshQr.data.ok, true);
  });

  // -------------------------------------------------------------------------
  // 2. Event Image Upload & Strict Size + Min/Max Resolution Validation
  // -------------------------------------------------------------------------
  test('parses PNG, JPEG, and WEBP dimensions accurately and rejects invalid size/resolution/format payloads', () => {
    // Header parser checks
    assert.deepEqual(parseImageDimensions(makePngBuffer(1280, 720)), { format: 'png', width: 1280, height: 720 });
    assert.deepEqual(parseImageDimensions(makeJpegBuffer(1920, 1080)), { format: 'jpeg', width: 1920, height: 1080 });
    assert.deepEqual(parseImageDimensions(makeWebpVp8xBuffer(800, 450)), { format: 'webp', width: 800, height: 450 });

    // Valid images pass
    const validPng = validateEventImagePayload('cover.png', toDataUrl('image/png', makePngBuffer(800, 450)));
    assert.equal(validPng.ok, true);
    assert.equal(validPng.width, 800);
    assert.equal(validPng.height, 450);

    const minBoundary = validateEventImagePayload(
      'min.jpg',
      toDataUrl('image/jpeg', makeJpegBuffer(MIN_EVENT_IMAGE_WIDTH, MIN_EVENT_IMAGE_HEIGHT))
    );
    assert.equal(minBoundary.ok, true);

    const maxBoundary = validateEventImagePayload(
      'max.webp',
      toDataUrl('image/webp', makeWebpVp8xBuffer(MAX_EVENT_IMAGE_WIDTH, MAX_EVENT_IMAGE_HEIGHT))
    );
    assert.equal(maxBoundary.ok, true);

    // Too small / pixelated image rejected
    const tooSmall = validateEventImagePayload('tiny.png', toDataUrl('image/png', makePngBuffer(200, 150)));
    assert.equal(tooSmall.ok, false);
    assert.match(tooSmall.error, /too small|pixelated/i);
    assert.match(tooSmall.error, /400×225px/);

    // Too large resolution rejected
    const tooLargeDim = validateEventImagePayload('huge.png', toDataUrl('image/png', makePngBuffer(4096, 2400)));
    assert.equal(tooLargeDim.ok, false);
    assert.match(tooLargeDim.error, /exceeds the maximum allowed resolution/i);
    assert.match(tooLargeDim.error, /3840×2160px/);

    // File size > 2 MB rejected
    const oversizedBytes = makePngBuffer(1280, 720, MAX_EVENT_IMAGE_BYTES + 1024);
    const tooHeavy = validateEventImagePayload('heavy.png', toDataUrl('image/png', oversizedBytes));
    assert.equal(tooHeavy.ok, false);
    assert.match(tooHeavy.error, /maximum allowed file size/i);

    // Spoofed/corrupt image rejected
    const spoofed = validateEventImagePayload('fake.png', toDataUrl('image/png', Buffer.from('not-an-image')));
    assert.equal(spoofed.ok, false);
    assert.match(spoofed.error, /not a valid/i);

    // MIME mismatch (JPEG bytes declared as PNG) rejected
    const mimeMismatch = validateEventImagePayload('mismatch.png', toDataUrl('image/png', makeJpegBuffer(800, 450)));
    assert.equal(mimeMismatch.ok, false);
    assert.match(mimeMismatch.error, /does not match/i);
  });

  test('enforces event image validation on POST /api/events and PUT /api/events/:id (upload, preserve, remove)', async () => {
    const startIso = new Date(Date.now() + 86400000).toISOString();
    const endIso = new Date(Date.now() + 90000000).toISOString();

    // Reject pixelated image on create
    const badSmall = await apiJson(
      baseUrl,
      'POST',
      '/api/events',
      {
        organization_id: 1,
        title: 'Pixelated Event',
        location: 'Room 101',
        start_date: startIso,
        end_date: endIso,
        status: 'DRAFT',
        image_name: 'tiny.png',
        image_data: toDataUrl('image/png', makePngBuffer(160, 90)),
      },
      { 'x-test-user-id': '2' }
    );
    assert.equal(badSmall.status, 400);
    assert.match(badSmall.data.error, /too small|pixelated/i);

    // Reject overly large resolution on create
    const badHuge = await apiJson(
      baseUrl,
      'POST',
      '/api/events',
      {
        organization_id: 1,
        title: 'Huge Event',
        location: 'Room 101',
        start_date: startIso,
        end_date: endIso,
        status: 'DRAFT',
        image_name: 'huge.png',
        image_data: toDataUrl('image/png', makePngBuffer(5000, 3000)),
      },
      { 'x-test-user-id': '2' }
    );
    assert.equal(badHuge.status, 400);
    assert.match(badHuge.data.error, /maximum allowed resolution/i);

    // Accept valid 1280x720 PNG cover image on create
    const validDataUrl = toDataUrl('image/png', makePngBuffer(1280, 720));
    const created = await apiJson(
      baseUrl,
      'POST',
      '/api/events',
      {
        organization_id: 1,
        title: 'Design Workshop 2026',
        description: 'Hands-on UI workshop',
        location: 'Innovation Lab',
        start_date: startIso,
        end_date: endIso,
        status: 'DRAFT',
        image_name: 'workshop-banner.png',
        image_data: validDataUrl,
      },
      { 'x-test-user-id': '2' }
    );
    assert.equal(created.status, 201);
    assert.equal(created.data.image_name, 'workshop-banner.png');
    assert.equal(created.data.image_data, validDataUrl);
    assert.equal(created.data.has_image, true);

    const createdId = created.data.id;

    // Fetch image endpoint
    const imgRes = await apiJson(baseUrl, 'GET', `/api/events/${createdId}/image`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.data.image_name, 'workshop-banner.png');
    assert.equal(imgRes.data.image_data, validDataUrl);

    // Metadata update without image fields preserves existing cover image
    const metaUpdate = await apiJson(
      baseUrl,
      'PUT',
      `/api/events/${createdId}`,
      {
        title: 'Design Workshop 2026 (Updated)',
        status: 'DRAFT',
      },
      { 'x-test-user-id': '2' }
    );
    assert.equal(metaUpdate.status, 200);
    assert.equal(metaUpdate.data.image_name, 'workshop-banner.png');
    assert.equal(metaUpdate.data.image_data, validDataUrl);

    // Invalid image replacement on PUT is rejected
    const badUpdate = await apiJson(
      baseUrl,
      'PUT',
      `/api/events/${createdId}`,
      {
        image_name: 'tiny-replace.png',
        image_data: toDataUrl('image/png', makePngBuffer(300, 200)),
        status: 'DRAFT',
      },
      { 'x-test-user-id': '2' }
    );
    assert.equal(badUpdate.status, 400);

    // Removing image on PUT clears stored image cleanly
    const removed = await apiJson(
      baseUrl,
      'PUT',
      `/api/events/${createdId}`,
      {
        remove_image: true,
        status: 'DRAFT',
      },
      { 'x-test-user-id': '2' }
    );
    assert.equal(removed.status, 200);
    assert.equal(removed.data.image_name, null);
    assert.equal(removed.data.image_data, null);
    assert.equal(removed.data.has_image, false);
  });

  // -------------------------------------------------------------------------
  // 3. Frontend Validators, Profile Consistency & UI Hygiene Checks
  // -------------------------------------------------------------------------
  test('matches frontend event image validation limits and standardizes profile helpers across roles', async () => {
    const rootDir = path.resolve(__dirname, '../..');
    const feImgVal = await import(pathToFileURL(path.join(rootDir, 'src/data/eventImageValidation.js')).href);
    const displayHelpers = await import(pathToFileURL(path.join(rootDir, 'src/data/displayName.js')).href);

    // Parity between frontend and backend image validation constants
    assert.equal(feImgVal.MAX_EVENT_IMAGE_BYTES, MAX_EVENT_IMAGE_BYTES);
    assert.equal(feImgVal.MIN_EVENT_IMAGE_WIDTH, MIN_EVENT_IMAGE_WIDTH);
    assert.equal(feImgVal.MIN_EVENT_IMAGE_HEIGHT, MIN_EVENT_IMAGE_HEIGHT);
    assert.equal(feImgVal.MAX_EVENT_IMAGE_WIDTH, MAX_EVENT_IMAGE_WIDTH);
    assert.equal(feImgVal.MAX_EVENT_IMAGE_HEIGHT, MAX_EVENT_IMAGE_HEIGHT);

    assert.equal(feImgVal.validateEventImageDimensions({ width: 800, height: 450, sizeBytes: 500_000 }).ok, true);
    assert.equal(feImgVal.validateEventImageDimensions({ width: 320, height: 180, sizeBytes: 50_000 }).ok, false);
    assert.equal(feImgVal.validateEventImageDimensions({ width: 4000, height: 2250, sizeBytes: 500_000 }).ok, false);
    assert.equal(feImgVal.validateEventImageDimensions({ width: 1280, height: 720, sizeBytes: MAX_EVENT_IMAGE_BYTES + 1 }).ok, false);

    // Unified profile summary & initials across Student, Officer, Adviser, and Admin
    const studentProfile = displayHelpers.getUserProfileSummary({
      firstName: 'Maria',
      lastName: 'Santos',
      role: 'STUDENT',
      studentId: '202400030',
      email: 'maria@wmsu.edu.ph',
    });
    assert.equal(studentProfile.fullName, 'Santos, Maria');
    assert.equal(studentProfile.greetingName, 'Maria');
    assert.equal(studentProfile.initials, 'MS');
    assert.equal(studentProfile.roleLabel, 'Student');

    const officerProfile = displayHelpers.getUserProfileSummary(
      {
        firstName: 'Juan',
        lastName: 'Dela Cruz',
        role: 'OFFICER',
        organizationName: 'WMSU Tech Society',
      },
      { activePortalRole: 'Organization Officer', officerPositionLabel: 'Vice President' }
    );
    assert.equal(officerProfile.fullName, 'Dela Cruz, Juan');
    assert.equal(officerProfile.greetingName, 'Juan');
    assert.equal(officerProfile.initials, 'JD');
    assert.equal(officerProfile.roleLabel, 'Officer · Vice President');

    const adviserProfile = displayHelpers.getUserProfileSummary({
      name: 'Dr. Roberto Lim',
      role: 'ADVISER',
    });
    assert.equal(adviserProfile.fullName, 'Dr. Roberto Lim');
    assert.equal(adviserProfile.greetingName, 'Roberto');
    assert.equal(adviserProfile.initials, 'RL');
    assert.equal(adviserProfile.roleLabel, 'Faculty Adviser');

    const adminProfile = displayHelpers.getUserProfileSummary({
      name: 'Reyes, Elena',
      role: 'ADMIN',
      isGlobalAdmin: true,
    });
    assert.equal(adminProfile.fullName, 'Reyes, Elena');
    assert.equal(adminProfile.greetingName, 'Elena');
    assert.equal(adminProfile.initials, 'ER');
    assert.equal(adminProfile.roleLabel, 'Student Affairs Admin');

    // Static hygiene assertions: public navbar & landing keep concise "Register" CTA,
    // while login auth footer explicitly pairs "Register as Student" beside "Register as Teacher".
    for (const rel of [
      'src/components/layout/PublicLayout.jsx',
      'src/pages/LandingPage.jsx',
    ]) {
      const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
      assert.equal(/Register (?:as )?Student/i.test(content), false, `${rel} must not contain "Register Student" / "Register as Student"`);
    }
    const publicPageContent = fs.readFileSync(path.join(rootDir, 'src/pages/PublicPage.jsx'), 'utf8');
    assert.ok(publicPageContent.includes('>Register as Student</Link>'), 'Login footer must display "Register as Student" beside "Register as Teacher"');

    // Static hygiene assertions: Admin Portal & Officer View portal switchers removed from Navbar & Sidebar
    for (const rel of [
      'src/components/layout/Navbar.jsx',
      'src/components/layout/Sidebar.jsx',
    ]) {
      const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
      assert.equal(content.includes('Admin Portal'), false, `${rel} must not render Admin Portal switcher`);
      assert.equal(content.includes('Officer View'), false, `${rel} must not render Officer View switcher`);
    }
  });
});
