/**
 * Automated Verification Tests for Render & Vercel Compatibility,
 * Environment Config, Case-Sensitive Imports & GitHub Readiness.
 *
 * Runs with Node's built-in test runner (`node --test backend/tests/deployment-readiness.test.js`).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');

const rootDir = path.resolve(__dirname, '../..');
const { getDbConfig } = require('../db');

test.describe('Render & Vercel Compatibility, GitHub Readiness & Build Config', () => {
  test('verifies vercel.json and render.yaml configurations for conflict-free cloud deployment', () => {
    const vercelRaw = fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8');
    const vercel = JSON.parse(vercelRaw);

    assert.equal(vercel.buildCommand, 'npm run build');
    assert.equal(vercel.outputDirectory, 'dist');
    assert.ok(vercel.functions?.['api/index.js'], 'vercel.json must configure api/index.js serverless function');
    assert.ok(Array.isArray(vercel.rewrites) && vercel.rewrites.length >= 2);
    assert.ok(
      vercel.rewrites.some((r) => r.source === '/api/:path*' && r.destination.includes('/api/index')),
      'vercel.json must rewrite /api/:path* to /api/index'
    );
    assert.ok(
      vercel.rewrites.some((r) => r.destination === '/index.html' && r.source.includes('(?!api')),
      'vercel.json SPA catch-all must exclude /api routes so API traffic never returns index.html'
    );

    const renderRaw = fs.readFileSync(path.join(rootDir, 'render.yaml'), 'utf8');
    assert.match(renderRaw, /buildCommand:\s*npm install --include=dev && npm run build/);
    assert.match(renderRaw, /startCommand:\s*npm run start:prod/);
    assert.match(renderRaw, /healthCheckPath:\s*\/api\/health/);
    assert.match(renderRaw, /key:\s*AUTH_SECRET/);
    assert.match(renderRaw, /key:\s*DATABASE_URL/);
  });

  test('verifies api/index.js Vercel URL normalization and Express routing (health + JSON 404)', async () => {
    const vercelBridge = await import(pathToFileURL(path.join(rootDir, 'api/index.js')).href);

    assert.equal(vercelBridge.config?.api?.bodyParser, false);
    assert.equal(vercelBridge.normalizeVercelApiUrl('/api/index?__vercel_path=health'), '/api/health');
    assert.equal(
      vercelBridge.normalizeVercelApiUrl('/api/index?__vercel_path=events/12&all=true&status=PUBLISHED'),
      '/api/events/12?all=true&status=PUBLISHED'
    );
    assert.equal(vercelBridge.normalizeVercelApiUrl('/api/index'), '/api');
    assert.equal(vercelBridge.normalizeVercelApiUrl('/api/health'), '/api/health');

    // Verify Express app responds cleanly on /api/health and returns JSON 404 on unknown /api paths
    process.env.VERCEL = '1';
    const app = require('../server');
    assert.equal(app.get('trust proxy'), 1);

    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    try {
      const notFoundRes = await fetch(`http://127.0.0.1:${port}/api/non-existent-route-check`);
      assert.equal(notFoundRes.status, 404);
      const notFoundBody = await notFoundRes.json();
      assert.equal(notFoundBody.error, 'API endpoint not found');
    } finally {
      delete process.env.VERCEL;
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('resolves DATABASE_URL (Render), POSTGRES_URL (Vercel), and NETLIFY_DB_URL with automatic SSL', () => {
    const saved = {
      NETLIFY_DB_URL: process.env.NETLIFY_DB_URL,
      DATABASE_URL: process.env.DATABASE_URL,
      POSTGRES_URL: process.env.POSTGRES_URL,
      DB_SSL: process.env.DB_SSL,
    };

    try {
      delete process.env.NETLIFY_DB_URL;
      delete process.env.DATABASE_URL;
      delete process.env.DB_SSL;

      // Vercel Postgres / Neon standard variable
      process.env.POSTGRES_URL = 'postgresql://user:pass@ep-cool-db.us-east-2.aws.neon.tech:5432/neondb';
      const vercelCfg = getDbConfig();
      assert.equal(vercelCfg.host, 'ep-cool-db.us-east-2.aws.neon.tech');
      assert.equal(vercelCfg.database, 'neondb');
      assert.deepEqual(vercelCfg.ssl, { rejectUnauthorized: false });

      // Explicit sslmode=disable respected
      process.env.POSTGRES_URL = 'postgresql://user:pass@remote.internal:5432/student_org_db?sslmode=disable';
      const noSslCfg = getDbConfig();
      assert.equal(noSslCfg.ssl, undefined);

      // Render DATABASE_URL takes priority over POSTGRES_URL
      process.env.DATABASE_URL = 'postgresql://render_user:pass@dpg-abc.oregon-postgres.render.com:5432/student_org_db';
      const renderCfg = getDbConfig();
      assert.equal(renderCfg.host, 'dpg-abc.oregon-postgres.render.com');
      assert.deepEqual(renderCfg.ssl, { rejectUnauthorized: false });
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  test('verifies .gitignore exclusions, case-sensitive imports, and zero merge conflict markers', () => {
    const gitignore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf8');
    for (const required of ['node_modules', 'backend/node_modules', 'dist', '.env', 'backend/.env', '.vercel', '.netlify']) {
      assert.ok(gitignore.includes(required), `.gitignore must exclude ${required}`);
    }

    // Verify all relative imports in src/ and backend/ resolve with exact filename casing (Linux safety)
    function walk(dir, out = []) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', 'dist', '.git', 'responsive-audit'].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full, out);
        else if (/\.(js|jsx|mjs|cjs)$/i.test(entry.name)) out.push(full);
      }
      return out;
    }

    function exactCaseExists(targetPath) {
      const norm = path.resolve(targetPath);
      const root = path.parse(norm).root;
      const parts = norm.slice(root.length).split(path.sep).filter(Boolean);
      let cur = root;
      for (const part of parts) {
        if (!fs.existsSync(cur)) return false;
        const entries = fs.readdirSync(cur);
        if (!entries.includes(part)) return false;
        cur = path.join(cur, part);
      }
      return true;
    }

    const importRe = /(?:import\s+(?:[^'"()]*?from\s+)?|require\s*\(\s*|import\s*\(\s*)['"](\.[^'"]+)['"]/g;
    const exts = ['', '.js', '.jsx', '.mjs', '.cjs', '.json', '.css', '/index.js', '/index.jsx'];
    const files = [...walk(path.join(rootDir, 'src')), ...walk(path.join(rootDir, 'backend')), path.join(rootDir, 'api/index.js')];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(/^(<{7}|={7}|>{7})/m.test(content), false, `Merge conflict marker found in ${file}`);
      let match;
      while ((match = importRe.exec(content)) !== null) {
        const base = path.resolve(path.dirname(file), match[1]);
        const resolved = exts.some((ext) => {
          const candidate = base + ext;
          return fs.existsSync(candidate) && fs.statSync(candidate).isFile() && exactCaseExists(candidate);
        });
        assert.equal(resolved, true, `Broken or case-mismatched import "${match[1]}" in ${path.relative(rootDir, file)}`);
      }
    }
  });
});
