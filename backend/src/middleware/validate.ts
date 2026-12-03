import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";
import { AppError } from "./errorHandler.js";

export interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

declare global {
  namespace Express {
    interface Request {
      validatedBody?: unknown;
      validatedQuery?: unknown;
      validatedParams?: unknown;
    }
  }
}

export function validateRequest(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.params) {
        const parsed = schemas.params.safeParse(req.params);
        if (!parsed.success) {
          const message = parsed.error.issues
            .map((issue) => `${issue.path.join(".") || "params"}: ${issue.message}`)
            .join("; ");
          return next(new AppError(400, "VALIDATION_ERROR", message));
        }
        req.validatedParams = parsed.data;
      }

      if (schemas.query) {
        const parsed = schemas.query.safeParse(req.query);
        if (!parsed.success) {
          const message = parsed.error.issues
            .map((issue) => `${issue.path.join(".") || "query"}: ${issue.message}`)
            .join("; ");
          return next(new AppError(400, "VALIDATION_ERROR", message));
        }
        req.validatedQuery = parsed.data;
      }

      if (schemas.body) {
        const parsed = schemas.body.safeParse(req.body);
        if (!parsed.success) {
          const message = parsed.error.issues
            .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
            .join("; ");
          return next(new AppError(400, "VALIDATION_ERROR", message));
        }
        req.validatedBody = parsed.data;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}
