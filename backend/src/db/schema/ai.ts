import { sql } from "drizzle-orm";
import { boolean, integer, jsonb, numeric, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { user } from "./auth.js";

export const aiRuns = pgTable("ai_runs", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  provider: varchar({ length: 80 }).notNull(),
  model: varchar({ length: 120 }).notNull(),
  task: varchar({ length: 120 }).notNull(),
  status: varchar({ length: 40 }).notNull(),
  latencyMs: integer("latency_ms"),
  inputTokensEstimate: integer("input_tokens_estimate"),
  outputTokensEstimate: integer("output_tokens_estimate"),
  costEstimate: numeric("cost_estimate", { precision: 12, scale: 6 }),
  requestId: varchar("request_id", { length: 120 }),
  actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
});

export const aiApprovalRequests = pgTable("ai_approval_requests", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  aiRunId: uuid("ai_run_id").references(() => aiRuns.id, { onDelete: "set null" }),
  requestedBy: text("requested_by"),
  toolName: varchar("tool_name", { length: 120 }).notNull(),
  actionSummary: varchar("action_summary", { length: 255 }).notNull(),
  targetType: varchar("target_type", { length: 80 }).notNull(),
  targetId: varchar("target_id", { length: 120 }),
  payloadPreview: jsonb("payload_preview"),
  status: varchar({ length: 40 }).default("PENDING").notNull(),
  reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
});

export const userEmailSettings = pgTable("user_email_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  senderName: varchar("sender_name", { length: 150 }),
  senderEmail: varchar("sender_email", { length: 255 }).notNull(),
  smtpHost: varchar("smtp_host", { length: 255 }).default("smtp.gmail.com").notNull(),
  smtpPort: integer("smtp_port").default(587).notNull(),
  smtpSecure: boolean("smtp_secure").default(false).notNull(),
  smtpPassEncrypted: text("smtp_pass_encrypted").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
});

export const aiKnowledgeDocs = pgTable("ai_knowledge_docs", {
  id: uuid().defaultRandom().primaryKey().notNull(),
  title: varchar({ length: 200 }).notNull(),
  category: varchar({ length: 80 }).default("services").notNull(),
  content: text().notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
    .default(sql`timezone('utc'::text, now())`)
    .notNull(),
});
