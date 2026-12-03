import { sql } from "drizzle-orm";
import { integer, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { clients, leads } from "./production.js";

export const businesses = pgTable("businesses", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  name: varchar({ length: 255 }).notNull(),
  website: varchar({ length: 255 }),
  industry: varchar({ length: 120 }),
  city: varchar({ length: 100 }),
  state: varchar({ length: 100 }),
  gstin: varchar({ length: 50 }),
  notes: text(),
  legacyClientId: uuid("legacy_client_id").references(() => clients.id, { onDelete: "set null" }),
  deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "string" }),
  deletedBy: text("deleted_by"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
});

export const contacts = pgTable("contacts", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  businessId: uuid("business_id").references(() => businesses.id, { onDelete: "set null" }),
  name: varchar({ length: 255 }).notNull(),
  email: varchar({ length: 255 }),
  phone: varchar({ length: 50 }),
  roleTitle: varchar("role_title", { length: 120 }),
  notes: text(),
  deletedAt: timestamp("deleted_at", { withTimezone: true, mode: "string" }),
  deletedBy: text("deleted_by"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
});

export const activities = pgTable("activities", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  leadId: integer("lead_id").references(() => leads.id, { onDelete: "cascade" }),
  clientId: uuid("client_id").references(() => clients.id, { onDelete: "set null" }),
  businessId: uuid("business_id").references(() => businesses.id, { onDelete: "set null" }),
  type: varchar({ length: 50 }).notNull(),
  summary: varchar({ length: 255 }).notNull(),
  details: text(),
  actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
});

export const followUps = pgTable("follow_ups", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  leadId: integer("lead_id").references(() => leads.id, { onDelete: "cascade" }),
  clientId: uuid("client_id").references(() => clients.id, { onDelete: "set null" }),
  title: varchar({ length: 255 }).notNull(),
  notes: text(),
  dueAt: timestamp("due_at", { withTimezone: true, mode: "string" }).notNull(),
  status: varchar({ length: 40 }).default("PENDING").notNull(),
  assignedTo: text("assigned_to").references(() => user.id, { onDelete: "set null" }),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "string" }),
  remindedAt: timestamp("reminded_at", { withTimezone: true, mode: "string" }),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
});
