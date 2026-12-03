import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import { Router, type RequestHandler } from "express";
import type { DbInstance } from "../../db/index.js";
import { followUps } from "../../db/schema/crm.js";
import { clients, contactRequests, invoices, leads } from "../../db/schema/production.js";
import { requirePermission } from "../../middleware/rbac.js";
import { requireDb } from "../common.js";

export interface DashboardStats {
  clients: number;
  requests: number;
  invoices: number;
  leads: number;
  pendingFollowUps: number;
}

export interface DashboardService {
  getStats(): Promise<DashboardStats>;
}

export function createDashboardService(dbInput: DbInstance | null): DashboardService {
  return {
    async getStats() {
      const db = requireDb(dbInput);
      const [clientsRes, requestsRes, invoicesRes, leadsRes, followUpsRes] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(clients)
          .where(and(or(eq(clients.isDeleted, false), isNull(clients.isDeleted)), isNull(clients.deletedAt))),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(contactRequests)
          .where(
            and(
              or(eq(contactRequests.isDeleted, false), isNull(contactRequests.isDeleted)),
              isNull(contactRequests.deletedAt),
              or(ne(contactRequests.status, "read"), isNull(contactRequests.status))
            )
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(invoices)
          .where(and(or(eq(invoices.isDeleted, false), isNull(invoices.isDeleted)), isNull(invoices.deletedAt))),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(leads)
          .where(isNull(leads.deletedAt)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(followUps)
          .where(eq(followUps.status, "PENDING")),
      ]);

      return {
        clients: clientsRes[0]?.count ?? 0,
        requests: requestsRes[0]?.count ?? 0,
        invoices: invoicesRes[0]?.count ?? 0,
        leads: leadsRes[0]?.count ?? 0,
        pendingFollowUps: followUpsRes[0]?.count ?? 0,
      };
    },
  };
}

export function createDashboardRouter(
  service: DashboardService,
  authMiddleware: RequestHandler
): Router {
  const router = Router();
  router.use(authMiddleware);

  router.get("/stats", requirePermission("admin:access"), async (req, res, next) => {
    try {
      const stats = await service.getStats();
      res.json({
        success: true,
        data: stats,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
