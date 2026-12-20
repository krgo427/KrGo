import pino, { type Logger } from "pino";
import { pinoHttp, type HttpLogger } from "pino-http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Request } from "express";
import type { AppEnv } from "./env.js";

const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "req.headers['x-better-auth-token']",
  "req.headers['x-bootstrap-token']",
  "res.headers['set-cookie']",
  "*.password",
  "*.passwordHash",
  "*.passcode",
  "*.token",
  "*.bootstrapToken",
  "*.setupToken",
  "*.OWNER_BOOTSTRAP_TOKEN",
  "*.accessToken",
  "*.refreshToken",
  "*.sessionToken",
  "*.secret",
  "*.betterAuthSecret",
  "*.BETTER_AUTH_SECRET",
  "*.apiKey",
  "*.smtpPass",
  "*.SMTP_PASS",
  "*.DATABASE_URL",
  "*.REDIS_URL",
  "*.redisUrl",
  "*.BOOTSTRAP_OWNER_PASSWORD",
];

export function createLogger(env: Pick<AppEnv, "LOG_LEVEL" | "NODE_ENV">): Logger {
  return pino({
    level: env.LOG_LEVEL,
    base: { env: env.NODE_ENV },
    redact: {
      paths: REDACT_PATHS,
      censor: "[REDACTED]",
    },
  });
}

export function createRequestLogger(
  logger: Logger,
  env: Pick<AppEnv, "NODE_ENV">
): HttpLogger<IncomingMessage, ServerResponse> {
  return pinoHttp({
    logger,
    genReqId(req) {
      return (req as unknown as Request).requestId;
    },
    serializers: {
      req(req) {
        return {
          method: req.method,
          path: (req.url ?? "").split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
      err(err) {
        return {
          type: err.type,
          message: err.message,
        };
      },
    },
    customSuccessMessage(req, res, responseTime) {
      return `${req.method} ${(req.url ?? "").split("?")[0]} ${res.statusCode} (${Math.round(responseTime)}ms)`;
    },
    customSuccessObject(req, res, val) {
      return {
        requestId: (req as unknown as Request).requestId,
        method: req.method,
        path: (req.url ?? "").split("?")[0],
        statusCode: res.statusCode,
        durationMs: Math.round(val.responseTime ?? 0),
        environment: env.NODE_ENV,
      };
    },
    customErrorObject(req, res, err, val) {
      return {
        requestId: (req as unknown as Request).requestId,
        method: req.method,
        path: (req.url ?? "").split("?")[0],
        statusCode: res.statusCode,
        durationMs: Math.round(val.responseTime ?? 0),
        environment: env.NODE_ENV,
        errorMessage: err.message,
      };
    },
  });
}
