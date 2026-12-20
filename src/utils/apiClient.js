import { API_BASE_URL } from "../config/siteConfig";

export class ApiError extends Error {
  constructor(message, { status = 500, code = "API_ERROR", requestId = null, details = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

function buildUrl(path, query) {
  const base = API_BASE_URL.replace(/\/$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${base}${cleanPath}`);

  if (query && typeof query === "object") {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

export async function apiRequest(path, { method = "GET", body, query, headers = {}, timeoutMs = 65000 } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const fetchHeaders = {
      ...headers,
    };

    let payload;
    if (body !== undefined) {
      fetchHeaders["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }

    const response = await fetch(buildUrl(path, query), {
      method,
      credentials: "include",
      headers: fetchHeaders,
      body: payload,
      signal: controller.signal,
    });

    const isJson = response.headers.get("content-type")?.includes("application/json");
    const parsed = isJson ? await response.json().catch(() => null) : null;

    if (!response.ok) {
      const errorMessage =
        parsed?.error?.message ||
        parsed?.message ||
        `Request failed with status ${response.status}`;
      throw new ApiError(errorMessage, {
        status: response.status,
        code: parsed?.error?.code || "HTTP_ERROR",
        requestId: parsed?.requestId || null,
        details: parsed?.error || null,
      });
    }

    return parsed;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err?.name === "AbortError") {
      throw new ApiError("Request timed out while waiting for server response.", {
        status: 408,
        code: "TIMEOUT",
      });
    }
    throw new ApiError(err?.message || "Network request failed.", {
      status: 0,
      code: "NETWORK_ERROR",
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

export const api = {
  get: (path, query, options) => apiRequest(path, { ...options, method: "GET", query }),
  post: (path, body, options) => apiRequest(path, { ...options, method: "POST", body }),
  patch: (path, body, options) => apiRequest(path, { ...options, method: "PATCH", body }),
  put: (path, body, options) => apiRequest(path, { ...options, method: "PUT", body }),
  delete: (path, options) => apiRequest(path, { ...options, method: "DELETE" }),
};
