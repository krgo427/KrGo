import { Router, type RequestHandler } from "express";
import { requirePermission } from "../../middleware/rbac.js";
import { validateRequest } from "../../middleware/validate.js";
import { getActorFromRequest, uuidParamSchema } from "../common.js";
import {
  requestListQuerySchema,
  requestUpdateSchema,
  type RequestListQuery,
  type RequestUpdateInput,
} from "./schema.js";
import type { RequestsService } from "./service.js";

export function createRequestsRouter(
  service: RequestsService,
  authMiddleware: RequestHandler
): Router {
  const router = Router();
  router.use(authMiddleware);

  router.get(
    "/",
    requirePermission("requests:read"),
    validateRequest({ query: requestListQuerySchema }),
    async (req, res, next) => {
      try {
        const query = req.validatedQuery as RequestListQuery;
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
    requirePermission("requests:read"),
    validateRequest({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const item = await service.getById(id);
        res.json({
          success: true,
          data: item,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/:id",
    requirePermission("requests:update"),
    validateRequest({ params: uuidParamSchema, body: requestUpdateSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const input = req.validatedBody as RequestUpdateInput;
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
    "/:id/accept",
    requirePermission("requests:update", "clients:create"),
    validateRequest({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const accepted = await service.accept(id, getActorFromRequest(req));
        res.json({
          success: true,
          data: accepted,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/:id/archive",
    requirePermission("requests:archive"),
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

  router.post(
    "/:id/restore",
    requirePermission("requests:restore"),
    validateRequest({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const restored = await service.restore(id, getActorFromRequest(req));
        res.json({
          success: true,
          data: restored,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
