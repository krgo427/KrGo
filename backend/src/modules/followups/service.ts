import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type { AuditLogFn } from "../../audit/auditService.js";
import type { DbInstance } from "../../db/index.js";
import { activities, followUps } from "../../db/schema/crm.js";
import { clients, leads } from "../../db/schema/production.js";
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

      const leadIds = Array.from(
        new Set(rows.map((r) => r.leadId).filter((id): id is number => id !== null))
      );
      const clientIds = Array.from(
        new Set(rows.map((r) => r.clientId).filter((id): id is string => id !== null))
      );

      const [leadRows, clientRows, activityRows] = await Promise.all([
        leadIds.length > 0
          ? db
              .select({
                id: leads.id,
                name: leads.name,
                phone: leads.phone,
                email: leads.email,
                status: leads.status,
                websiteType: leads.websiteType,
                notes: leads.notes,
              })
              .from(leads)
              .where(inArray(leads.id, leadIds))
          : Promise.resolve([]),
        clientIds.length > 0
          ? db
              .select({
                id: clients.id,
                name: clients.name,
                company: clients.company,
                phone: clients.phone,
                email: clients.email,
              })
              .from(clients)
              .where(inArray(clients.id, clientIds))
          : Promise.resolve([]),
        leadIds.length > 0
          ? db
              .select({
                leadId: activities.leadId,
                type: activities.type,
                summary: activities.summary,
                details: activities.details,
                createdAt: activities.createdAt,
              })
              .from(activities)
              .where(inArray(activities.leadId, leadIds))
              .orderBy(desc(activities.createdAt))
          : Promise.resolve([]),
      ]);

      const leadMap = new Map(
        leadRows.map((l) => [
          l.id,
          {
            id: l.id,
            name: l.name,
            phone: l.phone ?? null,
            email: l.email ?? null,
            status: l.status,
            website_type: l.websiteType ?? null,
            notes: l.notes ?? null,
          },
        ])
      );
      const clientMap = new Map(
        clientRows.map((c) => [
          c.id,
          {
            id: c.id,
            name: c.name,
            company: c.company ?? null,
            phone: c.phone ?? null,
            email: c.email ?? null,
          },
        ])
      );
      const lastActivityMap = new Map<
        number,
        { type: string; summary: string; details: string | null; created_at: string }
      >();
      for (const act of activityRows) {
        if (act.leadId !== null && !lastActivityMap.has(act.leadId)) {
          lastActivityMap.set(act.leadId, {
            type: act.type,
            summary: act.summary,
            details: act.details ?? null,
            created_at: act.createdAt,
          });
        }
      }

      return {
        items: rows.map((row) => ({
          ...mapFollowUpRow(row),
          lead: row.leadId !== null ? leadMap.get(row.leadId) ?? null : null,
          client: row.clientId !== null ? clientMap.get(row.clientId) ?? null : null,
          last_activity: row.leadId !== null ? lastActivityMap.get(row.leadId) ?? null : null,
        })),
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
