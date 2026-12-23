-- Distance-based Pandit Ji discovery and travel charges.
--
-- * pandits.latitude/longitude already exist; admin now sets them by
--   dropping a pin (location_confirmed_at records when). Until then the
--   Pandit Ji's registered PIN code gives an approximate location.
-- * pandits.travels_outstation: whether the Pandit Ji goes beyond the
--   free base radius (paid by the yajmaan as a travel charge, per the
--   admin-configured distance bands in app_settings.travel_charge_bands).
-- * pincode_locations: PIN code -> approximate centre point, filled from
--   the India Post directory import and/or OpenStreetMap lookups.
-- * bookings: the travel distance and charge fixed at booking time, plus
--   how much of it admin later passes on to the Pandit Ji.

ALTER TABLE public.pandits
  ADD COLUMN IF NOT EXISTS travels_outstation BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS location_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS location_confirmed_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.pincode_locations (
  pincode TEXT PRIMARY KEY,
  latitude NUMERIC(9,6),
  longitude NUMERIC(9,6),
  place_name TEXT,
  -- 'india_post' (bulk import), 'nominatim' (OpenStreetMap lookup) or
  -- 'not_found' (looked up, nothing usable -- retried after a while).
  source TEXT NOT NULL DEFAULT 'nominatim',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pincode_locations_latitude_range CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  CONSTRAINT pincode_locations_longitude_range CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
);

ALTER TABLE public.pincode_locations ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.pincode_locations TO service_role;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS travel_distance_km NUMERIC(7,2),
  ADD COLUMN IF NOT EXISTS travel_charge NUMERIC(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pandit_travel_payout NUMERIC(10,2);

INSERT INTO public.app_settings (key, value)
VALUES (
  'travel_charge_bands',
  '{"free_km": 10, "bands": [{"up_to_km": 25, "charge": 300}, {"up_to_km": 50, "charge": 500}, {"up_to_km": 100, "charge": 1000}]}'::jsonb
)
ON CONFLICT (key) DO NOTHING;

NOTIFY pgrst, 'reload schema';
