# KrGo 2.0 — Living Project Continuation & Architecture Log

> **Purpose:** Single source of truth for everything built, changed, verified, and pending in **KrGo 2.0**, designed so you can switch machines or start a new AI/developer session without re-explaining the codebase, infrastructure, or history.
>
> **Living Document Rule (Read First on Any Machine):**
> 1. Read this file (alongside [PRODUCTION_RUNBOOK.md](./PRODUCTION_RUNBOOK.md) and [API_DOCUMENTATION.md](./API_DOCUMENTATION.md)) at the start of every session before making changes.
> 2. **Update this file** at the end of every meaningful task, architectural decision, migration, or deployment step—updating Section 7 (`Current Live Status & Immediate Next Actions`) and appending a dated entry to Section 8.
> 3. **NEVER write secrets** into this file (no `DATABASE_URL`, `BETTER_AUTH_SECRET`, `OWNER_BOOTSTRAP_TOKEN`, SMTP passwords, API keys, or bootstrap passwords).

---

## 1. Quick Context When Switching Systems

1. **Clone / Pull repo** (`https://github.com/krgo427/KrGo`, branch `main`).
2. **Recreate local un-committed env files** (never stored in Git):
   - Frontend root `.env` (see [.env.example](./.env.example)): `VITE_API_BASE_URL` (e.g. `http://localhost:5000` locally, `https://api.krgo.in` on Vercel).
   - Backend `backend/.env` (see [backend/.env.example](./backend/.env.example)): `DATABASE_URL`, `BETTER_AUTH_SECRET` (>=32 chars), `BETTER_AUTH_URL`, `CORS_ORIGIN`, `DB_SSL_MODE`, `REDIS_URL`, optional SMTP vars.
3. **Install & verify locally:**
   - Root frontend: `npm install`, `npm run build`, `npm run lint`
   - Backend: `npm install --prefix backend`, `npm run typecheck --prefix backend`, `npm test --prefix backend`, `npm run build --prefix backend`
   - Optional local Valkey for worker tests: `docker compose up -d` ([docker-compose.yml](./docker-compose.yml))

---

## 2. Target & Implemented Production Architecture

```text
   https://krgo.in (Vercel Free — React 19 + Vite SPA)
           │  cookie-authenticated HTTPS calls (`credentials: "include"`)
           ▼
   https://api.krgo.in (Render Free Web Service `krgo-api` — Express 5 + TypeScript)
           ├── Better Auth (`/api/auth/*`) + RBAC + Zod + Pino redaction + Audit Logs
           ├── Business Modules (`/api/v1/*`) + Legacy `/api/leads` + Inline Email Fallback
           │
           ▼
   Supabase Free PostgreSQL (IPv4 Session Pooler :5432) via Drizzle ORM (`node-postgres`)

   [Deferred / Optional Paid or Self-Hosted Tier]:
   `REDIS_URL` + BullMQ Worker (`backend/src/worker.ts`) are intentionally NOT run in the
   $0 production setup because Render Background Workers require paid tiers and an active
   REDIS_URL without a worker prevents inline SMTP email fallback.
```

- **Strict Architectural & Cost Rules Already Enforced:**
  - **Strict $0 / Free-Tier Budget:** Do **not** require paid Render Background Workers, paid Render Valkey, or paid add-ons. Keep `REDIS_URL` **unset** on `krgo-api` in Render so lead notifications run via built-in inline SMTP fallback.
  - Single Express app (`backend/src/app.ts`), single HTTP entrypoint (`backend/src/server.ts`), single worker entrypoint (`backend/src/worker.ts`), single PostgreSQL `pg.Pool` (`backend/src/db/index.ts`).
  - Frontend must **never** query Supabase directly from the browser (`src/utils/apiClient.js` talks strictly to Express API). Direct browser Supabase usage and legacy hardcoded `ADMIN123` auth were completely removed in commit `5464b56`.
  - Render serves API-only JSON routes (no static `dist/index.html` serving on Express).
  - Never run `drizzle-kit push`, `DROP TABLE`, `TRUNCATE`, or apply `0005_rls_lockdown_ready.sql` until owner login, cleanup, and API cutover checks are confirmed.

---

## 3. Repository Milestone Timeline (Verified in Git)

### A. Commit `5464b56` — Core KrGo 2.0 Backend, CRM, Billing, AI & Frontend API Cutover
- Replaced legacy JS server (`backend/src/app.js`) with Express 5 TypeScript backend (`backend/src/app.ts`, `server.ts`, `worker.ts`, `config/env.ts`, `config/logger.ts`).
- Configured Drizzle ORM baseline under `backend/src/db/schema/` (`production.ts`, `auth.ts`, `audit.ts`, `crm.ts`, `billing.ts`, `ai.ts`, `relations.ts`, `index.ts`) and reviewed SQL migrations `0001` through `0006`.
- Integrated Better Auth `1.7.29` (`backend/src/auth/auth.ts`), disabled public signup by default (`disableSignUp: true`), implemented 6-role RBAC (`owner`, `admin`, `sales_ops`, `finance`, `viewer`, `service_agent` in `backend/src/auth/permissions.ts`), authorization middleware (`requireAuth.ts`, `rbac.ts`), and `audit_logs` service (`backend/src/audit/auditService.ts`).
- Built authenticated `/api/v1/*` backend modules:
  - `clients`, `requests`, `leads` (CRM pipeline + explainable scoring), `followups`, `invoices` (server-side calculation + void/archive rules), `payments`, `billingSettings`, `trash`, `dashboard`, plus `/api/v1/public/leads`.
- Added Valkey + BullMQ background queue & idempotent processors (`backend/src/workers/queues.ts`, `processors.ts`), `LOG_NOTIFICATION` & `FOLLOW_UP_DUE`.
- Added AI foundation & SSRF-protected outbound crawler (`backend/src/ai/*`, `backend/src/utils/ssrfGuard.ts`) with approval gating (`ai_runs`, `ai_approval_requests`).
- Migrated all React admin pages (`AdminLayout.jsx`, `Dashboard.jsx`, `Clients.jsx`, `Requests.jsx`, `Leads.jsx`, `Billing.jsx`, `Trash.jsx`, `Contact.jsx`) to `src/utils/apiClient.js`; removed browser Supabase client and `ADMIN123`.
- Added deployment artifacts: `render.yaml`, `backend/Dockerfile`, `backend/.dockerignore`, `vercel.json`, `PRODUCTION_RUNBOOK.md`, `API_DOCUMENTATION.md`.

### B. Commit `23ca207` — Render Deployment Recovery & Connection Hardening
- Renamed legacy backend package cleanly to `krgo-backend` (`backend/package.json`, lockfiles).
- Fixed TypeScript build dependencies (`@types/cors`, `@types/express`) and Render build/start configuration (`cd backend && npm ci --include=dev && npm run build`, `cd backend && npm start`).
- Added IPv4-first DNS resolution (`dns.setDefaultResultOrder("ipv4first")`) and Supabase Session Pooler inspection (`describeDatabaseTarget`) in `backend/src/db/index.ts` to fix Render IPv6 `ENETUNREACH :5432` errors.
- Eliminated duplicate `pg.Pool` creation by wiring legacy `/api/leads` (`backend/src/routes/leadsRouter.js`) to the shared pool; made `/ready` strictly read-only (`SELECT 1`); verified Express 5 Better Auth wildcard `/api/auth/*splat` and `/api/v1/auth/me`.
- Removed frontend static file dependency from Render API deployment.

### C. Commit `9b8a6c2` (Current `HEAD` & `origin/main`) — Temporary One-Time Web Owner Bootstrap + Security Review Fixes
Because the Render plan has no interactive Shell access for running `npm run auth:bootstrap-owner --prefix backend`, a secure one-time web bootstrap flow was implemented and security-hardened:
- **Backend (`backend/src/modules/bootstrapOwner/` & `scripts/bootstrapOwner.ts`):**
  - `GET /api/v1/bootstrap-owner/status` and `POST /api/v1/bootstrap-owner`.
  - Requires Render env var `OWNER_BOOTSTRAP_TOKEN` (>=32 chars); fails closed with `403 BOOTSTRAP_DISABLED` when unset.
  - Strictly header-only token via `X-Bootstrap-Token` (no body/query fallback), verified with SHA-256 + `crypto.timingSafeEqual`.
  - Router enforces HTTPS first in production (`403 HTTPS_REQUIRED` via `req.secure` or `x-forwarded-proto`), before strict rate limiting (`createBootstrapRateLimiter`: max 5 requests per 15 min) and Zod validation (`validateRequest`).
  - Runs inside `db.transaction` + transaction-scoped PostgreSQL advisory lock `pg_advisory_xact_lock(904271001)`.
  - Uses Better Auth `drizzleAdapter` (`transaction: false` -> runs on same `PgTransaction` `tx`) with `autoSignIn: false` (prevents stray `session` creation during bootstrap), updates `user.role = "owner"`, and writes `OWNER_BOOTSTRAPPED` to `audit_logs` atomically inside `tx`.
  - Consumed state is durably persisted in PostgreSQL (`user WHERE role = 'owner'` OR `audit_logs WHERE action = 'OWNER_BOOTSTRAPPED'`) and returns `409 BOOTSTRAP_ALREADY_CONSUMED` across restarts/concurrent calls.
- **Frontend (`src/pages/admin/OwnerSetup.jsx`, `src/App.jsx`):**
  - Route `/admin/setup` (served via Vercel SPA rewrite in `vercel.json`).
  - Holds token/password strictly in transient React state; submits via `X-Bootstrap-Token` header; clears sensitive inputs after creation; uses no storage, console logs, or query strings.
- **Tests:** 45 backend tests (`backend/tests/bootstrapOwnerHttp.test.ts` + 7 other test suites) covering missing/invalid/disabled token, HTTPS requirement, rate limit, `OPTIONS` CORS preflight, concurrent calls, restart persistence, `session.length === 0`, audit creation, and post-bootstrap login.

---

## 4. Database Schema & Migration Inventory

- **Original 6 Production Tables (unchanged):** `clients`, `contact_requests`, `leads`, `invoices`, `invoice_items` (FK `invoice_id -> invoices.id ON DELETE CASCADE`), `billing_settings`.
- **Reviewed Migrations in `backend/src/db/migrations/`:**
  1. `0001_better_auth.sql` — `user`, `session`, `account`, `verification`
  2. `0002_rbac_and_audit.sql` — `user.role` check constraint + `audit_logs`
  3. `0003_crm_and_soft_delete.sql` — `businesses`, `contacts`, `activities`, `follow_ups`, `deleted_at` columns
  4. `0004_billing_payments.sql` — `payments` ledger + invoice billing enhancements
  5. `0006_ai_foundation.sql` — `ai_runs`, `ai_approval_requests`
  *(Files `0001`, `0002`, `0003`, `0004`, `0006` are registered in `REVIEWED_MIGRATION_FILES` inside `backend/src/scripts/applyAuthMigrations.ts`.)*
- **Pending / Intentionally Unapplied Migration:**
  - `0005_rls_lockdown_ready.sql` — enables PostgreSQL RLS and adds `deny_all` policies for Supabase `anon`/`authenticated` browser roles across all 19 tables while keeping server Postgres access working. **Do NOT apply until owner login, admin portal verification, and bootstrap cleanup are confirmed.**

---

## 5. Key File Map

- **Deployment & Config:** [render.yaml](./render.yaml), [vercel.json](./vercel.json), [docker-compose.yml](./docker-compose.yml), [backend/Dockerfile](./backend/Dockerfile), [backend/src/config/env.ts](./backend/src/config/env.ts), [backend/src/config/logger.ts](./backend/src/config/logger.ts)
- **Backend Core:** [backend/src/app.ts](./backend/src/app.ts), [backend/src/server.ts](./backend/src/server.ts), [backend/src/worker.ts](./backend/src/worker.ts), [backend/src/db/index.ts](./backend/src/db/index.ts)
- **Auth / RBAC / Audit:** [backend/src/auth/auth.ts](./backend/src/auth/auth.ts), [backend/src/auth/permissions.ts](./backend/src/auth/permissions.ts), [backend/src/middleware/requireAuth.ts](./backend/src/middleware/requireAuth.ts), [backend/src/middleware/rbac.ts](./backend/src/middleware/rbac.ts), [backend/src/audit/auditService.ts](./backend/src/audit/auditService.ts)
- **Permanent CLI Bootstrap:** [backend/src/scripts/bootstrapOwner.ts](./backend/src/scripts/bootstrapOwner.ts) *(Temporary web bootstrap `/admin/setup` & `/api/v1/bootstrap-owner` removed on `2026-12-22`.)*
- **Business Modules:** `backend/src/modules/{clients,requests,leads,followups,invoices,payments,billingSettings,trash,dashboard}`
- **Frontend API Client & Admin:** [src/utils/apiClient.js](./src/utils/apiClient.js), [src/App.jsx](./src/App.jsx), `src/pages/admin/*`

---

## 6. Known Operational & Architectural Caveats

1. **Render PostgreSQL Host:** Render containers lack outbound IPv6 routing; `DATABASE_URL` in Render **must** use the Supabase **IPv4 Session Pooler** (`aws-0-<region>.pooler.supabase.com:5432`, username `postgres.<project_ref>`) with `DB_SSL_MODE=require`, NOT the direct `db.<ref>.supabase.co` hostname.
2. **Owner Uniqueness at DDL Level:** App-level `pg_advisory_xact_lock(904271001)` + `isBootstrapConsumedInDb` serialize all app bootstrap calls, while `0002_rbac_and_audit.sql` enforces `user.email` uniqueness and role `CHECK`. There is no Postgres partial unique index limiting `role = 'owner'` against manual SQL inserts bypassing app code.
3. **Production Verification Needed on Live Hosting:** Cross-origin login (`https://krgo.in` -> `https://api.krgo.in`) relies on `COOKIE_DOMAIN=.krgo.in`, `COOKIE_SAME_SITE=lax`, `CORS_ORIGIN=https://krgo.in`, and `BETTER_AUTH_URL=https://api.krgo.in`. Verify live cookie setting and `/api/v1/auth/me` immediately after owner creation.

---

## 7. Current Live Status & Immediate Next Actions (As of `2026-12-20`)

- **Git Status:** Temporary web bootstrap removed locally on `2026-12-22` (ready to commit & push to `origin/main`).
- **Automated Checks (Last Verified `2026-12-22`):** `vite build` passed, `backend` `tsc --noEmit` passed, `39/39` backend tests passed, `backend` `tsc` build passed. (`npm run lint` still reports 4 pre-existing unrelated errors in `backend/tests/aiAndSecurity.test.ts`, `src/components/Navbar.jsx`, and `src/context/ThemeContext.jsx`.)
- **Pending Checklist ($0 Production Path — Execute in Order):**
  1. [x] **Clean up `REDIS_URL` on Render `krgo-api` & verify live DB readiness ($0 inline mode):**
     - Verified live on `2026-12-20`: `GET https://api.krgo.in/health` -> `200`, `GET https://api.krgo.in/ready` -> `200` (`"db": "connected"`), `GET /api/v1/bootstrap-owner/status` -> `200` (`available: true, consumed: false`), CORS preflight `OPTIONS` -> `204`, `https://krgo.in/admin/setup` -> `200`.
  2. [x] **One-Time Owner Creation (`krishnapandey7772@gmail.com`) & Admin Sign-In:**
     - Completed on `2026-12-20 18:31 IST`: Owner logged in successfully via `https://krgo.in/admin`.
     - Verified live: `GET /api/v1/bootstrap-owner/status` -> `200` (`available: false, consumed: true`), `GET /api/v1/auth/me` (unauthenticated) -> `401 UNAUTHORIZED`, `POST /api/auth/sign-up/email` -> `400 EMAIL_PASSWORD_SIGN_UP_DISABLED`.
  3. [x] **Verify Admin Portal Modules in Production:**
     - Confirmed by owner on `2026-12-22`: Admin login and Clients, Requests, Leads, Billing, and Trash modules all work in production without failures (portal speed & UI polish flagged for upgrade).
  4. [x] **Mandatory Bootstrap Cleanup:**
     - Owner deleted `OWNER_BOOTSTRAP_TOKEN` from Render `krgo-api` Environment.
     - Removed temporary `/admin/setup` (`src/pages/admin/OwnerSetup.jsx`, route in `src/App.jsx`), `/api/v1/bootstrap-owner` (`backend/src/modules/bootstrapOwner/`, mount in `backend/src/app.ts`, `createBootstrapRateLimiter` in `rateLimit.ts`, `OWNER_BOOTSTRAP_TOKEN` references in `env.ts`/`logger.ts`/`backend/.env.example`, and `bootstrapOwnerHttp.test.ts`). Ready to commit & push to redeploy Render & Vercel.
  5. [x] **RLS Cutover (`0005_rls_lockdown_ready.sql`):** Applied by owner in Supabase SQL Editor on `2026-12-22` (confirmed successful).
  6. [x] **Admin Portal Speed + UI Overhaul (Phase 2):** Implemented SWR in-memory cache & route prefetching (`src/utils/adminCache.js`), shared dark-glass UI primitives (`src/components/admin/AdminUI.jsx`), and redesigned `AdminLayout`, `Dashboard`, `Clients`, `Requests`, `Leads`, `BillingApp`, and `Trash` (`2026-12-22`).
  7. [x] **Phase 3 — KrGo AI at Scale & Per-User Email (`2026-12-23`):** Implemented Gemini + Groq fallback AI gateway, lightweight RAG (`ai_knowledge_docs`), encrypted per-user Gmail sender settings (`user_email_settings`), Lead Detail AI Research & Outreach Drafter, and `/admin/ai` Approval Queue. *(Next: apply `0007_ai_and_user_email.sql` in Supabase SQL Editor and add `GEMINI_API_KEY` / `GROQ_API_KEY` in Render.)*

---

## 8. Ongoing Session & Change Log

> Append new entries at the top or bottom of this section whenever changes, deployments, or decisions occur. Keep secret values out of all entries.

### `2026-12-20` — Created Continuation Log (`KRGO_CONTINUATION_LOG.md`)
- Documented complete repository state synced at `9b8a6c2` (`main...origin/main`), database/migration inventory, temporary owner bootstrap design & review fixes, and pending production cutover checklist for seamless system switching.

### `2026-12-20` — Production Log Diagnosis: Render Valkey `ENOTFOUND`
- **Observed in Render API logs:** `GET /health` returns `200`, while `ioredis` in [backend/src/workers/queues.ts](./backend/src/workers/queues.ts) logs `Valkey queue producer connection error: getaddrinfo ENOTFOUND <render-valkey-internal-host>` every ~5 seconds.
- **Root cause:** `REDIS_URL` on Render `krgo-api` points to an unreachable internal Key Value hostname (`red-...`) — typically because the Valkey instance was suspended/deleted/recreated with a new ID, or `krgo-api` and `krgo-valkey` are in different Render regions/workspaces (Render internal `red-...` DNS only resolves within the same region and workspace).
- **Impact & Mitigation:** Core HTTP routes, `/health`, `/ready`, Better Auth, and `/api/v1/bootstrap-owner` continue functioning (`publicRoutes.ts` and `followups/service.ts` catch queue failures asynchronously), though BullMQ jobs (`krgo-notifications`, `krgo-followups`) cannot queue until fixed. Fix by updating `REDIS_URL` to a live same-region Render Valkey **Internal Key Value URL** (or temporarily unset `REDIS_URL` on `krgo-api` to use inline email fallback until Valkey is provisioned).
- **Files inspected:** `backend/src/workers/queues.ts`, `backend/src/server.ts`, `backend/src/worker.ts`, `backend/src/modules/leads/publicRoutes.ts`, `backend/src/modules/followups/service.ts`.
- **Next action:** Remove `REDIS_URL` from Render `krgo-api` to switch cleanly to $0 inline fallback mode, confirm `/ready`, and proceed with Owner Bootstrap.

### `2026-12-20` — Locked $0 / Strictly Free-Tier Production Architecture Decision
- **Constraint confirmed by owner:** Zero paid hosting/infrastructure (`$0/month` budget): Vercel Free (`https://krgo.in`) + Render Free Web Service (`krgo-api` / `https://api.krgo.in`) + Supabase Free PostgreSQL.
- **Implication:** Do **not** deploy paid Render Background Workers (`krgo-worker`) or paid Render Key Value (`krgo-valkey`). Keep `REDIS_URL` unset on `krgo-api` so lead confirmation emails automatically run inline via `sendConfirmationEmails` instead of sitting unconsumed in Redis or throwing `ENOTFOUND` logs.
- **Updated:** Sections 2 and 7 in [KRGO_CONTINUATION_LOG.md](./KRGO_CONTINUATION_LOG.md).

### `2026-12-20` — Production Deploy Log Update: Live on `https://api.krgo.in`, `/ready` Returning `503`
- **Observed in Render logs & live HTTP probes (`17:11 IST`):**
  - `GET https://api.krgo.in/health` -> `200` (`status: "ok"`), zero Valkey `ENOTFOUND` logs after deploy went live.
  - `GET https://api.krgo.in/ready` -> `503` (`status: "not_ready", db: "disconnected"`).
  - `GET https://api.krgo.in/api/v1/bootstrap-owner/status` -> `500` (`INTERNAL_ERROR`), confirming `OWNER_BOOTSTRAP_TOKEN` is set on Render (bypassed the `!tokenConfigured` early return in `bootstrapOwner/service.ts`) and `checkConsumed()` failed on the disconnected database.
- **Diagnostic (`backend/src/db/index.ts` -> `checkDbReadiness`):** Failing under the `2000ms` timeout indicates `pool.query("SELECT 1")` errored immediately rather than timing out. Primary suspects: (1) Supabase Free project auto-paused after 7+ days of inactivity (last live DB verification was `2026-12-04`), or (2) Render `DATABASE_URL` mismatch / IPv6 direct host instead of IPv4 Session Pooler.
- **Next action:** Inspect Render `"Database target configured"` + `"Unhandled server error"` log lines and Supabase project pause/pooler status until `GET /ready` returns `200`, then proceed to `/admin/setup`.

### `2026-12-20` — Production API & Database Verified Live (`18:03 IST`)
- **Live HTTP checks passed:**
  - `GET https://api.krgo.in/health` -> `200` (`status: "ok"`)
  - `GET https://api.krgo.in/ready` -> `200` (`status: "ready"`, `db: "connected"`)
  - `GET https://api.krgo.in/api/v1/bootstrap-owner/status` -> `200` (`available: true`, `consumed: false`)
  - `OPTIONS https://api.krgo.in/api/v1/bootstrap-owner` (from `https://krgo.in` with `x-bootstrap-token`) -> `204` (`access-control-allow-origin: https://krgo.in`, `access-control-allow-credentials: true`)
  - `GET https://krgo.in/admin/setup` -> `200` (Vercel SPA shell), **HOWEVER** inspecting live `index-xhdx4LPV.js` revealed `Last-Modified: Mon, 07 Dec 2026 23:53:26 GMT` (`hasSetup: false`, `hasOwnerSetup: false`, though `siteConfig-CyGXW2av.js` already has `https://api.krgo.in`). Vercel has not yet built/promoted commit `9b8a6c2` (pushed `2026-12-20 11:49 IST`).
- **Next action:** Redeploy/promote `main` (`9b8a6c2`) on Vercel so `/admin/setup` (`OwnerSetup.jsx`) renders, submit owner setup, verify `/admin` login, then delete `OWNER_BOOTSTRAP_TOKEN` and remove temporary bootstrap code.

### `2026-12-20` — Owner Bootstrapped & Admin Login Verified (`18:31 IST`)
- **Milestone completed:** Vercel updated, one-time owner setup submitted cleanly, and admin sign-in succeeded on `https://krgo.in/admin`.
- **Live post-bootstrap security probes passed:**
  - `GET https://api.krgo.in/api/v1/bootstrap-owner/status` -> `200` (`available: false`, `consumed: true`)
  - `GET https://api.krgo.in/api/v1/auth/me` (unauthenticated) -> `401` (`UNAUTHORIZED`)
  - `POST https://api.krgo.in/api/auth/sign-up/email` -> `400` (`EMAIL_PASSWORD_SIGN_UP_DISABLED`)
- **Next action:** Delete `OWNER_BOOTSTRAP_TOKEN` from Render Environment, verify CRM/Requests/Leads/Billing/Trash & public contact flow in Admin Portal, remove temporary bootstrap route/page (`OwnerSetup.jsx` & `modules/bootstrapOwner/`), and apply `0005_rls_lockdown_ready.sql` in Supabase SQL Editor.

### `2026-12-20` — Consultation Form Cold-Start Timeout Fix (`19:58 IST`)
- **Root cause observed live:** Render Free Web Service (`krgo-api`) sleeps after ~15 min inactivity and took **29 seconds** to cold-start on `POST https://api.krgo.in/api/v1/public/leads` (`400 VALIDATION_ERROR` once awake, proving CORS & route work cleanly). [src/utils/apiClient.js](./src/utils/apiClient.js) aborted requests at `15000ms` (`15s`), showing `"Request timed out while waiting for server response."`
- **What changed:**
  - Raised default `timeoutMs` in [src/utils/apiClient.js](./src/utils/apiClient.js) from `15000` to `65000` (`65s`) and forwarded optional `options` in `api.{get,post,patch,put,delete}`.
  - Added silent background `/health` wakeup ping on first form focus (`onFocusCapture={warmUpServer}`) and a 3.5s `"Waking up server..."` status indicator while submitting in [src/components/Contact.jsx](./src/components/Contact.jsx).
- **Verification run:** `npx eslint src/components/Contact.jsx src/utils/apiClient.js` (0 errors) and `npm run build` (`vite build` passed in 2.13s).
- **Next action:** Commit and push frontend fix (+ optional cleanup of temporary bootstrap code) so Vercel deploys updated `Contact.jsx` & `apiClient.js`; optionally configure a free external `/health` ping every 10–14 min if fast cold-free responses are desired.

### `2026-12-22` — Temporary Web Bootstrap Cleanup Completed
- **What changed:** Removed temporary `/admin/setup` and `/api/v1/bootstrap-owner` endpoints, rate limiter helper, `OWNER_BOOTSTRAP_TOKEN` config/redaction, and `bootstrapOwnerHttp.test.ts` after owner confirmed Render cleanup and production Admin Portal verification.
- **Files / Migrations / Env vars touched:** `src/App.jsx`, `backend/src/app.ts`, `backend/src/config/env.ts`, `backend/src/config/logger.ts`, `backend/src/middleware/rateLimit.ts`, `backend/.env.example`; deleted `src/pages/admin/OwnerSetup.jsx`, `backend/src/modules/bootstrapOwner/`, `backend/tests/bootstrapOwnerHttp.test.ts`.
- **Verification run:** `npm run build` (`vite build` passed), `npm run typecheck --prefix backend` (passed), `npm test --prefix backend` (`39/39` passed), `npm run build --prefix backend` (passed).
- **Next action:** Commit & push cleanup, apply `0005_rls_lockdown_ready.sql` in Supabase SQL Editor, and begin Admin Portal performance + UI redesign.

### `2026-12-22` — Phase 1 RLS Lockdown Applied & Phase 2 Admin Speed + UI Overhaul Completed
- **What changed:**
  - Owner applied `0005_rls_lockdown_ready.sql` in Supabase SQL Editor (closing Phase 1 security cutover).
  - Implemented Phase 2 frontend performance & UI overhaul: added `src/utils/adminCache.js` (60s SWR cache, request deduplication, `prefetchAdminCore` on login, `prefetchAdminRoute` on nav hover, cache invalidation on mutations) and `src/components/admin/AdminUI.jsx` (`AdminPageHeader`, `AdminStatCard`, `AdminSkeleton`, `AdminModal`, `AdminEmptyState`, `AdminErrorBanner`).
  - Redesigned `AdminLayout.jsx` (obsidian glass shell, cold-start `"Waking up server..."` notice, Phase 3 AI Engine slot, RBAC+RLS status pill), `Dashboard.jsx`, `Clients.jsx` (instant search + avatar rows), `Requests.jsx`, `Leads.jsx`, `BillingApp.jsx`, and `Trash.jsx`.
- **Verification run:** `npx eslint` on all 9 modified/created admin files passed (0 errors); `npm run build` (`vite build`) passed in 1.37s.
- **Next action:** Commit & push Phase 2 changes to `main` for Vercel deploy, optionally add a free `/health` keep-warm ping, and proceed to Phase 3 AI integration.

### `2026-12-22` — Keep-Warm Cron + Admin UX/Speed Refinement (No-Glow Enterprise UI & Full-Page Detail Views)
- **What changed:**
  - Added `.github/workflows/keep-warm.yml` (`*/12 * * * *`) to ping `https://api.krgo.in/health` every 12 minutes so Render Free stays awake.
  - Added `sessionStorage` session-user caching (`krgo_admin_session_user`) in `AdminLayout.jsx` so page reloads render immediately while `/api/v1/auth/me` revalidates in the background.
  - Replaced AI-style glow/blur/over-rounded UI with crisp flat enterprise styling (`AdminUI.jsx`, `AdminLayout.jsx`, `Dashboard.jsx`); enlarged the KrGo logo, removed `OS` / `Phase 3` / `RBAC + RLS Active` pills, tightened collapsed sidebar (`w-14`), and replaced the Dashboard security blurb with Upcoming Follow-ups.
  - Added full-page in-app views [ClientDetail.jsx](file:///c:/Users/krish/Desktop/krgo%20og/KrGo/src/pages/admin/ClientDetail.jsx) (`/admin/clients/new`, `/admin/clients/:id` with project/invoice summary + full responsive edit form) and [LeadDetail.jsx](file:///c:/Users/krish/Desktop/krgo%20og/KrGo/src/pages/admin/LeadDetail.jsx) (`/admin/leads/:id` with transparent score breakdown reasoning, clickable stage transition buttons instead of list dropdowns, activity timeline, and follow-ups).
- **Verification run:** `npx eslint` on all 9 modified/created files passed (0 errors); `npm run build` (`vite build`) passed in 1.44s.
- **Next action:** Commit & push to `main` (activates Vercel deploy and GitHub Actions keep-warm cron), then proceed to Phase 3 AI when ready.

### `2026-12-23` — Enriched Follow-ups Context (Lead, Client & Last Activity)
- **What changed:**
  - Enriched `GET /api/v1/follow-ups` (`backend/src/modules/followups/schema.ts` & `service.ts`) with batch-loaded `lead`, `client`, and `last_activity` context (no N+1 queries).
  - Updated `Dashboard.jsx`, `Leads.jsx`, and `LeadDetail.jsx` so follow-up cards display who the follow-up is for, their stage/phone, overdue status, next action notes, and the last logged conversation (`type` + `summary`), and link directly to the lead/client detail page.
- **Verification run:** `npx eslint` (0 errors), `vite build` (passed), `backend` `tsc --noEmit` (passed), `39/39` backend tests (passed), `backend` `tsc` build (passed).
- **Next action:** Commit & push changes, then gather owner's Phase 3 ($0 AI) preferences and begin Phase 3 implementation.

### `2026-12-23` — Phase 3 Implemented: Free-Tier AI (Gemini + Groq + RAG) & Per-User Sender Email
- **What changed:**
  - Added migration [backend/src/db/migrations/0007_ai_and_user_email.sql](./backend/src/db/migrations/0007_ai_and_user_email.sql) (`user_email_settings`, `ai_knowledge_docs` + RLS `deny_all` policies) and Drizzle schema in `backend/src/db/schema/ai.ts`.
  - Added `GeminiAiProvider` (`gemini-2.5-flash-lite`), `GroqAiProvider` (`llama-3.3-70b-versatile`), and `FallbackAiGateway` (`backend/src/ai/{geminiProvider,groqProvider,gateway}.ts`).
  - Added AES-256-GCM credential encryption (`backend/src/utils/crypto.ts`) and per-user sender email routes `/api/v1/profile/email-settings` (`backend/src/modules/profileEmail/module.ts`).
  - Added `/api/v1/ai/*` routes (`backend/src/modules/ai/module.ts`): `GET /status`, `GET/POST/DELETE /knowledge`, `POST /leads/:id/analyze` (SSRF-safe `WebsiteAnalyzer` + RAG), `POST /leads/:id/draft-outreach` (written as the logged-in user on the KrGo team), `POST /leads/:id/queue-email`, `GET /runs`, `GET /approvals`, `POST /approvals/:id/approve|reject`.
  - Built [src/pages/admin/AiWorkspace.jsx](./src/pages/admin/AiWorkspace.jsx) (`/admin/ai`) and integrated the KrGo AI Assistant panel into [src/pages/admin/LeadDetail.jsx](./src/pages/admin/LeadDetail.jsx) and [src/pages/admin/AdminLayout.jsx](./src/pages/admin/AdminLayout.jsx).
- **Verification run:** `npx eslint` (0 errors), `vite build` (passed), `backend` `tsc --noEmit` (passed), `39/39` backend tests (passed), `backend` `tsc` build (passed).
- **Next action:** Owner to run `0007_ai_and_user_email.sql` in Supabase SQL Editor, add fresh `GEMINI_API_KEY` and `GROQ_API_KEY` in Render Environment, commit & push, and configure personal Gmail App Password under `/admin/ai` -> My Sender Email.

<!-- Template for future updates:
### `YYYY-MM-DD` — <Short Title>
- **What changed:** ...
- **Files / Migrations / Env vars touched (names only, NO secrets):** ...
- **Verification run:** ...
- **Next action:** ...
-->
