# Trellis — Build History

Full detail on shipped phases and sprints. CLAUDE.md keeps the last ~3 sprints in its "Recent Changes" section; older entries live here.

**Current: Sprint 2, Voice Block + Auto-Migration, and WDK Stage 1 live in CLAUDE.md. Everything below is archive.**

## Index

- [Phase 1 — Skeleton + Design Tokens](#phase-1--skeleton--design-tokens)
- [Phase 2 — Chat Shell](#phase-2--chat-shell)
- [Phase 3 — First LLM Integration](#phase-3--first-llm-integration)
- [Phase 4 — Hardcoded Team + Orchestrator](#phase-4--hardcoded-team--orchestrator)
- [Phase 5 — Database + Persistence](#phase-5--database--persistence)
- [Phase 6 — The Interview + Trading Cards](#phase-6--the-interview--trading-cards)
- [Phase 6b — Onboarding + Team Lead + Review System](#phase-6b--onboarding--team-lead--review-system)
- [Phase 7 — Memory + Sessions + Cross-Conversation Intelligence](#phase-7--memory--sessions--cross-conversation-intelligence)
- [Phase 7b — Agent Tools + Archetype Interviews + Streaming Performance](#phase-7b--agent-tools--archetype-interviews--streaming-performance)
- [Phase 7c — Research Quality + Routing Simplification](#phase-7c--research-quality--routing-simplification)
- [Phase 8a — Memory Intelligence + Token Budgeting + Pre-check Telemetry](#phase-8a--memory-intelligence--token-budgeting--pre-check-telemetry)
- [Phase 8b — UX Polish + Cost Reduction + Platform Identity](#phase-8b--ux-polish--cost-reduction--platform-identity)
- [Phase 8c — Task Decomposition](#phase-8c--task-decomposition)
- [Phase 9a — Authentication](#phase-9a--authentication)
- [Phase 9b — Projects + Sidebar](#phase-9b--projects--sidebar)
- [Phase 9c — UI Polish](#phase-9c--ui-polish)
- [Phase 10a.1 — Workspace Panel Shell](#phase-10a1--workspace-panel-shell)
- [Phase 10a.2 + 10c — Task Visibility + Specialist Tabs](#phase-10a2--10c--task-visibility--specialist-tabs)
- [Phase 10 Sprint 1 — Foundation Fixes](#phase-10-sprint-1--foundation-fixes)
- [Phase 10 Sprint 2 — Workflow Persistence + Project UX](#phase-10-sprint-2--workflow-persistence--project-ux)
- [Chat Fixes + Retry Robustness (57f6b50)](#chat-fixes--retry-robustness-57f6b50)
- [Phase 11 — Routing Simplification + Skeleton-First Workspace UX](#phase-11--routing-simplification--skeleton-first-workspace-ux)
- [Sprint 1 — HITL Foundation](#sprint-1--hitl-foundation)
- [Sprint 2 — Interview Revamp + PCP Enrichment + Bug 7 Auto-Resume](#sprint-2--interview-revamp--pcp-enrichment--bug-7-auto-resume)

---

## Phase 1 — Skeleton + Design Tokens

Next.js + Greenhouse Minimal colors/fonts. ✅

## Phase 2 — Chat Shell

Chat UI with message list + input. ✅

## Phase 3 — First LLM Integration

Claude Sonnet streaming via SSE, markdown rendering. ✅

## Phase 4 — Hardcoded Team + Orchestrator

3 agents (Riley/Researcher, Morgan/Writer, Casey/Editor), Haiku intent routing (direct/single_agent/team), rich handoff envelopes, multi-bubble streaming. ✅

## Phase 5 — Database + Persistence

Supabase via JS client, teams/agents/conversations persist, anonymous identity, collapsible agent bubbles, conversation switcher. ✅

## Phase 6 — The Interview + Trading Cards

`agent-management` module with interview sessions, structured extraction via `[EXTRACT: {...}]` markers, 6 archetypes (Strategist, Engineer, Researcher, Communicator, Analyst, Creative), live card preview during interview, team roster page (`/team`) with trading card grid + agent detail panel. ✅

## Phase 6b — Onboarding + Team Lead + Review System

First-login detection → team lead interview (3 questions), Personal Context Profile (PCP) with 7 sections, team lead review + synthesis after every specialist workflow (approve/revise/ask_user), proactive gap detection with [CREATE_AGENT] button, structured agent fields (triggers, steps, gotchas), task-type-vs-domain routing, truncation detection, chat↔interview context passing. ✅

## Phase 7 — Memory + Sessions + Cross-Conversation Intelligence

Session system (server-side, 2hr timeout, token tracking), memory module (4 types: lessons, knowledge, habits, decisions), Voyage AI embeddings for semantic search, hybrid retrieval (semantic + keyword via RRF), memory injection into team lead prompts, inline memory detection during review, agent introduction system (`introduced` DB flag), team lead dispatch override (pre-check overrides router for contextual follow-ups), interview context passing from chat, specialist [CREATE_AGENT] guardrails, review step gets full conversation history + PCP, global tool use refactor (router/review/interview all use structured tool calls). ✅

## Phase 7b — Agent Tools + Archetype Interviews + Streaming Performance

Anthropic web search + web fetch (server tools, `allowed_callers: ["direct"]` required for Sonnet 4) for all agents, Exa neural search for Researchers only, task family branching in specialist interviews (researcher/writer/analyst/strategist), `task_family` stored on agents table, always-render-Markdown streaming with fade-in animation + blinking cursor, team lead self-introduction on first chat load, synthesis skip for single-agent approve, [SYSTEM: messages filtered from LLM history, parallel DB setup + fire-and-forget saves, memoized MessageBubble component, remark-gfm + @tailwindcss/typography for full Markdown quality. ✅

## Phase 7c — Research Quality + Routing Simplification

Archetype behavioral protocols (runtime-injected methodology rules per archetype, ~400 words for Researcher, ~200 words for others), research review backstop (review checks for source citations and tool use), centralized gap detection via router `missingRole` field (code-level guarantee, replaced 5 scattered prompt-based gap checks), pre-check switched to Haiku for faster direct responses, tool resolution bug fix (empty `tool_config` no longer overrides archetype defaults), sequential pipeline role scoping (downstream agents don't re-research; first agent gets task-scoping note), tool_activity UI transient (only latest shows, removed on stream end), agent intro messages include agent name/role/domain, synthesis step has no search tools (presents specialist work, doesn't re-research), loosened limits (MAX_TOOL_CONTINUATIONS 5→10, DEFAULT_MAX_TOKENS 4096→8192, web_search max_uses 5→10, web_fetch max_uses 3→8, Exa text 1500→3000 chars), terminal tool-use logging for debugging. ✅

## Phase 8a — Memory Intelligence + Token Budgeting + Pre-check Telemetry

Per-agent archetype-aware memory type filtering (`memory-selector.ts`: each archetype gets only the memory types relevant to its job), hard 800-token budget on memory injection (`buildMemoryBlock` in `prompt-assembler.ts`: lessons first, low-confidence capped at 5, budget is a parameter for test overrides), parallel embed + just-in-time per-agent memory retrieval (embedding starts in parallel with Haiku routing; each agent fetches its own filtered memories immediately before execution), pre-check telemetry via two session counters (`precheck_confirmed`/`precheck_overridden` on `sessions` table, atomically incremented via SQL function), 12 new tests covering archetype mappings, fallback behavior, agentId passthrough, and token budget enforcement. ✅

## Phase 8b — UX Polish + Cost Reduction + Platform Identity

Trellis platform awareness injected into all agent system prompts (specialists now answer "what is this tool?" correctly), interview "training data" language replaced with Exa-focused capability descriptions, team lead review status ("is reviewing...") removed (no ghost status when review leads to approve), pipeline synthesis replaced with brief 1-2 sentence closing (~95% cost reduction for approved Researcher→Writer tasks), rotating fun building phrases during agent finalization (12 contextual messages cycle every 2.5s), interview chat gets `streaming-content` fade-in animation matching chat behavior. ✅

## Phase 8c — Task Decomposition

Team lead decomposes requests into scoped task briefs via Haiku before dispatching specialists. Each specialist receives ONLY their brief (no raw message, no full history). Review compares output against the brief. Replaces Phase 7c pipeline scoping notes. "No promises" guardrail prevents team lead from hallucinating re-dispatch. Exa 30s timeout prevents agent execution hangs. Pipeline closing no longer re-decomposes the task. Silent `.catch(() => {})` replaced with console.warn logging (~30 instances). ChatPanel event handler fallback for unrecognized events. 19 new tests. ✅

## Phase 9a — Authentication

Supabase Auth (email/password with email confirmation) via `@supabase/ssr`. Cookie-based sessions replace anonymous ID headers. Next.js middleware protects routes (redirects to `/login`). Login page with Greenhouse Minimal design. Auth callback route for email confirmation. `getAuthenticatedUser()` helper replaces `X-Anonymous-Id` header extraction in all 12 API routes. `ensureUserByAuthId()` on user module bridges auth identity → app identity. `useAnonymousId` hook deleted. Sign-out button in chat header. Automatic Haiku fallback when Sonnet is overloaded (retry with primary model, then fall back). User-friendly error messages for API overload. ✅

## Phase 9b — Projects + Sidebar

Projects system (topic-based grouping for conversations/memories). `project` module with CRUD + `getOrCreateDefaultProject`. Collapsible sidebar (220px expanded, 56px icon rail) with project switcher, conversation list, team agent list, user area. Zustand workspace store persisted to localStorage. Soft memory scoping (+0.3 RRF boost for current project memories, cross-project still accessible). `ConversationSwitcher` retired. Chat and team pages wrapped in `SidebarLayout`. Interview stays full-screen. ✅

## Phase 9c — UI Polish

`sonner` toast notifications on key actions (delete, create, errors). Error boundaries (`error.tsx`) for chat, team, interview with Greenhouse Minimal design. Loading skeleton components for sidebar and team page. Design consistency: standardized focus rings (`/20` opacity), replaced hardcoded hex colors with design tokens (`bg-bg-elevated`, `bg-text-primary`, `bg-accent-soft/20`). ARIA labels on sidebar (`role="navigation"`, `aria-current`, `aria-expanded`). Page fade-in transitions (300ms). ✅

## Phase 10a.1 — Workspace Panel Shell

Three-column layout: Sidebar | Chat | WorkspacePanel. Collapsible right panel (280-900px, resizable via drag handle, default 360px). Panel state (open/closed, width, active tab) persisted via Zustand `panel-store`. Header shows active project name from workspace store. CSS transitions matching sidebar pattern. Panel only renders on `/chat` route. Toggle button in chat area top-right. Foundation for task visibility (10a.2+), document upload (10b), and specialist tabs (10c). ✅

## Phase 10a.2 + 10c — Task Visibility + Specialist Tabs

`decomposition` + `task_status` SSE events from the orchestrator populate a `TaskPanel` with archetype-colored brief cards. Specialist output streams exclusively to the workspace panel as `SpecialistTabContent` (no chat bubbles) with live Markdown, copy/export toolbar, and expandable source-transparency pills grouped by tool (web_search, web_fetch, Exa). `TabBar` with archetype indicators. Team lead review became a coach that guides users to review in the workspace rather than re-streaming specialist content. `agentMeta` on decomposition event carries archetype/role attribution. Shared `markdown-config.tsx` extracted from MessageBubble. ✅

## Phase 10 Sprint 1 — Foundation Fixes

Softened review research-quality check (judges content over citation format, `ToolCounts` tracked per-agent and threaded through all 3 dispatch paths). Fixed decomposition dark path — when Haiku returns null, both `handleTeam` and `handleSingleAgent` now synthesize minimal briefs and emit the `decomposition` SSE event so the workspace panel doesn't silently render empty while specialists run. `executionMode` (auto | interactive) wired client → server through `BodySchema` + ChatPanel POST + panel-store — Sprint 4 will add the countdown gate. Parallel path gained the missing `tool_call` chunk handler alongside tool-count tracking. ✅

## Phase 10 Sprint 2 — Workflow Persistence + Project UX

New `workflow_runs` table + `workflow` Layer 2 module with `createRun`, `setBriefs`, `setTaskStatus`, `appendSpecialistOutput`, `updateSpecialistContent`, `addToolActivity`, `addSourceUrl`, `markSpecialistDone`, `setReview`, `finalize`, `getRunById`, `getRunsByConversation`, `getLatestForConversation`, `abandonStaleRunning`. Orchestrator instrumented with per-dispatch run tracking; content updates debounced to ~2/sec/agent. New API routes `GET /api/workflows/[id]` and `GET /api/workflows/conversation/[id]`. Panel hydration on conversation load — `loadMessagesAndHydrateWorkflow` fetches runs and calls `hydrateFromRun(runs[0])`. `HydratableRun` shape + `activeRunId` in panel store. "View in workspace" pills replace specialist chat bubbles when a conversation has persisted runs. Project-switch clears the panel. ✅

## Chat Fixes + Retry Robustness (57f6b50)

Six compound fixes squashed.

**(a) Project routing stale closure** — `handleSend` now reads `useWorkspaceStore.getState().activeProjectId` at send time (same pattern as `executionMode`); the `projectId` prop was dropped from `ChatPanel`/`chat/page.tsx`.

**(b) Workflow pill linkage** — new `messages.workflow_run_id` column + optional backfill migration, specialist save sites stamp it, `MessageBubble.handlePillClick` fetches the specific run via `/api/workflows/[id]` and calls `hydrateFromRun`.

**(c) Per-run serialized workflow write queue** — `wfSafe(runId, fn)` with a `Map<string, Promise<void>>` chain per run prevents JSONB read-modify-write races on `workflow_runs.specialist_outputs` that were silently dropping specialists in multi-agent dispatches.

**(d) Mid-stream retry guard narrowed** from `yieldedContent` to `yieldedText` — non-text yields (`server_tool_start`, `tool_call`, `source_url`) can now retry through the fallback chain even after they've been emitted.

**(e) Broadened `isTransientError`** helper covers overloaded, rate limit (429), 5xx, and network errors (ECONNRESET/ETIMEDOUT/socket hang up/fetch failed/aborted) — used by both `executeAgent` and `streamAgent`.

**(f) Degraded-graceful exit** — when a transient error hits mid-stream AFTER text has been committed, `streamAgent` yields `truncated` and returns cleanly instead of hard-throwing, so the caller's existing truncated-handling path preserves partial content.

**(g) Team Lead brief closing rewired** through `assembleSynthesisHandoff(briefMode=true)` — previously the closing had a stale "visible in chat bubbles above" prompt and zero context, causing "I don't see any specialist work" hallucinations; now it receives real outputs + history + 1-2 sentence cap.

Tests: 226 → 254. ✅

## Phase 11 — Routing Simplification + Skeleton-First Workspace UX

Resolves Known Gap #7 from the routing audit at `docs/orchestration-audit.md`. The 3-Haiku routing chain (`router.classifyIntent` → `assembleDirectIntentCheck` pre-check → `assembleDecomposition`) collapsed into ONE merged `team_lead_decision` call. The team lead now sees full context (PCP + memory + workspace summary + roster with triggers + archetype reference) in one place and produces `{ route, briefs, kickoffMessage, title, missingRole }` in a single forced tool call.

Eliminates the asymmetric-context bugs the audit identified: router blindness (no PCP/memory/workspace), pre-check only fires on `direct`, decomposition can't re-route, and the `handleSingleAgent` silent fallback to `specialists[0]` (Riley-vs-Morgan root cause). `router.ts` + `router.test.ts` deleted entirely.

`TEAM_LEAD_DECISION_MODEL` constant reads `TRELLIS_ROUTING_MODEL` env var — one-line swap between Haiku (default, ~$0.0004/call) and Sonnet (`claude-sonnet-4-20250514`, ~$0.005/call) if Haiku stumbles.

`RoutingContext` bundle threaded through every decision point + dispatch handler (replaces 12+ positional parameters). Required `runId?` field on every streaming `OrchestratorEvent`; panel store `specialistTabs` rekeyed by composite `(runId, agentId)` — fixes the tab-switch corruption bug where clicking a different run pill mid-stream corrupted the displayed tab. `hydrateFromRun` MERGES tabs instead of replacing, so in-flight streams aren't wiped on pill click.

New `workspace_open` SSE event emitted as the FIRST event in `handleMessage`, before any routing work — frontend slides the panel open in ~200ms with `<TaskPanelSkeleton />` showing the user's request + "your team is planning this…" pulse. New `workspace_close` event for direct route. Routing latency (~600-1200ms) now happens on a visible, alive-looking workspace instead of a blank chat.

Haiku validation corpus (10 entries) at `src/lib/orchestrator/__tests__/routing-corpus.json` + gated vitest runner (`ROUTING_CORPUS=true npm test -- routing-corpus`) covers Riley-vs-Morgan canary, trigger-domain mismatch, confirm pattern, gap detection, workspace-pin direct-question cases.

Telemetry: `[orchestrator] team_lead_decision: model=… latencyMs=… route=… briefs=… missingRole=…` on every routing call + boot-time `TEAM_LEAD_DECISION_MODEL=…` log. Tests: 316 → 337 + 11 skipped (corpus gated). ✅

## Sprint 1 — HITL Foundation

`executionMode: "interactive"` now pauses the orchestrator between specialists. Database-backed checkpoint coordination: orchestrator writes checkpoint to `workflow_runs.checkpoint` jsonb column, sets run status to `"held"`, yields `checkpoint` SSE event, then polls DB every 2s until the user's decision arrives via `POST /api/checkpoint/[runId]`.

CheckpointBar component slides up in the workspace panel with Continue / Revise buttons + 3-minute countdown. Revise flow reuses `assembleRevisionHandoff` — specialist re-runs with user feedback, new output replaces old in workspace panel, then checkpoints again (max 2 revisions). Auto mode unchanged (zero behavioral difference).

`ExecutionModeToggle` in workspace panel header (Auto/Review). `maxDuration=300` on chat route for Vercel. Hydration: held runs with pending checkpoints restore CheckpointBar on page refresh. `abandonStaleRunning` extended to clean up stale `held` runs. Tests: 337 → 342 + 11 skipped. ✅

## Sprint 2 — Interview Revamp + PCP Enrichment + Bug 7 Auto-Resume

Three tightly-linked shipped pieces.

**(a) Adaptive interview + PCP enrichment.** Rewrote `interview-prompt.ts` with module-based discovery flow: specialist interviews now branch by archetype and probe domain-specific discovery topics (e.g., Researcher asks about sources + verification habits, Writer asks about voice + audience). 7 new PCP sections via migration `20260416_006_pcp_new_sections.sql`: `operating_rhythms`, `dependencies`, `friction_points`, `quality_standards`, `delegation_boundaries`, `mental_models`, `tools_and_systems`. Interview extracts richer user-level context via the `extract_data` tool's `contextSection` field — populates PCP on the fly during conversation. `PcpLearningIndicator` component shows what sections were populated. `interview-modules.ts` holds per-archetype discovery guidance as pure data. Settings page (`/settings`) added with account reset (full data wipe) + guided onboarding replay.

**(b) Bug 7 auto-resume (gap-block → create agent → resume).** Orchestrator persists gap-blocked tasks as `workflow_runs` rows with `status='awaiting_gap'` and `gap_archetype` set to the missing role. Interview finalize emits `resume_available` SSE event when a newly-created agent matches a pending gap run's archetype — chat page receives `?resume=<runId>` URL param, shows `ResumeBanner` with 3-second countdown, and auto-POSTs resume to `/api/chat`. Orchestrator loads the saved `user_message` and dispatches the original task with the complete roster. User never re-types their request. `workflow.findPendingGapRuns({ userId, archetype })` does the lookup; `workflow_runs.gap_archetype` column added via migration `20260416_008_workflow_runs_awaiting_gap.sql`. Falls back to `ResumeBanner` on chat mount via DB check (`findPendingGapRuns` cross-referenced against current team archetypes) if the URL propagation chain broke — structurally robust, not URL-dependent.

**(c) Auto-resume hardening (six compound fixes from 5 rounds of testing).** Archetype case-normalization at every read/write boundary (`finalizeInterview` validates + lowercases before DB insert; `workflow.createRun` + `findPendingGapRuns` both normalize; `handleGapBlock` validates against `ARCHETYPES` enum). `workflow_runs.status` CHECK constraint widened via migration `20260418_001_workflow_runs_status_check_awaiting_gap.sql` to include `'awaiting_gap'` — the original `20260413_001` constraint whitelist didn't include it, so every gap-block create was silently failing for five rounds before the constraint was discovered. `handleDirect` emits `workspace_close` at completion so the skeleton from a prior workspace_open doesn't linger. Server + client both clear stuck skeleton on orchestrator error. `resumeRunId` persisted to `sessionStorage` so refresh during countdown doesn't orphan the pending run. `handleMessage` defers finalize of the resumed gap run to AFTER dispatch success (not before) — preserves original task if Haiku/dispatch throws. `InterviewChat.sendMessage` resets `resumeInfoRef` at stream start, not inside the `finalized` case — defense against future SSE event re-ordering. DB-backed auto-resume detection on chat mount picks up pending gap runs when the URL chain breaks. Full diagnostic telemetry: `[orchestrator] handleGapBlock ENTRY/persisted=true/FAILED`, `[interview] finalized: archetype=X→Y pendingRuns=N resumeEmitted=bool`, `[chat] intro effect: resume=X skipped=bool`, `[chat] mount: DB-backed resume`. Dead `/api/interview/[sessionId]/finalize/route.ts` deleted. Tests: 342 + 11 skipped (unchanged). ✅

## Voice & Personality Block + Profile Editor + Supabase Auto-Migration — 2026-04-19

Out-of-band polish prompted by testing feedback that agents still felt "AI-ish." Three connected pieces in one squash-merge from `voice-block` branch.

**(a) Global voice block.** New `src/lib/voice-block.ts` is the single source of truth for how agents talk to the user: greeting rule (uses `users.display_name` when set), tone calibration from PCP `communication_style` (falls back to "warm, direct, concise"), explicit anti-AI-ish rules (no "I'd be happy to" openers, no meta-narration, no fluffy hedging, no emoji-unless-user-used-them-first, no AI em-dash tics), specific identity-question guidance that forbids the parallel-structure enumeration pattern ("You're X. You prefer Y. You value Z." — labeled in-prompt as "the AI profile-dump pattern"), and warmth-from-substance framing ("Being known should feel like talking to someone who gets it, not someone reading your file in front of you").

Injected at SIX call sites — all user-facing: `compileSystemPrompt` (when caller opts in by passing `displayName`), `assembleDirectHandoff`, `assembleReviewHandoff`, `assembleSynthesisHandoff`, `buildTeamLeadInterviewPrompt`, `buildInterviewSystemPrompt`. Specialist dispatch + revision intentionally skip the block — they produce deliverables, not conversation. `displayName` threads via `HandleMessageOptions` → `RoutingContext` → assemblers; chat + interview API routes fetch `userModule.getDisplayName(user.id)` and pass it through, preserving Layer 2 isolation (orchestrator + agent-management don't import the user module).

Consolidation pass: voice/tone rules stripped from `src/lib/templates/content-team.ts` (`buildBaseDirectPrompt`'s "## How to communicate" section removed) and `src/lib/agent-management/interview-prompt.ts` ("## Your Personality" blocks in both team-lead and specialist interviews). Kept in those files: methodology, pacing, routing rules, phase flow. Archetype behavioral protocols in `archetypes.ts` verified clean of voice language — nothing moved.

Protocol accuracy fixes in `archetypes.ts`: Researcher's "Verify Before Elaborating," Writer's "Audience First," and Engineer's "State Environment Assumptions" previously said things like "ask if you're unsure" — but specialists never talk to the user directly (they receive briefs from the team lead). Rewrote to match architectural reality: specialists state assumptions in output; the team lead confirms with the user via review/ask_user.

**(b) Profile editor in Settings.** New "Your profile" section in `/settings` with display-name input + freeform "About you" textarea (4000-char cap). `PATCH /api/user/profile` accepts `{ displayName?, about? }` — display name writes to `users.display_name`, `about` writes to `context_sections.identity` with `source='user'` (auto-applies; Sprint M's `pending_review` path is reserved for agent-initiated proposals). Partial updates via `Promise.allSettled`. Both fields feed the voice block + PCP injection for every agent response.

**(c) Supabase auto-migration via GitHub Actions.** First-test exposed migration drift: remote database had 4 orphan history entries not in local, and 19 local migration files the CLI couldn't track individually because the `YYYYMMDD_NNN_name.sql` naming scheme confused it into per-date version buckets (e.g., all 6 files with `20260404_*` prefix collapsed into one version). Every schema change had been happening via Studio out-of-band.

All 19 migrations renamed to 15-digit unique numeric prefixes (`202604040000001_create_projects.sql`, etc.) — each file now its own trackable version. Remote history reconciled via `supabase migration repair` (reverted the 4 orphan entries, marked the 19 renamed files as applied since schema was already in the DB). New migration `20260419000001_display_name_fix.sql` is idempotent (`ADD COLUMN IF NOT EXISTS`) and ends with `NOTIFY pgrst, 'reload schema'` — fixes the PostgREST schema-cache staleness that produced Kyle's "column not in schema cache" error.

New `.github/workflows/db-migrate.yml` runs `supabase db push` on every push to main that touches `supabase/migrations/` or the workflow itself. Manual trigger available via `workflow_dispatch`. Uses three secrets (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID`). Runs BEFORE Vercel deploys, so schema's ready by the time new code boots.

Tests: 342 → 355 (+13 voice-block tests). Typecheck clean. ✅

## WDK Orchestrator Migration Stage 1 + Brief Mirror-Framing Fix — 2026-04-19

First stage of the Vercel Workflow DevKit orchestrator migration (full 4-stage plan lives at `C:\Users\Kyle\.claude\plans\its-fine-i-m-kyle-enchanted-valiant.md`). Zero user-visible change — lays the data-model groundwork that Stages 2–4 depend on. Plus an unrelated prompt fix that shipped alongside.

**(a) Normalized orchestration tables.** Migrations `202604200000001_workflow_normalized_outputs.sql` and `202604200000002_workflow_runs_wdk_and_status.sql` add three tables replacing the `workflow_runs.specialist_outputs` JSONB blob: `workflow_specialist_outputs` (one row per run/agent/revision, UNIQUE on that triple), `workflow_tool_activities` (append-only, one row per tool invocation), `workflow_source_urls` (UNIQUE on `(specialist_output_id, url)` for dedup). Backfill from existing JSONB uses `NOT EXISTS` guards on tool/source inserts so partial re-runs don't duplicate. Second migration adds `wdk_run_id`, `retry_of`, `failure_reason` columns to `workflow_runs` plus widens the status CHECK to include `'failed'` and `'interrupted'` — in the same migration as the new enum values, per the Sprint 2 CHECK constraint gotcha rule.

**(b) Dual-write module.** New `src/lib/workflow/normalized.ts` exposes `createSpecialistOutput` / `appendToolActivity` / `appendSourceUrl` / `updateSpecialistContent` / `markSpecialistDone` / `markSpecialistFailed`. Every method keys off `(runId, agentId)` at the latest revision (Stage 1 always writes `revisionIndex=0`). `src/lib/workflow/index.ts`'s existing JSONB-mutation methods now dual-write — primary JSONB first (UI still reads it through Stage 2), then normalized shadow with a scope-tagged `.catch(console.warn)` so shadow failures don't break the primary path. Layer 2 isolation preserved (workflow module depends only on `db`). `WorkflowRunStatus` widened to cover the new statuses.

**(c) Brief mirror-framing prompt fix.** Added a "CRITICAL — mirror the user's framing" paragraph to the shared Writing briefs rules in `assembleTeamLeadDecision` (`src/lib/orchestrator/prompt-assembler.ts`). Prevents the team lead from inventing specifics the user never stated (model names, version numbers, proper nouns) which narrow specialist scope and can lock them onto stale facts before their search tools even fire. Applies to every brief field across every archetype; includes five cross-archetype examples so Haiku generalizes the principle rather than pattern-matching only on "research" prompts.

Known follow-up (documented in the plan for Stage 3): `workflow_tool_activities` needs `status` + `completed_at` columns for per-tool-call lifecycle — shipped in Stage 3's migration `202604210000001_workflow_tool_activities_lifecycle.sql`.

Tests: 355 → 364 (+9 parity tests in `dual-write.test.ts` verify row-for-row parity between JSONB and normalized tables). Typecheck clean. ✅

## WDK Orchestrator Migration Stage 2 — 2026-04-19

Behavior-preserving read-path migration. The workflow module now sources `WorkflowRun.specialistOutputs` from the Stage 1 normalized tables instead of parsing the legacy `specialist_outputs` JSONB column. Zero user-visible change — every downstream consumer (TaskPanel, SpecialistTabContent, RunHistoryStrip, MessageBubble, ChatPanel hydration) reads the same nested `SpecialistOutput[]` shape. Dual-write from Stage 1 stays unchanged; JSONB is now a read-only safety net until Stage 4 drops it.

**(a) `getSpecialistOutputsForRun` in `src/lib/workflow/normalized.ts`.** Three indexed SELECTs (one per table) then in-memory join keyed on `specialist_output_id`, sorted `started_at`/`created_at` ASC to preserve insertion order. Dedups by `agent_id` picking highest `revision_index` — Stage 1 only writes revision 0 so it's a no-op today, but the logic is future-safe for Stage 3's revise-specialist step. Maps the normalized `failed` status to the UI's `done` state for Stage 2 (failure UI lands in Stage 3); `failure_reason` stays captured server-side for audit. Optional fields (`archetype`, `endedAt`, `title`, `toolName`) are conditionally spread instead of set to `null` so consumers match the JSONB-parse shape exactly.

**(b) Wired read path via `hydrateRun` helper in `src/lib/workflow/index.ts`.** `getRunById` / `getRunsByConversation` / `getLatestForConversation` all flow through it. Fallback guard triggers on **unique-agent-id shortfall** rather than raw length comparison: the HITL revision path (`rerunSpecialist`) calls `appendSpecialistOutput` a second time for the same agent, which appends a duplicate JSONB entry while the normalized table stays at one row per `(run, agent, revision)` via upsert. A raw length check would mis-fire on every revised run — the unique-agent count correctly captures the real invariant: "every agent that has JSONB output has normalized output." Fallback emits `[workflow.readFallback] run=X normalized=N jsonb_agents=M` when normalized is missing an agent JSONB saw (catches any Stage 1 dual-write that silently dropped its shadow copy under `.catch(warn)`).

**(c) Mock helpers extended.** `createMockWorkflowDb` gained `select` chains on `workflow_tool_activities` and `workflow_source_urls` plus monotonic timestamps on insert so `order by started_at` / `order by created_at` sorts deterministically in back-to-back fixtures (real DB won't hit same-millisecond inserts, but fast JS tests do). No production code depends on the mock.

**Known pre-existing bug surfaced during preview (resolved in Stage 3 companion PR):** sequential team pipelines persisted `source_url` to the DB via `workflow.addSourceUrl` but never yielded the `source_url` SSE event to the client. Live streaming of a sequential Researcher → Writer run rendered the "Deep Research" pill via the non-expandable count-only fallback; hard refresh rehydrated from the DB to produce the expandable version. Parallel + `handleSingleAgent` paths already did both — sequential was the lone gap. Fixed in Stage 3's PR #6.

Tests: 364 → 380 (+12 normalized-read coverage + workflow fallback / revision-dup / partial-drift paths, plus revision-selection pin for Stage 3). Typecheck clean. ✅

## WDK Orchestrator Migration Stage 3 + Sequential source_url fix — 2026-04-21

The actual cutover: interactive and auto modes now run through a Vercel Workflow DevKit workflow when the user's id is on the `USE_WDK_ORCHESTRATOR_USER_IDS` allowlist. Legacy async-generator orchestrator stays behind the flag for one release cycle before Stage 4 retires it. Flag defaults off; zero production behavior change for non-allowlisted users. Shipped in two squash-merged PRs.

**(a) Companion fix — sequential source_url SSE emit (PR #6).** Pre-existing bug surfaced during Stage 2 preview: the sequential team path persisted source URLs to the workflow run but never yielded a `source_url` SSE event to the client. Live streaming of a Researcher → Writer run rendered the "Deep Research" pill via the non-expandable count-only fallback; only hard refresh made it expandable. `handleSingleAgent` and parallel team paths already yielded + persisted — sequential was the lone gap. Fix at `src/lib/orchestrator/index.ts:1745` is a single `yield { type: "source_url", ... }` alongside the existing `wfSafe` persist. Regression test in `orchestrator.test.ts` pins three source URLs flowing through with `runId` envelopes and correct persistence. Shipped BEFORE Stage 3 for a clean blame trail.

**(b) WDK packages + lifecycle migration.** `workflow@^4.2.4` + `@workflow/next@^4.0.5` + `@workflow/vitest@^4.0.5`. `next.config.ts` wrapped with `withWorkflow()`; middleware matcher extended to bypass `/.well-known/workflow/*` (WDK's internal hook/stream endpoints). New migration `202604210000001_workflow_tool_activities_lifecycle.sql` adds `status` (`'pending' | 'running' | 'done' | 'failed'`, default `'running'`), `completed_at`, and `result_preview` columns on `workflow_tool_activities` + a partial index on running rows for Execution Theater live-stats queries. CHECK constraint added in the same migration per the Sprint 2 gotcha.

**(c) WDK workflow + steps.** New `src/lib/orchestrator/workflow.ts` (`orchestratorWorkflow` with `"use workflow"`) composes 13 `"use step"` functions in `src/lib/orchestrator/workflow-steps.ts`: `loadRunContext`, `decideRoute`, `persistBriefsStep`, `handleGapBlockStep`, `streamDirectAnswerStep`, `dispatchSpecialistStep`, `rerunSpecialistStep`, `emitKickoffStep`, `emitCheckpointPrepStep`, `resolveCheckpointStep`, `reviewOutputsStep`, `synthesizeStep`, `finalizeRunStep`, `handleFailureStep`, `emitEventStep`. Every step is idempotent (UNIQUE-constraint upserts, DB writes last), uses `FatalError` for unrecoverable errors so WDK skips retry, and writes events via `getWritable()` inside the step (never in the workflow body — WDK determinism rule). Checkpoint is the big architectural win: `awaitCheckpoint`'s 180s×2 poll loop is gone; the workflow body calls `createHook<CheckpointDecision>({ token: 'checkpoint:<runId>:<stepIdx>' })` and suspends with zero function-time burn. Revisions use the hook's AsyncIterable so a single token handles any number of user Revise → continue cycles (capped at `MAX_REVISIONS=2`).

**(d) Sequential-only for Stage 3.** Parallel auto-mode dispatch (non-researcher+writer teams) is deferred to Stage 3.5 — the existing parallel path stays behind the flag until proven in prod. Sequential covers the default content team (Riley/Morgan/Casey) and interactive mode where checkpoints can't run concurrently anyway.

**(e) Workflow module additions.** New `setWdkRunId`, `setFailureStatus`, `setInterrupted`, `markAwaitingGap`, `findRetryableRuns`, `createRetryRun` methods on the `WorkflowModule` interface. New tool-activity lifecycle methods on `normalized.ts`: `appendToolActivity` now returns the row id (non-breaking — existing callers ignored the return value), plus `markToolActivityDone` / `markToolActivityFailed` for the start/end-of-tool-call lifecycle Execution Theater needs.

**(f) API integration.** `/api/chat/route.ts` gated on `isWdkOrchestratorEnabledForUser(user.id)` (reads `USE_WDK_ORCHESTRATOR_USER_IDS` comma-separated env var). Flag-on users go through new `src/lib/orchestrator/wdk-runner.ts` — sole boundary where `start(orchestratorWorkflow, [input])` is called; pre-creates the trellis workflow_runs row, stamps `wdk_run_id` back, and pipes `run.getReadable()` through a TransformStream into SSE format. Flag-off users stay on the legacy handler. New endpoints: `GET /api/chat/stream?runId=&startIndex=` for mid-run reconnect (pipes `getReadable({ startIndex })` after verifying ownership), `POST /api/chat/retry` with `{ retryOfRunId }` for retry-from-step. Modified `/api/checkpoint/[runId]` calls `resumeHook` when `wdk_run_id` is set — keeps JSONB decision write as audit, returns 409 on benign double-click races ("already resolved").

**(g) Failure UX — both chat bubble and workspace tab.** `handleFailureStep` emits a team-lead-voiced chat message ("Something went wrong while [friendly phase]. I can retry just that step, or start the whole task over — whichever you'd like. Want more detail on what happened?") BEFORE the `run_failed` SSE event. ChatPanel attaches `failureInfo: { runId, step, reason }` to the last assistant message; MessageBubble's new `RetryFailureActions` component renders inline "Retry from here" button + "What happened?" disclosure. SpecialistTabContent reads the same state from `panel-store.runHistory` and renders a `FailureBanner` at the top of the failed specialist's tab. Both buttons POST to `/api/chat/retry` and reload. Per Kyle's UX call: both locations.

**(h) Reconnect mechanism.** Wired at the endpoint level (`/api/chat/stream`) but ChatPanel's client-side error handling hasn't been updated to actually use it — that lands in Stage 3.5 alongside integration tests. For Stage 3, a mid-run network drop means the user refreshes and the panel rehydrates from DB (existing behavior). The WDK workflow keeps running detached on Vercel's infrastructure.

**(i) Known follow-ups for Stage 3.5 (documented in the plan):** `@workflow/vitest` integration tests (happy path, auto-mode, gap-block, parallel dispatch, failure injection, mid-run reconnect), ChatPanel client-side reconnect-on-drop logic, parallel auto-mode dispatch. None block the Stage 3 dogfood — preview deploy is the primary integration test, matching how Stages 1 and 2 were validated.

Tests: 381 → 384 (+3 workflow-steps unit tests for the pure helpers; full `@workflow/vitest` integration suite deferred to 3.5). Typecheck clean. ✅

## WDK Orchestrator Migration Stage 3.5a — Streaming reconnect architecture + three follow-on fixes — 2026-04-21

Primary driver: a 19-second mid-stream "hang" surfaced on the first Stage 3 preview test. HAR at `BitSlowHAR.ha` showed Vercel's ~120s streaming cap cutting the POST mid-specialist; the continuity reconnect's 100 events (12 text + 65 source_url + 1 agent_done + 1 task_status + ...) arrived on the wire but never rendered because the fresh SSE processor had no `currentSpecialistAgentId` to route them — agent_start was pre-startIndex and wasn't replayed. Audit plan lives at `C:\Users\Kyle\.claude\plans\review-handoff-prompt-here-tingly-kernighan.md`.

Shipped as 8 commits on `sprint/wdk-stage-3`, squash-merged on 2026-04-21.

**(a) Self-describing SSE events (`types.ts` + `workflow-steps.ts`).** Optional fields added to the `OrchestratorEvent` union: `text`/`agent_done` gain `agentId`, `tool_activity` gains `agentId` + `toolActivityId` + `status` + `completedAt` + `resultPreview`. Kept additive rather than required because the legacy `handleMessage` generator shares the same type and still emits events without these fields. Every WDK emit site in `dispatchSpecialistStep` + `rerunSpecialistStep` updated to populate `agentId` on text/agent_done/tool_activity/source_url. `emitKickoffStep` + `handleFailureStep` get stable `messageId: "kickoff:<runId>"` / `"failure:<runId>"` to extend Commit 9f985e1's team-lead dedup pattern to every chat-bubble surface.

**(b) wdkIdx-idempotent store action (`panel-store.ts`).** New `appendSpecialistText(runId, agentId, delta, wdkIdx)` appends to the tab iff `wdkIdx > tab.lastAppliedWdkIdx` and advances the cursor on apply. New `lastAppliedWdkIdx` field on `SpecialistTab` defaults to 0 on `addSpecialistTab` / `hydrateFromRun` / `resetSpecialistTabForRevision`. The monotonic content guard on `updateSpecialistTabContent` is KEPT — it still protects the legacy processor-accumulated-buffer flush path. Two append models coexist until Stage 4 retires legacy.

**(c) Stateless dispatcher (`sse-processor.ts`).** `text` / `agent_done` / `tool_activity` / `source_url` handlers prefer event-provided `agentId` when present (route directly to store via the new actions); fall back to closure state (currentSpecialistAgentId, accumulated, flushTimer) only for legacy events without the fields. The DB migration for `content_wdk_idx` originally in the plan was DROPPED during implementation — walking through the reconnect-scenario matrix showed the existing `task_status=running` reset path (which now also clears `lastAppliedWdkIdx` after commit 3) handles the cold-open-with-done-specialist edge case natively.

**(d) isLoading cancel-cascade fix (`ChatPanel.tsx`).** Two-layer defense against the reported "input stuck after run completes" symptom, verified via `BugBHAROnWriterFinish.ha`:

- Layer 1: `openReconnectStream`'s finally block tracks `observedTerminal` in a hoisted flag (processor is loop-scoped; can't be read from finally). When any reconnect in the chain sees a terminal sentinel, clear isLoading regardless of `cancelled` — the terminal is ground truth. Previous guard `if (!cancelled) setIsLoading(false)` meant a reconnect cancelled by a trailing Realtime event skipped the clear, and if the last reconnect in a cascade was also cancelled, isLoading stayed stuck.
- Layer 2: direct `onTerminal` callback on `SseProcessorDeps` fires synchronously the moment any processor sees `done` / `checkpoint` / `run_failed` (gated on `!sawTerminal` to stay idempotent). ChatPanel wires it to `setIsLoading(false)` at every processor construction site. Bypasses the finally-block logic entirely — catches the narrow window where a reconnect with zero events processed before cancellation has `observedTerminal=false` AND `cancelled=true`.

(**Follow-up, 2026-04-22:** this two-layer defense didn't cover the case where a NEW reconnect opens AFTER the terminal was already observed on the previous stream — Realtime's `running→done` transition triggered exactly that. Fix shipped as PR #10; see CLAUDE.md Recent Changes entry "Fix-sprint Chunk 02 + realtime terminal-reconnect hotfix.")

**(e) Conversation title first-dispatch detection fix (`workflow-steps.ts`).** Separate long-running bug Kyle reported mid-sprint: conversations stuck at "New conversation" in sidebar across multiple prior fix attempts. Root cause: `wdk-runner.ts:88` saves the user message to the messages table BEFORE calling `start(orchestratorWorkflow)` (a prior fix to prevent prompts vanishing on mid-run refresh). `loadRunContext`'s `storedMessages.length === 0` check was therefore never true in the WDK path — the user row was already saved. `isFirstDispatch` stayed false, both `updateTitle` call sites (provisional + Haiku-generated) were gated behind it. Fix: swap length-based detection for assistant-role absence — "first orchestrator dispatch" = "no assistant messages yet in this conversation." Guard also adds `!input.retryOfRunId`. Previous attempt at `cdfefe1` looked correct in isolation but never fired because the detection above it was broken.

**What this unlocked (at the time):**
- Stage 3.5 (parallel auto-mode dispatch) — the architecture is parallel-safe; two specialists streaming concurrently each carry their own agentId; tests pin the routing (`sse-processor.test.ts`: "routes concurrent-specialist text to correct tabs via explicit agentId").
- Execution Theater's per-tool live stats — status + completedAt + resultPreview plumbed through the wire (emission deferred; needs a `tool_result` chunk from streamAgent).
- Mobile backgrounding + multi-tab — no special handling needed; reconnect correctness flows from the architecture.
- BM-Core's review-phase survival across reconnect — falls out of the stateless-routing design.

**Known follow-up (out of scope for this sprint):** WDK's `emitKickoffStep` gated on `plan.kind === "team"` and SKIPPED single-agent (workflow.ts:143). Legacy `handleMessage` emitted a kickoff chat bubble for single-agent too (index.ts:1427). Net effect today: pure-research single-agent runs had no team-lead preamble in chat until the synthesis summary at the end. (**Resolved 2026-04-22** in the workflow-audit sprint — single-agent kickoff ported to WDK.)

Tests: 449 → 460 (+11: 6 panel-store wdkIdx-dedup/parallel/revision scenarios, 4 sse-processor stateless-routing/cold-reconnect, 1 legacy-fallback). Typecheck clean. ✅

## Workflow audit — end-to-end route-kind code walk + 10 orchestration / streaming fixes — 2026-04-22

Audit driven by the 2026-04-21 handoff at `C:\Users\Kyle\.claude\plans\workflow-audit-handoff.md`: walk every route kind (direct / single-agent / team / gap / retry / revision / failure) against expected behavior before opening beta access. The audit turned up 5 pre-known hygiene gaps + 3 latent root-cause bugs in the Stage 3.5a streaming layer that escaped the prior sprint's test coverage.

Shipped as 10 commits on `sprint/workflow-audit`, squash-merged to main on 2026-04-22. Full findings + scenario matrix at `C:\Users\Kyle\.claude\plans\workflow-audit-findings.md`.

**(a) Single-agent kickoff port.** WDK's `emitKickoffStep` in `workflow.ts:143` gated on `plan.kind === "team"` — dropped single-agent from kickoff parity with legacy `handleMessage`. One-line widening; `emitKickoffStep` itself is agent-agnostic and uses stable `messageId="kickoff:<runId>"` for reconnect dedup.

**(b) `tool_activity` done lifecycle.** Migration 202604210000001 had added `status`/`completed_at`/`result_preview` columns anticipating two-phase lifecycle, but the orchestrator never emitted the `done` phase — rows stayed `status='running'` forever, partial index `idx_wta_running_by_run` matched every row, Execution Theater live-stats query useless. Root cause: Anthropic's stream doesn't emit `server_tool_result` chunks (the type in `agent-execution/types.ts` exists but nothing emits it). Fix: `pendingTool` cursor in dispatch / rerun steps, closed on next-tool-start or loop-exit. `addToolActivity` now returns the row id; new `markToolActivityDone` / `markToolActivityFailed` on the workflow module. Later refactored into `src/lib/orchestrator/tool-lifecycle.ts` (shared by both steps) with 8 direct unit tests.

**(c) Load-bearing silent-catch cleanup.** `appendSpecialistOutput`, `updateSpecialistContent`, `markSpecialistDone` in dispatch + rerun (6 sites) were wrapped in `.catch(warn)` — a DB-unreachable error during a stream would silently drop the specialist's output while the user saw text on screen. Now throw: before text yielded, WDK retries the whole step (UPSERT is idempotent); after text, `hasYieldedText` guard converts to `FatalError` → user-visible failure + retry button. Cosmetic writes (logTokens, setTaskStatus, addToolActivity, addSourceUrl) keep the silent-warn degrade with inline comments explaining each case.

**(d) Specialist retry / revision downstream reset.** When `createSpecialistOutput` UPSERTs onto an existing `(run, agent, revision=0)` row — either WDK step retry after a transient stream error, or `rerunSpecialistStep` for a user/team-lead revision — the attached `workflow_tool_activities` + `workflow_source_urls` rows from the prior attempt are now cleared in the same call (parallel `DELETE`s via `Promise.all`). Without this, retry-attempt tool activities mingled with failed-first-attempt rows under the same `specialist_output_id` — Execution Theater showed doubled tool counts. Mirrors the client-side `resetSpecialistTabForRevision` so DB-hydrated state matches live-stream state. First-time dispatch is a clean no-op (nothing to delete).

**(e) Checkpoint 409 message split.** `api/checkpoint/[runId]/route.ts:79` combined two different states (`!run.checkpoint` vs `run.checkpoint.decision !== null`) into one ambiguous "No pending checkpoint" 409. Now split — "already resolved" case returns copy matching line 111's phrasing so operators tailing logs see both paths identically.

**(f) `getWritable()` race root-cause fix (streaming layer).** Surfaced by Kyle's "kickoff bubble missing" preview test. WDK's `getWritable()` creates a **new transform stream + independent flushable pipe on every call** (see `@workflow/core/dist/step/writable-stream.js`). The prior `emitToStream` helper called `getWritable()` per event — 3 back-to-back emits in `emitKickoffStep` each got their own pipe, the pipes raced, and `text` lost to `agent_done` at the server event log (HAR confirmed: `_wdkIdx=2/3/4` as start/done/text). Client's `agent_done` cleared `currentAgentId` before `text` arrived → text silently dropped. Same latent race in every step with back-to-back emits (handleGapBlockStep, handleFailureStep, dispatchSpecialistStep, rerunSpecialistStep, synthesizeStep, streamDirectAnswerStep, reviewOutputsStep). Fix: `AsyncLocalStorage`-scoped `withStepWriter` wrapper. On first `emitToStream` call inside a wrapped step, acquire one writer; all subsequent calls reuse it; lock released on scope exit. Every multi-emit step body wrapped. Single-emit steps (`emitEventStep`, `emitCheckpointPrepStep`, `resolveCheckpointStep`) don't need it. Matches WDK's own documented pattern (one writer per step).

**(g) Reconnect fetch AbortController (streaming layer).** Surfaced by Kyle's "status messages appear twice" preview test. `openReconnectStream`'s `fetch()` had no `AbortSignal` — the `cancelled = true` boolean only gated the top-of-loop check, so an in-flight HTTP connection kept delivering events to `processEvent` until Vercel's 120s streaming cap. HAR showed 4 concurrent "cancelled" reconnects all at `startIndex=713`, all replaying `wdkIdx=715` "Alex is writing..." to the React state. Fix: per-reconnect `AbortController`, call `abort()` in the cleanup function. Server-side the ReadableStream's `controller.enqueue` throws → catch + finally release the WDK reader lock → stream dies. `AbortError` in the catch path is now explicitly swallowed so normal reconnect rotation doesn't trigger the "Lost connection" toast.

**(h) Unified reconnect ownership (streaming layer).** The AbortController fix still left a split-ownership problem: 4 reconnect trigger sources (`handleSend` continuity, Realtime, mount reconnect, checkpoint-resolve effect) used 2 different tracking mechanisms — the first two shared `activeChainReconnectCleanupRef`; the other two each owned their own useEffect-local lifecycle and had no cross-awareness. When a checkpoint resolved, Realtime fired (workflow_runs `held→running`) + the checkpoint-resolve effect fired, both opened reconnects at near-identical startIndices, neither cancelled the other. HAR confirmed two overlapping streams (`req[8]` + `req[11]`) both delivering `wdkIdx 363–376`. Fix: single `startTrackedReconnect(runId, startIndex, opts)` helper in ChatPanel. All 4 trigger sources route through it. It cancels whatever's in the ref before storing itself; returned cleanup is ref-aware (only clears the ref if the caller is still the current one — a superseding trigger's entry isn't wiped by a late effect cleanup). By construction: at most one reconnect is live per ChatPanel at any time.

**(i) Tool-lifecycle tracker extraction (refactor).** Mid-sprint code-review catch: the `pendingTool` + `closeLatestTool` closure shipped in (b) was duplicated ~30 lines across `dispatchSpecialistStep` + `rerunSpecialistStep`. Extracted to `src/lib/orchestrator/tool-lifecycle.ts` as `createToolLifecycleTracker({ runId, agentId, emit, writes })`. Abstract `ToolLifecycleWrites` interface so tests swap in fakes without touching the workflow-module singleton; `makeToolLifecycleWrites(logPrefix, runId, agentId)` binding in workflow-steps.ts handles the silent-warn degrade. Dropped 162 net lines on workflow-steps.ts. 8 new unit tests for the tracker's closure contract.

**(j) Regression pins.** 8 new tests in `src/lib/workflow/__tests__/audit-regressions.test.ts` at the workflow-module DB layer covering commits (b) + (d): `addToolActivity` returns the new row id, `markToolActivityDone`/`markToolActivityFailed` stamp fields correctly, retry/revision clears prior tool_activities + source_urls, per-specialist isolation (one retry doesn't wipe sibling specialists), first-time dispatch is a no-op.

**What this unlocked (at the time):**
- Stage 3.5 (parallel auto-mode dispatch + `@workflow/vitest` integration tests) — with the streaming layer's ownership now structurally safe, parallel specialists streaming concurrently don't risk the same race/overlap class that this audit surfaced.
- Stage 4 (legacy retirement) — WDK path is now provably safer than before; legacy `handleMessage` can be retired after Stage 3.5 without regressing functionality.
- Execution Theater — `tool_activity` lifecycle is plumbed end-to-end (DB columns populated, SSE emits carry `status`+`completedAt`+`resultPreview`); live stats queryable without stale-running false positives.

Tests: 460 → 476 (+8 tracker unit tests, +8 audit regression tests). Typecheck clean. ✅

## Fix-sprint Chunk 01 — P1 beta blockers (AE-F1 / MEM-F1 / FAI-F1 / WRI-F1 / REV-F1 / § 4.1) — 2026-04-22

First chunk of the six-chunk fix sprint derived from the modular audit (`C:\Users\Kyle\.claude\plans\fix-sprint-from-audit\`). Scoped to the five P1 findings that had to land before opening Trellis to non-developer beta users. Six commits squashed to main as `b33acda`. Chunks 02-06 cover Stage 3.5 unblocker, prompt architecture (the six-archetype Class A/B unification), code reliability (silent-catch), runtime polish, and hygiene cleanup — see `plans/fix-sprint-from-audit/README.md` for the sequencing.

**(a) AbortSignal plumb-through across agent-exec / memory / embedding / tools / WDK steps.** Covers AE-F1 + MEM-F1. Extended `AgentConfig` + `ToolExecutor` + `EmbeddingModule.embed` + `MemoryModule.embedQuery` / `saveMemory` / `RetrievalOptions` with optional `signal?: AbortSignal`. Every WDK step body now wraps in `withStepAbort((signal) => …)` which creates a per-step `AbortController` and aborts in `finally`. Idempotent — a no-op on already-completed requests, clean-up on throw. Three coupled effects:
- **User-cancelled runs no longer re-bill Anthropic.** `isTransientError` short-circuits `APIUserAbortError` / native `AbortError` BEFORE the transient-error regex. The bare-`aborted` token in the transport regex was re-classifying deliberate cancels as transient → retry/fallback fired on the cancelled request. Narrowed to `/ECONNABORTED|connection aborted/i` so TCP-level aborts still retry but SDK cancels don't leak through.
- **Voyage hangs cap at 15s.** New `VOYAGE_TIMEOUT_MS = 15_000` backstop inside `embedding/index.ts` via `AbortSignal.timeout()`, composed with the optional caller signal via `AbortSignal.any()`. Previous version had no timeout — a provider hang rode Vercel's 300s function timeout and blocked the user-facing chat flow. Now rejects within 15s → memory block degrades to empty → run proceeds.
- **Mid-run cancels interrupt in-flight Anthropic / Exa / Voyage work.** Per-step `AbortController` threads signal through all outbound calls; `finally { controller.abort() }` covers normal completion, thrown, and cancelled paths uniformly.

**(b) User cancel ≠ failure.** `workflow.ts` top-level catch detects `APIUserAbortError` / `AbortError` via a new `isUserCancelError` helper (name-based check — avoids pulling Anthropic SDK into the workflow body) and routes to `finalizeRunStep("cancelled")` instead of `handleFailureStep`. No "Something went wrong" chat bubble, no retry button, no `run_failed` SSE — partial text already streamed stays in the workspace tab. Product UX decision made in-flight per the pre-flagged Step 1.9 choice; documented at `plans/fix-sprint-from-audit/01-p1-beta-blockers/feedback/agent.md` NOTE[1]. Reversible if Kyle wants an explicit "Run cancelled" chip — would touch `workflow.ts` + new SSE event type + client-side handling.

**(c) Exa `raceWithSignal` (tools/exa.ts).** Replaces the `Promise.race` timeout with a helper that honors BOTH caller signal and 30s timeout via `AbortSignal.any([caller, timeout])`. Known limitation: `exa-js` v2.11 doesn't plumb `AbortSignal` to its internal fetch — the helper unblocks the caller but doesn't reclaim the socket. Upgrade when Exa ships native signal support.

**(d) `sanitizeFailureReason` helper (FAI-F1).** New pure function exported from `workflow-steps.ts`. Strips module-prefix `[scope.function]` tags (any dot-depth — the regex was widened mid-implementation after a test caught `[wdk.customModule.doStuff]` slipping through), vendor names (Anthropic / Voyage / Exa / Supabase → "the AI provider"), and maps six error classes (401/429/5xx/network/parse/FatalError) to one-sentence user-facing copy. Fallback: first sentence, strip newlines, cap at 120 chars. Wired into `handleFailureStep` — raw `reason` still persists to `workflow_runs.failure_reason` for operator logs; only the `run_failed` SSE emit is sanitized. `step` field also replaced with friendly `phaseBlurb` (already used by the chat bubble). Resolves the "Active Known Gaps #4" entry.

**(e) Writer revision rule (WRI-F1).** One-bullet prompt edit. "Show Your Work on Revisions — explain what you changed and why" → "Revisions Replace, Don't Annotate". Resolves a direct contradiction with `assembleRevisionHandoff`'s "Your output is ONLY the revised deliverable. Do NOT acknowledge the feedback conversationally" wrapper. Hybrid output (polished piece + edit-log preamble) that leaked under specific attention conditions no longer has a training signal.

**(f) Reviewer protocol rewrite (REV-F1).** Full replacement of the six critique-style sub-sections with three polish-style sections: "What Review Means Here" (role contract — produces the final deliverable, not an annotated draft), "Internal Quality Standards You Apply (silently)" (five standards framed as fix-don't-flag: accuracy / completeness / severity discipline / voice preservation / audience fit), "What to Surface to the User" (one exception — user-blocking assumptions flagged at the TOP of the output via a specific phrase format). Matches Casey's content-team persona ("I don't write critique — I write the improved output"). User-created custom Reviewers inherit this polish-style default; critique-style can still be configured via `gotchas` / `outputExample`. REV-F3 (Criteria First positioning) is auto-resolved by this rewrite.

**(g) Three-layer Researcher freshness fix (§ 4.1).** The Intel/Mac-scenario root cause was a coupled failure across three layers. All addressed here:
- **Layer 1 (prompt-assembler.ts / assembleTeamLeadDecision).** New CRITICAL block before the mirror-framing paragraph: "preserve temporal qualifiers VERBATIM in every brief field." Lists the full vocabulary (latest / current / newest / recent / today's / this quarter's / what's new / as of [date]) and instructs copy-don't-paraphrase. Principle-based and cross-domain — examples span tech, policy, health, finance, civic. The two rules (preserve temporal verbatim + don't invent specifics) now explicitly framed as complementary, not competing.
- **Layer 2 (archetypes.ts / Researcher Freshness Check).** Restructured from keyword-gated to Class A / Class B. Class A fires on EITHER a temporal keyword OR a time-varying SUBJECT (products, policy, prices, health guidelines, grants, rankings, etc.) — the subject-level trigger is the backstop against upstream prompt errors that strip the keyword. Default to Class A on ambiguity. Domain-adaptive staleness thresholds (2 weeks daily news / 1 quarter periodic / 1 year slow-moving policy) replace the prior rigid 1-2 month threshold that was wrong in both directions.
- **Layer 3 (archetypes.ts reorder).** Freshness Check moves from sub-section 2 → 1 of Research Protocol. Tool Use becomes sub-section 2. Class A/B is the highest-stakes routing decision; tool choice naturally follows from it.

**Architectural pattern:** Step 5's Class A/B framing is the prototype that Chunk 03 applies to Writer's Fact-Check (WRI-F2), Reviewer's Verify Factual Claims (REV-F2), Strategist's Verify Market Claims (STR-F1), and Engineer's Version Awareness (ENG-F2). Five call sites (including Researcher's freshness check shipped here), same anti-pattern, same fix.

**CLAUDE.md updates.** Removed "Active Known Gaps #4" (resolved by FAI-F1). Tightened four Live Invariants: Streaming & Reliability (APIUserAbortError never transient; user cancel → `finalizeRunStep("cancelled")`; failure SSE emits sanitized; `AgentConfig.signal` + `withStepAbort` are the cancel surface), Prompts (team-lead briefs preserve temporal qualifiers verbatim), Tools (Exa uses `raceWithSignal`; `ToolExecutor` has `signal?` param), Researcher Freshness (Class A/B routing + subject-level backstop + domain-adaptive thresholds).

**Out of scope (routed to other chunks):** FAI-F2 chat bubble mismatch → Chunk 06. RES-F1 / RES-F2 / WRI-F2 / WRI-F3 / REV-F2 / REV-F3 → Chunk 03. AE-F2 / AE-F3 / MEM-F3 silent-catch → Chunk 04. AE-F4 / AE-F5 / MEM-F2 / MEM-F4 → Chunk 04/06. Legacy `orchestrator/index.ts` still compiles because every signal param is optional — Stage 4 retirement removes it entirely.

Tests: 476 → **495 + 16 skipped** (+19). Pins: `is-transient-error` (+5 APIUserAbortError / AbortError / narrowed regex cases), `fallback` (+2 AbortSignal forwarding + cancel-skips-fallback — addresses AE-F6), `embedding` (+2 signal composition + aborted-fetch rejection), `workflow-steps` (+9 sanitizeFailureReason categorical mappings + leak-prevention invariants). Typecheck clean.

## Fix-sprint Chunk 02 — WF-F1 atomic `setTaskStatus` RPC + realtime terminal-reconnect hotfix — 2026-04-22

Two landings on the same day, both in the workflow/streaming area. Chunk 02 is the planned audit fix (WF-F1); the realtime hotfix fell out of Kyle's dogfood test while PR #9 was open.

**(a) Chunk 02 — WF-F1 atomic `setTaskStatus` RPC (PR #9, squashed as `99b519f`).** Replaces `patchRun`'s SELECT-then-UPDATE on `workflow_runs.task_statuses` JSONB with a Postgres RPC that performs the JSONB merge inside a single UPDATE. Postgres's row-level lock serializes overlapping UPDATEs naturally; no read-before-write from JS is required. Sequential dispatch hid the race today; two concurrent specialists calling `setTaskStatus` under Stage 3.5 parallel dispatch would have clobbered each other's key. Unblocks the next planned sprint.
- **New migration `supabase/migrations/202604220000006_set_task_status_rpc.sql`** — `CREATE OR REPLACE FUNCTION set_task_status(UUID, TEXT, TEXT)` doing `task_statuses || jsonb_build_object(agent, status)` in a single UPDATE. Idempotent. `NOTIFY pgrst, 'reload schema'` included so PostgREST picks up the function immediately post-apply. (Number bumped from plan.md's proposed `...0000004` — that slot was already taken by earlier workflow-audit migrations landed the same day; see `plans/fix-sprint-from-audit/02-stage-3.5-unblocker/feedback/agent.md` NOTE[1].)
- **`src/lib/workflow/index.ts`** — `patchRun` deleted entirely (sole caller was `setTaskStatus`). `setTaskStatus` now calls `db.rpc('set_task_status', { p_run_id, p_agent_id, p_status })` and throws with `[workflow] setTaskStatus failed: <msg>` prefix on error. Inline doc-comment explains the WF-F1 rationale so a future refactor can't silently reintroduce read-modify-write without understanding the history.
- **CLAUDE.md invariant swap (Database & Workflow).** Replaced the `wfSafe(runId, fn)` line — that primitive was never implemented in the workflow module (grep-confirmed). The legacy `wfSafe` in `orchestrator/index.ts` exists but is scoped to one Node.js process; under WDK's cross-invocation step retries it wouldn't have protected the RMW race either. New invariant names the actual primitive (`set_task_status` RPC) and states the rule: never read-modify-write a JSONB column from JS.
- **Regression pins (+4 tests in `workflow.test.ts`):** RPC-args spy (locks in the new call shape; a future refactor reintroducing SELECT-then-UPDATE would fail this), rapid-sequential (4 writes preserved), concurrent-write (Stage 3.5 scenario — two specialists on same run → both keys present), error-surfacing (`[workflow]`-prefixed message). Mock `createMockWorkflowDb` extended with `.rpc(name, params)` that mirrors the server-side JSONB merge semantics; row-not-found returns `{error: null}` (matches Postgres `UPDATE … WHERE id = …` returning zero rows silently).

**(b) Realtime terminal-reconnect hotfix (PR #10, squashed as `4547174`).** Bug Kyle caught dogfooding the PR #9 preview: after a run completed with the team lead's wrap-up message, the chat input was stuck disabled — only a page refresh unblocked it. Root cause traced via HAR (`C:\Users\Kyle\Desktop\brokenChatHar.ha`) + Vercel runtime logs + Supabase DB state:
- After `[9]`'s final stream emitted `done` at wdkIdx=208 (t+101.27s), `onTerminal` fired → `setIsLoading(false)` → input unlocked.
- 150ms later (t+101.42s), Supabase Realtime delivered the `workflow_runs.status running→done` UPDATE as a `postgres_changes` event. `handleRealtimeStateChange` received it and **unconditionally** called `startTrackedReconnect(runId, lastIdx+1=209)`.
- `openReconnectStream`'s synchronous `setIsLoading(true)` at the start — **input disabled again**.
- The fetch to `GET /api/chat/stream?startIndex=209` opened server-side `getReadable({startIndex: 209})` — past the terminal event. WDK never returned `done=true` (waiting for future events that'll never come); the 15s keepalive comment-ping held the TCP connection alive until `maxDuration=300s` or page refresh. Client's fetch reader read nothing forever → `openReconnectStream`'s finally never ran → `setIsLoading(false)` never fired.

Why the audit sprint's `observedTerminal`/`onTerminal` two-layer defense didn't catch it: those layers assume the reconnect's stream will eventually deliver a terminal sentinel. The post-terminal reconnect has **zero events** — `sawTerminal` never flips, `onTerminal` never fires, the finally block never runs.

Fix is a pure predicate `isTerminalRunStatus` in `src/components/chat/realtime-reconnect-decision.ts` that recognizes `done / failed / cancelled / abandoned`. `handleRealtimeStateChange` short-circuits terminal transitions: (1) no reconnect (would hang); (2) clear `isLoading` as a backstop for the case where the previous stream's terminal sentinel was missed (network blip, backgrounded tab, sibling reconnect cancelled before its `done` arrived); (3) sync `panel-store.updateRunSummary` so the pill reflects final state without requiring a refresh. Non-terminal transitions (`running→held`, `held→running`, checkpoint SET/MODIFIED/CLEARED) keep reconnecting as before. Covers all run shapes uniformly — direct answers, single-agent, multi-agent, failures, cancels, abandons all finalize through the same `finalize() → Realtime` path. Live Invariant added to the Streaming & Reliability section.

Regression pins (+9 tests): 8 in `realtime-reconnect-decision.test.ts` (each of the 4 terminal statuses returns true, 3 non-terminal status types return false, defensive unknown-status default to false so unknowns keep the safer "open a reconnect" behavior); 1 in `use-workflow-run-realtime-trigger.test.ts` pinning that the helper MUST still deliver terminal transitions to its callback — the decision to skip reconnect lives in the callback, not the helper, because the backstop (`clear isLoading + sync runHistory` on missed terminal) depends on the delivery.

**What this unlocks:**
- Stage 3.5 (parallel auto-mode dispatch + `@workflow/vitest` integration tests) — `setTaskStatus` was the last non-atomic primitive on the workflow-module write path. Every other state-transition write was already atomic per the audit's sibling-site check.
- Any finalized run no longer locks the chat input. Beta dogfood is now viable end-to-end.

**Out of scope (deferred to other chunks):**
- WF-F2 (`hydrateRun` JSONB fallback all-or-nothing, P3) → Chunk 05.
- WF-F3 (`createRetryRun` dedup on `retry_of`, P3) → Chunk 05 (partial-UNIQUE + 23505 pattern, not RPC).
- Parallel dispatch implementation itself → separate Stage 3.5 sprint.
- Legacy `wfSafe` in `orchestrator/index.ts` (~30 call sites) → Stage 4 retires the whole legacy path; nothing to do here.

Tests: 495 → **508 + 16 skipped** (+13). Typecheck clean. Post-review at `plans/fix-sprint-from-audit/02-stage-3.5-unblocker/feedback/post-review.md`.
