-- Counts tries to log in, sign up and guess join codes, so they can be limited (backend/app/core/attempts.py).
-- Kept here and not in the backend's memory: a restart doesn't reset it, and several backends share it.
-- Safe to run again.

CREATE TABLE IF NOT EXISTS public.attempts (
  key TEXT NOT NULL,
  batch UUID NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS attempts_key_at ON public.attempts (key, at DESC);
CREATE INDEX IF NOT EXISTS attempts_at ON public.attempts (at);
CREATE INDEX IF NOT EXISTS attempts_batch ON public.attempts (batch);
ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.attempts IS 'Recent tries, by hashed email or network address. Rows older than a day are deleted.';

-- Counts one try under every key, unless one of them is full. Returns the seconds to wait; 0 means go ahead.
CREATE OR REPLACE FUNCTION public.take_attempt(p_batch UUID, p_keys TEXT[], p_limits INT[], p_minutes INT[])
RETURNS INT LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  k TEXT;
  full_since TIMESTAMPTZ;
  wait INT := 0;
BEGIN
  -- One at a time per key, or a burst of parallel guesses would all see the same count. Sorted: no deadlocks.
  FOR k IN SELECT x FROM unnest(p_keys) AS x ORDER BY x LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(k, 7));
  END LOOP;
  FOR i IN 1 .. array_length(p_keys, 1) LOOP
    SELECT a.at INTO full_since FROM public.attempts a
      WHERE a.key = p_keys[i] AND a.at > clock_timestamp() - make_interval(mins => p_minutes[i])
      ORDER BY a.at DESC OFFSET p_limits[i] - 1 LIMIT 1;
    IF FOUND THEN
      wait := greatest(wait, 1, ceil(extract(epoch FROM full_since + make_interval(mins => p_minutes[i]) - clock_timestamp()))::int);
    END IF;
  END LOOP;
  IF wait = 0 THEN
    INSERT INTO public.attempts (key, batch) SELECT x, p_batch FROM unnest(p_keys) AS x;
    DELETE FROM public.attempts WHERE at < clock_timestamp() - interval '1 day';
  END IF;
  RETURN wait;
END $$;

-- Supabase offers everything in "public" to its web API. Only the backend may use these.
DO $$
DECLARE r TEXT;
BEGIN
  REVOKE ALL ON FUNCTION public.take_attempt(UUID, TEXT[], INT[], INT[]) FROM PUBLIC;
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.take_attempt(UUID, TEXT[], INT[], INT[]) FROM %I', r);
    EXECUTE format('REVOKE ALL ON public.attempts FROM %I', r);
  END LOOP;
END $$;
