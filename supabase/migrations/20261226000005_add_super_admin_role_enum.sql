-- Add SUPER_ADMIN value to public.staff_role enum.
-- Kept in its own migration so PostgreSQL commits the new enum value before policies reference it.
ALTER TYPE public.staff_role ADD VALUE IF NOT EXISTS 'SUPER_ADMIN';
