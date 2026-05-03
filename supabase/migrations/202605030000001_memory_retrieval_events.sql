-- Sprint memory-cron-fix: auto-eval framework — retrieval event capture
--
-- Captures every memory retrieval into a normalized event row plus a sampled
-- LLM-as-judge audit. Replaces a manual scenario-corpus eval framework with
-- continuous observability over real user traffic.
--
-- Two tables:
--
--   1. memory_retrieval_events — one row per retrieval. Cheap to write
--      (single INSERT, fire-and-forget). 10% sampled for judgment.
--
--   2. memory_retrieval_judgments — one row per judge audit. Sonnet rates
--      the retrieval on helpfulness, names noise, and describes gaps.
--      Driven by /api/cron/memory-judge daily, sampling from #1.
--
-- Plus a summary VIEW for at-a-glance health-checking via plain SQL.
--
-- Idempotent (CREATE TABLE IF NOT EXISTS / CREATE OR REPLACE VIEW).

CREATE TABLE IF NOT EXISTS memory_retrieval_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  workflow_run_id UUID REFERENCES workflow_runs(id) ON DELETE CASCADE,
  query_text TEXT NOT NULL,
  -- query_embedding nullable — only populated for sampled events to keep
  -- 90% of writes cheap. Sampled events store it so the judge can correlate
  -- query semantics across retrievals if needed in a future analysis.
  query_embedding vector(1024),
  returned_memory_ids UUID[] NOT NULL,
  returned_rrf_scores DOUBLE PRECISION[] NOT NULL,
  top_k_returned INTEGER NOT NULL,
  retrieval_latency_ms INTEGER,
  embedding_latency_ms INTEGER,
  total_memory_tokens INTEGER,
  sampled_for_judgment BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memory_retrieval_events_user_created
  ON memory_retrieval_events(user_id, created_at DESC);

-- Partial index — judge cron only reads sampled rows. Keeps the index tiny
-- relative to total event volume.
CREATE INDEX IF NOT EXISTS idx_memory_retrieval_events_sampled
  ON memory_retrieval_events(sampled_for_judgment, created_at DESC)
  WHERE sampled_for_judgment = TRUE;

CREATE TABLE IF NOT EXISTS memory_retrieval_judgments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  retrieval_event_id UUID NOT NULL REFERENCES memory_retrieval_events(id) ON DELETE CASCADE,
  -- 1 = retrieved memories irrelevant to the query / output
  -- 5 = retrieved memories clearly drove the response
  helpfulness_score INTEGER CHECK (helpfulness_score BETWEEN 1 AND 5),
  -- Subset of returned_memory_ids that the judge flagged as noise.
  irrelevant_memory_ids UUID[],
  -- Free-text patterns the judge identified as gaps (e.g., "user mentioned
  -- biologics focus, no related memory surfaced"). Useful for auto-eval
  -- aggregation later — most-frequent gap patterns surface as systemic
  -- retrieval problems.
  missing_memory_signals TEXT[],
  reasoning TEXT,
  judge_model TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memory_retrieval_judgments_event
  ON memory_retrieval_judgments(retrieval_event_id);

-- Health-check view. `SELECT * FROM memory_eval_summary` gives 30-day daily
-- trend at a glance. If avg_helpfulness drops or avg_noise_count rises,
-- something regressed.
CREATE OR REPLACE VIEW memory_eval_summary AS
SELECT
  date_trunc('day', e.created_at) AS day,
  COUNT(DISTINCT e.id) AS total_retrievals,
  COUNT(DISTINCT j.id) AS judged_retrievals,
  AVG(j.helpfulness_score)::numeric(3,2) AS avg_helpfulness,
  AVG(COALESCE(array_length(j.irrelevant_memory_ids, 1), 0))::numeric(3,2) AS avg_noise_count,
  AVG(e.retrieval_latency_ms)::integer AS avg_latency_ms,
  AVG(e.total_memory_tokens)::integer AS avg_tokens
FROM memory_retrieval_events e
LEFT JOIN memory_retrieval_judgments j ON j.retrieval_event_id = e.id
WHERE e.created_at > NOW() - INTERVAL '30 days'
GROUP BY 1
ORDER BY 1 DESC;
