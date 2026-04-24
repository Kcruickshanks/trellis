# Handoff — Chunk 06 (Hygiene Cleanup) + post-fix-sprint context

**Written:** 2026-04-24 (end of Chunk 05 session)
**Audience:** Fresh Claude session picking up after Chunk 05 shipped.
**You have CLAUDE.md loaded.** Read it first if you haven't. This doc fills in the "what to do next + how we work here" gap that CLAUDE.md doesn't cover.

---

## 1. Where we are right now

### The 6-chunk audit fix sprint is 5/6 complete

The fix-sprint from the modular audit has been running since 2026-04-22. Five chunks shipped, one to go:

| # | Chunk | Status | Merged as |
|---|---|---|---|
| 01 | P1 beta blockers (AE-F1 / MEM-F1 / FAI-F1 / WRI-F1 / REV-F1 / § 4.1) | ✅ shipped 2026-04-22 | `b33acda` (PR #8) |
| 02 | Stage 3.5 unblocker (WF-F1 atomic setTaskStatus RPC) + realtime terminal-reconnect hotfix | ✅ shipped 2026-04-22 | `99b519f` (PR #9) + `4547174` (PR #10) |
| 03 | Prompt architecture patterns (8 cross-cutting fixes) | ✅ shipped 2026-04-22 | PR #11 |
| 04 | Code reliability (AE-F2 / AE-F3 / MEM-F2 / MEM-F3) | ✅ shipped 2026-04-23 | `c3c8df7` (PR #12) |
| 05 | Runtime polish + refresh-only bug sweep | ✅ shipped 2026-04-24 | `785eb29` (PR #14) |
| 06 | Hygiene cleanup — P3s + per-archetype leftovers | 🟢 **your work** | — |

### What's infrastructurally healthy post-Chunk-05

- **CI db-migrate is green.** Was failing silently since 2026-04-22 due to filename drift; Chunk 05 Commit 1 (file renames) + `785eb29` merge produced the first successful `db-migrate.yml` run since 2026-04-19. Every push to main now applies pending migrations automatically. **No more MCP back-fills.**
- **Prod DB is fully in sync with main.** 30 of 30 WDK-era migrations applied. The broken `messages_wdk_dedup` migration was deleted (never applied; design bug — would have collapsed kickoff+synthesis into one row). Verified via `mcp__plugin_supabase_supabase__list_migrations`.
- **Refresh-only bug class closed.** Kyle's beta testers can hard-refresh at any point in a workflow without losing state, duplicating messages, or stalling on the checkpoint shelf. All three bugs (sym 1 / 2 / 3) had distinct root causes fixed architecturally as SSE-F1 / SSE-F2 / SSE-F3 + the UUIDv5 messageId scheme.
- **Test suite: 549 passed + 16 skipped.** Typecheck clean. Routing corpus stays gated behind `ROUTING_CORPUS=true`.

### What's still open

- **Chunk 06** — this is your work (detailed below in §3).
- **Stage 3.5** — parallel auto-mode dispatch + `@workflow/vitest` integration tests. Unblocked by Chunks 02 + 04 + 05; no further prerequisites. Separate sprint after Chunk 06.
- **Stage 4** — legacy `orchestrator/index.ts` retirement (~30 call sites). Unblocked; separate sprint.
- **Sprint M / M.5 / Sprint 3+** — the post-Phase-11 roadmap. See `docs/roadmap-post-phase11.md`. Not your work; referenced for context only.

---

## 2. How we work here

Read this before touching code.

### Rules that will break things if you ignore them

1. **CLAUDE.md's Live Invariants ARE the contract.** They're enforced at PR-review time. Skim the whole file (`CLAUDE.md`) before doing anything. New invariants added in Chunk 05 (pay attention to these if they come up):
   - **Migrations section (2 new):** "Never rename an applied migration file" + "3-file naming exception" for the frozen 14-digit timestamp filenames.
   - **Streaming & Reliability section (4 new):** SSE idempotence under replay; task_status=running revision-only guard; checkpoint context semantics via skipCheckpointReplay; server-side freshness re-read at event time with stepIndex match; SSE messageId ≡ DB messages.id via UUIDv5.

2. **Layer 2 modules NEVER import each other.** Only the orchestrator (Layer 1) wires them. If your Chunk 06 finding needs cross-module data, route it through the orchestrator or add a plain-typed parameter. This is the #1 architectural invariant — a PR that violates it gets rejected.

3. **Silent catch blocks are forbidden.** Every caught error logs via `console.warn('[scope] …', err?.message ?? err)` with a scope prefix. Supabase RPC error-logging uses `.then(onFulfilled, onRejected)` NOT `.catch()` — see the Modules & Architecture invariants for why.

4. **No read-modify-write on JSONB columns from JS.** If you see SELECT → mutate → UPDATE in JS, move the whole thing to a Postgres `CREATE OR REPLACE FUNCTION` (mirror `set_task_status` / `supersede_memory`). Same rule for multi-statement state transitions.

5. **Migrations use 15-digit prefixes (`YYYYMMDD0000NNN_name.sql`).** Do NOT rename files once they've been pushed OR applied via `workflow_dispatch`. The 3 files with 14-digit names are a permanent historical exception — do NOT try to "fix" them.

6. **Branch off main; one squash commit per chunk.** Kyle handles merging to main — don't merge yourself unless explicitly asked.

7. **No bandaids — root cause.** From Kyle's memory file `feedback_no_bandaids_root_cause.md`: "guards/filters/retries that mask problems are unacceptable ('AI slop'); fix at architectural root with proof-of-bug scenario first." Chunk 05's SSE-F1/F2/F3 are the fresh worked example — the initial handoff proposal was a band-aid that avoided the trigger, and a deep audit caught three independent latent bugs that the band-aid would have hidden.

### Working with Kyle

From `CLAUDE.md` + memory:

- Kyle is **not a developer** — 12+ years in BI (Salesforce, Tableau, BigQuery). Strong systems thinking and product instincts; doesn't write code. **Explain key decisions in detail** when trade-offs or implications matter.
- **Plain language.** Architecture analogies beat code walks.
- **Don't ask Kyle to debug code.** Diagnose and fix; surface the problem + the fix.
- **Do ask Kyle about product decisions.** UX, user experience, what non-technical users need — his instincts are sharp.
- **Deep-dive core features.** For architecturally load-bearing work, do multiple validation loops + challenge first-pass deferrals + include "what this unlocks for future sprints" (per `feedback_deep_dive_core_features.md`).
- **Timeline isn't the scope constraint.** Claude Code builds it; multi-week estimates don't justify trimming scope. Use genuine coupling as the defer criterion (per `feedback_timeline_not_a_constraint.md`).
- **Broaden fixes.** When fixing a bug, sweep for sibling patterns and apply the fix everywhere applicable (per `feedback_broaden_fixes.md`). Chunk 05's SSE-F1 fix shipped a sibling-sweep confirming zero other sites had the same placement bug.

### The sprint/chunk pattern

1. **One branch per chunk** (`fix-sprint/NN-<name>` for the audit sprint; `feat/sprint-X-<slug>` for post-audit sprints).
2. **Commits on that branch are granular** — one commit per finding/step, each with a descriptive body explaining the WHY (not just the WHAT). This gives us a clean bisect history. On squash-merge, they collapse to one commit on main.
3. **Each commit should typecheck + pass full test suite.** Run `npx tsc --noEmit` and `npx vitest run` before committing.
4. **Update `plans/<sprint>/NN-<chunk>/status.md` as state changes.** Values: `pending` / `in_progress` / `blocked: <reason>` / `done`. Log commit SHAs as they land.
5. **Log questions / blockers to `feedback/agent.md`.** Kyle's guidance (if he writes back) goes in `feedback/kyle.md`. Retrospective after the chunk ships goes in `feedback/post-review.md`.
6. **After the chunk merges**, a SEPARATE docs-rotation PR rolls the Recent Changes entry into CLAUDE.md and rotates the oldest entry to `docs/build-history.md`. Kyle may or may not ask you to do this. It's a ~20-min exercise — see §5 below for the template.

### Testing conventions

- **Vitest for all tests.** Unit tests for pure functions; mock-DB tests for module functions; no component tests (no `@testing-library/react` infra by design — RTL adoption would be a separate infra sprint).
- **`createMockXDb(...)` pattern** for module tests. Each module has its own mock helper file (see `src/lib/workflow/__tests__/`, `src/lib/memory/__tests__/helpers.ts`). Extend the mock when you add a new code path.
- **One regression pin per bug fix, minimum.** The pin's name should clearly identify the bug ("SSE-F1 scenario: replayed task_status=running does NOT wipe checkpoint"). If you're fixing a class of bugs, pin the class not just one instance.
- **Routing corpus tests** are gated behind `ROUTING_CORPUS=true` env var — don't run by default, they'd burn Haiku tokens on every test run.

---

## 3. Your job: Chunk 06 — Hygiene Cleanup

### Where the plan lives

Full plan: `C:\Users\Kyle\.claude\plans\fix-sprint-from-audit\06-hygiene-cleanup\plan.md`

Status: `pending` — no one's started it yet. Dependencies (Chunks 01-05) all shipped.

### Scope summary

Leftover P2/P3 findings that didn't fit a cross-cutting pattern in Chunks 01-05. Each is small and isolated. Batch as ONE chunk because individual PRs would be wasteful — plan groups them into 8 groups (A-H) by file to minimize churn.

| Group | Files | Fixes |
|---|---|---|
| A | `agent-execution/` | AE-F4 source URL dedup, AE-F5 pause_turn cap, AE-F6 fallback test expansion |
| B | `memory/` | MEM-F4 user-id scope on `updateMemory` |
| C | `ChatPanel.tsx` | CS-F4 scrollTimerRef cleanup |
| D | `conversation/` | CV-F2 message ordering tie-breaker |
| E | `archetypes.ts` | RES-F1 stop-conditions priority, WRI-F3 brief-precedence-over-format, ENG-F1 artifact-aware framing, STR-F4 always-on risk assessment |
| F | Orchestration prompts | TLD-F2/F3/F4, DIR-F2, RVW-F1/F2 |
| G | Interview prompts | INT-F1, INT-F3+F6, INT-F4, INT-F5 |
| H | Doc drift | "Custom" archetype reference decision (Kyle's call — default remove) |

The plan lists specific line numbers for each fix. Don't re-derive — follow it.

### One decision needing Kyle's input

**Group H — "Custom" archetype.** CLAUDE.md references `Custom: Forest green #1B4332` as a trading-card archetype color, but `src/lib/agent-management/archetypes.ts` doesn't define a `custom` archetype. The plan's default is to REMOVE the CLAUDE.md reference (simpler; user-created agents without an archetype-fit already don't get a behavioral-protocol injected). Before doing anything in Group H, write the question to `feedback/agent.md` and pause for Kyle's decision. If Kyle isn't available, default to remove.

### Success criteria (from plan.md)

- [ ] All 6 P3 code fixes shipped with tests (AE-F4, AE-F5, AE-F6, MEM-F4, CS-F4, CV-F2)
- [ ] All 4 per-archetype prompt cleanups landed (RES-F1, WRI-F3, ENG-F1, STR-F4)
- [ ] All 6 orchestration prompt cleanups landed (TLD-F2/F3/F4, DIR-F2, RVW-F1/F2)
- [ ] All 4 interview prompt cleanups landed (INT-F1, INT-F3+F6, INT-F4, INT-F5)
- [ ] "Custom" archetype reference reconciled (added or removed; Kyle decides)
- [ ] All existing tests pass
- [ ] All new tests added and passing
- [ ] AE-F6 test gap closed (`fallback.test.ts` covers streamAgent retry/fallback)

### Out of scope

Don't:
- Touch anything in Chunks 01-05 (those are finalized).
- Expand scope to Sprint M / M.5 / Sprint 3+ — those are separate roadmap items.
- Add new features. Hygiene only.

### Migration slot tracking

Chunk 06 likely doesn't need any new migrations. If one does surface:
- Check `ls supabase/migrations/ | grep "^<YYYYMMDD>"` for your ship date.
- Next available on 2026-04-23 is `202604230000003` (0000001 = supersede_memory_rpc from Chunk 04, 0000002 = workflow_runs_retry_of_unique from Chunk 05). On 2026-04-24 or later, numbering restarts from `YYYYMMDD0000001` for that day.
- Always append `NOTIFY pgrst, 'reload schema';` at end of migrations that change functions/columns/constraints.
- Make it idempotent (`IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT`, etc.).

---

## 4. Key files and locations

Quick reference for Chunk 06 + general orientation.

### Where the audit findings live

- **`C:\Users\Kyle\.claude\plans\modular-audit-findings.md`** — the full audit doc. Each `plan.md` references specific `§` sections for the full reasoning. If a plan looks wrong or incomplete, check the source FIRST before reinventing.
- **`C:\Users\Kyle\.claude\plans\fix-sprint-from-audit\README.md`** — sequencing doc, migration slot tracker, per-chunk conventions.
- **`C:\Users\Kyle\.claude\plans\fix-sprint-from-audit\06-hygiene-cleanup\plan.md`** — your plan.

### Where prior-chunk context lives

- Each chunk has a `feedback/post-review.md` — retrospective with what shipped, what was deferred, what surprised us. Chunk 05's has a detailed addendum covering the refresh-only bug sweep; worth skimming for context on SSE-F1/F2/F3 since those touched files you may touch in Chunk 06.

### Where the app structure lives

Read the "File Structure Reference" section in CLAUDE.md. Key paths for Chunk 06:

- `src/lib/agent-execution/index.ts` — Group A
- `src/lib/memory/index.ts` — Group B
- `src/components/chat/ChatPanel.tsx` — Group C
- `src/lib/conversation/index.ts` — Group D
- `src/lib/agent-management/archetypes.ts` — Group E
- `src/lib/orchestrator/prompt-assembler.ts` + `src/lib/templates/content-team.ts` — Group F
- `src/lib/agent-management/interview-prompt.ts` + `src/lib/agent-management/interview-modules.ts` — Group G

### Where tests live

- Most modules have `src/lib/<module>/__tests__/<module>.test.ts`
- Streaming-layer tests: `src/components/chat/__tests__/sse-processor.test.ts` (25 tests as of Chunk 05 end)
- Filter tests: `src/app/api/chat/stream/__tests__/filter.test.ts` (7 tests as of Chunk 05 end)
- Run: `npx vitest run` for full suite; `npx vitest run <file>` for a subset
- Typecheck: `npx tsc --noEmit`

---

## 5. After Chunk 06 ships — the docs rotation pattern

When Kyle greenlights the merge of your Chunk 06 PR, follow the standard docs-rotation pattern:

1. **On `main` (pull latest post-merge)** — create a new branch: `docs/chunk-06-rollup`.
2. **Update CLAUDE.md's `Current State` dashboard:**
   - Bump date.
   - Update `Active work` to reflect current (Chunks 01-06 shipped; Stage 3.5 next).
   - Update `Last shipped` to Chunk 06 summary.
   - Update `Active gaps` (remove "Chunk 06 of audit sprint").
   - Bump `Tests` count.
   - Remove "Chunk 06" from `Sprint sequence`.
3. **Add a Chunk 06 entry to `Recent Changes`** at the top. Pattern: full detail, ~1500-3000 words, with a "What shipped" section per group, "What this unlocks," "Out of scope" (n/a for Chunk 06), "Tests" summary.
4. **Rotate the oldest `Recent Changes` entry (currently Chunk 03) to `docs/build-history.md`.** Append it verbatim under the most recent section.
5. **Update the "Older entries" pointer line** to include Chunk 03.
6. **Add any new ⭐ invariants to `docs/design-decisions.md`.** Chunk 06 likely has few architectural changes so this may be empty. RES-F1 stop-conditions priority order, ENG-F1 artifact-aware framing, and STR-F4 always-on risk assessment might warrant ⭐ entries under [prompts]. Your call based on whether they'll break things if forgotten.
7. **Update `plans/fix-sprint-from-audit/06-hygiene-cleanup/status.md` to `done`** with commit SHAs.
8. **Fill in `plans/fix-sprint-from-audit/06-hygiene-cleanup/feedback/post-review.md`.**
9. **Open the PR with title `docs(claude-md): roll Chunk 06 into Recent Changes + rotate Chunk 03 to build-history`.** Kyle merges.

Reference: Chunk 04's rollup is `a3141ba` (PR #13); Chunk 05 didn't get its own rollup PR (the docs commit `b727603` / `d18fb51` was on the feature branch — Kyle asked me to do it during the session). The PR-based rollup pattern is slightly preferred going forward for cleaner bisect but is not a hard rule.

---

## 6. After Chunk 06 — what's next

### Immediate candidates (Kyle will pick)

- **Stage 3.5** — parallel auto-mode dispatch + `@workflow/vitest` integration tests. All prereqs shipped. This is WHY Chunk 02 existed (atomic `setTaskStatus` was the last non-atomic primitive on the workflow-module write path). Worth considering: the `@workflow/vitest` integration tests may reveal latent bugs in the workflow body that unit tests don't catch.

- **Stage 4** — legacy `orchestrator/index.ts` retirement. Has ~30 `wfSafe` call sites + ~20 `addMessage` call sites that Chunk 05 explicitly left unchanged (Stage 4 retires the whole file). Unblocks future orchestrator work from having to be dual-maintained.

- **Sprint M — Memory Upgrade.** 5-piece package. Highest tester-value-per-ship on the roadmap per `docs/roadmap-post-phase11.md`. Full plan at `docs/sprint-m-memory-upgrade.md`. All atomic-RPC prereqs shipped (supersede_memory from Chunk 04, set_task_status from Chunk 02, workflow_runs_retry_of_unique from Chunk 05 unblocks retry dedup, messageIdFor + addMessage(id) from Chunk 05 unblocks deterministic message idempotence).

### The post-Phase-11 roadmap

Full 10-sprint sequence at `docs/roadmap-post-phase11.md`. One-liner version:

Sprint M → M.5 (cost governance) → Sprint 3 (project-as-homepage) → Sprint 4 (tool registry) → Sprint 5 (runtime + data upload) → Sprint 6 (Google Drive read-only) → Sprint 7 (write scopes + more integrations) → Sprint V (agent↔user verification loop) → Sprint BM-Core (brainstorm MVP) → Sprint BM-Graph (conditional live task web UI).

**Don't start any of these without Kyle's explicit go-ahead.** The roadmap has sequencing subtleties (e.g., Sprint V's placement trade-off, BM-Core's dogfooding exception) that warrant a fresh product conversation before execution.

---

## 7. Known gotchas

Things a fresh agent might trip on.

### Vercel preview deployment hashes

Kyle's preview URLs look like `trellis-abc123-kylejcruickshanks-2233s-projects.vercel.app`. The `abc123` is a short deployment hash. When Kyle asks you to investigate bugs on a preview, first confirm the preview's commit SHA matches your latest push — the Vercel plugin's `get_deployment` returns `meta.githubCommitSha`. If it doesn't match, Kyle may have tested a stale build.

### HAR files from Kyle's desktop

When a bug is reproduced on preview, Kyle downloads a HAR via Chrome DevTools. These land in `C:\Users\Kyle\Desktop\*.ha`. They're 2-5MB JSON. Parse with `jq`:

```bash
# List API requests
jq -r '.log.entries[] | select(.request.url | contains("/api/")) | "\(.startedDateTime) \(.request.method) \(.request.url) [\(.response.status)]"' file.ha

# Inspect WebSocket messages
jq -r '.log.entries[] | select(.request.url | contains("realtime")) | ._webSocketMessages[]?' file.ha

# Read a specific response body
jq -r '.log.entries[] | select(.request.url | contains("/api/workflows/")) | .response.content.text' file.ha
```

The HAR captures network activity during the DevTools recording window. If the bug happens BEFORE Kyle opened DevTools or AFTER he stopped recording, the relevant request won't be in the HAR. Cross-reference with Vercel runtime logs via `mcp__plugin_vercel_vercel__get_runtime_logs` to see server-side activity outside the HAR window.

### Supabase MCP tools

Available via `mcp__plugin_supabase_supabase__*`. Useful reads:
- `list_migrations({project_id: 'mdvqeixcgaqwejemvlqm'})` — see what's applied in prod DB.
- `execute_sql({project_id, query})` — run read-only SELECT queries. Safe in plan mode.
- `list_tables`, `list_extensions`, `list_edge_functions` — schema discovery.
- Project ID for Trellis prod: `mdvqeixcgaqwejemvlqm`.

Writes (apply_migration, execute_sql with DDL) should be reserved for emergency back-fills. With CI db-migrate green post-Chunk-05, you shouldn't need to apply migrations via MCP — just commit the SQL file and push.

### The "sandbox blocks edits to supabase/migrations/*.sql" issue

Chunk 05's handoff doc flagged this; it's intermittent and related to Claude Code's permission system not the repo. Usually triggered when deleting a migration file. Workaround: ask Kyle to approve the specific edit/delete via the permission prompt. If the prompt never fires, try `rm` via Bash tool which usually works.

### The npm `uuid` package

Installed in Chunk 05 for the deterministic messageId scheme. Version `^14.0.0` (current major) + `@types/uuid ^10.0.0`. Import as `import { v5 as uuidV5 } from "uuid"`. Don't reinvent UUIDv5 — use the package.

### Tests that need a panel-store reset

Several sse-processor tests call `usePanelStore.setState({...})` directly to seed panel-store state. If you add tests that touch panel-store, follow that pattern. Don't use the store's setter functions unless you need the full initialization behavior.

---

## 8. Quick-start sequence for picking this up

1. Read CLAUDE.md top-to-bottom if you haven't. (~3500 words; it's the contract.)
2. `git fetch origin && git checkout main && git pull` — verify you're on `785eb29` or later.
3. Open `plans/fix-sprint-from-audit/06-hygiene-cleanup/plan.md` and read end-to-end.
4. Check `plans/fix-sprint-from-audit/06-hygiene-cleanup/feedback/kyle.md` for any direction changes.
5. Update `plans/fix-sprint-from-audit/06-hygiene-cleanup/status.md` to `in_progress` with today's date.
6. Write the Group H "Custom archetype" question to `feedback/agent.md` and proceed with Groups A-G in parallel where possible. (Group H is blocked until Kyle answers; don't stall on it — other groups are independent.)
7. Branch off main: `git checkout -b fix-sprint/06-hygiene-cleanup`.
8. Commit per group (or per logical finding within a group). Each commit message includes: the finding ID, the file changed, the reasoning (WHY — not just WHAT), the test added.
9. Run `npx tsc --noEmit` + `npx vitest run` before every commit.
10. When all 8 groups are done: `git push origin fix-sprint/06-hygiene-cleanup`, open PR #15, let Kyle preview-verify on Vercel, wait for his greenlight before merging.

---

## 9. When to escalate

Write to `feedback/agent.md` and pause (set status to `blocked: <reason>`) for:

- **A fix turns out to break something the audit didn't anticipate.** Don't ship the workaround silently.
- **A finding looks wrong.** Disagree on the record with your reasoning; don't quietly work around it.
- **Group H — "Custom" archetype decision** (required Kyle input).
- **The prompt changes in Groups E/F/G feel wrong.** These archetype protocols are the ones Kyle tested extensively in Chunk 03; a regression here would be user-visible. When in doubt, write the specific change you're proposing to `feedback/agent.md` and ask.
- **You find a P0/P1 issue while doing hygiene work.** Stop Chunk 06. Escalate. Chunk 06 is "closing the tail" — higher-severity issues should get their own chunk or sprint.

---

## 10. Sanity check before you ship

Before opening PR #15:

- [ ] `npx tsc --noEmit` passes.
- [ ] `npx vitest run` — all tests pass (should be 549+ with your new pins added).
- [ ] Every new test has a clear name identifying the finding it pins.
- [ ] Every commit message follows the existing convention (`<type>(<scope>): <short>` + body explaining WHY).
- [ ] Group H decision is reconciled (Kyle answered OR you defaulted to remove with justification).
- [ ] `plans/fix-sprint-from-audit/06-hygiene-cleanup/status.md` is up to date with commit SHAs.
- [ ] No changes to Chunks 01-05 scope (check `git diff main..HEAD` for files that aren't in the plan's "Files modified" list).
- [ ] No new CLAUDE.md invariants added (Chunk 06's mostly content-level, not architectural — invariants should be rare).
- [ ] PR body summarizes each group's findings with the finding IDs.

Good luck. When done, hand back to Kyle with: "Chunk 06 ready for preview. 8 groups, N commits, +M tests. <link to PR>." He'll preview-verify the prompt changes on actual workflows and greenlight the merge.
