import { Router, type RequestHandler } from "express";
import { requirePermission } from "../../middleware/rbac.js";
import { validateRequest } from "../../middleware/validate.js";
import { getActorFromRequest, uuidParamSchema } from "../common.js";
import {
  followUpCreateSchema,
  followUpListQuerySchema,
  followUpUpdateSchema,
  type FollowUpCreateInput,
  type FollowUpListQuery,
  type FollowUpUpdateInput,
} from "./schema.js";
import type { FollowUpsService } from "./service.js";

export function createFollowUpsRouter(
  service: FollowUpsService,
  authMiddleware: RequestHandler
): Router {
  const router = Router();
  router.use(authMiddleware);

  router.get(
    "/",
    requirePermission("followups:read"),
    validateRequest({ query: followUpListQuerySchema }),
    async (req, res, next) => {
      try {
        const query = req.validatedQuery as FollowUpListQuery;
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

  router.post(
    "/",
    requirePermission("followups:write"),
    validateRequest({ body: followUpCreateSchema }),
    async (req, res, next) => {
      try {
        const input = req.validatedBody as FollowUpCreateInput;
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
    requirePermission("followups:write"),
    validateRequest({ params: uuidParamSchema, body: followUpUpdateSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: string };
        const input = req.validatedBody as FollowUpUpdateInput;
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

  return router;
}
