-- Explicit minimum table privileges for Supabase Data API roles
-- Required on Supabase projects created after automatic default table grants were removed.

-- Lock out unauthenticated (anon) role completely on private tables
REVOKE ALL ON public.staff, public.tasks, public.activity_logs FROM anon;

-- Minimum table privileges for signed-in users (row/role access strictly enforced by RLS)
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, UPDATE ON public.staff TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.tasks TO authenticated;
GRANT SELECT ON public.activity_logs TO authenticated;

-- Backend/admin privileges for service_role (used by seed script and Edge Functions)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT USAGE ON SCHEMA public TO service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff, public.tasks TO service_role;
    GRANT SELECT ON public.activity_logs TO service_role;
  END IF;
END $$;
