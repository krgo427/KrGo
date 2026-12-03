import { eq } from "drizzle-orm";
import type { AuditLogFn } from "../audit/auditService.js";
import type { DbInstance } from "../db/index.js";
import { aiApprovalRequests, aiRuns } from "../db/schema/ai.js";
import { AppError } from "../middleware/errorHandler.js";

export interface AiRunLogInput {
  provider: string;
  model: string;
  task: string;
  status: "COMPLETED" | "FAILED" | "PENDING_APPROVAL";
  latencyMs?: number | null;
  inputTokensEstimate?: number | null;
  outputTokensEstimate?: number | null;
  costEstimate?: string | null;
  requestId?: string | null;
  actorId?: string | null;
}

export interface ApprovalProposalInput {
  aiRunId?: string | null;
  requestedBy: string;
  toolName: string;
  actionSummary: string;
  targetType: string;
  targetId?: string | null;
  payloadPreview?: Record<string, unknown>;
}

export interface AiGovernanceStore {
  recordRun(input: AiRunLogInput): Promise<{ id: string }>;
  createApprovalRequest(input: ApprovalProposalInput): Promise<{ id: string; status: string }>;
  decideApprovalRequest(
    id: string,
    decision: "APPROVED" | "REJECTED",
    reviewerId: string,
    requestId?: string | null
  ): Promise<{ id: string; status: string }>;
}

export function createAiGovernanceStore(
  db: DbInstance | null,
  auditLog?: AuditLogFn,
  memorySink?: {
    runs: Array<AiRunLogInput & { id: string }>;
    approvals: Array<ApprovalProposalInput & { id: string; status: string; reviewedBy?: string | null }>;
  }
): AiGovernanceStore {
  return {
    async recordRun(input) {
      if (db) {
        const [inserted] = await db
          .insert(aiRuns)
          .values({
            provider: input.provider,
            model: input.model,
            task: input.task,
            status: input.status,
            latencyMs: input.latencyMs ?? null,
            inputTokensEstimate: input.inputTokensEstimate ?? null,
            outputTokensEstimate: input.outputTokensEstimate ?? null,
            costEstimate: input.costEstimate ?? null,
            requestId: input.requestId ?? null,
            actorId: input.actorId ?? null,
          })
          .returning({ id: aiRuns.id });
        return { id: inserted!.id };
      }

      const id = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      memorySink?.runs.push({ ...input, id });
      return { id };
    },

    async createApprovalRequest(input) {
      if (db) {
        const [inserted] = await db
          .insert(aiApprovalRequests)
          .values({
            aiRunId: input.aiRunId ?? null,
            requestedBy: input.requestedBy,
            toolName: input.toolName,
            actionSummary: input.actionSummary,
            targetType: input.targetType,
            targetId: input.targetId ?? null,
            payloadPreview: input.payloadPreview ?? null,
            status: "PENDING",
          })
          .returning({ id: aiApprovalRequests.id, status: aiApprovalRequests.status });

        return { id: inserted!.id, status: inserted!.status };
      }

      const id = `apr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      memorySink?.approvals.push({ ...input, id, status: "PENDING" });
      return { id, status: "PENDING" };
    },

    async decideApprovalRequest(id, decision, reviewerId, requestId) {
      if (db) {
        const [existing] = await db
          .select()
          .from(aiApprovalRequests)
          .where(eq(aiApprovalRequests.id, id))
          .limit(1);

        if (!existing) {
          throw new AppError(404, "APPROVAL_NOT_FOUND", "Approval request not found.");
        }
        if (existing.status !== "PENDING") {
          throw new AppError(409, "APPROVAL_ALREADY_DECIDED", "Approval request already processed.");
        }

        const [updated] = await db
          .update(aiApprovalRequests)
          .set({
            status: decision,
            reviewedBy: reviewerId,
            reviewedAt: new Date().toISOString(),
          })
          .where(eq(aiApprovalRequests.id, id))
          .returning({ id: aiApprovalRequests.id, status: aiApprovalRequests.status });

        if (auditLog) {
          await auditLog({
            actor: { type: "user", id: reviewerId },
            action: `AI_APPROVAL_${decision}`,
            target: { type: "ai_approval_request", id },
            after: { tool_name: existing.toolName, status: decision },
            requestId,
          });
        }

        return { id: updated!.id, status: updated!.status };
      }

      const mem = memorySink?.approvals.find((a) => a.id === id);
      if (!mem) {
        throw new AppError(404, "APPROVAL_NOT_FOUND", "Approval request not found.");
      }
      if (mem.status !== "PENDING") {
        throw new AppError(409, "APPROVAL_ALREADY_DECIDED", "Approval request already processed.");
      }
      mem.status = decision;
      mem.reviewedBy = reviewerId;
      if (auditLog) {
        await auditLog({
          actor: { type: "user", id: reviewerId },
          action: `AI_APPROVAL_${decision}`,
          target: { type: "ai_approval_request", id },
          after: { tool_name: mem.toolName, status: decision },
          requestId,
        });
      }
      return { id: mem.id, status: mem.status };
    },
  };
}
