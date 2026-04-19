-- Workflow Normalization — Stage 1 of WDK orchestrator migration.
--
-- Replaces the workflow_runs.specialist_outputs JSONB blob with three
-- relational tables. The old column stays one release cycle as a read-only
-- safety net; it is dropped in a later follow-up migration.
--
-- Shape:
--   workflow_specialist_outputs    one row per (run, agent, revision)
--   workflow_tool_activities       one row per tool invocation during a dispatch
--   workflow_source_urls           one row per source URL cited by a specialist
--
-- Why normalize now (vs. later): step-function rewrites in Stages 3+ touch
-- every write site anyway. Normalized tables from day one = no dual-path
-- code after cutover; indexed analytics land for free.
--
-- Idempotency: CREATE TABLE IF NOT EXISTS + CREATE INDEX IF NOT EXISTS at
-- the top, ON CONFLICT DO NOTHING + NOT EXISTS guards on the backfill, so
-- re-running this migration on dev/staging/prod is safe.

-- ── Tables ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS workflow_specialist_outputs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_run_id UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  -- agent_id is NOT an FK to agents(id) on purpose: if the user deletes an
  -- agent, the audit record for past runs should survive.
  agent_id UUID NOT NULL,
  agent_name TEXT NOT NULL,
  role TEXT NOT NULL,
  archetype TEXT,
  -- Forward-declared for Sprint 10/11 specialist types (code_exec, web_preview,
  -- tool_result). Sprint 1 only ever writes 'text'.
  type TEXT NOT NULL DEFAULT 'text'
    CHECK (type IN ('text', 'code_exec', 'web_preview', 'tool_result')),
  content TEXT,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'done', 'failed')),
  -- Revisions become first-class when HITL Revise fires. Stage 1 always
  -- writes revision_index=0.
  revision_index INT NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  failure_reason TEXT,
  UNIQUE (workflow_run_id, agent_id, revision_index)
);

CREATE INDEX IF NOT EXISTS idx_wso_run ON workflow_specialist_outputs(workflow_run_id);
CREATE INDEX IF NOT EXISTS idx_wso_agent ON workflow_specialist_outputs(agent_id);

CREATE TABLE IF NOT EXISTS workflow_tool_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  specialist_output_id UUID NOT NULL
    REFERENCES workflow_specialist_outputs(id) ON DELETE CASCADE,
  -- Denormalized for cross-run analytics without a join.
  workflow_run_id UUID NOT NULL
    REFERENCES workflow_runs(id) ON DELETE CASCADE,
  tool_name TEXT NOT NULL,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wta_output ON workflow_tool_activities(specialist_output_id);
CREATE INDEX IF NOT EXISTS idx_wta_run ON workflow_tool_activities(workflow_run_id);
CREATE INDEX IF NOT EXISTS idx_wta_tool ON workflow_tool_activities(tool_name, created_at DESC);

CREATE TABLE IF NOT EXISTS workflow_source_urls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  specialist_output_id UUID NOT NULL
    REFERENCES workflow_specialist_outputs(id) ON DELETE CASCADE,
  workflow_run_id UUID NOT NULL
    REFERENCES workflow_runs(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  title TEXT,
  tool_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Matches existing app-level dedup in addSourceUrl.
  UNIQUE (specialist_output_id, url)
);

CREATE INDEX IF NOT EXISTS idx_wsu_output ON workflow_source_urls(specialist_output_id);
CREATE INDEX IF NOT EXISTS idx_wsu_run ON workflow_source_urls(workflow_run_id);

-- ── Backfill ────────────────────────────────────────────────────────────────
-- Copies existing workflow_runs.specialist_outputs JSONB into the three
-- normalized tables. All three steps are idempotent:
--   1. INSERT ... ON CONFLICT DO NOTHING on (run_id, agent_id, revision_index).
--   2. NOT EXISTS guard skips specialists that already have normalized children.
--   3. ON CONFLICT DO NOTHING on (specialist_output_id, url).
--
-- The "skip if children exist" guard is coarser than per-row deduplication but
-- robust against partial re-runs: if a specialist's activities were only
-- partially inserted last time, we leave them alone rather than risk duplicates
-- (tool activity has no natural uniqueness key). Source URLs use their UNIQUE
-- constraint for row-level idempotency.

INSERT INTO workflow_specialist_outputs
  (workflow_run_id, agent_id, agent_name, role, archetype, type, content, status, started_at, ended_at)
SELECT
  r.id,
  (o->>'agentId')::uuid,
  COALESCE(o->>'agentName', 'Unknown'),
  COALESCE(o->>'role', 'specialist'),
  o->>'archetype',
  COALESCE(o->>'type', 'text'),
  o->>'content',
  COALESCE(o->>'status', 'done'),
  COALESCE((o->>'startedAt')::timestamptz, r.started_at),
  (o->>'endedAt')::timestamptz
FROM workflow_runs r
CROSS JOIN LATERAL jsonb_array_elements(r.specialist_outputs) AS o
WHERE r.specialist_outputs IS NOT NULL
  AND jsonb_array_length(r.specialist_outputs) > 0
  AND o ? 'agentId'
ON CONFLICT (workflow_run_id, agent_id, revision_index) DO NOTHING;

INSERT INTO workflow_tool_activities (specialist_output_id, workflow_run_id, tool_name, detail, created_at)
SELECT
  wso.id,
  wso.workflow_run_id,
  a->>'toolName',
  a->>'detail',
  wso.started_at
FROM workflow_specialist_outputs wso
JOIN workflow_runs r ON r.id = wso.workflow_run_id
CROSS JOIN LATERAL jsonb_array_elements(r.specialist_outputs) AS o
CROSS JOIN LATERAL jsonb_array_elements(COALESCE(o->'toolActivities', '[]'::jsonb)) AS a
WHERE (o->>'agentId')::uuid = wso.agent_id
  AND a ? 'toolName'
  AND NOT EXISTS (
    SELECT 1 FROM workflow_tool_activities wta WHERE wta.specialist_output_id = wso.id
  );

INSERT INTO workflow_source_urls (specialist_output_id, workflow_run_id, url, title, tool_name, created_at)
SELECT
  wso.id,
  wso.workflow_run_id,
  s->>'url',
  s->>'title',
  s->>'toolName',
  wso.started_at
FROM workflow_specialist_outputs wso
JOIN workflow_runs r ON r.id = wso.workflow_run_id
CROSS JOIN LATERAL jsonb_array_elements(r.specialist_outputs) AS o
CROSS JOIN LATERAL jsonb_array_elements(COALESCE(o->'sourceUrls', '[]'::jsonb)) AS s
WHERE (o->>'agentId')::uuid = wso.agent_id
  AND s ? 'url'
ON CONFLICT (specialist_output_id, url) DO NOTHING;

NOTIFY pgrst, 'reload schema';
