import { Router, type RequestHandler } from "express";
import { requirePermission } from "../../middleware/rbac.js";
import { validateRequest } from "../../middleware/validate.js";
import { getActorFromRequest, uuidParamSchema } from "../common.js";
import { paymentCreateSchema, type PaymentCreateInput } from "./schema.js";
import type { PaymentsService } from "./service.js";

export function createInvoicePaymentsRouter(
  service: PaymentsService,
  authMiddleware: RequestHandler
): Router {
  const router = Router();
  router.use(authMiddleware);

  router.get(
    "/:id/payments",
    requirePermission("payments:read"),
    validateRequest({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const items = await service.listByInvoice(id);
        res.json({
          success: true,
          data: items,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/:id/payments",
    requirePermission("payments:write"),
    validateRequest({ params: uuidParamSchema, body: paymentCreateSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const input = req.validatedBody as PaymentCreateInput;
        const recorded = await service.recordPayment(id, input, getActorFromRequest(req));
        res.status(201).json({
          success: true,
          data: recorded,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
