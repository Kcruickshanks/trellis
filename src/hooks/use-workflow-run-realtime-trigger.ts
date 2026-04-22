/**
 * Stage 3.5a-4: browser-side Supabase Realtime trigger for workflow_runs
 * state transitions.
 *
 * Why this exists: WDK's `getReadable()` exhibits invocation-scoped behavior
 * at step boundaries. When one "use step" function invocation ends and the
 * next one starts, events emitted by the new invocation don't reach an
 * already-open HTTP reader bound to the previous invocation's view. An
 * already-open `/api/chat/stream` reader blocks indefinitely until Vercel's
 * 120s streaming cap forces it closed, causing a user-visible ~90-120s
 * dead-UI window right when a checkpoint should appear.
 *
 * The DB, however, sees the transition instantly — `emitCheckpointPrepStep`
 * writes `workflow_runs.status='held'` + `checkpoint` JSONB atomically
 * (per commit `ead8ec5`) BEFORE emitting the SSE event. By subscribing to
 * the `workflow_runs` table via Supabase Realtime in the browser, we
 * receive that DB change within ~50-200ms. The hook's callback then
 * triggers a chain-reconnect, opening a fresh `/api/chat/stream` view
 * that immediately sees the just-written events.
 *
 * Architecture:
 *   - Row-level security (migration `202604220000003_workflow_runs_realtime`)
 *     scopes broadcasts to `user_id = auth.uid()`. Service-role backend
 *     reads bypass RLS, so no backend code is affected.
 *   - Subscription is scoped to a single conversationId via the
 *     `conversation_id=eq.<id>` filter. Volume: 1-2 events per active run.
 *   - `subscribeToWorkflowRunChanges` is a pure helper separated from the
 *     React hook so it's unit-testable without a React test harness.
 *   - Graceful degradation: if Realtime fails to open (network, outage,
 *     misconfiguration), the chain-reconnect at the 120s infra cap still
 *     fires — we're never worse off than the previous sprint's shipped
 *     behavior.
 */

import { useEffect } from "react";
import { createAuthBrowserClient } from "@/lib/supabase/client";

export interface WorkflowRunStateChangePayload {
  new: Record<string, unknown>;
  old: Record<string, unknown>;
}

export type OnWorkflowRunStateChange = (
  runId: string,
  newStatus: string,
  checkpoint: unknown,
) => void;

// Minimal structural types so the helper stays testable without pulling
// in the full `@supabase/supabase-js` type surface. Matches the shape the
// real client exposes (`client.channel(name).on(...).subscribe(...).unsubscribe()`).
interface RealtimeChannelLike {
  on: (
    event: "postgres_changes",
    config: {
      event: "UPDATE";
      schema: "public";
      table: "workflow_runs";
      filter: string;
    },
    handler: (payload: WorkflowRunStateChangePayload) => void,
  ) => RealtimeChannelLike;
  subscribe: (cb?: (status: string) => void) => RealtimeChannelLike;
  unsubscribe: () => void;
}

interface ClientLike {
  channel: (name: string) => RealtimeChannelLike;
}

/**
 * Pure subscription helper. Returns a cleanup function; the caller is
 * responsible for invoking it on unmount / conversationId change. Safe to
 * call the cleanup multiple times.
 */
export function subscribeToWorkflowRunChanges(
  client: ClientLike,
  conversationId: string,
  onStateChange: OnWorkflowRunStateChange,
): () => void {
  let channel: RealtimeChannelLike | null = null;

  try {
    channel = client
      .channel(`workflow_runs:conversation:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "workflow_runs",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          try {
            const newRow = payload.new ?? {};
            const oldRow = payload.old ?? {};

            const runId = newRow.id;
            const newStatus = newRow.status;
            if (typeof runId !== "string" || typeof newStatus !== "string") {
              // Malformed payload — Supabase shouldn't do this, but defend
              // against it so a single bad push doesn't break the channel.
              return;
            }

            // Only fire on meaningful transitions. Idempotent row updates
            // (same status, same checkpoint) add noise without value.
            const oldStatus = oldRow.status;
            const newCheckpoint = newRow.checkpoint ?? null;
            const oldCheckpoint = oldRow.checkpoint ?? null;
            const statusChanged = newStatus !== oldStatus;
            // Cheap structural check: null-vs-non-null is the case that
            // matters (checkpoint populated/cleared). JSON-stringify fallback
            // catches deep stepIndex/phase changes on revision flows.
            const checkpointChanged =
              (newCheckpoint === null) !== (oldCheckpoint === null) ||
              (newCheckpoint !== null &&
                oldCheckpoint !== null &&
                JSON.stringify(newCheckpoint) !== JSON.stringify(oldCheckpoint));

            if (!statusChanged && !checkpointChanged) return;

            onStateChange(runId, newStatus, newCheckpoint);
          } catch (err) {
            console.warn(
              "[realtime] error processing workflow_runs payload:",
              err instanceof Error ? err.message : err,
            );
          }
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          console.log(
            `[realtime] subscribed to workflow_runs for conversation ${conversationId.slice(0, 8)}`,
          );
        } else if (status === "CHANNEL_ERROR") {
          console.warn(
            `[realtime] channel error for conversation ${conversationId.slice(0, 8)} — falling back to infra-cap reconnect`,
          );
        }
      });
  } catch (err) {
    // Graceful degradation — the existing chain-reconnect is the fallback.
    console.warn(
      "[realtime] failed to open workflow_runs subscription (graceful fallback to infra-cap reconnect):",
      err instanceof Error ? err.message : err,
    );
  }

  // Idempotent cleanup — safe to call even if subscribe threw.
  let cleaned = false;
  return () => {
    if (cleaned) return;
    cleaned = true;
    try {
      channel?.unsubscribe();
    } catch (err) {
      console.warn(
        "[realtime] error during channel unsubscribe:",
        err instanceof Error ? err.message : err,
      );
    }
  };
}

/**
 * React hook: subscribe while `conversationId` is non-null; auto-unsubscribe
 * on change or unmount. When the DB broadcasts a workflow_runs transition
 * for the active conversation, `onStateChange(runId, status, checkpoint)`
 * fires. Wire it into ChatPanel to trigger `openReconnectStream`.
 */
export function useWorkflowRunRealtimeTrigger(
  conversationId: string | null,
  onStateChange: OnWorkflowRunStateChange,
): void {
  useEffect(() => {
    if (!conversationId) return;
    const client = createAuthBrowserClient();
    const cleanup = subscribeToWorkflowRunChanges(
      client as unknown as ClientLike,
      conversationId,
      onStateChange,
    );
    return cleanup;
  }, [conversationId, onStateChange]);
}
