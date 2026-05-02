-- Sprint exec-mode-ux: persist the user's chosen execution mode server-side.
-- Previously the chat client tracked it client-side only (Zustand persist /
-- localStorage), which meant the onboarding interview's chosen mode couldn't
-- survive devices/browsers and the runtime had no source of truth other than
-- the per-request HandleMessageOptions field.
--
-- Mirrors the `display_name` precedent: small TEXT column on users, nullable
-- (NULL = no preference set yet), CHECK constraint matches the existing
-- panel-store ExecutionMode enum so DB-level rejection catches enum drift.

ALTER TABLE users ADD COLUMN IF NOT EXISTS execution_preference TEXT;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_execution_preference_check;

ALTER TABLE users ADD CONSTRAINT users_execution_preference_check
  CHECK (execution_preference IS NULL OR execution_preference IN ('auto', 'interactive'));
