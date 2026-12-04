# KrGo 2.0 Production Deployment, Security & Operations Runbook

## 1. Deployment Topology

KrGo 2.0 separates static frontend delivery from the stateful API, background worker, and Valkey queue:

- **Frontend SPA (`https://krgo.in`)**: Hosted on **Vercel** (`vercel.json`, `npm run build`), built with public `VITE_API_BASE_URL=https://api.krgo.in`. Never embed database, Better Auth, or SMTP secrets in `VITE_*`.
- **Express 5 API (`https://api.krgo.in`)**: Persistent **Render Node Web Service** configured in [render.yaml](./render.yaml) (`Build: cd backend && npm ci --include=dev && npm run build`, `Start: cd backend && npm start`, `Health Check: /health`, API-only routes with no frontend static `dist/` dependency, `trust proxy = 1`).
- **BullMQ Background Worker**: Separate **Render Background Worker (Node)** (`Build: cd backend && npm ci --include=dev && npm run build`, `Start: cd backend && npm run worker`) running [worker.ts](./backend/src/worker.ts) against PostgreSQL and Valkey without exposing an HTTP server.
- **Data Stores**: Supabase PostgreSQL via **IPv4 Session Pooler** (`aws-0-<region>.pooler.supabase.com:5432`, username `postgres.<project_ref>`, `DB_SSL_MODE=require` — avoid direct `db.<ref>.supabase.co` IPv6-only host on Render) + persistent Render Valkey (`REDIS_URL`, `starter` tier, `maxmemoryPolicy: noeviction`, `ipAllowList: []`). Keep API, Worker, and Valkey in the same Render region to avoid cross-region queue latency.

> **Note:** No DNS records, hosting accounts, or live RLS settings have been changed automatically.

---

## 2. Environment Variable Matrix

| Variable | Classification | Environment Scope | Purpose |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | REQUIRED, PUBLIC | Frontend (Vercel) | Base URL of KrGo API (`https://api.krgo.in` in prod, `http://localhost:5000` in dev) |
| `NODE_ENV` | REQUIRED, PUBLIC | Backend API & Worker | Runtime mode (`development` \| `test` \| `production`) |
| `PORT` | OPTIONAL, PUBLIC | Backend API | Express listen port (defaults to `5000`; Render proxy routes cleanly) |
| `LOG_LEVEL` | OPTIONAL, PUBLIC | Backend API & Worker | Pino level (`info` default; `silent` in tests) |
| `DATABASE_URL` | REQUIRED (Prod), SECRET | Backend API & Worker | PostgreSQL connection string (`postgres://...`) |
| `DB_SSL_MODE` | REQUIRED (Prod), PUBLIC | Backend API & Worker | `require` or `verify-full` in production (`disable` only for local non-TLS Postgres) |
| `CORS_ORIGIN` | REQUIRED (Prod), PUBLIC | Backend API | Exact frontend origin allowlist (`https://krgo.in`; `*` rejected) |
| `BETTER_AUTH_SECRET` | REQUIRED (Prod), SECRET | Backend API (& Worker startup validation) | >=32 high-entropy character secret signing sessions |
| `BETTER_AUTH_URL` | REQUIRED (Prod), PUBLIC | Backend API | External base URL (`https://api.krgo.in`) |
| `COOKIE_DOMAIN` | OPTIONAL (Prod recommended), PUBLIC | Backend API | Parent domain (`.krgo.in`) sharing `HttpOnly` auth cookies across `krgo.in` and `api.krgo.in` |
| `COOKIE_SAME_SITE` | OPTIONAL, PUBLIC | Backend API | `lax` (same root domain `.krgo.in`), `strict`, or `none` (cross-site HTTPS) |
| `REDIS_URL` | REQUIRED for Worker / OPTIONAL for API fallback, SECRET | Backend API & Worker | `redis://` or `rediss://` Valkey/Redis endpoint |
| `BOOTSTRAP_OWNER_EMAIL` | TEMPORARY BOOTSTRAP ONLY, SECRET | CLI only | Initial owner email during one-time bootstrap; **unset immediately afterward** |
| `BOOTSTRAP_OWNER_PASSWORD` | TEMPORARY BOOTSTRAP ONLY, SECRET | CLI only | Initial owner password (8–128 chars); **unset immediately afterward** |
| `BOOTSTRAP_OWNER_NAME` | TEMPORARY BOOTSTRAP ONLY, PUBLIC | CLI only | Owner display name (defaults to `KrGo Owner`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | OPTIONAL, PUBLIC | Backend API / Worker | Outbound email SMTP host/port/TLS (`smtp.gmail.com`, `587`, `false`) |
| `SMTP_USER`, `COMPANY_EMAIL` | OPTIONAL, PUBLIC/CONFIG | Backend API / Worker | SMTP sender user & notification destination |
| `SMTP_PASS` | OPTIONAL, SECRET | Backend API / Worker | SMTP app password / credential |
| `GOOGLE_SHEETS_WEBHOOK_URL` | OPTIONAL, SECRET | Legacy `/api/leads` route | Optional legacy webhook target |
| Future AI Provider Keys (`AI_API_KEY`, etc.) | FUTURE PHASE, SECRET | Backend / Worker only | Not configured yet; never expose in `VITE_*` |

---

## 3. Initial Owner Bootstrap Procedure

No default admin password or seeded owner credentials exist in source control.
Safety check verified: running `npm run auth:bootstrap-owner --prefix backend` without bootstrap env vars fails immediately with `Invalid bootstrap owner configuration`.

1. Temporarily set `BOOTSTRAP_OWNER_EMAIL`, `BOOTSTRAP_OWNER_PASSWORD`, and `BOOTSTRAP_OWNER_NAME` in a secure operator shell pointing to the production database.
2. Execute: `npm run auth:bootstrap-owner --prefix backend`
3. Verify the new user exists in `public."user"` with `role = 'owner'` and `audit_logs` recorded `OWNER_BOOTSTRAPPED`.
4. Immediately remove/unset `BOOTSTRAP_OWNER_EMAIL` and `BOOTSTRAP_OWNER_PASSWORD`.
5. Run login/session/logout verification (Section 5) before opening traffic.

---

## 4. RLS Lockdown Review & Cutover Gate

Reviewed SQL script: [0005_rls_lockdown_ready.sql](./backend/src/db/migrations/0005_rls_lockdown_ready.sql) (**NOT YET APPLIED** to live Supabase until prerequisites 1–12 below are verified).

### Prerequisites Before Executing `0005_rls_lockdown_ready.sql`
1. `https://api.krgo.in` Express API is live (`/health` and `/ready` return `200`).
2. `https://krgo.in` frontend points to `https://api.krgo.in`.
3. Owner login succeeds and cookie persistence works across reloads.
4. Requests, Clients, Leads, Activities, Follow-ups, Billing, Payments, and Trash work via `/api/v1/*`.
5. BullMQ worker consumes jobs cleanly from production Valkey.
6. Pre-cutover database backup/PITR snapshot has been verified.

| Table Group | Policy in `0005_rls_lockdown_ready.sql` | Server (`postgres`, `rolbypassrls=true`) | Browser (`anon` / `authenticated`) |
| :--- | :--- | :--- | :--- |
| Business & CRM (`clients`, `contact_requests`, `leads`, `businesses`, `contacts`, `activities`, `follow_ups`, `invoices`, `invoice_items`, `payments`, `billing_settings`) | `FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)` | Allowed | Denied |
| Auth, Audit & AI (`user`, `session`, `account`, `verification`, `audit_logs`, `ai_runs`, `ai_approval_requests`, `krgo_applied_migrations`) | `FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)` | Allowed | Denied |

---

## 5. Repeatable Production Smoke Test Sequence

1. **Health & Readiness:** `GET /health` -> `200`, `GET /ready` -> `200` (`db: "connected"`).
2. **Public Contact & Spam/Rate Defense:** Submit form at `/contact` (`POST /api/v1/public/leads` -> `201`), submit invalid payload (`400`), submit filled honeypot (`400 SPAM_DETECTED`), exceed 20 req/15min (`429 RATE_LIMITED`).
3. **Authentication & Cookie Behavior:**
   - Unauthenticated `GET /api/v1/auth/session` and `GET /api/v1/clients` -> `401`.
   - `POST /api/auth/sign-up/email` -> rejected (`disableSignUp: true`).
   - `POST /api/auth/sign-in/email` invalid password -> rejected.
   - `POST /api/auth/sign-in/email` owner credentials -> `200` with `Set-Cookie` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Domain=.krgo.in`).
   - `GET /api/v1/auth/session` & `GET /api/v1/auth/me` -> `200` returning `{ authenticated: true, user: { id, name, email, role: "owner" } }`.
4. **CRM & Billing Modules:** Create/update/archive/restore client; accept contact request; transition lead `NEW -> RESEARCHED -> CONTACTED`, invalid jump `NEW -> WON` rejected (`400`); add activity & follow-up; create invoice verifying server-computed totals, record partial & final payment, void invoice, verify `DELETE /api/v1/trash/invoice/:id` returns `403 FINANCIAL_RECORD_IMMUTABLE`.
5. **Worker Verification (`API -> BullMQ -> Valkey -> Worker`):** Trigger `POST /api/v1/follow-ups` / `POST /api/v1/public/leads`, inspect `krgo-worker` logs for `{ jobId, queue, attempt, status: "completed", durationMs }` and verify completing a follow-up before execution causes `FOLLOW_UP_DUE` to safely no-op.
6. **Logout:** `POST /api/auth/sign-out` -> `200`, then `GET /api/v1/auth/session` -> `401`.

---

## 6. Database Safety, Observability, Messaging & Rollback

- **Database Safety:** Migrations `0001`–`0004` + `0006` recorded in `public.krgo_applied_migrations` with SHA-256 checksums. Additive DDL only (no `DROP`/`TRUNCATE`). Pooled `pg.Pool` (`max: 10`, TLS `require` in production), server-side paginated lists (`default: 25`, `max: 100`), indexed FKs & query columns, soft-delete + `Void` financial immutability + atomic payment ledger updates.
- **Observability:** Pino HTTP/worker JSON logs emit `requestId`, `method`, `path`, `statusCode`, `durationMs`, `jobId`, `queue`, `attempt`, and redact `authorization`, `cookie`, `set-cookie`, `*.password`, `*.passwordHash`, `*.secret`, `*.token`, `*.DATABASE_URL`, `*.REDIS_URL`, `*.SMTP_PASS`, `*.BOOTSTRAP_OWNER_PASSWORD`.
- **Messaging Future Provider Points:** WhatsApp Cloud / Resend / Postmark integrations implement [MessagingGateway](./backend/src/messaging/gateway.ts) and [EmailGateway](./backend/src/messaging/gateway.ts) without altering CRM services or coupling to browser automation.
- **Backup & Rollback:** Snapshot DB via `pg_dump --format=custom --no-owner` / Supabase PITR before deployment; roll back the Render deployment commit (`krgo-api` / `krgo-worker`) and Vercel deployment alias on app regression without rolling back additive columns; rotate `BETTER_AUTH_SECRET`, DB, and SMTP secrets via host secret settings.
