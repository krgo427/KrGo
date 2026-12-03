import { desc, eq, isNotNull, or, sql } from "drizzle-orm";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { AuditLogFn } from "../../audit/auditService.js";
import type { DbInstance } from "../../db/index.js";
import { clients, contactRequests, invoices } from "../../db/schema/production.js";
import { AppError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { validateRequest } from "../../middleware/validate.js";
import { getActorFromRequest, requireDb, type RequestActor } from "../common.js";

const trashParamsSchema = z.object({
  type: z.enum(["request", "client", "invoice"]),
  id: z.string().uuid("Invalid UUID identifier"),
});

export interface TrashSnapshot {
  requests: Array<{
    id: string;
    name: string;
    email: string;
    phone: string | null;
    message: string | null;
    created_at: string | null;
    deleted_at: string | null;
  }>;
  clients: Array<{
    id: string;
    name: string;
    company: string | null;
    email: string | null;
    phone: string | null;
    created_at: string | null;
    deleted_at: string | null;
  }>;
  invoices: Array<{
    id: string;
    invoice_number: string;
    client_name: string | null;
    total_amount: number;
    currency: string;
    status: string;
    created_at: string | null;
    deleted_at: string | null;
  }>;
}

export interface TrashService {
  list(): Promise<TrashSnapshot>;
  restore(type: "request" | "client" | "invoice", id: string, actor: RequestActor): Promise<void>;
  purge(type: "request" | "client" | "invoice", id: string, actor: RequestActor): Promise<void>;
}

export function createTrashService(
  dbInput: DbInstance | null,
  auditLog: AuditLogFn
): TrashService {
  return {
    async list() {
      const db = requireDb(dbInput);
      const [reqRows, clientRows, invoiceRows] = await Promise.all([
        db
          .select()
          .from(contactRequests)
          .where(or(eq(contactRequests.isDeleted, true), isNotNull(contactRequests.deletedAt)))
          .orderBy(desc(contactRequests.createdAt))
          .limit(50),
        db
          .select()
          .from(clients)
          .where(or(eq(clients.isDeleted, true), isNotNull(clients.deletedAt)))
          .orderBy(desc(clients.createdAt))
          .limit(50),
        db
          .select()
          .from(invoices)
          .where(or(eq(invoices.isDeleted, true), isNotNull(invoices.deletedAt)))
          .orderBy(desc(invoices.createdAt))
          .limit(50),
      ]);

      return {
        requests: reqRows.map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          phone: r.phone ?? null,
          message: r.message ?? null,
          created_at: r.createdAt ?? null,
          deleted_at: r.deletedAt ?? null,
        })),
        clients: clientRows.map((c) => ({
          id: c.id,
          name: c.name,
          company: c.company ?? null,
          email: c.email ?? null,
          phone: c.phone ?? null,
          created_at: c.createdAt ?? null,
          deleted_at: c.deletedAt ?? null,
        })),
        invoices: invoiceRows.map((inv) => ({
          id: inv.id,
          invoice_number: inv.invoiceNumber,
          client_name: inv.clientName ?? null,
          total_amount: Number(inv.totalAmount ?? 0),
          currency: inv.currency ?? "INR",
          status: inv.status ?? "Pending",
          created_at: inv.createdAt ?? null,
          deleted_at: inv.deletedAt ?? null,
        })),
      };
    },

    async restore(type, id, actor) {
      const db = requireDb(dbInput);
      const now = new Date().toISOString();

      if (type === "request") {
        const [updated] = await db
          .update(contactRequests)
          .set({ isDeleted: false, deletedAt: null, deletedBy: null, updatedAt: now })
          .where(eq(contactRequests.id, id))
          .returning({ id: contactRequests.id });
        if (!updated) throw new AppError(404, "TRASH_ITEM_NOT_FOUND", "Archived request not found.");
      } else if (type === "client") {
        const [updated] = await db
          .update(clients)
          .set({ isDeleted: false, deletedAt: null, deletedBy: null, updatedAt: now })
          .where(eq(clients.id, id))
          .returning({ id: clients.id });
        if (!updated) throw new AppError(404, "TRASH_ITEM_NOT_FOUND", "Archived client not found.");
      } else {
        const [updated] = await db
          .update(invoices)
          .set({
            isDeleted: false,
            deletedAt: null,
            deletedBy: null,
            updatedBy: actor.actorId,
            updatedAt: now,
          })
          .where(eq(invoices.id, id))
          .returning({ id: invoices.id });
        if (!updated) throw new AppError(404, "TRASH_ITEM_NOT_FOUND", "Archived invoice not found.");
      }

      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "TRASH_RESTORED",
        target: { type, id },
        requestId: actor.requestId,
      });
    },

    async purge(type, id, actor) {
      if (type === "invoice") {
        throw new AppError(
          403,
          "FINANCIAL_RECORD_IMMUTABLE",
          "Financial invoices cannot be permanently deleted. Keep archived or void the invoice instead."
        );
      }

      const db = requireDb(dbInput);
      if (type === "request") {
        const [deleted] = await db
          .delete(contactRequests)
          .where(eq(contactRequests.id, id))
          .returning({ id: contactRequests.id });
        if (!deleted) throw new AppError(404, "TRASH_ITEM_NOT_FOUND", "Archived request not found.");
      } else {
        const [linkedInvoices] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(invoices)
          .where(eq(invoices.clientId, id));
        if ((linkedInvoices?.count ?? 0) > 0) {
          throw new AppError(
            409,
            "CLIENT_HAS_INVOICES",
            "Client has linked invoices and cannot be permanently deleted."
          );
        }

        const [deleted] = await db
          .delete(clients)
          .where(eq(clients.id, id))
          .returning({ id: clients.id });
        if (!deleted) throw new AppError(404, "TRASH_ITEM_NOT_FOUND", "Archived client not found.");
      }

      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "TRASH_PURGED",
        target: { type, id },
        requestId: actor.requestId,
      });
    },
  };
}

export function createTrashRouter(
  service: TrashService,
  authMiddleware: RequestHandler
): Router {
  const router = Router();
  router.use(authMiddleware);

  router.get("/", requirePermission("trash:read"), async (req, res, next) => {
    try {
      const snapshot = await service.list();
      res.json({
        success: true,
        data: snapshot,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/:type/:id/restore",
    requirePermission("trash:restore"),
    validateRequest({ params: trashParamsSchema }),
    async (req, res, next) => {
      try {
        const { type, id } = req.validatedParams as {
          type: "request" | "client" | "invoice";
          id: string;
        };
        await service.restore(type, id, getActorFromRequest(req));
        res.json({
          success: true,
          data: { restored: true, type, id },
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/:type/:id",
    requirePermission("trash:purge"),
    validateRequest({ params: trashParamsSchema }),
    async (req, res, next) => {
      try {
        const { type, id } = req.validatedParams as {
          type: "request" | "client" | "invoice";
          id: string;
        };
        await service.purge(type, id, getActorFromRequest(req));
        res.json({
          success: true,
          data: { purged: true, type, id },
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
