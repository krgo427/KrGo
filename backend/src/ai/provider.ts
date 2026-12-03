import type { ZodType } from "zod";

export type AiTaskTier = "simple" | "research" | "private" | "high_risk";

export interface AiGenerateTextRequest {
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}

export interface AiGenerateTextResponse {
  text: string;
  model: string;
  provider: string;
  inputTokensEstimate?: number;
  outputTokensEstimate?: number;
  latencyMs: number;
}

export interface AiGenerateStructuredRequest<T> extends AiGenerateTextRequest {
  schema: ZodType<T>;
}

export interface AiGenerateStructuredResponse<T> {
  data: T;
  model: string;
  provider: string;
  inputTokensEstimate?: number;
  outputTokensEstimate?: number;
  latencyMs: number;
}

/**
 * Provider-agnostic AI Gateway interface decoupling KrGo business logic from any vendor SDK.
 */
export interface AIProvider {
  readonly providerName: string;
  generateText(req: AiGenerateTextRequest): Promise<AiGenerateTextResponse>;
  generateStructured<T>(
    req: AiGenerateStructuredRequest<T>
  ): Promise<AiGenerateStructuredResponse<T>>;
}

export interface ModelRouteSelection {
  providerName: string;
  model: string;
  requiresApproval: boolean;
}

export class ModelRouter {
  private readonly routes: Record<AiTaskTier, ModelRouteSelection>;

  constructor(routes?: Partial<Record<AiTaskTier, ModelRouteSelection>>) {
    this.routes = {
      simple: routes?.simple ?? {
        providerName: "mock-fast",
        model: "tier-fast-small",
        requiresApproval: false,
      },
      research: routes?.research ?? {
        providerName: "mock-reasoning",
        model: "tier-reasoning-standard",
        requiresApproval: false,
      },
      private: routes?.private ?? {
        providerName: "local-ollama",
        model: "local-private-model",
        requiresApproval: false,
      },
      high_risk: routes?.high_risk ?? {
        providerName: "mock-reasoning",
        model: "tier-reasoning-strong",
        requiresApproval: true,
      },
    };
  }

  resolveRoute(tier: AiTaskTier): ModelRouteSelection {
    return this.routes[tier];
  }
}

export function createMockAiProvider(
  providerName = "mock-provider",
  model = "mock-deterministic-v1"
): AIProvider {
  return {
    providerName,
    async generateText(req) {
      const started = Date.now();
      return {
        text: `[${providerName}:${model}] Draft response for prompt length ${req.userPrompt.length}`,
        model,
        provider: providerName,
        inputTokensEstimate: Math.ceil(req.userPrompt.length / 4),
        outputTokensEstimate: 16,
        latencyMs: Date.now() - started,
      };
    },
    async generateStructured<T>(req: AiGenerateStructuredRequest<T>) {
      const started = Date.now();
      const parsed = req.schema.parse({});
      return {
        data: parsed,
        model,
        provider: providerName,
        inputTokensEstimate: Math.ceil(req.userPrompt.length / 4),
        outputTokensEstimate: 16,
        latencyMs: Date.now() - started,
      };
    },
  };
}
