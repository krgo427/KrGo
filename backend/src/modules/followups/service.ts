import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import type { AuditLogFn } from "../../audit/auditService.js";
import type { DbInstance } from "../../db/index.js";
import { followUps } from "../../db/schema/crm.js";
import { leads } from "../../db/schema/production.js";
import { AppError } from "../../middleware/errorHandler.js";
import { firstRowOrThrow, requireDb, type RequestActor } from "../common.js";
import type {
  FollowUpCreateInput,
  FollowUpDto,
  FollowUpListQuery,
  FollowUpUpdateInput,
} from "./schema.js";

function mapFollowUpRow(row: typeof followUps.$inferSelect): FollowUpDto {
  return {
    id: row.id,
    lead_id: row.leadId ?? null,
    client_id: row.clientId ?? null,
    title: row.title,
    notes: row.notes ?? null,
    due_at: row.dueAt,
    status: row.status,
    assigned_to: row.assignedTo ?? null,
    completed_at: row.completedAt ?? null,
    reminded_at: row.remindedAt ?? null,
    created_by: row.createdBy ?? null,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

export interface FollowUpScheduler {
  scheduleFollowUpDue(payload: { followUpId: string; dueAt: string }): Promise<void>;
}

export interface FollowUpsService {
  list(query: FollowUpListQuery): Promise<{
    items: FollowUpDto[];
    pagination: { page: number; limit: number; total: number };
  }>;
  create(input: FollowUpCreateInput, actor: RequestActor): Promise<FollowUpDto>;
  update(id: string, input: FollowUpUpdateInput, actor: RequestActor): Promise<FollowUpDto>;
}

export function createFollowUpsService(
  dbInput: DbInstance | null,
  auditLog: AuditLogFn,
  scheduler?: FollowUpScheduler
): FollowUpsService {
  return {
    async list(query) {
      const db = requireDb(dbInput);
      const conditions = [];

      if (query.status) {
        conditions.push(eq(followUps.status, query.status));
      }

      if (query.leadId !== undefined) {
        conditions.push(eq(followUps.leadId, query.leadId));
      }

      if (query.search) {
        const pattern = `%${query.search}%`;
        conditions.push(or(ilike(followUps.title, pattern), ilike(followUps.notes, pattern)));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const offset = (query.page - 1) * query.limit;

      const [rows, countRows] = await Promise.all([
        db
          .select()
          .from(followUps)
          .where(whereClause)
          .orderBy(asc(followUps.dueAt))
          .limit(query.limit)
          .offset(offset),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(followUps)
          .where(whereClause),
      ]);

      return {
        items: rows.map(mapFollowUpRow),
        pagination: {
          page: query.page,
          limit: query.limit,
          total: countRows[0]?.count ?? 0,
        },
      };
    },

    async create(input, actor) {
      const db = requireDb(dbInput);
      if (input.lead_id) {
        const [lead] = await db
          .select({ id: leads.id })
          .from(leads)
          .where(eq(leads.id, input.lead_id))
          .limit(1);
        if (!lead) {
          throw new AppError(404, "LEAD_NOT_FOUND", "Referenced lead not found.");
        }
      }

      const now = new Date().toISOString();
      const createdRows = await db
        .insert(followUps)
        .values({
          leadId: input.lead_id ?? null,
          clientId: input.client_id ?? null,
          title: input.title,
          notes: input.notes ?? null,
          dueAt: input.due_at,
          status: "PENDING",
          assignedTo: input.assigned_to ?? actor.actorId,
          createdBy: actor.actorId,
          updatedAt: now,
        })
        .returning();

      const dto = mapFollowUpRow(firstRowOrThrow(createdRows, "Failed to create follow-up."));
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "FOLLOWUP_CREATED",
        target: { type: "follow_up", id: dto.id },
        after: { title: dto.title, due_at: dto.due_at, lead_id: dto.lead_id },
        requestId: actor.requestId,
      });

      if (scheduler) {
        void scheduler
          .scheduleFollowUpDue({ followUpId: dto.id, dueAt: dto.due_at })
          .catch(() => {});
      }

      return dto;
    },

    async update(id, input, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db
        .select()
        .from(followUps)
        .where(eq(followUps.id, id))
        .limit(1);

      if (!existing) {
        throw new AppError(404, "FOLLOWUP_NOT_FOUND", "Follow-up task not found.");
      }

      const now = new Date().toISOString();
      const patch: Partial<typeof followUps.$inferInsert> = { updatedAt: now };
      if (input.title !== undefined) patch.title = input.title;
      if (input.notes !== undefined) patch.notes = input.notes;
      if (input.due_at !== undefined) patch.dueAt = input.due_at;
      if (input.assigned_to !== undefined) patch.assignedTo = input.assigned_to;
      if (input.status !== undefined) {
        patch.status = input.status;
        patch.completedAt = input.status === "COMPLETED" ? now : null;
      }

      const updatedRows = await db
        .update(followUps)
        .set(patch)
        .where(eq(followUps.id, id))
        .returning();

      const dto = mapFollowUpRow(firstRowOrThrow(updatedRows, "Failed to update follow-up."));
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "FOLLOWUP_UPDATED",
        target: { type: "follow_up", id: dto.id },
        before: { status: existing.status, due_at: existing.dueAt },
        after: { status: dto.status, due_at: dto.due_at },
        requestId: actor.requestId,
      });

      return dto;
    },
  };
}
