import dotenv from "dotenv";
import { eq } from "drizzle-orm";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { createAuditLogger, type AuditLogFn } from "../audit/auditService.js";
import { createAuth } from "../auth/auth.js";
import { parseEnv, type AppEnv } from "../config/env.js";
import { createLogger } from "../config/logger.js";
import { createDbClient, type DbInstance } from "../db/index.js";
import { user } from "../db/schema/auth.js";

const bootstrapEnvSchema = z.object({
  BOOTSTRAP_OWNER_EMAIL: z.string().trim().email("BOOTSTRAP_OWNER_EMAIL must be a valid email"),
  BOOTSTRAP_OWNER_PASSWORD: z
    .string()
    .min(8, "BOOTSTRAP_OWNER_PASSWORD must be at least 8 characters")
    .max(128, "BOOTSTRAP_OWNER_PASSWORD must not exceed 128 characters"),
  BOOTSTRAP_OWNER_NAME: z.string().trim().min(1).default("KrGo Owner"),
});

export interface BootstrapOwnerParams {
  env: AppEnv;
  db: DbInstance;
  rawBootstrapEnv?: Record<string, string | undefined>;
  auditLog?: AuditLogFn;
}

export interface BootstrapOwnerResult {
  created: boolean;
  reason: "created" | "owner_already_exists";
  userId: string;
}

export async function bootstrapInitialOwner(
  params: BootstrapOwnerParams
): Promise<BootstrapOwnerResult> {
  const { env, db, auditLog } = params;
  const raw = params.rawBootstrapEnv ?? process.env;

  const parsed = bootstrapEnvSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid bootstrap owner configuration: ${details}`);
  }

  const { BOOTSTRAP_OWNER_EMAIL, BOOTSTRAP_OWNER_PASSWORD, BOOTSTRAP_OWNER_NAME } = parsed.data;

  // Idempotent guard: create initial owner only once
  const existingOwners = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.role, "owner"))
    .limit(1);

  if (existingOwners[0]) {
    return {
      created: false,
      reason: "owner_already_exists",
      userId: existingOwners[0].id,
    };
  }

  const existingByEmail = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, BOOTSTRAP_OWNER_EMAIL))
    .limit(1);

  if (existingByEmail[0]) {
    throw new Error("A user with BOOTSTRAP_OWNER_EMAIL already exists without owner role.");
  }

  // Create account strictly via Better Auth API so password hashing & account linkage match runtime
  const bootstrapAuth = createAuth({
    env,
    db,
    disableSignUp: false,
  });

  const signUpResult = await bootstrapAuth.api.signUpEmail({
    body: {
      name: BOOTSTRAP_OWNER_NAME,
      email: BOOTSTRAP_OWNER_EMAIL,
      password: BOOTSTRAP_OWNER_PASSWORD,
    },
  });

  const createdUserId = signUpResult?.user?.id;
  if (!createdUserId) {
    throw new Error("Better Auth signUpEmail did not return a user id.");
  }

  await db.update(user).set({ role: "owner" }).where(eq(user.id, createdUserId));

  if (auditLog) {
    await auditLog({
      actor: { type: "system", id: null },
      action: "OWNER_BOOTSTRAPPED",
      target: { type: "user", id: createdUserId },
      after: { role: "owner" },
    });
  }

  return {
    created: true,
    reason: "created",
    userId: createdUserId,
  };
}

async function runCli(): Promise<void> {
  dotenv.config();
  const env = parseEnv(process.env);
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required to bootstrap the owner account.");
  }

  const logger = createLogger(env);
  const { pool, db } = createDbClient(env);
  if (!pool || !db) {
    throw new Error("Database connection unavailable.");
  }

  try {
    const auditLog = createAuditLogger({ db, logger });
    const result = await bootstrapInitialOwner({ env, db, auditLog });
    if (result.created) {
      logger.info({ userId: result.userId }, "Initial owner account created.");
    } else {
      logger.info({ userId: result.userId }, "Initial owner account already exists; skipped.");
    }
  } finally {
    await pool.end();
  }
}

const isMainModule =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  runCli().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : "Owner bootstrap failed";
    console.error("Bootstrap owner error:", message);
    process.exit(1);
  });
}
