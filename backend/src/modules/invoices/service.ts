import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import type { AuditLogFn } from "../../audit/auditService.js";
import type { DbInstance } from "../../db/index.js";
import { payments } from "../../db/schema/billing.js";
import { billingSettings, invoiceItems, invoices } from "../../db/schema/production.js";
import { AppError } from "../../middleware/errorHandler.js";
import { firstRowOrThrow, requireDb, type RequestActor } from "../common.js";
import { calculateInvoiceTotals, fromPaise, toPaise } from "./calculator.js";
import type {
  InvoiceCreateInput,
  InvoiceDto,
  InvoiceItemDto,
  InvoiceListQuery,
  InvoiceUpdateInput,
  InvoiceVoidInput,
} from "./schema.js";

function mapItemRow(row: typeof invoiceItems.$inferSelect): InvoiceItemDto {
  return {
    id: row.id,
    invoice_id: row.invoiceId ?? null,
    service_name: row.serviceName,
    description: row.description ?? null,
    quantity: Number(row.quantity ?? 1),
    rate: Number(row.rate ?? 0),
    amount: Number(row.amount ?? 0),
    sort_order: row.sortOrder ?? 0,
  };
}

export function mapInvoiceRow(
  row: typeof invoices.$inferSelect,
  items: (typeof invoiceItems.$inferSelect)[] = []
): InvoiceDto {
  return {
    id: row.id,
    invoice_number: row.invoiceNumber,
    invoice_date: row.invoiceDate,
    due_date: row.dueDate ?? null,
    payment_date: row.paymentDate ?? null,
    status: row.status ?? "Pending",
    invoice_type: row.invoiceType ?? "Standard",
    client_id: row.clientId ?? null,
    client_name: row.clientName ?? null,
    client_company: row.clientCompany ?? null,
    client_email: row.clientEmail ?? null,
    client_phone: row.clientPhone ?? null,
    client_address: row.clientAddress ?? null,
    project_name: row.projectName ?? null,
    reference_number: row.referenceNumber ?? null,
    currency: row.currency ?? "INR",
    subtotal: Number(row.subtotal ?? 0),
    discount: Number(row.discount ?? 0),
    total_amount: Number(row.totalAmount ?? 0),
    advance_payment: Number(row.advancePayment ?? 0),
    balance_due: Number(row.balanceDue ?? 0),
    tax_type: row.taxType ?? null,
    tax_rate: Number(row.taxRate ?? 0),
    tax_amount: Number(row.taxAmount ?? 0),
    notes: row.notes ?? null,
    terms: row.terms ?? null,
    is_deleted: Boolean(row.isDeleted || row.deletedAt),
    deleted_at: row.deletedAt ?? null,
    voided_at: row.voidedAt ?? null,
    void_reason: row.voidReason ?? null,
    created_at: row.createdAt ?? null,
    updated_at: row.updatedAt ?? null,
    invoice_items: items.map(mapItemRow),
  };
}

export interface InvoicesService {
  list(query: InvoiceListQuery): Promise<{
    items: InvoiceDto[];
    pagination: { page: number; limit: number; total: number };
  }>;
  getById(id: string): Promise<InvoiceDto>;
  create(input: InvoiceCreateInput, actor: RequestActor): Promise<InvoiceDto>;
  update(id: string, input: InvoiceUpdateInput, actor: RequestActor): Promise<InvoiceDto>;
  voidInvoice(id: string, input: InvoiceVoidInput, actor: RequestActor): Promise<InvoiceDto>;
  archive(id: string, actor: RequestActor): Promise<InvoiceDto>;
}

export function createInvoicesService(
  dbInput: DbInstance | null,
  auditLog: AuditLogFn
): InvoicesService {
  async function getGstSetting(tx: Pick<DbInstance, "select">): Promise<boolean> {
    const [latest] = await tx
      .select({ gstEnabled: billingSettings.gstEnabled })
      .from(billingSettings)
      .orderBy(desc(billingSettings.updatedAt))
      .limit(1);
    return Boolean(latest?.gstEnabled);
  }

  return {
    async list(query) {
      const db = requireDb(dbInput);
      const conditions = [];

      if (query.includeDeleted !== "true") {
        conditions.push(
          and(
            or(eq(invoices.isDeleted, false), isNull(invoices.isDeleted)),
            isNull(invoices.deletedAt)
          )
        );
      }

      if (query.status) {
        conditions.push(eq(invoices.status, query.status));
      }

      if (query.search) {
        const pattern = `%${query.search}%`;
        conditions.push(
          or(
            ilike(invoices.invoiceNumber, pattern),
            ilike(invoices.clientName, pattern),
            ilike(invoices.clientCompany, pattern),
            ilike(invoices.projectName, pattern)
          )
        );
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const offset = (query.page - 1) * query.limit;

      const [rows, countRows] = await Promise.all([
        db
          .select()
          .from(invoices)
          .where(whereClause)
          .orderBy(desc(invoices.createdAt))
          .limit(query.limit)
          .offset(offset),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(invoices)
          .where(whereClause),
      ]);

      const invoiceIds = rows.map((r) => r.id);
      const itemRows =
        invoiceIds.length > 0
          ? await db
              .select()
              .from(invoiceItems)
              .where(inArray(invoiceItems.invoiceId, invoiceIds))
              .orderBy(asc(invoiceItems.sortOrder))
          : [];

      const itemsByInvoice = new Map<string, (typeof invoiceItems.$inferSelect)[]>();
      for (const item of itemRows) {
        if (!item.invoiceId) continue;
        const arr = itemsByInvoice.get(item.invoiceId) ?? [];
        arr.push(item);
        itemsByInvoice.set(item.invoiceId, arr);
      }

      return {
        items: rows.map((r) => mapInvoiceRow(r, itemsByInvoice.get(r.id) ?? [])),
        pagination: {
          page: query.page,
          limit: query.limit,
          total: countRows[0]?.count ?? 0,
        },
      };
    },

    async getById(id) {
      const db = requireDb(dbInput);
      const [row] = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
      if (!row) {
        throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
      }

      const items = await db
        .select()
        .from(invoiceItems)
        .where(eq(invoiceItems.invoiceId, id))
        .orderBy(asc(invoiceItems.sortOrder));

      return mapInvoiceRow(row, items);
    },

    async create(input, actor) {
      const db = requireDb(dbInput);
      const created = await db.transaction(async (tx) => {
        const [dup] = await tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(eq(invoices.invoiceNumber, input.invoice_number))
          .limit(1);
        if (dup) {
          throw new AppError(409, "DUPLICATE_INVOICE_NUMBER", "Invoice number already exists.");
        }

        const gstEnabled = await getGstSetting(tx);
        const calc = calculateInvoiceTotals({
          items: input.items,
          discount: input.discount,
          gstEnabled,
          taxRate: input.tax_rate,
          advancePayment: input.advance_payment,
          requestedStatus: input.status,
        });

        const now = new Date().toISOString();
        const invRows = await tx
          .insert(invoices)
          .values({
            invoiceNumber: input.invoice_number,
            invoiceDate: input.invoice_date,
            dueDate: input.due_date ?? null,
            paymentDate: input.payment_date ?? null,
            status: calc.status,
            invoiceType: input.invoice_type,
            clientId: input.client_id ?? null,
            clientName: input.client_name,
            clientCompany: input.client_company ?? null,
            clientEmail: input.client_email ?? null,
            clientPhone: input.client_phone ?? null,
            clientAddress: input.client_address ?? null,
            projectName: input.project_name ?? null,
            referenceNumber: input.reference_number ?? null,
            currency: input.currency,
            subtotal: calc.formatted.subtotal,
            discount: calc.formatted.discount,
            taxType: input.tax_type,
            taxRate: calc.formatted.taxRate,
            taxAmount: calc.formatted.taxAmount,
            totalAmount: calc.formatted.totalAmount,
            advancePayment: calc.formatted.advancePayment,
            balanceDue: calc.formatted.balanceDue,
            notes: input.notes ?? null,
            terms: input.terms ?? null,
            isDeleted: false,
            createdBy: actor.actorId,
            updatedBy: actor.actorId,
            updatedAt: now,
          })
          .returning();
        const inv = firstRowOrThrow(invRows, "Failed to insert invoice.");

        const insertedItems = await tx
          .insert(invoiceItems)
          .values(
            calc.items.map((item, idx) => ({
              invoiceId: inv.id,
              serviceName: item.service_name,
              description: item.description ?? null,
              quantity: item.quantityFormatted,
              rate: item.rateFormatted,
              amount: item.amountFormatted,
              sortOrder: idx,
            }))
          )
          .returning();

        if (toPaise(calc.advancePayment) > 0) {
          await tx.insert(payments).values({
            invoiceId: inv.id,
            amount: calc.formatted.advancePayment,
            currency: input.currency,
            paymentMethod: "Advance",
            notes: "Initial advance recorded on invoice creation",
            createdBy: actor.actorId,
          });
        }

        return mapInvoiceRow(inv, insertedItems);
      });

      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "INVOICE_CREATED",
        target: { type: "invoice", id: created.id },
        after: {
          invoice_number: created.invoice_number,
          total_amount: created.total_amount,
          status: created.status,
        },
        requestId: actor.requestId,
      });

      return created;
    },

    async update(id, input, actor) {
      const db = requireDb(dbInput);
      const result = await db.transaction(async (tx) => {
        const [existing] = await tx.select().from(invoices).where(eq(invoices.id, id)).limit(1);
        if (!existing) {
          throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
        }
        if (existing.status === "Void" || existing.voidedAt) {
          throw new AppError(409, "INVOICE_VOIDED", "Voided invoices cannot be modified.");
        }

        const existingItems = await tx
          .select()
          .from(invoiceItems)
          .where(eq(invoiceItems.invoiceId, id))
          .orderBy(asc(invoiceItems.sortOrder));

        const [paymentSum] = await tx
          .select({ totalPaid: sql<string>`COALESCE(SUM(${payments.amount}), 0)` })
          .from(payments)
          .where(and(eq(payments.invoiceId, id), eq(payments.status, "RECORDED")));

        const recordedPaymentsPaise = toPaise(Number(paymentSum?.totalPaid ?? 0));

        const gstEnabled = await getGstSetting(tx);
        const itemsForCalc = input.items
          ? input.items
          : existingItems.map((it) => ({
              service_name: it.serviceName,
              description: it.description,
              quantity: Number(it.quantity ?? 1),
              rate: Number(it.rate ?? 0),
              sort_order: it.sortOrder ?? 0,
            }));

        const effectiveAdvance =
          recordedPaymentsPaise > 0
            ? fromPaise(recordedPaymentsPaise)
            : input.advance_payment !== undefined
              ? input.advance_payment
              : Number(existing.advancePayment ?? 0);

        const calc = calculateInvoiceTotals({
          items: itemsForCalc,
          discount: input.discount !== undefined ? input.discount : Number(existing.discount ?? 0),
          gstEnabled,
          taxRate: input.tax_rate !== undefined ? input.tax_rate : Number(existing.taxRate ?? 0),
          advancePayment: effectiveAdvance,
          requestedStatus: input.status ?? existing.status ?? "Pending",
        });

        const now = new Date().toISOString();
        const updatedRows = await tx
          .update(invoices)
          .set({
            invoiceNumber: input.invoice_number ?? existing.invoiceNumber,
            invoiceDate: input.invoice_date ?? existing.invoiceDate,
            dueDate: input.due_date !== undefined ? input.due_date : existing.dueDate,
            paymentDate: input.payment_date !== undefined ? input.payment_date : existing.paymentDate,
            status: calc.status,
            invoiceType: input.invoice_type ?? existing.invoiceType,
            clientId: input.client_id !== undefined ? input.client_id : existing.clientId,
            clientName: input.client_name ?? existing.clientName,
            clientCompany: input.client_company !== undefined ? input.client_company : existing.clientCompany,
            clientEmail: input.client_email !== undefined ? input.client_email : existing.clientEmail,
            clientPhone: input.client_phone !== undefined ? input.client_phone : existing.clientPhone,
            clientAddress: input.client_address !== undefined ? input.client_address : existing.clientAddress,
            projectName: input.project_name !== undefined ? input.project_name : existing.projectName,
            referenceNumber: input.reference_number !== undefined ? input.reference_number : existing.referenceNumber,
            currency: input.currency ?? existing.currency,
            subtotal: calc.formatted.subtotal,
            discount: calc.formatted.discount,
            taxType: input.tax_type ?? existing.taxType,
            taxRate: calc.formatted.taxRate,
            taxAmount: calc.formatted.taxAmount,
            totalAmount: calc.formatted.totalAmount,
            advancePayment: calc.formatted.advancePayment,
            balanceDue: calc.formatted.balanceDue,
            notes: input.notes !== undefined ? input.notes : existing.notes,
            terms: input.terms !== undefined ? input.terms : existing.terms,
            updatedBy: actor.actorId,
            updatedAt: now,
          })
          .where(eq(invoices.id, id))
          .returning();
        const updated = firstRowOrThrow(updatedRows, "Failed to update invoice.");

        let finalItems = existingItems;
        if (input.items) {
          await tx.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id));
          finalItems = await tx
            .insert(invoiceItems)
            .values(
              calc.items.map((item, idx) => ({
                invoiceId: id,
                serviceName: item.service_name,
                description: item.description ?? null,
                quantity: item.quantityFormatted,
                rate: item.rateFormatted,
                amount: item.amountFormatted,
                sortOrder: idx,
              }))
            )
            .returning();
        }

        return {
          before: { total_amount: Number(existing.totalAmount ?? 0), status: existing.status },
          dto: mapInvoiceRow(updated, finalItems),
        };
      });

      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "INVOICE_UPDATED",
        target: { type: "invoice", id: result.dto.id },
        before: result.before,
        after: { total_amount: result.dto.total_amount, status: result.dto.status },
        requestId: actor.requestId,
      });

      return result.dto;
    },

    async voidInvoice(id, input, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
      if (!existing) {
        throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
      }
      if (existing.status === "Void" || existing.voidedAt) {
        throw new AppError(409, "INVOICE_ALREADY_VOID", "Invoice is already voided.");
      }

      const now = new Date().toISOString();
      const updatedRows = await db
        .update(invoices)
        .set({
          status: "Void",
          balanceDue: "0.00",
          voidedAt: now,
          voidReason: input.reason,
          updatedBy: actor.actorId,
          updatedAt: now,
        })
        .where(eq(invoices.id, id))
        .returning();

      const items = await db
        .select()
        .from(invoiceItems)
        .where(eq(invoiceItems.invoiceId, id))
        .orderBy(asc(invoiceItems.sortOrder));

      const dto = mapInvoiceRow(firstRowOrThrow(updatedRows, "Failed to void invoice."), items);
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "INVOICE_VOIDED",
        target: { type: "invoice", id: dto.id },
        before: { status: existing.status },
        after: { status: "Void", void_reason: input.reason },
        requestId: actor.requestId,
      });

      return dto;
    },

    async archive(id, actor) {
      const db = requireDb(dbInput);
      const [existing] = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
      if (!existing) {
        throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
      }

      const [paymentCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(payments)
        .where(eq(payments.invoiceId, id));

      if ((paymentCount?.count ?? 0) > 0 || existing.status === "Paid") {
        throw new AppError(
          409,
          "CANNOT_ARCHIVE_PAID_INVOICE",
          "Paid or payment-linked invoices cannot be archived; void the invoice instead."
        );
      }

      const now = new Date().toISOString();
      const updatedRows = await db
        .update(invoices)
        .set({
          isDeleted: true,
          deletedAt: now,
          deletedBy: actor.actorId,
          updatedBy: actor.actorId,
          updatedAt: now,
        })
        .where(eq(invoices.id, id))
        .returning();

      const dto = mapInvoiceRow(firstRowOrThrow(updatedRows, "Failed to archive invoice."), []);
      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "INVOICE_ARCHIVED",
        target: { type: "invoice", id: dto.id },
        before: { status: existing.status, is_deleted: Boolean(existing.isDeleted) },
        after: { is_deleted: true, deleted_at: dto.deleted_at },
        requestId: actor.requestId,
      });

      return dto;
    },
  };
}
