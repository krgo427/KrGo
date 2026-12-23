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

export class GeminiAiProvider implements AIProvider {
  readonly providerName = "gemini";
  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model = "gemini-2.5-flash-lite") {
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
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        this.model
      )}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

      const body: Record<string, unknown> = {
        contents: [{ role: "user", parts: [{ text: req.userPrompt }] }],
        generationConfig: {
          temperature: req.temperature ?? 0.4,
          maxOutputTokens: req.maxTokens ?? 1200,
          ...(jsonMode ? { responseMimeType: "application/json" } : {}),
        },
      };

      if (req.systemPrompt) {
        body.systemInstruction = {
          parts: [{ text: req.systemPrompt }],
        };
      }

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const payload = (await res.json().catch(() => null)) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
        error?: { message?: string; status?: string };
      } | null;

      if (!res.ok) {
        const msg = payload?.error?.message || `Gemini API error (${res.status})`;
        const code = res.status === 429 ? "AI_RATE_LIMITED" : "AI_PROVIDER_ERROR";
        throw new AppError(res.status === 429 ? 429 : 502, code, msg);
      }

      const text =
        payload?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("")?.trim() || "";
      if (!text) {
        throw new AppError(502, "AI_EMPTY_RESPONSE", "Gemini returned an empty response.");
      }

      return {
        text,
        model: this.model,
        provider: this.providerName,
        inputTokensEstimate: payload?.usageMetadata?.promptTokenCount,
        outputTokensEstimate: payload?.usageMetadata?.candidatesTokenCount,
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        throw new AppError(504, "AI_TIMEOUT", "Gemini request timed out.");
      }
      throw new AppError(
        502,
        "AI_PROVIDER_ERROR",
        err instanceof Error ? err.message : "Gemini request failed."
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
      throw new AppError(502, "AI_INVALID_JSON", "Gemini returned invalid JSON output.");
    }

    const validated = req.schema.safeParse(parsedJson);
    if (!validated.success) {
      throw new AppError(502, "AI_SCHEMA_MISMATCH", "Gemini output did not match expected schema.");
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
