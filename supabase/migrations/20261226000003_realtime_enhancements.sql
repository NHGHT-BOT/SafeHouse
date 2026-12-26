-- Ensure UPDATE events on tasks carry full old/new row context for Realtime soft-delete handling
ALTER TABLE public.tasks REPLICA IDENTITY FULL;

-- Add staff table to supabase_realtime publication alongside tasks
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.staff;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
