import { Router, type RequestHandler } from "express";
import { requirePermission } from "../../middleware/rbac.js";
import { validateRequest } from "../../middleware/validate.js";
import { getActorFromRequest, intIdParamSchema } from "../common.js";
import {
  activityCreateSchema,
  leadCreateSchema,
  leadListQuerySchema,
  leadStatusTransitionSchema,
  leadUpdateSchema,
  type ActivityCreateInput,
  type LeadCreateInput,
  type LeadListQuery,
  type LeadStatusTransitionInput,
  type LeadUpdateInput,
} from "./schema.js";
import type { LeadsService } from "./service.js";

export function createLeadsPipelineRouter(
  service: LeadsService,
  authMiddleware: RequestHandler
): Router {
  const router = Router();
  router.use(authMiddleware);

  router.get(
    "/",
    requirePermission("leads:read"),
    validateRequest({ query: leadListQuerySchema }),
    async (req, res, next) => {
      try {
        const query = req.validatedQuery as LeadListQuery;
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
    requirePermission("leads:read"),
    validateRequest({ params: intIdParamSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: number };
        const lead = await service.getById(id);
        res.json({
          success: true,
          data: lead,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/",
    requirePermission("leads:write"),
    validateRequest({ body: leadCreateSchema }),
    async (req, res, next) => {
      try {
        const input = req.validatedBody as LeadCreateInput;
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
    requirePermission("leads:write"),
    validateRequest({ params: intIdParamSchema, body: leadUpdateSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: number };
        const input = req.validatedBody as LeadUpdateInput;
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
    "/:id/status",
    requirePermission("leads:status"),
    validateRequest({ params: intIdParamSchema, body: leadStatusTransitionSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: number };
        const input = req.validatedBody as LeadStatusTransitionInput;
        const updated = await service.transitionStatus(id, input, getActorFromRequest(req));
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
    requirePermission("leads:archive"),
    validateRequest({ params: intIdParamSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: number };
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

  router.get(
    "/:id/activities",
    requirePermission("activities:read"),
    validateRequest({ params: intIdParamSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: number };
        const items = await service.listActivities(id);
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
    "/:id/activities",
    requirePermission("activities:write"),
    validateRequest({ params: intIdParamSchema, body: activityCreateSchema }),
    async (req, res, next) => {
      try {
        const { id } = req.validatedParams as { id: number };
        const input = req.validatedBody as ActivityCreateInput;
        const created = await service.createActivity(id, input, getActorFromRequest(req));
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

  return router;
}
