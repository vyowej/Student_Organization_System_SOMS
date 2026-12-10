/**
 * User Notifications Routes (backend/routes/notifications.js)
 *
 * Links to the `notifications` table in ../database/student_org_db.sql.
 */
const express = require('express');
const router = express.Router();
const db = require('../db');
const { resolvePositiveInt } = require('../utils');
const { requireAuth, requireAdmin } = require('../auth');

const dismissedNotificationKeys = new Map();

function buildNotificationSyncKey(type, title) {
  return `${String(type || '').toUpperCase()}::${String(title || '').trim().toLowerCase()}`;
}

function recordDismissedNotification(userId, type, title) {
  const uid = resolvePositiveInt(userId);
  if (!uid || !title) return;
  let set = dismissedNotificationKeys.get(uid);
  if (!set) {
    set = new Set();
    dismissedNotificationKeys.set(uid, set);
  }
  set.add(buildNotificationSyncKey(type, title));
}

function isNotificationDismissed(userId, type, title) {
  const set = dismissedNotificationKeys.get(resolvePositiveInt(userId));
  return Boolean(set && set.has(buildNotificationSyncKey(type, title)));
}

/**
 * Automatically ensures that active published announcements and events applicable
 * to the user (by scope, college, or organization membership/advisement) are
 * synchronized into the user's notifications without duplicating or re-creating
 * dismissed items.
 */
async function syncUserNotifications(userId) {
  const uid = resolvePositiveInt(userId);
  if (!uid) return;

  try {
    const userRes = await db.query(
      `SELECT u.id, u.role, s.id AS student_record_id, d.college_id AS student_college_id, a.college_id AS adviser_college_id
         FROM users u
    LEFT JOIN students s ON s.user_id = u.id
    LEFT JOIN programs p ON p.id = s.program_id
    LEFT JOIN departments d ON d.id = p.department_id
    LEFT JOIN advisers a ON a.user_id = u.id
        WHERE u.id = $1`,
      [uid]
    );

    if (userRes.rows.length === 0) return;
    const user = userRes.rows[0];
    const isAdviserOnly = user.role === 'ADVISER';

    // 1. Announcements sync (published announcements)
    let annQuery = `
      SELECT a.id, a.title, a.content, a.published_at, o.name AS org_name
        FROM announcements a
        JOIN organizations o ON o.id = a.organization_id
       WHERE a.published_at IS NOT NULL
         AND COALESCE(a.status, 'PUBLISHED') = 'PUBLISHED'
    `;
    const annParams = [];
    if (isAdviserOnly) {
      annParams.push(uid);
      annQuery += ` AND a.organization_id IN (
        SELECT oa.organization_id FROM organization_advisers oa JOIN advisers adv ON adv.id = oa.adviser_id WHERE adv.user_id = $1 AND oa.ended_at IS NULL
      )`;
    }

    const annRes = await db.query(annQuery, annParams);
    for (const a of annRes.rows) {
      const title = `New Announcement: ${a.title}`;
      if (isNotificationDismissed(uid, 'ANNOUNCEMENT', title)) continue;
      const contentStr = String(a.content || '');
      const preview = contentStr.length > 120 ? `${contentStr.slice(0, 120)}...` : contentStr;
      const message = `${a.org_name}: "${preview}"`;
      const notifExists = await db.query(
        'SELECT id FROM notifications WHERE user_id = $1 AND type = $2 AND LOWER(title) = LOWER($3) LIMIT 1',
        [uid, 'ANNOUNCEMENT', title]
      );
      if (notifExists.rows.length === 0) {
        await db.query(
          `INSERT INTO notifications (user_id, type, title, message, created_at)
           VALUES ($1, 'ANNOUNCEMENT', $2, $3, COALESCE($4, now()))`,
          [uid, title, message, a.published_at || new Date().toISOString()]
        );
      }
    }

    // 2. Events sync (strictly PUBLISHED events — never announce un-published APPROVED proposals)
    let evQuery = `
      SELECT e.id, e.title, e.start_date, e.approved_at, e.updated_at, e.created_at, o.name AS org_name
        FROM events e
        JOIN organizations o ON o.id = e.organization_id
       WHERE e.status = 'PUBLISHED'
    `;
    const evParams = [];
    if (isAdviserOnly) {
      evParams.push(uid);
      evQuery += ` AND e.organization_id IN (
        SELECT oa.organization_id FROM organization_advisers oa JOIN advisers adv ON adv.id = oa.adviser_id WHERE adv.user_id = $1 AND oa.ended_at IS NULL
      )`;
    }

    const evRes = await db.query(evQuery, evParams);
    for (const ev of evRes.rows) {
      const title = `New Event: ${ev.title}`;
      if (isNotificationDismissed(uid, 'EVENT', title)) continue;
      const startDate = ev.start_date
        ? new Date(ev.start_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        : 'Upcoming';
      const message = `${ev.org_name} published a new event: "${ev.title}" on ${startDate}. Registration is now open!`;
      const notifExists = await db.query(
        'SELECT id FROM notifications WHERE user_id = $1 AND type = $2 AND LOWER(title) = LOWER($3) LIMIT 1',
        [uid, 'EVENT', title]
      );
      if (notifExists.rows.length === 0) {
        const publishedAt = ev.approved_at || ev.updated_at || ev.created_at || new Date().toISOString();
        await db.query(
          `INSERT INTO notifications (user_id, type, title, message, created_at)
           VALUES ($1, 'EVENT', $2, $3, COALESCE($4, now()))`,
          [uid, title, message, publishedAt]
        );
      }
    }
  } catch (err) {
    console.error('[SYNC USER NOTIFICATIONS ERROR]', err);
  }
}

// GET /api/notifications — List notifications (defaults to signed-in user; Admin/Coordinator may pass ?user_id= or ?all=true)
router.get('/', requireAuth, async (req, res) => {
  try {
    const { user_id, unread, all } = req.query;
    const requestedUserId = resolvePositiveInt(user_id);
    const effectiveUserId = req.actor.isAdminOrCoordinator
      ? (all === 'true' && !requestedUserId ? null : (requestedUserId || req.actor.id))
      : req.actor.id;

    if (effectiveUserId) {
      await syncUserNotifications(effectiveUserId);
    }

    let queryText = `
      SELECT n.*,
             u.email,
             u.first_name,
             u.last_name,
             u.role
        FROM notifications n
   LEFT JOIN users u ON u.id = n.user_id
       WHERE 1=1
    `;
    const params = [];

    if (effectiveUserId) {
      params.push(effectiveUserId);
      queryText += ` AND n.user_id = $${params.length}`;
    }
    if (unread === 'true') {
      queryText += ' AND n.read_at IS NULL';
    }

    queryText += ' ORDER BY n.created_at DESC';

    const result = await db.query(queryText, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/notifications/user/:user_id — List notifications for a user (optional ?unread=true filter)
router.get('/user/:user_id', requireAuth, async (req, res) => {
  try {
    const targetUserId = resolvePositiveInt(req.params.user_id);
    const { unread } = req.query;

    if (!targetUserId) {
      return res.json([]);
    }
    if (!req.actor.isAdminOrCoordinator && req.actor.id !== targetUserId) {
      return res.status(403).json({ error: 'You can only view your own notifications.' });
    }

    await syncUserNotifications(targetUserId);

    let queryText = 'SELECT * FROM notifications WHERE user_id = $1';
    const params = [targetUserId];

    if (unread === 'true') {
      queryText += ' AND read_at IS NULL';
    }

    queryText += ' ORDER BY created_at DESC';

    const result = await db.query(queryText, params);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/notifications/user/:user_id/count — Count unread notifications (uses idx_notifications_user_unread)
router.get('/user/:user_id/count', requireAuth, async (req, res) => {
  try {
    const targetUserId = resolvePositiveInt(req.params.user_id);
    if (!targetUserId) {
      return res.json({ unread_count: 0 });
    }
    if (!req.actor.isAdminOrCoordinator && req.actor.id !== targetUserId) {
      return res.status(403).json({ error: 'You can only view your own notification count.' });
    }

    await syncUserNotifications(targetUserId);

    const result = await db.query(
      'SELECT COUNT(*) as unread_count FROM notifications WHERE user_id = $1 AND read_at IS NULL',
      [targetUserId]
    );
    res.json({ unread_count: parseInt(result.rows[0].unread_count, 10) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/notifications/:id/read — Mark a single notification as read
router.put('/:id/read', requireAuth, async (req, res) => {
  try {
    const notifId = resolvePositiveInt(req.params.id);
    if (!notifId) {
      return res.status(400).json({ error: 'Valid notification ID is required.' });
    }
    const result = req.actor.isAdminOrCoordinator
      ? await db.query('UPDATE notifications SET read_at = now() WHERE id = $1 RETURNING *', [notifId])
      : await db.query(
          'UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 RETURNING *',
          [notifId, req.actor.id]
        );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/notifications/user/:user_id/read-all — Mark all unread notifications for a user as read
router.put('/user/:user_id/read-all', requireAuth, async (req, res) => {
  try {
    const targetUserId = resolvePositiveInt(req.params.user_id);
    if (!targetUserId) {
      return res.json({ message: 'No notifications to update', updated_count: 0 });
    }
    if (!req.actor.isAdminOrCoordinator && req.actor.id !== targetUserId) {
      return res.status(403).json({ error: 'You can only mark your own notifications as read.' });
    }
    const result = await db.query(
      'UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL RETURNING id',
      [targetUserId]
    );
    res.json({ message: 'All notifications marked as read', updated_count: result.rowCount });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/notifications — Create a new notification for a user
router.post('/', requireAdmin, async (req, res) => {
  try {
    const { user_id, role, type, title, message } = req.body;

    if (!title || !message) {
      return res.status(400).json({ error: 'title and message are required' });
    }

    let resolvedUserId = resolvePositiveInt(user_id);
    if (!resolvedUserId && role) {
      const roleLookup = await db.query('SELECT id FROM users WHERE role = $1 ORDER BY id ASC LIMIT 1', [String(role).toUpperCase()]);
      if (roleLookup.rows.length > 0) resolvedUserId = roleLookup.rows[0].id;
    }
    if (!resolvedUserId) {
      const anyUser = await db.query('SELECT id FROM users ORDER BY id ASC LIMIT 1');
      if (anyUser.rows.length > 0) resolvedUserId = anyUser.rows[0].id;
    }

    if (!resolvedUserId) {
      return res.status(400).json({ error: 'No target user_id found for notification' });
    }

    const result = await db.query(
      `INSERT INTO notifications (user_id, type, title, message, created_at)
       VALUES ($1, $2, $3, $4, now())
       RETURNING *`,
      [resolvedUserId, (type || 'SYSTEM').trim(), title.trim(), message.trim()]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/notifications/:id — Delete a notification by ID
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const notifId = resolvePositiveInt(req.params.id);
    if (!notifId) {
      return res.status(400).json({ error: 'Valid notification ID is required.' });
    }
    const result = req.actor.isAdminOrCoordinator
      ? await db.query('DELETE FROM notifications WHERE id = $1 RETURNING *', [notifId])
      : await db.query(
          'DELETE FROM notifications WHERE id = $1 AND user_id = $2 RETURNING *',
          [notifId, req.actor.id]
        );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    const deleted = result.rows[0];
    recordDismissedNotification(deleted.user_id, deleted.type, deleted.title);
    res.json({ message: 'Notification deleted', deleted: true, notification: deleted });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
