# Student Organization Management System (SOMS) — UNIDOS

**UNIDOS** is Western Mindanao State University's unified platform for managing accredited student organizations, officer hierarchies, faculty advisers, event proposals, compliance documents, attendance tracking, and institutional analytics.

---

## Quick Start for Teammates (Local Setup)

### Prerequisites
- **Node.js** `20.19+` or `22.12+` (with `npm`)
- **PostgreSQL** `14+` running locally

### Clone & Run (2 Commands)

```bash
git clone <your-repo-url>
cd Student_Organization_System_SOMS
npm install
npm start
```

Running `npm install` automatically installs both root frontend and `backend/` dependencies and creates `backend/.env` from `backend/.env.example` if missing. Running `npm start` automatically:
1. Verifies frontend and backend dependencies are installed.
2. Creates PostgreSQL database `student_org_db`, applies `database/student_org_db.sql`, runs incremental schema updates, and seeds official WMSU colleges, departments, programs, organizations, and default accounts.
3. Starts the Express API ([http://localhost:5000](http://localhost:5000)) and Vite React frontend ([http://localhost:5173](http://localhost:5173)).

- **Frontend App**: [http://localhost:5173](http://localhost:5173)
- **Backend API**: [http://localhost:5000](http://localhost:5000)
- **Health Check**: [http://localhost:5000/api/health](http://localhost:5000/api/health)

> **Different local PostgreSQL password?** Edit `DB_USER` and `DB_PASSWORD` in `backend/.env` (defaults: `postgres` / `postgres` on `localhost:5432`), then run `npm start`.

---

## Gmail OTP Setup (Optional for Password Reset Emails)

Password reset OTP emails use real **Gmail / Google Workspace SMTP** to `@wmsu.edu.ph` inboxes. To enable live email sending, add a Google account with 2-Step Verification and a 16-character App Password ([myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords)) to `backend/.env` (or your cloud host's environment variables):

```env
GMAIL_USER=your.account@wmsu.edu.ph
GMAIL_APP_PASSWORD=xxxx xxxx xxxx xxxx
MAIL_FROM_NAME=UNIDOS | WMSU Student Organizations
```

---

## Default Seed Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| **Student Affairs Admin** | `admin@wmsu.edu.ph` | `admin123` |
| **Coordinator / Adviser** | `marjorie.rojas@wmsu.edu.ph` | `adviser123` |
| **Prepared Faculty Advisers** | `adviser.<slug>.<id>@wmsu.edu.ph` | `adviser123` |

Students can register directly at `/register` using an official `@wmsu.edu.ph` email address.

---

## Deployment Guides

UNIDOS supports **single-service unified deploys** (Express serves both `/api/*` and the built Vite `dist/` SPA) and **split-origin deploys** (Vercel/Netlify frontend + Render/Railway API).

### Option 1: Render (1-Click Full-Stack Blueprint)
1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint** and select this repository (`render.yaml` provisions both the Node Web Service and Managed PostgreSQL database automatically).
3. *(Optional)* Add `GMAIL_USER` and `GMAIL_APP_PASSWORD` in Environment Variables for live OTP emails.

### Option 2: Railway / Fly.io / Docker / VPS
1. Provision a PostgreSQL database (Railway Postgres, Neon, Supabase, or local Postgres) and set `DATABASE_URL` (SSL is enabled automatically for remote hosts).
2. Deploy via the included `Dockerfile`, or use:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm run start:prod` (or `npm start` with `NODE_ENV=production`)
   - **Health Check**: `/api/health`

### Option 3: Vercel or Netlify (Frontend) + Render/Railway (Backend)
1. Deploy the backend on Render or Railway with `DATABASE_URL` and set `CORS_ORIGIN=https://your-frontend-domain.vercel.app`.
2. Deploy the frontend on **Vercel** (`vercel.json` included) or **Netlify** (`netlify.toml` included):
   - **Build Command**: `npm run build`
   - **Output / Publish Directory**: `dist`
   - **Environment Variable**: `VITE_API_URL=https://your-backend-api-url.onrender.com`

---

## Project Structure

```text
Student_Organization_System_SOMS/
├── backend/                  # Express 5 REST API & PostgreSQL pool
│   ├── routes/               # Modular API routers (users, orgs, events, attendance, etc.)
│   ├── db.js                 # PostgreSQL pool (supports DATABASE_URL + SSL & local DB_*)
│   ├── init-db.js            # Automated schema, migrations, & canonical WMSU seeder
│   ├── mailer.js             # Real Gmail / Google Workspace SMTP OTP mailer
│   ├── notificationsHelper.js# Centralized notification & audit logging engine
│   ├── officerPermissions.js # 8-tier officer authority matrix enforcement
│   └── server.js             # Express entry point (API + static SPA in production)
├── database/
│   └── student_org_db.sql    # Canonical PostgreSQL schema, triggers, indexes, & seed data
├── scripts/
│   ├── dev.js                # Unified local dev runner (and production fallback)
│   └── ensure-env.js         # Safe local backend/.env bootstrapper
├── src/                      # React 19 + Vite 8 Frontend (route code-split)
│   ├── components/           # Shared UI kit, layouts, modals, tables, & auth guards
│   ├── context/              # AuthContext & PortalDataContext
│   ├── data/                 # Navigation, permissions, hierarchy, & workspace helpers
│   ├── lib/apiBase.js        # Split-deployment VITE_API_URL fetch bridge
│   └── pages/                # Public, Officer, Adviser, & Admin portal pages
├── Dockerfile                # Multi-stage Node 22 Alpine container image
├── netlify.toml              # Netlify SPA build & redirect config
├── render.yaml               # Render full-stack Blueprint (Web Service + PostgreSQL)
├── vercel.json               # Vercel SPA rewrite & asset caching config
└── vite.config.js            # Vite 8 config with /api proxy & vendor chunk splitting
```

---

## Available NPM Scripts

| Command | Action |
| :--- | :--- |
| `npm start` / `npm run dev` | Starts Express API (`:5000`) and Vite frontend (`:5173`) locally (auto-boots production mode on cloud hosts) |
| `npm run start:prod` | Runs the production Express server (`backend/server.js`, serving `/api/*` + `dist/`) |
| `npm run build` | Builds the code-split production frontend into `dist/` |
| `npm run lint` | Runs `oxlint` static analysis across the codebase |
| `npm run db:init` | Initializes/synchronizes PostgreSQL schema and canonical WMSU seed data |
| `npm run backend` | Runs the Express API server standalone |
| `npm run dev:vite` | Runs the Vite dev server standalone |
