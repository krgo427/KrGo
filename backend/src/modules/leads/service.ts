import { and, asc, desc, eq, gte, ilike, isNull, or, sql } from "drizzle-orm";
import type { AuditLogFn } from "../../audit/auditService.js";
import type { DbInstance } from "../../db/index.js";
import { activities } from "../../db/schema/crm.js";
import { contactRequests, leads } from "../../db/schema/production.js";
import { AppError } from "../../middleware/errorHandler.js";
import { firstRowOrThrow, requireDb, type RequestActor } from "../common.js";
import {
  calculateLeadScoreWithBreakdown,
  canTransitionLeadStatus,
} from "./scoring.js";
import type {
  ActivityCreateInput,
  ActivityDto,
  LeadCreateInput,
  LeadDto,
  LeadListQuery,
  LeadStatusTransitionInput,
  LeadUpdateInput,
  PublicLeadSubmitInput,
} from "./schema.js";

function mapLeadRow(row: typeof leads.$inferSelect): LeadDto {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email ?? null,
    website_type: row.websiteType ?? null,
    time_slot: row.timeSlot ?? null,
    date_label: row.dateLabel ?? null,
    message: row.message ?? null,
    source: row.source ?? "website",
    status: row.status,
    score: row.score ?? 0,
    notes: row.notes ?? null,
    business_id: row.businessId ?? null,
    contact_id: row.contactId ?? null,
    converted_client_id: row.convertedClientId ?? null,
    deleted_at: row.deletedAt ?? null,
    created_at: row.createdAt ?? null,
    updated_at: row.updatedAt ?? null,
  };
}

function mapActivityRow(row: typeof activities.$inferSelect): ActivityDto {
  return {
    id: row.id,
    lead_id: row.leadId ?? null,
    client_id: row.clientId ?? null,
    business_id: row.businessId ?? null,
    type: row.type,
    summary: row.summary,
    details: row.details ?? null,
    actor_id: row.actorId ?? null,
    created_at: row.createdAt,
  };
}

export interface LeadsService {
  submitPublicLead(
    input: PublicLeadSubmitInput,
    requestId?: string | null
  ): Promise<{ lead: LeadDto; contactRequestId: string }>;
  list(query: LeadListQuery): Promise<{
    items: LeadDto[];
    pagination: { page: number; limit: number; total: number };
  }>;
  getById(id: number): Promise<LeadDto>;
  create(input: LeadCreateInput, actor: RequestActor): Promise<LeadDto>;
  update(id: number, input: LeadUpdateInput, actor: RequestActor): Promise<LeadDto>;
  transitionStatus(
    id: number,
    input: LeadStatusTransitionInput,
    actor: RequestActor
  ): Promise<LeadDto>;
  archive(id: number, actor: RequestActor): Promise<LeadDto>;
  listActivities(leadId: number): Promise<ActivityDto[]>;
  createActivity(leadId: number, input: ActivityCreateInput, actor: RequestActor): Promise<ActivityDto>;
}

export function createLeadsService(
  dbInput: DbInstance | null,
  auditLog: AuditLogFn
): LeadsService {
  return {
    async submitPublicLead(input, requestId) {
      if (input.company_website && input.company_website.trim().length > 0) {
        throw new AppError(400, "SPAM_DETECTED", "Submission rejected by anti-spam check.");
      }

      const db = requireDb(dbInput);
      const formattedMessage = [
        input.projectType ? `Project Type: ${input.projectType}` : null,
        input.callRequestDate && input.callRequestTime
          ? `Call Time: ${input.callRequestDate} at ${input.callRequestTime}`
          : null,
        input.message ? `Message: ${input.message}` : null,
      ]
        .filter(Boolean)
        .join("\n");

      const scoreInfo = calculateLeadScoreWithBreakdown({
        email: input.email,
        phone: input.phone,
        websiteType: input.projectType,
        message: input.message,
        callDate: input.callRequestDate,
        callTime: input.callRequestTime,
      });

      const now = new Date().toISOString();

      const result = await db.transaction(async (tx) => {
        const reqRows = await tx
          .insert(contactRequests)
          .values({
            name: input.name,
            email: input.email ?? "Not Provided",
            phone: input.phone,
            message: formattedMessage || input.message || null,
            status: "unread",
            isDeleted: false,
            source: input.source,
            projectType: input.projectType ?? null,
            callDate: input.callRequestDate ?? null,
            callTime: input.callRequestTime ?? null,
            updatedAt: now,
          })
          .returning({ id: contactRequests.id });
        const reqRow = firstRowOrThrow(reqRows, "Failed to save contact request.");

        const leadRows = await tx
          .insert(leads)
          .values({
            name: input.name,
            phone: input.phone,
            email: input.email ?? null,
            websiteType: input.projectType ?? null,
            dateLabel: input.callRequestDate ?? null,
            timeSlot: input.callRequestTime ?? null,
            message: input.message ?? null,
            source: input.source,
            status: "NEW",
            score: scoreInfo.total,
            metadata: { contact_request_id: reqRow.id, score_breakdown: scoreInfo },
            timestamp: now,
            updatedAt: now,
          })
          .returning();
        const leadRow = firstRowOrThrow(leadRows, "Failed to save lead.");

        await tx.insert(activities).values({
          leadId: leadRow.id,
          type: "SYSTEM",
          summary: "Public consultation lead captured",
          details: formattedMessage || null,
          actorId: null,
        });

        return {
          lead: mapLeadRow(leadRow),
          contactRequestId: reqRow.id,
        };
      });

      await auditLog({
        actor: { type: "system", id: "public-leads" },
        action: "PUBLIC_LEAD_CREATED",
        target: { type: "lead", id: String(result.lead.id) },
        after: {
          lead_id: result.lead.id,
          contact_request_id: result.contactRequestId,
          source: result.lead.source,
          score: result.lead.score,
        },
        requestId,
      });

      return result;
    },

    async list(query) {
      const db = requireDb(dbInput);
      const conditions = [];

      if (query.includeDeleted !== "true") {
        conditions.push(isNull(leads.deletedAt));
      }

      if (query.status) {
        conditions.push(eq(leads.status, query.status));
      }

      if (query.minScore !== undefined) {
        conditions.push(gte(leads.score, query.minScore));
      }

      if (query.search) {
        const pattern = `%${query.search}%`;
        conditions.push(
          or(
            ilike(leads.name, pattern),
            ilike(leads.phone, pattern),
            ilike(leads.email, pattern),
            ilike(leads.websiteType, pattern),
            ilike(leads.notes, pattern)
          )
        );
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const offset = (query.page - 1) * query.limit;

      const sortColumn =
        query.sortBy === "score"
          ? leads.score
          : query.sortBy === "updated_at"
            ? leads.updatedAt
            : leads.createdAt;
      const orderExpr = query.sortOrder === "asc" ? asc(sortColumn) : desc(sortColumn);

      const [rows, countRows] = await Promise.all([
        db.select().from(leads).where(whereClause).orderBy(orderExpr).limit(query.limit).offset(offset),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(leads)
          .where(whereClause),
      ]);

      return {
        items: rows.map(mapLeadRow),
        pagination: {
          page: query.page,
          limit: query.limit,
          total: countRows[0]?.count ?? 0,
        },
      };
    },

    async getById(id) {
      const db = requireDb(dbInput);
      const [row] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
      if (!row) {
        throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");
      }
      return mapLeadRow(row);
    },

    async create(input, actor) {
      const db = requireDb(dbInput);
      const now = new Date().toISOString();
      const scoreInfo = calculateLeadScoreWithBreakdown({
        email: input.email,
        phone: input.phone,
        websiteType: input.website_type,
        message: input.message,
        callDate: input.date_label,
        callTime: input.time_slot,
      });
      const score = input.score ?? scoreInfo.total;

      const created = await db.transaction(async (tx) => {
        const rows = await tx
          .insert(leads)
          .values({
            name: input.name,
            phone: input.phone,
            email: input.email ?? null,
            websiteType: input.website_type ?? null,
            timeSlot: input.time_slot ?? null,
            dateLabel: input.date_label ?? null,
            source: input.source,
            status: input.status,
            score,
            businessId: input.business_id ?? null,
            contactId: input.contact_id ?? null,
            metadata: { score_breakdown: scoreInfo },
            message: input.message ?? null,
            notes: input.notes ?? null,
            timestamp: now,
            updatedAt: now,
          })
          .returning();
        const row = firstRowOrThrow(rows, "Failed to create lead.");

        await tx.insert(activities).values({
          leadId: row.id,
          type: "SYSTEM",
          summary: `Lead created with status ${row.status}`,
          actorId: actor.actorId,
        });

        return mapLeadRow(row);
      });

      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "LEAD_CREATED",
        target: { type: "lead", id: String(created.id) },
        after: { name: created.name, status: created.status, score: created.score },
        requestId: actor.requestId,
      });

      return created;
    },

    async update(id, input, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
      if (!existing) {
        throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");
      }

      const patch: Partial<typeof leads.$inferInsert> = {
        updatedAt: new Date().toISOString(),
      };
      if (input.name !== undefined) patch.name = input.name;
      if (input.phone !== undefined) patch.phone = input.phone;
      if (input.email !== undefined) patch.email = input.email;
      if (input.website_type !== undefined) patch.websiteType = input.website_type;
      if (input.time_slot !== undefined) patch.timeSlot = input.time_slot;
      if (input.date_label !== undefined) patch.dateLabel = input.date_label;
      if (input.source !== undefined) patch.source = input.source;
      if (input.score !== undefined) patch.score = input.score;
      if (input.business_id !== undefined) patch.businessId = input.business_id;
      if (input.contact_id !== undefined) patch.contactId = input.contact_id;
      if (input.message !== undefined) patch.message = input.message;
      if (input.notes !== undefined) patch.notes = input.notes;

      const updatedRows = await db.update(leads).set(patch).where(eq(leads.id, id)).returning();
      const dto = mapLeadRow(firstRowOrThrow(updatedRows, "Failed to update lead."));

      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "LEAD_UPDATED",
        target: { type: "lead", id: String(dto.id) },
        before: { name: existing.name, score: existing.score },
        after: { name: dto.name, score: dto.score },
        requestId: actor.requestId,
      });

      return dto;
    },

    async transitionStatus(id, input, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
      if (!existing || existing.deletedAt) {
        throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");
      }

      if (!canTransitionLeadStatus(existing.status, input.status)) {
        throw new AppError(
          400,
          "INVALID_STATUS_TRANSITION",
          `Cannot transition lead status from ${existing.status} to ${input.status}.`
        );
      }

      const now = new Date().toISOString();
      const updated = await db.transaction(async (tx) => {
        const rows = await tx
          .update(leads)
          .set({
            status: input.status,
            updatedAt: now,
          })
          .where(eq(leads.id, id))
          .returning();
        const row = firstRowOrThrow(rows, "Failed to transition lead status.");

        await tx.insert(activities).values({
          leadId: id,
          type: "STATUS_CHANGE",
          summary: `Status changed: ${existing.status} → ${input.status}`,
          details: input.reason ?? null,
          actorId: actor.actorId,
        });

        return mapLeadRow(row);
      });

      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "LEAD_STATUS_CHANGED",
        target: { type: "lead", id: String(id) },
        before: { status: existing.status },
        after: { status: updated.status, reason: input.reason ?? null },
        requestId: actor.requestId,
      });

      return updated;
    },

    async archive(id, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
      if (!existing) {
        throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");
      }

      const now = new Date().toISOString();
      const updatedRows = await db
        .update(leads)
        .set({ deletedAt: now, deletedBy: actor.actorId, updatedAt: now })
        .where(eq(leads.id, id))
        .returning();

      const dto = mapLeadRow(firstRowOrThrow(updatedRows, "Failed to archive lead."));
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "LEAD_ARCHIVED",
        target: { type: "lead", id: String(dto.id) },
        after: { deleted_at: dto.deleted_at },
        requestId: actor.requestId,
      });

      return dto;
    },

    async listActivities(leadId) {
      const db = requireDb(dbInput);
      const [existing] = await db
        .select({ id: leads.id })
        .from(leads)
        .where(eq(leads.id, leadId))
        .limit(1);
      if (!existing) {
        throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");
      }

      const rows = await db
        .select()
        .from(activities)
        .where(eq(activities.leadId, leadId))
        .orderBy(desc(activities.createdAt))
        .limit(50);

      return rows.map(mapActivityRow);
    },

    async createActivity(leadId, input, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db
        .select({ id: leads.id })
        .from(leads)
        .where(eq(leads.id, leadId))
        .limit(1);
      if (!existing) {
        throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found.");
      }

      const createdRows = await db
        .insert(activities)
        .values({
          leadId,
          type: input.type,
          summary: input.summary,
          details: input.details ?? null,
          actorId: actor.actorId,
        })
        .returning();

      const dto = mapActivityRow(firstRowOrThrow(createdRows, "Failed to create lead activity."));
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "LEAD_ACTIVITY_CREATED",
        target: { type: "activity", id: dto.id },
        after: { lead_id: leadId, type: dto.type, summary: dto.summary },
        requestId: actor.requestId,
      });

      return dto;
    },
  };
}
