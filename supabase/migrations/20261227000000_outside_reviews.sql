-- Outside reviews: a Yajmaan rates a Pandit Ji for a puja done outside
-- the app (e.g. the Pandit Ji's own client, who registers afterwards).
-- Kept apart from public.reviews (in-app bookings): own table, own
-- moderation queue, own rating shown separately on the Pandit Ji.
--
-- * One review per Yajmaan per Pandit Ji, ever (unique index).
-- * Approved reviews pay the Pandit Ji a reward (Rs. 51 by default) into
--   their wallet, at most `monthly_reward_cap` per Pandit Ji per month;
--   reward_paid_at makes sure a review is never paid twice.
-- * pandits.outside_rating_avg / outside_rating_count are recomputed by
--   the API from approved reviews whenever one is approved or hidden.

CREATE TABLE IF NOT EXISTS public.outside_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pandit_id UUID NOT NULL REFERENCES public.pandits(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  puja_name TEXT,
  photo_urls TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'hidden')),
  auto_approved BOOLEAN NOT NULL DEFAULT FALSE,
  admin_note TEXT,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  reward_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  reward_paid_at TIMESTAMPTZ,
  -- Why an approved review earned nothing, e.g. 'monthly_cap'.
  reward_skipped_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_outside_reviews_pandit_client
  ON public.outside_reviews(pandit_id, client_id);

CREATE INDEX IF NOT EXISTS idx_outside_reviews_status_created
  ON public.outside_reviews(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_outside_reviews_pandit_status
  ON public.outside_reviews(pandit_id, status, approved_at DESC);

CREATE INDEX IF NOT EXISTS idx_outside_reviews_pandit_reward
  ON public.outside_reviews(pandit_id, reward_paid_at);

ALTER TABLE public.outside_reviews ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.outside_reviews TO service_role;

ALTER TABLE public.pandits
  ADD COLUMN IF NOT EXISTS outside_rating_avg NUMERIC(2,1),
  ADD COLUMN IF NOT EXISTS outside_rating_count INTEGER NOT NULL DEFAULT 0;

INSERT INTO public.app_settings (key, value)
VALUES (
  'outside_review_settings',
  '{"auto_credit": false, "reward_amount": 51, "monthly_reward_cap": 10}'::jsonb
)
ON CONFLICT (key) DO NOTHING;
