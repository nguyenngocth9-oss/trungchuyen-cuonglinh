-- V7.14.3 - FIX SUPERVISOR CAN LOGIN BUT CANNOT SEE TRIPS/CUSTOMERS
-- Run in Supabase SQL Editor. This grants SELECT only; no write policies are added.

-- Ensure the role-check constraint accepts supervisor without changing existing rows.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('dispatcher','driver','supervisor'));

-- SECURITY DEFINER lets RLS safely check the caller's active supervisor profile.
CREATE OR REPLACE FUNCTION public.is_supervisor()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'supervisor'
      AND p.active = true
  );
$$;
GRANT EXECUTE ON FUNCTION public.is_supervisor() TO authenticated;

-- Add a dedicated permissive SELECT policy. Keep all existing dispatcher/driver policies.
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "supervisor read all trips" ON public.trips;
CREATE POLICY "supervisor read all trips"
ON public.trips
FOR SELECT
TO authenticated
USING (public.is_supervisor());
GRANT SELECT ON TABLE public.trips TO authenticated;

-- History tab: read-only access to status history for supervisors.
ALTER TABLE public.status_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "supervisor read status history" ON public.status_history;
CREATE POLICY "supervisor read status history"
ON public.status_history
FOR SELECT
TO authenticated
USING (public.is_supervisor());
GRANT SELECT ON TABLE public.status_history TO authenticated;

-- Allow supervisor to read their own profile only (does not expose other profiles).
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profiles own or dispatcher read" ON public.profiles;
CREATE POLICY "profiles own or dispatcher read"
ON public.profiles
FOR SELECT
TO authenticated
USING (id = auth.uid() OR public.is_dispatcher());
GRANT SELECT ON TABLE public.profiles TO authenticated;

NOTIFY pgrst, 'reload schema';

-- Verification 1: this must return true when run as the logged-in supervisor via app/RPC context.
-- Verification 2: inspect the table policies in Supabase Dashboard > Database > Policies.
-- Expected: supervisor read all trips = SELECT only; no supervisor INSERT/UPDATE/DELETE policies.
