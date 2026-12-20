import { Router, type Request, type RequestHandler } from "express";
import type { AppEnv } from "../../config/env.js";
import { AppError } from "../../middleware/errorHandler.js";
import { createBootstrapRateLimiter } from "../../middleware/rateLimit.js";
import { validateRequest } from "../../middleware/validate.js";
import { bootstrapOwnerBodySchema, type BootstrapOwnerBody } from "./schema.js";
import type { BootstrapOwnerService } from "./service.js";

function assertHttpsInProduction(env: Pick<AppEnv, "NODE_ENV">, req: Request): void {
  if (env.NODE_ENV !== "production") return;
  const forwardedProto = req.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const isHttps = req.secure || forwardedProto === "https";
  if (!isHttps) {
    throw new AppError(403, "HTTPS_REQUIRED", "One-time owner setup requires HTTPS in production.");
  }
}

export function createBootstrapOwnerRouter(
  service: BootstrapOwnerService,
  env: Pick<AppEnv, "NODE_ENV">,
  options?: {
    rateLimiter?: RequestHandler;
  }
): Router {
  const router = Router();
  const limiter =
    options?.rateLimiter ??
    (env.NODE_ENV === "test" ? ((_req, _res, next) => next()) : createBootstrapRateLimiter());

  // Enforce HTTPS before rate limiting, body validation, or token inspection in production
  router.use((req, _res, next) => {
    try {
      assertHttpsInProduction(env, req);
      next();
    } catch (err) {
      next(err);
    }
  });

  router.get("/status", async (req, res, next) => {
    try {
      const status = await service.getStatus();
      res.json({
        success: true,
        data: status,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/",
    limiter,
    validateRequest({ body: bootstrapOwnerBodySchema }),
    async (req, res, next) => {
      try {
        const body = req.validatedBody as BootstrapOwnerBody;
        const headerToken = req.get("x-bootstrap-token") ?? undefined;
        const result = await service.setupOwner({
          providedToken: headerToken,
          body,
          requestId: req.requestId ?? null,
        });

        res.status(201).json({
          success: true,
          data: result,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
