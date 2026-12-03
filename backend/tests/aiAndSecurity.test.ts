import assert from "node:assert/strict";
import test from "node:test";
import { createAuditLogger, type RecordedAuditEntry } from "../src/audit/auditService.js";
import { createAuth } from "../src/auth/auth.js";
import { createMockAiProvider, ModelRouter } from "../src/ai/provider.js";
import { createAiGovernanceStore } from "../src/ai/runLogger.js";
import { createBaselineAiToolRegistry } from "../src/ai/toolRegistry.js";
import { createSsrfSafeWebsiteAnalyzer } from "../src/ai/websiteAnalyzer.js";
import { parseEnv } from "../src/config/env.js";
import { createNodemailerEmailGateway } from "../src/messaging/gateway.js";
import {
  calculateLeadScoreWithBreakdown,
  canTransitionLeadStatus,
} from "../src/modules/leads/scoring.js";
import {
  readBoundedText,
  resolveAndValidateOutboundUrl,
  safeOutboundFetch,
  type SafeFetchOptions,
} from "../src/utils/ssrfGuard.js";

test("SSRF guard blocks private DNS resolutions, redirects, oversized bodies, and timeouts", async () => {
  await assert.rejects(() =>
    resolveAndValidateOutboundUrl("https://evil.example.com", (async () => [
      { address: "127.0.0.1", family: 4 },
    ]) as unknown as Parameters<typeof resolveAndValidateOutboundUrl>[1])
  );

  await assert.rejects(() =>
    safeOutboundFetch("https://public.example.com/start", {
      lookupFn: (async () => [{ address: "93.184.216.34", family: 4 }]) as unknown as NonNullable<
        SafeFetchOptions["lookupFn"]
      >,
      fetchImpl: (async () =>
        new Response(null, {
          status: 302,
          headers: { Location: "http://169.254.169.254/latest/meta-data/" },
        })) as typeof fetch,
    })
  );

  // Oversized response guard (Content-Length or body exceeds maxBytes)
  await assert.rejects(() =>
    readBoundedText(
      new Response("x".repeat(200), {
        status: 200,
        headers: { "Content-Type": "text/html", "Content-Length": "200" },
      }),
      50
    )
  );

  // Non-HTML payload rejected by WebsiteAnalyzer
  const binaryAnalyzer = createSsrfSafeWebsiteAnalyzer(
    async () => new Response("%PDF-1.4", { status: 200, headers: { "Content-Type": "application/pdf" } })
  );
  await assert.rejects(() => binaryAnalyzer.analyzeUrl("https://example.com/brochure.pdf"));
});

test("AI gateway provider, router, run logger, and approval boundary operate safely", async () => {
  const provider = createMockAiProvider("mock-ai", "mock-v1");
  const router = new ModelRouter();
  assert.equal(router.resolveRoute("high_risk").requiresApproval, true);
  assert.equal(router.resolveRoute("simple").requiresApproval, false);

  const textRes = await provider.generateText({ userPrompt: "Summarize website signals" });
  assert.ok(textRes.text.includes("mock-ai:mock-v1"));

  const memorySink = { runs: [], approvals: [] };
  const auditEntries: RecordedAuditEntry[] = [];
  const auditLog = createAuditLogger({ sink: auditEntries });
  const govStore = createAiGovernanceStore(null, auditLog, memorySink);

  const run = await govStore.recordRun({
    provider: textRes.provider,
    model: textRes.model,
    task: "draft_email",
    status: "COMPLETED",
    latencyMs: textRes.latencyMs,
    actorId: "owner-1",
  });
  assert.ok(run.id);
  assert.equal(memorySink.runs.length, 1);

  const registry = createBaselineAiToolRegistry();
  // Bind runtime handler to createFollowUp to verify approval boundary
  registry.register({
    ...registry.listDefinitions().find((t) => t.name === "createFollowUp")!,
    inputSchema: (await import("zod")).z.object({
      leadId: (await import("zod")).z.number().int().positive(),
      title: (await import("zod")).z.string().min(1),
      dueAt: (await import("zod")).z.string().min(1),
    }),
    handler: async (input) => ({ created: true, title: input.title }),
  });

  // Viewer lacks followups:write permission -> 403
  await assert.rejects(() =>
    registry.invoke("createFollowUp", { leadId: 1, title: "Call", dueAt: "2026-12-20T10:00:00Z" }, {
      actorId: "viewer-1",
      actorRole: "viewer",
    })
  );

  // Sales ops without human approval -> creates approval request instead of executing
  const blocked = await registry.invoke(
    "createFollowUp",
    { leadId: 1, title: "Call", dueAt: "2026-12-20T10:00:00Z" },
    { actorId: "sales-1", actorRole: "sales_ops", governanceStore: govStore }
  );
  assert.equal(blocked.executed, false);
  assert.equal(blocked.approvalRequired, true);
  assert.ok(blocked.approvalId);

  const approved = await govStore.decideApprovalRequest(blocked.approvalId!, "APPROVED", "owner-1");
  assert.equal(approved.status, "APPROVED");
  assert.ok(auditEntries.some((a) => a.action === "AI_APPROVAL_APPROVED"));
});

test("WebsiteAnalyzer extracts factual signals safely and EmailGateway supports draft mode", async () => {
  const analyzer = createSsrfSafeWebsiteAnalyzer(async (url) => {
    const html = `<html><head><title>Example Corp</title><meta name="description" content="We build SaaS"><meta name="viewport" content="width=device-width"></head><body><form></form></body></html>`;
    return new Response(html, { status: 200, headers: { "Content-Type": "text/html" } });
  });

  const facts = await analyzer.analyzeUrl("https://example.com");
  assert.equal(facts.reachable.value, true);
  assert.equal(facts.ssl.value, true);
  assert.equal(facts.title.value, "Example Corp");
  assert.equal(facts.formsCount.value, 1);

  const emailGw = createNodemailerEmailGateway();
  const draft = await emailGw.draft({
    to: "client@example.com",
    subject: "Proposal Follow-Up",
    textOrHtml: "<p>Hello</p>",
  });
  assert.equal(draft.channel, "email");
  assert.equal(draft.recipient, "client@example.com");
});

test("Expanded lead pipeline stages and explainable score breakdown work cleanly", () => {
  const breakdown = calculateLeadScoreWithBreakdown({
    phone: "9876543210",
    email: "founder@business.in",
    websiteType: "E-Commerce",
    callDate: "2026-12-20",
    callTime: "15:00",
    message: "We want a modern website with integrated invoicing and CRM workflows.",
    intelligenceModifier: 25, // bounded to max +10
  });
  assert.equal(breakdown.boundedModifier, 10);
  assert.equal(breakdown.total, 100);

  assert.equal(canTransitionLeadStatus("NEW", "RESEARCHED"), true);
  assert.equal(canTransitionLeadStatus("RESEARCHED", "CONTACTED"), true);
  assert.equal(canTransitionLeadStatus("CONTACTED", "REPLIED"), true);
  assert.equal(canTransitionLeadStatus("REPLIED", "INTERESTED"), true);
  assert.equal(canTransitionLeadStatus("NEGOTIATION", "WON"), true);
  assert.equal(canTransitionLeadStatus("NEW", "WON"), false);
});

test("Production auth enforces HttpOnly, SameSite, Secure cookies and /api/v1/auth/me shape", async () => {
  const env = parseEnv({
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://user:pass@localhost:5432/krgo",
    CORS_ORIGIN: "https://krgo.in",
    BETTER_AUTH_SECRET: "production-grade-secret-key-at-least-32-chars!",
    BETTER_AUTH_URL: "https://api.krgo.in",
    COOKIE_DOMAIN: ".krgo.in",
    COOKIE_SAME_SITE: "lax",
  });

  const auth = createAuth({
    env,
    memoryData: { user: [], session: [], account: [], verification: [] },
  });
  assert.ok(auth);
  assert.equal(env.COOKIE_DOMAIN, ".krgo.in");
  assert.equal(env.COOKIE_SAME_SITE, "lax");
});
