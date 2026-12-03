import { Router, type RequestHandler } from "express";
import { requirePermission } from "../../middleware/rbac.js";
import { validateRequest } from "../../middleware/validate.js";
import { getActorFromRequest, uuidParamSchema } from "../common.js";
import {
  clientCreateSchema,
  clientListQuerySchema,
  clientUpdateSchema,
  type ClientCreateInput,
  type ClientListQuery,
  type ClientUpdateInput,
} from "./schema.js";
import type { ClientsService } from "./service.js";

export function createClientsRouter(
  service: ClientsService,
  authMiddleware: RequestHandler
): Router {
  const router = Router();
  router.use(authMiddleware);

  router.get(
    "/",
    requirePermission("clients:read"),
    validateRequest({ query: clientListQuerySchema }),
    async (req, res, next) => {
      try {
        const query = req.validatedQuery as ClientListQuery;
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
    requirePermission("clients:read"),
    validateRequest({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const client = await service.getById(id);
        res.json({
          success: true,
          data: client,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/",
    requirePermission("clients:create"),
    validateRequest({ body: clientCreateSchema }),
    async (req, res, next) => {
      try {
        const input = req.validatedBody as ClientCreateInput;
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
    requirePermission("clients:update"),
    validateRequest({ params: uuidParamSchema, body: clientUpdateSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const input = req.validatedBody as ClientUpdateInput;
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
    "/:id/archive",
    requirePermission("clients:archive"),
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
    requirePermission("clients:restore"),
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
