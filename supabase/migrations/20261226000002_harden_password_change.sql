-- Prevent authenticated users from bypassing mandatory password change via direct RPC call.
-- Password updates and clearing must_change_password are executed server-side via the change-password Edge Function.
REVOKE ALL ON FUNCTION public.complete_password_change() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.complete_password_change() TO service_role;
  END IF;
END $$;
