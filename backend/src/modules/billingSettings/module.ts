import { desc, eq } from "drizzle-orm";
import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { AuditLogFn } from "../../audit/auditService.js";
import type { DbInstance } from "../../db/index.js";
import { billingSettings } from "../../db/schema/production.js";
import { requirePermission } from "../../middleware/rbac.js";
import { validateRequest } from "../../middleware/validate.js";
import { firstRowOrThrow, getActorFromRequest, requireDb, type RequestActor } from "../common.js";

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(max).nullable().optional()
  );

export const billingSettingsUpdateSchema = z.object({
  business_name: z.string().trim().min(1, "Business name is required").max(255),
  business_address: optionalText(2000),
  business_email: optionalText(255),
  business_phone: optionalText(255),
  business_website: optionalText(255),
  invoice_prefix: z.string().trim().min(1).max(50).default("KRGO-INV-2026-"),
  default_currency: z.string().trim().min(1).max(10).default("INR"),
  default_notes: optionalText(4000),
  default_terms: optionalText(4000),
  bank_name: optionalText(255),
  account_holder: optionalText(255),
  account_number: optionalText(255),
  ifsc_code: optionalText(255),
  upi_id: optionalText(255),
  gst_enabled: z.boolean().default(false),
  gstin: optionalText(50),
});

export type BillingSettingsUpdateInput = z.infer<typeof billingSettingsUpdateSchema>;

export interface BillingSettingsDto {
  id: string;
  business_name: string | null;
  business_address: string | null;
  business_email: string | null;
  business_phone: string | null;
  business_website: string | null;
  invoice_prefix: string | null;
  default_currency: string | null;
  default_notes: string | null;
  default_terms: string | null;
  bank_name: string | null;
  account_holder: string | null;
  account_number: string | null;
  ifsc_code: string | null;
  upi_id: string | null;
  gst_enabled: boolean;
  gstin: string | null;
  updated_at: string | null;
}

function mapSettingsRow(row: typeof billingSettings.$inferSelect): BillingSettingsDto {
  return {
    id: row.id,
    business_name: row.businessName ?? "KrGo Technology Solutions",
    business_address: row.businessAddress ?? null,
    business_email: row.businessEmail ?? null,
    business_phone: row.businessPhone ?? null,
    business_website: row.businessWebsite ?? "https://krgo.in",
    invoice_prefix: row.invoicePrefix ?? "KRGO-INV-2026-",
    default_currency: row.defaultCurrency ?? "INR",
    default_notes: row.defaultNotes ?? null,
    default_terms: row.defaultTerms ?? null,
    bank_name: row.bankName ?? null,
    account_holder: row.accountHolder ?? null,
    account_number: row.accountNumber ?? null,
    ifsc_code: row.ifscCode ?? null,
    upi_id: row.upiId ?? null,
    gst_enabled: Boolean(row.gstEnabled),
    gstin: row.gstin ?? null,
    updated_at: row.updatedAt ?? null,
  };
}

export interface BillingSettingsService {
  getLatest(): Promise<BillingSettingsDto | null>;
  upsert(input: BillingSettingsUpdateInput, actor: RequestActor): Promise<BillingSettingsDto>;
}

export function createBillingSettingsService(
  dbInput: DbInstance | null,
  auditLog: AuditLogFn
): BillingSettingsService {
  return {
    async getLatest() {
      const db = requireDb(dbInput);
      // Production DB currently has 2 historical rows; deterministically select the latest without deleting rows silently.
      const [latest] = await db
        .select()
        .from(billingSettings)
        .orderBy(desc(billingSettings.updatedAt))
        .limit(1);
      return latest ? mapSettingsRow(latest) : null;
    },

    async upsert(input, actor) {
      const db = requireDb(dbInput);
      const [latest] = await db
        .select()
        .from(billingSettings)
        .orderBy(desc(billingSettings.updatedAt))
        .limit(1);

      const now = new Date().toISOString();
      const values = {
        businessName: input.business_name,
        businessAddress: input.business_address ?? null,
        businessEmail: input.business_email ?? null,
        businessPhone: input.business_phone ?? null,
        businessWebsite: input.business_website ?? null,
        invoicePrefix: input.invoice_prefix,
        defaultCurrency: input.default_currency,
        defaultNotes: input.default_notes ?? null,
        defaultTerms: input.default_terms ?? null,
        bankName: input.bank_name ?? null,
        accountHolder: input.account_holder ?? null,
        accountNumber: input.account_number ?? null,
        ifscCode: input.ifsc_code ?? null,
        upiId: input.upi_id ?? null,
        gstEnabled: input.gst_enabled,
        gstin: input.gstin ?? null,
        updatedAt: now,
      };

      let saved: typeof billingSettings.$inferSelect;
      if (latest) {
        const updatedRows = await db
          .update(billingSettings)
          .set(values)
          .where(eq(billingSettings.id, latest.id))
          .returning();
        saved = firstRowOrThrow(updatedRows, "Failed to update billing settings.");
      } else {
        const insertedRows = await db.insert(billingSettings).values(values).returning();
        saved = firstRowOrThrow(insertedRows, "Failed to insert billing settings.");
      }

      const dto = mapSettingsRow(saved);
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "BILLING_SETTINGS_UPDATED",
        target: { type: "billing_settings", id: dto.id },
        after: {
          business_name: dto.business_name,
          invoice_prefix: dto.invoice_prefix,
          gst_enabled: dto.gst_enabled,
        },
        requestId: actor.requestId,
      });

      return dto;
    },
  };
}

export function createBillingSettingsRouter(
  service: BillingSettingsService,
  authMiddleware: RequestHandler
): Router {
  const router = Router();
  router.use(authMiddleware);

  router.get("/", requirePermission("billing_settings:read"), async (req, res, next) => {
    try {
      const settings = await service.getLatest();
      res.json({
        success: true,
        data: settings,
        requestId: req.requestId,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put(
    "/",
    requirePermission("billing_settings:write"),
    validateRequest({ body: billingSettingsUpdateSchema }),
    async (req, res, next) => {
      try {
        const input = req.validatedBody as BillingSettingsUpdateInput;
        const saved = await service.upsert(input, getActorFromRequest(req));
        res.json({
          success: true,
          data: saved,
          requestId: req.requestId,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
