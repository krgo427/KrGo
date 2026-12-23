import { eq } from "drizzle-orm";
import { Router, type RequestHandler } from "express";
import nodemailer from "nodemailer";
import { z } from "zod";
import type { AuditLogFn } from "../../audit/auditService.js";
import type { AppEnv } from "../../config/env.js";
import type { DbInstance } from "../../db/index.js";
import { userEmailSettings } from "../../db/schema/ai.js";
import { AppError } from "../../middleware/errorHandler.js";
import { requirePermission } from "../../middleware/rbac.js";
import { validateRequest } from "../../middleware/validate.js";
import { decryptSecret, encryptSecret } from "../../utils/crypto.js";
import { getActorFromRequest, requireDb } from "../common.js";

const emailSettingsSchema = z.object({
  sender_name: z.string().trim().max(150).nullable().optional(),
  sender_email: z.string().trim().email("Valid sender email is required").max(255),
  smtp_host: z.string().trim().min(1).max(255).default("smtp.gmail.com"),
  smtp_port: z.coerce.number().int().min(1).max(65535).default(587),
  smtp_secure: z.boolean().default(false),
  app_password: z.string().trim().min(4, "App password is required").max(200),
});

export interface PublicEmailSettingsDto {
  configured: boolean;
  sender_name: string | null;
  sender_email: string | null;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: boolean;
  updated_at: string | null;
}

export interface ProfileEmailService {
  getForUser(userId: string): Promise<PublicEmailSettingsDto>;
  upsertForUser(
    userId: string,
    input: z.infer<typeof emailSettingsSchema>,
    requestId?: string | null
  ): Promise<PublicEmailSettingsDto>;
  deleteForUser(userId: string, requestId?: string | null): Promise<void>;
  sendAsUser(
    userId: string,
    payload: { to: string; subject: string; text: string }
  ): Promise<{ from: string; messageId: string | null }>;
}

export function createProfileEmailService(
  dbInput: DbInstance | null,
  env: Pick<AppEnv, "BETTER_AUTH_SECRET">,
  auditLog: AuditLogFn
): ProfileEmailService {
  function requireMasterSecret(): string {
    const secret = env.BETTER_AUTH_SECRET;
    if (!secret || secret.length < 16) {
      throw new AppError(
        500,
        "ENCRYPTION_SECRET_MISSING",
        "BETTER_AUTH_SECRET is required to encrypt per-user email credentials."
      );
    }
    return secret;
  }

  return {
    async getForUser(userId) {
      const db = requireDb(dbInput);
      const [row] = await db
        .select({
          senderName: userEmailSettings.senderName,
          senderEmail: userEmailSettings.senderEmail,
          smtpHost: userEmailSettings.smtpHost,
          smtpPort: userEmailSettings.smtpPort,
          smtpSecure: userEmailSettings.smtpSecure,
          updatedAt: userEmailSettings.updatedAt,
        })
        .from(userEmailSettings)
        .where(eq(userEmailSettings.userId, userId))
        .limit(1);

      if (!row) {
        return {
          configured: false,
          sender_name: null,
          sender_email: null,
          smtp_host: "smtp.gmail.com",
          smtp_port: 587,
          smtp_secure: false,
          updated_at: null,
        };
      }

      return {
        configured: true,
        sender_name: row.senderName ?? null,
        sender_email: row.senderEmail,
        smtp_host: row.smtpHost,
        smtp_port: row.smtpPort,
        smtp_secure: row.smtpSecure,
        updated_at: row.updatedAt,
      };
    },

    async upsertForUser(userId, input, requestId) {
      const db = requireDb(dbInput);
      const encrypted = encryptSecret(input.app_password, requireMasterSecret());
      const now = new Date().toISOString();

      await db
        .insert(userEmailSettings)
        .values({
          userId,
          senderName: input.sender_name || null,
          senderEmail: input.sender_email,
          smtpHost: input.smtp_host,
          smtpPort: input.smtp_port,
          smtpSecure: input.smtp_secure,
          smtpPassEncrypted: encrypted,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: userEmailSettings.userId,
          set: {
            senderName: input.sender_name || null,
            senderEmail: input.sender_email,
            smtpHost: input.smtp_host,
            smtpPort: input.smtp_port,
            smtpSecure: input.smtp_secure,
            smtpPassEncrypted: encrypted,
            updatedAt: now,
          },
        });

      await auditLog({
        actor: { type: "user", id: userId },
        action: "USER_EMAIL_SETTINGS_UPDATED",
        target: { type: "user", id: userId },
        after: { sender_email: input.sender_email, smtp_host: input.smtp_host },
        requestId,
      });

      return this.getForUser(userId);
    },

    async deleteForUser(userId, requestId) {
      const db = requireDb(dbInput);
      await db.delete(userEmailSettings).where(eq(userEmailSettings.userId, userId));
      await auditLog({
        actor: { type: "user", id: userId },
        action: "USER_EMAIL_SETTINGS_DELETED",
        target: { type: "user", id: userId },
        requestId,
      });
    },

    async sendAsUser(userId, payload) {
      const db = requireDb(dbInput);
      const [row] = await db
        .select()
        .from(userEmailSettings)
        .where(eq(userEmailSettings.userId, userId))
        .limit(1);

      if (!row) {
        throw new AppError(
          400,
          "SENDER_EMAIL_NOT_CONFIGURED",
          "Configure your personal sender email & Gmail App Password under AI & Email -> My Sender Email first."
        );
      }

      const appPassword = decryptSecret(row.smtpPassEncrypted, requireMasterSecret());
      const transporter = nodemailer.createTransport({
        host: row.smtpHost,
        port: row.smtpPort,
        secure: row.smtpSecure,
        auth: {
          user: row.senderEmail,
          pass: appPassword,
        },
      });

      const fromHeader = row.senderName
        ? `"${row.senderName.replace(/"/g, "")}" <${row.senderEmail}>`
        : row.senderEmail;

      const info = await transporter.sendMail({
        from: fromHeader,
        to: payload.to,
        subject: payload.subject,
        text: payload.text,
      });

      return {
        from: fromHeader,
        messageId: info?.messageId ?? null,
      };
    },
  };
}

export function createProfileEmailRouter(
  service: ProfileEmailService,
  authMiddleware: RequestHandler
): Router {
  const router = Router();
  router.use(authMiddleware);

  router.get("/email-settings", requirePermission("admin:access"), async (req, res, next) => {
    try {
      const actor = getActorFromRequest(req);
      const data = await service.getForUser(actor.actorId);
      res.json({ success: true, data, requestId: req.requestId });
    } catch (err) {
      next(err);
    }
  });

  router.put(
    "/email-settings",
    requirePermission("admin:access"),
    validateRequest({ body: emailSettingsSchema }),
    async (req, res, next) => {
      try {
        const actor = getActorFromRequest(req);
        const input = req.validatedBody as z.infer<typeof emailSettingsSchema>;
        const data = await service.upsertForUser(actor.actorId, input, actor.requestId);
        res.json({ success: true, data, requestId: req.requestId });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete("/email-settings", requirePermission("admin:access"), async (req, res, next) => {
    try {
      const actor = getActorFromRequest(req);
      await service.deleteForUser(actor.actorId, actor.requestId);
      res.json({ success: true, requestId: req.requestId });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
