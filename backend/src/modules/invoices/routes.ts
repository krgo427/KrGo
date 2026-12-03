import { Router, type RequestHandler } from "express";
import { requirePermission } from "../../middleware/rbac.js";
import { validateRequest } from "../../middleware/validate.js";
import { getActorFromRequest, uuidParamSchema } from "../common.js";
import {
  invoiceCreateSchema,
  invoiceListQuerySchema,
  invoiceUpdateSchema,
  invoiceVoidSchema,
  type InvoiceCreateInput,
  type InvoiceListQuery,
  type InvoiceUpdateInput,
  type InvoiceVoidInput,
} from "./schema.js";
import type { InvoicesService } from "./service.js";

export function createInvoicesRouter(
  service: InvoicesService,
  authMiddleware: RequestHandler
): Router {
  const router = Router();
  router.use(authMiddleware);

  router.get(
    "/",
    requirePermission("invoices:read"),
    validateRequest({ query: invoiceListQuerySchema }),
    async (req, res, next) => {
      try {
        const query = req.validatedQuery as InvoiceListQuery;
        const result = await service.list(query);
        res.json({
          success: true,
          data: result.items,
          pagination: result.pagination,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    "/:id",
    requirePermission("invoices:read"),
    validateRequest({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const invoice = await service.getById(id);
        res.json({
          success: true,
          data: invoice,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/",
    requirePermission("invoices:create"),
    validateRequest({ body: invoiceCreateSchema }),
    async (req, res, next) => {
      try {
        const input = req.validatedBody as InvoiceCreateInput;
        const created = await service.create(input, getActorFromRequest(req));
        res.status(201).json({
          success: true,
          data: created,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/:id",
    requirePermission("invoices:update"),
    validateRequest({ params: uuidParamSchema, body: invoiceUpdateSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const input = req.validatedBody as InvoiceUpdateInput;
        const updated = await service.update(id, input, getActorFromRequest(req));
        res.json({
          success: true,
          data: updated,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/:id/void",
    requirePermission("invoices:void"),
    validateRequest({ params: uuidParamSchema, body: invoiceVoidSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const input = req.validatedBody as InvoiceVoidInput;
        const voided = await service.voidInvoice(id, input, getActorFromRequest(req));
        res.json({
          success: true,
          data: voided,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/:id/archive",
    requirePermission("invoices:update"),
    validateRequest({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const archived = await service.archive(id, getActorFromRequest(req));
        res.json({
          success: true,
          data: archived,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
