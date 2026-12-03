import { Router, type RequestHandler } from "express";
import { createPublicLeadRateLimiter } from "../../middleware/rateLimit.js";
import { validateRequest } from "../../middleware/validate.js";
import { sendConfirmationEmails } from "../../services/mailer.js";
import { publicLeadSubmitSchema, type PublicLeadSubmitInput } from "./schema.js";
import type { LeadsService } from "./service.js";

export interface PublicNotificationDispatcher {
  dispatchLeadSubmitted(payload: {
    name: string;
    email?: string | null;
    phone: string;
    company?: string | null;
    service?: string | null;
    dateLabel?: string | null;
    timeSlot?: string | null;
    message?: string | null;
    leadId: number;
    contactRequestId: string;
  }): Promise<void>;
}

export function createPublicLeadsRouter(
  service: LeadsService,
  options?: {
    rateLimiter?: RequestHandler;
    notificationDispatcher?: PublicNotificationDispatcher;
  }
): Router {
  const router = Router();
  const limiter = options?.rateLimiter ?? createPublicLeadRateLimiter();

  router.post(
    "/leads",
    limiter,
    validateRequest({ body: publicLeadSubmitSchema }),
    async (req, res, next) => {
      try {
        const input = req.validatedBody as PublicLeadSubmitInput;
        const saved = await service.submitPublicLead(input, req.requestId ?? null);

        const emailPayload = {
          name: input.name,
          email: input.email ?? null,
          phone: input.phone,
          company: input.company ?? null,
          service: input.projectType ?? "Consultation",
          dateLabel: input.callRequestDate ?? null,
          timeSlot: input.callRequestTime ?? null,
          message: input.message ?? null,
        };

        if (options?.notificationDispatcher) {
          void options.notificationDispatcher
            .dispatchLeadSubmitted({
              ...emailPayload,
              leadId: saved.lead.id,
              contactRequestId: saved.contactRequestId,
            })
            .catch((err) => {
              req.log?.warn({ err, requestId: req.requestId }, "Lead notification dispatch failed");
            });
        } else {
          void sendConfirmationEmails(emailPayload).catch((err) => {
            req.log?.warn({ err, requestId: req.requestId }, "Lead confirmation email failed");
          });
        }

        res.status(201).json({
          success: true,
          data: {
            leadId: saved.lead.id,
            contactRequestId: saved.contactRequestId,
            message: "Consultation request submitted successfully.",
          },
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
