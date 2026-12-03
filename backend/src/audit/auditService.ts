import type { Logger } from "pino";
import type { DbInstance } from "../db/index.js";
import { auditLogs } from "../db/schema/audit.js";

export type AuditActorType = "user" | "system" | "ai";

export interface AuditActor {
  type: AuditActorType;
  id?: string | null;
}

export interface AuditTarget {
  type: string;
  id?: string | null;
}

export interface AuditLogInput {
  actor: AuditActor;
  action: string;
  target: AuditTarget;
  before?: unknown;
  after?: unknown;
  requestId?: string | null;
}

export interface RecordedAuditEntry {
  actorType: AuditActorType;
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  beforeJson: unknown;
  afterJson: unknown;
  requestId: string | null;
}

const SENSITIVE_KEY_PATTERN =
  /password|passcode|token|secret|cookie|authorization|apikey|smtppass|database_url/i;

export function sanitizeAuditData(value: unknown, depth = 0): unknown {
  if (value === undefined || value === null) return null;
  if (depth > 5) return "[TRUNCATED]";
  if (typeof value !== "object") return value;
  if (value instanceof Date) return value.toISOString();

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditData(item, depth + 1));
  }

  const output: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      output[key] = "[REDACTED]";
    } else {
      output[key] = sanitizeAuditData(val, depth + 1);
    }
  }
  return output;
}

export type AuditLogFn = (entry: AuditLogInput) => Promise<void>;

export interface CreateAuditLoggerOptions {
  db?: DbInstance | null;
  logger?: Pick<Logger, "error" | "warn">;
  sink?: RecordedAuditEntry[];
}

export function createAuditLogger(options: CreateAuditLoggerOptions = {}): AuditLogFn {
  const { db, logger, sink } = options;

  return async function auditLog(input: AuditLogInput): Promise<void> {
    const record: RecordedAuditEntry = {
      actorType: input.actor.type,
      actorId: input.actor.id ?? null,
      action: input.action,
      targetType: input.target.type,
      targetId: input.target.id ?? null,
      beforeJson: input.before !== undefined ? sanitizeAuditData(input.before) : null,
      afterJson: input.after !== undefined ? sanitizeAuditData(input.after) : null,
      requestId: input.requestId ?? null,
    };

    if (sink) {
      sink.push(record);
    }

    if (!db) {
      return;
    }

    try {
      await db.insert(auditLogs).values({
        actorType: record.actorType,
        actorId: record.actorId,
        action: record.action,
        targetType: record.targetType,
        targetId: record.targetId,
        beforeJson: record.beforeJson,
        afterJson: record.afterJson,
        requestId: record.requestId,
      });
    } catch (err) {
      logger?.error(
        { action: record.action, targetType: record.targetType, requestId: record.requestId, err },
        "Failed to persist audit log entry"
      );
    }
  };
}
