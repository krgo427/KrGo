# KrGo — Business Website, CRM, Billing & Operations Platform

**KrGo 2.0** combines a React/Vite marketing website and Admin Portal with an authenticated Express 5 / TypeScript backend API, Better Auth cookie sessions, server-side RBAC, Drizzle ORM + PostgreSQL, audit logging, and Valkey + BullMQ background workers.

## Quick Start

### 1. Prerequisites
- Node.js (v18+; verified on v24.12.0)
- PostgreSQL / Supabase project (`DATABASE_URL`)
- Optional Docker for local Valkey (`docker compose up -d`) when running BullMQ workers

### 2. Installation
```bash
npm install
npm install --prefix backend
```

### 3. Environment Setup
1. Copy `.env.example` to `.env.local` in the root directory (`VITE_API_BASE_URL=http://localhost:5000`). Do not put secrets in `VITE_*` variables.
2. Copy `backend/.env.example` to `backend/.env` and configure `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `CORS_ORIGIN`, optional `REDIS_URL`, and SMTP settings.

### 4. Running & Building
```bash
# Apply reviewed database migrations (0001..0004)
npm run db:migrate:auth --prefix backend

# Start backend API + React dev server
npm run dev

# Start Valkey (optional) + BullMQ worker
docker compose up -d
npm run worker:dev --prefix backend

# Build & test
npm run build
npm run typecheck --prefix backend
npm test --prefix backend
```

## Tech Stack
- **Frontend**: React 19, Vite 8, React Router 7, Tailwind CSS 3, GSAP, `@vercel/analytics`
- **Backend**: TypeScript, Node.js (ESM), Express 5, Better Auth, Drizzle ORM, Zod, Pino, Helmet, CORS, `express-rate-limit`
- **Workers & Queues**: Valkey + BullMQ (`notifications` and `follow-ups` queues)
- **Database**: PostgreSQL / Supabase (`clients`, `contact_requests`, `leads`, `businesses`, `contacts`, `activities`, `follow_ups`, `invoices`, `invoice_items`, `payments`, `billing_settings`, `user`, `session`, `account`, `verification`, `audit_logs`, `ai_runs`, `ai_approval_requests`).
- **Documentation & Operations**: See [TECHNICAL_DOCUMENTATION.md](./TECHNICAL_DOCUMENTATION.md), [API_DOCUMENTATION.md](./API_DOCUMENTATION.md), and [PRODUCTION_RUNBOOK.md](./PRODUCTION_RUNBOOK.md).
