import { z } from "zod";

const DEFAULT_DEV_CORS_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"];

const optionalString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().optional()
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z
    .string()
    .trim()
    .url("Must be a valid URL")
    .refine(
      (url) => url.startsWith("http://") || url.startsWith("https://"),
      "URL must use http:// or https://"
    )
    .optional()
);

const optionalAuthSecret = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z
    .string()
    .trim()
    .min(32, "BETTER_AUTH_SECRET must be at least 32 characters")
    .optional()
);

const optionalDatabaseUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z
    .string()
    .trim()
    .refine(
      (url) => url.startsWith("postgres://") || url.startsWith("postgresql://"),
      "DATABASE_URL must be a postgres:// or postgresql:// connection string"
    )
    .optional()
);

const rawEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    DATABASE_URL: optionalDatabaseUrl,
    DB_SSL_MODE: z.enum(["disable", "require", "verify-full"]).optional(),
    CORS_ORIGIN: optionalString,
    BETTER_AUTH_SECRET: optionalAuthSecret,
    BETTER_AUTH_URL: optionalUrl,
    COOKIE_DOMAIN: optionalString,
    COOKIE_SAME_SITE: z.enum(["lax", "none", "strict"]).default("lax"),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .optional(),
    SMTP_HOST: z.string().trim().min(1).default("smtp.gmail.com"),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    SMTP_USER: optionalString,
    SMTP_PASS: optionalString,
    COMPANY_EMAIL: optionalString,
    GOOGLE_SHEETS_WEBHOOK_URL: optionalUrl,
    GEMINI_API_KEY: optionalString,
    GEMINI_MODEL: z.string().trim().min(1).default("gemini-2.5-flash-lite"),
    GROQ_API_KEY: optionalString,
    GROQ_MODEL: z.string().trim().min(1).default("llama-3.3-70b-versatile"),
    REDIS_URL: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z
        .string()
        .trim()
        .refine(
          (url) => url.startsWith("redis://") || url.startsWith("rediss://"),
          "REDIS_URL must use redis:// or rediss://"
        )
        .optional()
    ),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && !data.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required in production",
      });
    }

    if (data.NODE_ENV === "production" && !data.BETTER_AUTH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["BETTER_AUTH_SECRET"],
        message: "BETTER_AUTH_SECRET is required in production",
      });
    }

    if (data.NODE_ENV === "production" && !data.BETTER_AUTH_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["BETTER_AUTH_URL"],
        message: "BETTER_AUTH_URL is required in production",
      });
    }

    const parsedOrigins = (data.CORS_ORIGIN ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);

    if (parsedOrigins.some((origin) => origin === "*")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CORS_ORIGIN"],
        message: "CORS_ORIGIN must not contain wildcard '*'",
      });
    }

    if (data.NODE_ENV === "production" && parsedOrigins.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CORS_ORIGIN"],
        message: "CORS_ORIGIN must specify at least one allowed origin in production",
      });
    }
  });

export interface AppEnv {
  NODE_ENV: "development" | "test" | "production";
  PORT: number;
  DATABASE_URL?: string;
  DB_SSL_MODE: "disable" | "require" | "verify-full";
  CORS_ORIGINS: string[];
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL: string;
  COOKIE_DOMAIN?: string;
  COOKIE_SAME_SITE: "lax" | "none" | "strict";
  LOG_LEVEL: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  SMTP_HOST: string;
  SMTP_PORT: number;
  SMTP_SECURE: boolean;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  COMPANY_EMAIL?: string;
  GOOGLE_SHEETS_WEBHOOK_URL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL: string;
  REDIS_URL?: string;
}

function isLocalDatabaseUrl(databaseUrl?: string): boolean {
  if (!databaseUrl) return true;
  try {
    const host = new URL(databaseUrl).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

export function parseEnv(rawEnv: Record<string, string | undefined> = process.env): AppEnv {
  const result = rawEnvSchema.safeParse(rawEnv);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const data = result.data;
  const configuredOrigins = (data.CORS_ORIGIN ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const corsOrigins =
    configuredOrigins.length > 0
      ? configuredOrigins
      : data.NODE_ENV !== "production"
        ? [...DEFAULT_DEV_CORS_ORIGINS]
        : [];

  const dbSslMode =
    data.DB_SSL_MODE ??
    (data.NODE_ENV === "production" || !isLocalDatabaseUrl(data.DATABASE_URL)
      ? "require"
      : "disable");

  const logLevel = data.LOG_LEVEL ?? (data.NODE_ENV === "test" ? "silent" : "info");
  const betterAuthUrl = data.BETTER_AUTH_URL ?? `http://localhost:${data.PORT}`;

  return {
    NODE_ENV: data.NODE_ENV,
    PORT: data.PORT,
    DATABASE_URL: data.DATABASE_URL,
    DB_SSL_MODE: dbSslMode,
    CORS_ORIGINS: corsOrigins,
    BETTER_AUTH_SECRET: data.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: betterAuthUrl,
    COOKIE_DOMAIN: data.COOKIE_DOMAIN,
    COOKIE_SAME_SITE: data.COOKIE_SAME_SITE,
    LOG_LEVEL: logLevel,
    SMTP_HOST: data.SMTP_HOST,
    SMTP_PORT: data.SMTP_PORT,
    SMTP_SECURE: data.SMTP_SECURE,
    SMTP_USER: data.SMTP_USER,
    SMTP_PASS: data.SMTP_PASS,
    COMPANY_EMAIL: data.COMPANY_EMAIL,
    GOOGLE_SHEETS_WEBHOOK_URL: data.GOOGLE_SHEETS_WEBHOOK_URL,
    GEMINI_API_KEY: data.GEMINI_API_KEY,
    GEMINI_MODEL: data.GEMINI_MODEL,
    GROQ_API_KEY: data.GROQ_API_KEY,
    GROQ_MODEL: data.GROQ_MODEL,
    REDIS_URL: data.REDIS_URL,
  };
}
