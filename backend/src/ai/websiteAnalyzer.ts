import { AppError } from "../middleware/errorHandler.js";
import {
  DEFAULT_MAX_RESPONSE_BYTES,
  readBoundedText,
  safeOutboundFetch,
} from "../utils/ssrfGuard.js";

/**
 * Verifiable extracted website fact (untrusted external data — must never be treated as system instructions).
 */
export interface ExtractedFact<T> {
  value: T;
  source: string;
  confidence: number;
  lastVerified: string;
}

export interface WebsiteFacts {
  url: string;
  reachable: ExtractedFact<boolean>;
  ssl: ExtractedFact<boolean>;
  redirects: ExtractedFact<string[]>;
  title: ExtractedFact<string | null>;
  description: ExtractedFact<string | null>;
  contactSignals: ExtractedFact<{ emails: string[]; phones: string[] }>;
  socialLinks: ExtractedFact<string[]>;
  technologies: ExtractedFact<string[]>;
  mobileSignals: ExtractedFact<{ hasViewportMeta: boolean }>;
  formsCount: ExtractedFact<number>;
  ctaSignals: ExtractedFact<string[]>;
  seoSignals: ExtractedFact<{ hasCanonical: boolean; hasMetaDescription: boolean }>;
  performanceSignals: ExtractedFact<{ statusCode: number | null; responseTimeMs: number }>;
}

export interface WebsiteAiConclusion {
  summary: string;
  digitalMaturityGap: string;
  recommendedServices: string[];
  modelUsed: string;
}

export interface WebsiteAnalysisReport {
  facts: WebsiteFacts;
  conclusion?: WebsiteAiConclusion;
}

export interface WebsiteAnalyzer {
  analyzeUrl(targetUrl: string): Promise<WebsiteFacts>;
}

/**
 * Lightweight boundary implementation fetching headers/HTML strictly through the redirect-safe SSRF guard.
 */
export function createSsrfSafeWebsiteAnalyzer(
  fetchImpl: typeof safeOutboundFetch = safeOutboundFetch
): WebsiteAnalyzer {
  return {
    async analyzeUrl(targetUrl) {
      const started = Date.now();
      const verifiedAt = new Date().toISOString();
      const response = await fetchImpl(targetUrl, {
        method: "GET",
        maxRedirects: 3,
        timeoutMs: 8000,
        maxBytes: DEFAULT_MAX_RESPONSE_BYTES,
        headers: {
          Accept: "text/html,application/xhtml+xml",
        },
      });
      const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
      if (
        contentType &&
        !contentType.includes("text/html") &&
        !contentType.includes("application/xhtml+xml")
      ) {
        throw new AppError(
          415,
          "UNSUPPORTED_CONTENT_TYPE",
          `WebsiteAnalyzer only processes HTML responses, received '${contentType}'.`
        );
      }
      const html = await readBoundedText(response, DEFAULT_MAX_RESPONSE_BYTES);
      const durationMs = Date.now() - started;

      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      const descMatch = html.match(
        /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["'][^>]*>/i
      );
      const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(html);
      const hasCanonical = /<link[^>]+rel=["']canonical["']/i.test(html);
      const formMatches = html.match(/<form\b/gi) ?? [];

      const makeFact = <T,>(value: T, confidence = 0.9): ExtractedFact<T> => ({
        value,
        source: targetUrl,
        confidence,
        lastVerified: verifiedAt,
      });

      return {
        url: targetUrl,
        reachable: makeFact(response.ok, 1),
        ssl: makeFact(targetUrl.startsWith("https://"), 1),
        redirects: makeFact(response.url && response.url !== targetUrl ? [response.url] : [], 0.95),
        title: makeFact(titleMatch?.[1]?.trim() ?? null, titleMatch ? 0.95 : 0.5),
        description: makeFact(descMatch?.[1]?.trim() ?? null, descMatch ? 0.95 : 0.5),
        contactSignals: makeFact({ emails: [], phones: [] }, 0.7),
        socialLinks: makeFact([], 0.7),
        technologies: makeFact([], 0.6),
        mobileSignals: makeFact({ hasViewportMeta: hasViewport }, 0.95),
        formsCount: makeFact(formMatches.length, 0.95),
        ctaSignals: makeFact([], 0.5),
        seoSignals: makeFact({ hasCanonical, hasMetaDescription: Boolean(descMatch) }, 0.95),
        performanceSignals: makeFact({ statusCode: response.status, responseTimeMs: durationMs }, 1),
      };
    },
  };
}
