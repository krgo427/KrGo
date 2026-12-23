import { api } from './apiClient';

const CACHE_TTL_MS = 60_000; // 1 min fresh window
const cache = new Map();
const inFlight = new Map();

function makeKey(path, query) {
  if (!query || typeof query !== 'object') return path;
  const entries = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return path;
  return `${path}?${entries.map(([k, v]) => `${k}=${v}`).join('&')}`;
}

export function getCached(path, query) {
  const key = makeKey(path, query);
  const entry = cache.get(key);
  if (!entry) return null;
  return {
    data: entry.data,
    isFresh: Date.now() - entry.timestamp < CACHE_TTL_MS,
  };
}

export function setCached(path, query, data) {
  const key = makeKey(path, query);
  cache.set(key, { data, timestamp: Date.now() });
}

export function invalidateCache(prefixes = []) {
  if (!prefixes || prefixes.length === 0) {
    cache.clear();
    return;
  }
  const list = Array.isArray(prefixes) ? prefixes : [prefixes];
  for (const key of cache.keys()) {
    if (list.some((prefix) => key.startsWith(prefix))) {
      cache.delete(key);
    }
  }
}

/**
 * Deduplicated, SWR-friendly GET helper for Admin Portal views.
 * Returns cached data immediately if available and refreshes in the background when stale.
 */
export async function fetchWithCache(path, query, { force = false } = {}) {
  const key = makeKey(path, query);
  const existing = cache.get(key);

  if (!force && existing && Date.now() - existing.timestamp < CACHE_TTL_MS) {
    return existing.data;
  }

  if (inFlight.has(key)) {
    return inFlight.get(key);
  }

  const promise = api
    .get(path, query)
    .then((result) => {
      cache.set(key, { data: result, timestamp: Date.now() });
      return result;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise);
  return promise;
}

const ROUTE_PREFETCH_MAP = {
  '/admin': [['/api/v1/dashboard/stats']],
  '/admin/clients': [['/api/v1/clients', { limit: 100 }]],
  '/admin/requests': [['/api/v1/requests', { status: 'unread', limit: 100 }]],
  '/admin/leads': [
    ['/api/v1/leads', { limit: 100 }],
    ['/api/v1/follow-ups', { status: 'PENDING', limit: 50 }],
  ],
  '/admin/billing': [
    ['/api/v1/billing-settings'],
    ['/api/v1/invoices', { limit: 100 }],
  ],
  '/admin/ai': [
    ['/api/v1/ai/status'],
    ['/api/v1/ai/approvals'],
  ],
  '/admin/trash': [['/api/v1/trash']],
};

export function prefetchAdminRoute(routePath) {
  const targets = ROUTE_PREFETCH_MAP[routePath];
  if (!targets) return;
  for (const [path, query] of targets) {
    const cached = getCached(path, query);
    if (!cached?.isFresh) {
      fetchWithCache(path, query).catch(() => {});
    }
  }
}

export function prefetchAdminCore() {
  Object.keys(ROUTE_PREFETCH_MAP).forEach((routePath) => {
    prefetchAdminRoute(routePath);
  });
}
