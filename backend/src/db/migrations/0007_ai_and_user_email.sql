-- KrGo 2.0 Migration 0007: Per-User Encrypted Sender Email Settings + Lightweight RAG Knowledge Base
-- Additive DDL only; includes RLS deny_all policies for Supabase anon/authenticated browser roles.

CREATE TABLE IF NOT EXISTS public.user_email_settings (
  user_id text PRIMARY KEY REFERENCES public."user"(id) ON DELETE CASCADE,
  sender_name varchar(150),
  sender_email varchar(255) NOT NULL,
  smtp_host varchar(255) DEFAULT 'smtp.gmail.com' NOT NULL,
  smtp_port integer DEFAULT 587 NOT NULL,
  smtp_secure boolean DEFAULT false NOT NULL,
  smtp_pass_encrypted text NOT NULL,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.ai_knowledge_docs (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  title varchar(200) NOT NULL,
  category varchar(80) DEFAULT 'services' NOT NULL,
  content text NOT NULL,
  is_active boolean DEFAULT true NOT NULL,
  created_by text REFERENCES public."user"(id) ON DELETE SET NULL,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS ai_knowledge_docs_active_idx
  ON public.ai_knowledge_docs (is_active, category);

ALTER TABLE public.user_email_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "krgo_deny_all_user_email_settings" ON public.user_email_settings;
CREATE POLICY "krgo_deny_all_user_email_settings"
  ON public.user_email_settings FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

ALTER TABLE public.ai_knowledge_docs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "krgo_deny_all_ai_knowledge_docs" ON public.ai_knowledge_docs;
CREATE POLICY "krgo_deny_all_ai_knowledge_docs"
  ON public.ai_knowledge_docs FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
