-- ====================================================================
-- IELTS ACADEMY — MIGRATION 02: CERTIFICATE APPROVAL & WRITING ESSAYS
-- ====================================================================

-- 1. Add admin approval fields to certificates table
ALTER TABLE public.certificates
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending' NOT NULL
    CHECK (status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS student_email TEXT,
  ADD COLUMN IF NOT EXISTS completed_modules_count INT DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS completed_lessons_count INT DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS average_score INT DEFAULT 0 NOT NULL,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS admin_note TEXT;

-- By default, newly requested certificates are not valid until approved by admin
ALTER TABLE public.certificates
  ALTER COLUMN is_valid SET DEFAULT FALSE;

-- Update RLS policies for certificates so only approved+valid certs are publicly verifiable
DROP POLICY IF EXISTS "Public can verify valid certificates by id" ON public.certificates;
CREATE POLICY "Public can verify valid certificates by id"
ON public.certificates FOR SELECT
TO authenticated, anon
USING (is_valid = true AND status = 'approved');

DROP POLICY IF EXISTS "Admins can update certificates" ON public.certificates;
CREATE POLICY "Admins can update certificates"
ON public.certificates FOR UPDATE
USING (public.is_admin());

DROP POLICY IF EXISTS "Users can update their own rejected certificate request" ON public.certificates;
CREATE POLICY "Users can update their own rejected certificate request"
ON public.certificates FOR UPDATE
USING (auth.uid() = user_id AND status = 'rejected')
WITH CHECK (auth.uid() = user_id AND status = 'pending' AND is_valid = false);

-- 2. Writing Essays / Notes table (Module 4 & Module 5)
CREATE TABLE IF NOT EXISTS public.writing_essays (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    module_id INT NOT NULL REFERENCES public.modules(id) ON DELETE CASCADE,
    prompt TEXT NOT NULL,
    essay_text TEXT NOT NULL,
    word_count INT DEFAULT 0 NOT NULL,
    ai_feedback JSONB,
    band_score NUMERIC(2,1),
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
    CONSTRAINT unique_user_module_essay UNIQUE(user_id, module_id)
);

ALTER TABLE public.writing_essays ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage their own writing essays"
ON public.writing_essays FOR ALL
USING (auth.uid() = user_id OR public.is_admin())
WITH CHECK (auth.uid() = user_id);
