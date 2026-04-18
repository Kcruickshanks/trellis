-- Sprint: Voice & Personality block (voice-block branch).
--
-- The Sprint 2 migration 20260416_007_users_display_name.sql was committed
-- but never actually applied to the remote Supabase database — the users
-- table still lacked the display_name column when the voice block started
-- reading it for greetings. This fixes it forward.
--
-- Idempotent so re-runs are safe. Also issues NOTIFY pgrst so PostgREST's
-- schema cache picks up the new column immediately instead of waiting for
-- the next reload cycle (Kyle hit a "column not in schema cache" error
-- because PostgREST had cached the old schema).

ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT;

NOTIFY pgrst, 'reload schema';
