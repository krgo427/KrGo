import { and, desc, eq, sql } from "drizzle-orm";
import type { AuditLogFn } from "../../audit/auditService.js";
import type { DbInstance } from "../../db/index.js";
import { payments } from "../../db/schema/billing.js";
import { invoices } from "../../db/schema/production.js";
import { AppError } from "../../middleware/errorHandler.js";
import { firstRowOrThrow, requireDb, type RequestActor } from "../common.js";
import { formatPaise, toPaise } from "../invoices/calculator.js";
import type { PaymentCreateInput, PaymentDto } from "./schema.js";

function mapPaymentRow(row: typeof payments.$inferSelect): PaymentDto {
  return {
    id: row.id,
    invoice_id: row.invoiceId,
    amount: Number(row.amount),
    currency: row.currency,
    payment_method: row.paymentMethod,
    reference: row.reference ?? null,
    status: row.status,
    paid_at: row.paidAt,
    notes: row.notes ?? null,
    created_by: row.createdBy ?? null,
    created_at: row.createdAt,
  };
}

export interface PaymentsService {
  listByInvoice(invoiceId: string): Promise<PaymentDto[]>;
  recordPayment(
    invoiceId: string,
    input: PaymentCreateInput,
    actor: RequestActor
  ): Promise<{
    payment: PaymentDto;
    invoiceSummary: {
      id: string;
      status: string;
      total_amount: number;
      advance_payment: number;
      balance_due: number;
    };
  }>;
}

export function createPaymentsService(
  dbInput: DbInstance | null,
  auditLog: AuditLogFn
): PaymentsService {
  return {
    async listByInvoice(invoiceId) {
      const db = requireDb(dbInput);
      const [inv] = await db
        .select({ id: invoices.id })
        .from(invoices)
        .where(eq(invoices.id, invoiceId))
        .limit(1);
      if (!inv) {
        throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
      }

      const rows = await db
        .select()
        .from(payments)
        .where(eq(payments.invoiceId, invoiceId))
        .orderBy(desc(payments.paidAt));

      return rows.map(mapPaymentRow);
    },

    async recordPayment(invoiceId, input, actor) {
      const db = requireDb(dbInput);
      const result = await db.transaction(async (tx) => {
        const [inv] = await tx
          .select()
          .from(invoices)
          .where(eq(invoices.id, invoiceId))
          .limit(1);
        if (!inv || inv.isDeleted || inv.deletedAt) {
          throw new AppError(404, "INVOICE_NOT_FOUND", "Invoice not found.");
        }
        if (inv.status === "Void" || inv.voidedAt) {
          throw new AppError(409, "INVOICE_VOIDED", "Cannot record payment against a voided invoice.");
        }

        const totalPaise = toPaise(Number(inv.totalAmount ?? 0));
        const [paidRow] = await tx
          .select({ sum: sql<string>`COALESCE(SUM(${payments.amount}), 0)` })
          .from(payments)
          .where(and(eq(payments.invoiceId, invoiceId), eq(payments.status, "RECORDED")));

        const alreadyPaidPaise = toPaise(Number(paidRow?.sum ?? 0));
        const paymentPaise = toPaise(input.amount);
        const remainingPaise = Math.max(0, totalPaise - alreadyPaidPaise);

        if (paymentPaise > remainingPaise) {
          throw new AppError(
            400,
            "PAYMENT_EXCEEDS_BALANCE",
            `Payment amount (${formatPaise(paymentPaise)}) exceeds remaining balance (${formatPaise(remainingPaise)}).`
          );
        }

        const now = new Date().toISOString();
        const insertedRows = await tx
          .insert(payments)
          .values({
            invoiceId,
            amount: formatPaise(paymentPaise),
            currency: inv.currency ?? "INR",
            paymentMethod: input.payment_method,
            reference: input.reference ?? null,
            status: "RECORDED",
            paidAt: input.paid_at ?? now,
            notes: input.notes ?? null,
            createdBy: actor.actorId,
          })
          .returning();

        const insertedPayment = firstRowOrThrow(insertedRows, "Failed to insert payment.");

        const newTotalPaidPaise = alreadyPaidPaise + paymentPaise;
        const newBalancePaise = Math.max(0, totalPaise - newTotalPaidPaise);
        const nextStatus = newBalancePaise === 0 ? "Paid" : "Partial";

        await tx
          .update(invoices)
          .set({
            advancePayment: formatPaise(newTotalPaidPaise),
            balanceDue: formatPaise(newBalancePaise),
            status: nextStatus,
            paymentDate: (input.paid_at ?? now).slice(0, 10),
            updatedBy: actor.actorId,
            updatedAt: now,
          })
          .where(eq(invoices.id, invoiceId));

        return {
          payment: mapPaymentRow(insertedPayment),
          invoiceSummary: {
            id: inv.id,
            status: nextStatus,
            total_amount: Number(formatPaise(totalPaise)),
            advance_payment: Number(formatPaise(newTotalPaidPaise)),
            balance_due: Number(formatPaise(newBalancePaise)),
          },
        };
      });

      await auditLog({
        actor: { type: "user", id: actor.actorId },
        action: "PAYMENT_RECORDED",
        target: { type: "payment", id: result.payment.id },
        after: {
          invoice_id: invoiceId,
          amount: result.payment.amount,
          invoice_status: result.invoiceSummary.status,
          balance_due: result.invoiceSummary.balance_due,
        },
        requestId: actor.requestId,
      });

      return result;
    },
  };
}
