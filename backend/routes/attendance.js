/**
 * Event Registrations & Attendance Routes (backend/routes/attendance.js)
 *
 * Links to `event_registrations` and `attendance` tables in
 * ../database/student_org_db.sql.
 */
const crypto = require('node:crypto');
const express = require('express');
const router = express.Router();
const db = require('../db');
const { recordAuditLog } = require('../notificationsHelper');
const { requireAuth } = require('../auth');
const {
  extractActorUserId,
  requireOfficerPermission,
} = require('../officerPermissions');

// ============================================================
// ATTENDANCE SESSION CODE MANAGER (POSTGRESQL-BACKED)
// Stores per-event attendance codes in PostgreSQL so serverless
// and multi-instance deployments share state atomically.
// ============================================================
let ensureCodesTablePromise = null;
async function ensureAttendanceCodesTable() {
  if (!ensureCodesTablePromise) {
    ensureCodesTablePromise = db
      .query(
        `CREATE TABLE IF NOT EXISTS attendance_session_codes (
           event_id INTEGER PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
           code VARCHAR(32) NOT NULL,
           qr_token VARCHAR(64),
           active BOOLEAN NOT NULL DEFAULT true,
           created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
           updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
         );
         ALTER TABLE attendance_session_codes
           ADD COLUMN IF NOT EXISTS qr_token VARCHAR(64);`
      )
      .catch((err) => {
        ensureCodesTablePromise = null;
        throw err;
      });
  }
  return ensureCodesTablePromise;
}

function generateRandomCode(prefix = 'WMSU') {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let rand = '';
  for (let i = 0; i < 4; i++) {
    rand += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return `${prefix}-${rand}`;
}

function generateQrToken() {
  return `QR-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
}

function formatSessionResponse(row) {
  if (!row) return null;
  const qrPayload = row.qr_token
    ? JSON.stringify({
        type: 'UNIDOS_EVENT_ATTENDANCE_QR',
        eventId: Number(row.event_id),
        token: row.qr_token,
      })
    : null;
  return {
    ...row,
    qr_payload: qrPayload,
  };
}

async function getOrCreateEventCode(eventId) {
  await ensureAttendanceCodesTable();
  const code = generateRandomCode();
  const qrToken = generateQrToken();
  await db.query(
    `INSERT INTO attendance_session_codes (event_id, code, qr_token, active)
     VALUES ($1, $2, $3, true)
     ON CONFLICT (event_id) DO NOTHING`,
    [Number(eventId), code, qrToken]
  );
  const res = await db.query(
    `SELECT event_id, code, qr_token, active, created_at, updated_at
       FROM attendance_session_codes
      WHERE event_id = $1`,
    [Number(eventId)]
  );
  let row = res.rows[0] || null;
  if (row && !row.qr_token) {
    const backfillToken = generateQrToken();
    const patched = await db.query(
      `UPDATE attendance_session_codes
          SET qr_token = $2, updated_at = now()
        WHERE event_id = $1
        RETURNING event_id, code, qr_token, active, created_at, updated_at`,
      [Number(eventId), backfillToken]
    );
    row = patched.rows[0] || row;
  }
  return formatSessionResponse(row);
}

function timingSafeTextEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizeCode(str) {
  return String(str || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function resolvePositiveInt(val) {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const num = Number(val);
  return Number.isInteger(num) && num > 0 && num <= 2147483647 ? num : null;
}

async function resolveStudentDbId(identifier) {
  if (!identifier) return null;
  const rawStr = String(identifier).trim();
  if (!rawStr) return null;

  // Support EventPassCard JSON QR payloads: { type: 'UNIDOS_EVENT_PASS', id, code, studentId }
  if (rawStr.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawStr);
      if (parsed && typeof parsed === 'object') {
        const candidates = [parsed.code, parsed.qrCodeValue, parsed.studentId, parsed.student_number, parsed.id]
          .filter((v) => v !== undefined && v !== null && String(v).trim() !== '');
        for (const candidate of candidates) {
          const found = await resolveStudentDbId(candidate);
          if (found) return found;
        }
        return null;
      }
    } catch {
      // Ignore invalid JSON and continue checking plain identifiers
    }
  }

  // Match explicit student_number first so long numeric IDs never hit integer range checks unnecessarily
  const byNumber = await db.query(
    'SELECT id FROM students WHERE lower(student_number) = lower($1) LIMIT 1',
    [rawStr]
  );
  if (byNumber.rows.length > 0) return byNumber.rows[0].id;

  const numId = resolvePositiveInt(rawStr);
  if (numId) {
    const byId = await db.query(
      'SELECT id FROM students WHERE id = $1 OR user_id = $1 ORDER BY CASE WHEN id = $1 THEN 0 ELSE 1 END LIMIT 1',
      [numId]
    );
    if (byId.rows.length > 0) return byId.rows[0].id;

    // Fallback: if numId is a valid users.id without a students row yet, auto-create student profile
    const userCheck = await db.query('SELECT id FROM users WHERE id = $1 LIMIT 1', [numId]);
    if (userCheck.rows.length > 0) {
      const progRes = await db.query('SELECT id FROM programs ORDER BY id ASC LIMIT 1');
      const defaultProgId = progRes.rows[0]?.id || 1;
      const ins = await db.query(
        `INSERT INTO students (user_id, student_number, program_id, year_level)
         VALUES ($1, $2, $3, 1)
         ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
         RETURNING id`,
        [numId, `WMSU-${numId}`, defaultProgId]
      );
      if (ins.rows.length > 0) return ins.rows[0].id;
    }
  }

  // Support QR code lookup in event_registrations
  const byQr = await db.query(
    'SELECT student_id FROM event_registrations WHERE lower(qr_code) = lower($1) LIMIT 1',
    [rawStr]
  );
  if (byQr.rows.length > 0) return byQr.rows[0].student_id;

  // Support registration format (e.g. REG-1, UNIDOS-1)
  const matchReg = rawStr.match(/^(?:REG|UNIDOS)[-_]?(\d+)$/i);
  if (matchReg) {
    const regId = resolvePositiveInt(matchReg[1]);
    if (regId) {
      const byReg = await db.query(
        'SELECT student_id FROM event_registrations WHERE id = $1 LIMIT 1',
        [regId]
      );
      if (byReg.rows.length > 0) return byReg.rows[0].student_id;
    }
  }

  return null;
}

const REGISTRATION_SELECT_QUERY = `
  SELECT er.id,
         er.event_id,
         er.student_id,
         er.qr_code,
         er.qr_code AS qr_code_value,
         er.registered_at,
         er.status,
         e.title AS event_title,
         e.location AS event_location,
         e.start_date,
         e.end_date,
         e.organization_id,
         o.name AS organization_name,
         o.acronym AS organization_acronym,
         s.user_id,
         s.student_number,
         s.year_level,
         u.first_name,
         u.middle_name,
         u.last_name,
         u.suffix,
         (u.last_name || ', ' || u.first_name || COALESCE(' ' || u.suffix, '')) AS student_name,
         u.email,
         p.name AS program_name,
         p.acronym AS program_acronym,
         att.id AS attendance_id,
         COALESCE(att.checked_in_at, att.scanned_at) AS checked_in_at,
         COALESCE(att.scanned_at, att.checked_in_at) AS scanned_at,
         att.method AS checkin_method,
         COALESCE(att.recorded_by, att.verified_by) AS recorded_by,
         COALESCE(att.verified_by, att.recorded_by) AS verified_by
    FROM event_registrations er
    JOIN events e ON e.id = er.event_id
    JOIN organizations o ON o.id = e.organization_id
    JOIN students s ON s.id = er.student_id
    JOIN users u ON u.id = s.user_id
    JOIN programs p ON p.id = s.program_id
    LEFT JOIN attendance att ON att.event_id = er.event_id AND att.student_id = er.student_id
`;

// GET /api/attendance/registrations — List all event registrations (with optional event_id / student_id filter)
router.get('/registrations', requireAuth, async (req, res) => {
  try {
    const { event_id, student_id } = req.query;
    let queryText = `${REGISTRATION_SELECT_QUERY} WHERE 1=1`;
    const params = [];

    if (event_id !== undefined && String(event_id).trim() !== '') {
      const eventIdNum = resolvePositiveInt(event_id);
      if (!eventIdNum) {
        return res.status(400).json({ error: 'Valid event_id is required' });
      }
      params.push(eventIdNum);
      queryText += ` AND er.event_id = $${params.length}`;
    }
    if (student_id) {
      const resolvedId = await resolveStudentDbId(student_id);
      params.push(resolvedId || -1);
      queryText += ` AND er.student_id = $${params.length}`;
    }

    queryText += ' ORDER BY er.registered_at DESC';
    const result = await db.query(queryText, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/attendance/registrations/lookup — Scoped single-registration lookup for Event Pass display (supports guests with registration_id + student_number or qr_code)
router.get('/registrations/lookup', async (req, res) => {
  try {
    const eventIdNum = resolvePositiveInt(req.query.event_id);
    const regIdNum = resolvePositiveInt(req.query.registration_id);
    const studentNumber = String(req.query.student_number || '').trim();
    const qrCode = String(req.query.qr_code || '').trim();

    if (!eventIdNum) {
      return res.status(400).json({ error: 'Valid event_id is required.' });
    }
    if (!qrCode && !(regIdNum && studentNumber)) {
      return res.status(400).json({ error: 'Provide qr_code or both registration_id and student_number.' });
    }

    let result;
    if (qrCode) {
      result = await db.query(
        `${REGISTRATION_SELECT_QUERY}
          WHERE er.event_id = $1 AND lower(er.qr_code) = lower($2) AND er.status != 'CANCELLED'
          LIMIT 1`,
        [eventIdNum, qrCode]
      );
    } else {
      result = await db.query(
        `${REGISTRATION_SELECT_QUERY}
          WHERE er.event_id = $1 AND er.id = $2 AND lower(s.student_number) = lower($3) AND er.status != 'CANCELLED'
          LIMIT 1`,
        [eventIdNum, regIdNum, studentNumber]
      );
    }
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Registration not found.' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/attendance/registrations/:event_id — List all student registrations for an event
router.get('/registrations/:event_id', async (req, res) => {
  try {
    const eventIdNum = resolvePositiveInt(req.params.event_id);
    if (!eventIdNum) {
      return res.status(400).json({ error: 'Valid event_id is required' });
    }
    const result = await db.query(
      `${REGISTRATION_SELECT_QUERY}
        WHERE er.event_id = $1
        ORDER BY er.registered_at ASC`,
      [eventIdNum]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/attendance/register — Register a participant for a published event (enforcing max_participants & auto-close)
router.post('/register', async (req, res) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    const {
      event_id,
      student_id,
      user_id,
      student_number,
      first_name,
      last_name,
      email,
      program,
      program_id,
      year_level,
      cor_file_name,
      cor_file_data,
      require_cor,
    } = req.body || {};

    const eventIdNum = resolvePositiveInt(event_id);
    if (!eventIdNum) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Valid event_id is required' });
    }

    let resolvedStudentId = await resolveStudentDbId(student_id || user_id);

    if (!resolvedStudentId && student_number) {
      const cleanStudentNo = String(student_number).trim();
      if (!/^\d+$/.test(cleanStudentNo)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Student ID must contain digits only (0-9).' });
      }
      if (require_cor && !cor_file_name) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Certificate of Registration (COR) upload is required.' });
      }

      const existingStu = await client.query(
        'SELECT id, user_id FROM students WHERE student_number = $1 LIMIT 1',
        [cleanStudentNo]
      );

      if (existingStu.rows.length > 0) {
        resolvedStudentId = existingStu.rows[0].id;
        // Only fill missing COR metadata; never allow unauthenticated registration to overwrite an existing student's verified COR
        if (cor_file_name) {
          await client.query(
            `UPDATE students
                SET cor_file_name = COALESCE(cor_file_name, $2),
                    cor_file_data = COALESCE(cor_file_data, $3)
              WHERE id = $1`,
            [resolvedStudentId, cor_file_name, cor_file_data || null]
          );
        }
      } else {
        let resolvedProgId = program_id ? Number(program_id) : null;
        if (!resolvedProgId && program) {
          const progMatch = await client.query(
            `SELECT id FROM programs
              WHERE lower(name) = lower($1)
                 OR lower(acronym) = lower($1)
                 OR lower($1) LIKE '%' || lower(acronym) || '%'
              ORDER BY id ASC LIMIT 1`,
            [String(program).trim()]
          );
          resolvedProgId = progMatch.rows[0]?.id || null;
        }
        if (!resolvedProgId) {
          const fallbackProg = await client.query('SELECT id FROM programs ORDER BY id ASC LIMIT 1');
          resolvedProgId = fallbackProg.rows[0]?.id || 1;
        }

        const parsedYear = parseInt(String(year_level || '1').replace(/\D/g, ''), 10);
        const validYear = parsedYear >= 1 && parsedYear <= 5 ? parsedYear : 1;
        const resolvedEmail = (email ? String(email).trim().toLowerCase() : `participant.${cleanStudentNo}@wmsu.edu.ph`);
        const resolvedFirst = (first_name ? String(first_name).trim() : 'Campus');
        const resolvedLast = (last_name ? String(last_name).trim() : `Participant ${cleanStudentNo}`);

        const existingUser = await client.query(
          'SELECT id FROM users WHERE lower(email) = lower($1) LIMIT 1',
          [resolvedEmail]
        );
        let participantUserId = existingUser.rows[0]?.id || null;

        if (!participantUserId) {
          const bcrypt = require('bcryptjs');
          const pwdHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
          const newUser = await client.query(
            `INSERT INTO users (email, password_hash, first_name, last_name, role, status)
             VALUES ($1, $2, $3, $4, 'STUDENT', 'ACTIVE')
             RETURNING id`,
            [resolvedEmail, pwdHash, resolvedFirst, resolvedLast]
          );
          participantUserId = newUser.rows[0].id;
        }

        const insertedStudent = await client.query(
          `INSERT INTO students (user_id, student_number, program_id, year_level, cor_file_name, cor_file_data)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (user_id) DO UPDATE
             SET cor_file_name = COALESCE(EXCLUDED.cor_file_name, students.cor_file_name),
                 cor_file_data = COALESCE(EXCLUDED.cor_file_data, students.cor_file_data)
           RETURNING id`,
          [participantUserId, cleanStudentNo, resolvedProgId, validYear, cor_file_name || null, cor_file_data || null]
        );
        resolvedStudentId = insertedStudent.rows[0].id;
      }
    }

    if (!resolvedStudentId) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'event_id and valid participant details are required' });
    }

    // Lock the event row to prevent capacity race conditions
    const eventRes = await client.query(
      'SELECT id, title, status, max_participants, start_date, end_date FROM events WHERE id = $1 FOR UPDATE',
      [event_id]
    );

    if (eventRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Event not found' });
    }

    const event = eventRes.rows[0];
    const hasEnded =
      ['COMPLETED', 'CANCELLED'].includes(event.status) ||
      (event.end_date && new Date(event.end_date).getTime() <= Date.now());

    if (hasEnded) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: 'Registration is closed because this event has already ended.',
      });
    }

    if (!['PUBLISHED', 'APPROVED'].includes(event.status)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Cannot register for an event that is not open for registration' });
    }

    // Enforce max_participants capacity limit when set on the event
    if (event.max_participants && Number(event.max_participants) > 0) {
      const countRes = await client.query(
        "SELECT COUNT(*)::int AS count FROM event_registrations WHERE event_id = $1 AND status != 'CANCELLED' AND student_id != $2",
        [event_id, resolvedStudentId]
      );
      const currentCount = Number(countRes.rows[0]?.count || 0);
      if (currentCount >= Number(event.max_participants)) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          error: `Event has reached maximum participant capacity (${event.max_participants}).`,
        });
      }
    }

    const qrCodeValue = `UNIDOS-EVT${event_id}-STU${resolvedStudentId}`;
    const insertRes = await client.query(
      `INSERT INTO event_registrations (event_id, student_id, qr_code, status)
       VALUES ($1, $2, $3, 'REGISTERED')
       ON CONFLICT (event_id, student_id)
       DO UPDATE SET status = 'REGISTERED', qr_code = COALESCE(event_registrations.qr_code, EXCLUDED.qr_code), registered_at = now()
       RETURNING id`,
      [event_id, resolvedStudentId, qrCodeValue]
    );

    await client.query('COMMIT');

    const fullRow = await db.query(`${REGISTRATION_SELECT_QUERY} WHERE er.id = $1`, [insertRes.rows[0].id]);
    const registration = fullRow.rows[0];

    // Dispatch registration confirmation notification and record audit log for all registrations
    try {
      const studentUser = await db.query('SELECT user_id FROM students WHERE id = $1', [resolvedStudentId]);
      const studentUserId = studentUser.rows[0]?.user_id || req.body?.user_id || null;
      if (studentUserId) {
        await db.query(
          `INSERT INTO notifications (user_id, type, title, message, created_at)
           VALUES ($1, 'EVENT_REGISTRATION', $2, $3, now())`,
          [
            studentUserId,
            `Registered: ${registration.event_title || 'Campus Event'}`,
            `You have successfully registered for "${registration.event_title}". Access your Event Pass for attendance check-in.`
          ]
        );
      }

      await recordAuditLog({
        userId: studentUserId,
        action: 'REGISTER_EVENT',
        entity: 'event_registrations',
        entityId: registration.id,
        metadata: {
          event_id,
          student_id: resolvedStudentId,
          event_title: registration.event_title,
          description: `Registered for event "${registration.event_title || 'Campus Event'}"`,
        },
        req,
      });
    } catch (notifErr) {
      console.error('[ATTENDANCE NOTIF ERROR]', notifErr);
    }

    res.status(201).json(registration);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => null);
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// PUT /api/attendance/registrations/:id/cancel — Cancel a registration by registration id
router.put('/registrations/:id/cancel', async (req, res) => {
  try {
    const regId = resolvePositiveInt(req.params.id);
    if (!regId) {
      return res.status(400).json({ error: 'Valid registration ID is required' });
    }
    const result = await db.query(
      `UPDATE event_registrations
          SET status = 'CANCELLED'
        WHERE id = $1
        RETURNING id`,
      [regId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Registration record not found' });
    }

    const fullRow = await db.query(`${REGISTRATION_SELECT_QUERY} WHERE er.id = $1`, [regId]);
    const cancelledReg = fullRow.rows[0];

    // Dispatch cancellation notification to student
    try {
      if (cancelledReg?.user_id) {
        await db.query(
          `INSERT INTO notifications (user_id, type, title, message, created_at)
           VALUES ($1, 'EVENT_REGISTRATION', $2, $3, now())`,
          [
            cancelledReg.user_id,
            `Registration Cancelled: ${cancelledReg.event_title || 'Campus Event'}`,
            `Your registration for "${cancelledReg.event_title}" has been cancelled.`
          ]
        );
      }
    } catch (notifErr) {
      console.error('[CANCEL NOTIF ERROR]', notifErr);
    }

    await recordAuditLog({
      userId: cancelledReg?.user_id || resolvePositiveInt(req.body?.user_id) || null,
      action: 'CANCEL_EVENT_REGISTRATION',
      entity: 'event_registrations',
      entityId: regId,
      metadata: {
        event_id: cancelledReg?.event_id,
        student_id: cancelledReg?.student_id,
        event_title: cancelledReg?.event_title,
        description: `Cancelled registration for event "${cancelledReg?.event_title || 'Campus Event'}"`,
      },
      req,
    });

    res.json({ message: 'Registration cancelled', registration: cancelledReg });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/attendance/registrations/:event_id/:student_id — Cancel a student's event registration
router.delete('/registrations/:event_id/:student_id', async (req, res) => {
  try {
    const eventIdNum = resolvePositiveInt(req.params.event_id);
    if (!eventIdNum) {
      return res.status(400).json({ error: 'Valid event_id is required' });
    }
    const resolvedStudentId = await resolveStudentDbId(req.params.student_id);
    if (!resolvedStudentId) {
      return res.status(404).json({ error: 'Registration record not found' });
    }
    const result = await db.query(
      `UPDATE event_registrations
          SET status = 'CANCELLED'
        WHERE event_id = $1 AND student_id = $2
        RETURNING id`,
      [eventIdNum, resolvedStudentId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Registration record not found' });
    }

    const fullRow = await db.query(`${REGISTRATION_SELECT_QUERY} WHERE er.id = $1`, [result.rows[0].id]);
    const cancelledReg = fullRow.rows[0];

    await recordAuditLog({
      userId: cancelledReg?.user_id || resolvePositiveInt(req.body?.user_id) || null,
      action: 'CANCEL_EVENT_REGISTRATION',
      entity: 'event_registrations',
      entityId: result.rows[0].id,
      metadata: {
        event_id: eventIdNum,
        student_id: resolvedStudentId,
        event_title: cancelledReg?.event_title,
        description: `Cancelled registration for event "${cancelledReg?.event_title || 'Campus Event'}"`,
      },
      req,
    });

    res.json({ message: 'Registration cancelled', registration: cancelledReg });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/attendance — List all attendance check-ins across events
router.get('/', async (req, res) => {
  try {
    const { event_id, student_id } = req.query;
    let queryText = `
      SELECT a.id,
             a.event_id,
             a.student_id,
             a.checked_in_at,
             a.method,
             a.recorded_by,
             e.title AS event_title,
             e.organization_id,
             o.name AS organization_name,
             s.user_id,
             s.student_number,
             u.first_name,
             u.last_name,
             (u.last_name || ', ' || u.first_name) AS student_name,
             u.email,
             p.acronym AS program_acronym,
             recorder.first_name AS recorder_first_name,
             recorder.last_name  AS recorder_last_name
        FROM attendance a
        JOIN events e ON e.id = a.event_id
        JOIN organizations o ON o.id = e.organization_id
        JOIN students s ON s.id = a.student_id
        JOIN users u ON u.id = s.user_id
        JOIN programs p ON p.id = s.program_id
   LEFT JOIN users recorder ON recorder.id = a.recorded_by
       WHERE 1=1
    `;
    const params = [];

    if (event_id !== undefined && String(event_id).trim() !== '') {
      const eventIdNum = resolvePositiveInt(event_id);
      if (!eventIdNum) {
        return res.status(400).json({ error: 'Valid event_id is required' });
      }
      params.push(eventIdNum);
      queryText += ` AND a.event_id = $${params.length}`;
    }
    if (student_id) {
      const resolvedId = await resolveStudentDbId(student_id);
      params.push(resolvedId || -1);
      queryText += ` AND a.student_id = $${params.length}`;
    }

    queryText += ' ORDER BY a.checked_in_at DESC';
    const result = await db.query(queryText, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/attendance/event/:event_id — List all attendance check-ins for a specific event
router.get('/event/:event_id', async (req, res) => {
  try {
    const eventIdNum = resolvePositiveInt(req.params.event_id);
    if (!eventIdNum) {
      return res.status(400).json({ error: 'Valid event_id is required' });
    }
    const result = await db.query(
      `SELECT a.id,
              a.event_id,
              a.student_id,
              a.checked_in_at,
              a.method,
              a.recorded_by,
              s.user_id,
              s.student_number,
              u.first_name,
              u.middle_name,
              u.last_name,
              u.suffix,
              (u.last_name || ', ' || u.first_name || COALESCE(' ' || u.suffix, '')) AS student_name,
              u.email,
              p.acronym AS program_acronym,
              recorder.first_name AS recorder_first_name,
              recorder.last_name  AS recorder_last_name
         FROM attendance a
         JOIN students s ON s.id = a.student_id
         JOIN users u ON u.id = s.user_id
         JOIN programs p ON p.id = s.program_id
    LEFT JOIN users recorder ON recorder.id = a.recorded_by
        WHERE a.event_id = $1
        ORDER BY a.checked_in_at DESC`,
      [eventIdNum]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/attendance/check-in — Record student attendance via officer QR scan or manual desk check-in (strict one-time access per student/event)
router.post('/check-in', async (req, res) => {
  try {
    const { event_id, student_id, user_id, student_number, method } = req.body || {};
    const eventIdNum = Number(event_id);

    // Reject Event Pass QR JSON payloads minted for a different event
    const rawCandidate = String(student_number || student_id || '').trim();
    if (rawCandidate.startsWith('{')) {
      try {
        const parsed = JSON.parse(rawCandidate);
        if (parsed && parsed.eventId !== undefined && parsed.eventId !== null) {
          const passEventId = resolvePositiveInt(parsed.eventId);
          if (passEventId && passEventId !== eventIdNum) {
            return res.status(400).json({
              error: 'This QR Event Pass belongs to a different event and cannot be used here.',
            });
          }
        }
      } catch {
        // Non-JSON identifier; handled by resolveStudentDbId below
      }
    }

    const resolvedStudentId = await resolveStudentDbId(student_id || student_number || user_id);

    if (!Number.isInteger(eventIdNum) || eventIdNum <= 0 || !resolvedStudentId) {
      return res.status(400).json({ error: 'Valid event_id and student_id or student_number are required' });
    }

    const eventCheck = await db.query('SELECT id, organization_id, title, status FROM events WHERE id = $1', [eventIdNum]);
    if (eventCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const safeRecordedBy = extractActorUserId(req) || null;
    const rawMethod = String(method || 'QR_SCAN').toUpperCase();
    const checkInMethod = ['QR_SCAN', 'MANUAL', 'SELF_CHECKIN'].includes(rawMethod) ? rawMethod : 'QR_SCAN';

    const permCheck = await requireOfficerPermission({
      actorUserId: extractActorUserId(req),
      organizationId: eventCheck.rows[0].organization_id,
      permission: 'recordAttendance',
    });
    if (!permCheck.allowed) {
      return res.status(permCheck.status).json({ error: permCheck.error });
    }

    // Enforce strict one-time attendance per student per event (prevents duplicate QR or mixed-method entries)
    const existingAtt = await db.query(
      'SELECT id, checked_in_at, scanned_at, method FROM attendance WHERE event_id = $1 AND student_id = $2 LIMIT 1',
      [eventIdNum, resolvedStudentId]
    );
    if (existingAtt.rows.length > 0) {
      return res.status(409).json({
        ok: false,
        alreadyCheckedIn: true,
        existingMethod: existingAtt.rows[0].method,
        attendance: existingAtt.rows[0],
        error: 'Duplicate attendance blocked: This student has already recorded attendance for this event.',
      });
    }

    const result = await db.query(
      `INSERT INTO attendance (event_id, student_id, method, verified_by, recorded_by, scanned_at, checked_in_at)
       VALUES ($1, $2, $3, $4, $4, now(), now())
       ON CONFLICT (event_id, student_id) DO NOTHING
       RETURNING *`,
      [eventIdNum, resolvedStudentId, checkInMethod, safeRecordedBy]
    );

    if (result.rows.length === 0) {
      return res.status(409).json({
        ok: false,
        alreadyCheckedIn: true,
        error: 'Duplicate attendance blocked: This student has already recorded attendance for this event.',
      });
    }

    // Synchronize or create corresponding event_registrations record with status = 'ATTENDED'
    const qrCodeValue = `UNIDOS-EVT${eventIdNum}-STU${resolvedStudentId}`;
    const regRes = await db.query(
      `INSERT INTO event_registrations (event_id, student_id, qr_code, status)
       VALUES ($1, $2, $3, 'ATTENDED')
       ON CONFLICT (event_id, student_id)
       DO UPDATE SET status = 'ATTENDED', qr_code = COALESCE(event_registrations.qr_code, EXCLUDED.qr_code)
       RETURNING id`,
      [eventIdNum, resolvedStudentId, qrCodeValue]
    );

    const fullReg = await db.query(`${REGISTRATION_SELECT_QUERY} WHERE er.id = $1`, [regRes.rows[0].id]);
    const checkedInReg = fullReg.rows[0];

    // Dispatch attendance verification notification to student
    try {
      if (checkedInReg?.user_id) {
        await db.query(
          `INSERT INTO notifications (user_id, type, title, message, created_at)
           VALUES ($1, 'ATTENDANCE', $2, $3, now())`,
          [
            checkedInReg.user_id,
            `Attendance Verified: ${checkedInReg.event_title || 'Campus Event'}`,
            `Your attendance check-in for "${checkedInReg.event_title}" was successfully recorded.`
          ]
        );
      }
    } catch (notifErr) {
      console.error('[ATTENDANCE VERIFY NOTIF ERROR]', notifErr);
    }

    await recordAuditLog({
      userId: safeRecordedBy || checkedInReg?.user_id || null,
      action: 'ATTENDANCE_CHECKIN',
      entity: 'attendance',
      entityId: result.rows[0]?.id,
      metadata: {
        event_id: eventIdNum,
        student_id: resolvedStudentId,
        student_name: checkedInReg?.student_name,
        method: checkInMethod,
        recorded_by: safeRecordedBy,
        description: `Checked in ${checkedInReg?.student_name || 'student'} via ${checkInMethod} for "${checkedInReg?.event_title || 'Campus Event'}"`,
      },
      req,
    });

    res.status(201).json({
      message: 'Attendance recorded successfully',
      attendance: result.rows[0],
      registration: checkedInReg,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/attendance/event/:event_id/code — Retrieve active attendance QR & backup code (restricted to authorized attendance officers/advisers/admins)
router.get('/event/:event_id/code', async (req, res) => {
  try {
    const eventIdNum = resolvePositiveInt(req.params.event_id);
    if (!eventIdNum) {
      return res.status(400).json({ error: 'Valid event_id is required' });
    }
    const eventCheck = await db.query('SELECT id, organization_id FROM events WHERE id = $1', [eventIdNum]);
    if (eventCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    const permCheck = await requireOfficerPermission({
      actorUserId: extractActorUserId(req),
      organizationId: eventCheck.rows[0].organization_id,
      permission: 'recordAttendance',
      allowAdviser: true,
    });
    if (!permCheck.allowed) {
      return res.status(permCheck.status).json({ error: permCheck.error });
    }
    const session = await getOrCreateEventCode(eventIdNum);
    res.json(session);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/attendance/event/:event_id/code — Regenerate random code or toggle session
router.post('/event/:event_id/code', async (req, res) => {
  try {
    const eventIdNum = resolvePositiveInt(req.params.event_id);
    if (!eventIdNum) {
      return res.status(400).json({ error: 'Valid event_id is required' });
    }
    const eventCheck = await db.query('SELECT id, organization_id FROM events WHERE id = $1', [eventIdNum]);
    if (eventCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    const permCheck = await requireOfficerPermission({
      actorUserId: extractActorUserId(req, [req.body?.user_id]),
      organizationId: eventCheck.rows[0].organization_id,
      permission: 'manageAttendanceSession',
    });
    if (!permCheck.allowed) {
      return res.status(permCheck.status).json({ error: permCheck.error });
    }
    const { action, active } = req.body || {};
    await getOrCreateEventCode(eventIdNum);

    const isRegen = action === 'generate' || action === 'regenerate';
    const nextCode = isRegen ? generateRandomCode() : null;
    const nextQrToken = isRegen ? generateQrToken() : null;
    const nextActive = typeof active === 'boolean' ? active : null;

    const updatedRes = await db.query(
      `UPDATE attendance_session_codes
          SET code = COALESCE($2, code),
              qr_token = COALESCE($3, qr_token),
              active = COALESCE($4, active),
              updated_at = now()
        WHERE event_id = $1
        RETURNING event_id, code, qr_token, active, created_at, updated_at`,
      [eventIdNum, nextCode, nextQrToken, nextActive]
    );
    const current = formatSessionResponse(updatedRes.rows[0]);

    await recordAuditLog({
      userId: extractActorUserId(req) || null,
      action: isRegen ? 'REGENERATE_ATTENDANCE_CODE' : 'TOGGLE_ATTENDANCE_SESSION',
      entity: 'events',
      entityId: eventIdNum,
      metadata: {
        event_id: eventIdNum,
        code: current.code,
        active: current.active,
        description: isRegen
          ? `Regenerated QR session token and backup attendance code for event #${eventIdNum}`
          : `Set attendance session for event #${eventIdNum} to ${current.active ? 'ACTIVE' : 'CLOSED'}`,
      },
      req,
    });

    res.json(current);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/attendance/verify-qr — Primary QR-based attendance check-in with strict one-time access per student per event
router.post('/verify-qr', async (req, res) => {
  try {
    const {
      event_id,
      qr_token,
      qr_payload,
      student_id,
      student_number,
      registration_code,
      user_id,
    } = req.body || {};

    let resolvedEventId = resolvePositiveInt(event_id);
    let candidateToken = String(qr_token || '').trim();
    const rawPayload = String(qr_payload || '').trim();

    if (rawPayload) {
      if (rawPayload.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawPayload);
          if (parsed && typeof parsed === 'object') {
            if (parsed.type && parsed.type !== 'UNIDOS_EVENT_ATTENDANCE_QR') {
              return res.status(400).json({
                error: 'Invalid QR code type. Please scan the official Event Attendance QR displayed by the organizer.',
              });
            }
            const payloadEventId = resolvePositiveInt(parsed.eventId ?? parsed.event_id);
            if (resolvedEventId && payloadEventId && payloadEventId !== resolvedEventId) {
              return res.status(400).json({
                error: 'This Attendance QR code belongs to a different event.',
              });
            }
            if (!resolvedEventId && payloadEventId) {
              resolvedEventId = payloadEventId;
            }
            candidateToken = String(parsed.token || parsed.qr_token || '').trim();
          }
        } catch {
          return res.status(400).json({ error: 'Unreadable QR attendance payload. Please scan the official Event Attendance QR code.' });
        }
      } else {
        candidateToken = rawPayload;
      }
    }

    if (!resolvedEventId) {
      return res.status(400).json({ error: 'Valid event_id is required.' });
    }
    if (!candidateToken) {
      return res.status(400).json({ error: 'A valid Event Attendance QR code is required.' });
    }

    const session = await getOrCreateEventCode(resolvedEventId);
    if (!session || !session.active) {
      return res.status(400).json({ error: 'Attendance session for this event is currently closed by the organizer.' });
    }

    const expectedTokenNorm = normalizeCode(session.qr_token);
    const providedTokenNorm = normalizeCode(candidateToken);
    if (!timingSafeTextEqual(providedTokenNorm, expectedTokenNorm)) {
      return res.status(400).json({
        error: 'Invalid or expired Event Attendance QR code. Please scan the latest QR displayed by the organizer or use the backup one-time code.',
      });
    }

    const authStudentId = req.actor?.studentId
      ? Number(req.actor.studentId)
      : (req.auth?.userId ? await resolveStudentDbId(req.auth.userId) : null);
    const resolvedStudentId = authStudentId
      || await resolveStudentDbId(student_id || student_number || registration_code || user_id);
    if (!resolvedStudentId) {
      return res.status(400).json({ error: 'Participant registration or Student ID could not be found.' });
    }

    const eventRes = await db.query('SELECT id, title, status FROM events WHERE id = $1', [resolvedEventId]);
    if (eventRes.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    const event = eventRes.rows[0];
    if (['CANCELLED', 'DRAFT', 'SUBMITTED', 'REJECTED'].includes(String(event.status || '').toUpperCase())) {
      return res.status(400).json({ error: `Attendance check-in is not open for this event (status: ${event.status}).` });
    }

    // Strict one-time attendance check across BOTH QR and fallback code
    const existingAtt = await db.query(
      'SELECT id, checked_in_at, scanned_at, method FROM attendance WHERE event_id = $1 AND student_id = $2 LIMIT 1',
      [resolvedEventId, resolvedStudentId]
    );
    if (existingAtt.rows.length > 0) {
      return res.status(409).json({
        ok: false,
        alreadyCheckedIn: true,
        existingMethod: existingAtt.rows[0].method,
        attendance: existingAtt.rows[0],
        error: `Attendance already recorded for "${event.title}". Each student can check in only once per event.`,
      });
    }

    const attResult = await db.query(
      `INSERT INTO attendance (event_id, student_id, method, scanned_at, checked_in_at)
       VALUES ($1, $2, 'QR_SCAN', now(), now())
       ON CONFLICT (event_id, student_id) DO NOTHING
       RETURNING *`,
      [resolvedEventId, resolvedStudentId]
    );
    if (attResult.rows.length === 0) {
      return res.status(409).json({
        ok: false,
        alreadyCheckedIn: true,
        error: `Attendance already recorded for "${event.title}". Each student can check in only once per event.`,
      });
    }

    const qrCodeValue = `UNIDOS-EVT${resolvedEventId}-STU${resolvedStudentId}`;
    const regRes = await db.query(
      `INSERT INTO event_registrations (event_id, student_id, qr_code, status)
       VALUES ($1, $2, $3, 'ATTENDED')
       ON CONFLICT (event_id, student_id)
       DO UPDATE SET status = 'ATTENDED', qr_code = COALESCE(event_registrations.qr_code, EXCLUDED.qr_code)
       RETURNING id`,
      [resolvedEventId, resolvedStudentId, qrCodeValue]
    );

    const fullReg = await db.query(`${REGISTRATION_SELECT_QUERY} WHERE er.id = $1`, [regRes.rows[0].id]);
    const checkedInReg = fullReg.rows[0];

    try {
      if (checkedInReg?.user_id) {
        await db.query(
          `INSERT INTO notifications (user_id, type, title, message, created_at)
           VALUES ($1, 'ATTENDANCE', $2, $3, now())`,
          [
            checkedInReg.user_id,
            `Attendance Verified: ${event.title}`,
            `Your one-time QR attendance for "${event.title}" was recorded successfully.`,
          ]
        );
      }
    } catch (notifErr) {
      console.error('[ATTENDANCE QR NOTIF ERROR]', notifErr);
    }

    await recordAuditLog({
      userId: checkedInReg?.user_id || null,
      action: 'ATTENDANCE_QR_CHECKIN',
      entity: 'attendance',
      entityId: attResult.rows[0]?.id,
      metadata: {
        event_id: resolvedEventId,
        method: 'QR_SCAN',
        student_name: checkedInReg?.student_name,
        description: `${checkedInReg?.student_name || 'Student'} checked in to "${event.title}" via QR code`,
      },
      req,
    });

    res.status(201).json({
      ok: true,
      method: 'QR_SCAN',
      message: `QR Attendance confirmed! You are now marked PRESENT for "${event.title}".`,
      attendance: attResult.rows[0],
      registration: checkedInReg,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/attendance/verify-code — Fallback one-time attendance code check-in (cannot bypass QR one-time limit)
router.post('/verify-code', async (req, res) => {
  try {
    const { event_id, code, student_id, student_number, registration_code, user_id } = req.body || {};
    const eventIdNum = resolvePositiveInt(event_id);
    if (!eventIdNum) {
      return res.status(400).json({ error: 'Valid event_id is required' });
    }
    if (!code || !String(code).trim()) {
      return res.status(400).json({ error: 'Please enter the fallback attendance code for this event.' });
    }

    const session = await getOrCreateEventCode(eventIdNum);
    if (!session || !session.active) {
      return res.status(400).json({ error: 'Attendance session for this event is currently closed by the organizer.' });
    }

    const inputNorm = normalizeCode(code);
    const sessionNorm = normalizeCode(session.code);
    const sessionShort = sessionNorm.replace(/^WMSU/, '');

    const isMatch =
      inputNorm.length >= 4 &&
      (timingSafeTextEqual(inputNorm, sessionNorm) ||
        (sessionShort.length >= 4 && timingSafeTextEqual(inputNorm, sessionShort)));

    if (!isMatch) {
      return res.status(400).json({ error: `Invalid attendance code "${code}". Please check the fallback code announced by the organizer.` });
    }

    const authStudentId = req.actor?.studentId
      ? Number(req.actor.studentId)
      : (req.auth?.userId ? await resolveStudentDbId(req.auth.userId) : null);
    const resolvedStudentId = authStudentId
      || await resolveStudentDbId(student_id || student_number || registration_code || user_id);
    if (!resolvedStudentId) {
      return res.status(400).json({ error: 'Participant registration or Student ID could not be found.' });
    }

    // Verify event exists and is open for attendance
    const eventRes = await db.query('SELECT id, title, status FROM events WHERE id = $1', [eventIdNum]);
    if (eventRes.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }
    const event = eventRes.rows[0];
    if (['CANCELLED', 'DRAFT', 'SUBMITTED', 'REJECTED'].includes(String(event.status || '').toUpperCase())) {
      return res.status(400).json({ error: `Attendance check-in is not open for this event (status: ${event.status}).` });
    }

    // Strict one-time access enforcement: reject duplicate even if previously checked in via QR scan
    const existingAtt = await db.query(
      'SELECT id, checked_in_at, scanned_at, method FROM attendance WHERE event_id = $1 AND student_id = $2 LIMIT 1',
      [eventIdNum, resolvedStudentId]
    );

    if (existingAtt.rows.length > 0) {
      const viaQr = existingAtt.rows[0].method === 'QR_SCAN';
      return res.status(409).json({
        ok: false,
        alreadyCheckedIn: true,
        existingMethod: existingAtt.rows[0].method,
        attendance: existingAtt.rows[0],
        error: viaQr
          ? `Attendance for "${event.title}" was already recorded via QR scan. One-time access limit prevents using the fallback code again.`
          : `You have already recorded attendance for "${event.title}". One-time attendance access cannot be used twice.`,
      });
    }

    // Atomic one-time insert with method 'SELF_CHECKIN'
    const attResult = await db.query(
      `INSERT INTO attendance (event_id, student_id, method, scanned_at, checked_in_at)
       VALUES ($1, $2, 'SELF_CHECKIN', now(), now())
       ON CONFLICT (event_id, student_id) DO NOTHING
       RETURNING *`,
      [eventIdNum, resolvedStudentId]
    );

    if (attResult.rows.length === 0) {
      return res.status(409).json({
        ok: false,
        alreadyCheckedIn: true,
        error: `Attendance already recorded for "${event.title}". One-time access limit reached.`,
      });
    }

    // Update or insert event_registrations with status 'ATTENDED'
    const qrCodeValue = `UNIDOS-EVT${eventIdNum}-STU${resolvedStudentId}`;
    const regRes = await db.query(
      `INSERT INTO event_registrations (event_id, student_id, qr_code, status)
       VALUES ($1, $2, $3, 'ATTENDED')
       ON CONFLICT (event_id, student_id)
       DO UPDATE SET status = 'ATTENDED', qr_code = COALESCE(event_registrations.qr_code, EXCLUDED.qr_code)
       RETURNING id`,
      [eventIdNum, resolvedStudentId, qrCodeValue]
    );

    const fullReg = await db.query(`${REGISTRATION_SELECT_QUERY} WHERE er.id = $1`, [regRes.rows[0].id]);
    const checkedInReg = fullReg.rows[0];

    // Send notification
    try {
      if (checkedInReg?.user_id) {
        await db.query(
          `INSERT INTO notifications (user_id, type, title, message, created_at)
           VALUES ($1, 'ATTENDANCE', $2, $3, now())`,
          [
            checkedInReg.user_id,
            `Attendance Verified: ${event.title}`,
            `Your attendance for "${event.title}" was recorded successfully using code ${session.code}.`
          ]
        );
      }
    } catch (notifErr) {
      console.error('[ATTENDANCE NOTIF ERROR]', notifErr);
    }

    // Audit log
    await recordAuditLog({
      userId: checkedInReg?.user_id || null,
      action: 'ATTENDANCE_SELF_CHECKIN',
      entity: 'attendance',
      entityId: attResult.rows[0]?.id,
      metadata: {
        event_id: eventIdNum,
        code: session.code,
        method: 'SELF_CHECKIN',
        student_name: checkedInReg?.student_name,
        description: `${checkedInReg?.student_name || 'Student'} checked in to "${event.title}" using code`,
      },
      req,
    });

    res.status(200).json({
      ok: true,
      message: `Attendance confirmed! You are now marked PRESENT for "${event.title}".`,
      attendance: attResult.rows[0],
      registration: checkedInReg,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/attendance/manual-toggle — Officer quick-toggle attendance directly from roster
router.post('/manual-toggle', async (req, res) => {
  try {
    const { event_id, student_id, status, recorded_by } = req.body;
    const eventIdNum = Number(event_id);
    const resolvedStudentId = await resolveStudentDbId(student_id);
    if (!Number.isInteger(eventIdNum) || eventIdNum <= 0 || !resolvedStudentId) {
      return res.status(400).json({ error: 'Valid event_id and student_id are required' });
    }

    const eventCheck = await db.query('SELECT id, organization_id FROM events WHERE id = $1', [eventIdNum]);
    if (eventCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const permCheck = await requireOfficerPermission({
      actorUserId: extractActorUserId(req, [recorded_by]),
      organizationId: eventCheck.rows[0].organization_id,
      permission: 'recordAttendance',
    });
    if (!permCheck.allowed) {
      return res.status(permCheck.status).json({ error: permCheck.error });
    }

    const recordedByNum = Number(recorded_by);
    const safeRecordedBy = Number.isInteger(recordedByNum) && recordedByNum > 0 ? recordedByNum : null;

    if (status === 'ATTENDED') {
      const attRes = await db.query(
        `INSERT INTO attendance (event_id, student_id, method, verified_by, recorded_by, scanned_at, checked_in_at)
         VALUES ($1, $2, 'MANUAL', $3, $3, now(), now())
         ON CONFLICT (event_id, student_id)
         DO UPDATE SET checked_in_at = now(), scanned_at = now(), method = 'MANUAL', recorded_by = $3, verified_by = $3
         RETURNING *`,
        [eventIdNum, resolvedStudentId, safeRecordedBy]
      );
      await db.query(
        `UPDATE event_registrations SET status = 'ATTENDED' WHERE event_id = $1 AND student_id = $2`,
        [eventIdNum, resolvedStudentId]
      );

      await recordAuditLog({
        userId: safeRecordedBy,
        action: 'ATTENDANCE_MARK_ATTENDED',
        entity: 'attendance',
        entityId: attRes.rows[0]?.id,
        metadata: {
          event_id: eventIdNum,
          student_id: resolvedStudentId,
          status: 'ATTENDED',
          recorded_by: safeRecordedBy,
          description: `Marked student #${resolvedStudentId} attendance as ATTENDED for event #${eventIdNum}`,
        },
        req,
      });

      return res.json({ ok: true, status: 'ATTENDED', message: 'Marked as Attended', attendance: attRes.rows[0] });
    } else {
      await db.query(
        `DELETE FROM attendance WHERE event_id = $1 AND student_id = $2`,
        [eventIdNum, resolvedStudentId]
      );
      await db.query(
        `UPDATE event_registrations SET status = 'REGISTERED' WHERE event_id = $1 AND student_id = $2`,
        [eventIdNum, resolvedStudentId]
      );

      await recordAuditLog({
        userId: safeRecordedBy,
        action: 'ATTENDANCE_RESET_PENDING',
        entity: 'attendance',
        entityId: eventIdNum,
        metadata: {
          event_id: eventIdNum,
          student_id: resolvedStudentId,
          status: 'REGISTERED',
          recorded_by: safeRecordedBy,
          description: `Reset student #${resolvedStudentId} attendance to PENDING for event #${eventIdNum}`,
        },
        req,
      });

      return res.json({ ok: true, status: 'REGISTERED', message: 'Status reset to Pending' });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/attendance/student/:student_id — Retrieve a student's event registration and attendance history
router.get('/student/:student_id', async (req, res) => {
  try {
    const resolvedStudentId = await resolveStudentDbId(req.params.student_id);
    if (!resolvedStudentId) return res.json([]);

    const result = await db.query(
      `${REGISTRATION_SELECT_QUERY}
        WHERE er.student_id = $1
        ORDER BY e.start_date DESC`,
      [resolvedStudentId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
