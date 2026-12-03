/**
 * KrGo 2.0 AI Governance & Tool Boundary Contracts (Phase 3 preparation).
 * Enforces explicit tiered permissions and human-approval gates before any side-effecting AI action.
 */

export type AiToolTier = "READ" | "DRAFT" | "EXECUTE";

export const PROHIBITED_AI_CAPABILITIES = [
  "raw_sql_execution",
  "shell_command_execution",
  "unapproved_payment_mutation",
  "permanent_record_purge",
  "direct_rls_or_auth_bypass",
] as const;

export interface AiToolDefinition<TInput = unknown, TOutput = unknown> {
  name: string;
  tier: AiToolTier;
  description: string;
  requiresHumanApproval: boolean;
  execute(input: TInput, context: { actorId: string; requestId?: string | null }): Promise<TOutput>;
}

export interface AiRunRecord {
  id: string;
  actorId: string;
  toolName: string;
  tier: AiToolTier;
  status: "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "COMPLETED" | "FAILED";
  inputSummary: Record<string, unknown>;
  outputSummary?: Record<string, unknown> | null;
  createdAt: string;
  completedAt?: string | null;
}

export interface ApprovalRequestRecord {
  id: string;
  aiRunId: string;
  requestedBy: string;
  actionSummary: string;
  targetType: string;
  targetId?: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}
