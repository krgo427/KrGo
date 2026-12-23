import type { AppEnv } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";
import { GeminiAiProvider } from "./geminiProvider.js";
import { GroqAiProvider } from "./groqProvider.js";
import type {
  AIProvider,
  AiGenerateStructuredRequest,
  AiGenerateStructuredResponse,
  AiGenerateTextRequest,
  AiGenerateTextResponse,
} from "./provider.js";

export class FallbackAiGateway implements AIProvider {
  readonly providerName = "krgo-ai-gateway";
  private readonly providers: AIProvider[];

  constructor(providers: AIProvider[]) {
    this.providers = providers;
  }

  isConfigured(): boolean {
    return this.providers.length > 0;
  }

  async generateText(req: AiGenerateTextRequest): Promise<AiGenerateTextResponse> {
    if (this.providers.length === 0) {
      throw new AppError(
        503,
        "AI_NOT_CONFIGURED",
        "No AI provider API key configured. Set GEMINI_API_KEY or GROQ_API_KEY on the server."
      );
    }

    let lastError: unknown;
    for (const provider of this.providers) {
      try {
        return await provider.generateText(req);
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError;
  }

  async generateStructured<T>(
    req: AiGenerateStructuredRequest<T>
  ): Promise<AiGenerateStructuredResponse<T>> {
    if (this.providers.length === 0) {
      throw new AppError(
        503,
        "AI_NOT_CONFIGURED",
        "No AI provider API key configured. Set GEMINI_API_KEY or GROQ_API_KEY on the server."
      );
    }

    let lastError: unknown;
    for (const provider of this.providers) {
      try {
        return await provider.generateStructured(req);
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError;
  }
}

export function createKrGoAiGateway(env: AppEnv): FallbackAiGateway {
  const providers: AIProvider[] = [];
  if (env.GEMINI_API_KEY) {
    providers.push(new GeminiAiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL));
  }
  if (env.GROQ_API_KEY) {
    providers.push(new GroqAiProvider(env.GROQ_API_KEY, env.GROQ_MODEL));
  }
  return new FallbackAiGateway(providers);
}
