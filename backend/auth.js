/**
 * Stateless Signed Session & Authentication Middleware (backend/auth.js)
 *
 * Uses HMAC-SHA256 signed tokens stored in an HttpOnly cookie (`soms_session`)
 * and optionally accepted via `Authorization: Bearer <token>` for split deploys.
 * Never trusts client-supplied user IDs in request bodies, queries, or custom headers.
 */
const crypto = require('node:crypto');
const db = require('./db');
const { resolvePositiveInt } = require('./utils');

const SESSION_COOKIE_NAME = 'soms_session';
const DEFAULT_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const REMEMBER_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getAuthSecret() {
  const configured = String(process.env.AUTH_SECRET || process.env.SESSION_SECRET || '').trim();
  if (configured) return configured;

  const seed = String(
    process.env.NETLIFY_DB_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.DB_PASSWORD ||
    'unidos-soms-local-dev-secret'
  );
  return crypto.createHash('sha256').update(`soms-auth:${seed}`).digest('hex');
}

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(String(input || ''), 'base64url').toString('utf8');
}

function signSessionToken(payload, ttlSeconds = DEFAULT_TTL_SECONDS) {
  const userId = resolvePositiveInt(payload?.userId ?? payload?.id);
  if (!userId) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(
    JSON.stringify({
      sub: userId,
      role: String(payload?.role || 'OFFICER'),
      iat: nowSec,
      exp: nowSec + ttlSeconds,
    })
  );
  const signingInput = `${header}.${body}`;
  const signature = crypto
    .createHmac('sha256', getAuthSecret())
    .update(signingInput)
    .digest('base64url');

  return `${signingInput}.${signature}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3) return null;

  const [header, body, sig] = parts;
  if (!header || !body || !sig) return null;

  const signingInput = `${header}.${body}`;
  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(signingInput)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(body));
    const userId = resolvePositiveInt(parsed?.sub);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!userId || !parsed?.exp || Number(parsed.exp) < nowSec) {
      return null;
    }
    return {
      userId,
      role: String(parsed.role || ''),
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader) {
  const map = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return map;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      map[key] = decodeURIComponent(val);
    } catch {
      map[key] = val;
    }
  }
  return map;
}

function extractTokenFromRequest(req) {
  const authHeader = String(req?.headers?.authorization || '');
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req?.headers?.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function attachAuth(req, _res, next) {
  const token = extractTokenFromRequest(req);
  req.auth = token ? verifySessionToken(token) : null;
  next();
}

function setSessionCookie(res, req, token, rememberMe = false) {
  if (!token) return;
  const maxAge = rememberMe ? REMEMBER_TTL_SECONDS : DEFAULT_TTL_SECONDS;
  const isHttps =
    Boolean(req?.secure) ||
    String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase() === 'https';

  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAge}`,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res, req) {
  const isHttps =
    Boolean(req?.secure) ||
    String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase() === 'https';

  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

async function loadAuthenticatedActor(userId) {
  const safeId = resolvePositiveInt(userId);
  if (!safeId) return null;
  const res = await db.query(
    `SELECT u.id, u.email, u.role, u.status,
            a.id AS adviser_id, COALESCE(a.is_coordinator, false) AS is_coordinator,
            s.id AS student_id
       FROM users u
  LEFT JOIN advisers a ON a.user_id = u.id
  LEFT JOIN students s ON s.user_id = u.id
      WHERE u.id = $1
      LIMIT 1`,
    [safeId]
  );
  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    status: row.status,
    adviserId: row.adviser_id || null,
    isCoordinator: Boolean(row.is_coordinator),
    studentId: row.student_id || null,
    isAdmin: row.role === 'ADMIN',
    isAdminOrCoordinator: row.role === 'ADMIN' || Boolean(row.is_coordinator),
    isAdviser: row.role === 'ADVISER',
  };
}

async function requireAuth(req, res, next) {
  try {
    if (!req.auth?.userId) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    const actor = await loadAuthenticatedActor(req.auth.userId);
    if (!actor) {
      return res.status(401).json({ error: 'Session is invalid. Please sign in again.' });
    }
    if (actor.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Your account is not active.' });
    }
    req.actor = actor;
    return next();
  } catch (err) {
    console.error('[AUTH ERROR]', err);
    return res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

async function requireAuthAllowInactive(req, res, next) {
  try {
    if (!req.auth?.userId) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    const actor = await loadAuthenticatedActor(req.auth.userId);
    if (!actor) {
      return res.status(401).json({ error: 'Session is invalid. Please sign in again.' });
    }
    if (!['ACTIVE', 'INACTIVE'].includes(actor.status)) {
      return res.status(403).json({ error: 'Your account is not active.' });
    }
    req.actor = actor;
    return next();
  } catch (err) {
    console.error('[AUTH ERROR]', err);
    return res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

async function requireAdmin(req, res, next) {
  return requireAuth(req, res, () => {
    if (!req.actor?.isAdminOrCoordinator) {
      return res.status(403).json({ error: 'Student Affairs Admin or Coordinator access is required.' });
    }
    return next();
  });
}

async function requireAdviserOrAdmin(req, res, next) {
  return requireAuth(req, res, () => {
    if (!req.actor?.isAdminOrCoordinator && !req.actor?.isAdviser) {
      return res.status(403).json({ error: 'Faculty Adviser or Admin access is required.' });
    }
    return next();
  });
}

module.exports = {
  SESSION_COOKIE_NAME,
  DEFAULT_TTL_SECONDS,
  REMEMBER_TTL_SECONDS,
  signSessionToken,
  verifySessionToken,
  attachAuth,
  setSessionCookie,
  clearSessionCookie,
  loadAuthenticatedActor,
  requireAuth,
  requireAuthAllowInactive,
  requireAdmin,
  requireAdviserOrAdmin,
};
