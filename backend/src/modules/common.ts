import { z } from "zod";
import type { Role } from "../auth/permissions.js";
import type { DbInstance } from "../db/index.js";
import { AppError } from "../middleware/errorHandler.js";

export interface RequestActor {
  actorId: string;
  actorRole: Role;
  requestId?: string | null;
}

export const uuidParamSchema = z.object({
  id: z.string().uuid("Invalid UUID identifier"),
});

export const intIdParamSchema = z.object({
  id: z.coerce.number().int().positive("Invalid numeric identifier"),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});

export function requireDb(db: DbInstance | null): DbInstance {
  if (!db) {
    throw new AppError(503, "DB_UNAVAILABLE", "Database connection is not available.");
  }
  return db;
}

export function firstRowOrThrow<T>(
  rows: readonly T[],
  message = "Expected database row was not returned."
): T {
  const row = rows[0];
  if (row === undefined) {
    throw new AppError(500, "DATABASE_ROW_MISSING", message);
  }
  return row;
}

export function getActorFromRequest(req: Express.Request): RequestActor {
  if (!req.authUser) {
    throw new AppError(401, "UNAUTHORIZED", "Authentication required");
  }
  return {
    actorId: req.authUser.id,
    actorRole: req.authUser.role as Role,
    requestId: req.requestId ?? null,
  };
}
