-- V7.14.1 - Enable read-only supervisor account
-- Run once in Supabase SQL Editor. Does not change existing trip/customer data.

-- Allow the new profile role while preserving the existing role column.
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

CREATE OR REPLACE FUNCTION public.is_supervisor()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'supervisor'
      AND p.active = true
  );
$$;

-- Supervisors can read all trips, but receive no INSERT/UPDATE/DELETE policy.
DROP POLICY IF EXISTS "dispatcher all trips driver assigned read" ON public.trips;
CREATE POLICY "dispatcher supervisor all trips driver assigned read"
ON public.trips FOR SELECT TO authenticated
USING (public.is_dispatcher() OR public.is_supervisor() OR driver_id = auth.uid());

-- Read-only access to trip status history for the supervisor history tab.
DROP POLICY IF EXISTS "history visible to authorized users" ON public.status_history;
CREATE POLICY "history visible to authorized users"
ON public.status_history FOR SELECT TO authenticated
USING (
  public.is_dispatcher()
  OR public.is_supervisor()
  OR EXISTS (
    SELECT 1 FROM public.trips t
    WHERE t.id = status_history.trip_id
      AND t.driver_id = auth.uid()
  )
);

-- Keep profile management restricted to dispatcher; supervisors only read own profile.
NOTIFY pgrst, 'reload schema';
