-- Reviewed Slice 2B Migration: Deterministic RBAC role column + Audit Logs table.
-- Does NOT modify any of the 6 existing business tables
-- (billing_settings, clients, contact_requests, invoice_items, invoices, leads).

ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "role" text DEFAULT 'viewer' NOT NULL;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "user" ADD CONSTRAINT "user_role_check" CHECK ("role" IN ('owner', 'admin', 'sales_ops', 'finance', 'viewer', 'service_agent'));
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_type" varchar(20) NOT NULL,
	"actor_id" text,
	"action" varchar(100) NOT NULL,
	"target_type" varchar(50) NOT NULL,
	"target_id" text,
	"before_json" jsonb,
	"after_json" jsonb,
	"request_id" varchar(64),
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	CONSTRAINT "audit_logs_actor_type_check" CHECK ("actor_type" IN ('user', 'system', 'ai'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_logs_actor_id_idx" ON "audit_logs" USING btree ("actor_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_logs_action_idx" ON "audit_logs" USING btree ("action");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_logs_created_at_idx" ON "audit_logs" USING btree ("created_at");
