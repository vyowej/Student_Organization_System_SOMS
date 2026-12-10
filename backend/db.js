/**
 * Database Connection & Schema Link Module (backend/db.js)
 *
 * Connects the Express backend to PostgreSQL and links directly to the
 * canonical SQL schema in ../database/student_org_db.sql.
 */
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const envPath = path.join(__dirname, '.env');
const envExamplePath = path.join(__dirname, '.env.example');

function isCloudEnvironment() {
  return Boolean(
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NETLIFY_DB_URL ||
    process.env.RENDER ||
    process.env.RAILWAY_ENVIRONMENT ||
    process.env.FLY_APP_NAME ||
    process.env.VERCEL ||
    process.env.NETLIFY ||
    process.env.DYNO
  );
}

/**
 * Ensures backend/.env exists locally by copying backend/.env.example when missing,
 * then loads environment variables quietly. Skips file creation in cloud runtimes.
 */
function ensureEnvFile() {
  let created = false;
  if (!isCloudEnvironment() && !fs.existsSync(envPath) && fs.existsSync(envExamplePath)) {
    fs.copyFileSync(envExamplePath, envPath);
    created = true;
  }
  if (fs.existsSync(envPath)) {
    require('dotenv').config({ path: envPath, quiet: true });
  }
  return { envPath, created };
}

function shouldUseSsl(connectionString, host) {
  if (process.env.DB_SSL !== undefined) {
    return String(process.env.DB_SSL).toLowerCase() === 'true';
  }
  if (connectionString) {
    try {
      const parsed = new URL(connectionString);
      if (parsed.searchParams.get('sslmode') === 'disable') return false;
      return !['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
    } catch {
      return true;
    }
  }
  return Boolean(host && !['localhost', '127.0.0.1', '::1'].includes(host));
}

/**
 * Returns normalized PostgreSQL connection settings resolved from DATABASE_URL /
 * POSTGRES_URL / NETLIFY_DB_URL (Render, Vercel Postgres, Neon, Supabase, Railway,
 * Heroku, Fly.io) or individual DB_* vars.
 */
function getDbConfig() {
  const connectionString = String(
    process.env.NETLIFY_DB_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL || ''
  ).trim();
  const poolDefaults = {
    max: parseInt(process.env.DB_POOL_MAX, 10) || 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  };

  if (connectionString) {
    let parsedDbName = 'postgres';
    let parsedHost = 'remote';
    let parsedPort = 5432;
    let parsedUser = 'postgres';
    try {
      const parsed = new URL(connectionString);
      parsedDbName = parsed.pathname.replace(/^\//, '') || 'postgres';
      parsedHost = parsed.hostname || 'remote';
      parsedPort = parseInt(parsed.port, 10) || 5432;
      parsedUser = decodeURIComponent(parsed.username || 'postgres');
    } catch {
      // keep safe defaults if URL parsing fails
    }
    return {
      ...poolDefaults,
      connectionString,
      database: parsedDbName,
      host: parsedHost,
      port: parsedPort,
      user: parsedUser,
      ...(shouldUseSsl(connectionString, parsedHost) ? { ssl: { rejectUnauthorized: false } } : {}),
    };
  }

  const host = process.env.DB_HOST || 'localhost';
  return {
    ...poolDefaults,
    user: process.env.DB_USER || process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    host,
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    database: process.env.DB_NAME || process.env.DB_DATABASE || 'student_org_db',
    ...(shouldUseSsl('', host) ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

ensureEnvFile();

// Primary database folder and SQL schema path (../database/student_org_db.sql)
const DATABASE_DIR = path.resolve(__dirname, '../database');
const PRIMARY_SCHEMA_PATH = path.resolve(DATABASE_DIR, 'student_org_db.sql');
const SCHEMA_PATH = PRIMARY_SCHEMA_PATH;

// Configure PostgreSQL connection pool using environment variables from backend/.env
const pool = new Pool(getDbConfig());

// Log when a client connects or encounters an unexpected idle error
pool.on('connect', () => {
  console.log('Connected to PostgreSQL database');
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle PostgreSQL client:', err);
});

/**
 * Verifies active PostgreSQL connectivity and checks that the linked
 * SQL schema file in ../database/student_org_db.sql is present.
 */
async function testConnection() {
  const schemaExists = fs.existsSync(SCHEMA_PATH);
  try {
    const res = await pool.query('SELECT NOW() as current_time, current_database() as db_name');
    return {
      connected: true,
      database: res.rows[0].db_name,
      timestamp: res.rows[0].current_time,
      databaseDir: DATABASE_DIR,
      schemaPath: SCHEMA_PATH,
      schemaExists,
    };
  } catch (err) {
    return {
      connected: false,
      error: err.message,
      databaseDir: DATABASE_DIR,
      schemaPath: SCHEMA_PATH,
      schemaExists,
    };
  }
}

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
  testConnection,
  ensureEnvFile,
  getDbConfig,
  DATABASE_DIR,
  SCHEMA_PATH,
};
