import type { NextFunction, Request, Response } from "express";

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly isOperational: boolean;

  constructor(statusCode: number, code: string, message: string, isOperational = true) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
  }
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.requestId || "unknown";

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      req.log?.error({ requestId, code: err.code, err }, err.message);
    } else {
      req.log?.warn({ requestId, code: err.code }, err.message);
    }

    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
      },
      requestId,
    });
    return;
  }

  if (err instanceof Error && err.message === "Origin not allowed by CORS") {
    req.log?.warn({ requestId, code: "CORS_DENIED" }, "CORS origin denied");
    res.status(403).json({
      success: false,
      error: {
        code: "CORS_DENIED",
        message: "CORS origin denied",
      },
      requestId,
    });
    return;
  }

  if (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: number }).status === 400
  ) {
    req.log?.warn({ requestId, code: "INVALID_JSON" }, "Malformed JSON request body");
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON request body",
      },
      requestId,
    });
    return;
  }

  req.log?.error({ requestId, err }, "Unhandled server error");

  res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_ERROR",
      message: "Internal server error",
    },
    requestId,
  });
}
