-- KrGo 2.0 Migration 0004: Billing Audit/Linkage Columns + Payments Ledger
-- Additive only: preserves all existing rows in invoices, invoice_items, and billing_settings.

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS deleted_by text,
  ADD COLUMN IF NOT EXISTS voided_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS void_reason text,
  ADD COLUMN IF NOT EXISTS created_by text,
  ADD COLUMN IF NOT EXISTS updated_by text;
--> statement-breakpoint

UPDATE public.invoices
SET deleted_at = COALESCE(updated_at, created_at, timezone('utc'::text, now()))
WHERE is_deleted = true AND deleted_at IS NULL;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  amount numeric(12, 2) NOT NULL,
  currency varchar(10) DEFAULT 'INR' NOT NULL,
  payment_method varchar(50) DEFAULT 'Bank Transfer' NOT NULL,
  reference varchar(255),
  status varchar(40) DEFAULT 'RECORDED' NOT NULL,
  paid_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  notes text,
  created_by text,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_invoices_client_id ON public.invoices (client_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices (status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_invoices_deleted_at ON public.invoices (deleted_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_invoices_invoice_date ON public.invoices (invoice_date DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_invoices_created_at ON public.invoices (created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON public.invoice_items (invoice_id, sort_order);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON public.payments (invoice_id, paid_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments (status);
