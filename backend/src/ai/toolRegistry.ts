import { z, type ZodType } from "zod";
import { hasPermission, type Permission, type Role } from "../auth/permissions.js";
import { AppError } from "../middleware/errorHandler.js";
import type { AiToolTier } from "./contracts.js";
import type { AiGovernanceStore } from "./runLogger.js";

export type AiRiskLevel = "low" | "medium" | "high";

export interface RegisteredAiTool<TInput = unknown, TOutput = unknown> {
  name: string;
  description: string;
  inputSchema: ZodType<TInput>;
  permission: Permission;
  riskLevel: AiRiskLevel;
  executionMode: AiToolTier;
  handler?: (
    input: TInput,
    ctx: { actorId: string; actorRole: Role; requestId?: string | null }
  ) => Promise<TOutput>;
}

export class AiToolRegistry {
  private readonly tools = new Map<string, RegisteredAiTool<unknown, unknown>>();

  register<TInput, TOutput>(tool: RegisteredAiTool<TInput, TOutput>): this {
    const erased: RegisteredAiTool<unknown, unknown> = {
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema as ZodType<unknown>,
      permission: tool.permission,
      riskLevel: tool.riskLevel,
      executionMode: tool.executionMode,
      handler: tool.handler
        ? async (input, ctx) => tool.handler!(input as TInput, ctx)
        : undefined,
    };
    this.tools.set(tool.name, erased);
    return this;
  }

  listDefinitions(): Array<Omit<RegisteredAiTool, "handler" | "inputSchema">> {
    return Array.from(this.tools.values()).map((tool) => ({
      name: tool.name,
      description: tool.description,
      permission: tool.permission,
      riskLevel: tool.riskLevel,
      executionMode: tool.executionMode,
    }));
  }

  async invoke<TOutput = unknown>(
    toolName: string,
    rawInput: unknown,
    ctx: {
      actorId: string;
      actorRole: Role;
      requestId?: string | null;
      approved?: boolean;
      governanceStore?: AiGovernanceStore;
    }
  ): Promise<{ executed: boolean; approvalRequired?: boolean; approvalId?: string; result?: TOutput }> {
    const tool = this.tools.get(toolName);
    if (!tool) {
      throw new AppError(404, "AI_TOOL_NOT_FOUND", `Tool '${toolName}' is not registered.`);
    }

    if (!hasPermission(ctx.actorRole, tool.permission)) {
      throw new AppError(403, "FORBIDDEN", "Insufficient permissions to invoke AI tool.");
    }

    const parsed = tool.inputSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(400, "INVALID_TOOL_INPUT", "AI tool input failed schema validation.");
    }

    // High-risk or EXECUTE tools require explicit human approval before side-effecting execution
    if ((tool.executionMode === "EXECUTE" || tool.riskLevel === "high") && !ctx.approved) {
      if (ctx.governanceStore) {
        const approval = await ctx.governanceStore.createApprovalRequest({
          requestedBy: ctx.actorId,
          toolName: tool.name,
          actionSummary: `${tool.name}: ${tool.description}`,
          targetType: "ai_tool",
          payloadPreview: parsed.data as Record<string, unknown>,
        });
        return { executed: false, approvalRequired: true, approvalId: approval.id };
      }
      return { executed: false, approvalRequired: true };
    }

    if (!tool.handler) {
      throw new AppError(501, "TOOL_HANDLER_NOT_BOUND", `Tool '${toolName}' has no runtime handler.`);
    }

    const result = (await tool.handler(parsed.data, {
      actorId: ctx.actorId,
      actorRole: ctx.actorRole,
      requestId: ctx.requestId ?? null,
    })) as TOutput;

    return { executed: true, result };
  }
}

export function createBaselineAiToolRegistry(): AiToolRegistry {
  const registry = new AiToolRegistry();

  registry
    .register({
      name: "getLead",
      description: "Read a single CRM lead profile by ID",
      inputSchema: z.object({ leadId: z.number().int().positive() }),
      permission: "leads:read",
      riskLevel: "low",
      executionMode: "READ",
    })
    .register({
      name: "getClient",
      description: "Read a single client profile by UUID",
      inputSchema: z.object({ clientId: z.string().uuid() }),
      permission: "clients:read",
      riskLevel: "low",
      executionMode: "READ",
    })
    .register({
      name: "searchClients",
      description: "Search clients with bounded pagination",
      inputSchema: z.object({
        query: z.string().trim().min(1).max(120),
        limit: z.number().int().min(1).max(25).default(10),
      }),
      permission: "clients:read",
      riskLevel: "low",
      executionMode: "READ",
    })
    .register({
      name: "getPipeline",
      description: "Read current CRM lead pipeline counts and active follow-ups",
      inputSchema: z.object({ status: z.string().optional() }),
      permission: "leads:read",
      riskLevel: "low",
      executionMode: "READ",
    })
    .register({
      name: "draftEmail",
      description: "Draft a personalized follow-up email without sending",
      inputSchema: z.object({
        recipientName: z.string().min(1),
        context: z.string().min(1).max(2000),
      }),
      permission: "leads:read",
      riskLevel: "low",
      executionMode: "DRAFT",
    })
    .register({
      name: "draftWhatsApp",
      description: "Draft a structured WhatsApp follow-up message without sending",
      inputSchema: z.object({
        recipientName: z.string().min(1),
        context: z.string().min(1).max(1000),
      }),
      permission: "leads:read",
      riskLevel: "low",
      executionMode: "DRAFT",
    })
    .register({
      name: "createFollowUp",
      description: "Create a scheduled follow-up reminder in CRM",
      inputSchema: z.object({
        leadId: z.number().int().positive(),
        title: z.string().min(1).max(255),
        dueAt: z.string().datetime({ offset: true }),
      }),
      permission: "followups:write",
      riskLevel: "medium",
      executionMode: "EXECUTE",
    });

  return registry;
}
