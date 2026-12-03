-- KrGo 2.0 Migration 0003: Incremental CRM Foundation + Soft Delete Extensions
-- Additive only: preserves all existing rows in clients, contact_requests, and leads.

CREATE TABLE IF NOT EXISTS public.businesses (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  name varchar(255) NOT NULL,
  website varchar(255),
  industry varchar(120),
  city varchar(100),
  state varchar(100),
  gstin varchar(50),
  notes text,
  legacy_client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  deleted_at timestamp with time zone,
  deleted_by text,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS public.contacts (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  name varchar(255) NOT NULL,
  email varchar(255),
  phone varchar(50),
  role_title varchar(120),
  notes text,
  deleted_at timestamp with time zone,
  deleted_by text,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS deleted_by text,
  ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()),
  ADD COLUMN IF NOT EXISTS business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL;
--> statement-breakpoint

UPDATE public.clients
SET deleted_at = COALESCE(created_at, timezone('utc'::text, now()))
WHERE is_deleted = true AND deleted_at IS NULL;
--> statement-breakpoint

ALTER TABLE public.contact_requests
  ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS deleted_by text,
  ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()),
  ADD COLUMN IF NOT EXISTS converted_client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source varchar(80) DEFAULT 'website_contact',
  ADD COLUMN IF NOT EXISTS project_type varchar(120),
  ADD COLUMN IF NOT EXISTS call_date varchar(100),
  ADD COLUMN IF NOT EXISTS call_time varchar(100);
--> statement-breakpoint

UPDATE public.contact_requests
SET deleted_at = COALESCE(created_at, timezone('utc'::text, now()))
WHERE is_deleted = true AND deleted_at IS NULL;
--> statement-breakpoint

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS email varchar(255),
  ADD COLUMN IF NOT EXISTS message text,
  ADD COLUMN IF NOT EXISTS source varchar(80) DEFAULT 'website',
  ADD COLUMN IF NOT EXISTS status varchar(50) NOT NULL DEFAULT 'NEW',
  ADD COLUMN IF NOT EXISTS score integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS converted_client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_to text REFERENCES public."user"(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS metadata jsonb,
  ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS deleted_by text,
  ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS public.activities (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  lead_id integer REFERENCES public.leads(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  type varchar(50) NOT NULL,
  summary varchar(255) NOT NULL,
  details text,
  actor_id text REFERENCES public."user"(id) ON DELETE SET NULL,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS public.follow_ups (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  lead_id integer REFERENCES public.leads(id) ON DELETE CASCADE,
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  title varchar(255) NOT NULL,
  notes text,
  due_at timestamp with time zone NOT NULL,
  status varchar(40) DEFAULT 'PENDING' NOT NULL,
  assigned_to text REFERENCES public."user"(id) ON DELETE SET NULL,
  completed_at timestamp with time zone,
  reminded_at timestamp with time zone,
  created_by text,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_clients_deleted_at ON public.clients (deleted_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_clients_created_at ON public.clients (created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_clients_email ON public.clients (email);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_clients_phone ON public.clients (phone);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_contact_requests_deleted_at ON public.contact_requests (deleted_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_contact_requests_status ON public.contact_requests (status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_contact_requests_created_at ON public.contact_requests (created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_leads_status ON public.leads (status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_leads_deleted_at ON public.leads (deleted_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_leads_created_at ON public.leads (created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_leads_score ON public.leads (score DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_leads_phone ON public.leads (phone);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_leads_email ON public.leads (email);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_activities_lead_id ON public.activities (lead_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_activities_client_id ON public.activities (client_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_follow_ups_status_due ON public.follow_ups (status, due_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_follow_ups_lead_id ON public.follow_ups (lead_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_follow_ups_assigned_to ON public.follow_ups (assigned_to);
