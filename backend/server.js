/**
 * SOMS Express Backend Server (backend/server.js)
 *
 * Entry point for the Student Organization Management System REST API.
 * Mounts all resource routers and verifies the link to PostgreSQL and
 * ../database/student_org_db.sql on startup.
 */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const { pool, testConnection, SCHEMA_PATH, getDbConfig } = require('./db');
const { ensureDatabaseReady, formatDatabaseHint } = require('./init-db');
const { isMailerConfigured, getMailerProvider } = require('./mailer');
const { attachAuth } = require('./auth');

const app = express();
app.set('trust proxy', 1);

// Configurable CORS: supports split deploys (Vercel/Netlify frontend + Render/Railway API)
const allowedOrigins = String(process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(attachAuth);

// ============================================================
// [GOOGLE DRIVE API PLACEHOLDER — IMAGE & FILE STORAGE]
// Insert Google Drive API client setup and upload route here
// when connecting Google Drive for organization logos, event
// banners, and supporting documents.
//
// Example placeholder space:
//
//
//
// ============================================================

// Mount REST API route modules mapped to database/student_org_db.sql tables
app.use('/api/users', require('./routes/users'));
app.use('/api/organizations', require('./routes/organizations'));
app.use('/api/events', require('./routes/events'));
app.use('/api/members', require('./routes/members'));
app.use('/api/academic', require('./routes/academic'));
app.use('/api/attendance', require('./routes/attendance'));
app.use('/api/documents', require('./routes/documents'));
app.use('/api/announcements', require('./routes/announcements'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/advisers', require('./routes/advisers'));
app.use('/api/audit-logs', require('./routes/auditLogs'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/rbac', require('./routes/rbac'));

// Health & database schema link diagnostic endpoint
app.get('/api/health', async (req, res) => {
  const dbStatus = await testConnection();
  res.json({
    status: dbStatus.connected ? 'healthy' : 'degraded',
    api: 'running',
    database: dbStatus,
    mailer: {
      provider: getMailerProvider(),
      configured: isMailerConfigured(),
    },
  });
});

// Return consistent JSON 404 for unknown API paths across Render, Vercel, Netlify, and local dev
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Unified single-service production support: serve built Vite SPA (`../dist`) when present
// (Skip inside Vercel / Netlify Functions / AWS Lambda where the CDN serves static files directly)
const IS_SERVERLESS = Boolean(process.env.NETLIFY || process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const FRONTEND_DIST_DIR = path.resolve(__dirname, '../dist');
const FRONTEND_INDEX_FILE = path.join(FRONTEND_DIST_DIR, 'index.html');

if (!IS_SERVERLESS && fs.existsSync(FRONTEND_INDEX_FILE)) {
  app.use(
    express.static(FRONTEND_DIST_DIR, {
      maxAge: '1y',
      immutable: true,
      index: false,
    })
  );
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(FRONTEND_INDEX_FILE);
  });
} else {
  app.get('/', (req, res) => {
    res.send('SOMS API is running...');
  });
}

// Start HTTP server after automatically ensuring PostgreSQL database & schema are ready
const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    const dbReady = await ensureDatabaseReady({ quietIfReady: true, alwaysSyncSeed: false });
    console.log(
      `[AUTO-DB] PostgreSQL database "${dbReady.database}" ready (${dbReady.stats.tables} tables, ${dbReady.stats.organizations} organizations).`
    );
  } catch (dbErr) {
    console.error(`[DATABASE NOTICE] Auto-setup skipped (${dbErr.message}).`);
    const hint = formatDatabaseHint(dbErr, getDbConfig());
    if (hint) {
      console.error(hint);
    } else {
      console.error('Run "npm run db:init" once PostgreSQL is ready.');
    }
  }

  const server = http.createServer(app);

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[SERVER ERROR] Port ${PORT} is already in use. Stop the conflicting process or change PORT in backend/.env.`);
    } else {
      console.error(`[SERVER ERROR] Failed to start backend on port ${PORT}:`, err.message);
    }
    process.exit(1);
  });

  server.listen(PORT, '0.0.0.0', async () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Linked Database Schema: ${SCHEMA_PATH}`);
    if (fs.existsSync(FRONTEND_INDEX_FILE)) {
      console.log(`Serving built frontend from: ${FRONTEND_DIST_DIR}`);
    }

    const dbStatus = await testConnection();
    if (dbStatus.connected) {
      console.log(`Database Connected: successfully linked to "${dbStatus.database}"`);
    } else {
      console.log(`Database Notice: Not connected yet (${dbStatus.error}).`);
    }
  });

  const gracefulShutdown = (signal) => {
    console.log(`[SERVER] Received ${signal}. Closing HTTP server and PostgreSQL pool...`);
    server.close(() => {
      pool.end().finally(() => process.exit(0));
    });
  };
  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => gracefulShutdown('SIGINT'));

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = app;

