import { desc, eq } from "drizzle-orm";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { FallbackAiGateway } from "../../ai/gateway.js";
import { createAiGovernanceStore } from "../../ai/runLogger.js";
import { createSsrfSafeWebsiteAnalyzer } from "../../ai/websiteAnalyzer.js";
import type { AuditLogFn } from "../../audit/auditService.js";
import type { AppEnv } from "../../config/env.js";
import type { DbInstance } from "../../db/index.js";
import { aiApprovalRequests, aiKnowledgeDocs, aiRuns } from "../../db/schema/ai.js";
import { activities } from "../../db/schema/crm.js";
import { leads } from "../../db/schema/production.js";
import { AppError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { validateRequest } from "../../middleware/validate.js";
import {
  firstRowOrThrow,
  getActorFromRequest,
  intIdParamSchema,
  requireDb,
  uuidParamSchema,
} from "../common.js";
import type { ProfileEmailService } from "../profileEmail/module.js";

const DEFAULT_KRGO_KNOWLEDGE = [
  {
    title: "KrGo Core Services & Positioning",
    category: "services",
    content:
      "KrGo Technology Solutions builds custom websites, SaaS web applications, CRM & billing portals, mobile apps, and AI-enabled business automation for Indian and global SMBs, schools, manufacturers, and startups.",
  },
  {
    title: "KrGo Case Study — Mateshwari Industries",
    category: "case_study",
    content:
      "KrGo delivered a high-trust digital presence and lead-capture platform for Mateshwari Industries, improving B2B inquiry clarity and brand credibility.",
  },
  {
    title: "KrGo Communication Tone",
    category: "tone",
    content:
      "Write concisely, warmly, and professionally—like a helpful KrGo team member speaking directly to a founder or business owner. Avoid spammy hype or robotic buzzwords; focus on their exact project need and a clear next step (such as a brief 15-minute call).",
  },
];

const analyzeLeadSchema = z.object({
  websiteUrl: z.string().trim().url("Must be a valid http/https URL").optional().or(z.literal("")),
});

const draftOutreachSchema = z.object({
  channel: z.enum(["EMAIL", "WHATSAPP"]).default("EMAIL"),
  goal: z.string().trim().max(500).optional(),
});

const queueEmailSchema = z.object({
  to: z.string().trim().email("Valid recipient email is required"),
  subject: z.string().trim().min(1, "Subject is required").max(200),
  body: z.string().trim().min(1, "Email body is required").max(8000),
});

const knowledgeCreateSchema = z.object({
  title: z.string().trim().min(2).max(200),
  category: z.string().trim().min(2).max(80).default("services"),
  content: z.string().trim().min(10).max(6000),
});

const analysisOutputSchema = z.object({
  business_summary: z.string(),
  website_gaps: z.array(z.string()).default([]),
  recommended_pitch: z.string(),
  suggested_score: z.number().int().min(0).max(100),
  score_reason: z.string(),
  next_step: z.string(),
});

const draftOutputSchema = z.object({
  subject: z.string().optional().default(""),
  body: z.string(),
});

export function createAiRouter(options: {
  db: DbInstance | null;
  env: AppEnv;
  gateway: FallbackAiGateway;
  emailService: ProfileEmailService;
  auditLog: AuditLogFn;
  authMiddleware: RequestHandler;
}): Router {
  const { db: dbInput, env, gateway, emailService, auditLog, authMiddleware } = options;
  const router = Router();
  const analyzer = createSsrfSafeWebsiteAnalyzer();
  router.use(authMiddleware);

  async function loadKnowledgeContext(db: DbInstance): Promise<string> {
    const docs = await db
      .select({
        title: aiKnowledgeDocs.title,
        category: aiKnowledgeDocs.category,
        content: aiKnowledgeDocs.content,
      })
      .from(aiKnowledgeDocs)
      .where(eq(aiKnowledgeDocs.isActive, true))
      .orderBy(desc(aiKnowledgeDocs.createdAt))
      .limit(12);

    const effective = docs.length > 0 ? docs : DEFAULT_KRGO_KNOWLEDGE;
    return effective.map((d) => `[${d.category.toUpperCase()}] ${d.title}:\n${d.content}`).join("\n\n");
  }

  router.get("/status", requirePermission("admin:access"), async (req, res, next) => {
    try {
      const db = requireDb(dbInput);
      const pendingApprovals = await db
        .select({ id: aiApprovalRequests.id })
        .from(aiApprovalRequests)
        .where(eq(aiApprovalRequests.status, "PENDING"));

      res.json({
        success: true,
        data: {
          configured: gateway.isConfigured(),
          gemini_configured: Boolean(env.GEMINI_API_KEY),
          gemini_model: env.GEMINI_MODEL,
          groq_configured: Boolean(env.GROQ_API_KEY),
          groq_model: env.GROQ_MODEL,
          pending_approvals: pendingApprovals.length,
        },
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/knowledge", requirePermission("admin:access"), async (req, res, next) => {
    try {
      const db = requireDb(dbInput);
      const rows = await db
        .select()
        .from(aiKnowledgeDocs)
        .orderBy(desc(aiKnowledgeDocs.createdAt))
        .limit(50);

      res.json({
        success: true,
        data: rows,
        defaults: rows.length === 0 ? DEFAULT_KRGO_KNOWLEDGE : [],
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/knowledge",
    requirePermission("leads:write"),
    validateRequest({ body: knowledgeCreateSchema }),
    async (req, res, next) => {
      try {
        const db = requireDb(dbInput);
        const actor = getActorFromRequest(req);
        const input = req.validatedBody as z.infer<typeof knowledgeCreateSchema>;
        const [created] = await db
          .insert(aiKnowledgeDocs)
          .values({
            title: input.title,
            category: input.category,
            content: input.content,
            isActive: true,
            createdBy: actor.actorId,
          })
          .returning();

        res.status(201).json({ success: true, data: created, requestId: req.requestId });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/knowledge/:id",
    requirePermission("leads:write"),
    validateRequest({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const db = requireDb(dbInput);
        const { id } = req.validatedParams as { id: string };
        await db.delete(aiKnowledgeDocs).where(eq(aiKnowledgeDocs.id, id));
        res.json({ success: true, requestId: req.requestId });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/leads/:id/analyze",
    requirePermission("leads:read"),
    validateRequest({ params: intIdParamSchema, body: analyzeLeadSchema }),
    async (req, res, next) => {
      try {
        const db = requireDb(dbInput);
        const actor = getActorFromRequest(req);
        const { id } = req.validatedParams as { id: number };
        const { websiteUrl } = req.validatedBody as z.infer<typeof analyzeLeadSchema>;

        const [lead] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
        if (!lead) throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");

        const recentActivities = await db
          .select()
          .from(activities)
          .where(eq(activities.leadId, id))
          .orderBy(desc(activities.createdAt))
          .limit(8);

        let websiteSignals: unknown = null;
        let websiteError: string | null = null;
        if (websiteUrl) {
          try {
            websiteSignals = await analyzer.analyzeUrl(websiteUrl);
          } catch (err) {
            websiteError = err instanceof Error ? err.message : "Unable to inspect website.";
          }
        }

        const knowledge = await loadKnowledgeContext(db);
        const store = createAiGovernanceStore(db, auditLog);
        const started = Date.now();

        let result;
        try {
          result = await gateway.generateStructured({
            schema: analysisOutputSchema,
            systemPrompt: `You are a senior solutions strategist on the KrGo Technology Solutions team.\n\nKrGo Knowledge Base:\n${knowledge}\n\nReturn strict JSON matching:\n{\n  "business_summary": string,\n  "website_gaps": string[],\n  "recommended_pitch": string,\n  "suggested_score": integer 0..100,\n  "score_reason": string,\n  "next_step": string\n}`,
            userPrompt: JSON.stringify({
              lead: {
                name: lead.name,
                phone: lead.phone,
                email: lead.email,
                status: lead.status,
                current_score: lead.score,
                website_type: lead.websiteType,
                notes: lead.notes,
              },
              recent_activities: recentActivities.map((a) => ({
                type: a.type,
                summary: a.summary,
                created_at: a.createdAt,
              })),
              website_signals: websiteSignals,
              website_error: websiteError,
            }),
          });
          await store.recordRun({
            provider: result.provider,
            model: result.model,
            task: "LEAD_ANALYZE",
            status: "COMPLETED",
            latencyMs: result.latencyMs,
            inputTokensEstimate: result.inputTokensEstimate ?? null,
            outputTokensEstimate: result.outputTokensEstimate ?? null,
            requestId: actor.requestId ?? null,
            actorId: actor.actorId,
          });
        } catch (aiErr) {
          await store.recordRun({
            provider: "krgo-ai-gateway",
            model: env.GEMINI_API_KEY ? env.GEMINI_MODEL : env.GROQ_MODEL,
            task: "LEAD_ANALYZE",
            status: "FAILED",
            latencyMs: Date.now() - started,
            requestId: actor.requestId ?? null,
            actorId: actor.actorId,
          });
          throw aiErr;
        }

        res.json({
          success: true,
          data: {
            analysis: result.data,
            provider: result.provider,
            model: result.model,
            latency_ms: result.latencyMs,
            website_error: websiteError,
          },
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/leads/:id/draft-outreach",
    requirePermission("leads:read"),
    validateRequest({ params: intIdParamSchema, body: draftOutreachSchema }),
    async (req, res, next) => {
      try {
        const db = requireDb(dbInput);
        const actor = getActorFromRequest(req);
        const { id } = req.validatedParams as { id: number };
        const { channel, goal } = req.validatedBody as z.infer<typeof draftOutreachSchema>;

        const [lead] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
        if (!lead) throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");

        const recentActivities = await db
          .select()
          .from(activities)
          .where(eq(activities.leadId, id))
          .orderBy(desc(activities.createdAt))
          .limit(6);

        const knowledge = await loadKnowledgeContext(db);
        const senderProfile = await emailService.getForUser(actor.actorId);
        const senderName =
          senderProfile.sender_name || req.authUser?.name || "KrGo Team Member";
        const senderEmail = senderProfile.sender_email || req.authUser?.email || "";

        const store = createAiGovernanceStore(db, auditLog);
        const started = Date.now();
        let result;
        try {
          result = await gateway.generateStructured({
            schema: draftOutputSchema,
            systemPrompt: `You are ${senderName} (${senderEmail}), a team member at KrGo Technology Solutions.\nWrite in first-person ("I", "we at KrGo") as ${senderName} reaching out directly to the lead—NOT as a generic noreply bot.\n\nKrGo Knowledge Base:\n${knowledge}\n\nReturn strict JSON: { "subject": string (empty string if WHATSAPP), "body": string }.`,
            userPrompt: JSON.stringify({
              channel,
              goal: goal || "Follow up warmly based on the latest conversation and move toward a quick discovery call.",
              lead: {
                name: lead.name,
                status: lead.status,
                website_type: lead.websiteType,
                notes: lead.notes,
              },
              recent_activities: recentActivities.map((a) => ({
                type: a.type,
                summary: a.summary,
                created_at: a.createdAt,
              })),
            }),
          });
          await store.recordRun({
            provider: result.provider,
            model: result.model,
            task: `DRAFT_${channel}`,
            status: "COMPLETED",
            latencyMs: result.latencyMs,
            inputTokensEstimate: result.inputTokensEstimate ?? null,
            outputTokensEstimate: result.outputTokensEstimate ?? null,
            requestId: actor.requestId ?? null,
            actorId: actor.actorId,
          });
        } catch (aiErr) {
          await store.recordRun({
            provider: "krgo-ai-gateway",
            model: env.GEMINI_API_KEY ? env.GEMINI_MODEL : env.GROQ_MODEL,
            task: `DRAFT_${channel}`,
            status: "FAILED",
            latencyMs: Date.now() - started,
            requestId: actor.requestId ?? null,
            actorId: actor.actorId,
          });
          throw aiErr;
        }

        res.json({
          success: true,
          data: {
            channel,
            subject: result.data.subject,
            body: result.data.body,
            provider: result.provider,
            model: result.model,
            latency_ms: result.latencyMs,
          },
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/leads/:id/queue-email",
    requirePermission("leads:write"),
    validateRequest({ params: intIdParamSchema, body: queueEmailSchema }),
    async (req, res, next) => {
      try {
        const db = requireDb(dbInput);
        const actor = getActorFromRequest(req);
        const { id } = req.validatedParams as { id: number };
        const input = req.validatedBody as z.infer<typeof queueEmailSchema>;

        const [lead] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
        if (!lead) throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");

        const inserted = await db
          .insert(aiApprovalRequests)
          .values({
            requestedBy: actor.actorId,
            toolName: "send_lead_email",
            actionSummary: `Send email to ${lead.name} (${input.to}): ${input.subject}`,
            targetType: "lead",
            targetId: String(id),
            payloadPreview: {
              lead_id: id,
              lead_name: lead.name,
              to: input.to,
              subject: input.subject,
              body: input.body,
            },
            status: "PENDING",
          })
          .returning();

        const approval = firstRowOrThrow(inserted, "Failed to queue email approval.");

        await auditLog({
          actor: { type: "user", id: actor.actorId },
          action: "AI_EMAIL_QUEUED_FOR_APPROVAL",
          target: { type: "lead", id: String(id) },
          after: { approval_id: approval.id, to: input.to, subject: input.subject },
          requestId: actor.requestId,
        });

        res.status(201).json({ success: true, data: approval, requestId: req.requestId });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get("/runs", requirePermission("admin:access"), async (req, res, next) => {
    try {
      const db = requireDb(dbInput);
      const rows = await db.select().from(aiRuns).orderBy(desc(aiRuns.createdAt)).limit(30);
      res.json({ success: true, data: rows, requestId: req.requestId });
    } catch (err) {
      next(err);
    }
  });

  router.get("/approvals", requirePermission("admin:access"), async (req, res, next) => {
    try {
      const db = requireDb(dbInput);
      const rows = await db
        .select()
        .from(aiApprovalRequests)
        .orderBy(desc(aiApprovalRequests.createdAt))
        .limit(50);
      res.json({ success: true, data: rows, requestId: req.requestId });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/approvals/:id/approve",
    requirePermission("leads:write"),
    validateRequest({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const db = requireDb(dbInput);
        const actor = getActorFromRequest(req);
        const { id } = req.validatedParams as { id: string };

        const [approval] = await db
          .select()
          .from(aiApprovalRequests)
          .where(eq(aiApprovalRequests.id, id))
          .limit(1);
        if (!approval) throw new AppError(404, "APPROVAL_NOT_FOUND", "Approval request not found.");
        if (approval.status !== "PENDING") {
          throw new AppError(409, "ALREADY_REVIEWED", `Approval is already ${approval.status}.`);
        }

        const payload = (approval.payloadPreview || {}) as {
          lead_id?: number;
          to?: string;
          subject?: string;
          body?: string;
        };

        if (!payload.to || !payload.subject || !payload.body) {
          throw new AppError(400, "INVALID_APPROVAL_PAYLOAD", "Email payload is incomplete.");
        }

        const senderUserId = approval.requestedBy || actor.actorId;
        const sent = await emailService.sendAsUser(senderUserId, {
          to: payload.to,
          subject: payload.subject,
          text: payload.body,
        });

        const now = new Date().toISOString();
        const [updated] = await db
          .update(aiApprovalRequests)
          .set({
            status: "APPROVED",
            reviewedBy: actor.actorId,
            reviewedAt: now,
          })
          .where(eq(aiApprovalRequests.id, id))
          .returning();

        if (payload.lead_id) {
          await db.insert(activities).values({
            leadId: payload.lead_id,
            type: "EMAIL",
            summary: `Sent email: ${payload.subject}`,
            details: `From: ${sent.from}\nTo: ${payload.to}\n\n${payload.body}`,
            actorId: actor.actorId,
          });
        }

        await auditLog({
          actor: { type: "user", id: actor.actorId },
          action: "AI_APPROVAL_EXECUTED",
          target: { type: approval.targetType, id: approval.targetId ?? id },
          after: { approval_id: id, from: sent.from, to: payload.to, messageId: sent.messageId },
          requestId: actor.requestId,
        });

        res.json({ success: true, data: updated, requestId: req.requestId });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/approvals/:id/reject",
    requirePermission("leads:write"),
    validateRequest({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const db = requireDb(dbInput);
        const actor = getActorFromRequest(req);
        const { id } = req.validatedParams as { id: string };

        const [approval] = await db
          .select()
          .from(aiApprovalRequests)
          .where(eq(aiApprovalRequests.id, id))
          .limit(1);
        if (!approval) throw new AppError(404, "APPROVAL_NOT_FOUND", "Approval request not found.");
        if (approval.status !== "PENDING") {
          throw new AppError(409, "ALREADY_REVIEWED", `Approval is already ${approval.status}.`);
        }

        const [updated] = await db
          .update(aiApprovalRequests)
          .set({
            status: "REJECTED",
            reviewedBy: actor.actorId,
            reviewedAt: new Date().toISOString(),
          })
          .where(eq(aiApprovalRequests.id, id))
          .returning();

        res.json({ success: true, data: updated, requestId: req.requestId });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
