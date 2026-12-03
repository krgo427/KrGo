# KrGo 2.0 API Reference

All `/api/v1/*` routes (except `/api/v1/public/*`) require an active Better Auth HTTP-only session cookie (`credentials: "include"`).
Error responses follow a consistent JSON envelope:
```json
{
  "success": false,
  "error": { "code": "ERROR_CODE", "message": "Human readable explanation" },
  "requestId": "uuid"
}
```

---

## Health & Readiness

| Method | Path | Auth | Permission | Request / Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | None | `{ success: true, status: "ok", uptimeSeconds, requestId }` | — |
| `GET` | `/ready` | Public | None | Executes `SELECT 1` -> `{ success: true, status: "ready", db: "connected" }` | `503` if DB disconnected |

---

## Auth (`/api/auth/*` & `/api/v1/auth/*`)

| Method | Path | Auth | Permission | Request / Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/sign-in/email` | Public | None | Body `{ email, password }`; sets `HttpOnly` session cookie | `401`, `429 RATE_LIMITED` |
| `POST` | `/api/auth/sign-out` | Cookie | None | Invalidates active session and logs `LOGOUT` | `401` |
| `GET` | `/api/v1/auth/me` | Required | Valid role | `{ authenticated: true, user: { id, name, email, role }, requestId }` | `401`, `403` |
| `GET` | `/api/v1/auth/session` | Required | Valid role | `{ success: true, data: { user, session }, requestId }` | `401` |

---

## Dashboard (`/api/v1/dashboard`)

| Method | Path | Auth | Permission | Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/dashboard/stats` | Required | `admin:access` | `{ clients, requests, invoices, leads, pendingFollowUps }` | `401`, `403` |

---

## Clients (`/api/v1/clients`)

| Method | Path | Auth | Permission | Request / Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/clients` | Required | `clients:read` | Query `page` (def 1), `limit` (def 25, max 100), `search`, `includeDeleted` | `400`, `401`, `403` |
| `GET` | `/api/v1/clients/:id` | Required | `clients:read` | Single client DTO | `400`, `404 CLIENT_NOT_FOUND` |
| `POST` | `/api/v1/clients` | Required | `clients:create` | Body `{ name, company?, email?, phone?, address?, city?, state?, pincode?, gstin?, client_type, notes? }` | `400 VALIDATION_ERROR`, `403` |
| `PATCH` | `/api/v1/clients/:id` | Required | `clients:update` | Partial update payload; audited `CLIENT_UPDATED` | `400`, `404` |
| `POST` | `/api/v1/clients/:id/archive` | Required | `clients:archive` | Soft archive (`is_deleted=true, deleted_at, deleted_by`) | `403`, `404` |
| `POST` | `/api/v1/clients/:id/restore` | Required | `clients:restore` | Restore archived client | `403`, `404` |

---

## Contact Requests (`/api/v1/requests`)

| Method | Path | Auth | Permission | Request / Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/requests` | Required | `requests:read` | Query `page`, `limit`, `search`, `status` (`unread`\|`read`\|`all`), `includeDeleted` | `400`, `401`, `403` |
| `GET` | `/api/v1/requests/:id` | Required | `requests:read` | Single contact request DTO | `404 REQUEST_NOT_FOUND` |
| `PATCH` | `/api/v1/requests/:id` | Required | `requests:update` | Update `status` / `message` | `400`, `404` |
| `POST` | `/api/v1/requests/:id/accept` | Required | `requests:update` & `clients:create` | Transactionally marks request `read`, creates/links client | `403`, `404` |
| `POST` | `/api/v1/requests/:id/archive` | Required | `requests:archive` | Soft archive contact request | `403`, `404` |
| `POST` | `/api/v1/requests/:id/restore` | Required | `requests:restore` | Restore archived contact request | `403`, `404` |

---

## Public Leads Intake (`/api/v1/public` & legacy `/api/leads`)

| Method | Path | Auth | Permission | Request / Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/public/leads` | Public (rate-limited) | None | Body `{ name, phone, email?, company?, projectType?, callRequestDate?, callRequestTime?, message?, source?, company_website? }` -> persists `contact_requests` + `leads` + `activities` and dispatches email/worker notification | `400 VALIDATION_ERROR` / `SPAM_DETECTED`, `429 RATE_LIMITED` |
| `POST` | `/api/leads` | Public | None | Legacy lead collection endpoint (preserved for compatibility) | `400` |

---

## Leads Pipeline & Activities (`/api/v1/leads`)

Allowed statuses: `NEW`, `RESEARCHED`, `CONTACTED`, `REPLIED`, `INTERESTED`, `FOLLOW_UP`, `NEGOTIATION`, `PROPOSAL`, `WON`, `NOT_INTERESTED`, `NO_RESPONSE`, `DISQUALIFIED`, `ARCHIVED`.

| Method | Path | Auth | Permission | Request / Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/leads` | Required | `leads:read` | Query `page`, `limit`, `search`, `status`, `minScore`, `sortBy` (`created_at`\|`score`\|`updated_at`), `sortOrder`, `includeDeleted` | `400`, `403` |
| `GET` | `/api/v1/leads/:id` | Required | `leads:read` | Numeric ID; single lead DTO | `404 LEAD_NOT_FOUND` |
| `POST` | `/api/v1/leads` | Required | `leads:write` | Creates lead + deterministic `scoreBreakdown` + `SYSTEM` activity | `400`, `403` |
| `PATCH` | `/api/v1/leads/:id` | Required | `leads:write` | Updates lead profile / `business_id` / `contact_id` / `score` | `400`, `404` |
| `POST` | `/api/v1/leads/:id/status` | Required | `leads:status` | Body `{ status, reason? }`; validates server state-machine transition | `400 INVALID_STATUS_TRANSITION`, `404` |
| `POST` | `/api/v1/leads/:id/archive` | Required | `leads:archive` | Sets `deleted_at` and logs `LEAD_ARCHIVED` | `403`, `404` |
| `GET` | `/api/v1/leads/:id/activities` | Required | `activities:read` | Latest 50 activities for lead | `403`, `404` |
| `POST` | `/api/v1/leads/:id/activities` | Required | `activities:write` | Body `{ type, summary, details? }` | `400`, `403`, `404` |

---

## Follow-ups (`/api/v1/follow-ups`)

| Method | Path | Auth | Permission | Request / Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/follow-ups` | Required | `followups:read` | Query `page`, `limit`, `search`, `status` (`PENDING`\|`COMPLETED`\|`CANCELLED`\|`OVERDUE`), `leadId` | `400`, `403` |
| `POST` | `/api/v1/follow-ups` | Required | `followups:write` | Body `{ lead_id?, client_id?, title, notes?, due_at, assigned_to? }`; schedules `FOLLOW_UP_DUE` worker job | `400`, `404 LEAD_NOT_FOUND` |
| `PATCH` | `/api/v1/follow-ups/:id` | Required | `followups:write` | Update `title`, `notes`, `due_at`, `status`, `assigned_to` | `400`, `404 FOLLOWUP_NOT_FOUND` |

---

## Invoices (`/api/v1/invoices`) & Payments

| Method | Path | Auth | Permission | Request / Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/invoices` | Required | `invoices:read` | Paginated invoices with joined `invoice_items` | `401`, `403` |
| `GET` | `/api/v1/invoices/:id` | Required | `invoices:read` | Single invoice + `invoice_items` | `404 INVOICE_NOT_FOUND` |
| `POST` | `/api/v1/invoices` | Required | `invoices:create` | Server computes integer-paise subtotal, GST, total, and balance | `400`, `409 DUPLICATE_INVOICE_NUMBER` |
| `PATCH` | `/api/v1/invoices/:id` | Required | `invoices:update` | Recomputes server totals; replaces line items transactionally | `409 INVOICE_VOIDED`, `404` |
| `POST` | `/api/v1/invoices/:id/void` | Required | `invoices:void` | Body `{ reason }`; voids invoice (`balance_due = 0.00`) | `403`, `409 INVOICE_ALREADY_VOID` |
| `POST` | `/api/v1/invoices/:id/archive` | Required | `invoices:update` | Soft-archives draft/unpaid invoice | `409 CANNOT_ARCHIVE_PAID_INVOICE` |
| `GET` | `/api/v1/invoices/:id/payments` | Required | `payments:read` | Payment ledger rows ordered by `paid_at DESC` | `404 INVOICE_NOT_FOUND` |
| `POST` | `/api/v1/invoices/:id/payments` | Required | `payments:write` | Body `{ amount, payment_method, reference?, paid_at?, notes? }`; updates invoice totals & status atomically | `400 PAYMENT_EXCEEDS_BALANCE`, `409 INVOICE_VOIDED` |

---

## Billing Settings (`/api/v1/billing-settings`)

| Method | Path | Auth | Permission | Request / Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/billing-settings` | Required | `billing_settings:read` | Returns latest `billing_settings` row (`ORDER BY updated_at DESC LIMIT 1`) | `401`, `403` |
| `PUT` | `/api/v1/billing-settings` | Required | `billing_settings:write` | Updates latest `billing_settings` row (`owner`, `finance` only) | `400`, `403` |

---

## Trash (`/api/v1/trash`)

| Method | Path | Auth | Permission | Request / Response | Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/trash` | Required | `trash:read` | Archived `requests`, `clients`, and `invoices` (capped 50 each) | `401`, `403` |
| `POST` | `/api/v1/trash/:type/:id/restore` | Required | `trash:restore` | `:type` in `request`\|`client`\|`invoice` | `400`, `404 TRASH_ITEM_NOT_FOUND` |
| `DELETE` | `/api/v1/trash/:type/:id` | Required | `trash:purge` (`owner` only) | Permanently deletes `request` or unlinked `client` | `403 FINANCIAL_RECORD_IMMUTABLE`, `409 CLIENT_HAS_INVOICES` |
