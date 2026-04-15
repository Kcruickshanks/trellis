# Routing & Orchestration Audit

*Branch `fix/prior-work-and-run-history` — Apr 14, 2026*

Over five iterations we've patched routing/orchestration bugs that each looked unique. They aren't. They're all the same shape: **a decision or an event is committed with incomplete identity, and the consequence surfaces downstream.** This audit maps the pipeline, diagnoses Riley-vs-Morgan and the tab-switch bug, and recommends one architectural change to kill the pattern instead of the next symptom.

---

## 0. Questions for Kyle (answer first)

1. **What does your real team look like, and what trigger phrases did you write during each interview?** I need this because three different paths could have produced Riley (router silent pick, router confused by triggers, silent fallback to `specialists[0]`), and without your team shape I can't rule them out.
2. **In your Riley test, was "make it less AI-like" the whole message, or something longer?** Haiku's behavior on a 4-word follow-up is very different from a sentence with a clear verb.
3. **Did Riley kick off instantly, or did you see "Thinking…" for ~300ms?** The pre-check (an extra Haiku call) only runs when the router said `direct`. An instant dispatch means the router went straight to `single_agent` and the pre-check never had a chance to intervene.

---

## 1. Architecture diagram

```
[1] chat POST (route.ts:77) — forwards {message, activeRunId, executionMode}
         │
         ▼
[2] handleMessage (index.ts:215)
    ├── loads: conv, messages, PCP, priorRuns, workspaceContext
    ├── starts embedding in parallel with routing
    │
    ▼
[3] router.classifyIntent (Haiku) ← message, history[-10], lastAgentId
    │  COMMITS: intent + agentId     NO PCP, memory, workspace context
    │
    ├─► direct ──► [4] pre-check (Haiku) ← +PCP, +memory, no workspace
    │              COMMITS: answer | dispatch(agentName, task)
    │              ├── answer  → team lead stream (+workspaceBlock)
    │              └── dispatch → name-lookup → handleSingleAgent
    │
    ├─► single_agent ──► handleSingleAgent(decision.agentId)
    │                    ├── SILENT FALLBACK: invalid id → specialists[0]
    │                    ├── decomposeTask([agent], workspace summary)
    │                    │       ↑ only 1 specialist in scope → CAN'T RE-ROUTE
    │                    └── stream + review → revision ALWAYS to same agent
    │
    └─► team ──► handleTeam → decompose(all) → sequential | parallel → review
```

Everything below `[2]` writes into `workflow_runs` via `wfSafe(runId, …)` (per-run serialized). Every SSE event streams to ChatPanel's `handleSend` closure. **None of the streaming events except `workflow_run_id` carry the runId they belong to.**

---

## 2. The 7 decision points + the SSE protocol

| # | Decision | Location | Has | Missing |
|---|---|---|---|---|
| 1 | Router intent + agentId | `router.ts:141` | message, history[-10], lastAgentId, specialist list (w/ triggers) | PCP, memory, **workspace context**, archetype rules |
| 2 | Pre-check confirm/dispatch | `index.ts:440` | +PCP, +memory, roster by name | **workspace context**, agentIds (tool returns `agentName` only), triggers |
| 3 | Pre-check failed-dispatch gap | `index.ts:475` | substring match on name | — (best-effort guess) |
| 4 | Decomposition brief writing | `prompt-assembler.ts:558` | message, history[-6], memory, workspace summary (200 ch/output) | **Full specialist pool on `handleSingleAgent` path** — it's handed `[agent]` only (`index.ts:851`), so it can't re-route even when it sees the mismatch |
| 5 | Decomposition brief parsing | `prompt-assembler.ts:609` | raw tool output | Drops invalid agentIds silently → synthetic brief downstream |
| 6 | `handleSingleAgent` agent resolution | `index.ts:813-815` | `find(…) ?? specialists[0]` | **Fires silently — no log, no telemetry.** On the default team, `specialists[0]` is Riley. |
| 7 | Revision dispatch | `index.ts:705` | `specialistOutputs[last].agentId` | Cannot switch specialist — revision goes back to whoever produced the (possibly wrong) original output |

### SSE event protocol

| Event | `runId`? | `agentId`? | Panel store mutates by |
|---|---|---|---|
| `workflow_run_id` | ✓ | — | `appendToRunHistory` |
| `decomposition` | ✗ | per-brief `agentId` | `setBriefs` + `beginNewRun` (reads `runHistory.at(-1).id`) |
| `agent_start` | ✗ | ✓ | `addSpecialistTab(agentId)` |
| `text` | ✗ | **✗ (closure `currentSpecialistAgentId`)** | `updateSpecialistTabContent(currentSpecialistAgentId)` |
| `agent_text` | ✗ | ✗ (name only) | parallel: lookup by `agentName` |
| `tool_activity` | ✗ | ✗ (closure) | `addToolActivity(currentSpecialistAgentId)` |
| `source_url` | ✗ | ✓ parallel / ✗ sequential | `addSourceUrl(agentId ?? currentSpecialistAgentId)` |
| `task_status` | ✗ | ✓ | `setTaskStatus(agentId)` |
| `agent_done` | ✗ | ✗ (name only) | `setSpecialistTabDone` via name lookup |

The panel store's `specialistTabs` array is keyed by `agentId` alone — **there is no concept of "which run owns this tab"**, so any streaming mutation lands on whichever run is currently displayed.

---

## 3. Failure mode catalogue

Ranked by frequency × visibility. Unless noted, citations are `src/lib/orchestrator/index.ts`.

1. **Silent fallback to `specialists[0]` in `handleSingleAgent` (line 814).** Highest severity. When the router returns `single_agent` with no agentId, a stale id, a hallucinated id, or a name-instead-of-id (a common Haiku mistake), the code silently picks the first specialist. No log. **This is very likely Kyle's Riley bug** — the Content Team has Riley at index 0.
2. **Streaming events corrupt the panel on run-pill click mid-stream.** High. User clicks an older pill while a run is streaming. `hydrateFromRun` replaces `specialistTabs`; the closure's `currentSpecialistAgentId` keeps firing `updateSpecialistTabContent(agentId, …)` into the new array. If the clicked run has a tab with the same `agentId` (common — agents are persistent across runs), the streaming text overwrites the clicked run's content in the panel store (not the DB). Hard refresh restores from `workflow_runs`.
3. **Pre-check never runs on `single_agent` or `team` paths.** Medium. The team lead — the only decision point with PCP + memory + workspace summary + full team roster — is consulted *only* when the router said `direct`. If the router confidently picks the wrong specialist, the safety net is bypassed entirely.
4. **Revision dispatch is frozen to the original specialist** (line 705). Medium. On `revise`, feedback goes back to whoever produced the original output — even if that was the wrong agent. User has no recovery beyond "start over."
5. **Decomposition sees the workspace summary but can't act on it** when called from `handleSingleAgent` (line 851 passes `[agent]`). Low-medium. Haiku reads "Morgan wrote the blog" in the summary, is asked to write a brief for Riley, and either writes Riley a nonsense brief or dutifully routes the wrong work to the wrong agent.
6. **Trigger phrases are a hint the user thinks is a filter** (`router.ts:46-97`). Low frequency, high user-surprise. The router's system prompt tells Haiku triggers are hints, not filters — but users write them during the interview as if they were filters. Pre-check, decomposition, and team-lead direct answer never see triggers at all.

---

## 4. Riley diagnosis

**Most likely path (≈80% confidence):** the router returned `intent="single_agent"` with a bogus or missing `agentId`, so `handleSingleAgent` hit the silent fallback at line 814 and picked `specialists[0]`. The Content Team puts the Researcher at index 0 (`templates/content-team.ts:50`). This pattern is **indistinguishable from "the router chose Riley on purpose"** in today's logs — which is exactly why the bug has been hiding.

The iteration-3 `[diag]` logs confirm Riley *was* dispatched, but there is no log that distinguishes "router explicitly picked Riley" from "fallback fired." Closing that gap is Fix #3 below — it's also the only useful log for diagnosing the next routing bug.

**Alternatives I can't rule out without Kyle's team shape:** (a) trigger bias — if Riley's triggers include "analysis" or "look into," Haiku may have matched "less AI-like" as research meta-work; (b) archetype misclassification — the archetype reference at `router.ts:67` maps "investigate / look into" → researcher, and short phrases are exactly where Haiku overreaches; (c) `team` intent downgraded — unlikely given "Riley alone," but `intent=` in the line-356 log would settle it.

**Vercel log checklist for a reproduction:** `[orchestrator] router: intent=…` (line 356) confirms which branch fired; `[diag] dispatch Riley (single_agent)` confirms Riley was the dispatched agent; **missing** is `[orchestrator] final dispatch: via=router|fallback`, which is the only log that would distinguish "router picked Riley" from "fallback did." Fix #3 below adds it.

## 4b. Tab-switch diagnosis

Kyle watches **Run A** stream (Morgan writing). `specialistTabs = [{agentId:"writer", content:"…"}]`. He clicks a pill for **Run B** (older, also had a Morgan output).

1. `hydrateFromRun(runB)` replaces `specialistTabs` with Run B's tabs. `activeRunId = runB.id`.
2. Next `text` event for Run A arrives. The closure's `currentSpecialistAgentId` is still `"writer"` (ephemeral closure state, untouched by the click). The 80ms flush timer fires `updateSpecialistTabContent("writer", accumulated)`.
3. The panel store finds the `agentId === "writer"` tab in the *current* array — now Run B's writer tab — and overwrites it with Run A's in-progress stream.
4. Kyle sees Run B's writer tab changing under him. Run B's real content is lost *from the panel store* (the DB row is untouched — which is why hard refresh restores both).

Within-run tab switching is less dramatic: the user switches to Casey while Morgan streams → Morgan's text keeps landing on Morgan's (invisible) tab, and switching back shows the correct state. No corruption, just UX noise.

**Root cause:** mutations are keyed by `agentId`, and `agentId` is not unique across runs. The "closure tracks the streaming specialist" hack worked when the panel could only show the current run; it breaks the moment the user can navigate to a different run mid-stream.

---

## 5. Three architectural options

Each must fix BOTH the routing asymmetry AND the SSE identity problem. A fix that only addresses one is incomplete.

### Option A — Unified `RoutingContext` + `runId` on every SSE event  *(RECOMMENDED)*

Build one `RoutingContext` at the top of `handleMessage` bundling: message, history, PCP, per-archetype memory closure, workspace context, team roster, `lastAgentId`, conversation/project/session ids. Thread it into router, pre-check, decomposition, and both dispatch handlers. Every `OrchestratorEvent` variant gains a required `runId`, carried through ChatPanel's SSE loop. Panel store keys `specialistTabs` by `(runId, agentId)` instead of `agentId`; `hydrateFromRun` stops replacing in-flight state.

- **Preserves:** Haiku router (speed), modular monolith rules, every pinned test.
- **Blast radius:** ~12 files, ~500 LOC, mostly mechanical threading. Splits cleanly into 5 commits (see §6).
- **Risk:** panel-store rekey must not regress hydration tests. Review surface is the biggest of the three — manageable if we split the commits.
- **Why not:** it doesn't *reduce* the LLM-call count in the pipeline.

### Option B — Minimal hardening (silent-fallback kill + `runId` only)

Keep the pipeline unchanged. (1) Add a final-dispatch log. (2) Kill `handleSingleAgent`'s silent fallback — invalid agentId throws, `handleMessage` catches and degrades to `handleDirect` with a user-visible "couldn't figure out who to route that to" message. (3) Router validates its own `agentId` against the team roster before returning. (4) SSE events gain `runId`; panel store filters.

- **Blast radius:** ~7 files, ~150 LOC. Smallest PR.
- **Risk:** smallest. Preserves every existing behavior.
- **Limitation:** doesn't fix pre-check's workspace blindness, doesn't unify the three "what is the user referring to" signals, doesn't improve trigger-phrase behavior. **Fixes Riley and the tab-switch, but the next context asymmetry is still waiting to surface.**

### Option C — Merge router + pre-check + decomposition into one Sonnet call

Delete the Haiku router. Replace the 3-Haiku chain with one Sonnet call on the team lead that produces `{ route, briefs, kickoffMessage, title }` in one forced tool use. Team lead sees everything (PCP + memory + workspace + full roster + triggers). SSE envelope still needed separately.

- **Blast radius:** ~10 files, ~400 LOC (mostly deletes).
- **Risk:** adds ~1.5s of latency per message (Sonnet vs Haiku), ~10× cost per routing decision (~$0.005 vs $0.0004). Directly contradicts `feedback_speed_optimization.md`.
- **Upside:** simplest mental model. One LLM owns all decisions.
- **Why not:** the "feel smart" moat isn't worth 1.5s per message, and Kyle has already pushed back on sequential LLM latency.

**Recommendation: Option A.** It fixes the pattern, not the symptoms, without sacrificing speed. Option B is the right answer only if you want to patch today and defer the real fix — but every iteration of this bug-class has been a patch, and we keep paying the same cost. Option C violates the speed preference.

---

## 6. Prioritized fix list (Option A, commit-by-commit)

| # | Commit | What it changes | Bugs killed | Verified by |
|---|---|---|---|---|
| 1 | `feat: runId on every SSE event + panel rekey by (runId, agentId)` | Add required `runId` to all streaming `OrchestratorEvent` variants. Thread from `handleMessage` into every yield and through the ChatPanel closure. Panel store `specialistTabs` rekeyed. | Tab-switch corruption (§3 #2). Invisible-tab UX noise. | New panel-store tests: pill-click mid-stream preserves both runs. |
| 2 | `refactor: extract RoutingContext bundle` | Introduce `RoutingContext` type, build it at `handleMessage` entry. No behavior change — replace multi-parameter threading with a single context object. | — (refactor, sets up 3-5). | Existing 316 tests pass unchanged. |
| 3 | `fix: validate router agentId + final-dispatch log` | Router validates its own `agentId` against the roster before returning; invalid → downgrade to `direct` with a routing-failure reason. Kill `handleSingleAgent`'s silent fallback: invalid agentId now falls through to `handleDirect`. Add `[orchestrator] dispatch: agent=X via=router\|precheck\|fallback` log. | Riley-via-fallback (§3 #1). Future "wrong specialist, no trace" bugs become diagnosable. | New tests: invalid agentId → direct fallback; log captures via= tag. |
| 4 | `feat: router + pre-check see workspace summary` | Thread `workspaceDecompositionPreview` into `assembleDirectIntentCheck` and into `router.ts`. Both now see the 200-char-per-output summary decomposition already gets. | Router picks wrong specialist for "revise this" follow-ups. Pre-check answers "what's in this blog post?" correctly. | New tests: router follow-up binds to pinned run's producer. |
| 5 | `feat: pre-check always runs, returns agentId` | Pre-check runs on `direct`, `single_agent`, AND `team` (still Haiku, ~300ms). Re-shape `resolve_direct_intent` tool to return `agentId` not `agentName`. Pre-check becomes the routing override layer. | Router silent pick of wrong specialist on `single_agent` path. Name-lookup fragility. Recovery affordance: pre-check can re-route before dispatch. | New test: router picks Riley, pre-check overrides to Casey. |

Each commit: 1-3 hours, self-contained, clear failing test before and passing test after.

---

## 7. Instrumentation gap report

Even if you defer the structural changes, these logs make the next routing bug 10× faster to diagnose:

- **No final-dispatch log + no log on silent fallback.** Line 904's `[diag] dispatch Riley…` fires *after* agent resolution but never records *how* the agent was selected. Wrap line 815's `??` with `console.warn('[orchestrator] agentId=%s invalid — fallback to %s', …)` and add `[orchestrator] final dispatch: agent=X, via=router|precheck|fallback, runId=Y`. One-line change, high value.
- **No metric for router accuracy.** `precheck_confirmed` / `precheck_overridden` counters exist on `sessions` (migration `20260407_001`) but there's no equivalent for "router picked X, pre-check agreed." Add a `router_override` session counter.
- **No counter for the decomposition dark-path.** Lines 886 / 1111 warn when the synthetic fallback fires, but no counter — we can't tell if this is 1% or 30% of dispatches.
- **Sequential path never yields `source_url` at the SSE level** (line 1207-1217 writes only to workflow). Protocol gap, not a log gap — add the yield.
- **Keep the iteration-3 `[diag]` logs** until Option A ships. They're the only thing making this audit possible.
