import {
  pgTable,
  serial,
  varchar,
  text,
  timestamp,
  uuid,
  boolean,
  foreignKey,
  numeric,
  integer,
  unique,
  date,
  jsonb,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * Baseline + additive KrGo 2.0 columns for the 6 existing production tables in Supabase `public`.
 */

export const leads = pgTable("leads", {
  id: serial().primaryKey().notNull(),
  name: varchar({ length: 255 }).notNull(),
  phone: varchar({ length: 50 }).notNull(),
  email: varchar({ length: 255 }),
  message: text(),
  websiteType: varchar("website_type", { length: 255 }),
  timeSlot: varchar("time_slot", { length: 255 }),
  dateLabel: text("date_label"),
  timestamp: varchar({ length: 255 }),
  source: varchar({ length: 80 }).default("website"),
  status: varchar({ length: 50 }).default("NEW").notNull(),
  score: integer().default(0).notNull(),
  notes: text(),
  businessId: uuid("business_id"),
  contactId: uuid("contact_id"),
  convertedClientId: uuid("converted_client_id"),
  assignedTo: text("assigned_to"),
  metadata: jsonb(),
  deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "string" }),
  deletedBy: text("deleted_by"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).default(
    sql`CURRENT_TIMESTAMP`
  ),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
});

export const clients = pgTable("clients", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  name: varchar({ length: 255 }).notNull(),
  company: varchar({ length: 255 }),
  email: varchar({ length: 255 }),
  phone: varchar({ length: 255 }),
  address: text(),
  city: varchar({ length: 100 }),
  state: varchar({ length: 100 }),
  pincode: varchar({ length: 20 }),
  gstin: varchar({ length: 50 }),
  notes: text(),
  isDeleted: boolean("is_deleted").default(false),
  deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "string" }),
  deletedBy: text("deleted_by"),
  businessId: uuid("business_id"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).default(
    sql`timezone('utc'::text, now())`
  ),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" }).default(
    sql`timezone('utc'::text, now())`
  ),
  clientType: varchar("client_type", { length: 50 }),
});

export const contactRequests = pgTable("contact_requests", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  name: varchar({ length: 255 }).notNull(),
  email: varchar({ length: 255 }).notNull(),
  phone: varchar({ length: 255 }),
  message: text(),
  status: varchar({ length: 50 }).default("unread"),
  isDeleted: boolean("is_deleted").default(false),
  deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "string" }),
  deletedBy: text("deleted_by"),
  convertedClientId: uuid("converted_client_id"),
  source: varchar({ length: 80 }).default("website_contact"),
  projectType: varchar("project_type", { length: 120 }),
  callDate: varchar("call_date", { length: 100 }),
  callTime: varchar("call_time", { length: 100 }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).default(
    sql`timezone('utc'::text, now())`
  ),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" }).default(
    sql`timezone('utc'::text, now())`
  ),
});

export const invoices = pgTable(
  "invoices",
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    invoiceNumber: varchar("invoice_number", { length: 255 }).notNull(),
    invoiceDate: date("invoice_date").notNull(),
    dueDate: date("due_date"),
    status: varchar({ length: 50 }).default("Pending"),
    clientName: varchar("client_name", { length: 255 }),
    clientCompany: varchar("client_company", { length: 255 }),
    clientEmail: varchar("client_email", { length: 255 }),
    clientPhone: varchar("client_phone", { length: 255 }),
    clientAddress: text("client_address"),
    projectName: varchar("project_name", { length: 255 }),
    referenceNumber: varchar("reference_number", { length: 255 }),
    currency: varchar({ length: 10 }).default("INR"),
    subtotal: numeric({ precision: 12, scale: 2 }).default("0"),
    discount: numeric({ precision: 12, scale: 2 }).default("0"),
    totalAmount: numeric("total_amount", { precision: 12, scale: 2 }).default("0"),
    advancePayment: numeric("advance_payment", { precision: 12, scale: 2 }).default("0"),
    balanceDue: numeric("balance_due", { precision: 12, scale: 2 }).default("0"),
    taxType: varchar("tax_type", { length: 50 }),
    taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).default("0"),
    taxAmount: numeric("tax_amount", { precision: 12, scale: 2 }).default("0"),
    notes: text(),
    terms: text(),
    isDeleted: boolean("is_deleted").default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" }).default(
      sql`timezone('utc'::text, now())`
    ),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" }).default(
      sql`timezone('utc'::text, now())`
    ),
    invoiceType: varchar("invoice_type", { length: 50 }).default("Standard"),
    paymentDate: date("payment_date"),
    clientId: uuid("client_id"),
    deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "string" }),
    deletedBy: text("deleted_by"),
    voidedAt: timestamp("voided_at", { withTimezone: true, mode: "string" }),
    voidReason: text("void_reason"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [unique("invoices_invoice_number_key").on(table.invoiceNumber)]
);

export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    invoiceId: uuid("invoice_id"),
    serviceName: varchar("service_name", { length: 255 }).notNull(),
    description: text(),
    quantity: numeric({ precision: 10, scale: 2 }).default("1"),
    rate: numeric({ precision: 12, scale: 2 }).default("0"),
    amount: numeric({ precision: 12, scale: 2 }).default("0"),
    sortOrder: integer("sort_order").default(0),
  },
  (table) => [
    foreignKey({
      columns: [table.invoiceId],
      foreignColumns: [invoices.id],
      name: "invoice_items_invoice_id_fkey",
    }).onDelete("cascade"),
  ]
);

export const billingSettings = pgTable("billing_settings", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  businessName: varchar("business_name", { length: 255 }).default("KrGo Technology Solutions"),
  businessAddress: text("business_address"),
  businessEmail: varchar("business_email", { length: 255 }),
  businessPhone: varchar("business_phone", { length: 255 }),
  businessWebsite: varchar("business_website", { length: 255 }).default("https://krgo.vercel.app/"),
  invoicePrefix: varchar("invoice_prefix", { length: 50 }).default("KRGO-INV-2026-"),
  defaultCurrency: varchar("default_currency", { length: 10 }).default("INR"),
  defaultNotes: text("default_notes").default("Thank you for choosing KrGo Technology Solutions."),
  defaultTerms: text("default_terms").default(
    "Payment is due by the stated due date. Services are provided according to the agreed scope of work."
  ),
  bankName: varchar("bank_name", { length: 255 }),
  accountHolder: varchar("account_holder", { length: 255 }),
  accountNumber: varchar("account_number", { length: 255 }),
  ifscCode: varchar("ifsc_code", { length: 255 }),
  upiId: varchar("upi_id", { length: 255 }),
  gstEnabled: boolean("gst_enabled").default(false),
  gstin: varchar({ length: 50 }),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" }).default(
    sql`timezone('utc'::text, now())`
  ),
});
