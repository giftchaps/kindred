-- Migration 003: Add device-based location columns to profiles
-- Run in Supabase SQL Editor (project mwvwuvzvyotffuiredat)
--
-- These columns store the last known device GPS fix for each member.
-- They are NEVER exposed to other members — only used server-side for:
--   1. Haversine distance calculation in the compatibility engine
--   2. Midpoint calculation in the date-planner venue recommender
--
-- location_source distinguishes GPS ("device") from admin-seeded city-centre
-- coordinates ("admin") so the matching engine can weigh accordingly.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS latitude           DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude          DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS location_accuracy_m REAL,
  ADD COLUMN IF NOT EXISTS location_source    TEXT CHECK (location_source IN ('device', 'admin'));

-- Index so the matching engine can quickly fetch only members with coordinates
CREATE INDEX IF NOT EXISTS profiles_has_location_idx
  ON public.profiles (user_id)
  WHERE latitude IS NOT NULL AND longitude IS NOT NULL;

-- RLS: members can UPDATE their own location columns, cannot read others'.
-- The existing RLS policy "Users can update own profile" on profiles already
-- covers UPDATE for auth.uid() = user_id, so no new policy is needed.
-- The PUT /api/v1/location endpoint uses a user-scoped client, so RLS applies.
