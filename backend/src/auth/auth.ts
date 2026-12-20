import crypto from "node:crypto";
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { memoryAdapter } from "better-auth/adapters/memory";
import type { AuditLogFn } from "../audit/auditService.js";
import type { AppEnv } from "../config/env.js";
import type { DbInstance } from "../db/index.js";
import { authSchema } from "../db/schema/auth.js";

export interface CreateAuthOptions {
  env: Pick<
    AppEnv,
    "NODE_ENV" | "BETTER_AUTH_SECRET" | "BETTER_AUTH_URL" | "CORS_ORIGINS" | "COOKIE_DOMAIN" | "COOKIE_SAME_SITE"
  >;
  db?: DbInstance | null;
  memoryData?: Record<string, unknown[]>;
  disableSignUp?: boolean;
  autoSignIn?: boolean;
  auditLog?: AuditLogFn;
}

export function createAuth(options: CreateAuthOptions) {
  const { env, db, auditLog } = options;

  if (env.NODE_ENV === "production") {
    if (!env.BETTER_AUTH_SECRET) {
      throw new Error("BETTER_AUTH_SECRET is required in production");
    }
    if (!db && !options.memoryData) {
      throw new Error("PostgreSQL Drizzle database instance is required for Better Auth in production");
    }
  }

  const secret = env.BETTER_AUTH_SECRET ?? crypto.randomBytes(32).toString("hex");
  const trustedOrigins = Array.from(new Set([env.BETTER_AUTH_URL, ...env.CORS_ORIGINS]));

  const database = db
    ? drizzleAdapter(db, {
        provider: "pg",
        schema: authSchema,
      })
    : memoryAdapter(
        options.memoryData ?? {
          user: [],
          session: [],
          account: [],
          verification: [],
        }
      );

  return betterAuth({
    secret,
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    database,
    trustedOrigins,
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "viewer",
          input: false,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: options.disableSignUp ?? true,
      autoSignIn: options.autoSignIn ?? true,
      minPasswordLength: 8,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      useSecureCookies: env.NODE_ENV === "production" || env.COOKIE_SAME_SITE === "none",
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: env.COOKIE_SAME_SITE ?? "lax",
        path: "/",
        ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
      },
    },
    databaseHooks: auditLog
      ? {
          session: {
            create: {
              async after(createdSession, ctx) {
                const requestId = ctx?.headers?.get("x-request-id") ?? null;
                await auditLog({
                  actor: { type: "user", id: createdSession.userId },
                  action: "LOGIN_SUCCESS",
                  target: { type: "session", id: createdSession.id },
                  after: { userId: createdSession.userId },
                  requestId,
                });
              },
            },
            delete: {
              async after(deletedSession, ctx) {
                const requestId = ctx?.headers?.get("x-request-id") ?? null;
                await auditLog({
                  actor: { type: "user", id: deletedSession.userId },
                  action: "LOGOUT",
                  target: { type: "session", id: deletedSession.id },
                  requestId,
                });
              },
            },
          },
        }
      : undefined,
    hooks: auditLog
      ? {
          after: createAuthMiddleware(async (ctx) => {
            if (ctx.path === "/sign-in/email" && ctx.context.returned instanceof Error) {
              const requestId = ctx.headers?.get("x-request-id") ?? null;
              await auditLog({
                actor: { type: "system", id: null },
                action: "LOGIN_FAILED",
                target: { type: "auth", id: "sign-in" },
                after: { reason: "authentication_failed" },
                requestId,
              });
            }
          }),
        }
      : undefined,
  });
}

export type AppAuth = ReturnType<typeof createAuth>;
