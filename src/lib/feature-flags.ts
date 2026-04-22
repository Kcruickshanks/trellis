/**
 * Server-only feature flag helpers for Stage 3 of the WDK migration.
 *
 * USE_WDK_ORCHESTRATOR_USER_IDS is a comma-separated list of auth user ids
 * allowed to run through the new WDK-based orchestrator. Everyone else (and
 * everyone, when the env var is unset) falls through to the legacy
 * async-generator orchestrator. Stage 4 retires the legacy path and this
 * check becomes unconditional.
 *
 * Kept intentionally tiny — no DB lookup, no caching. Evaluated on every
 * request, which is fine because env var access is synchronous and the
 * string split is cheap.
 */

export function isWdkOrchestratorEnabledForUser(userId: string): boolean {
  const raw = process.env.USE_WDK_ORCHESTRATOR_USER_IDS?.trim();
  if (!raw) return false;
  const allowlist = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return allowlist.includes(userId);
}
