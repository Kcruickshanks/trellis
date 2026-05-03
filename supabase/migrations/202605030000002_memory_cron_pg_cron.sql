-- Sprint memory-cron-fix: move scheduler from Vercel Hobby crons to Supabase
-- pg_cron + pg_net.
--
-- Why: Vercel Hobby crons are best-effort. Production data shows the
-- /api/cron/memory-reflection job firing ~1-in-6 days (zero requests in 7
-- days of runtime logs). pg_cron runs as a Postgres background worker — as
-- reliable as the database itself — and pg_net makes the HTTP call into the
-- existing Vercel route handler. Executor logic stays in Vercel; only the
-- scheduler moves.
--
-- Three jobs:
--
--   1. memory-reflection (00:00 UTC daily) — consolidation backstop. Existing.
--   2. session-cleanup (04:00 UTC daily) — expired session sweep. Existing.
--   3. memory-judge (00:30 UTC daily) — auto-eval LLM-as-judge. New 2026-05-03.
--
-- Pre-deploy steps Kyle must run ONCE before this migration applies:
--
--   1. Enable extensions (Supabase Dashboard → Database → Extensions):
--      pg_cron, pg_net  (Kyle confirmed enabled 2026-05-03)
--   2. Add CRON_SECRET to Supabase Vault under the name `cron_secret`:
--      SELECT vault.create_secret('<value matching CRON_SECRET env>', 'cron_secret');
--
-- Vercel production URL is hardcoded below (https://trellis-three.vercel.app).
-- If the URL changes (custom domain, etc.), update the three schedule bodies
-- and re-apply this migration — cron.schedule() upserts by job name.
--
-- Verify post-merge:
--
--   SELECT * FROM cron.job;                                     -- 3 rows
--   SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 10;
--   SELECT * FROM net._http_response WHERE id IN (...);         -- HTTP 200
--
-- Idempotent: cron.schedule UPSERTs by job name. Re-applying the migration
-- updates the schedule definition without disrupting in-flight runs.
--
-- Companion change: vercel.json's `crons` array is reset to `[]` (or removed
-- entirely) so the same schedule isn't double-scheduled by Vercel + Supabase.

-- Defensive: extensions may already be enabled by the pre-deploy step above.
-- IF NOT EXISTS keeps the migration idempotent on second-application.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Schedule: memory-reflection at 00:00 UTC daily.
SELECT cron.schedule(
  'memory-reflection',
  '0 0 * * *',
  $$
  SELECT net.http_get(
    url := 'https://trellis-three.vercel.app/api/cron/memory-reflection',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret'),
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 300000
  );
  $$
);

-- Schedule: session-cleanup at 04:00 UTC daily.
SELECT cron.schedule(
  'session-cleanup',
  '0 4 * * *',
  $$
  SELECT net.http_get(
    url := 'https://trellis-three.vercel.app/api/cron/session-cleanup',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret'),
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 60000
  );
  $$
);

-- Schedule: memory-judge at 00:30 UTC daily — runs 30 min after
-- memory-reflection so consolidation has finished and any retrieval events
-- generated during the previous day are ready for sampling judgment.
SELECT cron.schedule(
  'memory-judge',
  '30 0 * * *',
  $$
  SELECT net.http_get(
    url := 'https://trellis-three.vercel.app/api/cron/memory-judge',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret'),
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 300000
  );
  $$
);
