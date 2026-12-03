import assert from "node:assert/strict";
import test from "node:test";
import { createAuditLogger, type RecordedAuditEntry } from "../src/audit/auditService.js";
import { parseEnv } from "../src/config/env.js";
import { createLogger } from "../src/config/logger.js";
import { AppError } from "../src/middleware/errorHandler.js";
import { calculateInvoiceTotals } from "../src/modules/invoices/calculator.js";
import {
  calculateInitialLeadScore,
  canTransitionLeadStatus,
} from "../src/modules/leads/scoring.js";
import { validateOutboundWebhookUrl } from "../src/utils/ssrfGuard.js";
import { processFollowUpDueJob, processNotificationJob } from "../src/workers/processors.js";

test("calculateInvoiceTotals computes exact integer-paise math without GST", () => {
  const result = calculateInvoiceTotals({
    items: [
      { service_name: "Web App", quantity: 2, rate: 12500.5 },
      { service_name: "Hosting", quantity: 1, rate: 999 },
    ],
    discount: 1000,
    gstEnabled: false,
    taxRate: 18,
    advancePayment: 5000,
    requestedStatus: "Pending",
  });

  assert.equal(result.subtotal, 26000);
  assert.equal(result.taxAmount, 0);
  assert.equal(result.totalAmount, 25000);
  assert.equal(result.advancePayment, 5000);
  assert.equal(result.balanceDue, 20000);
  assert.equal(result.status, "Partial");
});

test("calculateInvoiceTotals computes 18% GST accurately when gstEnabled is true", () => {
  const result = calculateInvoiceTotals({
    items: [{ service_name: "ERP Build", quantity: 1, rate: 10000 }],
    discount: 1000,
    gstEnabled: true,
    taxRate: 18,
    advancePayment: 10620,
    requestedStatus: "Pending",
  });

  assert.equal(result.subtotal, 10000);
  assert.equal(result.discount, 1000);
  assert.equal(result.taxAmount, 1620);
  assert.equal(result.totalAmount, 10620);
  assert.equal(result.balanceDue, 0);
  assert.equal(result.status, "Paid");
});

test("calculateInvoiceTotals rejects discount > subtotal or advance > total", () => {
  assert.throws(
    () =>
      calculateInvoiceTotals({
        items: [{ service_name: "Design", quantity: 1, rate: 500 }],
        discount: 600,
      }),
    (err: unknown) => err instanceof AppError && err.code === "INVALID_DISCOUNT"
  );

  assert.throws(
    () =>
      calculateInvoiceTotals({
        items: [{ service_name: "Design", quantity: 1, rate: 500 }],
        advancePayment: 501,
      }),
    (err: unknown) => err instanceof AppError && err.code === "PAYMENT_EXCEEDS_TOTAL"
  );
});

test("lead scoring and lifecycle transition state machine enforce valid progression", () => {
  assert.equal(
    calculateInitialLeadScore({
      phone: "9876543210",
      email: "client@example.com",
      websiteType: "SaaS MVP",
      callDate: "2026-12-10",
      callTime: "15:00",
      message: "Looking to modernize our billing and CRM portal.",
    }),
    100
  );

  assert.equal(canTransitionLeadStatus("NEW", "CONTACTED"), true);
  assert.equal(canTransitionLeadStatus("NEW", "WON"), false);
  assert.equal(canTransitionLeadStatus("PROPOSAL", "WON"), true);
  assert.equal(canTransitionLeadStatus("WON", "NEW"), false);
});

test("SSRF guard allows valid public HTTPS URLs and blocks private/metadata targets", () => {
  const valid = validateOutboundWebhookUrl("https://hooks.krgo.in/events");
  assert.equal(valid.hostname, "hooks.krgo.in");

  for (const dangerous of [
    "http://localhost:5000/admin",
    "http://127.0.0.1:6379",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.5/internal",
    "http://192.168.1.10/router",
    "file:///etc/passwd",
  ]) {
    assert.throws(() => validateOutboundWebhookUrl(dangerous));
  }
});

test("worker processors handle LOG_NOTIFICATION and idempotent FOLLOW_UP_DUE checks", async () => {
  const auditEntries: RecordedAuditEntry[] = [];
  const auditLog = createAuditLogger({ sink: auditEntries });
  const logger = createLogger(parseEnv({ NODE_ENV: "test", LOG_LEVEL: "silent" }));

  const notifRes = await processNotificationJob(
    {
      type: "LOG_NOTIFICATION",
      channel: "system",
      recipient: "owner@krgo.in",
      subject: "Follow-up Scheduled",
    },
    { logger, auditLog }
  );
  assert.equal(notifRes.status, "logged");
  assert.equal(auditEntries[0]?.action, "NOTIFICATION_LOGGED");

  // Fake Drizzle DB that first returns a COMPLETED follow-up (should skip), then PENDING overdue task
  let currentStatus = "COMPLETED";
  let updatedPayload: Record<string, unknown> | null = null;
  let insertedActivity: Record<string, unknown> | null = null;

  const mockDb = {
    select() {
      return {
        from() {
          return {
            where() {
              return {
                limit: async () => [
                  {
                    id: "11111111-1111-1111-1111-111111111111",
                    leadId: 42,
                    title: "Call enterprise lead",
                    dueAt: "2026-01-01T10:00:00.000Z",
                    status: currentStatus,
                  },
                ],
              };
            },
          };
        },
      };
    },
    update() {
      return {
        set(payload: Record<string, unknown>) {
          updatedPayload = payload;
          return {
            where: async () => [],
          };
        },
      };
    },
    insert() {
      return {
        values(payload: Record<string, unknown>) {
          insertedActivity = payload;
          return Promise.resolve([]);
        },
      };
    },
  } as unknown as Parameters<typeof processFollowUpDueJob>[1]["db"];

  const skipped = await processFollowUpDueJob(
    {
      type: "FOLLOW_UP_DUE",
      followUpId: "11111111-1111-1111-1111-111111111111",
      dueAt: "2026-01-01T10:00:00.000Z",
    },
    { db: mockDb, logger, auditLog }
  );
  assert.equal(skipped.processed, false);
  assert.equal(skipped.skippedReason, "status_COMPLETED");
  assert.equal(updatedPayload, null);

  currentStatus = "PENDING";
  const triggered = await processFollowUpDueJob(
    {
      type: "FOLLOW_UP_DUE",
      followUpId: "11111111-1111-1111-1111-111111111111",
      dueAt: "2026-01-01T10:00:00.000Z",
    },
    {
      db: mockDb,
      logger,
      auditLog,
      now: () => new Date("2026-12-03T12:00:00.000Z"),
    }
  );

  assert.equal(triggered.processed, true);
  assert.equal(updatedPayload?.["status"], "OVERDUE");
  assert.equal(insertedActivity?.["leadId"], 42);
  assert.equal(auditEntries.at(-1)?.action, "FOLLOWUP_REMINDER_TRIGGERED");
});
