import dotenv from "dotenv";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "../config/env.js";
import { createDbClient } from "../db/index.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REVIEWED_MIGRATION_FILES = [
  "0001_better_auth.sql",
  "0002_rbac_and_audit.sql",
  "0003_crm_and_soft_delete.sql",
  "0004_billing_payments.sql",
  "0006_ai_foundation.sql",
  "0007_ai_and_user_email.sql",
];

async function applyReviewedAuthMigrations(): Promise<void> {
  const env = parseEnv(process.env);
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required to apply reviewed auth migrations.");
  }

  const { pool } = createDbClient(env);
  if (!pool) {
    throw new Error("Failed to create PostgreSQL pool.");
  }

  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.krgo_applied_migrations (
        filename text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
      );
    `);

    const migrationsDir = path.resolve(__dirname, "../db/migrations");

    for (const filename of REVIEWED_MIGRATION_FILES) {
      const filePath = path.join(migrationsDir, filename);
      const sqlText = fs.readFileSync(filePath, "utf8");
      const checksum = crypto.createHash("sha256").update(sqlText).digest("hex");

      const existing = await client.query(
        "SELECT checksum FROM public.krgo_applied_migrations WHERE filename = $1",
        [filename]
      );

      if (existing.rows.length > 0) {
        if (existing.rows[0]?.checksum !== checksum) {
          throw new Error(`Checksum mismatch for already-applied migration: ${filename}`);
        }
        console.log(`Skipping already applied migration: ${filename}`);
        continue;
      }

      const statements = sqlText
        .split("--> statement-breakpoint")
        .map((stmt) => stmt.trim())
        .filter(Boolean);

      await client.query("BEGIN");
      try {
        for (const statement of statements) {
          await client.query(statement);
        }
        await client.query(
          "INSERT INTO public.krgo_applied_migrations (filename, checksum) VALUES ($1, $2)",
          [filename, checksum]
        );
        await client.query("COMMIT");
        console.log(`Applied reviewed migration: ${filename}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
  } finally {
    client.release();
    await pool.end();
  }
}

applyReviewedAuthMigrations().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : "Unknown migration error";
  console.error("Auth migration failed:", message);
  process.exit(1);
});
