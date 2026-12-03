import assert from "node:assert/strict";
import test from "node:test";
import { createAuditLogger, type RecordedAuditEntry } from "../src/audit/auditService.js";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/auth/auth.js";
import { parseEnv } from "../src/config/env.js";
import { AppError } from "../src/middleware/errorHandler.js";
import { calculateInvoiceTotals } from "../src/modules/invoices/calculator.js";
import { canTransitionLeadStatus } from "../src/modules/leads/scoring.js";
import type { Role } from "../src/auth/permissions.js";
import type { ClientDto } from "../src/modules/clients/schema.js";
import type { InvoiceDto } from "../src/modules/invoices/schema.js";
import type { LeadDto } from "../src/modules/leads/schema.js";
import type { ContactRequestDto } from "../src/modules/requests/schema.js";

function extractCookieHeader(setCookieHeaders: string[]): string {
  return setCookieHeaders
    .map((header) => header.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

async function createModulesHarness(role: Role) {
  const memoryData: {
    user: Array<Record<string, unknown>>;
    session: Array<Record<string, unknown>>;
    account: Array<Record<string, unknown>>;
    verification: Array<Record<string, unknown>>;
  } = {
    user: [],
    session: [],
    account: [],
    verification: [],
  };

  const auditEntries: RecordedAuditEntry[] = [];
  const auditLog = createAuditLogger({ sink: auditEntries });
  const env = parseEnv({
    NODE_ENV: "test",
    BETTER_AUTH_SECRET: "modules-test-secret-key-at-least-32-chars!",
    BETTER_AUTH_URL: "http://localhost:5000",
    CORS_ORIGIN: "http://localhost:5173",
  });

  const seeder = createAuth({ env, memoryData, disableSignUp: false });
  const signUp = await seeder.api.signUpEmail({
    body: {
      name: `Test ${role}`,
      email: `${role}@krgo.test`,
      password: "StrongPassword123!",
    },
  });
  const seededUser = memoryData.user.find((u) => u.id === signUp.user.id);
  assert.ok(seededUser);
  seededUser.role = role;

  const auth = createAuth({ env, memoryData, disableSignUp: true, auditLog });

  const clientsStore: ClientDto[] = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Acme Corp",
      company: "Acme Pvt Ltd",
      email: "billing@acme.test",
      phone: "9876543210",
      address: "MG Road",
      city: "Jaipur",
      state: "RJ",
      pincode: "302001",
      gstin: null,
      client_type: "Company",
      notes: null,
      is_deleted: false,
      deleted_at: null,
      deleted_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];

  const requestsStore: ContactRequestDto[] = [
    {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Riya Verma",
      email: "riya@example.com",
      phone: "9988776655",
      message: "Project Type: SaaS Portal",
      status: "unread",
      source: "website_contact",
      project_type: "SaaS Portal",
      call_date: "2026-12-20",
      call_time: "11:00",
      converted_client_id: null,
      is_deleted: false,
      deleted_at: null,
      deleted_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];

  const leadsStore: LeadDto[] = [
    {
      id: 1,
      name: "Lead One",
      phone: "9988776655",
      email: "lead1@example.com",
      website_type: "ERP",
      time_slot: "11:00",
      date_label: "2026-12-20",
      message: "Need full ERP build",
      source: "website_contact",
      status: "NEW",
      score: 75,
      notes: null,
      business_id: null,
      contact_id: null,
      converted_client_id: null,
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];

  const invoicesStore: InvoiceDto[] = [
    {
      id: "33333333-3333-4333-8333-333333333333",
      invoice_number: "KRGO-INV-2026-0001",
      invoice_date: "2026-12-01",
      due_date: "2026-12-15",
      payment_date: null,
      status: "Pending",
      invoice_type: "Standard",
      client_id: clientsStore[0]!.id,
      client_name: "Acme Corp",
      client_company: "Acme Pvt Ltd",
      client_email: "billing@acme.test",
      client_phone: "9876543210",
      client_address: null,
      project_name: "Portal",
      reference_number: null,
      currency: "INR",
      subtotal: 10000,
      discount: 0,
      total_amount: 10000,
      advance_payment: 0,
      balance_due: 10000,
      tax_type: "GST",
      tax_rate: 0,
      tax_amount: 0,
      notes: null,
      terms: null,
      is_deleted: false,
      deleted_at: null,
      voided_at: null,
      void_reason: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      invoice_items: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          invoice_id: "33333333-3333-4333-8333-333333333333",
          service_name: "Portal Phase 1",
          description: null,
          quantity: 1,
          rate: 10000,
          amount: 10000,
          sort_order: 0,
        },
      ],
    },
  ];

  const trashedInvoice = {
    id: "55555555-5555-4555-8555-555555555555",
    invoice_number: "KRGO-INV-2026-ARCH",
    client_name: "Old Client",
    total_amount: 5000,
    currency: "INR",
    status: "Draft",
    created_at: new Date().toISOString(),
    deleted_at: new Date().toISOString(),
  };

  let notificationsDispatched = 0;

  const app = createApp({
    env,
    auth,
    auditLog,
    checkReadiness: async () => ({ ok: true }),
    notificationDispatcher: {
      async dispatchLeadSubmitted() {
        notificationsDispatched += 1;
      },
    },
    services: {
      dashboard: {
        async getStats() {
          return {
            clients: clientsStore.filter((c) => !c.is_deleted).length,
            requests: requestsStore.filter((r) => !r.is_deleted && r.status !== "read").length,
            invoices: invoicesStore.filter((i) => !i.is_deleted).length,
            leads: leadsStore.length,
            pendingFollowUps: 0,
          };
        },
      },
      clients: {
        async list() {
          return { items: clientsStore, pagination: { page: 1, limit: 25, total: clientsStore.length } };
        },
        async getById(id) {
          const found = clientsStore.find((c) => c.id === id);
          if (!found) throw new AppError(404, "CLIENT_NOT_FOUND", "Client not found.");
          return found;
        },
        async create(input, actor) {
          const item = {
            ...clientsStore[0]!,
            id: "11111111-1111-4111-8111-111111111112",
            name: input.name,
            company: input.company ?? null,
            email: input.email ?? null,
            phone: input.phone ?? null,
          };
          clientsStore.push(item);
          await auditLog({
            actor: { type: "user", id: actor.actorId },
            action: "CLIENT_CREATED",
            target: { type: "client", id: item.id },
          });
          return item;
        },
        async update(id, input) {
          const found = clientsStore.find((c) => c.id === id);
          if (!found) throw new AppError(404, "CLIENT_NOT_FOUND", "Client not found.");
          if (input.name) found.name = input.name;
          return found;
        },
        async archive(id) {
          const found = clientsStore.find((c) => c.id === id);
          if (!found) throw new AppError(404, "CLIENT_NOT_FOUND", "Client not found.");
          found.is_deleted = true;
          return found;
        },
        async restore(id) {
          const found = clientsStore.find((c) => c.id === id);
          if (!found) throw new AppError(404, "CLIENT_NOT_FOUND", "Client not found.");
          found.is_deleted = false;
          return found;
        },
      },
      requests: {
        async list() {
          return { items: requestsStore, pagination: { page: 1, limit: 25, total: requestsStore.length } };
        },
        async getById(id) {
          const found = requestsStore.find((r) => r.id === id);
          if (!found) throw new AppError(404, "REQUEST_NOT_FOUND", "Request not found.");
          return found;
        },
        async update(id, input) {
          const found = requestsStore.find((r) => r.id === id);
          if (!found) throw new AppError(404, "REQUEST_NOT_FOUND", "Request not found.");
          if (input.status) found.status = input.status;
          return found;
        },
        async accept(id) {
          const found = requestsStore.find((r) => r.id === id);
          if (!found) throw new AppError(404, "REQUEST_NOT_FOUND", "Request not found.");
          found.status = "read";
          return { request: found, clientId: clientsStore[0]!.id, createdClient: true };
        },
        async archive(id) {
          const found = requestsStore.find((r) => r.id === id);
          if (!found) throw new AppError(404, "REQUEST_NOT_FOUND", "Request not found.");
          found.is_deleted = true;
          return found;
        },
        async restore(id) {
          const found = requestsStore.find((r) => r.id === id);
          if (!found) throw new AppError(404, "REQUEST_NOT_FOUND", "Request not found.");
          found.is_deleted = false;
          return found;
        },
      },
      leads: {
        async submitPublicLead(input) {
          if (input.company_website) {
            throw new AppError(400, "SPAM_DETECTED", "Spam detected.");
          }
          const createdLead = {
            ...leadsStore[0]!,
            id: leadsStore.length + 1,
            name: input.name,
            phone: input.phone,
            status: "NEW",
          };
          leadsStore.push(createdLead);
          return {
            lead: createdLead,
            contactRequestId: "22222222-2222-4222-8222-222222222299",
          };
        },
        async list() {
          return { items: leadsStore, pagination: { page: 1, limit: 25, total: leadsStore.length } };
        },
        async getById(id) {
          const found = leadsStore.find((l) => l.id === id);
          if (!found) throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");
          return found;
        },
        async create(input) {
          const created = { ...leadsStore[0]!, id: leadsStore.length + 1, name: input.name, phone: input.phone };
          leadsStore.push(created);
          return created;
        },
        async update(id, input) {
          const found = leadsStore.find((l) => l.id === id);
          if (!found) throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");
          if (input.name) found.name = input.name;
          return found;
        },
        async transitionStatus(id, input) {
          const found = leadsStore.find((l) => l.id === id);
          if (!found) throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");
          if (!canTransitionLeadStatus(found.status, input.status)) {
            throw new AppError(400, "INVALID_STATUS_TRANSITION", "Invalid transition.");
          }
          found.status = input.status;
          return found;
        },
        async archive(id) {
          const found = leadsStore.find((l) => l.id === id);
          if (!found) throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");
          found.deleted_at = new Date().toISOString();
          return found;
        },
        async listActivities() {
          return [];
        },
        async createActivity(leadId, input) {
          return {
            id: "66666666-6666-4666-8666-666666666666",
            lead_id: leadId,
            client_id: null,
            business_id: null,
            type: input.type,
            summary: input.summary,
            details: input.details ?? null,
            actor_id: seededUser.id as string,
            created_at: new Date().toISOString(),
          };
        },
      },
      invoices: {
        async list() {
          return { items: invoicesStore, pagination: { page: 1, limit: 25, total: invoicesStore.length } };
        },
        async getById(id) {
          const found = invoicesStore.find((i) => i.id === id);
          if (!found) throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
          return found;
        },
        async create(input) {
          const calc = calculateInvoiceTotals({
            items: input.items,
            discount: input.discount,
            gstEnabled: false,
            advancePayment: input.advance_payment,
            requestedStatus: input.status,
          });
          return {
            ...invoicesStore[0]!,
            id: "33333333-3333-4333-8333-333333333344",
            invoice_number: input.invoice_number,
            subtotal: calc.subtotal,
            total_amount: calc.totalAmount,
            balance_due: calc.balanceDue,
            status: calc.status,
          };
        },
        async update(id) {
          return invoicesStore.find((i) => i.id === id)!;
        },
        async voidInvoice(id, input) {
          const inv = invoicesStore.find((i) => i.id === id)!;
          inv.status = "Void";
          inv.balance_due = 0;
          inv.void_reason = input.reason;
          return inv;
        },
        async archive(id) {
          const inv = invoicesStore.find((i) => i.id === id)!;
          inv.is_deleted = true;
          return inv;
        },
      },
      payments: {
        async listByInvoice() {
          return [];
        },
        async recordPayment(invoiceId, input, actor) {
          const inv = invoicesStore.find((i) => i.id === invoiceId)!;
          inv.advance_payment += input.amount;
          inv.balance_due = Math.max(0, inv.total_amount - inv.advance_payment);
          inv.status = inv.balance_due === 0 ? "Paid" : "Partial";
          await auditLog({
            actor: { type: "user", id: actor.actorId },
            action: "PAYMENT_RECORDED",
            target: { type: "payment", id: invoiceId },
          });
          return {
            payment: {
              id: "77777777-7777-4777-8777-777777777777",
              invoice_id: invoiceId,
              amount: input.amount,
              currency: "INR",
              payment_method: input.payment_method,
              reference: input.reference ?? null,
              status: "RECORDED",
              paid_at: new Date().toISOString(),
              notes: null,
              created_by: actor.actorId,
              created_at: new Date().toISOString(),
            },
            invoiceSummary: {
              id: inv.id,
              status: inv.status,
              total_amount: inv.total_amount,
              advance_payment: inv.advance_payment,
              balance_due: inv.balance_due,
            },
          };
        },
      },
      trash: {
        async list() {
          return { requests: [], clients: [], invoices: [trashedInvoice] };
        },
        async restore() {},
        async purge(type) {
          if (type === "invoice") {
            throw new AppError(403, "FINANCIAL_RECORD_IMMUTABLE", "Cannot permanently delete invoices.");
          }
        },
      },
    },
  });

  const server = app.listen(0);
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const loginRes = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:5173" },
    body: JSON.stringify({ email: `${role}@krgo.test`, password: "StrongPassword123!" }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = extractCookieHeader(loginRes.headers.getSetCookie());

  return {
    baseUrl,
    cookie,
    auditEntries,
    getNotificationsCount: () => notificationsDispatched,
    async close() {
      await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    },
  };
}

test("Unauthenticated requests to v1 admin endpoints fail closed with 401", async () => {
  const harness = await createModulesHarness("owner");
  try {
    for (const path of [
      "/api/v1/dashboard/stats",
      "/api/v1/clients",
      "/api/v1/requests",
      "/api/v1/leads",
      "/api/v1/follow-ups",
      "/api/v1/invoices",
      "/api/v1/trash",
    ]) {
      const res = await fetch(`${harness.baseUrl}${path}`);
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${path}`);
    }
  } finally {
    await harness.close();
  }
});

test("Public leads endpoint validates payload, traps honeypot bots, and dispatches notification", async () => {
  const harness = await createModulesHarness("owner");
  try {
    const invalidRes = await fetch(`${harness.baseUrl}/api/v1/public/leads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "", phone: "12" }),
    });
    assert.equal(invalidRes.status, 400);

    const spamRes = await fetch(`${harness.baseUrl}/api/v1/public/leads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Bot",
        phone: "9876543210",
        company_website: "http://spam.invalid",
      }),
    });
    assert.equal(spamRes.status, 400);

    const okRes = await fetch(`${harness.baseUrl}/api/v1/public/leads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Genuine Prospect",
        phone: "9876543210",
        projectType: "Custom CRM",
        callRequestDate: "2026-12-25",
        callRequestTime: "16:00",
        message: "Need CRM + billing system",
      }),
    });
    assert.equal(okRes.status, 201);
    assert.equal(harness.getNotificationsCount(), 1);
  } finally {
    await harness.close();
  }
});

test("RBAC enforces read-only viewer restrictions and owner/finance financial controls", async () => {
  const viewer = await createModulesHarness("viewer");
  try {
    const listClients = await fetch(`${viewer.baseUrl}/api/v1/clients`, {
      headers: { Cookie: viewer.cookie },
    });
    assert.equal(listClients.status, 200);

    const createClient = await fetch(`${viewer.baseUrl}/api/v1/clients`, {
      method: "POST",
      headers: { Cookie: viewer.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Blocked Client" }),
    });
    assert.equal(createClient.status, 403);
  } finally {
    await viewer.close();
  }

  const finance = await createModulesHarness("finance");
  try {
    const payRes = await fetch(
      `${finance.baseUrl}/api/v1/invoices/33333333-3333-4333-8333-333333333333/payments`,
      {
        method: "POST",
        headers: { Cookie: finance.cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ amount: 4000, payment_method: "UPI" }),
      }
    );
    assert.equal(payRes.status, 201);
    const body = (await payRes.json()) as { data: { invoiceSummary: { status: string; balance_due: number } } };
    assert.equal(body.data.invoiceSummary.status, "Partial");
    assert.equal(body.data.invoiceSummary.balance_due, 6000);
    assert.ok(finance.auditEntries.some((entry) => entry.action === "PAYMENT_RECORDED"));
  } finally {
    await finance.close();
  }
});

test("Owner can transition valid lead stages, block invalid jumps, and financial invoices cannot be purged", async () => {
  const owner = await createModulesHarness("owner");
  try {
    const badJump = await fetch(`${owner.baseUrl}/api/v1/leads/1/status`, {
      method: "POST",
      headers: { Cookie: owner.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "WON" }),
    });
    assert.equal(badJump.status, 400);

    const validJump = await fetch(`${owner.baseUrl}/api/v1/leads/1/status`, {
      method: "POST",
      headers: { Cookie: owner.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "CONTACTED" }),
    });
    assert.equal(validJump.status, 200);

    const purgeInvoice = await fetch(
      `${owner.baseUrl}/api/v1/trash/invoice/55555555-5555-4555-8555-555555555555`,
      {
        method: "DELETE",
        headers: { Cookie: owner.cookie },
      }
    );
    assert.equal(purgeInvoice.status, 403);
  } finally {
    await owner.close();
  }
});
