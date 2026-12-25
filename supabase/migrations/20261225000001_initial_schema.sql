-- Initial schema for Office Task Tracking & Performance Reporting System
-- Dean's Office, Faculty of Education, Thepsatri Rajabhat University

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. Custom Types
DO $$ BEGIN
  CREATE TYPE public.staff_role AS ENUM ('EXECUTIVE', 'OFFICE_HEAD', 'STAFF');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.task_status AS ENUM ('PENDING', 'IN_PROGRESS', 'BLOCKED', 'DONE');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 3. Tables
CREATE TABLE public.staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  position text NOT NULL,
  position_level text,
  unit text NOT NULL,
  email text NOT NULL UNIQUE,
  role public.staff_role NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  must_change_password boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  assignee_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  assigner_id uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  due_date date NOT NULL,
  progress integer NOT NULL DEFAULT 0,
  status public.task_status NOT NULL DEFAULT 'PENDING',
  note text,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tasks_progress_range_chk CHECK (progress BETWEEN 0 AND 100),
  CONSTRAINT tasks_done_progress_chk CHECK (
    (status = 'DONE' AND progress = 100)
    OR (status <> 'DONE' AND progress < 100)
  )
);

CREATE TABLE public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Indexes
CREATE INDEX idx_staff_auth_user_id ON public.staff(auth_user_id);
CREATE INDEX idx_staff_active_sort ON public.staff(is_active, sort_order, full_name);
CREATE INDEX idx_tasks_assignee_active ON public.tasks(assignee_id) WHERE is_deleted = false;
CREATE INDEX idx_tasks_due_date_active ON public.tasks(due_date) WHERE is_deleted = false;
CREATE INDEX idx_tasks_status_active ON public.tasks(status) WHERE is_deleted = false;
CREATE INDEX idx_activity_logs_created_at ON public.activity_logs(created_at DESC);
CREATE INDEX idx_activity_logs_entity ON public.activity_logs(entity_type, entity_id);

-- 5. Security Helper Functions (SECURITY DEFINER with explicit search_path)
CREATE OR REPLACE FUNCTION public.current_staff_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT id
  FROM public.staff
  WHERE auth_user_id = auth.uid()
    AND is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS public.staff_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT role
  FROM public.staff
  WHERE auth_user_id = auth.uid()
    AND is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff
    WHERE auth_user_id = auth.uid()
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_password_changed()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff
    WHERE auth_user_id = auth.uid()
      AND is_active = true
      AND must_change_password = false
  );
$$;

-- 6. Triggers
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.log_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor_id uuid;
  v_action text;
  v_entity_id uuid;
  v_old_data jsonb;
  v_new_data jsonb;
BEGIN
  SELECT id INTO v_actor_id
  FROM public.staff
  WHERE auth_user_id = auth.uid()
  LIMIT 1;

  IF TG_OP = 'INSERT' THEN
    v_action := 'INSERT';
    v_entity_id := NEW.id;
    v_old_data := NULL;
    v_new_data := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN
    v_entity_id := NEW.id;
    v_old_data := to_jsonb(OLD);
    v_new_data := to_jsonb(NEW);
    IF TG_TABLE_NAME = 'tasks'
      AND COALESCE((v_old_data->>'is_deleted')::boolean, false) = false
      AND COALESCE((v_new_data->>'is_deleted')::boolean, false) = true THEN
      v_action := 'SOFT_DELETE';
    ELSIF TG_TABLE_NAME = 'staff'
      AND COALESCE((v_old_data->>'is_active')::boolean, true) = true
      AND COALESCE((v_new_data->>'is_active')::boolean, true) = false THEN
      v_action := 'DEACTIVATE';
    ELSE
      v_action := 'UPDATE';
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'DELETE';
    v_entity_id := OLD.id;
    v_old_data := to_jsonb(OLD);
    v_new_data := NULL;
  END IF;

  INSERT INTO public.activity_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    old_data,
    new_data
  ) VALUES (
    v_actor_id,
    v_action,
    TG_TABLE_NAME,
    v_entity_id,
    v_old_data,
    v_new_data
  );

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_staff_activity_log
  AFTER INSERT OR UPDATE OR DELETE ON public.staff
  FOR EACH ROW
  EXECUTE FUNCTION public.log_activity();

CREATE TRIGGER trg_tasks_activity_log
  AFTER INSERT OR UPDATE OR DELETE ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.log_activity();

-- 7. RPC Functions
CREATE OR REPLACE FUNCTION public.update_my_task(
  p_task_id uuid,
  p_progress integer,
  p_status public.task_status,
  p_note text DEFAULT NULL
)
RETURNS public.tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_staff_id uuid;
  v_role public.staff_role;
  v_updated public.tasks;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT id, role INTO v_staff_id, v_role
  FROM public.staff
  WHERE auth_user_id = auth.uid()
    AND is_active = true
    AND must_change_password = false
  LIMIT 1;

  IF v_staff_id IS NULL THEN
    RAISE EXCEPTION 'Active staff with completed password setup required' USING ERRCODE = '42501';
  END IF;

  IF v_role NOT IN ('STAFF', 'OFFICE_HEAD') THEN
    RAISE EXCEPTION 'Role is not permitted to update tasks' USING ERRCODE = '42501';
  END IF;

  UPDATE public.tasks
  SET
    progress = p_progress,
    status = p_status,
    note = p_note
  WHERE id = p_task_id
    AND assignee_id = v_staff_id
    AND is_deleted = false
  RETURNING * INTO v_updated;

  IF v_updated.id IS NULL THEN
    RAISE EXCEPTION 'Task not found or not assigned to current user' USING ERRCODE = '42501';
  END IF;

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_password_change()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_staff_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.staff
  SET must_change_password = false
  WHERE auth_user_id = auth.uid()
    AND is_active = true
  RETURNING id INTO v_staff_id;

  IF v_staff_id IS NULL THEN
    RAISE EXCEPTION 'Active staff record not found' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- 8. Row Level Security (RLS)
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Revoke direct write access to activity_logs from API roles
REVOKE INSERT, UPDATE, DELETE ON public.activity_logs FROM anon, authenticated;
REVOKE INSERT, DELETE ON public.staff FROM anon, authenticated;
REVOKE DELETE ON public.tasks FROM anon, authenticated;

-- staff policies
CREATE POLICY staff_select_own
  ON public.staff
  FOR SELECT
  TO authenticated
  USING (
    auth_user_id = auth.uid()
    AND is_active = true
  );

CREATE POLICY staff_select_privileged
  ON public.staff
  FOR SELECT
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() IN ('EXECUTIVE', 'OFFICE_HEAD')
  );

CREATE POLICY staff_update_office_head
  ON public.staff
  FOR UPDATE
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
  )
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
  );

-- tasks policies (STAFF has NO direct UPDATE policy; must use update_my_task RPC)
CREATE POLICY tasks_select_privileged
  ON public.tasks
  FOR SELECT
  TO authenticated
  USING (
    is_deleted = false
    AND public.is_password_changed()
    AND public.current_staff_role() IN ('EXECUTIVE', 'OFFICE_HEAD')
  );

CREATE POLICY tasks_select_own
  ON public.tasks
  FOR SELECT
  TO authenticated
  USING (
    is_deleted = false
    AND public.is_password_changed()
    AND public.current_staff_role() = 'STAFF'
    AND assignee_id = public.current_staff_id()
  );

CREATE POLICY tasks_insert_office_head
  ON public.tasks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
  );

CREATE POLICY tasks_update_office_head
  ON public.tasks
  FOR UPDATE
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
  )
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
  );

-- activity_logs policies (SELECT only for active OFFICE_HEAD; writes only via triggers)
CREATE POLICY activity_logs_select_office_head
  ON public.activity_logs
  FOR SELECT
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
  );

-- Grant execute on RPCs to authenticated users
REVOKE ALL ON FUNCTION public.update_my_task(uuid, integer, public.task_status, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_my_task(uuid, integer, public.task_status, text) TO authenticated;

REVOKE ALL ON FUNCTION public.complete_password_change() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_password_change() TO authenticated;

-- 9. Realtime publication (safe if supabase_realtime exists)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
