# KrGo 2.0 — Backend API & Background Workers

TypeScript + Express 5 + Better Auth + Drizzle ORM + PostgreSQL backend with BullMQ/Valkey background worker support.

## Setup

1. Install dependencies: `npm install --prefix backend`
2. Copy `backend/.env.example` to `backend/.env` and configure:
   - `PORT`, `NODE_ENV`, `CORS_ORIGIN`
   - `DATABASE_URL`, `DB_SSL_MODE`
   - `BETTER_AUTH_SECRET` (min 32 chars in production), `BETTER_AUTH_URL`
   - `REDIS_URL` (optional; defaults to inline fallback when omitted; local Valkey provided via root `docker-compose.yml`)
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `COMPANY_EMAIL`
3. Apply SQL migrations: `npm run db:migrate:auth --prefix backend`
4. Bootstrap initial owner account (one-time, with temporary `BOOTSTRAP_OWNER_EMAIL` + `BOOTSTRAP_OWNER_PASSWORD`): `npm run auth:bootstrap-owner --prefix backend`

## Commands

- API dev server: `npm run dev --prefix backend`
- Worker dev process: `npm run worker:dev --prefix backend`
- Typecheck: `npm run typecheck --prefix backend`
- Build: `npm run build --prefix backend`
- Tests: `npm test --prefix backend`

## Key Endpoints

- Public health & intake: `GET /health`, `GET /ready`, `POST /api/v1/public/leads`, `POST /api/leads` (legacy compat)
- Auth & identity: `/api/auth/*`, `GET /api/v1/auth/me`, `GET /api/v1/auth/session`
- Authenticated RBAC APIs (`/api/v1/...`):
  - `GET /dashboard/stats`
  - `/clients` (`GET`, `GET /:id`, `POST`, `PATCH /:id`, `POST /:id/archive`, `POST /:id/restore`)
  - `/requests` (`GET`, `GET /:id`, `PATCH /:id`, `POST /:id/accept`, `POST /:id/archive`, `POST /:id/restore`)
  - `/leads` (`GET`, `GET /:id`, `POST`, `PATCH /:id`, `POST /:id/status`, `POST /:id/archive`, `GET/POST /:id/activities`)
  - `/follow-ups` (`GET`, `POST`, `PATCH /:id`)
  - `/invoices` (`GET`, `GET /:id`, `POST`, `PATCH /:id`, `POST /:id/void`, `POST /:id/archive`, `GET/POST /:id/payments`)
  - `/billing-settings` (`GET`, `PUT`)
  - `/trash` (`GET`, `POST /:type/:id/restore`, `DELETE /:type/:id`)
