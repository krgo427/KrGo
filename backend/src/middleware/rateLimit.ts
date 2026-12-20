import rateLimit from "express-rate-limit";
import type { Request, Response } from "express";

function buildRateLimitResponse(req: Request, res: Response, message: string): void {
  res.status(429).json({
    success: false,
    error: {
      code: "RATE_LIMITED",
      message,
    },
    requestId: req.requestId ?? null,
  });
}

export function createPublicLeadRateLimiter(options?: { windowMs?: number; max?: number }) {
  return rateLimit({
    windowMs: options?.windowMs ?? 15 * 60 * 1000,
    max: options?.max ?? 20,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      buildRateLimitResponse(
        req,
        res,
        "Too many consultation requests submitted. Please wait a few minutes and try again."
      );
    },
  });
}

export function createAuthRateLimiter(options?: { windowMs?: number; max?: number }) {
  return rateLimit({
    windowMs: options?.windowMs ?? 15 * 60 * 1000,
    max: options?.max ?? 40,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      buildRateLimitResponse(
        req,
        res,
        "Too many authentication attempts. Please try again later."
      );
    },
  });
}

export function createBootstrapRateLimiter(options?: { windowMs?: number; max?: number }) {
  return rateLimit({
    windowMs: options?.windowMs ?? 15 * 60 * 1000,
    max: options?.max ?? 5,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      buildRateLimitResponse(
        req,
        res,
        "Too many owner bootstrap attempts. Please wait before retrying."
      );
    },
  });
}
