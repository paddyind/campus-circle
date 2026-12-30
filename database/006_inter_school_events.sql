-- Inter-school events: rules per event, applications, and guest accounts.
-- Run after 005. Safe to run again. Existing events stay "school only" and work as before.

-- People whose school doesn't use CampusCircle. They can only apply for open events.
CREATE TABLE IF NOT EXISTS public.guests (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.guests ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.guests IS 'Sign-in accounts that belong to no school. id is the Supabase account.';

DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN SELECT schema_app AS app FROM public.tenants LOOP
    EXECUTE format($q$ALTER TABLE %1$I.events
      ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'school' CHECK (audience IN ('school', 'open')),
      ADD COLUMN IF NOT EXISTS needs_approval BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS application_deadline TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS min_age INT, ADD COLUMN IF NOT EXISTS max_age INT,
      ADD COLUMN IF NOT EXISTS min_grade INT, ADD COLUMN IF NOT EXISTS max_grade INT,
      ADD COLUMN IF NOT EXISTS max_per_school INT CHECK (max_per_school > 0),
      ADD COLUMN IF NOT EXISTS invited_tenants TEXT[],
      ADD COLUMN IF NOT EXISTS public_notice TEXT$q$, t.app);
    EXECUTE format($q$COMMENT ON COLUMN %1$I.events.audience IS 'school: members only. open: other schools may apply, and anyone can read the short notice.'$q$, t.app);
    EXECUTE format($q$COMMENT ON COLUMN %1$I.events.needs_approval IS 'Members of the school need approval too. Guests always do.'$q$, t.app);
    EXECUTE format($q$COMMENT ON COLUMN %1$I.events.invited_tenants IS 'Slugs of the only schools that may apply. NULL: any school.'$q$, t.app);

    -- Names, date of birth and so on are copied when applying: the host school can't read the other school's data.
    EXECUTE format($q$CREATE TABLE IF NOT EXISTS %1$I.event_applications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      event_id UUID NOT NULL REFERENCES %1$I.events(id) ON DELETE CASCADE,
      is_guest BOOLEAN NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'more_info', 'approved', 'declined')),
      home_tenant TEXT,
      student_id UUID,
      full_name TEXT NOT NULL,
      dob DATE,
      grade TEXT,
      school_name TEXT NOT NULL,
      applicant_id UUID NOT NULL,
      applicant_name TEXT NOT NULL,
      applicant_email TEXT NOT NULL,
      applicant_phone TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )$q$, t.app);
    EXECUTE format($q$COMMENT ON COLUMN %1$I.event_applications.is_guest IS
      'FALSE: a member of this school; once approved they are in event_registrations. TRUE: from another school; an approved row is the registration.'$q$, t.app);
    EXECUTE format($q$COMMENT ON COLUMN %1$I.event_applications.home_tenant IS
      'School on CampusCircle that approved this person. NULL: guest account, nothing was checked yet.'$q$, t.app);
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS uq_event_applications_student ON %1$I.event_applications(event_id, home_tenant, student_id) WHERE student_id IS NOT NULL', t.app);
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS uq_event_applications_guest ON %1$I.event_applications(event_id, applicant_id, lower(full_name), dob) WHERE student_id IS NULL', t.app);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_event_applications_applicant ON %1$I.event_applications(applicant_id)', t.app);

    -- Decisions about applications go into the same history as decisions about people.
    EXECUTE format('ALTER TABLE %1$I.approval_history ADD COLUMN IF NOT EXISTS application_id UUID REFERENCES %1$I.event_applications(id) ON DELETE CASCADE', t.app);
    EXECUTE format('ALTER TABLE %1$I.approval_history DROP CONSTRAINT IF EXISTS approval_history_check', t.app);
    EXECUTE format('ALTER TABLE %1$I.approval_history ADD CONSTRAINT approval_history_check CHECK (num_nonnulls(user_id, student_id, application_id) = 1)', t.app);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_approval_history_application ON %1$I.approval_history(application_id)', t.app);
  END LOOP;
END $$;
