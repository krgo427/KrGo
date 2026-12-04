import dns from "node:dns";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { AppEnv } from "../config/env.js";
import * as schema from "./schema/index.js";

// Render Linux containers lack outbound IPv6 routing; prefer IPv4 A records when available.
if (typeof dns.setDefaultResultOrder === "function") {
  dns.setDefaultResultOrder("ipv4first");
}

export type DbInstance = NodePgDatabase<typeof schema>;

export interface DbClient {
  pool: Pool | null;
  db: DbInstance | null;
}

export function describeDatabaseTarget(databaseUrl?: string): {
  configured: boolean;
  host: string | null;
  port: number | null;
  usesSupabaseDirectHost: boolean;
  usesSessionPooler: boolean;
} {
  if (!databaseUrl) {
    return {
      configured: false,
      host: null,
      port: null,
      usesSupabaseDirectHost: false,
      usesSessionPooler: false,
    };
  }

  try {
    const parsed = new URL(databaseUrl);
    const host = parsed.hostname.toLowerCase();
    const port = Number(parsed.port || "5432");
    return {
      configured: true,
      host,
      port: Number.isFinite(port) ? port : 5432,
      usesSupabaseDirectHost: /^db\.[a-z0-9]+\.supabase\.co$/i.test(host),
      usesSessionPooler: host.includes(".pooler.supabase.com"),
    };
  } catch {
    return {
      configured: true,
      host: null,
      port: null,
      usesSupabaseDirectHost: false,
      usesSessionPooler: false,
    };
  }
}

export function resolveSslConfig(
  sslMode: AppEnv["DB_SSL_MODE"]
): false | { rejectUnauthorized: boolean } {
  if (sslMode === "disable") return false;
  if (sslMode === "verify-full") return { rejectUnauthorized: true };
  return { rejectUnauthorized: false };
}

export function createDbClient(env: Pick<AppEnv, "DATABASE_URL" | "DB_SSL_MODE">): DbClient {
  if (!env.DATABASE_URL) {
    return { pool: null, db: null };
  }

  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    ssl: resolveSslConfig(env.DB_SSL_MODE),
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    max: 10,
  });

  const db = drizzle(pool, { schema });
  return { pool, db };
}

export interface ReadinessQueryable {
  query(sql: string): Promise<unknown>;
}

export async function checkDbReadiness(
  pool: ReadinessQueryable | null,
  timeoutMs = 2000
): Promise<{ ok: boolean }> {
  if (!pool) {
    return { ok: false };
  }

  let timerId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<{ ok: false }>((resolve) => {
    timerId = setTimeout(() => resolve({ ok: false }), timeoutMs);
  });

  const queryPromise = pool
    .query("SELECT 1")
    .then(() => ({ ok: true as const }))
    .catch(() => ({ ok: false as const }));

  try {
    return await Promise.race([queryPromise, timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }
}
