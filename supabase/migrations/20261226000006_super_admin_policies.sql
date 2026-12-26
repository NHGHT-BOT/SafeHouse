-- Phase 7: SUPER_ADMIN RLS policies and OFFICE_HEAD privilege-escalation protection.

-- 1. staff table policies
DROP POLICY IF EXISTS staff_select_privileged ON public.staff;
CREATE POLICY staff_select_privileged
  ON public.staff
  FOR SELECT
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() IN ('SUPER_ADMIN', 'EXECUTIVE', 'OFFICE_HEAD')
  );

-- OFFICE_HEAD cannot edit SUPER_ADMIN rows or escalate any row to SUPER_ADMIN
DROP POLICY IF EXISTS staff_update_office_head ON public.staff;
CREATE POLICY staff_update_office_head
  ON public.staff
  FOR UPDATE
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
    AND role <> 'SUPER_ADMIN'
  )
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() = 'OFFICE_HEAD'
    AND role <> 'SUPER_ADMIN'
  );

-- SUPER_ADMIN can update any staff row across all roles
DROP POLICY IF EXISTS staff_update_super_admin ON public.staff;
CREATE POLICY staff_update_super_admin
  ON public.staff
  FOR UPDATE
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() = 'SUPER_ADMIN'
  )
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() = 'SUPER_ADMIN'
  );

-- 2. tasks table policies
DROP POLICY IF EXISTS tasks_select_privileged ON public.tasks;
CREATE POLICY tasks_select_privileged
  ON public.tasks
  FOR SELECT
  TO authenticated
  USING (
    is_deleted = false
    AND public.is_password_changed()
    AND public.current_staff_role() IN ('SUPER_ADMIN', 'EXECUTIVE', 'OFFICE_HEAD')
  );

DROP POLICY IF EXISTS tasks_insert_executive ON public.tasks;
CREATE POLICY tasks_insert_executive
  ON public.tasks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() IN ('SUPER_ADMIN', 'EXECUTIVE')
  );

DROP POLICY IF EXISTS tasks_update_executive ON public.tasks;
CREATE POLICY tasks_update_executive
  ON public.tasks
  FOR UPDATE
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() IN ('SUPER_ADMIN', 'EXECUTIVE')
  )
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() IN ('SUPER_ADMIN', 'EXECUTIVE')
  );

-- 3. activity_logs policies (read-only for active SUPER_ADMIN and OFFICE_HEAD)
DROP POLICY IF EXISTS activity_logs_select_office_head ON public.activity_logs;
CREATE POLICY activity_logs_select_office_head
  ON public.activity_logs
  FOR SELECT
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() IN ('SUPER_ADMIN', 'OFFICE_HEAD')
  );

-- 4. task_notifications policies (SUPER_ADMIN and OFFICE_HEAD can send manual review notices and view own sent)
DROP POLICY IF EXISTS notifications_select_office_head ON public.task_notifications;
CREATE POLICY notifications_select_office_head
  ON public.task_notifications
  FOR SELECT
  TO authenticated
  USING (
    public.is_password_changed()
    AND public.current_staff_role() IN ('SUPER_ADMIN', 'OFFICE_HEAD')
    AND sender_id = public.current_staff_id()
  );

DROP POLICY IF EXISTS notifications_insert_office_head ON public.task_notifications;
CREATE POLICY notifications_insert_office_head
  ON public.task_notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_password_changed()
    AND public.current_staff_role() IN ('SUPER_ADMIN', 'OFFICE_HEAD')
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
