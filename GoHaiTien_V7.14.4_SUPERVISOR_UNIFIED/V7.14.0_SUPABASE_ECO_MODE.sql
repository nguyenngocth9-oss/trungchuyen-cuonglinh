-- Go Hai Tien V7.14.0 - Supabase Eco Mode.
-- Safe, idempotent maintenance: no data deletion and no RLS/auth changes.
-- Reduce old-row WAL payload for the subscribed operational tables.
DO $$
BEGIN
  IF to_regclass('public.trips') IS NOT NULL THEN
    ALTER TABLE public.trips REPLICA IDENTITY DEFAULT;
  END IF;
  IF to_regclass('public.status_history') IS NOT NULL THEN
    ALTER TABLE public.status_history REPLICA IDENTITY DEFAULT;
  END IF;
END $$;

-- Keep the recent-history sort efficient; safe to run repeatedly.
CREATE INDEX IF NOT EXISTS status_history_created_at_idx
  ON public.status_history (created_at DESC);

ANALYZE public.trips;
ANALYZE public.status_history;
