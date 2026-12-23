import { AppError } from "../middleware/errorHandler.js";
import type {
  AIProvider,
  AiGenerateStructuredRequest,
  AiGenerateStructuredResponse,
  AiGenerateTextRequest,
  AiGenerateTextResponse,
} from "./provider.js";

function extractJsonBlock(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  return JSON.parse(candidate);
}

export class GroqAiProvider implements AIProvider {
  readonly providerName = "groq";
  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model = "llama-3.3-70b-versatile") {
    this.apiKey = apiKey;
    this.model = model;
  }

  private async callApi(
    req: AiGenerateTextRequest,
    jsonMode: boolean
  ): Promise<AiGenerateTextResponse> {
    const start = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);

    try {
      const messages: Array<{ role: "system" | "user"; content: string }> = [];
      if (req.systemPrompt) {
        messages.push({ role: "system", content: req.systemPrompt });
      }
      messages.push({
        role: "user",
        content: jsonMode
          ? `${req.userPrompt}\n\nReturn ONLY valid JSON matching the requested schema.`
          : req.userPrompt,
      });

      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature: req.temperature ?? 0.4,
          max_tokens: req.maxTokens ?? 1200,
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: controller.signal,
      });

      const payload = (await res.json().catch(() => null)) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        error?: { message?: string };
      } | null;

      if (!res.ok) {
        const msg = payload?.error?.message || `Groq API error (${res.status})`;
        const code = res.status === 429 ? "AI_RATE_LIMITED" : "AI_PROVIDER_ERROR";
        throw new AppError(res.status === 429 ? 429 : 502, code, msg);
      }

      const text = payload?.choices?.[0]?.message?.content?.trim() || "";
      if (!text) {
        throw new AppError(502, "AI_EMPTY_RESPONSE", "Groq returned an empty response.");
      }

      return {
        text,
        model: this.model,
        provider: this.providerName,
        inputTokensEstimate: payload?.usage?.prompt_tokens,
        outputTokensEstimate: payload?.usage?.completion_tokens,
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        throw new AppError(504, "AI_TIMEOUT", "Groq request timed out.");
      }
      throw new AppError(
        502,
        "AI_PROVIDER_ERROR",
        err instanceof Error ? err.message : "Groq request failed."
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  async generateText(req: AiGenerateTextRequest): Promise<AiGenerateTextResponse> {
    return this.callApi(req, false);
  }

  async generateStructured<T>(
    req: AiGenerateStructuredRequest<T>
  ): Promise<AiGenerateStructuredResponse<T>> {
    const response = await this.callApi(req, true);
    let parsedJson: unknown;
    try {
      parsedJson = extractJsonBlock(response.text);
    } catch {
      throw new AppError(502, "AI_INVALID_JSON", "Groq returned invalid JSON output.");
    }

    const validated = req.schema.safeParse(parsedJson);
    if (!validated.success) {
      throw new AppError(502, "AI_SCHEMA_MISMATCH", "Groq output did not match expected schema.");
    }

    return {
      data: validated.data,
      model: response.model,
      provider: response.provider,
      inputTokensEstimate: response.inputTokensEstimate,
      outputTokensEstimate: response.outputTokensEstimate,
      latencyMs: response.latencyMs,
    };
  }
}
