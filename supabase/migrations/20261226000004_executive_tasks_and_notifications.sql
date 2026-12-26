-- Phase 6: Executive task assignment permissions, Office Head non-executive guard,
-- and real-time executive review notifications.

-- 1. Helper function to check whether a staff member is non-executive (OFFICE_HEAD or STAFF)
CREATE OR REPLACE FUNCTION public.is_non_executive_staff(p_staff_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff
    WHERE id = p_staff_id
      AND role IN ('OFFICE_HEAD', 'STAFF')
  );
$$;

REVOKE ALL ON FUNCTION public.is_non_executive_staff(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_non_executive_staff(uuid) TO authenticated;

-- 2. Update tasks RLS policies:
--    - OFFICE_HEAD can insert/update/soft-delete tasks ONLY for non-executive assignees (OFFICE_HEAD, STAFF)
--    - EXECUTIVE can insert/update/soft-delete tasks for anyone (all active staff including EXECUTIVE)
DROP POLICY IF EXISTS tasks_insert_office_head ON public.tasks;
CREATE POLICY tasks_insert_office_head
  ON public.tasks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
    AND public.is_non_executive_staff(assignee_id)
  );

DROP POLICY IF EXISTS tasks_update_office_head ON public.tasks;
CREATE POLICY tasks_update_office_head
  ON public.tasks
  FOR UPDATE
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
    AND public.is_non_executive_staff(assignee_id)
  )
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
    AND public.is_non_executive_staff(assignee_id)
  );

DROP POLICY IF EXISTS tasks_insert_executive ON public.tasks;
CREATE POLICY tasks_insert_executive
  ON public.tasks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() = 'EXECUTIVE'
  );

DROP POLICY IF EXISTS tasks_update_executive ON public.tasks;
CREATE POLICY tasks_update_executive
  ON public.tasks
  FOR UPDATE
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() = 'EXECUTIVE'
  )
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() = 'EXECUTIVE'
  );

-- 3. Notification trigger enum and table
DO $$ BEGIN
  CREATE TYPE public.notification_trigger_type AS ENUM (
    'MANUAL_REVIEW',
    'STATUS_DONE',
    'STATUS_BLOCKED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.task_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  trigger_type public.notification_trigger_type NOT NULL,
  message text,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_task_notifications_recipient_unread
  ON public.task_notifications(recipient_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_task_notifications_task_id
  ON public.task_notifications(task_id);

CREATE INDEX IF NOT EXISTS idx_task_notifications_sender_id
  ON public.task_notifications(sender_id);

-- 4. Database trigger: automatically notify active executives when a task is created or changed to DONE / BLOCKED
CREATE OR REPLACE FUNCTION public.notify_executives_on_task_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_sender_id uuid;
  v_trigger_type public.notification_trigger_type;
  v_message text;
BEGIN
  IF NEW.is_deleted = true THEN
    RETURN NEW;
  END IF;

  IF NEW.status NOT IN ('DONE', 'BLOCKED') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;

  SELECT id INTO v_sender_id
  FROM public.staff
  WHERE auth_user_id = auth.uid()
  LIMIT 1;

  IF NEW.status = 'DONE' THEN
    v_trigger_type := 'STATUS_DONE';
    v_message := 'งานเสร็จสิ้นแล้ว: ' || NEW.title;
  ELSE
    v_trigger_type := 'STATUS_BLOCKED';
    v_message := 'งานติดปัญหา: ' || NEW.title;
  END IF;

  IF NEW.note IS NOT NULL AND btrim(NEW.note) <> '' THEN
    v_message := v_message || ' (' || left(btrim(NEW.note), 200) || ')';
  END IF;

  INSERT INTO public.task_notifications (
    task_id,
    recipient_id,
    sender_id,
    trigger_type,
    message
  )
  SELECT
    NEW.id,
    s.id,
    COALESCE(v_sender_id, NEW.assignee_id),
    v_trigger_type,
    v_message
  FROM public.staff s
  WHERE s.role = 'EXECUTIVE'
    AND s.is_active = true
    AND (v_sender_id IS NULL OR s.id <> v_sender_id);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_notify_executives ON public.tasks;
CREATE TRIGGER trg_tasks_notify_executives
  AFTER INSERT OR UPDATE OF status ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_executives_on_task_status();

-- 5. Enable RLS and explicit least-privilege table grants
ALTER TABLE public.task_notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.task_notifications FROM anon;
REVOKE ALL ON public.task_notifications FROM authenticated;

GRANT SELECT, INSERT ON public.task_notifications TO authenticated;
GRANT UPDATE (is_read, read_at) ON public.task_notifications TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_notifications TO service_role;
  END IF;
END $$;

-- 6. RLS policies for task_notifications
DROP POLICY IF EXISTS notifications_select_executive ON public.task_notifications;
CREATE POLICY notifications_select_executive
  ON public.task_notifications
  FOR SELECT
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() = 'EXECUTIVE'
    AND recipient_id = public.current_staff_id()
  );

DROP POLICY IF EXISTS notifications_update_executive ON public.task_notifications;
CREATE POLICY notifications_update_executive
  ON public.task_notifications
  FOR UPDATE
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() = 'EXECUTIVE'
    AND recipient_id = public.current_staff_id()
  )
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() = 'EXECUTIVE'
    AND recipient_id = public.current_staff_id()
  );

DROP POLICY IF EXISTS notifications_select_office_head ON public.task_notifications;
CREATE POLICY notifications_select_office_head
  ON public.task_notifications
  FOR SELECT
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
    AND sender_id = public.current_staff_id()
  );

DROP POLICY IF EXISTS notifications_insert_office_head ON public.task_notifications;
CREATE POLICY notifications_insert_office_head
  ON public.task_notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
    AND trigger_type = 'MANUAL_REVIEW'
    AND sender_id = public.current_staff_id()
    AND EXISTS (
      SELECT 1
      FROM public.staff r
      WHERE r.id = recipient_id
        AND r.role = 'EXECUTIVE'
        AND r.is_active = true
    )
    AND EXISTS (
      SELECT 1
      FROM public.tasks t
      WHERE t.id = task_id
        AND t.is_deleted = false
    )
  );

-- 7. Realtime publication setup
ALTER TABLE public.task_notifications REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.task_notifications;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
