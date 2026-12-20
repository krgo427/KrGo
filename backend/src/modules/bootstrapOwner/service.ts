import crypto from "node:crypto";
import type { AuditLogFn, RecordedAuditEntry } from "../../audit/auditService.js";
import type { AppEnv } from "../../config/env.js";
import type { DbInstance } from "../../db/index.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  bootstrapInitialOwner,
  isBootstrapConsumedInDb,
} from "../../scripts/bootstrapOwner.js";
import type {
  BootstrapOwnerBody,
  BootstrapOwnerStatusDto,
  BootstrapOwnerSuccessDto,
} from "./schema.js";

export function verifyBootstrapToken(
  providedToken: string | undefined,
  expectedToken: string | undefined
): boolean {
  if (!providedToken || !expectedToken) {
    return false;
  }
  const normalizedProvided = providedToken.trim();
  const normalizedExpected = expectedToken.trim();
  if (!normalizedProvided || !normalizedExpected) {
    return false;
  }
  const providedDigest = crypto.createHash("sha256").update(normalizedProvided, "utf8").digest();
  const expectedDigest = crypto.createHash("sha256").update(normalizedExpected, "utf8").digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

export interface BootstrapOwnerMemoryState {
  user: Array<Record<string, unknown>>;
  session: Array<Record<string, unknown>>;
  account: Array<Record<string, unknown>>;
  verification: Array<Record<string, unknown>>;
}

export interface CreateBootstrapOwnerServiceOptions {
  env: AppEnv;
  db: DbInstance | null;
  auditLog: AuditLogFn;
  memoryData?: BootstrapOwnerMemoryState;
  auditSink?: RecordedAuditEntry[];
}

export interface BootstrapOwnerService {
  getStatus(): Promise<BootstrapOwnerStatusDto>;
  setupOwner(input: {
    providedToken?: string;
    body: BootstrapOwnerBody;
    requestId?: string | null;
  }): Promise<BootstrapOwnerSuccessDto>;
}

export function createBootstrapOwnerService(
  options: CreateBootstrapOwnerServiceOptions
): BootstrapOwnerService {
  const { env, db, auditLog, memoryData, auditSink } = options;

  // Serialize concurrent requests cleanly in-process alongside PostgreSQL advisory transaction lock
  let lockChain: Promise<void> = Promise.resolve();
  function runSerialized<T>(task: () => Promise<T>): Promise<T> {
    const result = lockChain.then(task);
    lockChain = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  async function checkConsumed(): Promise<boolean> {
    if (db) {
      const state = await isBootstrapConsumedInDb(db);
      return state.consumed;
    }
    if (memoryData) {
      const hasOwner = memoryData.user.some((u) => u.role === "owner");
      const hasAudit = Boolean(auditSink?.some((a) => a.action === "OWNER_BOOTSTRAPPED"));
      return hasOwner || hasAudit;
    }
    return true;
  }

  return {
    async getStatus() {
      const tokenConfigured = Boolean(env.OWNER_BOOTSTRAP_TOKEN);
      if (!tokenConfigured) {
        return { available: false, consumed: await checkConsumed().catch(() => false) };
      }

      const consumed = await checkConsumed();
      return {
        available: tokenConfigured && !consumed,
        consumed,
      };
    },

    async setupOwner({ providedToken, body, requestId }) {
      const configuredToken = env.OWNER_BOOTSTRAP_TOKEN;
      if (!configuredToken) {
        throw new AppError(403, "BOOTSTRAP_DISABLED", "One-time owner setup is disabled.");
      }

      const tokenToVerify = providedToken;
      if (!tokenToVerify) {
        throw new AppError(401, "MISSING_BOOTSTRAP_TOKEN", "Bootstrap token is required.");
      }

      if (!verifyBootstrapToken(tokenToVerify, configuredToken)) {
        await auditLog({
          actor: { type: "system", id: "bootstrap-owner-http" },
          action: "OWNER_BOOTSTRAP_DENIED",
          target: { type: "user", id: "bootstrap" },
          after: { reason: "invalid_bootstrap_token" },
          requestId: requestId ?? null,
        });
        throw new AppError(401, "INVALID_BOOTSTRAP_TOKEN", "Invalid bootstrap token.");
      }

      return runSerialized(async () => {
        const alreadyConsumed = await checkConsumed();
        if (alreadyConsumed) {
          throw new AppError(
            409,
            "BOOTSTRAP_ALREADY_CONSUMED",
            "Owner bootstrap has already been completed and cannot be reused."
          );
        }

        if (!db && !memoryData) {
          throw new AppError(503, "DB_UNAVAILABLE", "Database connection is not available.");
        }

        const result = await bootstrapInitialOwner({
          env,
          db,
          memoryData,
          rawBootstrapEnv: {
            BOOTSTRAP_OWNER_EMAIL: body.email,
            BOOTSTRAP_OWNER_PASSWORD: body.password,
            BOOTSTRAP_OWNER_NAME: body.name,
          },
          auditLog,
          requestId: requestId ?? null,
        });

        if (!result.created) {
          throw new AppError(
            409,
            "BOOTSTRAP_ALREADY_CONSUMED",
            "Owner bootstrap has already been completed and cannot be reused."
          );
        }

        return {
          ownerCreated: true,
          email: result.email ?? body.email,
          role: "owner",
        };
      });
    },
  };
}
