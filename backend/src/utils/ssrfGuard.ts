import dns from "node:dns/promises";
import net from "node:net";
import { AppError } from "../middleware/errorHandler.js";

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const a = parts[0]!;
  const b = parts[1]!;

  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / Tailscale
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
  if (lower.startsWith("::ffff:")) {
    return isPrivateIpv4(lower.slice(7));
  }
  return false;
}

export function assertPublicIpAddress(ip: string): void {
  const version = net.isIP(ip);
  if (version === 4 && isPrivateIpv4(ip)) {
    throw new AppError(400, "SSRF_BLOCKED_IP", "Outbound URL resolves to a private IPv4 network.");
  }
  if (version === 6 && isPrivateIpv6(ip)) {
    throw new AppError(400, "SSRF_BLOCKED_IP", "Outbound URL resolves to a private IPv6 network.");
  }
}

/**
 * Validates outbound webhook / HTTP targets syntactically against SSRF vectors.
 */
export function validateOutboundWebhookUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError(400, "INVALID_WEBHOOK_URL", "Outbound URL must be a valid URL.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new AppError(400, "INVALID_WEBHOOK_SCHEME", "Outbound URL must use http or https.");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "metadata.google.internal"
  ) {
    throw new AppError(400, "SSRF_BLOCKED_HOST", "Outbound URL points to a blocked internal hostname.");
  }

  if (net.isIP(hostname) !== 0) {
    assertPublicIpAddress(hostname);
  }

  return parsed;
}

/**
 * Resolves DNS records for a target hostname and blocks private/internal IPs (DNS rebinding defense).
 */
export async function resolveAndValidateOutboundUrl(
  rawUrl: string,
  lookupFn: typeof dns.lookup = dns.lookup
): Promise<URL> {
  const parsed = validateOutboundWebhookUrl(rawUrl);
  if (net.isIP(parsed.hostname) === 0) {
    const records = await lookupFn(parsed.hostname, { all: true });
    if (!Array.isArray(records) || records.length === 0) {
      throw new AppError(400, "SSRF_DNS_RESOLUTION_FAILED", "Could not resolve outbound hostname.");
    }
    for (const record of records) {
      assertPublicIpAddress(record.address);
    }
  }
  return parsed;
}

export interface SafeFetchOptions extends RequestInit {
  maxRedirects?: number;
  timeoutMs?: number;
  maxBytes?: number;
  lookupFn?: typeof dns.lookup;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 8000;
export const DEFAULT_MAX_RESPONSE_BYTES = 1_048_576; // 1 MiB cap

export async function readBoundedText(
  response: Response,
  maxBytes = DEFAULT_MAX_RESPONSE_BYTES
): Promise<string> {
  const contentLength = response.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new AppError(413, "RESPONSE_TOO_LARGE", `Outbound response exceeds ${maxBytes} bytes limit.`);
  }

  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new AppError(413, "RESPONSE_TOO_LARGE", `Outbound response exceeds ${maxBytes} bytes limit.`);
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new AppError(413, "RESPONSE_TOO_LARGE", `Outbound response exceeds ${maxBytes} bytes limit.`);
      }
      chunks.push(value);
    }
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}

/**
 * Performs HTTP fetch with manual redirect inspection and timeout guard so every hop passes SSRF validation.
 */
export async function safeOutboundFetch(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<Response> {
  const maxRedirects = options.maxRedirects ?? 3;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = options.fetchImpl ?? fetch;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const validated = await resolveAndValidateOutboundUrl(currentUrl, options.lookupFn);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await fetchFn(validated.toString(), {
        ...options,
        redirect: "manual",
        signal: options.signal ?? controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new AppError(504, "OUTBOUND_TIMEOUT", `Outbound request timed out after ${timeoutMs}ms.`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        return response;
      }
      if (hop === maxRedirects) {
        throw new AppError(400, "TOO_MANY_REDIRECTS", "Outbound URL exceeded maximum redirect hops.");
      }
      currentUrl = new URL(location, validated).toString();
      continue;
    }

    return response;
  }

  throw new AppError(400, "TOO_MANY_REDIRECTS", "Outbound URL exceeded maximum redirect hops.");
}
