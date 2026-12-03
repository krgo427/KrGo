import { sql } from "drizzle-orm";
import { numeric, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { invoices } from "./production.js";

export const payments = pgTable("payments", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "restrict" }),
  amount: numeric({ precision: 12, scale: 2 }).notNull(),
  currency: varchar({ length: 10 }).default("INR").notNull(),
  paymentMethod: varchar("payment_method", { length: 50 }).default("Bank Transfer").notNull(),
  reference: varchar({ length: 255 }),
  status: varchar({ length: 40 }).default("RECORDED").notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
  notes: text(),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
});
