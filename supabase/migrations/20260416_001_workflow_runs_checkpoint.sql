-- Sprint 1: HITL Foundation — checkpoint column for specialist review pauses.
--
-- When executionMode = 'interactive', the orchestrator writes a checkpoint
-- record here after each specialist finishes, sets the run status to 'held',
-- and polls until the user's decision appears. A separate POST endpoint
-- writes the decision into this jsonb column.
--
-- Shape: { agentId, agentName, phase, stepIndex, totalSteps, createdAt, decision }
-- decision is null while waiting, then { action, feedback?, decidedAt } once the user responds.

ALTER TABLE workflow_runs ADD COLUMN checkpoint jsonb;
