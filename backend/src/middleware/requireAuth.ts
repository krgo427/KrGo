import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, Response } from "express";
import type { AuditLogFn } from "../audit/auditService.js";
import type { AppAuth } from "../auth/auth.js";
import { AppError } from "./errorHandler.js";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: string;
  image?: string | null;
}

export interface AuthenticatedSession {
  id: string;
  userId: string;
  expiresAt: Date;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
      authSession?: AuthenticatedSession;
    }
  }
}

export interface RequireAuthOptions {
  auditLog?: AuditLogFn;
}

export function requireAuth(auth: AppAuth, options: RequireAuthOptions = {}) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const hadSessionCredential = Boolean(req.headers.cookie || req.headers.authorization);

    const recordInvalidSession = async () => {
      if (hadSessionCredential && options.auditLog) {
        await options.auditLog({
          actor: { type: "system", id: null },
          action: "SESSION_INVALID",
          target: { type: "session", id: null },
          requestId: req.requestId,
        });
      }
    };

    try {
      const sessionResult = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });

      if (!sessionResult?.user || !sessionResult?.session) {
        await recordInvalidSession();
        return next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
      }

      const rawUser = sessionResult.user as typeof sessionResult.user & { role?: string };

      req.authUser = {
        id: rawUser.id,
        name: rawUser.name,
        email: rawUser.email,
        emailVerified: rawUser.emailVerified,
        role: rawUser.role ?? "viewer",
        image: rawUser.image ?? null,
      };
      req.authSession = {
        id: sessionResult.session.id,
        userId: sessionResult.session.userId,
        expiresAt: sessionResult.session.expiresAt,
      };

      next();
    } catch {
      await recordInvalidSession();
      next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
    }
  };
}
