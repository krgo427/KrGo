import { and, desc, eq, ilike, isNull, ne, or, sql } from "drizzle-orm";
import type { AuditLogFn } from "../../audit/auditService.js";
import type { DbInstance } from "../../db/index.js";
import { clients, contactRequests } from "../../db/schema/production.js";
import { AppError } from "../../middleware/errorHandler.js";
import { firstRowOrThrow, requireDb, type RequestActor } from "../common.js";
import type { ContactRequestDto, RequestListQuery, RequestUpdateInput } from "./schema.js";

function mapRequestRow(row: typeof contactRequests.$inferSelect): ContactRequestDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone ?? null,
    message: row.message ?? null,
    status: row.status ?? "unread",
    source: row.source ?? null,
    project_type: row.projectType ?? null,
    call_date: row.callDate ?? null,
    call_time: row.callTime ?? null,
    converted_client_id: row.convertedClientId ?? null,
    is_deleted: Boolean(row.isDeleted || row.deletedAt),
    deleted_at: row.deletedAt ?? null,
    deleted_by: row.deletedBy ?? null,
    created_at: row.createdAt ?? null,
    updated_at: row.updatedAt ?? null,
  };
}

function extractProjectCompany(row: typeof contactRequests.$inferSelect): string {
  if (row.projectType && row.projectType.trim()) {
    return row.projectType.trim();
  }
  if (row.message && row.message.includes("Project Type:")) {
    const match = row.message.match(/Project Type:\s*([^\n]*)/);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }
  return "Website Lead";
}

export interface RequestsService {
  list(query: RequestListQuery): Promise<{
    items: ContactRequestDto[];
    pagination: { page: number; limit: number; total: number };
  }>;
  getById(id: string): Promise<ContactRequestDto>;
  update(id: string, input: RequestUpdateInput, actor: RequestActor): Promise<ContactRequestDto>;
  accept(
    id: string,
    actor: RequestActor
  ): Promise<{ request: ContactRequestDto; clientId: string; createdClient: boolean }>;
  archive(id: string, actor: RequestActor): Promise<ContactRequestDto>;
  restore(id: string, actor: RequestActor): Promise<ContactRequestDto>;
}

export function createRequestsService(
  dbInput: DbInstance | null,
  auditLog: AuditLogFn
): RequestsService {
  return {
    async list(query) {
      const db = requireDb(dbInput);
      const conditions = [];

      if (query.includeDeleted !== "true") {
        conditions.push(
          and(
            or(eq(contactRequests.isDeleted, false), isNull(contactRequests.isDeleted)),
            isNull(contactRequests.deletedAt)
          )
        );
      }

      if (query.status === "unread") {
        conditions.push(or(ne(contactRequests.status, "read"), isNull(contactRequests.status)));
      } else if (query.status === "read") {
        conditions.push(eq(contactRequests.status, "read"));
      }

      if (query.search) {
        const pattern = `%${query.search}%`;
        conditions.push(
          or(
            ilike(contactRequests.name, pattern),
            ilike(contactRequests.email, pattern),
            ilike(contactRequests.phone, pattern),
            ilike(contactRequests.message, pattern)
          )
        );
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const offset = (query.page - 1) * query.limit;

      const [rows, countRows] = await Promise.all([
        db
          .select()
          .from(contactRequests)
          .where(whereClause)
          .orderBy(desc(contactRequests.createdAt))
          .limit(query.limit)
          .offset(offset),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(contactRequests)
          .where(whereClause),
      ]);

      return {
        items: rows.map(mapRequestRow),
        pagination: {
          page: query.page,
          limit: query.limit,
          total: countRows[0]?.count ?? 0,
        },
      };
    },

    async getById(id) {
      const db = requireDb(dbInput);
      const [row] = await db
        .select()
        .from(contactRequests)
        .where(eq(contactRequests.id, id))
        .limit(1);
      if (!row) {
        throw new AppError(404, "REQUEST_NOT_FOUND", "Contact request not found.");
      }
      return mapRequestRow(row);
    },

    async update(id, input, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db
        .select()
        .from(contactRequests)
        .where(eq(contactRequests.id, id))
        .limit(1);
      if (!existing) {
        throw new AppError(404, "REQUEST_NOT_FOUND", "Contact request not found.");
      }

      const patch: Partial<typeof contactRequests.$inferInsert> = {
        updatedAt: new Date().toISOString(),
      };
      if (input.status !== undefined) patch.status = input.status;
      if (input.message !== undefined) patch.message = input.message;

      const updatedRows = await db
        .update(contactRequests)
        .set(patch)
        .where(eq(contactRequests.id, id))
        .returning();

      const dto = mapRequestRow(firstRowOrThrow(updatedRows, "Failed to update request."));
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "REQUEST_UPDATED",
        target: { type: "contact_request", id: dto.id },
        before: { status: existing.status },
        after: { status: dto.status },
        requestId: actor.requestId,
      });

      return dto;
    },

    async accept(id, actor) {
      const db = requireDb(dbInput);
      const result = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(contactRequests)
          .where(eq(contactRequests.id, id))
          .limit(1);

        if (!existing || existing.isDeleted || existing.deletedAt) {
          throw new AppError(404, "REQUEST_NOT_FOUND", "Contact request not found.");
        }

        let clientId = existing.convertedClientId ?? null;
        let createdClient = false;

        if (!clientId) {
          const matchingClients = await tx
            .select({ id: clients.id })
            .from(clients)
            .where(
              and(
                eq(clients.name, existing.name),
                existing.phone ? eq(clients.phone, existing.phone) : isNull(clients.phone),
                isNull(clients.deletedAt)
              )
            )
            .limit(1);

          if (matchingClients.length > 0 && matchingClients[0]) {
            clientId = matchingClients[0].id;
          } else {
            const safeEmail =
              existing.email && existing.email !== "Not Provided" ? existing.email : null;
            const now = new Date().toISOString();
            const createdClientRows = await tx
              .insert(clients)
              .values({
                name: existing.name || "Unknown",
                email: safeEmail,
                phone: existing.phone ?? null,
                company: extractProjectCompany(existing),
                notes: existing.message ?? null,
                clientType: "Company",
                isDeleted: false,
                updatedAt: now,
              })
              .returning({ id: clients.id });
            clientId = firstRowOrThrow(createdClientRows, "Failed to create client from request.").id;
            createdClient = true;
          }
        }

        const now = new Date().toISOString();
        const updatedReqRows = await tx
          .update(contactRequests)
          .set({
            status: "read",
            convertedClientId: clientId,
            updatedAt: now,
          })
          .where(eq(contactRequests.id, id))
          .returning();

        return {
          request: mapRequestRow(firstRowOrThrow(updatedReqRows, "Failed to accept request.")),
          clientId,
          createdClient,
        };
      });

      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "REQUEST_ACCEPTED",
        target: { type: "contact_request", id: result.request.id },
        after: { status: "read", converted_client_id: result.clientId },
        requestId: actor.requestId,
      });

      if (result.createdClient) {
        await auditLog({
          actor: { type: "user", id: actor.actorId },
          action: "CLIENT_CREATED_FROM_REQUEST",
          target: { type: "client", id: result.clientId },
          after: { source_request_id: result.request.id },
          requestId: actor.requestId,
        });
      }

      return result;
    },

    async archive(id, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db
        .select()
        .from(contactRequests)
        .where(eq(contactRequests.id, id))
        .limit(1);
      if (!existing) {
        throw new AppError(404, "REQUEST_NOT_FOUND", "Contact request not found.");
      }

      const now = new Date().toISOString();
      const updatedRows = await db
        .update(contactRequests)
        .set({
          isDeleted: true,
          deletedAt: now,
          deletedBy: actor.actorId,
          updatedAt: now,
        })
        .where(eq(contactRequests.id, id))
        .returning();

      const dto = mapRequestRow(firstRowOrThrow(updatedRows, "Failed to archive request."));
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "REQUEST_ARCHIVED",
        target: { type: "contact_request", id: dto.id },
        before: { is_deleted: Boolean(existing.isDeleted) },
        after: { is_deleted: true, deleted_at: dto.deleted_at },
        requestId: actor.requestId,
      });

      return dto;
    },

    async restore(id, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db
        .select()
        .from(contactRequests)
        .where(eq(contactRequests.id, id))
        .limit(1);
      if (!existing) {
        throw new AppError(404, "REQUEST_NOT_FOUND", "Contact request not found.");
      }

      const now = new Date().toISOString();
      const updatedRows = await db
        .update(contactRequests)
        .set({
          isDeleted: false,
          deletedAt: null,
          deletedBy: null,
          updatedAt: now,
        })
        .where(eq(contactRequests.id, id))
        .returning();

      const dto = mapRequestRow(firstRowOrThrow(updatedRows, "Failed to restore request."));
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "REQUEST_RESTORED",
        target: { type: "contact_request", id: dto.id },
        before: { is_deleted: Boolean(existing.isDeleted) },
        after: { is_deleted: false, deleted_at: null },
        requestId: actor.requestId,
      });

      return dto;
    },
  };
}
