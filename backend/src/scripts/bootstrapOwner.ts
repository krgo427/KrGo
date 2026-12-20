import dotenv from "dotenv";
import { eq, sql } from "drizzle-orm";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { createAuditLogger, type AuditLogFn } from "../audit/auditService.js";
import { createAuth } from "../auth/auth.js";
import { parseEnv, type AppEnv } from "../config/env.js";
import { createLogger } from "../config/logger.js";
import { createDbClient, type DbInstance } from "../db/index.js";
import { auditLogs } from "../db/schema/audit.js";
import { user } from "../db/schema/auth.js";

const OWNER_BOOTSTRAP_ADVISORY_LOCK_ID = 904271001;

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
  db: DbInstance | null;
  memoryData?: {
    user: Array<Record<string, unknown>>;
    session: Array<Record<string, unknown>>;
    account: Array<Record<string, unknown>>;
    verification: Array<Record<string, unknown>>;
  };
  rawBootstrapEnv?: Record<string, string | undefined>;
  auditLog?: AuditLogFn;
  requestId?: string | null;
}

export interface BootstrapOwnerResult {
  created: boolean;
  reason: "created" | "owner_already_exists" | "already_consumed";
  userId: string;
  email?: string;
}

export async function isBootstrapConsumedInDb(db: DbInstance): Promise<{
  consumed: boolean;
  reason?: "owner_already_exists" | "already_consumed";
  userId?: string;
}> {
  const existingOwners = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.role, "owner"))
    .limit(1);

  if (existingOwners[0]) {
    return {
      consumed: true,
      reason: "owner_already_exists",
      userId: existingOwners[0].id,
    };
  }

  const existingBootstraps = await db
    .select({ targetId: auditLogs.targetId })
    .from(auditLogs)
    .where(eq(auditLogs.action, "OWNER_BOOTSTRAPPED"))
    .limit(1);

  if (existingBootstraps[0]) {
    return {
      consumed: true,
      reason: "already_consumed",
      userId: existingBootstraps[0].targetId ?? "consumed",
    };
  }

  return { consumed: false };
}

export async function bootstrapInitialOwner(
  params: BootstrapOwnerParams
): Promise<BootstrapOwnerResult> {
  const { env, db, memoryData, auditLog, requestId } = params;
  const raw = params.rawBootstrapEnv ?? process.env;

  const parsed = bootstrapEnvSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid bootstrap owner configuration: ${details}`);
  }

  const normalizedEmail = parsed.data.BOOTSTRAP_OWNER_EMAIL.toLowerCase();
  const { BOOTSTRAP_OWNER_PASSWORD, BOOTSTRAP_OWNER_NAME } = parsed.data;

  // In-memory execution path (for deterministic tests using Better Auth memoryAdapter)
  if (!db && memoryData) {
    const existingOwner = memoryData.user.find((u) => u.role === "owner");
    if (existingOwner) {
      return {
        created: false,
        reason: "owner_already_exists",
        userId: String(existingOwner.id),
      };
    }

    const existingByEmail = memoryData.user.find(
      (u) => typeof u.email === "string" && u.email.toLowerCase() === normalizedEmail
    );
    if (existingByEmail) {
      throw new Error("A user with BOOTSTRAP_OWNER_EMAIL already exists without owner role.");
    }

    const bootstrapAuth = createAuth({
      env,
      memoryData,
      disableSignUp: false,
      autoSignIn: false,
    });

    const signUpResult = await bootstrapAuth.api.signUpEmail({
      body: {
        name: BOOTSTRAP_OWNER_NAME,
        email: normalizedEmail,
        password: BOOTSTRAP_OWNER_PASSWORD,
      },
    });

    const createdUserId = signUpResult?.user?.id;
    if (!createdUserId) {
      throw new Error("Better Auth signUpEmail did not return a user id.");
    }

    const createdUser = memoryData.user.find((u) => u.id === createdUserId);
    if (createdUser) {
      createdUser.role = "owner";
    }

    if (auditLog) {
      await auditLog({
        actor: { type: "system", id: null },
        action: "OWNER_BOOTSTRAPPED",
        target: { type: "user", id: createdUserId },
        after: { role: "owner" },
        requestId: requestId ?? null,
      });
    }

    return {
      created: true,
      reason: "created",
      userId: createdUserId,
      email: normalizedEmail,
    };
  }

  if (!db) {
    throw new Error("Database connection unavailable.");
  }

  const executeOnExecutor = async (executor: DbInstance): Promise<BootstrapOwnerResult> => {
    // Idempotent & durable guard: refuse if any owner exists or OWNER_BOOTSTRAPPED was already logged
    const state = await isBootstrapConsumedInDb(executor);
    if (state.consumed) {
      return {
        created: false,
        reason: state.reason ?? "owner_already_exists",
        userId: state.userId ?? "consumed",
      };
    }

    const existingByEmail = await executor
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, normalizedEmail))
      .limit(1);

    if (existingByEmail[0]) {
      throw new Error("A user with BOOTSTRAP_OWNER_EMAIL already exists without owner role.");
    }

    // Create account strictly via Better Auth API so password hashing & account linkage match runtime
    const bootstrapAuth = createAuth({
      env,
      db: executor,
      disableSignUp: false,
      autoSignIn: false,
    });

    const signUpResult = await bootstrapAuth.api.signUpEmail({
      body: {
        name: BOOTSTRAP_OWNER_NAME,
        email: normalizedEmail,
        password: BOOTSTRAP_OWNER_PASSWORD,
      },
    });

    const createdUserId = signUpResult?.user?.id;
    if (!createdUserId) {
      throw new Error("Better Auth signUpEmail did not return a user id.");
    }

    await executor.update(user).set({ role: "owner" }).where(eq(user.id, createdUserId));

    if (typeof executor.insert === "function" && typeof db.transaction === "function") {
      await executor.insert(auditLogs).values({
        actorType: "system",
        actorId: null,
        action: "OWNER_BOOTSTRAPPED",
        targetType: "user",
        targetId: createdUserId,
        afterJson: { role: "owner" },
        requestId: requestId ?? null,
      });
    } else if (auditLog) {
      await auditLog({
        actor: { type: "system", id: null },
        action: "OWNER_BOOTSTRAPPED",
        target: { type: "user", id: createdUserId },
        after: { role: "owner" },
        requestId: requestId ?? null,
      });
    }

    return {
      created: true,
      reason: "created",
      userId: createdUserId,
      email: normalizedEmail,
    };
  };

  if (typeof db.transaction === "function") {
    return db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${OWNER_BOOTSTRAP_ADVISORY_LOCK_ID})`);
      return executeOnExecutor(tx as unknown as DbInstance);
    });
  }

  return executeOnExecutor(db);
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
