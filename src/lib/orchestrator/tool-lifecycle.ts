/**
 * Tool-activity lifecycle tracker — extracted helper used by both
 * `dispatchSpecialistStep` and `rerunSpecialistStep` so the pending-tool
 * state, running/done SSE emission, and cosmetic-degrade DB-write
 * handling live in exactly one place.
 *
 * Rationale
 * ---------
 * Anthropic's stream doesn't yield a clean `server_tool_result` chunk
 * (confirmed during the 2026-04-21 workflow audit; the `StreamChunk` union
 * variant was removed in Chunk 06 after two audit passes flagged it as
 * dead). So tool completion is *inferred* from two deterministic signals:
 *   (a) a subsequent `server_tool_start` / `tool_call` implies the prior
 *       tool returned — we close the previous pending tool before opening
 *       the new one.
 *   (b) the `streamAgent` loop exiting implies any in-flight tool
 *       finished — the caller flushes by calling `closeLatest()` once
 *       more after the loop.
 *
 * A specialist only runs one tool at a time (Anthropic's stream serializes
 * tool_use blocks), so the "pending tool" state is a scalar, not a queue.
 *
 * Degrade mode
 * ------------
 * `addToolActivity` failures fall back to a legacy-shape SSE event
 * (no `toolActivityId`, no `status`) so the client still shows the tool
 * icon. Tightening this to throw would force a FatalError on the whole
 * dispatch for a cosmetic DB miss — a bad trade given the UI tolerates
 * missing lifecycle metadata gracefully (falls back to append-only
 * behavior in sse-processor).
 *
 * Determinism
 * -----------
 * The tracker uses `new Date().toISOString()` for `completed_at`, which
 * is non-deterministic. That's fine inside a `"use step"` body because
 * WDK memoizes step *return values*, not internal mutations or side-effect
 * emissions. Step replays on retry will emit different timestamps, but
 * the step's return value (the tracker itself never contributes to it)
 * stays stable across replays.
 */

import type { OrchestratorEvent } from "./types";

/**
 * Minimal DB surface the tracker needs. Parameterized so tests can swap in
 * a fake without pulling in the full `WorkflowModule` interface. The shape
 * matches the workflow module's real methods exactly — the two functions
 * passed in are thin wrappers over `workflowModule.addToolActivity` and
 * `workflowModule.markToolActivityDone`.
 */
export interface ToolLifecycleWrites {
  /**
   * Create a new workflow_tool_activities row with status='running'.
   * Returns the row id on success, or null if the write failed (caller
   * wants graceful degrade, not retry — tool-activity writes are cosmetic).
   */
  addToolActivity: (toolName: string, detail: string) => Promise<string | null>;
  /**
   * Stamp status='done' + completed_at on an existing row. Silent-warn
   * on failure — the SSE event has already told the client the tool is
   * done; the DB miss only leaves the Execution Theater partial index
   * stale.
   */
  markToolActivityDone: (toolActivityId: string) => Promise<void>;
}

/** Stream writer — matches `emitToStream` in workflow-steps.ts. */
export type EmitEvent = (event: OrchestratorEvent) => Promise<void>;

export interface ToolLifecycleTracker {
  /**
   * Open a new tool activity: closes any prior pending tool, persists
   * the new one to DB, emits the `running` SSE event. Call on every
   * `server_tool_start` and `tool_call` chunk.
   */
  open: (toolName: string, detail: string) => Promise<void>;
  /**
   * Close the currently-pending tool if any: emits the `done` SSE event
   * and stamps the DB row. No-op when nothing is pending. Call (a) from
   * `open` itself (internal) and (b) once after the streamAgent loop
   * exits so the final tool call doesn't stay 'running' forever.
   */
  closeLatest: () => Promise<void>;
}

export interface ToolLifecycleTrackerParams {
  runId: string;
  agentId: string;
  emit: EmitEvent;
  writes: ToolLifecycleWrites;
}

/**
 * Create a tracker for one specialist dispatch. Stateful — each dispatch
 * should create its own tracker; never share across specialists.
 *
 * The tracker is a closure, not a class, to match the functional style
 * used throughout the orchestrator and to keep the internal `pending`
 * cursor genuinely private (no `this`, no prototype leakage).
 */
export function createToolLifecycleTracker(
  params: ToolLifecycleTrackerParams,
): ToolLifecycleTracker {
  const { runId, agentId, emit, writes } = params;
  let pending: { id: string; toolName: string } | null = null;

  async function closeLatest(): Promise<void> {
    if (!pending) return;
    const { id, toolName } = pending;
    // Clear BEFORE awaiting so a throw from emit/markDone doesn't leave
    // a stale pending entry that would re-close on the next open() call.
    pending = null;
    await emit({
      type: "tool_activity",
      toolName,
      runId,
      agentId,
      toolActivityId: id,
      status: "done",
      completedAt: new Date().toISOString(),
    });
    await writes.markToolActivityDone(id);
  }

  async function open(toolName: string, detail: string): Promise<void> {
    await closeLatest();
    const activityId = await writes.addToolActivity(toolName, detail);
    if (activityId) {
      pending = { id: activityId, toolName };
    }
    await emit({
      type: "tool_activity",
      toolName,
      detail,
      runId,
      agentId,
      ...(activityId ? { toolActivityId: activityId, status: "running" as const } : {}),
    });
  }

  return { open, closeLatest };
}
