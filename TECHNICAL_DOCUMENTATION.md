# KrGo 2.0 Technical Documentation

## 1. Architecture Overview
KrGo 2.0 routes all privileged admin, CRM, request, lead, and billing operations through a centralized authenticated API rather than direct browser database access:

```text
React SPA (Public + Admin Portal)
  -> Better Auth HTTP-only cookie session + authenticated Express 5 API (`/api/v1/*`)
  -> Zod input validation + Role/Permission RBAC (`owner`, `admin`, `sales_ops`, `finance`, `viewer`, `service_agent`)
  -> Drizzle ORM + PostgreSQL transactions + server-authoritative billing calculations + `audit_logs`
  -> Optional Valkey + BullMQ worker (`backend/src/worker.ts`) for emails & delayed follow-up reminders
```

---

## 2. Repository Structure

### Frontend (`src/`)
- `src/utils/apiClient.js`: Canonical `fetch` wrapper sending `credentials: 'include'` and normalizing API errors.
- `src/components/Contact.jsx`: Submits public consultation inquiries to `POST /api/v1/public/leads` with honeypot anti-spam field.
- `src/pages/admin/AdminLayout.jsx`: Better Auth session verification (`/api/v1/auth/me`, `/api/auth/sign-in/email`, `/api/auth/sign-out`).
- `src/pages/admin/Dashboard.jsx`, `Clients.jsx`, `Requests.jsx`, `Leads.jsx`, `Trash.jsx`, `billing/*`: Admin portals consuming `/api/v1/*` endpoints. Direct browser `@supabase/supabase-js` access has been removed from `src/`.

### Backend (`backend/src/`)
- `server.ts`, `app.ts`, `worker.ts`: Express server entrypoint, router wiring, and standalone BullMQ worker process.
- `config/env.ts`, `config/logger.ts`: Zod env validation and Pino structured logging with redaction.
- `auth/auth.ts`, `auth/permissions.ts`, `audit/auditService.ts`: Better Auth config, RBAC permission matrices, and audit trail persistence.
- `modules/clients`, `requests`, `leads`, `followups`, `invoices`, `payments`, `billingSettings`, `trash`, `dashboard`: Modular schema/service/router components.
- `modules/invoices/calculator.ts`: Integer-paise authoritative invoice calculator.
- `workers/queues.ts`, `workers/processors.ts`: BullMQ queue registry and job processors (`LOG_NOTIFICATION`, `LEAD_SUBMITTED_EMAIL`, `FOLLOW_UP_DUE`).
- `ai/contracts.ts`, `utils/ssrfGuard.ts`: Phase 3 governance contracts (`READ` / `DRAFT` / `EXECUTE`) and SSRF URL validator.

---

## 3. Migrations & Database Cutover State
Reviewed additive migrations applied in `backend/src/db/migrations/`:
1. `0001_better_auth.sql`: `user`, `session`, `account`, `verification`
2. `0002_rbac_and_audit.sql`: `user.role`, `audit_logs`
3. `0003_crm_and_soft_delete.sql`: `businesses`, `contacts`, `activities`, `follow_ups`, plus additive columns & indexes on `clients`, `contact_requests`, and `leads`
4. `0004_billing_payments.sql`: `payments` ledger table + additive `client_id`, soft-delete, and void columns/indexes on `invoices`
5. `0005_rls_lockdown_ready.sql`: **CUTOVER SCRIPT — NOT YET APPLIED TO LIVE SUPABASE**. Do not apply until Express backend is deployed publicly (`CORS_ORIGIN` & `VITE_API_BASE_URL` configured) and an owner account is bootstrapped via `npm run auth:bootstrap-owner --prefix backend`.
6. `0006_ai_foundation.sql`: `ai_runs` and `ai_approval_requests` (AI gateway observability & human-approval foundation).

### Additional Documentation
- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md): Complete route, auth, permission, request/response, and error matrix.
- [PRODUCTION_RUNBOOK.md](./PRODUCTION_RUNBOOK.md): Deployment topology ([backend/Dockerfile](./backend/Dockerfile), [render.yaml](./render.yaml)), owner bootstrap, RLS cutover matrix, and backup/rollback runbook.

### Historical Note on `billing_settings`
Live Supabase currently contains 2 historical rows in `billing_settings` (both updated `2026-09-23`). Neither row was deleted silently; the API deterministically reads/updates the row ordered by `updated_at DESC LIMIT 1`.
