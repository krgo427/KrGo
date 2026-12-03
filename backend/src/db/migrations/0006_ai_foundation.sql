-- KrGo 2.0 Migration 0006: AI Gateway Run Logging & Human Approval Foundation
-- Additive metadata layer for future AI tools; zero autonomous execution enabled.

CREATE TABLE IF NOT EXISTS public.ai_runs (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  provider varchar(80) NOT NULL,
  model varchar(120) NOT NULL,
  task varchar(120) NOT NULL,
  status varchar(40) NOT NULL,
  latency_ms integer,
  input_tokens_estimate integer,
  output_tokens_estimate integer,
  cost_estimate numeric(12, 6),
  request_id varchar(120),
  actor_id text REFERENCES public."user"(id) ON DELETE SET NULL,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS public.ai_approval_requests (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  ai_run_id uuid REFERENCES public.ai_runs(id) ON DELETE SET NULL,
  requested_by text,
  tool_name varchar(120) NOT NULL,
  action_summary varchar(255) NOT NULL,
  target_type varchar(80) NOT NULL,
  target_id varchar(120),
  payload_preview jsonb,
  status varchar(40) DEFAULT 'PENDING' NOT NULL,
  reviewed_by text REFERENCES public."user"(id) ON DELETE SET NULL,
  reviewed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_ai_runs_created_at ON public.ai_runs (created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_ai_runs_status ON public.ai_runs (status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_ai_approval_requests_status ON public.ai_approval_requests (status, created_at DESC);
