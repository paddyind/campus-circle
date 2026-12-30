-- Approval to join a school: join code, waiting accounts, parent consent, and who checked what.
-- Run after 004. Safe to run again. Everyone already in the database stays approved.

-- The backend connects as the owner. Nobody may reach these through Supabase's public web API.
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.super_admins ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS join_code TEXT UNIQUE;
COMMENT ON COLUMN public.tenants.join_code IS 'Code people need to sign up for this school. NULL: sign-up is closed.';

DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN SELECT schema_app AS app FROM public.tenants LOOP
    -- Added with 'approved' so existing people keep access, then new ones start as 'pending'.
    EXECUTE format($q$ALTER TABLE %1$I.users ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'approved'
      CHECK (approval_status IN ('pending', 'more_info', 'approved', 'declined'))$q$, t.app);
    EXECUTE format($q$ALTER TABLE %1$I.users ALTER COLUMN approval_status SET DEFAULT 'pending'$q$, t.app);

    -- Students with a login follow their account; children added by a parent have only this one.
    EXECUTE format($q$ALTER TABLE %1$I.students
      ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'approved'
        CHECK (approval_status IN ('pending', 'more_info', 'approved', 'declined')),
      ADD COLUMN IF NOT EXISTS parent_email TEXT,
      ADD COLUMN IF NOT EXISTS parent_consent TEXT CHECK (parent_consent IN ('given', 'refused')),
      ADD COLUMN IF NOT EXISTS parent_consent_by UUID REFERENCES %1$I.parents(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS parent_consent_at TIMESTAMPTZ$q$, t.app);
    EXECUTE format($q$ALTER TABLE %1$I.students ALTER COLUMN approval_status SET DEFAULT 'pending'$q$, t.app);

    EXECUTE format($q$CREATE TABLE IF NOT EXISTS %1$I.approval_history (
      id BIGSERIAL PRIMARY KEY,
      user_id UUID REFERENCES %1$I.users(id) ON DELETE CASCADE,
      student_id UUID REFERENCES %1$I.students(id) ON DELETE CASCADE,
      action TEXT NOT NULL CHECK (action IN ('approved', 'declined', 'more_info', 'reply')),
      checks JSONB NOT NULL DEFAULT '[]',
      note TEXT,
      message TEXT,
      actor_id UUID,
      actor_name TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CHECK ((user_id IS NULL) <> (student_id IS NULL))
    )$q$, t.app);
    EXECUTE format($q$COMMENT ON TABLE %1$I.approval_history IS
      'Who decided what and when. checks: what the admin saw offline (never copies of documents). note: for admins only. message: shown to the person.'$q$, t.app);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_approval_history_user ON %1$I.approval_history(user_id)', t.app);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_approval_history_student ON %1$I.approval_history(student_id)', t.app);
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_students_parent_email ON %1$I.students(lower(parent_email)) WHERE parent_email IS NOT NULL', t.app);
  END LOOP;
END $$;
