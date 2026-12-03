import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import type { AuditLogFn } from "../../audit/auditService.js";
import type { DbInstance } from "../../db/index.js";
import { clients } from "../../db/schema/production.js";
import { AppError } from "../../middleware/errorHandler.js";
import { firstRowOrThrow, requireDb, type RequestActor } from "../common.js";
import type {
  ClientCreateInput,
  ClientDto,
  ClientListQuery,
  ClientUpdateInput,
} from "./schema.js";

function mapClientRow(row: typeof clients.$inferSelect): ClientDto {
  return {
    id: row.id,
    name: row.name,
    company: row.company ?? null,
    email: row.email ?? null,
    phone: row.phone ?? null,
    address: row.address ?? null,
    city: row.city ?? null,
    state: row.state ?? null,
    pincode: row.pincode ?? null,
    gstin: row.gstin ?? null,
    client_type: row.clientType ?? null,
    notes: row.notes ?? null,
    is_deleted: Boolean(row.isDeleted || row.deletedAt),
    deleted_at: row.deletedAt ?? null,
    deleted_by: row.deletedBy ?? null,
    created_at: row.createdAt ?? null,
    updated_at: row.updatedAt ?? null,
  };
}

export interface ClientsService {
  list(query: ClientListQuery): Promise<{
    items: ClientDto[];
    pagination: { page: number; limit: number; total: number };
  }>;
  getById(id: string): Promise<ClientDto>;
  create(input: ClientCreateInput, actor: RequestActor): Promise<ClientDto>;
  update(id: string, input: ClientUpdateInput, actor: RequestActor): Promise<ClientDto>;
  archive(id: string, actor: RequestActor): Promise<ClientDto>;
  restore(id: string, actor: RequestActor): Promise<ClientDto>;
}

export function createClientsService(
  dbInput: DbInstance | null,
  auditLog: AuditLogFn
): ClientsService {
  return {
    async list(query) {
      const db = requireDb(dbInput);
      const conditions = [];

      if (query.includeDeleted !== "true") {
        conditions.push(and(or(eq(clients.isDeleted, false), isNull(clients.isDeleted)), isNull(clients.deletedAt)));
      }

      if (query.search) {
        const pattern = `%${query.search}%`;
        conditions.push(
          or(
            ilike(clients.name, pattern),
            ilike(clients.company, pattern),
            ilike(clients.email, pattern),
            ilike(clients.phone, pattern)
          )
        );
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const offset = (query.page - 1) * query.limit;

      const [rows, countRows] = await Promise.all([
        db
          .select()
          .from(clients)
          .where(whereClause)
          .orderBy(desc(clients.createdAt))
          .limit(query.limit)
          .offset(offset),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(clients)
          .where(whereClause),
      ]);

      return {
        items: rows.map(mapClientRow),
        pagination: {
          page: query.page,
          limit: query.limit,
          total: countRows[0]?.count ?? 0,
        },
      };
    },

    async getById(id) {
      const db = requireDb(dbInput);
      const [row] = await db.select().from(clients).where(eq(clients.id, id)).limit(1);
      if (!row) {
        throw new AppError(404, "CLIENT_NOT_FOUND", "Client not found.");
      }
      return mapClientRow(row);
    },

    async create(input, actor) {
      const db = requireDb(dbInput);
      const now = new Date().toISOString();
      const createdRows = await db
        .insert(clients)
        .values({
          name: input.name,
          company: input.company ?? null,
          email: input.email ?? null,
          phone: input.phone ?? null,
          address: input.address ?? null,
          city: input.city ?? null,
          state: input.state ?? null,
          pincode: input.pincode ?? null,
          gstin: input.gstin ?? null,
          clientType: input.client_type,
          notes: input.notes ?? null,
          isDeleted: false,
          deletedAt: null,
          deletedBy: null,
          updatedAt: now,
        })
        .returning();

      const dto = mapClientRow(firstRowOrThrow(createdRows, "Failed to create client."));
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "CLIENT_CREATED",
        target: { type: "client", id: dto.id },
        after: { name: dto.name, client_type: dto.client_type, email: dto.email },
        requestId: actor.requestId,
      });

      return dto;
    },

    async update(id, input, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db.select().from(clients).where(eq(clients.id, id)).limit(1);
      if (!existing) {
        throw new AppError(404, "CLIENT_NOT_FOUND", "Client not found.");
      }

      const patch: Partial<typeof clients.$inferInsert> = {
        updatedAt: new Date().toISOString(),
      };
      if (input.name !== undefined) patch.name = input.name;
      if (input.company !== undefined) patch.company = input.company;
      if (input.email !== undefined) patch.email = input.email;
      if (input.phone !== undefined) patch.phone = input.phone;
      if (input.address !== undefined) patch.address = input.address;
      if (input.city !== undefined) patch.city = input.city;
      if (input.state !== undefined) patch.state = input.state;
      if (input.pincode !== undefined) patch.pincode = input.pincode;
      if (input.gstin !== undefined) patch.gstin = input.gstin;
      if (input.client_type !== undefined) patch.clientType = input.client_type;
      if (input.notes !== undefined) patch.notes = input.notes;

      const updatedRows = await db
        .update(clients)
        .set(patch)
        .where(eq(clients.id, id))
        .returning();

      const dto = mapClientRow(firstRowOrThrow(updatedRows, "Failed to update client."));
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "CLIENT_UPDATED",
        target: { type: "client", id: dto.id },
        before: { name: existing.name, company: existing.company, email: existing.email },
        after: { name: dto.name, company: dto.company, email: dto.email },
        requestId: actor.requestId,
      });

      return dto;
    },

    async archive(id, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db.select().from(clients).where(eq(clients.id, id)).limit(1);
      if (!existing) {
        throw new AppError(404, "CLIENT_NOT_FOUND", "Client not found.");
      }

      const now = new Date().toISOString();
      const updatedRows = await db
        .update(clients)
        .set({
          isDeleted: true,
          deletedAt: now,
          deletedBy: actor.actorId,
          updatedAt: now,
        })
        .where(eq(clients.id, id))
        .returning();

      const dto = mapClientRow(firstRowOrThrow(updatedRows, "Failed to archive client."));
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "CLIENT_ARCHIVED",
        target: { type: "client", id: dto.id },
        before: { is_deleted: Boolean(existing.isDeleted) },
        after: { is_deleted: true, deleted_at: dto.deleted_at },
        requestId: actor.requestId,
      });

      return dto;
    },

    async restore(id, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db.select().from(clients).where(eq(clients.id, id)).limit(1);
      if (!existing) {
        throw new AppError(404, "CLIENT_NOT_FOUND", "Client not found.");
      }

      const now = new Date().toISOString();
      const updatedRows = await db
        .update(clients)
        .set({
          isDeleted: false,
          deletedAt: null,
          deletedBy: null,
          updatedAt: now,
        })
        .where(eq(clients.id, id))
        .returning();

      const dto = mapClientRow(firstRowOrThrow(updatedRows, "Failed to restore client."));
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "CLIENT_RESTORED",
        target: { type: "client", id: dto.id },
        before: { is_deleted: Boolean(existing.isDeleted), deleted_at: existing.deletedAt },
        after: { is_deleted: false, deleted_at: null },
        requestId: actor.requestId,
      });

      return dto;
    },
  };
}
