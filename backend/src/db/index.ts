import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { AppEnv } from "../config/env.js";
import * as schema from "./schema/index.js";

export type DbInstance = NodePgDatabase<typeof schema>;

export interface DbClient {
  pool: Pool | null;
  db: DbInstance | null;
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
    connectionTimeoutMillis: 3000,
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
