/**
 * Chunk 1.5 — DAG dispatch planner.
 *
 * Replaces Chunk 1's team-archetype heuristic gate (`hasResearcher && hasWriter`
 * forcing sequential) with team-lead-declared per-brief dependencies. The
 * workflow body computes "waves" — specialists with no unresolved dependencies
 * run in parallel within a wave; downstream waves run after upstream waves
 * complete with their outputs as `priorOutputs` context.
 *
 * Design constraints (per master plan §10's chunk plan):
 *   - PURE function. No I/O. No module access. No `Date.now()` / `Math.random()`.
 *     Safe to test in isolation; safe to call from inside the deterministic
 *     workflow body (it's data-in / data-out only).
 *   - Stale dependencies (referencing agentIds NOT in this dispatch's briefs)
 *     are filtered at plan time, recorded in `droppedDependencies` for the
 *     warn-log, and treated as no-dependency. Don't reject the whole dispatch.
 *   - Cycle (Kahn's algorithm leaves nodes unresolved) → fall back to
 *     per-brief sequential in INPUT ORDER (one brief per wave). The cycle
 *     boolean signals the workflow body to log a warn.
 *   - Self-references (brief A depending on itself) are dropped at PARSER
 *     layer (`parseTeamLeadDecision`), not here. By the time briefs reach
 *     this planner, self-refs are already gone — but a defensive filter is
 *     cheap and survives any caller that bypasses the parser (test fixtures,
 *     a future programmatic API).
 */

import type { TaskBrief } from "./types";

export interface DispatchPlan {
  /** Ordered waves; each wave's briefs run together; later waves see earlier waves' outputs. */
  waves: TaskBrief[][];
  /** True = topological sort failed (dependency cycle). Waves degrade to one-brief-per-wave in input order. */
  cycle: boolean;
  /** Diagnostic-only: dependsOn entries dropped because they referenced briefs not in this dispatch (typo / hallucinated). */
  droppedDependencies: Array<{ briefAgentId: string; missingDep: string }>;
}

/**
 * Compute dispatch waves from per-brief `dependsOn[]` declarations.
 *
 * Algorithm (Kahn's):
 *   1. Build a dependency map (agentId → Set<dependsOn agentIds>), filtering
 *      out stale/self refs and recording them for the warn-log.
 *   2. Repeatedly find all briefs whose remaining dependencies are empty,
 *      batch them as the next wave, remove their edges from the rest, repeat.
 *   3. If briefs remain when no node has zero remaining deps → cycle. Return
 *      `{waves: briefs.map(b => [b]), cycle: true, droppedDependencies}`.
 *   4. Else return `{waves, cycle: false, droppedDependencies}`.
 *
 * Within a wave, briefs are emitted in INPUT ORDER (stable across replays).
 */
export function planDispatchWaves(
  briefs: ReadonlyArray<TaskBrief>,
): DispatchPlan {
  const droppedDependencies: Array<{ briefAgentId: string; missingDep: string }> = [];

  if (briefs.length === 0) {
    return { waves: [], cycle: false, droppedDependencies };
  }

  // Index by agentId for fast lookup. Briefs share the same agentId at most
  // once per dispatch (parseTeamLeadDecision validates against the team
  // roster); if duplicates somehow slip in, the later one wins for the
  // dependency map but both still appear in the input order.
  const agentIdsInDispatch = new Set<string>();
  for (const brief of briefs) {
    agentIdsInDispatch.add(brief.agentId);
  }

  // Build the validated remaining-deps map. Each brief gets a fresh Set so
  // we can mutate during Kahn's algorithm without touching input data.
  const remainingDeps = new Map<string, Set<string>>();
  for (const brief of briefs) {
    const deps = new Set<string>();
    if (Array.isArray(brief.dependsOn)) {
      for (const dep of brief.dependsOn) {
        if (typeof dep !== "string") continue;
        if (dep === brief.agentId) continue; // defensive; parser already drops self-refs
        if (!agentIdsInDispatch.has(dep)) {
          droppedDependencies.push({ briefAgentId: brief.agentId, missingDep: dep });
          continue;
        }
        deps.add(dep);
      }
    }
    remainingDeps.set(brief.agentId, deps);
  }

  // Kahn's algorithm: pop all zero-in-degree nodes per round = one wave.
  const waves: TaskBrief[][] = [];
  const placed = new Set<string>();

  while (placed.size < briefs.length) {
    // Collect briefs whose deps are all already placed AND haven't been
    // placed yet themselves. Iterating `briefs` (not `remainingDeps`) keeps
    // input order within the wave stable across replays.
    const wave: TaskBrief[] = [];
    for (const brief of briefs) {
      if (placed.has(brief.agentId)) continue;
      const deps = remainingDeps.get(brief.agentId)!;
      if (deps.size === 0) {
        wave.push(brief);
      }
    }

    if (wave.length === 0) {
      // Cycle: no brief is ready to run, but some are still unplaced. Fall
      // back to per-brief sequential in input order.
      const fallbackWaves: TaskBrief[][] = briefs.map((b) => [b]);
      return { waves: fallbackWaves, cycle: true, droppedDependencies };
    }

    waves.push(wave);
    for (const brief of wave) {
      placed.add(brief.agentId);
    }

    // Remove just-placed briefs from every other brief's remaining-deps set.
    for (const [, deps] of remainingDeps) {
      for (const placedBrief of wave) {
        deps.delete(placedBrief.agentId);
      }
    }
  }

  return { waves, cycle: false, droppedDependencies };
}
