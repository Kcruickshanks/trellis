/**
 * Server-only feature flag helpers for the WDK migration.
 *
 * Pre-Stage-4 transition state: the `USE_WDK_ORCHESTRATOR_USER_IDS` env-var
 * allowlist gated which users ran through the WDK orchestrator vs. the legacy
 * async-generator orchestrator. As of 2026-04-27 the gate is removed —
 * **every user now runs through the WDK path unconditionally**. The function
 * still exists (its two call sites in `api/chat/route.ts` and
 * `api/chat/retry/route.ts` keep working) but always returns `true`.
 *
 * Stage 4 (Chunk 3) retires this function entirely along with the legacy
 * orchestrator. The env var becomes dead config; it can be removed from
 * Vercel + `.env.example` whenever convenient.
 */

export function isWdkOrchestratorEnabledForUser(_userId: string): boolean {
  return true;
}
