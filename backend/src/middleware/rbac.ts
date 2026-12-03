import type { NextFunction, Request, Response } from "express";
import { hasPermission, isValidRole, type Permission, type Role } from "../auth/permissions.js";
import { AppError } from "./errorHandler.js";

/**
 * Authorization middleware — always runs AFTER requireAuth().
 * Enforces deterministic server-side RBAC without leaking role/permission internals.
 */
export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      return next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
    }

    const userRole = req.authUser.role;
    if (!isValidRole(userRole) || !allowedRoles.includes(userRole)) {
      return next(new AppError(403, "FORBIDDEN", "Insufficient permissions"));
    }

    next();
  };
}

export function requirePermission(...requiredPermissions: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      return next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
    }

    const userRole = req.authUser.role;
    if (!isValidRole(userRole)) {
      return next(new AppError(403, "FORBIDDEN", "Insufficient permissions"));
    }

    const allowed = requiredPermissions.every((perm) => hasPermission(userRole, perm));
    if (!allowed) {
      return next(new AppError(403, "FORBIDDEN", "Insufficient permissions"));
    }

    next();
  };
}
