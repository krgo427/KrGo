-- KrGo 2.0 Migration 0005: RLS Lockdown Script (CUTOVER-READY — DO NOT APPLY UNTIL EXPRESS API IS LIVE & SEEDED)
-- Once the React frontend talks exclusively to the authenticated KrGo Express API (direct Postgres / service role)
-- and an owner user has been bootstrapped, execute this script in Supabase SQL Editor or migration runner
-- to revoke direct anonymous/authenticated Supabase client access across all tables.

DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY[
    'clients',
    'contact_requests',
    'leads',
    'businesses',
    'contacts',
    'activities',
    'follow_ups',
    'invoices',
    'invoice_items',
    'payments',
    'billing_settings',
    'audit_logs',
    'ai_runs',
    'ai_approval_requests',
    'user',
    'session',
    'account',
    'verification',
    'krgo_applied_migrations'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "krgo_deny_all_%s" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "krgo_deny_all_%s" ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);',
      tbl,
      tbl
    );
  END LOOP;
END $$;
