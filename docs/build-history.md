# Trellis — Build History

Full detail on shipped phases and sprints. CLAUDE.md keeps the last ~3 sprints in its "Recent Changes" section; older entries live here.

**All shipped phases and sprints are archived here (Phases 1-11, Sprints 1-2, WDK Stages 1-3.5a, Workflow audit, Fix-sprint Chunks 01-06, VPR + gap-card fix, Option C Chunks 0 / 0.6 / 0.5 / 1 / 1.5 / 2 (Sprint M) / 3 (Stage 4)). CLAUDE.md "Recent Changes" carries one-paragraph summaries with anchor links into this file.**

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
- [WDK Stage 1 / 2 / 3 / 3.5a + Workflow audit](#wdk-orchestrator-migration-stage-1--brief-mirror-framing--2026-04-19)
- [Fix-sprint Chunks 01-06 — Modular audit follow-up — 2026-04-22 to 2026-04-24](#fix-sprint-chunk-01--p1-beta-blockers-ae-f1--mem-f1--fai-f1--wri-f1--rev-f1---41--2026-04-22)
- [Shared Verification Protocol refactor (VPR) + gap-card replay-idempotence fix — 2026-04-24](#shared-verification-protocol-refactor-vpr--gap-card-replay-idempotence-fix--2026-04-24)
- [Option C Chunk 0 — Voice-block-for-specialists tactical patch — 2026-04-25](#option-c-chunk-0--voice-block-for-specialists-tactical-patch--2026-04-25)
- [Option C Chunk 0.6 — Team-lead silent-substitution rule + global Temporal/Project Context — 2026-04-25](#option-c-chunk-06--team-lead-silent-substitution-rule--global-temporalproject-context--2026-04-25)
- [Option C Chunk 0.5 — Prompt-cache split (static prefix + variable suffix) — 2026-04-25](#option-c-chunk-05--prompt-cache-split-static-prefix--variable-suffix--2026-04-25)
- [Option C Chunk 1 — Stage 3.5-parallel (auto-mode parallel dispatch) + workspace_open ordering fix — 2026-04-26](#option-c-chunk-1--stage-35-parallel-auto-mode-parallel-dispatch--workspace_open-ordering-fix--2026-04-26)
- [Option C Chunk 1.5 — DAG dispatch (per-brief dependsOn) + one-brief-per-agentId contract — 2026-04-26](#option-c-chunk-15--dag-dispatch-per-brief-dependson--one-brief-per-agentid-contract--2026-04-26)
- [Option C Chunk 2 — Sprint M (Memory Upgrade) — 2026-04-27](#option-c-chunk-2--sprint-m-memory-upgrade--2026-04-27)
- [Option C Chunk 3 — Stage 4 (legacy orchestrator retirement) — 2026-04-27](#option-c-chunk-3--stage-4-legacy-orchestrator-retirement--2026-04-27)
- [Memory Shared Surface — Per-agent Notebook → /memory page — 2026-04-29](#memory-shared-surface--per-agent-notebook--memory-page--2026-04-29)
- [Option C Chunk 4 — Stage 3.5 integration tests — 2026-04-30](#option-c-chunk-4--stage-35-integration-tests--2026-04-30)
- [Chat-latency hotfix — eval framework + tool schema slim + route-misclass fix + cache split — 2026-05-02](#chat-latency-hotfix--eval-framework--tool-schema-slim--route-misclass-fix--cache-split--2026-05-02)
- [Sprint exec-mode-ux — truthful kickoff phrasing + visible toggle + onboarding beat + persistence — 2026-05-02](#sprint-exec-mode-ux--truthful-kickoff-phrasing--visible-toggle--onboarding-beat--persistence--2026-05-02)
- [Sprint 3 — Project-as-Homepage — 2026-05-03](#sprint-3--project-as-homepage--2026-05-03)
- [Memory cron-fix interlude — pg_cron + 50→200 cap + auto-eval + consolidator-supersede + agent lens + passage shortening — 2026-05-03](#memory-cron-fix-interlude--2026-05-03)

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

## Fix-sprint Chunk 03 — Prompt-architecture patterns (8 cross-cutting fixes) — 2026-04-22

Third chunk of the six-chunk fix sprint from `plans/fix-sprint-from-audit/`. Pure prompt + docs edits — no code architecture changes, no migrations, no runtime flow changes. Six commits on `fix-sprint/03-prompt-architecture`, squash-merged to main as PR #11. Highest-leverage chunk in the sprint — eight architectural patterns resolve ~15 individual P2/P3 findings from `plans/modular-audit-findings.md` § 4.6.

**Why architectural, not pointwise:** the audit flagged 15 individual P2/P3 findings across six archetypes + four orchestration prompts + the interview prompt. Most shared one of eight anti-patterns: (1) verification protocols keyword-gated instead of subject-classified; (2) methodology-first ordering burying answers; (3) no precedence between user-provided and external data; (4) CRITICAL marker inflation; (5) cross-archetype rules duplicated per-archetype; (6) internal-system identifiers in user surfaces; (7) protocol-vs-wrapper contradictions; (8) no documentation for patterns 1-7. Fixing the 8 patterns resolves all 15 + guards future additions.

**(a) P5 — SPECIALIST_GUARDRAIL as single source of truth** (`prompt-assembler.ts:9-14`). Reordered load-bearing first (GUA-F2): the "NEVER silently substitute" rule — which Chunk 01's § 4.1 Intel/Mac fix identified as the most load-bearing cross-archetype rule — moved from position 5 to position 1. Tightened delegation-ignore rule to instruction-shape only (GUA-F1): old rule said "ignore mentions of other team members" (too broad; would strip external-reference name mentions like public figures/vendors/colleagues); new rule matches only instruction patterns ("[name] do [verb]", "have/get/tell/ask [name] to [verb]"). Added team-lead-as-presenter bullet (RES-F2 migrated from Researcher-specific Verify-Before-Elaborating to cross-archetype): "Your output is read by the team lead, not the user directly... no conversational openers, no closing offers, no asks the user can't answer." Strengthened substitution rule with "redo this" framing (RES-F3 absorbed) — generalized Researcher's "re-research" verb to cross-archetype "redo this" (Writer redoes writing, Analyst redoes analysis, etc.). Six bullets total. Per-archetype duplicates deleted from Researcher's Verify-Before-Elaborating (2 bullets removed, collapsed to 1 ambiguous-subject bullet + cross-reference).

**(b) P1 — Class A/B framing unified across five verification sub-sections** (`archetypes.ts`). Chunk 01 established the pattern on Researcher's Freshness Check; Chunk 03 applies it to Writer Fact-Check (WRI-F2), Reviewer Spot-Check Facts (REV-F2), Strategist Verify Market Claims (STR-F1), Engineer Version Awareness (ENG-F2). Same shape every time: Class A triggers (specific facts OR claims about current state OR quotes/attributions OR time-varying subject), Class B (evergreen concept/opinion/instruction/creative), "Default to Class A on ambiguity" fallback. Each includes 6-8 cross-domain examples spanning tech, policy, health, finance, civic, sports, lifestyle per Kyle's 2026-04-22 generalization note ("these prompts must handle things as they come up from users that have nothing to do with chips"). Five archetypes now use the same shape (Researcher from Chunk 01 + 4 from Chunk 03); the pre-Chunk 03 "If content includes factual claims (statistics, dates, names, events)" single-keyword gate is gone — Sonnet missed that gate for soft phrasings like "most popular X" and "common practice."

**(c) P2 — Methodology-after-conclusion ordering** (`archetypes.ts`). BLUF shape: lead with the answer, anchor in method. Analyst "State Your Methodology" → "Methodology Visible, Conclusion First" (ANA-F1). Strategist "Constraints First" → "Lead With the Recommendation, Anchor in Constraints" (STR-F2). Both include explicit inversion clauses ("When methodology IS the deliverable — e.g., 'build me a forecasting model' — invert and structure output around methodology with example outputs at the end"). Analyst "Assumptions Up Front" retitled to "Assumptions Visible in the Methodology" and reworded to fit BLUF ("alongside the methodology right after the answer" rather than "at the start"). Reviewer "Criteria First" (REV-F3) auto-resolved by Chunk 01's REV-F1 polish-style rewrite — the critique-style Criteria-First sub-section was already eliminated; verified by reading current file state.

**(d) P3 — User-provided data/constraints/specs are PRIMARY** (`archetypes.ts`). Three-case Source-of-X structure applied to three archetypes. Analyst "Verify Data Points" → "Source of Data" (ANA-F2): (1) user-provided → source of truth, don't web-search for generic benchmarks; (2) external needed → search and verify; (3) mixed → use each for its slot. Strategist: new "Source of Constraints" sub-section (STR-F3) — same three-case pattern applied to constraints (user-stated / user-implied / external-needed). Engineer "State Environment Assumptions" → "Source of Spec / Environment Assumptions" (ENG-F3) with same three-case pattern spanning code / config / no-code / DevOps / integration / infrastructure / security. Reinforces the team-lead mirror-framing rule: specialists should use what the user provided, not substitute-from-the-web.

**(e) P4 — CRITICAL marker discipline** across three orchestration prompts. Re-tier from N markers to ONE per prompt.
- `assembleTeamLeadDecision` (`prompt-assembler.ts`): 5 CRITICAL markers → 1. De-tiered to standard `###` headers: "Explicit specialist work requests ALWAYS dispatch", "Choosing specialists" (with "trigger phrases are HINTS" as plain-text paragraph), "Partial gap detection (applies to EVERY archetype)", "Workspace continuations — write CONTINUATION briefs, not fresh ones". The surviving CRITICAL is on the load-bearing rule: "mirror the user's framing verbatim; do not invent specifics they didn't state" — which MERGES the previously-separate "preserve temporal qualifiers VERBATIM" (Chunk 01 Layer 1 / Intel/Mac fix) and "don't invent specifics" (Chunk 01 mirror-framing) into a single section with two labeled halves. The existing prose had documented them as "complementary, not competing"; now structurally one rule, one section.
- `assembleSynthesisHandoff`: 7-fold repetition consolidated into ONE "Presenting Your Team's Work" section. Removed the HARD LIMIT header + 6-archetype enumeration list + separate "Length sanity check" block + separate "If the request required a deliverable" section. Net shrink ~350 prompt tokens; should ease Sonnet's over-truncation pattern driven by multi-NEVER + STOP emphasis.
- `buildBaseDirectPrompt` (`content-team.ts`): collapsed three overlapping sections ("NEVER do this" / "Direct mode is SHORT" / "Anti-pattern self-check") into ONE "Direct vs Dispatch" section. All underlying rules preserved, each stated once.

**(f) P6 — Internal-language sanitization on the interview path** (`interview-prompt.ts`). INT-F2: "Research agents come equipped with Exa-powered deep search — mention this naturally" → "Research agents come with deep semantic search built in (not just keyword matching) — mention naturally that they can find sources by meaning, not just by the exact words in the query." Vendor name stripped; capability description kept. Extends Chunk 01's FAI-F1 `sanitizeFailureReason` pattern to a different user-facing surface (prompts rather than SSE emits).

**(g) P7 + P8 — Forward-prevention rules documented.** P7 (prompt-vs-wrapper contradiction audit): added CLAUDE.md Live Invariant + design-decisions entry stating that any new rule in `archetypes.ts` must be cross-checked against `prompt-assembler.ts` wrappers before shipping — WRI-F1's contradiction (Writer "explain what you changed" vs wrapper "no meta-commentary") was exactly this class. P8: eight `[prompts]` entries added to `docs/design-decisions.md` under a "Cross-cutting prompt-architecture patterns" sub-heading, with a per-archetype application map below. CLAUDE.md Live Invariants — Prompts section gained 4 ⭐ entries (P1 Class A/B, P2 methodology-after-conclusion, P4 CRITICAL discipline, P5 GUARDRAIL single source) plus 4 standard entries (P3, P6, P7, P8).

**Token-budget delta.** Archetype protocols grew ~+130 to +300 tokens each (Writer/Analyst/Strategist/Engineer/Reviewer) because Class A/B + three-case Source-of-X + BLUF-methodology rewrites all include 6-8 cross-domain examples per Kyle's generalization note. Researcher shrank ~−100 tokens (Verify-Before-Elaborating compressed). Orchestration prompts shrank: synthesis ~−350, direct-answer ~−180, team-lead-decision net-zero or slight negative (5 CRITICALs → 1). Overall: archetypes traded tokens for cross-domain robustness; orchestration prompts traded redundancy for focus. The example density was authorized in `feedback/kyle.md` ("these prompts must handle things as they come up from users that have nothing to do with chips").

**Out of scope (deferred to Chunk 06):** individual P2/P3 findings that don't fit a cross-cutting pattern — RES-F1 (Stop Conditions tiebreaker), WRI-F3 (length-source precedence), ENG-F1 (artifact-aware framing), TLD-F2/F3/F4 (examples coverage, history.slice(-10), brief field length caps), DIR-F2 (ask-for-context examples), INT-F1 (stale "Creative" reference), INT-F3/F4/F5/F6 (interview prompt cleanups), § 4.4.3 "Custom" archetype non-existence question.

Tests: **508 + 16 skipped** unchanged (prompt-content changes aren't unit-testable at the content level; structural test pins preserved — "Specialist Rules" header, "Presenting Your Team's Work", "CONTINUATION briefs", "Workspace Context", "## Decision Framework", route/missingRole/tool-choice). Typecheck clean. Preview-verification on 10 stress-test scenarios confirmed by Kyle before merge.

## Fix-sprint Chunk 04 — Code reliability (AE-F2 / AE-F3 / MEM-F2 / MEM-F3) — 2026-04-23

Fourth chunk of the six-chunk fix sprint from `plans/fix-sprint-from-audit/`. Two reliability clusters that share one goal — make failures visible and races impossible. Extends the no-silent-catch doctrine (shipped by the workflow audit + Chunks 01-02) into `agent-execution` + `memory`, and ports Chunk 02's atomic-RPC pattern to the memory module's `supersedeMemory` race. Six commits on `fix-sprint/04-code-reliability`, squash-merged to main as PR #12 (`c3c8df7`).

**Cluster A — silent-catch tightening (3 commits, pure edits):**

- **AE-F2 — `finalMessage()` silent catch at `agent-execution/index.ts`.** Replaced silent `catch { break }` at the post-successful-stream boundary with warn + explicit accumulated-usage yield + `truncated` + `return`. Pre-fix bug surface: a Researcher call that invoked `web_search` successfully but hit an SDK bug in `finalMessage()` would complete without any `source_url` events — the user sees the deliverable but the Execution Theater's "Sources" tab is silently empty. The explicit usage yield preserves token-accounting parity: the current `break`-then-fall-through path emits accumulated prior-turn tokens via the end-of-function `if (totalInputTokens > 0 …) yield` block — a naive `return` would skip that and silently under-count `session.logTokens` on multi-turn conversations.

- **AE-F3 — malformed tool JSON silent skip at `agent-execution/index.ts`.** Replaced silent `catch {}` with warn naming the tool + raw JSON prefix (200 chars) for grep-ability. Pre-fix bug surface: an LLM that hallucinated non-parseable tool arguments would have its `tool_call` event silently dropped — the specialist silently produces a deliverable referencing research that never ran. Log-only fix satisfies the invariant; the pre-existing stream-time vs. end-of-turn asymmetry (same tool block may still re-execute via `finalMessage.content`'s custom-tool loop) is documented in-line and deferred for a follow-up decision once production data shows malformed-JSON frequency.

- **MEM-F3 — `increment_memory_access` silent drop at `memory/index.ts`.** Replaced `void db.rpc(...)` fire-and-forget with `.then(onFulfilled, onRejected)` that logs both Supabase failure surfaces: `result.error` (fulfilled-with-error — RPC signature mismatch, constraint violation, PostgREST error) AND promise rejection (network/transport). Pre-fix bug surface: RPC failures silently let `access_count` + `last_accessed_at` stay stale, which feeds `computeFinalScore`'s importanceWeight — frequently-accessed memories would quietly lose ranking priority with zero operator signal. Plan.md's literal `.catch(err => …)` wouldn't have compiled against Supabase's `PostgrestFilterBuilder` AND would have missed the `result.error` case entirely — which is the bulk of the failure surface this finding targets. Keeps fire-and-forget performance semantics (the search hot path doesn't wait on a ranking-input write); adds the breadcrumb the invariant requires.

**Cluster B — atomic supersede (3 commits: migration + TS + tests):**

- **MEM-F2 — `supersedeMemory` two-phase race at `memory/index.ts`.** New migration `supabase/migrations/202604230000001_supersede_memory_rpc.sql` — `CREATE OR REPLACE FUNCTION supersede_memory(UUID, TEXT, VECTOR(1024)) RETURNS memories` doing INSERT new + UPDATE old inside one PL/pgSQL transaction. TS caller becomes a single `db.rpc('supersede_memory', ...)` call; embedding stays JS-side (Voyage API key is server-only) and the vector flows into the RPC as JSON-stringified VECTOR(1024). Pre-fix bug surface: the two-phase JS `INSERT new → UPDATE old` had a 50-200ms window where a concurrent `hybrid_memory_search` returned BOTH rows as 'confirmed' — an in-flight specialist's memory block contained both the old fact and the new fact simultaneously, confusing downstream reasoning. Doing the two writes atomically server-side closes that window. Inline doc-comment on the RPC caller explains WHY this is an RPC call — mirrors Chunk 02's `set_task_status` inline pattern. Prevents a future refactor from silently reintroducing the two-phase race. ON CONFLICT DO NOTHING + fallback SELECT mirrors the JS `saveMemory` 23505-dedup path so supersede stays idempotent against `memories_content_dedup_idx` (migration 202604220000002). Idempotent (`CREATE OR REPLACE FUNCTION`). Includes `NOTIFY pgrst, 'reload schema'` for immediate callability post-apply.

- **Regression pins (+9 tests).** New file `src/lib/agent-execution/__tests__/silent-catch.test.ts` (4 tests): single-turn AE-F2 yields only `truncated` (no prior usage accumulated), multi-turn AE-F2 yields accumulated turn-0 `usage` BEFORE `truncated` (the parity piece — prevents `session.logTokens` under-counting), AE-F3 warn shape (names tool + raw prefix), AE-F3 stream continuation past the malformed block. Extensions to `memory.test.ts` (5 tests): MEM-F2 RPC-args shape pin (locks in the Postgres function signature against drift), MEM-F2 error-surfacing with `[memory]` prefix, MEM-F2 dedup-collision ON CONFLICT fallthrough reusing existing row (no duplicate created, old row points to the winner), MEM-F3 `{error}` surface (the common case — RPC failure without rejection), MEM-F3 rejection surface (network/transport case — covers both branches of the `.then(onFulfilled, onRejected)` handler).

**Sibling sweep.** Per Kyle's `feedback_broaden_fixes.md`: grepped for `catch\s*\(\s*[a-zA-Z_]+\s*\)\s*\{\s*\}`, `catch\s*\{\s*(//[^\n]*\s*)?\}`, and `void\s+(db|supabase|embed|memory)\.` across `src/lib`. Zero sibling silent-catch / fire-and-forget sites. The one `.catch(() => {})` hit in `orchestrator/index.ts:172` is intentional queue-drain semantics (errors are logged on the subsequent `.catch` in the same chain) + legacy code slated for Stage 4 retirement. Skipped.

**Why the `.catch()` → `.then(onFulfilled, onRejected)` divergence from the plan.** The plan.md and audit's § 2.2 both wrote `.catch(err => …)` on the Supabase RPC builder. That compiles against a `Promise`, but `db.rpc(...)` returns a `PostgrestFilterBuilder` — thenable but does not expose `.catch()`. Typecheck surfaced `TS2551 Property 'catch' does not exist on type 'PostgrestFilterBuilder<…>'`. More importantly, even if it had compiled, `.catch()` alone would have missed the primary MEM-F3 failure surface: RPC errors come back via `result.error`, not via promise rejection. The shipped version uses `.then(onFulfilled, onRejected)` which is thenable-compatible AND covers both failure surfaces. Pattern generalizes for any future fire-and-forget Supabase RPC call.

**CLAUDE.md updates.** Two new ⭐ Live Invariants added to Modules & Architecture: "Silent catch invariant covers Supabase RPC too — use `.then(onFulfilled, onRejected)`, not `.catch()`" and "`supersedeMemory` uses atomic `supersede_memory` RPC — never reintroduce a JS-side SELECT-then-INSERT-then-UPDATE." Database & Workflow invariant for read-modify-write cross-referenced (memory module now shares the workflow module's doctrine). Two `[memory]` ⭐ entries added to `docs/design-decisions.md` (atomic supersede + RPC error logging pattern).

**Out of scope (deferred to other chunks):** AE-F4 source URL double-emit, AE-F5 `executeAgent` pause_turn cap, AE-F6 streamAgent fallback-schedule test gap → Chunk 06. MEM-F4 dead code + `updateMemory` user-id scope → Chunk 06. WF-F2 / WF-F3 → Chunk 05. Parallel auto-mode dispatch implementation itself → Stage 3.5 sprint.

Tests: 508 → **517 + 16 skipped** (+9). Typecheck clean. Post-review at `plans/fix-sprint-from-audit/04-code-reliability/feedback/post-review.md`; `.catch()` → `.then()` deviation note at `feedback/agent.md` NOTE[1].

## Fix-sprint Chunk 05 — Runtime polish + refresh-only bug class sweep — 2026-04-24


Shipped as PR #14, squash-merged as `785eb29`. Two packages of work bundled together: (a) the 7 planned Chunk 05 fixes from `plans/fix-sprint-from-audit/05-runtime-polish/plan.md` (CS-F1/F2/F3 + WF-F2/F3 + CV-F1), pre-session; (b) a full root-cause sweep of three refresh-only bugs (sym 1 / 2 / 3) Kyle reported during preview testing, replacing an initial band-aid proposal with architectural fixes. Also shipped: CI db-migrate unblocked + broken `messages_wdk_dedup` migration deleted.

**(a) Planned Chunk 05 fixes.**
- **CS-F1** `sse-processor.ts` — Reorder terminal branches so sticky `sawTerminal` flips BEFORE `onTerminal()` fires; wrap callback in try/catch. Extract `fireTerminal()` helper so the rule is single-sourced across done / checkpoint / run_failed. ChatPanel's event try/catch narrowed: JSON.parse failures stay swallowed (malformed event); processEvent throws surface with `console.warn` but don't kill the stream. +4 tests.
- **CS-F2** `CheckpointBar.tsx` — Split setState updater from side effect in the countdown hook — the updater was firing its state-read AND a timeout-cancel side effect in the same pass. Under React 18 strict mode + double-invocation, the side effect ran twice while state transitioned once, causing the countdown to stall on the Review shelf.
- **CS-F3** `ChatPanel.tsx` — Mount-reconnect forces `startIndex=0` for running specialists. Pre-fix: cursor-based resume skipped mid-stream deltas because DB doesn't persist mid-stream specialist content. Full-replay rebuilds the tab correctly; `appendSpecialistText`'s wdkIdx-dedup prevents double-applying events already on screen.
- **WF-F2** `workflow/index.ts:hydrateRun` — Per-agent fallback merge for the JSONB `specialist_outputs` column (legacy). Pre-fix: if ANY agent's normalized-table read failed, ALL agents fell back to the legacy column. Per-agent merge + explicit `.catch(warn)` per agent isolates failures.
- **WF-F3 (migration + TS)** — New migration `202604230000002_workflow_runs_retry_of_unique.sql` with a partial UNIQUE INDEX on `retry_of WHERE retry_of IS NOT NULL`. `createRetryRun` catches 23505 and returns the existing retry row. Race: two rapid clicks → both reads see "eligible" → both INSERTs succeed → two retry rows + double-bill. Partial UNIQUE + 23505 dedup closes it.
- **CV-F1** `conversation/index.ts:updateTitle` — New `opts.onlyIfNull` makes provisional-title writes conditional on `title IS NULL`. Haiku-generated titles stay unconditional and always win the race against a delayed provisional-title write.

**(b) Refresh-only bug class sweep.** Kyle's preview of the planned Chunk 05 surfaced three bugs that only manifest on hard-refresh mid-workflow. Initial handoff proposed "revert CS-F3 + add mid-stream flushes + skipCheckpointReplay flag" — which a deep audit proved was a band-aid (mid-stream flushes leave an irreducible gap between flush boundaries; reverting CS-F3 just re-introduces the bug CS-F3 was solving). Real root causes, fixed architecturally:
- **SSE-F1 — `sse-processor.ts:588` `clearCheckpoint()` was OUTSIDE the revision if-guard.** The inline comment already documented the intent ("replayed task_status=running from original dispatch should be a no-op") but the implementation fired on every task_status=running event. Under CS-F3's full-replay, the early task_status=running replays wiped any checkpoint set later in the same replay stream → shelf never stabilized. Fix: move clearCheckpoint INSIDE the guard alongside resetSpecialistTabForRevision. +3 regression pins.
- **sym 3 — deterministic SSE messageIds ≡ DB `messages.id`.** Kickoff SSE event emitted `messageId="kickoff:<runId>"` (literal string); `addMessage` wrote the DB row with `gen_random_uuid()` (UUID). Under replay, the two values never matched — sse-processor's `prev.some(m => m.id === messageId)` dedup at line 378 missed, created a duplicate bubble. Fix: new `messageIdFor(kind, runId, agentId?, revision?)` util in `src/lib/uuid.ts` computes a deterministic UUIDv5 from a logical key. All 6 WDK-era emit sites (kickoff / synthesis / direct / gap / failure / dispatch) updated to pass the same UUID to BOTH `emitToStream` AND `conversationModule.addMessage`. UUIDv5 survives WDK step retries (same input → same UUID → PK collision → addMessage returns existing row). Installed `uuid` + `@types/uuid`; frozen namespace UUID `8837db79-f11e-4852-bd6b-8d52cc350309` committed to source.
- **SSE-F2 — `skipCheckpointReplay` flag on the checkpoint-resolve reconnect.** Root cause of sym 2 (shelf flicker + 2 clicks): the checkpoint-resolve useEffect opens a reconnect at cursor+1 which lands on the stale checkpoint event; sse-processor's default handler fires `fireTerminal` (breaks outer loop) + `setCheckpoint` (re-shows shelf). Fix: context flag threaded via `SseProcessorDeps` → `openReconnectStream` opts → `startTrackedReconnect` opts; set `true` ONLY in the checkpoint-resolve useEffect. When true, the handler returns early (no fireTerminal, no setCheckpoint) so the outer loop proceeds to chain-reconnect at `lastIdx+1` which delivers `checkpoint_resolved` + the synthesis stream. +3 pins. Every other reconnect trigger (mount, Realtime, continuity) defaults to `false` — checkpoint genuinely terminal in those contexts.
- **SSE-F3 — server-side `/api/chat/stream` filter re-reads run state at EVENT time, not at stream-open.** Root cause of sym 1 (which persisted after SSE-F1): the filter at `src/app/api/chat/stream/filter.ts` used a `runStatusAtOpen` snapshot. Mount-reconnect opens while status=`running` / checkpoint=null (the common mid-stream-refresh case). Workflow transitions to `held` mid-stream and emits a `checkpoint` SSE event. Filter still sees the stale `running` snapshot and drops the LIVE checkpoint. Client never receives it → shelf never appears. Fix: `isStaleCheckpointEvent(event, {currentStepIndex})` replaces `isStaleCheckpoint(event, runStatus)`. Route.ts re-queries `workflowModule.getRunById` on every checkpoint event and hands `run.checkpoint?.stepIndex` to the filter. Match on stepIndex (not just status="held" — interactive runs have two checkpoints sharing that status; stepIndex is the precise identity). +2 net pins. One DB roundtrip per checkpoint event (rare; negligible vs. correctness). Confirmed sym 1 fixed on preview.

**(c) Migration hygiene.**
- **CI db-migrate unblocked** (had been failing since 2026-04-22). Chunk 05 Commit 1: renamed 3 local files BACK to their DB versions (202604220000003/4/5 → 20260420205530 / …232852 / …000119). The DB's `schema_migrations` table had these under 14-digit Supabase-CLI-default timestamps from the `sprint/wdk-stage-3` branch's `workflow_dispatch` apply on 2026-04-19; later the filenames were renamed to 15-digit convention before merge, which broke `supabase db push`'s version-match. Rename local → match DB → CI passes. First green `db-migrate` run since 2026-04-19 confirmed post-merge.
- **Deleted `supabase/migrations/202604220000001_messages_wdk_dedup.sql`.** Design collapsed legitimate multiple team-lead messages per run — kickoff + synthesis both have `agent_id=null, role=assistant`. Production query confirmed 34 existing duplicate groups, all legitimate (kickoff+synthesis pairs, specialist+revision pairs). Had this migration applied, `addMessage`'s upsert-ignoreDuplicates would have silently dropped every synthesis message after the kickoff. Prod DB never got the migration (CI had been failing) — deleted file has no cleanup implications. Replaced by the UUIDv5 messageId scheme above: PK uniqueness handles retry-dedup correctly without collapsing logically distinct messages.
- **`addMessage`'s 23505-catch simplified.** The prior partial-idx-specific lookup branch is reachable only in dev envs that manually applied the broken migration; it now throws loudly rather than fall through to a lookup that might return a different logical row.

**CLAUDE.md invariants added:** 4 under Streaming & Reliability (SSE idempotence under replay; task_status=running revision-only guard; checkpoint context semantics via skipCheckpointReplay; server-side freshness re-read at event time with stepIndex match); 1 under Streaming & Reliability for SSE messageId ≡ DB messages.id; 2 under Migrations (no-rename-applied + 3-file historical exception).

**What this unlocks:**
- Chunk 06 (final cleanup) can pick up — Chunks 01-05 all complete.
- Refresh-only bug class is closed. Kyle's beta testers can hard-refresh at any point in a workflow without losing state, duplicating messages, or stalling on the checkpoint shelf.
- CI db-migrate is green; future migrations land automatically on merge to main. No more MCP back-fills.

**Out of scope (deferred to Chunk 06):** P3 code findings (AE-F4 source URL dedup, AE-F5 pause_turn cap, AE-F6 streamAgent fallback tests, MEM-F4 user-id scope, CS-F4 scrollTimer cleanup, CV-F2 message tie-breaker); per-archetype prompt finds (RES-F1 / WRI-F3 / ENG-F1 / STR-F4); orchestration prompt finds (TLD-F2/F3/F4, DIR-F2, RVW-F1/F2); interview prompt finds (INT-F1, INT-F3-F6). Full list at `C:\Users\Kyle\.claude\plans\fix-sprint-from-audit\06-hygiene-cleanup\plan.md`.

Tests: 517 → **549 + 16 skipped** (+32 across CS-F1/F2/F3 + WF-F2/F3 + CV-F1 + SSE-F1/F2/F3 + UUIDv5 + addMessage). Typecheck clean. Sym 1/2/3 preview-verified by Kyle before merge. CI db-migrate: SUCCESS on merge push (first green since 2026-04-19).

## Fix-sprint Chunk 06 — Hygiene cleanup (P3 code + per-archetype prompt + interview cleanups) — 2026-04-23 → 2026-04-24


Sixth and final chunk of the six-chunk fix sprint from `plans/fix-sprint-from-audit/`. Eleven commits on `fix-sprint/06-hygiene-cleanup`. Originally PR #16 was opened pending a "second prompt audit" (handoff at `docs/handoff-prompt-audit.md`); the audit was pre-empted by the VPR refactor and Chunk 06 ships as part of the same merge wave.

**(a) Code hygiene (5 commits — Group A).**

- **AE-F4 — turn-scoped source URL dedup** (`agent-execution/index.ts`). Two extraction paths run on the same `finalMessage`: the structured pass (web_search_tool_result + web_fetch server_tool_use) and the fallback regex over stringified content. Pre-fix, URLs that appeared in BOTH paths were double-emitted as `source_url` SSE events. New `yieldedUrls: Set<string>` scoped to the finalMessage extraction block coordinates both paths. Scope intentionally tight — the Set does NOT span the later custom-tool-result extraction at the bottom of the function (different turn, different data source). DB was already shielded by the `workflow_source_urls (output_id, url)` UNIQUE + ignoreDuplicates pattern; the wire double was the only user-visible symptom.
- **AE-F5 — `executeAgent` pause_turn cap** (`agent-execution/index.ts`). Added safety cap of 5 pause_turn iterations on the streaming retry loop. Pre-fix, an LLM that stayed in an infinite tool-call loop could exhaust the function's 300s timeout on retries. Cap is generous (real research turns rarely exceed 2-3 pause_turns); designed as a safety net not a feature.
- **AE-F6 — streamAgent fallback test coverage.** Pure test addition. Pins the auto-fallback-to-Haiku-on-Sonnet-overload path that Kyle is on Tier 1 and depends on. Was test-gap, not behavior-gap.
- **MEM-F4 — `updateMemory` user-id scope** (`memory/index.ts`). Last memory-module mutator missing the user_id filter. `confirmMemory`, `dismissMemory`, `deleteMemory`, `pinMemory` all already filter by `.eq('user_id', userId)`; `updateMemory` was the outlier with `.eq('id', id)` only. P3 because zero production callers today (Sprint M will wire the function). Fixing the signature now means Sprint M inherits the safe contract from day one. WP-A1 dead-type removal landed in the same commit (an unused `WorkflowProgress` type that drifted out of use during Stage 3).
- **CS-F4 — `scrollTimerRef` cleanup on unmount + deps change** (`ChatPanel.tsx`). Pre-fix, the auto-scroll timer effect didn't return a cleanup, so unmount mid-stream left the timer running on a dead component. Tightened to a per-effect-invocation ref + `=== timer` guard so cleanup only cancels its OWN timer, not a newer timer set by a subsequent re-run.
- **CV-F2 — deterministic message ordering under identical timestamps** (`conversation/index.ts`). Pre-fix, `getMessages` sorted by `created_at` alone. Postgres `timestamp with time zone` has microsecond resolution; under WDK kickoff + first specialist `addMessage` in the same tick, OR Stage 3.5's parallel dispatch adding multiple specialist messages concurrently, two rows CAN land in the same microsecond bucket. Two consecutive page loads could render the same conversation in two different orders. Fix: secondary sort by `id` ascending (UUIDs aren't semantic but ARE deterministic). The proper-fix-but-scope-creep alternative is a serial `seq` column + backfill migration; deferred.

**(b) Prompt cleanups (5 commits — Group B + interview).**

- **RES-F1 — Researcher Stop Conditions tiebreaker** (`archetypes.ts`). Made the stop-when-budget-exhausted rule concrete: "stop after 8 of 10 web_search calls or 6 of 8 web_fetch calls" instead of "stop when running low." (Note: "budget" wording flagged for follow-up rename to "remaining tool-call allowance" to avoid colliding with Sprint M.5's per-user-per-day cost-governance "budget" concept; trivial one-commit change held for Kyle's call.)
- **WRI-F3 — Writer length-source precedence**. Brief beats user-stated length beats archetype default. Closes ambiguity about which length the Writer should follow when they conflict.
- **STR-F4 — Strategist "Always Name One Risk Per Path"**. Added explicit rule that for every recommended path, the Strategist names ONE downside / risk / failure mode. Prevents over-rosy strategy outputs.
- **ENG-F1-narrow — Engineer artifact-aware framing**. Concrete artifact-shape guidance for code vs config vs no-code vs DevOps vs sketch — pairs with the Source-of-Spec / Environment-Assumptions cases shipped in Chunk 03's P3.
- **TLD-F2/F3/F4** (`prompt-assembler.ts:assembleTeamLeadDecision`). F2: full examples coverage (every archetype gets a routing example). F3: cap conversation history to `slice(-10)` so very long conversations don't blow the routing prompt. F4: brief field length caps so a runaway specialist brief can't dominate the dispatch prompt.
- **RVW-F1/F2** (`assembleReviewHandoff`). F1: Review handoff polish (consolidate scattered review rules). F2: explicit "only propose memories that are NEW" pin in the review prompt — guards against the team lead re-proposing memories that already exist (test-pinned).
- **DIR-F2 — direct-answer 1-question cap** (`content-team.ts:buildBaseDirectPrompt`). Concrete limit: when a user asks an open-ended question and the team lead needs more info, ask AT MOST 1 clarifying question per turn. Pre-fix, Sonnet sometimes asked 3-4 clarifying questions in a single direct-mode response.
- **INT-F1, F4, F5** (`interview-prompt.ts`). F1: removed stale "Creative" archetype reference (we have 7 archetypes, not 8). F4: tightened specialist-interview systemPrompt-generation guardrails. F5: explicit boundary between archetype behavioralProtocol and interview-generated systemPrompt (the audit's INT-F5 finding — interviews generated systemPrompts that overrode rules already in the archetype protocol).
- **INT-F3, F6** (`interview-modules.ts`). Expanded per-archetype `exampleQuestions` to 7 user types (scientist, marketer, consultant, small_business_owner, executive, creator, general). Pre-fix had 3-4 user types unevenly distributed; the expansion makes the interview's question generation cover the full Trellis target audience.
- **CLAUDE.md cleanup** (`c8fff53`). Removed a stale reference to a "Custom" archetype that doesn't exist in `archetypes.ts` (only the 7 named archetypes do). Closes Group H / Q1 from the audit.

**Tests:** 517 → 558 → 559 (+42 across Chunk 06 commits). Typecheck clean throughout the chunk.

## Shared Verification Protocol refactor (VPR) + gap-card replay-idempotence fix — 2026-04-24

Two pieces of work shipped together on `refactor/verification-protocol-shared-block`. (a) The Verification Protocol Refactor (VPR) factors the Class A/B + Source-of-X + Error Recovery + Output Structure + Confidence Calibration shape out of six archetype `behavioralProtocol` strings into ONE shared `SPECIALIST_VERIFICATION_PROTOCOL` block, plus adds an instruction-hierarchy preamble to `SPECIALIST_GUARDRAIL`. Plan at `~/.claude/plans/shared-verification-protocol-refactor.md` (T1-T11.5, all checked). (b) A root-cause fix Kyle caught during VPR's preview-test run: the "Create [archetype]" gap-suggestion card rendered twice when the team lead identified a missing role (DoubleAskingForStrategistHAR.ha, `49fb4e3`).

**(a) VPR — what shipped (13 commits, T1 → T11.5):**

- **T1 — instruction-hierarchy preamble in `SPECIALIST_GUARDRAIL`** (`prompt-assembler.ts`). New 2-3 sentence preamble at the top of the GUARDRAIL block names the precedence order: (1) Specialist Rules > (2) archetype protocol > (3) Verification Protocol > (4) brief > (5) PCP/memory. The brief can scope WHAT a specialist does for a run; it does NOT override HOW they verify or the six Specialist Rules. Closes the C21 instruction-hierarchy-explicitness class from the meta-review (`plans/hi-please-review-system-starry-thacker.md`). Existing 6 GUARDRAIL bullets unchanged.

- **T2 — `SPECIALIST_VERIFICATION_PROTOCOL` constant** (`prompt-assembler.ts`, ~420 tokens). Carries: (1) Class A/B classification shape + default-to-Class-A fallback + subject-level backstop against keyword-stripping; (2) the three-case User-Provided-Inputs-Primary pattern; (3) Error Recovery; (4) default Output Structure (flags → findings → gaps, with archetype-may-refine clause); (5) Confidence Calibration. Each archetype protocol continues to name its OWN Class A triggers, cross-domain examples, Source-of-X cases, domain-specific output sections, and any archetype-unique rules.

- **T3 — inject the shared block in specialist assemblers ONLY** (`assembleAgentHandoff` + `assembleRevisionHandoff`). Block order in composed specialist prompts becomes `[interview systemPrompt]` → `[archetype behavioralProtocol (slimmer)]` → `Platform Context` → `memoryBlock` → `PCP` → **`SPECIALIST_VERIFICATION_PROTOCOL` (NEW)** → `SPECIALIST_GUARDRAIL` (with new preamble). Team-lead surfaces (direct / review / synthesis / decomposition / decision / intent-check) NOT touched — those aren't deliverable-production contexts and have their own dedicated prompts. `compileSystemPrompt` does NOT include the new block (same boundary contract as `SPECIALIST_GUARDRAIL`).

- **T4-T9 — strip shared shape from six archetypes** (`archetypes.ts`). Researcher (T4), Writer (T5), Analyst (T6), Strategist (T7), Engineer (T8), Reviewer (T9) all shrink 15-45% each as they drop the shape that's now in the shared block. They KEEP their domain-specific Class A triggers, cross-domain examples, Source-of-X cases, and their archetype-unique refinements (Researcher's Tool Use / Stop Conditions / Iterative Search / Source Citation; Writer's Structure Before Prose / Match the Format / Revisions Replace; Analyst's Methodology-Visible-Conclusion-First / Confidence Levels / Actionable Output; Strategist's Framework Selection / Always Name One Risk Per Path / Prioritization Rationale; Engineer's Security / Error Handling / Produce the Right Deliverable Shape / Explain Trade-offs; Reviewer's What Review Means Here / Internal Quality Standards / What to Surface / fix-don't-annotate output override). Researcher specifically adopted the cleaner Tool Use + Output Structure prose from Kyle's `researcher-prompt-rewrite.md` draft WHILE PRESERVING the Class A/B naming + trigger list + domain-adaptive thresholds the draft omitted. `team_lead` archetype untouched (no `behavioralProtocol`).

- **T10 — cross-archetype dedup assertion** (`prompt-assembler.test.ts`). Test pin: for each pair of archetypes, no shape-fragment string from the shared block appears in both protocols. Guards against drift back to per-archetype duplication.

- **T11 — CLAUDE.md invariants + design-decisions entry.** Five new ⭐ Prompts invariants: shape lives in shared block (with archetype-specific triggers + examples per-archetype); instruction hierarchy explicit in GUARDRAIL preamble; shared block injected only by specialist assemblers, never by `compileSystemPrompt`; do NOT weaken Class A/B to single-keyword gating. design-decisions.md `[prompts]` ⭐ entry naming the meta-review and the per-archetype application map.

- **T11.5 — live LLM regression corpus** (`verification-regression-corpus.test.ts`, gated behind `PROMPT_REGRESSION=true`). Five canned scenarios run Sonnet against the shared-block-equipped specialists and use Haiku as a structured grader. All 5 scenarios pass on the latest run: Class A time-varying subject (Intel/Mac), Class B evergreen concept (x86 architecture), user-provided data primacy (Q3 numbers), instruction-hierarchy conflict (avoidance vs Source Citation), revision persists the shared block. Cost ~$0.40 per full run; not in CI; Claude runs locally.

**(b) Gap-card replay-idempotence fix (1 commit, `49fb4e3`).** Reported by Kyle on 2026-04-24 from the Strategist gap-block scenario. Captured in `DoubleAskingForStrategistHAR.ha` — two SSE streams replayed the same five WDK-indexed events. The team-lead bubble (keyed on UUIDv5 messageId from Chunk 05) survived; the gap-suggestion card (keyed on per-event `uuid()`) duplicated.

- **Root cause: status-row handlers (`gap_suggestion`, `memory_saved`, `memory_suggestion`) violated the SSE-idempotence-under-replay invariant.** All three used `id: uuid()` per event in `setMessages`, so the local-state dedup could not match across replay.
- **Fix.** Each handler now derives its `setMessages` row id from a server-stable key. `gap_suggestion`: `gap-suggestion:${pendingRunId}`; `memory_saved`: `memory-saved:${memoryId}`; `memory_suggestion`: `memory-suggestion:${memoryId}`. New ⭐ invariant added to Streaming & Reliability.

Tests: 549 → **585 + 21 skipped** (+36 across VPR pins + corpus + gap-card SSE idempotence + memory-event idempotence). Typecheck clean.

## Option C Chunk 0 — Voice-block-for-specialists tactical patch — 2026-04-25

Pre-fix: `buildVoiceBlock` was injected only at conversational team-lead surfaces (direct / review / synthesis / interview). Specialist dispatch deliberately bypassed it on the principle that specialists produce deliverables, not chat. But Kyle's most-corrected agent is Casey the Writer ("less formal, drop the jargon, more human"), and the corrections never stuck because no anti-AI-ish writing rule reached Casey's prompt with structural weight. Chunk 0 ships the relief patch (1-2 days); Sprint M is the architectural fix (3-5 ships out).

**What shipped (commit `27b3cbd` via PR #17, +736 / −22 across 6 files):**

- **`src/lib/voice-block.ts`** — module-level `HUMAN_VOICE_RULES` constant (single source of truth for the 8 anti-AI-ish bullets). New `buildSpecialistVoiceBlock(contextSections?): { staticRules, communicationStyleLine }` returns the two-half shape designed for Chunk 0.5's cache split (static rules → cached prefix; comm-style line → variable suffix). Skip-list excludes greeting paragraph (specialists don't address user), identity-question handling, warmth-from-substance — none apply to specialist deliverables.
- **`src/lib/orchestrator/prompt-assembler.ts`** — `PROSE_VOICE_ARCHETYPES = {writer, reviewer, strategist}` set + `buildSpecialistVoiceForAgent(agent, contextSections)` helper. Wired into `assembleAgentHandoff` + `assembleRevisionHandoff` BETWEEN `SPECIALIST_VERIFICATION_PROTOCOL` and `SPECIALIST_GUARDRAIL`. Soft 4500-token guard (`applyPromptBudgetGuard`) on the composed specialist prompt — over budget AND low-confidence memory present → strip via `stripLowConfidenceMemorySection`; otherwise log `[prompt-assembler.budget-overflow]`.
- **Skip-list (no slim block)**: Researcher (reference docs with structure governed by Researcher's Output Structure + Sources sections), Analyst (data outputs are Methodology-First + Actionable Output, not prose), Engineer (code/config artifact-shapes, not prose). Locked per-archetype gating list in `docs/design-decisions.md` `[prompts]` ⭐ entry.

**CLAUDE.md `Voice` section** overhauled (4 → 7 bullets) covering: two voice surfaces (full vs slim); structured `{staticRules, communicationStyleLine}` return shape rationale; injection-point composition order; soft 4500-token budget; displayName threading (full block only); `compileSystemPrompt` displayName signal.

**Preview-test (2026-04-25) surfaced two architectural truths the patch was always going to be limited by:**
1. **Interview-baked agent prompts can override late voice rules.** Kyle's Alex (Writer) had interview-generated `system_prompt` clauses that directly contradicted the slim block's "Prefer prose over bullet-lists" rule. Identity statements at the TOP of the prompt outrank late voice rules in transformer attention. Tactical fix: Alex's `system_prompt` rewritten directly in production DB (Supabase MCP UPDATE, scoped to Kyle's account). Structural fix: Sprint M Piece 7 (editable agent system_prompt UI + interview-flow rewrite that produces less prescriptive voice instructions).
2. **Memory captures the corrections but never consolidates.** Supabase MCP query confirmed Kyle's user has 158 confirmed memories, 100% unattributed (`agent_id = null`), of which ~30 are explicitly about avoiding AI-ish writing patterns. None consolidated. Memory selector's 800-token budget admits ~5-8 per dispatch via hybrid retrieval; even those land as 5-8 separate ~50-100-token rules competing for Sonnet's attention, not one durable signal. Validates Sprint M scope (Pieces 3 + 4: per-agent attribution + consolidation).

Tests: 585 → **619 + 21 skipped** (+34 across `voice-block.test.ts` + `prompt-assembler.test.ts`). Typecheck clean.

## Option C Chunk 0.6 — Team-lead silent-substitution rule + global Temporal/Project Context — 2026-04-25

Closes the team-lead silent-substitution failure mode Kyle surfaced in Chunk 0's preview test: Riker confidently asserted *"GPT-4o is OpenAI's latest major release"* on 2026-04-25 — silently stale by ~15 months past Sonnet 4's reliable knowledge cutoff (January 2025). Master plan §4.6 + §6.11 documented three structural gaps; this chunk closes Gaps 1 + 2. Gap 3 (architectural team-lead pre-response verification capability) is Sprint V's expanded scope (master plan §14.1).

**Three-layer fix (commit `2abcc75`, +952 / −12 across 15 files):**

- **Layer 1 — silent-substitution rule for team-lead direct mode.** New "## When you can't verify a user-named specific" section in `buildBaseDirectPrompt` (`content-team.ts`). Mirrors `SPECIALIST_GUARDRAIL` bullet 1 for the conversational surface — same RULE, different voice. Names the verification offer ("could you share a link, or want me to have a Researcher look into it?"), the routing-decision affordance (Researcher dispatch with verify-X brief, or `missingRole="researcher"` gap), and explicitly references the symmetric specialist rule for cross-surface contract visibility. Single-source-of-truth via structural inheritance, NOT copy-paste of identical wording.

- **Layer 2 — global Temporal Context primitive.** New `buildTemporalContextBlock(ctx)` helper. `compileSystemPrompt` gains 4th optional param `temporal?: TemporalProjectContext`. Block injects AFTER Platform Context, BEFORE PCP. Same block also injects in the four assemblers that bypass `compileSystemPrompt` (`assembleDirectHandoff`, `assembleSynthesisHandoff`, `assembleReviewHandoff`, threading on `assembleAgentHandoff` / `assembleRevisionHandoff`). Block prose: *"Today is [Day, Month DD, YYYY]. Your training data has a cutoff of [Month YYYY] — that's [N] months before today. When the user names a subject that changes frequently (products, prices, versions, policy, news, sports rosters, public figures' roles, current events), assume your knowledge may be stale and verify before asserting."*

- **Layer 3 — active project name (when in scope).** New `buildProjectContextBlock(ctx)` helper renders `## Project Context\nYou're working in the user's "[Name]" project. [optional brief.]` after Temporal Context.

- **Plumbing — `MODEL_TRAINING_CUTOFFS` + adapter threading.** New file `src/lib/agent-execution/model-cutoffs.ts` exporting `MODEL_TRAINING_CUTOFFS` (Sonnet 4 = "January 2025", Haiku 4.5 = "February 2025" — Anthropic's published *reliable knowledge* cutoffs, the values Anthropic itself uses in Claude's own injected system prompt) + `formatCurrentDate` + `monthsSinceCutoff` + `getTrainingCutoff` helpers. API adapters (`chat/route.ts` + `chat/retry/route.ts`) compute the four temporal fields ONCE per request via the helpers + `projectModule.getProject(projectId)?.name` for project name. Threading: `HandleMessageOptions` (legacy) / `WdkStartParams → OrchestratorWorkflowInput` (WDK) → `RoutingContext` / step input → `temporalFromCtx(ctx)` / `temporalFromInput(input)` → assemblers. **Layer 2 isolation preserved**: orchestrator never calls `new Date()` itself, never imports `model-cutoffs.ts`, never calls `projectModule`. Mirrors `displayName`'s threading pattern exactly.

**CLAUDE.md invariants added:** 3 new ⭐ Prompts (silent-substitution applies to all user-facing surfaces; Temporal Context contract; reliable-knowledge-cutoff values, not raw training-data). Plus 1 ⭐ entry in `docs/design-decisions.md` `[prompts]`.

Tests: 619 → **665 + 21 skipped** (+46 across `model-cutoffs.test.ts` (12), `prompt-assembler.test.ts` (25+ for Temporal/Project blocks + threading regressions), `content-team.test.ts` (9 for Layer 1 silent-substitution), `wdk-runner.test.ts` (fixture extension)). Typecheck clean.

## Option C Chunk 0.5 — Prompt-cache split (static prefix + variable suffix) — 2026-04-25

Pre-fix: every dispatch's full system prompt went to Anthropic as a single block. The whole-prompt cache key included the user's PCP, memory block, Temporal Context — content that varies per request and per user. Result: cache hit rate ~0% on the dominant dispatch surface.

**What shipped (commit `1e27bd6` + verification commits `86f5693`/`b24bce0`/`6b632d0`/`09b8b95`/`a8a5981` via PR #19, squashed as `2d3669a`, +963 / −225 across 15 files).**

- **`agent-execution/types.ts`** — new `SystemBlocks` interface `{ staticPrefix: string; variableSuffix: string }`. `AgentConfig.systemPrompt: string` REMOVED and replaced by `AgentConfig.systemBlocks: SystemBlocks`. Breaking change for callers; all 18 sites updated.
- **`agent-execution/index.ts`** — new `buildSystemContent(blocks)` helper builds the `system` content array sent to Anthropic: 1 element when `variableSuffix` is empty, 2 elements when non-empty (`cache_control: ephemeral` on the first only). `prepareSdkTools(tools)` adds `cache_control: ephemeral` to the LAST tool entry — caches all tool definitions cumulatively per Anthropic's prefix-caching rule.
- **`orchestrator/types.ts`** — `HandoffEnvelope` carries `systemBlocks: SystemBlocks` (canonical) plus a derived `systemPrompt: string` (concatenation `staticPrefix + variableSuffix`, kept for backward-compat with tests + read-only inspectors).
- **`orchestrator/prompt-assembler.ts`** — new `compileStaticPrefix(agent)` returns archetype `behavioralProtocol` + Platform Context only. Byte-stable across all agents of the same archetype on the same Trellis deployment. **This is the cross-user cache key.** All 5 user-facing assemblers (`assembleAgentHandoff`, `assembleRevisionHandoff`, `assembleDirectHandoff`, `assembleReviewHandoff`, `assembleSynthesisHandoff`) populate `systemBlocks` per the membership contract. `buildSpecialistVoiceForAgent(agent, contextSections)` now returns `{staticRules, communicationStyleLine}` separately (the one-line caller change Chunk 0 designed for) — assembler routes static rules → prefix, comm-style line → suffix. `applyPromptBudgetGuard` measures combined prompt and trims memory's low-confidence subsection from the variable suffix only when over budget.
- **All callers updated**: 6 sites in `workflow-steps.ts`, 11 in legacy `orchestrator/index.ts`, 1 in `agent-management/index.ts` (interview). Three raw-string call sites wrap as `{ staticPrefix: theString, variableSuffix: "" }` — same caching as pre-0.5 for those non-handoff paths.
- **Lightweight cache log** (kept after diagnostic verification): `agent-execution` emits one `CACHE r=N w=N i=N o=N <model>` console.warn per Anthropic turn (both `executeAgent` and `streamAgent`). Front-loaded so `r=N w=N` fits in Vercel's log-table preview (~30 chars), making `query="CACHE r="` filtering cheap. Kept in production as a cost-analysis surface.

**CLAUDE.md `Streaming & Reliability`**: 2 new ⭐ invariants — "System prompt MUST split into static prefix + variable suffix" naming the canonical `AgentConfig.systemBlocks` shape, the membership contract for both specialist and team-lead surfaces, the order change in rendered specialist prompts, and the tools-cache rule (cache_control on LAST tool entry); plus the `CACHE r=N w=N i=N o=N` log invariant.

**What this unlocks + cost impact:** On a busy session of 10 dispatches in 5 minutes, the static prefix portion bills at ~20% of pre-0.5 cost (1 cache write + 9 cache reads at 0.1× base, vs 10 full writes pre-fix). Tools cache adds ~200-500 tokens of free caching. Sprint M's added Sonnet load (reconciliation + consolidation in Chunk 2) BENEFITS from this — without 0.5 first, Sprint M's memory writes would each have meant a cache miss.

**What was deferred** (per close-handoff): agent-scoped second cache breakpoint; `buildVoiceBlock` static-vs-variable split for team-lead surfaces; review tool's dynamic agentId-enum schema (can't cache cleanly because the agentId enum varies per run — acceptable); per-archetype tool caching split (tools are static per archetype today; one cache_control on the LAST tool entry caches all of them); real-API integration test (preview verification covers it more flexibly + the wire-shape unit pin in `fallback.test.ts` validates the request payload).

Tests: 665 → **688 + 21 skipped** (+23 across `prompt-assembler.test.ts` (19 pins for staticPrefix/variableSuffix membership + cross-user byte-stability + same-user byte-stability + voice-block routing + budget guard) + `fallback.test.ts` (4 pins for system content array shape + cache_control placement)). Typecheck clean.

## Option C Chunk 1 — Stage 3.5-parallel (auto-mode parallel dispatch) + workspace_open ordering fix — 2026-04-26

Two pieces shipped on PR #20 (squash commit `9e2aa75`).

**(a) Parallel auto-mode multi-agent dispatch via `dispatchSpecialistTeamStep` (commit `f6338f9`, +799 / −23 across 5 files).**

- **`src/lib/orchestrator/workflow-steps.ts`** — new `"use step"` function `dispatchSpecialistTeamStep(input, briefs, context)` that owns the team-step's single `getWritable()` writer via `withStepWriter`. **Phase 1**: pre-stream events (task_status running + status + agent_start + appendSpecialistOutput + setTaskStatus running) for every specialist serialized through the single writer. **Phase 2**: `Promise.all` of internal async work — each specialist's `streamAgent` runs concurrently with events buffered into a per-agent local `events: OrchestratorEvent[]` array via a `localEmit` closure. Per-specialist `createToolLifecycleTracker` instances point their `emit` callback at `localEmit`, NEVER at `emitToStream` — that's the regression-guard contract that closes the writer-contention class structurally. **Phase 3**: drain buffers in input-brief order through the single writer (text/source_url/tool_activity for agent[0] → agent_done + task_status done → addSourceUrl + updateSpecialistContent + markSpecialistDone + addMessage → next agent).
- **New pure helper `shouldUseParallelDispatch({executionMode, briefs, team})`** — gates parallel iff `executionMode === "auto"` AND `briefs.length > 1` AND no Researcher → Writer/Communicator pipeline (writer needs researcher's output as input). Mirrors legacy parallel/sequential gating at `index.ts:1659-1661`.
- **`src/lib/orchestrator/workflow.ts`** — workflow body branches on `useParallel`. When parallel: `await dispatchSpecialistTeamStep(input, briefsToDispatch, context)`, append all results to `completedOutputs`. When sequential: existing for-loop over `dispatchSpecialistStep` + interactive-mode checkpoint suspension preserved unchanged. Retry-from-step continuity preserved (`priorRunOutputs` filtering happens BEFORE the gating decision so the team-step never sees already-done briefs).
- **CLAUDE.md WDK Orchestrator**: 1 ⭐ invariant added covering the routing rule + the writer-contention regression class + the `localEmit` per-specialist contract.

**(b) Bundled fix: workspace_open SSE ordering bug (commit `37aa363`, pre-existing from `8d1da46` 2026-04-21).**

`persistBriefsStep` emits the `decomposition` SSE event (`workflow-steps.ts:862-869`). Pre-fix, `workflow.ts` emitted `workspace_open` AFTER `persistBriefsStep` returned, so the wire order was reversed:

```
decomposition  → client clears skeletonMode, populates cards
workspace_open → client sets skeletonMode=true, hides cards behind skeleton
```

Result: cards visible briefly after decomposition, then immediately re-hidden under "your team is planning this…" until the POST stream ended at the first checkpoint and ChatPanel.tsx:1033's last-resort `closeSkeletonGracefully()` fired. Reconnect streams (post-Continue clicks) had no `workspace_open` event so subsequent specialists' runs didn't blank — but the first specialist always did. Surfaced 2026-04-26 by Kyle's preview-test of PR #20. Fix moves the emit one block earlier (matches legacy `index.ts:797/810` ordering: `workspace_open` BEFORE the dispatch generator runs decomposition). Source-content test pin asserts position-of-emit < position-of-persistBriefsStep-call in the workflow.ts source — same pattern as Chunk 1's structural pins.

**What this unlocks + what's deferred:**
- **Unlocks**: True parallel dispatch in auto mode for non-pipeline teams. A 3-agent run that took ~45-60s sequentially now finishes in ~15-25s (bounded by the slowest specialist's stream time, not the sum of all three). Cards-blanking UX bug closed structurally.
- **Deferred to Chunk 1.5 (next)**: per-brief `dependsOn` replaces the team-archetype heuristic. Kyle's preview-test surfaced that the heuristic over-fires — a Researcher + Writer + Analyst team running on three INDEPENDENT topics (alpacas / Energizer batteries / Q3 numbers) was forced sequential because of team composition, not actual brief dependency. Plan at `~/.claude/plans/well-by-default-would-ancient-backus.md`. Folder: `~/.claude/plans/option-c/04.5-dag-dispatch/`.
- **Deferred to Chunk 4**: full `@workflow/vitest` integration test suite — unit-level pins are sufficient for ship.

Tests: 688 → **703 + 21 skipped** (+15 across `shouldUseParallelDispatch` gating (11 pure pins) + team-step source-content pins (3 — withStepWriter / localEmit / systemBlocks) + workspace_open ordering pin (1)). Typecheck clean.

## Option C Chunk 1.5 — DAG dispatch (per-brief dependsOn) + one-brief-per-agentId contract — 2026-04-26

Squash-merged as `9e5c31e` on main via PR #22. Ships in two pieces — DAG dispatch (a) and a follow-up bug-class fix (b) surfaced during preview verification of (a).

**(a) Per-brief dependency-driven wave dispatch (commit `71132fc`, +742 / −290 across 10 files).**

- **`src/lib/orchestrator/dispatch-planner.ts`** (NEW) — pure function `planDispatchWaves(briefs)` exporting `DispatchPlan { waves, cycle, droppedDependencies }`. Kahn's algorithm: repeatedly batch all zero-in-degree briefs as the next wave, remove their edges, repeat. Stable input order within waves (replay-safe). Cycle → fall back to per-brief sequential, `cycle: true`. Stale `dependsOn` (referencing agentIds NOT in this dispatch) drops at plan time and surfaces in `droppedDependencies`.
- **`src/lib/orchestrator/types.ts`** — `TaskBrief` gains `dependsOn?: string[]` (agentIds within the same dispatch).
- **`src/lib/orchestrator/prompt-assembler.ts`** — `team_lead_decision` tool's brief schema accepts `dependsOn`; `parseTeamLeadDecision` filters non-strings + drops self-references. New "DEPENDENCIES (briefs[i].dependsOn)" section in `assembleTeamLeadDecision` prompt body teaches Haiku when to set it (real data dependency) vs. omit it (independent topics, parallel-by-default).
- **`src/lib/orchestrator/workflow-steps.ts`** — `dispatchSpecialistTeamStep` signature gains `priorOutputs: SpecialistDispatchResult[]`; threaded into every per-specialist `assembleAgentHandoff` call as `priorAgentOutputs` (replacing the prior literal `[]` — Chunk 1's single-wave assumption was wrong with waves). `shouldUseParallelDispatch` deleted entirely.
- **`src/lib/orchestrator/workflow.ts`** — wave loop replaces the boolean `useParallel` branch. For each wave: `useTeamStep = (executionMode === "auto" && wave.length > 1)`. Multi-brief waves go through the team-step (single writer + localEmit buffering); single-brief waves and interactive mode go through `dispatchSpecialistStep` with per-brief checkpoints (UX unchanged from pre-1.5 — interactive mode still pauses between every brief in topological order).

**(b) One-brief-per-agentId contract — three-layer enforcement (commit `338c7af`, +228 / −15 across 7 files).**

Bug surfaced during preview verification of (a). Kyle's prompt *"Have Maya research alpacas and Maya research llamas in parallel, then have Alex write a comparison post"* triggered Haiku to produce two briefs both with `agentId=maya`. Three structural failures combined: workflow tables UNIQUE on `(run, agent, revision)` upserted onto each other; workspace UI keys tabs on `agentId` (collapsed into one tab); `planDispatchWaves` tracked `placed` by agentId via `Set` — duplicates collapsed, the termination invariant `placed.size < briefs.length` broke, Kahn's algorithm fell into the cycle fallback → per-brief sequential. SSE showed the full agent lifecycle for Maya twice serially; llama research overwrote alpaca research in the same tab.

- **Layer 1 (prompt)** — new "When the user names a specialist by name" section in `assembleTeamLeadDecision` (match by ARCHETYPE, not user-spoken name; never set `missingRole` for a name mismatch). New "One brief per agentId (uniqueness)" section instructing Haiku to combine multi-task asks for the same specialist into one brief. Tightened `### missingRole` — archetype-PRESENCE only; two false positives explicitly ruled out (name-mismatch and headcount-shortfall). Tool schema `agentId` description: "Must appear at most once across briefs[]."
- **Layer 2 (parser)** — `parseTeamLeadDecision` dedupes duplicate agentIds with `[team_lead_decision] Dropping duplicate-agentId brief` warn-log. Drops subsequent, keeps first; the slip is visible in operator output.
- **Layer 3 (planner)** — `planDispatchWaves` tracks `placed` via per-brief boolean array indexed by position (not agentId Set). Defense in depth: even if duplicates somehow reach the planner, Kahn's algorithm stays correct. **Don't reintroduce agentId-Set placement tracking** — it silently breaks the termination invariant.

**CLAUDE.md invariants added:** WDK Orchestrator section's Chunk 1 ⭐ invariant rewritten to the wave model (preserving the team-step structural contract verbatim). 2 new ⭐ Routing invariants for the one-brief-per-agentId three-layer enforcement and the missingRole archetype-presence-only semantics. `docs/design-decisions.md` `[workflow]` ⭐ for Chunk 1.5; `[routing]` ⭐ for the bug-class follow-up.

**Sprint X filed.** TRUE parallel-same-agent (e.g., 2 research streams from one Researcher with their own tabs and DB rows) requires making `briefId` the addressable unit instead of `agentId` — separate ~2-3-day sprint. Filed as a *conditional* Sprint X in `docs/roadmap-post-phase11.md` between BM-Graph and React Flow sections. Greenlight signal: ≥3 distinct preview users explicitly request parallel-same-agent OR the parser dedupe warn-log fires often. Until then, the simpler "one brief per agent" contract is the answer; "I want true parallelism" → "add another Researcher to your team."

**What this unlocks + what's deferred:**
- **Unlocks**: True DAG dispatches in auto mode. Kyle's "Maya research X, Riley research Y, then Casey compare" pattern works correctly with two researchers running in parallel and the writer waiting on both. Independent parallel dispatches (3 specialists on unrelated topics) work without the team-archetype heuristic over-firing. Structurally closes the user-named-imaginary-specialist gap-card class (Haiku no longer claims missingRole=researcher when team has Maya the Researcher but user named "Riley").
- **Deferred to Sprint X (filed)**: TRUE parallel-same-agent capability with `briefId` as addressable unit. Conditional on greenlight signal.
- **Deferred to Chunk 4**: full `@workflow/vitest` integration test suite — unit-level pins are sufficient for ship.

Tests: 703 → **724 + 21 skipped** (+21 net across both pieces: −11 retired `shouldUseParallelDispatch` pins, +18 `planDispatchWaves` pins, +6 parser pins (dependsOn + dedupe), +3 prompt-content pins for new sections + 2 schema pins, +3 prompt-content pins for Chunk 1.5 follow-up). Typecheck clean.

## Option C Chunk 2 — Sprint M (Memory Upgrade) — 2026-04-27

Squash-merged via PR #24. 6 sub-pieces, 6 commits on `sprint/memory-m`, 7 migrations, +158 tests (724 → 882 + 21 skipped). Closes the "Casey writes too AI" failure trace from §6.11 of the master plan at all three architectural layers.

**The big idea (master plan §6.0):** memory was a flat shoebox of Post-it notes — corrections accumulated but never consolidated, no per-agent attribution, no observability. Sprint M turns it into three loops: write loop (enrich + reconcile + attribute on every save), reflection loop (consolidate raw memories into higher-tier rules), visibility loop (PCP self-evolution + Memory tab in workspace panel).

**Per-piece commits:**

**(1) Piece 1 — A-MEM Write-Time Enrichment (commit `da86d2b`).** Every saveMemory ADD now runs Haiku enrichment in parallel with the Voyage embedding via `Promise.allSettled` (~300ms additional latency, fire-and-forget from the user's perspective). Haiku populates 3 fields via the forced `submit_enrichment` tool: closed-vocab `category` enum (6 values: voice_and_style / domain_context / factual_preference / process / decision / feedback_pattern), 3-8 free-form `keywords[]`, and a 1-2 sentence `context_description`. Drift-prevented by the schema enum (Anthropic enforces at the API layer) + Postgres CHECK constraint kept in sync with `MEMORY_CATEGORIES` constant. `memories.search_text` tsvector regenerated to include keywords + category + context_description so they become keyword-searchable. `memories` table gains 5 new columns (category + keywords + context_description + tier + parent_memory_ids; tier defaults `'raw'`, parent_memory_ids null until Piece 4). On Haiku failure → null fields + memory still saves (graceful degrade). Cost telemetry: `sessions.memory_operation_costs` JSONB column + atomic `increment_memory_cost(p_session_id, p_operation, p_input_tokens, p_output_tokens)` RPC; fire-and-forget per Haiku call. Sprint M.5 cost governance consumes this surface. New env var: `TRELLIS_MEMORY_ENRICHER_MODEL` (default Haiku 4.5). Cost: ~$0.0001/save (~$0.001-0.002/user/day on enrichment alone — trivial).

**(2) Piece 2 — Mem0 Reconciliation on Save (commit `769050b`).** Before persisting, `reconcileAndSave` fetches top-10 similar via `hybrid_memory_search` and asks Sonnet (`reconcile_memory` tool) to decide ADD / UPDATE / NOOP / DELETE. Two heuristic gates shed ~70% of Sonnet calls (master plan §6.2): Gate 1 skips `source='system_detected'` (lower stakes; consolidation catches duplicates later); Gate 2 skips when top hybrid_search RRF score < `RECONCILER_RRF_GATE_THRESHOLD` (0.5) — candidate is genuinely new, no merge needed. UPDATE branch routes through the existing atomic `supersedeMemory` RPC (CLAUDE.md "supersedeMemory uses the atomic RPC" invariant; do NOT regress to JS-side flow). DELETE in v1 always converts to `DELETE_SUPPRESSED` + audited (operator opt-in via `TRELLIS_MEMORY_ALLOW_DELETE=true` after audit-log review; `isDeleteAuthorized()` reads the env var; the branching code path exists; Sprint M.5 reviews the audit-table evidence + flips authorization). New `memory_reconciliations` audit table (5-value decision enum: ADD / UPDATE / NOOP / DELETE / DELETE_SUPPRESSED) records every Sonnet decision with reasoning, target / resulting memory ids, model, and token usage; best-effort write AFTER the resulting mutation succeeds. New env vars: `TRELLIS_MEMORY_RECONCILER_MODEL` (default Sonnet 4) + `TRELLIS_MEMORY_ALLOW_DELETE` (default false). Cost: ~$0.005-0.01 per gated Sonnet call → ~$0.03-0.06/user/day on reconciliation (down from ~$0.10-0.20 ungated).

**(3) Piece 3 — Per-Agent Attribution + ABOUT_USER Discipline (commit `5918cff`).** Two coupled changes that together close the "Casey writes too AI" failure trace at the memory-attribution + memory-extraction layers (master plan §6.3 + §6.11). The review tool's `memories[]` schema gains a required `agentId` field; the enum is built dynamically per dispatch from the actual specialist UUIDs that ran + the literal `"team_lead"` sentinel — same dynamic-enum pattern as `team_lead_decision`'s. Anthropic enforces the enum at the API layer; Sonnet CANNOT free-form a value or leave it null. `buildReviewTool(specialistOutputs)` is the new factory in `prompt-assembler.ts`; `parseReviewToolCall(toolCall, validAgentIds?)` second-arg validates against the dynamic set with defensive drop + warn-log on hallucinated ids. Both code paths translate the `"team_lead"` sentinel to the team lead's actual agent UUID before saveMemory. Single source of truth on agentIds: `outputs[].agentId` — same set the routing layer's `team_lead_decision` produced (Chunk 1.5 contract preserved). Migration adds compound partial index `(user_id, agent_id) WHERE agent_id IS NOT NULL` for retrieval performance. The +0.15 retrieval boost for `agent_id` matches lands in Piece 4's `hybrid_memory_search` v3 SQL. The review prompt also bakes a per-candidate ABOUT_USER vs ABOUT_WORLD self-check (DO extract user preferences/role/industry; DO NOT extract research findings/market data/world knowledge) — research outputs live in `workflow_specialist_outputs`, not memory. Renaming the `knowledge` type was considered + rejected (touches ~15 files; the actual problem is what Sonnet extracts under that label, not the label itself).

**(4) Piece 4 — Reflection / Consolidation Loops + hybrid_search v3 (commit `be9728a`).** Periodically generalizes an agent's accumulated raw memories into one or more higher-tier consolidated rules. The consolidated row gets +0.4 RRF during retrieval; raw parents are excluded from retrieval (preserved as provenance, not active signal). Three triggers: (1) **active-topic** — fires immediately on saveMemory ADD when ≥3 raw memories share the same `category` for that (userId, agentId); (2) **volume** — fires when total raw count ≥ 10; (3) **24h cron backstop** at `/api/cron/memory-reflection`. **30-min cooldown per (userId, agentId)** tracked via the new `memory_consolidation_attempts` table + atomic `mark_consolidation_attempt` UPSERT RPC; cooldown ticks even when Sonnet decides no patterns warrant consolidation, preventing trigger thrash. Quality gate (`passesQualityGate` — average `memoryImportance` clears 0.3) skips consolidating low-signal `system_detected` piles. Sonnet's forced `submit_consolidations` tool returns 1+ consolidations per call: each carries content + type + parentMemoryIds (≥2) + closed-vocab category enum + 3-8 keywords + contextDescription + reasoning. Each saved as a pre-enriched memory (skips Piece 1 enricher AND Piece 2 reconciler via the `isPreEnriched` check). **`hybrid_memory_search` v3** (load-bearing migration) replaces v2's agent_id FILTER with a BOOST. Retrieval boost stack: base RRF + project_match `+0.3` (when `p_project_scope='boost'`) + tier='consolidated' `+0.4` (when `p_prefer_tier='consolidated'`) + agent_id match `+0.15` + provenance `+0.05` for `source='user_explicit'` / `+0.025` for `'user_approved'`. Parent-exclusion subquery drops raw rows cited in any consolidated's `parent_memory_ids`. **Behavior change documented in the v3 migration body**: pre-Sprint-M v2 only returned memories with `agent_id IS NULL OR agent_id = p_agent_id`; v3 returns ALL archetype-eligible memories and boosts the dispatched agent's. Cross-agent memory cross-relevance is intentional (master plan §6.3). New `projects.memory_scope` enum (`boost` default / `isolate` / `global`) — schema lands in Sprint M; auto-detection at project creation lives in Sprint 3.

**(5) Piece 5 — PCP Self-Evolution (commit `dd2fab7`).** The team lead's review tool gains a sibling: `propose_pcp_update`. When review fires, Sonnet may decide an identity-level shift has emerged worth surfacing as a PCP update proposal. Proposals don't auto-apply — they land on the matching `context_sections` row as `pending_review` (5 new proposal columns + status enum + partial index). Latest proposal overwrites previous pending (one pending per section by design). User accepts/rejects via Memory tab → `/api/profile/proposals` POST `{ section, action: 'accept'|'reject' }`; accept promotes `proposed_content` → `content` + increments version, reject clears pending fields with content+version unchanged. Existing `proposeUpdate` preserves auto-apply for user-initiated paths (interview / onboarding / explicit user updates); only the new `proposeUpdateAsAgent` lands as pending. The review step's `executeAgent` call now sends `tools: [submit_review, propose_pcp_update]` with `toolChoice: { type: "auto" }` — Sonnet may fire one, both, or neither (rare-fallback to `verdict='approve'` in `parseReviewToolCall`). Review system prompt gains a "PCP self-evolution" section explaining when to fire the optional companion tool with explicit DO / DO NOT examples to keep proposal frequency low. The `propose_pcp_update` `section` field is bound to a closed enum of 14 active PCP section keys (V2-deferred sections excluded — Sonnet shouldn't propose updates to inactive sections). Resolves Active Known Gap #1 (PCP does not evolve from conversations).

**(6) Piece 6 — Memory tab + 5 SSE event types (commit `816169e`).** New rightmost tab in the workspace panel. Top third shows live memory events feed (newest first; capped 200 per project, NOT persisted to localStorage — Memory tab open re-fetches from `/api/memories/events/recent` and merges with in-session SSE accumulation). Bottom two-thirds: per-agent notebook. Dropdown picks an agent (default: most recent agent to fire `memory_learned`, falling back to team lead). Consolidated rules visually elevated; their raw parents collapsed inside expandable cards. Greenhouse Minimal styling per CLAUDE.md. 5 net-new event types in `OrchestratorEvent`: `memory_learned` (key: memoryId), `memory_applied` (key: memoryId; emission deferred), `memory_reconciled` (key: resultingMemoryId; emission deferred), `memory_consolidated` (key: consolidatedMemoryId), `pcp_proposal` (key: section). All 5 follow the stable-derived-id pattern; sse-processor handlers route through new `panel-store.appendMemoryEvent` which dedupes by `(kind, id)`. `setPanelTab('memory')` auto-clears `memoryTabUnreadCount` (TabBar shows unread badge with `9+` cap). 3 of 5 events emit in this commit: `memory_learned` alongside existing `memory_saved` on every auto-saved memory; `memory_consolidated` per consolidation that lands inside the fire-and-forget IIFE; `pcp_proposal` after `proposeUpdateAsAgent` succeeds. New API routes: `GET /api/memories/notebook?agentId=...` (consolidated + raw lists for the per-agent notebook view); `GET /api/memories/events/recent?limit=50` (synthesizes recent activity events from DB state for tab-open rebuild).

**Migrations (7)**: `202604260000001_memory_enrichment_columns.sql` (5 cols + tier + parent_memory_ids + sessions.memory_operation_costs JSONB + increment_memory_cost RPC); `202604260000002_memory_reconciliations_audit.sql` (audit table); `202604260000003_memories_agent_id_compound_index.sql`; `202604260000004_hybrid_memory_search_v3.sql` (replaces v2); `202604260000005_projects_memory_scope.sql`; `202604260000006_memory_consolidation_attempts.sql` (cooldown table + atomic UPSERT RPC); `202604260000007_context_sections_proposals.sql` (5 proposal cols + status enum + partial index).

**Net delta: 724 → 882 tests (+158)** — Piece 1 +33, Piece 2 +40, Piece 3 +13, Piece 4 +44, Piece 5 +19, Piece 6 +9. Typecheck clean at every per-piece commit and at the branch tip.

**What's deferred to follow-ups** (full list in `~/.claude/plans/option-c/05-sprint-m/close-handoff.md`): `memory_reconciled` + `memory_applied` SSE emission (wire-stable; small follow-ups); DELETE authorization flip (Sprint M.5 reviews audit-table evidence first); Memory tab provenance click-through; Piece 7 (interview-prompt rewrite + editable agent voice UI) — *conditional* on whether Sprint M's per-agent consolidation alone fixes the AI-ish-ness regression in preview; full `@workflow/vitest` integration tests (Chunk 4).

## Option C Chunk 3 — Stage 4 (legacy orchestrator retirement) — 2026-04-27

Six commits on `chunk-3/stage-4-retirement`. The WDK orchestrator (`workflow.ts` + `workflow-steps.ts`) becomes the only orchestration code path; the legacy async-generator (`orchestrator/index.ts` + `feature-flags.ts`) is deleted; the JSONB `workflow_runs.specialist_outputs` column is dropped. **No behavior shift** — every real run since PR #28 already routed through WDK; this chunk is about removing the dead safety net.

**Per-step commits:**

**(Step 2 — feature flag drop, commit `163c0d0`).** `api/chat/route.ts` and `api/chat/retry/route.ts` lose the `if (isWdkOrchestratorEnabledForUser(user.id))` branch — the WDK call is now the unconditional path. The legacy fallback in `route.ts` (the `ReadableStream` building events from `orchestrator.handleMessage(...)`) is gone; the retry route's 403-when-flag-off guard is gone. `src/lib/feature-flags.ts` deleted entirely. Stale "USE_WDK_ORCHESTRATOR / Stage 3" framing removed from doc-comments around `maxDuration` + the `retryOfRunId` Zod schema.

**(Step 3 — legacy generator + tests deleted, commit `a91b8ce`).** `src/lib/orchestrator/index.ts` (2141 lines: `handleMessage` / `handleDirect` / `handleSingleAgent` / `handleTeam` / `reviewAndSynthesize` / `wfSafe` / `awaitCheckpoint` / `createOrchestrator`) deleted. `__tests__/orchestrator.test.ts` + `__tests__/checkpoint.test.ts` + `__tests__/helpers.ts` deleted (only the deleted tests imported helpers; `workflow-steps.test.ts` and `wdk-runner.test.ts` mock `../../modules` directly). `src/lib/modules.ts` lost the `createOrchestratorForTeam` factory + the `createOrchestrator` / `buildDirectAnswerPrompt` / `TeamTemplate` / `ConversationModule` imports it pulled in (`buildDirectAnswerPrompt` itself stays — `workflow-steps.ts` calls it).

**(Step 4 — stale citation sweep, commit `32a396a`).** Five `// src/lib/orchestrator/index.ts:NNN` line-number citations in surviving files (`conversation/index.ts`, `orchestrator/workflow.ts`, `orchestrator/workflow-steps.ts` × 2, `orchestrator/wdk-runner.ts`) point at a now-deleted file. Pruned to keep the WHY without the dead link. The `awaitCheckpoint[N]` phase-identifier strings in `workflow.ts` / `workflow-steps.ts` (used by `failure_reason` + tests) are preserved — they're a live WDK phase label, not a reference to the deleted function.

**(Step 5 — hydrateRun JSONB fallback dropped, commit `0810081`).** `workflow/index.ts:hydrateRun` no longer merges the JSONB column with normalized rows; it reads exclusively from `workflow_specialist_outputs / workflow_tool_activities / workflow_source_urls` via `getSpecialistOutputsForRun(row.id)`. The `[workflow.readFallback]` warn-log site is gone. Three `workflow.test.ts` cases that exclusively exercised the JSONB fallback (`falls back to JSONB and warns`, `WF-F2 per-agent merge`, `partial dual-write drift`) deleted; the surrounding describe block renamed from "Stage 2: normalized read path" to "normalized read path". `dual-write.test.ts` assertions that JSONB stays empty (`expect(rows[0].specialist_outputs).toEqual([])`) remain in place — they pass trivially because production code stopped writing to that field at Stage 3.5; rewriting that file was out of scope for this chunk.

**(Step 6 — DROP COLUMN migration, commit `5714f56`).** `supabase/migrations/202604270000001_drop_workflow_runs_specialist_outputs.sql`: `ALTER TABLE workflow_runs DROP COLUMN IF EXISTS specialist_outputs; NOTIFY pgrst, 'reload schema';`. DROP COLUMN is metadata-only on Postgres (no heap rewrite), so unlike Sprint M's STORED-column-add migrations this one needs no `SET LOCAL maintenance_work_mem` bump. Idempotent via IF EXISTS for safe re-runs in dev/staging. Pre-flight confirmed zero data-loss risk — 96 historical rows carry non-empty JSONB content; all 96 are dual-written into the normalized tables (Trina's one outlier was an abandoned empty-data run). `WorkflowRunRow.specialist_outputs` field + `rowToRun`'s `?? []` fallback stay in JS — they no-op against the post-migration response (PostgREST omits absent columns) and removing them was deferred as cosmetic cleanup outside this chunk's scope.

**(Step 7 — docs).** Recent Changes entry. Sprint M's full block rolled to `docs/build-history.md` per the maintenance protocol. CLAUDE.md updates: Tech Stack durable-workflows line dropped the "Stage 4 / Chunk 3" trailing clause; `WDK Orchestrator (Stage 3+)` heading collapsed to `WDK Orchestrator`; the `awaitCheckpoint poll loop is retired in Stage 4` invariant trailer dropped; the `JSONB column read-only during Stage 3` invariant rewritten to "retired in Stage 4 (Chunk 3)"; File Structure Reference removed `feature-flags.ts` + `orchestrator/index.ts` listings + dropped Stage-3 qualifiers from the `/api/chat/*` route descriptions. Active Known Gaps' Sprint M.5 explainer dropped its "after Stage 4 retirement" qualifier (Stage 4 done now). `.env.example` removed the `USE_WDK_ORCHESTRATOR_USER_IDS=` line + its lead-in comment block (the env var is dead config in Vercel; can be deleted from the project's environment variable configuration whenever convenient — leaving it set is harmless since nothing reads it). `docs/design-decisions.md` `[workflow]` ⭐ entry added.

**Test delta**: 882 → 840 + 21 skipped (−42 net). −39 from removed `orchestrator.test.ts` + `checkpoint.test.ts` (the legacy generator's structural pins); −3 from `workflow.test.ts` JSONB-fallback cases. Typecheck clean at every step + at the branch tip.

**What's deferred**: nothing new. Chunk 4 (Stage 3.5 integration tests via `@workflow/vitest`) was already the next-up chunk; Stage 4 doesn't unlock it but does close the "test the only orchestrator" framing that Chunk 4 ships under. `WorkflowRunRow.specialist_outputs` field plus `rowToRun`'s reference to it stay in JS as cosmetic dead code (the column doesn't exist post-migration; the `?? []` fallback returns `[]` against an absent column response) — removable any time, no functional impact.

## Memory Shared Surface — Per-agent Notebook → /memory page — 2026-04-29

Originated as a small visibility fix (`includeUnattributed: true` on `listMemories` so per-agent notebooks would surface cross-team memories), but a direct query of the production `memories` table during planning revealed the foundation was wrong: 302 confirmed rows, **298 (98.7%) with `agent_id IS NULL`**, only 4 attributed (all from 2026-04-28 — per-agent attribution had only just started working). The per-agent Notebook strictly filtered on `agent_id` was empty for every agent; `includeUnattributed` only "fixed" that by inflating every agent's notebook with the same 298-row pool. The redundancy was structural, and the trading-card "What Maya Knows" framing was misleading about an essentially team-wide pool.

**The pivot.** Memory in Trellis is shared knowledge with per-agent attribution as a retrieval boost (`hybrid_memory_search` v3 — `+0.15` for matching `agent_id`, NOT a filter). The user-facing surface should match that shape. Retire the per-agent Notebook tab; build `/memory` as a single shared library with calm-library aesthetics. Per-dispatch surfaces (italic line on brief card + prose passage atop specialist tab) remain unchanged — they're the per-agent narrative voice during a run.

**Two commits on `memory-shared-surface` branched from `memory-surfaces-atmospheric` (the prior 5-commit polish branch).**

**(1) The pivot itself, commit `bd98d6f`.** Reverted in-flight `includeUnattributed` field + `query.or(...)` branch in `listMemories` — the function returns to its baseline shape with `agent_id` as a strict filter (only used now by code that genuinely wants per-agent rows). New `GET /api/memories/list` route returns all confirmed memories with project_name from a small in-memory JOIN to `projects`; optional `?agentId=X` applies a sort-only reorder (attributed-to-X first, then NULL/team-wide, then other agents). Boost-only `hybrid_memory_search` reorder deferred to v2 — would require extending the SQL function to support boost-only ranking with no query vector.

New `/memory` page (`src/app/memory/page.tsx` + `src/components/memory/SharedMemory.tsx`):
- **Hero tally** in Fraunces italic 20px deep-sage `#6B8552`, with first-load count-up animation via `requestAnimationFrame` easeOutCubic. Voice adapts per agent lens: *"Through Maya's eyes, the library reorders to surface what they tend to draw on first."*
- **Lens controls strip** — `MemoryAgentFilter` token row. "Whole team" pill (sage-filled) + per-agent tokens (archetype-color sliver on left, agent name in Fraunces 12px, archetype glyph). Click reorders the list with a FLIP-style slide via framer-motion's `<LayoutGroup>` + `motion.div layout` props. Selected token gets a subtle ring in archetype color; others dim 30%.
- **Search box** (`MemorySearch`) — sage hairline border, italic placeholder *"find a memory…"*, debounced 200ms. In-memory filter on `content` + `contextQualifier`.
- **Library body** with **Recent (last 7d) / Earlier** groupings. Section headers in Fraunces italic small-caps + vine-leaf glyph. Memory paragraphs in DM Sans 14.5px, 1.65 line-height, 0.5em first-line indent (book-typography touch). No card boxes, no borders — visual breaks from spacing only.
- **Inline italic provenance** (`MemoryProvenance`) — one short line below each paragraph with precedence: `contextQualifier` verbatim → "from your work in `{projectName}`" → "from a conversation `{relativeDate}`" → graceful absence. `relativeDate` is calm voice ("today"/"yesterday"/"this week"/"earlier this month"/"in March"), never a raw timestamp.
- **Hover + forget** (`MemoryProse`) — paragraph hover band paints a 1px sage hairline on the left margin (book marginalia) + parchment tint at 30% opacity; the affordance is the italic word *"let go"*, not a button shape. Click triggers a 400ms ease-out fade + max-height collapse, then calls `POST /api/memories/[memoryId]/forget` and prunes from list.
- **Adaptive sparse states** — empty (warm prose, no CTA), 1-10 memories (no Recent/Earlier split, no per-agent filter, voice tally "A few things your team has noticed"), <30 memories (hide per-agent filter), <15 memories (hide search). Threshold logic guards against silly-with-5 dashboards.
- **Atmospherics** — subtle SVG noise overlay at 4% opacity multiply-blended over the cream background (paper grain).

**Cleanup beyond the in-flight revert:**
- `src/components/team/MemoryNotebook.tsx` (323 lines) deleted — the prior split-pane Notebook tab content.
- `src/components/team/MemoryProse.tsx` (105 lines) moved + extended to `src/components/memory/MemoryProse.tsx` (now renders `<MemoryProvenance>` and uses the journal-paragraph hover band instead of a forget badge).
- `src/app/api/memories/notebook/route.ts` (92 lines) deleted — replaced by `/api/memories/list`.
- `src/app/api/memories/events/recent/route.ts` (130 lines) deleted — its only consumer was MemoryNotebook's "Recently learned" feed; the new design derives Recent/Earlier from `createdAt` directly.
- `src/lib/shared-types/memory-events.ts` (52 lines) deleted — orphaned `MemoryEvent` discriminated union; no remaining consumers post-route deletion.
- `AgentDetailInline.tsx` — Notebook tab + tab-switcher UI dropped; right pane shows `ProfileReadOnly` content directly. Footer "Edit Agent →" button removed; the header-band ✎ Edit is the only edit affordance.
- `sse-processor.ts` — kept the no-op handler block for `memory_learned` / `memory_reconciled` / `memory_consolidated` / `pcp_proposal` events so they don't fall through to the unrecognized-type warn (server still emits them for v2 live-update on `/memory`); cleaned the stale comment that pointed at the deleted `/api/memories/events/recent`.

**Sidebar nav** — added 🌿 Memory link in both collapsed icon rail and expanded view. Expanded version sits between the scrollable Chats/Team area and the User Area footer (anchored above the auth/settings line for visibility). Collapsed version sits just above the Settings icon in the bottom-anchored cluster.

**(2) Five preview-review fixes, commit `7ccf820`.** Bug pass after Vercel preview verification:
1. `/memory` page wasn't scrolling — `SidebarLayout`'s `<main>` doesn't scroll, so wrapped the page contents in `h-full overflow-y-auto` and dropped the now-redundant `min-h-full` from `SharedMemory`'s outer div.
2. Memory link moved to sit above the User Area in both views (Kyle preferred it as a fixed anchor near the auth/settings affordances rather than a section in the scroll area).
3. `/team` empty right pane copy updated — was "Pick a teammate to see what they've learned about you" referencing the retired notebook; now "Pick a teammate to see their profile" + a sage `/memory` link for the team's shared memory.
4. Two edit buttons → one — `AgentDetailInline` previously rendered the header-band ✎ Edit AND a footer "Edit Agent →" link; both opened the same modal. Footer reduced to just the level/status indicator.
5. **Slide-in shelf bug.** The legacy `AgentDetailPanel` had two render modes — read-mode slide-in shelf + full-screen edit modal — switched on an internal `editing` state. When `/team` mounted it with `initialEditing={true}`, the user could save or cancel the edit, internally `editing` flipped to `false`, but the parent's `editingAgent` stayed set until `onClose` fired. The `useEffect` would re-run with `editing=false` + `agent` still defined, and the panel rendered the legacy slide-in shelf as a leftover overlay over the inline pane. Fix: when `initialEditing` is true, both `handleSave` (after PATCH success) and the new `handleCancelEdit` call `onClose()` to fully unmount instead of falling back to read-mode.

**(3) Sidebar reposition + dead-code sweep, commit `<this commit>`.** Memory link moved to sit **just above** the User Area (collapsed: above Settings icon in bottom cluster; expanded: between scroll region and the UserArea border). The legacy slide-in read-shelf in `AgentDetailPanel.tsx` is now structurally unreachable — `/team` is the only call site and always opens the editor — so the read-mode rendering, the `enterEditMode` helper, the `ReadSection` sub-component, the `editing` state machine, the `promptExpanded` state, the `initialEditing` prop, and the conditional in `useEffect` were all stripped. Component is now a slim ~270-line file: pre-fill the editor from `agent` on mount, render `<AgentEditor>`, close fully on save/cancel/delete. Stale `project_memory_tab_bugs.md` user-memory note removed (both bugs it tracked are structurally resolved by the new design).

**Production data context (queried via Supabase MCP, 2026-04-29):**
- 302 confirmed memories total
- 298 (98.7%) with `agent_id IS NULL`
- 4 attributed (1.3%) — all from 2026-04-28
- 0 consolidated (consolidation tier hasn't fired in production — separate diagnostic flagged for follow-up)
- 0 with `category` set (Sprint M Piece 1 enum unpopulated retroactively — backfill or accept as forward-looking)
- 86% of NULL-agent memories have `conversation_id` (provenance is recoverable)
- 33% have `context_qualifier` ("for blog writing", "for BI team analysis", etc.)

**CLAUDE.md updates:**
- New `Memory` invariant: memory is team-wide on `/memory`; per-agent `agent_id` is a retrieval boost, not a UI filter; per-agent narrative lives on per-dispatch surfaces only.
- Two new Active Known Gaps: per-agent reorder is sort-only in v1 (boost-only `hybrid_memory_search` deferred to v2); memory archive SSE events still emit server-side for future v2 live-update on `/memory`.

**What's deferred:**
- `hybrid_memory_search` boost-only mode → makes per-agent filter genuinely match dispatch retrieval (currently sort-only). Worth picking up once attributed memories are a meaningful share of the pool.
- Live-update subscription on `/memory` → connect to the still-emitted server SSE events for real-time inserts. Wire-stable; small client follow-up.
- ~~Backfill conversation-derived `agent_id` → cron to look at NULL memories with `conversation_id`, infer the dominant specialist in that conversation, retroactively set attribution.~~ **DONE in PR #33 (2026-04-30)** — executed directly via Supabase SQL rather than scheduled cron (one-shot vs weekly no-op). 215 candidate NULL memories with conversation_ids; 164 updated to inferred dominant agent; 51 skipped (ties or no specialist messages — left NULL by design). Post-backfill distribution: 139 Maya, 87 NULL, 16 Dr. Reed, 6 Shakespeare, 4 Alex, 1 Riker. Sprint M's per-agent attribution writes `agent_id` directly going forward.
- Consolidation tier diagnostic — 0 consolidated rows in production is suspicious. Either triggers aren't firing or quality gate is rejecting everything. Separate one-PR investigation.
- Closed-vocab `category` enum population — only 2 of 302 historical memories have it set. Backfill script or accept as forward-looking only.
- Undo toast on forget — design called for a 5s "remembered something? bring it back" toast; deferred from v1.
- Persist `memory_applied` events → enable a "Recently used" section atop `/memory` showing the memories that shaped the last N dispatches. Already on Sprint M.5 backlog.

Tests: 842 + 21 skipped (no net delta — added new component infrastructure but did not add new test files in this sprint; existing memory-narrator + sse-processor + memory module suites continue to pass).

## Option C Chunk 4 — Stage 3.5 integration tests — 2026-04-30

Closes Option C. Ships `src/lib/orchestrator/__tests__/workflow-integration.test.ts` (~600 lines) covering all 10 scenarios from `~/.claude/plans/option-c/07-stage-3.5-integration-tests/plan.md`'s post-Stage-4 addendum. The unit suites (`workflow-steps.test.ts`, `wdk-runner.test.ts`, `dispatch-planner.test.ts`, etc.) stay UNCHANGED — they test pure helpers + structural pins; the new file tests the workflow body's COMPOSITION shape end-to-end.

**Architectural pivot in pre-flight.** Master plan §8.2 sketched a `workflow().mockStep("teamLeadDecisionStep", () => ({...}))` API. That API does not exist in the installed `@workflow/vitest@4.0.5` (the package ships only LICENSE.md, no README; the .d.ts is the only documentation). The actual surface:
- `workflow()` — returns a Vite plugin array that wires up `globalSetup` + `setupFiles`.
- `buildWorkflowTests()` — for `globalSetup`. Builds REAL workflow + step bundles to `.workflow-vitest/` via esbuild.
- `setupWorkflowTests()` / `teardownWorkflowTests()` — for `setupFiles`. Registers in-process handlers via `@workflow/world-local`.
- `waitForSleep(run)` / `waitForHook(run)` — polling helpers (the only "test API").
- **No step-mock primitive.** Steps run real code.

Empirically tested on a smoke test: minimal `start(orchestratorWorkflow, [input])` + `vi.mock('../../modules')`. Bundle build succeeded (~770ms). `start()` returned a Run handle. Then the workflow's first module call from a step crashed with `Error: Cannot find module 'C:\Users\Kyle\...\src\lib\modules.js' imported from C:\Users\Kyle\...\.workflow-vitest\steps.mjs`.

**Root cause** — `createStepsBundle` is invoked with `externalizeNonSteps: true`. esbuild preserves the externalized import path **as-written**: a step's `import { agentExecution } from "../modules"` (relative to `src/lib/orchestrator/workflow-steps.ts`) becomes the same `../modules` literal in the bundle at `.workflow-vitest/steps.mjs`, which now resolves relative to the new file location → tries `./modules.js`, doesn't exist (Trellis source is TypeScript, no parallel `.js` shadow). The bundle is loaded via `import(/* @vite-ignore */ pathToFileURL(...))` which bypasses vitest's resolver, so `vi.mock('../../modules')` never gets a chance to intercept across the bundle boundary.

This is a production-shape limitation of the framework, not a config issue. Fixes that would unblock Option A — migrating all `../modules` imports to `@/lib/modules` path aliases, standing up a parallel `.js` shadow tree before tests run, configuring `externalizeNonSteps: false` so non-steps inline (then mocks need a different injection path), or waiting for a `mockStep` primitive — are all out of scope for Chunk 4. Documented in `~/.claude/plans/option-c/07-stage-3.5-integration-tests/feedback/agent.md`.

**Pivot to hand-mocked pattern (Option B in the agent.md decision tree).** Extends the existing `workflow-steps.test.ts` / `wdk-runner.test.ts` style:
- `vi.mock("../../modules", ...)` returns empty stubs to keep `db.ts createDb()` from running at module load.
- `vi.mock("workflow", ...)` provides `createHook`, `getWritable` (vi.fn), `FatalError` (real Error subclass) for the runtime.
- `vi.mock("../workflow-steps", async (importOriginal) => { const actual = await importOriginal(); return { ...actual, ...stepMocks }; })` partial-overrides each step function with `vi.fn()` while preserving constants (`MAX_REVISIONS`), types, and pure helpers.
- Each scenario configures step return values via `mockResolvedValue` / `mockImplementation` (the latter for cases where the workflow body mutates an array argument by reference, requiring snapshot-at-call-time semantics — DAG dispatch + parallel team-step).
- Workflow body's branching logic + loop structure runs unmodified, so we test what the body chooses, not what the steps do internally.

**Tradeoff vs Option A.** What's lost: real WDK replay-determinism testing (the WDK team's responsibility). What's gained: 10 scenarios actually shippable, fast (12 tests run in ~700ms after a 360ms transform), and the integration tests' value-add — composition shape, branch coverage, error routing, dispatch mode (team-step vs per-brief), wave ordering, brief-vs-completed-output threading — is fully preserved.

**The 10 scenarios.**
1. **Direct mode** — `decideRoute → { kind: "direct" }`. Asserts: `streamDirectAnswerStep` + `finalizeRunStep("done")` fire; `persistBriefsStep` / `dispatchSpecialistStep` / `dispatchSpecialistTeamStep` / `reviewOutputsStep` / `synthesizeStep` / `handleGapBlockStep` / `handleFailureStep` / `emitKickoffStep` do NOT fire; no `workspace_open` emit from the body.
2. **Single-agent dispatch** — `decideRoute → { kind: "single_agent", brief, ... }`, executionMode "auto". Asserts: `persistBriefsStep` called with brief + isFirstDispatch=true; `emitKickoffStep` fires; `dispatchSpecialistStep` (single-brief wave) fires once with empty `completedOutputs` and `dispatchSpecialistTeamStep` does NOT; review-then-synthesize boundary at the right place; `finalizeRunStep("done")`. `workspace_open` emit precedes persistBriefs.
3. **Multi-agent parallel team-step** — `decideRoute → { kind: "team", briefs: [a, b] }`, no `dependsOn`, executionMode "auto". Asserts: `dispatchSpecialistTeamStep` called once with both briefs (one wave, multi-brief, auto); `dispatchSpecialistStep` does NOT fire; review sees both outputs in input-brief order. Uses `mockImplementationOnce` to snapshot the briefs + completedOutputs arguments at call time — the body mutates `completedOutputs` after the team-step returns by pushing the team's outputs.
4. **Multi-agent DAG dispatch** — briefs `[a, b]` with `b.dependsOn = ["a"]`. `planDispatchWaves` orders into 2 waves (each single-brief). Asserts: `dispatchSpecialistTeamStep` does NOT fire; `dispatchSpecialistStep` fires twice; wave 1 (Alice) sees empty `completedOutputs` at call time; wave 2 (Bob) sees `[outputA]` threaded forward. `mockImplementation` snapshots required for the same reason as scenario 3.
5. **Interactive checkpoint resume** — executionMode "interactive". Two sub-tests: (a) hook yields `{ action: "continue" }` → `resolveCheckpointStep("continue")` + `hook.dispose()`; (b) hook yields `{ action: "revise", feedback }` then `{ action: "continue" }` → `rerunSpecialistStep` fires once with `source="user"` + `revisionNumber=1`, checkpoint bar re-emits, synthesis sees the revised output. Custom `makeMockHook` builds an AsyncIterable + dispose mock around a decisions array.
6. **Revision flow (team-lead-initiated)** — `reviewOutputsStep → { verdict: "revise", target, feedback }`. Asserts: `rerunSpecialistStep` fires once with `source="team_lead"` + `revisionNumber=1`; `synthesizeStep` sees the revised output; review only ran once (workflow body doesn't loop on team-lead revise — caps the rerun at 1 per specialist).
7. **Gap-block flow** — `decideRoute → { kind: "gap", missingRole: "engineer" }`. Asserts: `handleGapBlockStep` fires with the missingRole + effectiveMessage; emit "done" SSE; `finalizeRunStep` does NOT fire; no dispatch / review / synthesize; result is `{ status: "awaiting_gap" }`.
8. **Retry-from-step** — `loadRunContext` returns `priorRunOutputs` containing Alice's prior output (from a failed prior run); team plan is `[a, b]`. Asserts: only Bob is re-dispatched (single-brief wave through `dispatchSpecialistStep`, not team-step); Alice's prior output is reused via the `priorRunOutputs.find` skip; review sees BOTH outputs (Alice from priorRunOutputs, Bob fresh).
9. **Failure flow** — Two sub-tests: (a) `dispatchSpecialistStep` rejects with `Error("Anthropic 529 overloaded")` → `handleFailureStep` fires with the sanitized reason + `currentPhase` matching `/dispatchSpecialist/`, briefs threaded for failure-blurb; review/synthesize/finalize do NOT fire; result `status: "failed"`. (b) `dispatchSpecialistStep` rejects with `Error` named `APIUserAbortError` → `finalizeRunStep("cancelled")` short-circuits via `isUserCancelError`; `handleFailureStep` does NOT fire; result `{ status: "failed", reason: "cancelled" }`.
10. **Sprint M memory side-effect boundary** — `dispatchSpecialistTeamStep` returns 2 outputs, review approves. Asserts via `mock.invocationCallOrder`: dispatch < review < synthesize. Reviews receives both outputs + both briefs (the dynamic agentId enum source for `submit_review`'s schema). `workspace_open` emit fires before `persistBriefsStep`. Note: the actual `memoryModule.saveMemory` calls + `propose_pcp_update` SSE event emission happen INSIDE `reviewOutputsStep` — which is mocked here. Validating those internals lives in `reviewOutputsStep`'s own unit tests + production usage; mocking modules deeply through a step we're already mocking would create fragile assertions.

**Test architecture.** Single file `workflow-integration.test.ts`. Shared scaffolding at top: `makeAgent`, `makeTeamLead`, `makeTeam`, `makeInput`, `makeContext`, `makeBrief`, `makeDispatchResult`, `configureBaselineMocks`, `emittedEventTypes`, `makeMockHook`. `beforeEach(() => { vi.clearAllMocks(); configureBaselineMocks(); })`. Each scenario is its own `describe` block with 1-2 `it` cases (~30-50 lines each). Total file ~610 lines. Per-scenario runtime ~1-2ms.

**Test delta**: 842 → 854 + 21 skipped (+12 net — 10 scenarios, with Scenarios 5 and 9 each contributing 2 tests). All passing in 696-740ms locally. tsc clean at branch tip.

**No CLAUDE.md invariant additions.** The integration suite VALIDATES existing invariants (steps write DB state LAST, single-writer-in-team-step, FatalError-ends-the-run, user-cancel-isn't-a-failure, hook-token format, replay-after-retry-from-step skips priorRunOutputs); it doesn't add new rules. File-structure ref gets one new line for the test file. Recent Changes rolls Chunk 1.5 out (its prose was already in this file's index since 2026-04-26).

**What's deferred for a future agent:**
- `@workflow/vitest`-based replay-determinism tests if/when the framework's bundler config catches up to TypeScript-source projects without `.js` shadows. Today's hand-mocked tests cover composition; replay-determinism is a framework-runtime guarantee Trellis depends on but doesn't itself test.
- ~~Backfill conversation-derived `agent_id` for the 298 NULL-attributed production memories (carryover from Memory Shared Surface — would make the `/memory` per-agent filter genuinely useful instead of mostly cosmetic).~~ **DONE in PR #33 (2026-04-30)** — see Memory Shared Surface entry above for distribution details.
- Consolidation tier diagnostic (carryover — 0 consolidated rows in production despite 254 confirmed raw memories).
- ~~Cosmetic dead-code cleanup carryover from Stage 4: `WorkflowRunRow.specialist_outputs` field + `rowToRun`'s `?? []` fallback in `src/lib/workflow/index.ts`. 5-minute single-PR cleanup.~~ **DONE in PR #33 (2026-04-30)** — bundled with the memory backfill. Removed the field from `WorkflowRunRow`, replaced fallback with literal `[]`, dropped 5 dead `it("does not touch...JSONB")` test cases from `dual-write.test.ts`, removed 1 moot "prefers normalized over JSONB duplicates" test from `workflow.test.ts`, updated stale comments in `MessageBubble.tsx` + `types.ts`.
- ~~`dual-write.test.ts`'s `expect(rows[0].specialist_outputs).toEqual([])` assertions all pass trivially (production code stopped writing to that field at Stage 3.5; column gone post-Stage-4); the file's premise is moot.~~ **DONE in PR #33** — assertions removed, file's intro reframed from "dual-write parity" to "normalized-write behavior."

**Option C is closed.** Bootstrap folder for any post-Option-C reading: `~/.claude/plans/option-c/07-stage-3.5-integration-tests/`. Next sprint sequence per `docs/roadmap-post-phase11.md`: Sprint M.5 (cost governance) → Sprint 3 (projects) → 4 (tools) → 5 (runtime) → 6 (Drive) → 7 (write + integrations) → V (verification) → BM-Core → BM-Graph.

## Chat-latency hotfix — eval framework + tool schema slim + route-misclass fix + cache split — 2026-05-02

Three-commit sprint on `perf/chat-latency-hotfix` against the chat-latency plan (`~/.claude/plans/can-you-do-a-wiggly-parnas.md`). HAR-driven plan from Kyle's "chat feels slow" report. Three independent root causes addressed across the routing/dispatch surface; new structural infrastructure (eval framework + tool schema discipline + cache split) prevents regression on each fix.

**Discovery.** Production HAR1 captured a 16.3-second `/api/chat` POST for a multi-step research+analyze message ("Can you research latest macbook models and help me understand best model for clauide code type development work?"). The TTFB was reasonable (~1.3s) but the 15-second stream that followed was the team-lead writing pseudo-kickoff text — literal "**Kickoff for Maya (Researcher):**" markdown headers framed as a dispatch plan — without any specialist actually being dispatched. HAR2 of the same prompt routed correctly to `single_agent` for Maya, confirming non-determinism: same prompt → different routes across calls. A second observation: the team-lead Haiku call was uncached (~10s of dominant-cost output generation). A third: three database indexes were missing that bite hard at 10k+ memories per user.

**Three layers of fix, six tiers, three commits.**

**Tier 0.4 (`66db7dc`) — temperature 0 on the routing call.** `AgentConfig` gains an optional `temperature?: number`. Both `executeAgent` (via `makeParams`) and `streamAgent` (inline stream params) spread the value through to the Anthropic SDK conditionally; absent → SDK default. The `decideRoute` call site sets `temperature: 0` with a comment citing HAR1/HAR2. Routing is a finite-output classification problem; sampling creatively across calls is a bug, not a feature. Other model calls (specialist dispatch, review, synthesis) keep the SDK default.

**Tier 0.5 (`66db7dc`) — structured fallback observability.** Both silent `console.warn` lines at `workflow-steps.ts:776` (tool call null/unparseable) and `:794` (dispatch route with empty briefs) now emit the `[routing.fallback]` prefix with structured JSON context — `reason`, `toolCallPresent`, `validAgentIds`, etc. Filterable in Vercel runtime logs (`query="[routing.fallback]"`) so silent degradations stop hiding the exact failure mode HAR1 surfaced. No behavior change — same fallback paths, just observable.

**Tier 1.2 (`66db7dc`) — three missing DB indexes.** Idempotent migration `202605010000001_chat_perf_indexes.sql`: (1) `idx_memories_user_tier (user_id, tier) WHERE tier = 'consolidated'` — protects `hybrid_memory_search`'s parent-exclusion subquery from O(n) scan; (2) `messages_conversation_created_id_idx (conversation_id, created_at, id)` — covering index, eliminates in-memory id-sort on conversation reads; (3) `idx_memories_user_project_status (user_id, project_id, status) WHERE status IN ('confirmed', 'pending')` — for project-isolated memory search (Sprint 3 territory but cheap to add now). At today's scale (~300 memories) the wins are ~1ms; at 10k memories per user, 20-50ms per `hybrid_memory_search` call; at 100k, 100-500ms. Indexes need to land before the data grows, not after. Auto-applies on merge to main via `.github/workflows/db-migrate.yml`.

**Tier 0.6 (`1f34f09`) — fixture-driven routing eval framework (stub mode).** Two-seam coverage:
- **Stub mode** (new): `route-classification.test.ts` runs every commit. Loads each fixture from the existing `routing-corpus.json`, looks up its hand-authored stub at `routing-stubs/<id>.json`, runs `assembleTeamLeadDecision` (catches assembler crashes) + `parseTeamLeadDecision` against the stub (catches parser regressions), asserts route + agentIds + missingRole match. Stubs missing → `it.todo` so the gap surfaces as a coverage hole, doesn't block commits. 5 hand-authored stubs ship: `01-greeting` (direct, no briefs), `02-clear-writing-task` (dispatch w/ dependsOn — exercises the dependsOn validation path), `06-gap-analyst` (direct + missingRole), `12-explicit-research-request` (HAR1 macbook query — stub locks the CORRECT response), `14-partial-gap-research-and-write` (dispatch w/ partial gap). 10 fixtures without stubs surface as todos. Fast (sub-millisecond per fixture), deterministic, $0.
- **Live mode** (pre-existing, unchanged): `routing-corpus.test.ts` opt-in via `ROUTING_CORPUS=true ANTHROPIC_API_KEY=...`. Issues a real Haiku call instead of replaying a stub. Catches model-drift + prompt-quality regressions. ~$0.005 per full run.
- Single source of truth: both seams read the same `routing-corpus.json` (15 fixtures including the macbook ones). Convergence (refactoring the live test to use `assertFixtureMatch` from the new `route-replay-helpers.ts`) is a future cleanup.
- Recorder script `scripts/record-routing-stub.ts` available for capturing real-Haiku stubs when needed (takes a fixture id + `ANTHROPIC_API_KEY`, runs `decideRoute`, writes the captured tool_call to `routing-stubs/<id>.json`). Hand-authoring is preferred for v1 fixtures (deterministic by definition, exercises full schema, doubles as documentation).
- **Q1 stamp deviation noted in commit message**: Kyle stamped TS object literals over JSON for fixtures, but the existing `routing-corpus.json` (15 carefully-curated entries including the macbook bug) is already there as the single source of truth for the live test. Migrating to TS would diverge from the live test for marginal type-safety wins (entries are simple input/output literals). Kept as JSON; new typed `RoutingFixture` interface in `route-replay-helpers.ts` provides type safety on import.
- Strategic frame (`memory: feedback_problem_class_routing.md`): voice/tone problems live in prompts forever; classification problems need code + evals + LLM-as-fallback. Tier 0.6 is the formal acknowledgement that "did the team lead pick the right route?" is an objectively-right-or-wrong question deserving automated checking, not vibes. Without it, every prompt change to the routing surface is a coin flip — and that's the cycle Kyle pushed back on in pre-flight.

**Tier 0.3 (`1f34f09`) — `team_lead_decision` tool output schema slimmed.** Each field's downstream consumption was audited (assembler / parser / `briefToUserMessage` interpolation) before tightening:
- `relevantContext`: ≤200 words → ONE sentence, ≤20 words. Specialist already gets PCP + memory + (when set) workspace handoff; relevantContext is now strictly "what makes THIS brief specific that those don't already cover."
- `reasoning`: "One sentence" → ≤15 words. Consumed only by the `[team_lead_decision]` console.log; one-sentence form preserves diagnostic value at minimal token cost.
- `task`: add ≤30 words. `focus`: add ≤30 words. `avoidance`: add ≤20 words. `kickoffMessage`: add ≤25 words.
- `title`: unchanged (already 4-7 words).
- Schema migration backwards compat: parser stays tolerant of pre-slim historical briefs (no required fields removed, no field renames, no type changes). The `briefs` JSONB column on `workflow_runs` stores historical briefs with the old shape; old runs hydrate cleanly during retry-from-step.
- Expected gain: 1.5-2.5s per `decideRoute` call once Haiku honors the tighter caps. Compounds with Tier 1.1 caching (which saves another 500-1000ms on follow-up messages). Plan estimated 2-4s; conservative caps target the lower end.

**Tier 0.1 (`1f34f09`) — route-misclassification prompt tightening.** The existing rule against pretend-dispatch (`prompt-assembler.ts:1390`) was pretty strong but buried inside the dispatch-explanation section, with no self-check, no CRITICAL marker, and no mention of the literal markdown header pattern HAR1 produced. Added a `### CRITICAL — direct mode is YOU talking, never pretend-dispatch` gate at the TOP of the Decision Framework with: (1) explicit self-check ("would your kickoffMessage name a specific specialist as the doer?"); (2) literal failure phrasings (`I'll have Maya...`, `Let me have Riley do...`, `**Kickoff for [Name]:**`); (3) explicit guidance for the missingRole-and-direct case (write the kickoff as YOU explaining the gap, not as a fake dispatch); (4) named real production failure as anchor ("Real failure this rule blocks: a user's 'research macbooks then help me understand the best one for AI dev' routed to direct with the team lead writing 15 seconds of pseudo-kickoff text..."). Promoted to CRITICAL — qualifies under the CLAUDE.md threshold (must-not-fail; HAR-confirmed real production failure burning 15s of fake tokens). Plus two new few-shot examples in the Examples section: "research X and help me understand Y" → dispatch (HAR1 shape, NEVER direct with pretend-dispatch text) and "do in-depth research on X and then write/compare/analyze/build Y" → dispatch with all matching specialists.

**Tier 0.2 (`1f34f09`) — direct-mode guardrail strengthening.** `buildBaseDirectPrompt` (in `templates/content-team.ts`) had explicit prose forbidden-phrasings ("I'll have [Name]...", "Let me have [Name]...") but didn't mention the `**Kickoff for [Name]:**` markdown header pattern. HAR1 produced literal bolded kickoff headers — the existing rule covered prose phrasings but missed the markdown-formatted dispatch headers, leaving a gap. Added the literal header pattern (`**Kickoff for [Name]:**`, `## Kickoff: [Name]`, `**Brief for [Name] ([Role])**:`) to the forbidden list with the HAR-cited rationale ("Real production failure (HAR-confirmed)..."). Existing self-check ("If your draft contains a forbidden delegation phrase OR reads like a deliverable...") covers the new pattern via "forbidden delegation phrase."

**Tier 1.1 (`0c033b5`) — prompt cache split on `assembleTeamLeadDecision`.** Pre-fix: assembler composed everything (directPrompt + memoryBlock + PCP + workspaceSummary + roster + Decision Framework + Examples) into a single string and returned it as `staticPrefix` with empty `variableSuffix`. Anthropic's cumulative-prefix cache requires byte-stable prefix to hit, so memoryBlock + PCP + workspaceSummary varying per request invalidated the cache on every call. Net result: zero cache hits on the team-lead routing call across the entire system. Post-fix: `staticPrefix` carries team-stable content (directPrompt — built once per team — + Specialist roster with triggers + Archetype Reference + Decision Framework + Examples); `variableSuffix` carries per-request content (memoryBlock + PCP block + workspaceSummary, in that order so the most recent context lands closest to the user message for attention). Tools unchanged — `TEAM_LEAD_DECISION_TOOL` is byte-stable; the agent-execution module attaches `cache_control: ephemeral` to the last tool entry automatically (`__tests__/fallback.test.ts` regression locks). Mirrors the same prompt-cache pattern Trellis already uses for specialist dispatches (`[prompts]` ⭐ Chunk 0.5). Updated `prompt-assembler.test.ts`'s `Routing-decision assemblers` describe block — the old test asserted "variableSuffix is empty for v1" (was a known-not-yet-cached marker per the comment); new assertion exercises the split: static carries Decision Framework / Specialists / Archetype Reference / Examples; variable carries `## What You Remember`, `## About This User`, and the workspaceSummary content. Cross-contamination assertion matches on per-request workspaceSummary content (e.g., "User is viewing run 42") rather than `## Workspace` because the static framework contains a `## Workspace Continuations` subsection that would false-match.

**Tier 1.4 — already done.** Verified in pre-existing code: `loadRunContext` already declares `resumeContinuityPromise` + `naturalFollowupPromise` and folds them into the existing `Promise.all` batch alongside `getAllSections`, `getRunById`, `getMessages` (workflow-steps.ts:528-579). No work to do — the plan was based on a snapshot of the code from before that consolidation landed.

**Tier 1.3 — skipped as no-op given Tier 1.1.** With the static/variable split done, the static prefix is byte-stable and could be pre-computed in parallel with the Voyage embed call. But `assembleTeamLeadDecision` composes both halves in a single synchronous pass after the await, and that sync work (~5ms of string concat) is absorbed into the 500-1500ms Voyage tail latency. Splitting the assembler into separate `assembleTeamLeadStatic` + `assembleTeamLeadVariable` functions would yield a refactor for ≤5ms wins — not worth it. Re-evaluate if Voyage gets faster (in which case sync work becomes a larger fraction).

**Tier 2 — absorbed into Sprint M.5 per plan.** Cost governance + SQL refactor + two-phase retrieval + agent map lookup + skeleton UI. Already conceptually adjacent to M.5's cost-instrumentation work.

**New gap surfaced 2026-05-02 — execution-mode kickoff/UX mismatch.** During Tier 1.1 preview validation, Kyle ran a multi-step ask ("research llamas then write a 200-word post and in parallel analyze migration patterns"). The team lead's `team_lead_decision` correctly built a 3-agent DAG: Maya (research) with no dependencies, Alex (write) and Jordan (analyze) both `dependsOn: [Maya]` but not on each other. Haiku's `kickoffMessage` faithfully described the DAG: "both working in parallel from Maya's findings." But the chat client's default `executionMode === "interactive"` forced sequential execution via per-brief `dispatchSpecialistStep` with checkpoints between briefs. Net effect: kickoff promised parallel, runtime delivered sequential. Trips the `[prompts]` invariant that the team lead must not describe what cannot happen. **Recommended fix (deferred — separate sprint, ~1-1.5 days)**: thread `executionMode` into `assembleTeamLeadDecision` so Haiku's kickoff matches runtime ("Maya researches first; you'll review and continue, then Alex and Jordan work from her findings" in interactive vs. "Maya first, Alex and Jordan in parallel after" in auto), plus a visible chat-panel header toggle, plus an optional onboarding interview beat asking review-each-step vs. run-together. **Do NOT silently flip the default to auto** — interactive is load-bearing for users learning what specialists produce. Full context in `[hitl]` section of `design-decisions.md`.

**Tests**: 854 passed + 21 skipped + 10 todo (885 total), up from 848 + 21 on the perf branch baseline. Net +5 active (the new stub-mode fixtures) + 1 (the new cache-split assertion) + 10 placeholders (corpus fixtures without stubs yet).

**Verification**:
- Auto suite (`npm test`): 854 + 21 skipped + 10 todo, zero failures.
- Live Haiku corpus (opt-in, requires `ANTHROPIC_API_KEY`): `ROUTING_CORPUS=true npm test -- routing-corpus`. ~$0.005 per full run, ≥9/10 passing bar.
- Preview-deploy live test (2026-05-02): macbook query routed correctly on `0c033b5` after two attempts; Maya's specialist tab populated cleanly, no fake dispatch text in chat.

**What this unlocks**: every future change to the routing surface rides the stub-mode regression net (catches code regressions in seconds) and the live-mode opt-in net (catches prompt + model regressions when you flip the env flag). Tier 0.1 + 0.2 prompt edits stop being coin flips. Tier 0.3 schema slim is verifiable against the same fixtures. The cycle Kyle's `feedback_problem_class_routing.md` named — "every few sprints we do a prompt audit, fix some issues, and open others" — has its first piece of architectural backstop.

---

## Sprint exec-mode-ux — truthful kickoff phrasing + visible toggle + onboarding beat + persistence — 2026-05-02

**Branch**: `fix/exec-mode-ux` (single squash commit). Plan: `~/.claude/plans/we-re-starting-a-new-tranquil-sedgewick.md`. Sprint estimate: 1.5-2 days; built and verified in one session post-deep-research-pre-flight.

**The bug we resolved.** Surfaced 2026-05-02 during preview validation of the chat-latency hotfix's Tier 1.1 cache split (`0c033b5`). Kyle sent *"research llamas then write a 200-word post and in parallel analyze migration patterns."* The team lead's `team_lead_decision` Haiku call correctly produced a 3-agent DAG with a parallelizable wave: Maya (research, no dependencies), Alex (write, `dependsOn: [Maya]`), Jordan (analyze, `dependsOn: [Maya]`). The kickoffMessage faithfully described the DAG: *"Maya will research llamas, then Alex writes a 200-word post and Jordan analyzes their migration patterns — both working in parallel from Maya's findings."* But the chat client's default `executionMode === "interactive"` forced sequential execution (per `[workflow]` ⭐ Chunks 1 + 1.5: parallel multi-agent dispatch only fires in `auto` mode via `dispatchSpecialistTeamStep`; interactive mode serializes via per-brief `dispatchSpecialistStep` for the HITL Continue/Revise UX). Net effect: kickoff promised parallel, runtime delivered Maya → Alex → Jordan with checkpoints between each. Tripped the CLAUDE.md `[prompts]` invariant that the team lead must not describe what cannot happen, on every multi-step interactive dispatch.

**Why this was the right size.** All four pieces (truthful kickoff + visible toggle + onboarding beat + persistence) are tightly coupled to the same UX promise. Shipping a partial version (toggle without truthful kickoff, kickoff without onboarding) would have left the credibility gap intact for the segments that didn't get the missing piece. Per Kyle's `feedback_exec_mode_fix_full_scope.md`: *"the three pieces work together. Do NOT silently flip the default to auto. Defaults stay interactive (review-each-step), the onboarding beat surfaces the trade-off so users choose deliberately, the toggle exposes the choice for switching later, and the truthful kickoff phrasing closes the credibility gap."*

**Pre-flight architectural decisions (Kyle-stamped).**

1. **Onboarding question shape**: short two-option in plain English (not binary, not 3-way with a defer-later option). Reads as a real choice; binary feels like a settings checkbox; 3-way over-engineered when the toggle and the cascade default both let users defer.
2. **Toggle placement**: BOTH chat panel header AND workspace panel. Single source of truth in `panel-store.executionMode`; switching one updates the other instantly. Chat-only would regress workspace-only users; workspace-only doesn't fix the discoverability problem.
3. **Persistence**: new `users.execution_preference TEXT` column with CHECK constraint. Mirrors `display_name` precedent. PCP `preferences_and_constraints` JSONB key was the alternative; rejected because (a) execution preference is a single user-scoped value, not a compound preference, (b) it needs to be readable cheaply on every chat load (column SELECT vs JSONB parse), (c) the speculative "free reflection on user prefs" upside isn't realized until a future sprint, and (d) PCP is right for things the model should *reason about* during dispatch — execution mode is a runtime flag that doesn't need to be in the prompt.

**Architecture details.**

**Piece 1 — Truthful kickoff phrasing.** `assembleTeamLeadDecision` (prompt-assembler.ts:1314) gains an 8th optional parameter `executionMode: "auto" | "interactive"` defaulting to `"interactive"` (backward-compat for any caller — including all the existing tests — that doesn't pass mode). New `buildExecutionModeBlock` helper (prompt-assembler.ts, sibling of `buildProjectContextBlock`) emits one of two prefab paragraphs:

- **AUTO**: *"The user has chosen auto mode — independent specialists run together. When you write the kickoffMessage: It's truthful to describe parallel waves (`Maya researches first; Alex and Jordan will work in parallel from her findings.`); Describe the FULL plan including any parallel waves; Do NOT promise 'you'll review between each step' — there are no checkpoints."*
- **INTERACTIVE**: *"The user has chosen review mode — the runtime PAUSES between every specialist for the user to review and continue. When you write the kickoffMessage: Describe what the FIRST specialist will do; it's fine to mention what comes after, but frame it as sequential ('once you continue, I'll hand off to Alex'); Do NOT promise that two specialists will work 'in parallel' or 'at the same time' — even when their briefs are independent, the runtime serializes them with checkpoints in this mode; A line like 'I'll start with Maya's research and hand back for your review before the next step' is the right shape."*

The block lands in **`variableSuffix`** (NOT `staticPrefix`). Decision point: putting mode in the static prefix would make the cache key per (team, mode) pair, doubling cache entries per team and adding a one-time ~500-1000ms cost on every mode toggle; putting it in the variable suffix keeps the per-team cache prefix shared across both modes at the cost of a few extra uncached bytes per request. The variable suffix is the right home for "per-request context that affects framing" — same shape as Temporal/Project Context. Composition order in variableSuffix: `memory → PCP → workspaceSummary → execution-mode framing` so the most recent constraint (mode framing) lands closest to the user message for attention. Mode threaded through `RunContext.executionMode` (workflow-steps.ts:294, the per-run context interface) populated from `OrchestratorWorkflowInput.executionMode` in `loadRunContext` and passed at the assembler call site (workflow-steps.ts:746).

**Piece 2 — Visible chat-panel header toggle.** Lifted the `ExecutionModeToggle` inline component out of `WorkspacePanel.tsx:137-180` into `src/components/workspace/ExecutionModeToggle.tsx`. Now self-contained: reads + writes `panel-store.executionMode` directly via Zustand selector + setter (no props). Mounted in BOTH:

- **Workspace panel header** (existing slot, alongside the close-X button)
- **Chat panel header** (new slot, top-right of the message scroll area, to the LEFT of the existing workspace-panel toggle button — grouped in a flex container)

Both surfaces bind to the same store; flipping in one updates the other instantly. Tooltip copy refresh: *"Review: pauses between each specialist so you can review and steer."* / *"Auto: specialists work together — faster, less ceremony."* — communicates WHY rather than just what (e.g., review is the on-ramp for users learning what their specialists produce).

The component additionally hydrates from `GET /api/profile/execution-preference` on first mount via a one-shot `useEffect` with abort cleanup. When the server returns `"auto"` or `"interactive"`, it overrides the Zustand-persisted local value (this is how the onboarding choice + cross-device persistence reaches the chat client). When the server returns `null` (no preference set yet), the local value is preserved. Failed fetches are warn-logged and silent (degrade gracefully to local-only). On every toggle, fires a fire-and-forget PUT to `/api/profile/execution-preference` to keep the server in sync — UI doesn't wait, transient PUT failures don't break local state.

**Piece 3 — Onboarding interview beat.** Team-lead interview prompt (`buildTeamLeadInterviewPrompt` in agent-management/interview-prompt.ts) grew a Phase 5 "Working Style" beat between Phase 4 Communication and Finalizing. The phase-count copy at the top of the prompt updated from "5 phases (~5-7 questions, ~4-5 minutes)" to "6 phases (~6-8 questions, ~5 minutes)." The available-phases enum in the field listing at the bottom updated to include `working_style`. New plain-English phrasing:

> *"One last thing — when your team works on multi-step tasks, do you want to **review each specialist's output before the next one starts** (great for learning what your team does), or **let them run together** (faster, less back-and-forth)?"*

The Phase 5 instructions tell Sonnet how to map answers to the closed enum:
- "review", "step by step", "one at a time", "I want to see each one", "yes I'd like to review" → `"interactive"`
- "let them run together", "all at once", "no I just want results", "don't pause", "automatic", "auto" → `"auto"`
- Ambiguous answers ("either is fine", "you decide", "I don't have a preference") → `"interactive"` (the load-bearing default — review-each-step is the on-ramp).

The `extract_data` tool field enum (`agent-management/index.ts:18-37`) gains `"executionPreference"` with description *"For executionPreference, value MUST be the string 'auto' or 'interactive'."* The module's stream loop validates the extracted value with case-insensitive normalization (matches the existing archetype lowercase pattern); valid values get persisted into `extractedData` and emitted as a typed `user_preference_update` `InterviewEvent` (sibling of `context_section_update`). Invalid values (e.g., Sonnet ever produces "brainstorm" or some hallucinated third value) get warn-logged and dropped — the stream continues, no event emitted, no DB write, the user's choice is just lost (rare; default cascade still applies).

**Layer 2 isolation preserved.** The agent-management module never imports `userModule`. Instead the API route at `src/app/api/interview/message/route.ts` consumes the `user_preference_update` event in the same dispatch loop that already handles `context_section_update` → `contextProfileModule.updateSection()`. New branch: `event.type === "user_preference_update" && event.key === "executionPreference"` → `await userModule.setExecutionPreference(user.id, event.value)`. Wrapped in try/catch with warn-log; failure doesn't break the stream.

**Piece 4 — Server persistence.**

- **Migration `supabase/migrations/202605020000001_users_execution_preference.sql`**: `ALTER TABLE users ADD COLUMN IF NOT EXISTS execution_preference TEXT;` + idempotent `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT users_execution_preference_check CHECK (execution_preference IS NULL OR execution_preference IN ('auto', 'interactive'));`. Auto-applies on merge to main via `.github/workflows/db-migrate.yml`. Updated `src/lib/db/schema.sql` documentation reference.
- **`userModule.getExecutionPreference()` / `setExecutionPreference()`** added to types.ts and index.ts. Mirror the `getDisplayName` / `setDisplayName` precedent. The setter has a JS-side enum guard (`isExecutionPreference`) AHEAD of the DB write so a programmatic typo throws a clean error instead of falling through to a CHECK constraint failure. The getter narrows `data?.execution_preference` through the same type predicate, returning null for legacy/unexpected values (e.g., a future `"brainstorm"` value before the BM-Core enum widens) instead of leaking it to callers as an unsafe type.
- **API route `src/app/api/profile/execution-preference/route.ts`** (GET + PUT) with Zod validation on PUT. Both endpoints enforce auth via `getAuthenticatedUser`. PUT body: `{ executionPreference: "auto" | "interactive" }`. GET returns `{ executionPreference: "auto" | "interactive" | null }`.
- **Chat-route cascade**: `src/app/api/chat/route.ts` BodySchema dropped its hardcoded `.default("interactive")` on `executionMode` (became plain `.optional()`). After parsing, the route now applies `requestedExecutionMode ?? storedExecutionPreference ?? "interactive"` after parallel-fetching the stored preference alongside the existing `displayName`/`team`/`session` fetches. Cascade preserves the load-bearing default for users who have never expressed a preference.

**Forward-compat for Sprint BM-Core (Sprint 9).** When BM-Core collapses `executionMode: auto | interactive` → `auto | brainstorm` per the post-Phase-11 roadmap:
- The migration is a one-line `UPDATE users SET execution_preference = 'brainstorm' WHERE execution_preference = 'interactive'` plus a CHECK-constraint widen (drop old, add new) in the same migration.
- The toggle UI is already in shared-component shape — BM-Core just changes the labels and adds a third state if needed.
- The two `buildExecutionModeBlock` paragraphs become 3-way (auto / brainstorm-with-pre-brief-questions / legacy-interactive-pure-checkpoints, if BM-Core wants the legacy mode preserved as a fallback).
- The `executionPreference` extract_data field validation widens its accepted enum.
- The `panel-store.ExecutionMode` type widens.

**Live invariants this sprint establishes.**

1. `assembleTeamLeadDecision` MUST receive `executionMode` — kickoff phrasing must match runtime mode (parallel waves in auto, serialized in interactive). Added one-liner to CLAUDE.md "Live Invariants → Routing." When you add a new dispatch surface in a future sprint, thread the mode through it the same way.
2. `executionMode` framing lives in `variableSuffix`, not `staticPrefix` — putting it in the cached prefix would fragment the per-team cache by mode.
3. The default stays `"interactive"` everywhere (zod schema, `RunContext` fallback, `users.execution_preference IS NULL` cascade tail, ambiguous-onboarding-answer mapping). Don't silently flip to auto in any new path.

**Same-sprint follow-up (commit `4a61037`).** Preview testing (Kyle's first round) surfaced two more mode-blind surfaces from the same UX promise — fixed before merge.

- **Synthesis surface (`assembleSynthesisHandoff`)** was producing *"Kyle, your team just completed the parallel work you requested"* even when interactive mode serialized everything. Root cause: synthesis prompt had no rule against describing execution mechanics, so Haiku happily mirrored the user's "in parallel" wording back. Fix: a mode-independent rule in the "Presenting Your Team's Work" block bans execution-mechanic language entirely — "in parallel", "simultaneously", "at the same time", "sequentially". Includes an explicit override-mirroring clause: *"even if the user's original request used the word 'parallel', do NOT mirror it back here — the runtime decided how to dispatch, and that's invisible to your prose."* Mode-independent (no `executionMode` threading on this surface) because synthesis describes deliverables, not orchestration; the user already sees the coordination shape in their workspace.
- **Interactive kickoff** was still partial — Haiku produced *"Maya's research on llamas and Jordan's analysis of migration patterns in parallel"* in interactive mode despite the new INTERACTIVE block. Root cause: the temporal-mirroring instinct (preserve user phrasing verbatim — load-bearing for words like "latest"/"current") was beating the "do not promise parallel" instruction. Fix: strengthened the INTERACTIVE block in `buildExecutionModeBlock` with: (1) an explicit *"This rule overrides any temporal/literal mirroring"* clause naming the conflict, and (2) two worked examples showing the rephrasing pattern when the user typed "in parallel" but mode is interactive — one example uses the exact preview-bug user phrasing so Haiku has a verbatim template to follow.

These two fixes establish two more invariants on the `[hitl]` ⭐ entry: (d) synthesis bans execution-mechanic language (mode-independent), and (e) interactive-kickoff override-mirroring is explicit so the temporal-preservation rule doesn't win the conflict. Both invariants are guarded by tests asserting the verbatim worked-example phrasing lands in the prompt — a future prompt edit can't silently strip the override-mirroring clause.

**Tests.** 854 → 876 + 21 skipped + 10 todo (907 total, +22 net):
- `src/lib/user/__tests__/user.test.ts` (+8): set/get round-trips, enum rejection, DB error surfacing, null/legacy-value normalization.
- `src/lib/orchestrator/__tests__/prompt-assembler.test.ts` (+5, 1 updated): AUTO mode framing, INTERACTIVE mode framing, default-when-omitted, cache-split membership (mode is in variableSuffix, NOT staticPrefix), suffix composition order. The Chunk-0.5 cache-split test `assembleTeamLeadDecision: empty variableSuffix when no memory/PCP/workspace` updated to assert the variable suffix now contains the always-on execution-mode block (renamed accordingly).
- `src/lib/agent-management/__tests__/interview.test.ts` (+7, 2 updated/replaced): prompt content covers the 6-phase flow + Working Style label + executionPreference enum description + plain-English phrasing + ambiguous→interactive default rule. Stream-event tests cover `user_preference_update` emission for `"auto"`, for `"interactive"`, with whitespace/uppercase normalization, and validation rejection for invalid values without breaking the stream. The stale "describes 3 phases" test (which only checked Phase 1 + Phase 2) updated to assert all 6 phases.
- `src/lib/orchestrator/__tests__/workflow-integration.test.ts`: `makeContext` helper updated for the new required `executionMode: "auto"` field on `RunContext`. No new tests; existing 10-scenario coverage preserved.

**Verification path** (manual, on Vercel preview):

1. Fresh user → onboarding → Phase 5 → choose "review each step" → confirm `users.execution_preference='interactive'` written.
2. Send the original preview-bug message: *"research llamas then write a 200-word post and in parallel analyze migration patterns."*
3. Confirm kickoff describes per-step flow (no "in parallel" promise; mentions "I'll start with Maya's research and hand back for your review").
4. Confirm checkpoints appear between Maya, Alex, and Jordan.
5. Toggle to Auto via the new chat-panel header toggle → confirm `users.execution_preference='auto'` written via PUT.
6. Send a similar multi-step ask → confirm next dispatch's kickoff describes parallel waves truthfully → confirm Alex + Jordan stream concurrently with no checkpoints between them.
7. Toggle parity: change Auto → Review in workspace panel → confirm chat panel header reflects it instantly. Reverse direction: change in chat panel header → workspace panel reflects it.
8. Console grep on Vercel logs: confirm `CACHE r= w= i= o=` lines still emit (cache split survived the mode threading), no `[orchestrator]` warns about missing `executionMode` parameter.

**What stays out of scope.**

- **Per-conversation override** (e.g., "interactive for this one conversation only"). The user can toggle mid-conversation via the chat-panel header, but the toggle saves to user-prefs, not per-conversation. If per-conversation persistence becomes a real ask, add a `conversations.execution_mode_override` column later.
- **PCP reflection on mode-switching habits** ("you've switched to auto often, want to make that default?"). Speculative until we have telemetry showing users actually switch often.
- **Mode display on workspace run history rows.** The run already stores `execution_mode` per row — surfacing it in the run history strip is a polish item, not load-bearing.
- **Mid-stream mode-switch behavior.** If a user toggles to auto mid-dispatch during interactive mode, the current run finishes in interactive mode (it's already dispatched). New behavior takes effect on the next message. Not adding a toast for this — the panel/chat headers updating to "Auto" is signal enough; users who care will figure it out by sending the next message and seeing the new behavior.

**What this unlocks for future sprints.**

- **BM-Core (Sprint 9)**: the persistence column survives the auto|interactive → auto|brainstorm rename via a CHECK widen + UPDATE; the onboarding beat survives a rephrase; the toggle UI is already in shared-component shape.
- **Sprint V (Verification Loop)**: specialists asking the user mid-dispatch via `ask_user` is a third mode-shaped concern. Having a clean `executionMode` threading pattern through `RoutingContext → assembleTeamLeadDecision` means Sprint V can add its own mode-affecting context (e.g., `verificationCadence`) on the same path without re-architecting.
- **Sprint 3 (Projects)**: project-level preferences land soon. The pattern of "user-scoped + project-overridable" can ride this column's storage shape (later: add `projects.execution_preference_override` and merge at `RoutingContext` build time).

---

## Memory cron-fix interlude — 2026-05-03

Six coupled pieces that together unstick memory consolidation and add the observability + duplicate-prevention layer needed to keep memory honest as the system scales. Single squash commit on main.

### Why now

Three production problems and two UX redirections converged into one sprint:

1. **Vercel Hobby cron unreliability**. `/api/cron/memory-reflection` (00:00 UTC daily) was firing approximately 1-in-6 days. Across all 5 beta users, `memory_consolidation_attempts` had 11 rows TOTAL, all within a single 90-second window on 2026-05-02 00:34 UTC. Vercel runtime logs showed zero `/api/cron/*` requests in the prior 7 days. Vercel Hobby plan crons are best-effort by design — fine for marketing sites, unsuitable when the cron drives a quality-of-experience pillar.

2. **50-row consolidator cap stranding old memories**. `consolidateAgent`'s `listMemories` call capped at `limit: 50`, sorted `created_at DESC`. Maya (researcher) had 123 raw confirmed memories — top-50 means oldest 73 never reached Sonnet, ever. Quality gate (avg importance ≥ 0.3) was passing, so the memories were good — they just couldn't get processed.

3. **Spec review verdict** (separate planning session same day). Kyle's request: review a spec for memory architecture, decide what to take. The spec mostly described what Trellis already had. The genuinely valuable item (§9 eval framework) needed reshaping — manual scenario authoring at scale doesn't fit Kyle's available time.

4. **`/memory` page redesign**. Kyle's redirection: show per-agent consolidated memories at the top so users see at-a-glance what each teammate has internalized, not just a flat team-wide list.

5. **Workspace memory passage too long**. Haiku-narrated 60-120 word, 2-3 paragraph passages in each specialist tab were bloated — each memory got its own paragraph even when 2-3 memories shared a theme.

### Piece 1 — Cron migration to Supabase pg_cron + pg_net

**The decision**: scheduler moves to Postgres, executor stays in Vercel.

Three options considered:
- **pg_cron + pg_net** (chosen): scheduler is a Postgres background worker (as reliable as the database itself); pg_net.http_get fires the existing Vercel route handler with `Authorization: Bearer <vault.cron_secret>`. Free, no plan upgrade. `cron.job_run_details` + `net._http_response` give an auditable history queryable via SQL.
- **Vercel Pro upgrade**: $20/mo ongoing. Zero code change. Doesn't solve the 50-row cap or NULL agent_id issues.
- **GitHub Actions cron**: free, reliable, but adds a new platform with no audit-history advantage over pg_cron.

**Implementation**: migration `202605030000002_memory_cron_pg_cron.sql` enables the two extensions and `cron.schedule()`s three jobs:

- `memory-reflection` at 00:00 UTC — consolidation backstop
- `session-cleanup` at 04:00 UTC — expired session sweep
- `memory-judge` at 00:30 UTC — auto-eval (new, Piece 3)

Each schedule body uses `current_setting('app.cron_base_url', true) || '/api/cron/<name>'` so the URL is database-level configurable without re-applying the migration. `vercel.json` reset to `{}` to remove double-scheduling risk.

Pre-deploy steps (Kyle runs once via Studio or CLI):
1. Enable pg_cron + pg_net extensions in Supabase Dashboard
2. Populate `vault.cron_secret` matching the existing `CRON_SECRET` env var
3. `ALTER DATABASE postgres SET app.cron_base_url = '<vercel-prod-url>'`

Verify post-merge: `SELECT * FROM cron.job;` (3 rows) + `SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 10;`.

### Piece 2 — 50→200 cap raise

`memory/index.ts:consolidateAgent` raw-fetch `limit: 50` → `limit: 200`. Sonnet input cost scales linearly; 200 still fits comfortably in a single tool call (~50K tokens worst case for 200 long memories). Maya's 123 raw all reach Sonnet now; future agents up to ~200 covered. Beyond 200 needs pre-clustering before Sonnet (out of scope).

The misleading "MAX_RAW_FOR_PROMPT" comment at lines 682-683 was corrected — no such constant exists; the 50 was hard-coded in the query params.

### Piece 3 — Auto-eval framework (real-traffic LLM-as-judge)

The redirection from spec §9: instead of 30 hand-authored scenarios, capture every retrieval and let Sonnet judge a sampled subset.

**Migration `202605030000001_memory_retrieval_events.sql`** adds:
- `memory_retrieval_events` — one row per dispatch retrieval, fire-and-forget INSERT. Stores user/agent/project/run linkage, query text, returned memory IDs + RRF scores, retrieval/embedding latency, total memory tokens, sampled flag. 10% of events flag `sampled_for_judgment=TRUE` (random per-call); only sampled rows store `query_embedding` (saves ~4KB per write).
- `memory_retrieval_judgments` — one row per judge audit. Stores helpfulness 1-5, irrelevant_memory_ids, missing_memory_signals (free text), reasoning, judge model, token costs.
- `memory_eval_summary` view — 30-day daily aggregate (total_retrievals, judged_retrievals, avg_helpfulness, avg_noise_count, avg_latency_ms, avg_tokens). Runnable as `SELECT * FROM memory_eval_summary;`.

**Capture wired in `memory/index.ts:searchWithVector`** via `captureRetrievalEvent` helper that mirrors the `fireMemoryCostTelemetry` pattern (`.then(onFulfilled, onRejected)` for Supabase RPC error capture — the builder surfaces failures on the fulfilled path; `.catch()` alone would silently miss constraint violations).

**Threading**: `selectMemoriesForAgent`, `buildAgentMemoryContext`, and `buildAgentMemoryBlock` got optional `workflowRunId` (and `embeddingLatencyMs`) parameters. All 6 dispatch call sites in `workflow-steps.ts` now pass `input.trellisRunId`:
- `handleDirect` (team-lead memory block before direct answer)
- `streamDirectAnswer`
- `dispatchSpecialistStep` (sequential single-brief dispatch)
- `dispatchSpecialistTeamStep` (parallel multi-brief dispatch)
- review step (team lead's memory block for review)
- synthesize step (team lead's memory block for synthesis)

The reconciler-gate `searchWithVector` calls inside `saveMemory` deliberately don't pass `workflowRunId` — different purpose, would pollute the eval signal.

**New cron route `/api/cron/memory-judge/route.ts`**: reads sampled events from last 24h that don't yet have a judgment row, fetches each event's workflow run via `workflowModule.getRunById`, builds a judge prompt (query + returned memories + actual specialist output), calls Sonnet with the `rate_retrieval` tool (closed schema: helpfulness 1-5, irrelevant_memory_ids array, missing_memory_signals array, reasoning), INSERTs the judgment row. Hard cap of 100 events per cron run prevents backlog from bursting Sonnet calls. Cost-bounded: ~5 judge calls/night at current scale × ~$0.01 each = ~$1.50/mo.

**5-scenario CI math regression stub** at `src/lib/memory/__tests__/memory-eval-stub.test.ts`. Pure JS, deterministic, fast (<3s). Locks the JS-side `computeFinalScore` math:
- Tier boost ordering (consolidated must outrank raw at equal base RRF)
- Provenance differential (user_explicit must outrank user_approved)
- Pinned bonus (forces importanceWeight=1.0)
- Recency decay (180-day window)
- RRF dominance (0.5 / 0.25 / 0.25 weighting locked)

This is the floor — auto-eval over real traffic is the broader observability layer.

### Piece 4 — /memory page agent lens

New section "What each one keeps in mind" at the top of `/memory`, above the existing team-wide library list (kept untouched).

**`AgentLensStack.tsx`** — outer container, self-fetches `/api/memories/by-agent`, renders nothing in sparse modes (0 specialists, or all-zero-consolidated with <2 specialists). Includes section header (italic Fraunces 16px, small caps, sage-deep, vine-leaf icon) + 60px sage hairline divider + `<LayoutGroup>` wrapping per-agent blocks + closing vine flourish before the team-wide list.

**`AgentLens.tsx`** — single agent block:
- 2px-wide vertical archetype-color hairline as the **only** chrome accent (researcher = ocean teal; writer = warm coral; etc.). Honors the invariant "trading-card archetype colors only on cards" — a 2px hairline is a chromatic signature, not a card.
- Vine-leaf icon + italic Fraunces 14px small-caps `"{agent_name} keeps in mind"` (verb varies by archetype: writer = "is holding to"; analyst/strategist = "knows"; engineer = "remembers"; reviewer = "is keeping in mind"; default = "keeps in mind").
- Top 3-5 consolidated memories as plain DM Sans 13.5px prose, sorted pinned-first / accessCount DESC / createdAt DESC.
- "{N} things in all ›" expand affordance via `LayoutGroup` (300ms layout animation) when totalCount > 5.
- Empty-state line for specialists with 0 consolidated yet: italic Fraunces "{Name} is still learning how you work — keep collaborating."
- Staggered mount animation (delay 0.1s × index, 400ms ease-out).

**New endpoint `/api/memories/by-agent/route.ts`** groups consolidated memories per team agent (team lead excluded — its memory surfaces via PCP, not the lens). NULL agent_id memories excluded from the per-agent lens (historical, surfaced via team-wide pool below). Per-agent sort: pinned → accessCount DESC → createdAt DESC. Returns top 5 + totalCount per agent.

**`SharedMemory.tsx`** mounts `<AgentLensStack />` above the existing Hero. The team-wide list (`Body` with Recent / Earlier sections), search, and agent filter all stay intact below.

### Piece 5 — Workspace memory passage shortening

`memory-narrator.ts` updates:
- VOICE_RULES: `THE PASSAGE (60-120 words, 2-3 short paragraphs)` → `THE PASSAGE (30-60 words, 1-2 short paragraphs)`. New rule: "Combine related memories into ONE paragraph. Only split into a second paragraph when the second theme is genuinely unrelated to the first. Lean toward ONE paragraph. Two paragraphs is the maximum, not the default."
- Example passage in prompt replaced — 3-paragraph 90-word example → single-paragraph 45-word example weaving 3 memories together. Anchors Haiku's output.
- `narrate_memories` tool's `passageText` description tightened with strict "prefer one paragraph when memories share a theme" instruction.
- `NARRATION_MAX_TOKENS`: 600 → 300.

Voice rules (no taxonomy/count leaks, personify, soft conversational provenance) unchanged. This is a length tuning, not a voice tuning.

**Test impact**: `memory-narrator.test.ts`'s "returns briefLine + passageText + memoryIds" test got new word-count assertions — passage falls within 20-80 words and 1-2 paragraphs (split on blank lines). Locks the new format so a future prompt-rule loosen-up doesn't silently regress.

### NULL agent_id policy (documented inline)

`/api/cron/memory-reflection/route.ts:49` got an explanatory comment: 67 historical memories (predate Sprint M Piece 3, 2026-04-27, no `conversation_id` to infer from) are excluded from consolidation by design. Including them would mean inventing a "team-wide" virtual agent for the (user_id, agent_id) cooldown ledger and the +0.15 retrieval boost (which assumes a specific agent). They still surface via retrieval (no agent_id filter on the read path, only boost). New memories ALWAYS have agent_id since 2026-04-27.

### Piece 6 — Consolidator sees existing consolidations + can SUPERSEDE

Originally documented as a "concrete gap surfaced (not fixed this sprint)" — addressed in the same commit after Kyle reviewed and asked: "should we just add an eval step that checks existing consolidated memories so we do not create duplicate consolidated memories which could introduce a lot of noise?" Right call: fixing preemptively prevents the noise from ever entering production data, instead of waiting for auto-eval to flag it weeks later.

**Implementation**:

- `ConsolidatorInput` gained `existingConsolidated?: Memory[]` field. `consolidateAgent` fetches up to 100 existing tier='consolidated' confirmed memories for (userId, agentId) and passes them to Sonnet alongside the raw memories.
- `submit_consolidations` tool schema gained an optional `supersedesConsolidatedId: string` field per consolidation. When set, the consolidation REFINES the existing rule rather than creating a duplicate.
- Prompt instructs Sonnet to PREFER SUPERSEDE over ADD when in doubt: "Two rules covering the same theme is the failure mode we're trying to prevent — duplicates produce noise on retrieval. One sharpened rule beats two near-duplicates." Worked examples cover the supersede vs add distinction.
- `parseConsolidationItem` validates `supersedesConsolidatedId` against the supplied existing-set (drops invalid ids → falls back to ADD path with warn-log) — keeps the consolidation usable rather than rejecting the whole row.
- Per-batch dedupe in the parser: if Sonnet supersedes the same existing row in two consolidations within one batch, the second occurrence drops the field (treats as ADD) so we never race the dismiss-then-save flow.

**Caller flow** (in `consolidateAgent`'s INSERT loop):

When `supersedesConsolidatedId` is set:
1. **Union** `parent_memory_ids` — old's + new's. Critical: hybrid_memory_search v3's parent-exclusion subquery joins `memories c WHERE c.tier = 'consolidated'` regardless of status, so even after the old row gets dismissed it still excludes its raw parents from retrieval. Losing the old's parents would re-expose those raw rows — exactly the noise we're trying to prevent.
2. `dismissMemory(userId, oldId)` FIRST. Old becomes invisible to retrieval (status='dismissed' filtered by `WHERE status IN ('confirmed','pending')` in v3 SQL).
3. `saveMemory` the new row with merged parents.

Window between (2) and (3) is ~50-200ms where neither old nor new surfaces as a retrieval result, but raw parents stay excluded (via the dismissed-but-still-present old row's `tier='consolidated'` marker). Better than the inverse (both visible briefly → temporary noise), since temporary invisibility of the rule is harmless while the parents are kept out of retrieval.

**Tests** (9 new):

In `consolidation.test.ts` (5):
- Tool schema includes optional `supersedesConsolidatedId` field (NOT in required list)
- Existing consolidations get rendered into the user message (Sonnet sees them)
- Empty marker rendered when no existing consolidations exist (first-pass agent)
- Valid `supersedesConsolidatedId` is preserved on parsed output
- Invalid `supersedesConsolidatedId` (not in existing set) → field dropped to null + warn-log
- Duplicate `supersedesConsolidatedId` in same batch → second occurrence dropped to null + warn-log

In `memory.test.ts` (4 integration tests via mock DB):
- Existing consolidations are passed to consolidator (verifies the fetch + threading)
- When consolidator returns `supersedesConsolidatedId`, old memory's status flips to 'dismissed' and new memory's `parent_memory_ids` is the UNION of old's + new's
- When `supersedesConsolidatedId` is null (ADD path), unrelated existing consolidations stay 'confirmed' (not touched)

### Out of scope (explicit defers)

- Reinforcement model (`support_count` + `last_seen_at` strengthening of consolidations vs always creating new) — speculative; defer until auto-eval shows additional value beyond what supersede already gives us
- Retrieval profiles (preferences / sops / project_knowledge) — premature flexibility without evidence the default fails varied tasks
- Recency boost moved into SQL — current JS-layer recency in `computeFinalScore` works
- Project-bucketed consolidation — current cross-project clustering is desirable for voice/style learnings
- "Why this?" debug surface — nice-to-have, not load-bearing
- Schema rename to `pcp_profiles` / `project_descriptions` — cosmetic
- Admin UI for `memory_eval_summary` — SQL view is enough until trend data stabilizes (~7-10 days of real traffic)

### Tests

906 + 21 skipped + 10 todo → **922 + 21 skipped + 10 todo (953 total, +16 net)** — 5 from `memory-eval-stub.test.ts` (CI math regression) + 9 from supersede branch (5 in `consolidation.test.ts`, 4 in `memory.test.ts`) + 2 from parent-exclusion branch (in `memory.test.ts`).

### Same-day post-sprint quality follow-ups (10 commits after b684a78)

After the sprint commit landed and Kyle began testing on prod, a series of real-traffic issues surfaced that weren't caught by tests. Fixed across 10 follow-up commits the same day, all small targeted patches:

- **UI iterations** (10d59a7 → 4ea3e4b → b563559 → 341635b): the "What each one keeps in mind" stack felt heavy with all agents shown by default; replaced with a rollup card that surfaces only when the user clicks an agent pill (color continuity to the active pill via watercolor-brushstroke top edge in archetype color); rollup card collapsed-by-default with expand-to-full pattern; pill-row threshold dropped 30→1 so sparse accounts (<30 memories) see the rollup at all.
- **Consolidator prompt** (0209631): Sonnet was producing same-artifact-type duplicates (Shakespeare's 2× LinkedIn rules + 2× social-media rules across different runs). Tightened SUPERSEDE-vs-ADD rule to anchor on artifact type or activity (not surface wording) + within-batch dedup ("never return two new consolidations covering the same artifact in one response").
- **Parent-exclusion at consolidator input** (a6fdc08): Architectural fix for the same duplicate-consolidation problem. `consolidateAgent` was feeding the same raw memories to Sonnet every cron tick, producing fresh consolidations from already-processed evidence. Added a Set-based filter mirroring the parent-exclusion subquery in `hybrid_memory_search` v3.
- **Review-extraction prompt** (a6a8977): Maya was hoarding research findings as memories ("llamas are South American camelids", MacBook hardware specs, pharmaceutical clinical data). Existing ABOUT_USER vs ABOUT_WORLD examples covered business/tech facts but missed the "user researched X, here's what X is" failure mode. Added the decisive test ("would this still be true without this user?") + hard-rule list of always-WORLD categories (encyclopedic, hardware, market data, regulatory, scientific, software docs).
- **Reconciler RRF gate** (774e7f5): Threshold was 0.5, calibrated for consolidated-tier matches with the +0.4 boost. For raw-tier near-duplicates (Maya's 5+ "user wants word counts" wordings across conversations), top-match RRF was ~0.23 — never cleared 0.5 — so reconciliation never fired and they all got ADD'd. Dropped to 0.10. Cost scales ~3x but reconciliation is the dedup layer; running it more is correct.
- **Admin cleanup endpoint** (d1729ed + middleware fix 7f84785): One-shot tool at `/api/admin/memory-cleanup` for purging existing leakage from prod data. Two modes — `classify` (per-memory ABOUT_USER vs ABOUT_WORLD via Sonnet) and `dedup` (per-agent batch, Sonnet clusters near-duplicates and picks the most-specific to keep). Dry-run by default; `?apply=true` writes. Cost: ~$0.005/memory with Sonnet, ~$0.001/memory with Haiku. Bounded by `?limit=N` (max 1000). Middleware fix added `/api/admin/*` to public-prefix list (CRON_SECRET bearer in handler).

### Forward-compat

The auto-eval framework is the trigger to re-open every deferred spec item — they all wait for evidence. Sprint M.5 will likely consume `memory_eval_summary` data + `memory_retrieval_judgments` aggregates for cost/quality decisions (token budget tightening, boost calibration A/B).

### Files changed

**New**: `supabase/migrations/202605030000001_memory_retrieval_events.sql`, `supabase/migrations/202605030000002_memory_cron_pg_cron.sql`, `src/app/api/cron/memory-judge/route.ts`, `src/app/api/memories/by-agent/route.ts`, `src/components/memory/AgentLensStack.tsx`, `src/components/memory/AgentLens.tsx`, `src/lib/memory/__tests__/memory-eval-stub.test.ts`.

**Modified**: `vercel.json` (reset to `{}`), `src/lib/memory/types.ts` (added `workflowRunId` + `embeddingLatencyMs` to `RetrievalOptions`), `src/lib/memory/index.ts` (50→200 cap; comment fix; `captureRetrievalEvent` helper; wire-up in `searchWithVector`; supersede branch in `consolidateAgent`), `src/lib/memory/consolidation.ts` (`existingConsolidated` input field, `supersedesConsolidatedId` tool schema, prompt SUPERSEDE-vs-ADD section, parser validation + per-batch dedupe), `src/lib/memory/__tests__/consolidation.test.ts` (5 new supersede tests), `src/lib/memory/__tests__/memory.test.ts` (4 new integration tests for the dismiss-then-save flow), `src/lib/orchestrator/memory-selector.ts` (`workflowRunId` + `embeddingLatencyMs` params), `src/lib/orchestrator/workflow-steps.ts` (6 call-site updates + `buildAgentMemoryContext`/`Block` signatures), `src/lib/orchestrator/memory-narrator.ts` (passage spec + max tokens), `src/lib/orchestrator/__tests__/memory-narrator.test.ts` (word-count + paragraph-count assertions), `src/components/memory/SharedMemory.tsx` (mount `<AgentLensStack />`), `src/app/api/cron/memory-reflection/route.ts` (NULL agent_id policy comment).

Plan: `~/.claude/plans/c-users-kyle-downloads-trellis-memory-sp-precious-meadow.md`.

---

## Sprint 3 — Project-as-Homepage — 2026-05-03

Reshapes Trellis's information architecture from "chat is the homepage" to "project is the workspace." Phase 9b made projects a topic-grouping primitive (sidebar dropdown filter); Sprint 3 promotes them to the visible top-level surface where ongoing work lives. Single squash commit on `feat/project-as-homepage` (PR #37 → main).

### Why now (architectural sequencing)

Three forces converged:

1. **Silent project-context injection was already shipped.** Chunk 0.6 (2026-04-25) wired `projects.description` end-to-end through `/api/chat → wdk-runner → workflow-steps → assembleAgentHandoff → buildProjectContextBlock` — every agent's system prompt at dispatch picks up `## Project Context\nYou're working in the user's "[Name]" project. [optional brief.]`. The plumbing was live; the *capture surface* was missing. Today's modal labeled the field generically; most users skipped it. Making the project visible (homepage) and editable (click-to-edit) gives users a reason to write a brief that's worth injecting.

2. **Sprints 4–7 needed a project surface to land on.** Drive folders scoped per project, runtime artifacts scoped per project, integration permission grants scoped per project. Without Sprint 3 first, every later sprint reinvents project-scoping or piles features into the chat surface.

3. **Tester mental model.** Users with 3+ projects want to organize ongoing work, not chase chats around a dropdown. The "team adapts contextually" promise is invisible until the user can see where one project ends and another begins.

### Locked product decisions (post-AskUserQuestion review with Kyle, 2026-05-02)

| Question | Recommended | Chosen | Rationale |
|---|---|---|---|
| Homepage default | Editorial workspace (dashboard-style; no chat input) | ✓ | Chat input on the homepage signals "this is just chat with a label." Editorial dashboard signals "this is your workspace; chats are activity within it." Aligns with positioning shift. |
| Project creation flow | Side-drawer conversational | ✓ | Component-shape reused for BM-Core's pre-brief clarifying questions later — single drawer pattern, two use-cases. |
| `context_brief` schema | Reuse `description` | ✓ | Zero migration. Chunk 0.6 plumbing already injects `description` as `projectBrief`. UI relabel: "Description" → "What's this project about?" |
| Sidebar disclosure | Active-project-only auto-expanded | ✓ | Quiet at 8+ projects; matches today's section-collapse pattern. |

### What ships

**`/project/[id]` editorial homepage** (`src/app/project/[id]/page.tsx` + `error.tsx`):
- `ProjectHeader`: Fraunces 32px display project name, em-dash divider, click-to-edit brief in DM Sans body styling. Right-aligned `[Workspace ▷]` toggle docks the existing `WorkspacePanel`. No other chrome — project settings (rename/archive/delete) deferred to Sprint 3.1.
- `EditableProjectBrief` (the click-to-edit affordance): hover reveals a 1px sage hairline + tiny italic Fraunces "Edit" word (top-right) — same visual vocabulary as `/memory`'s "let go" affordance. Click → prose becomes a textarea in identical typography (no font/size shift). Save (Cmd/Ctrl+Enter or button) PATCHes `/api/projects/[id]`, optimistic UI update, transitions back to view in 200ms. Empty-brief case: hover shows italic "Add a project brief" placeholder; click opens empty editor.
- `EmptyState`: "fresh canvas" treatment for projects with no chats AND no runs. De-italicized headline (Fraunces medium 22px, was italic 20px) + body copy that doesn't quote the description verbatim — earlier draft tried to inline `description` mid-sentence and produced grammatically broken output ("the team know this project's about This project will hold all Q3 Marketing..."); rewritten to "{lead} has your brief. Ask anything — the team will adapt." The brief is already rendered in `ProjectHeader` directly above, so quoting it again was redundant.
- `QuickStart`: paired CTAs ("Start a chat" / "What can my team do here?") with editorial section dividers (em-dash + label).
- `RecentActivity`: feed of conversations + standalone runs in this project, sorted by recency. Each row clickable → `/chat?id=<conv>` (or run-pin via `panel-store.setPinnedForNextSend` for standalone runs). `formatTimeAgo` helper buckets times: just now / Nm ago / Nh ago / yesterday / Nd ago / Mon DD / Mon DD, YYYY.
- `TeamHere`: sage-toned reinforcement card showing the team's avatars + names (specialists only; team lead is implicit) and the "Same team. Adapted to this project." copy that articulates the silent-injection invariant in plain language.
- `WhatCanMyTeamDoModal`: per-archetype task starter list (Fraunces title + DM Sans body; per-archetype color discipline preserved). One-shot onboarding accelerator.

**Sidebar reshape** (`src/components/sidebar/Sidebar.tsx`):
- Phase 9b's `ProjectSwitcher` dropdown + flat `Chats` section retired. Component file kept as fallback (no longer mounted).
- New Projects section: each project is a disclosure (▸/▾); active project auto-expands and renders its own `<ConversationList projectId={id} />`. `+` next to PROJECTS opens `ProjectCreationDrawer`. Switching project clears workspace panel state (Sprint 2 invariant preserved) and navigates to `/project/<id>`.
- `ConversationList` accepts an optional `projectId` prop (defaults to `activeProjectId`) so the sidebar can render multiple lists, one per expanded project.
- `Team` + `Memory` sections move below `Projects`. Collapsed-rail icon strip (56px) keeps the existing 💬/👥/➕/🌿/⚙ pattern.
- Workspace store gains `projectListVersion` + `bumpProjectList()` mirroring `conversationListVersion` — drawer creates a project, bumps the counter, sidebar re-fetches.

**`ProjectCreationDrawer`** (`src/components/project/ProjectCreationDrawer.tsx`):
- Right-side drawer (Framer Motion slide-in 300ms ease, dimmed page behind). 3 prose fields: name (required), what's it about (required, `description` prefix), anything else the team should know (optional, appended).
- `composeDescription(about, extra)` pure helper joins the two with a `\n\n` paragraph break — extracted to `utils.ts` for unit testability without `"use client"` imports. Empty extra collapses to single paragraph.
- Submit → POST `/api/projects` → `setActiveProject(id, name)` → `bumpProjectList()` → toast → `router.push("/project/<id>")`. Cancel closes; no DB write.
- Forward-compat: same drawer shape will host BM-Core's pre-brief clarifying questions. Single drawer pattern, two use-cases.

**Backend additions:**
- `workflowModule.getRunsByProject({ userId, projectId, limit? })` — single query against `workflow_runs.project_id` (already populated by chat route since Phase 9b). Limit clamped to [1, 50]. Hydrates specialist outputs the same way as `getRunsByConversation`.
- `/api/projects/[id]/recent-activity` GET endpoint. Thin glue: auth → ownership check → parallel `conversationModule.listByProject` + `workflowModule.getRunsByProject` → call `composeActivityRows({ conversations, runs, limit })`. Pure-helper composition lives in sibling `compose.ts` (mirrors the `filter.ts` pattern from `/api/chat/stream`) so unit tests don't need Next.js scaffolding. Default project gets `includeUnassigned=true` to surface legacy null-`project_id` chats.
- `/api/projects/[id]` GET added alongside existing PATCH/DELETE. (Project page fetches it on mount.)

**SidebarLayout side-quest fix**:
- Bug Kyle hit: `/settings` couldn't scroll. Root cause was *structural*, not Sprint-3-specific. `SidebarLayout`'s `<main>` had no overflow handling, so every page using the layout had to add its own `h-full overflow-y-auto` wrapper. `/memory` and `/project/[id]` did this correctly (memory even had a footgun comment about it). `/settings` tried with `flex-1 overflow-y-auto` — but `flex-1` was a no-op since `<main>` wasn't a flex container, and `overflow-y-auto` without a height constraint silently fails.
- Fix: `<main>` becomes the canonical scroll container (`overflow-y-auto`). Pages render normal block content; if it exceeds viewport, `<main>` scrolls naturally. Eliminates the per-page footgun for any future page added under SidebarLayout.
- Same-branch cleanups for consistency: `/settings` root → `min-h-full`; `/team` root → `h-full flex-col` (was `min-h-full`); `/memory` comment updated. `/chat` left alone (own internal scroll in ChatPanel; content is exactly `h-full` so `<main>` never overflows; no double-scroll risk).

**Same-branch homepage typography polish** (per Kyle's feedback during testing):
- `ProjectHeader` description: was Fraunces italic 16px pull-quote treatment. Punished readability on multi-sentence briefs (exactly the content type the new drawer captures). Switched to plain DM Sans 15px body styling — readable as a working brief, not a quote.
- `EmptyState` headline ("A fresh canvas for your team."): was Fraunces italic 20px. Now Fraunces medium 22px no italic. Keeps the editorial heading moment without the readability penalty.
- `EmptyState` body copy: rewritten to not quote the description verbatim (see EmptyState bullet above).
- `/memory` page header (`SharedMemory.tsx:220-237`): same italic Fraunces pattern in a different component — de-italicized for parity, weight bumped 400 → 500 to compensate visually.

### Architectural decisions deliberately NOT taken

- **No `agents.project_id`.** Per `docs/roadmap-post-phase11.md` "No project-scoped specialists" — the team is shared across projects. Per-project adaptation rides on the silent-injection pipeline. Sprint 3 honors this. Casey is one entity who adapts contextually (writer for blog posts in Marketing Q3; writer for emails in Customer Outreach), not two separate Caseys.
- **No `context_brief` column** separate from `description`. Reusing `description` keeps the user-visible label and the LLM-injected fragment as the same field — simpler model, zero migration, easier to reason about. If a future split becomes load-bearing (e.g., long-form description for marketing copy + short brief for prompts), add the column then.
- **Workspace panel content stays chat-scoped** (not lifted to project-scope). The homepage's Recent Activity feed is the project-level surface in v1. Lifting `panel-store` to project-scope (panel shows all runs across all chats in the project) is meaningful UI work — defer to Sprint 3.5 if testers ask for it. Doubling the activity feed into the panel would add visual load without proportional value until users have ≥3 concurrent chats per project.
- **URLs stay flat.** `/chat?id=X`, `/project/<id>`, `/team`, `/memory`. No nested `/project/<id>/chat?id=Y`. Active project tracked in `workspace-store` (today's pattern). Minimizes refactor risk; future sprints can change this if needed.
- **No project settings page** (rename/archive/delete). Click-to-edit on the brief is shipped; the rest is Sprint 3.1 work.

### Forward-compat notes (load-bearing for upcoming sprints)

- **Sprint 4 (Tool Registry):** permission grants table can scope by `(user_id, project_id, scope)`. Project becomes the natural permission boundary.
- **Sprint 5 (Runtime + Data Upload):** `/project/<id>` homepage extends with a Files section reusing the same shape as Recent Activity. Uploads scope to active project. Runtime artifacts attribute to project.
- **Sprint 6 (Drive read-only):** Drive folder grants per project. Homepage section: "Files in Drive · 12 docs syncing."
- **Sprint 7 (Write + integrations):** Notion DB grants, Slack channel scopes, Gmail label scopes — all per project. `WhatCanMyTeamDoModal` extends to show project-scoped integrations the team can use.
- **Sprint V (Verification):** when an agent asks the user a question mid-dispatch, the question surfaces in the active project's chat. Project context is already in the agent's prompt, so the question is properly framed.
- **Sprint BM-Core:** `ProjectCreationDrawer` becomes the reusable "your team is asking you something" drawer for pre-brief clarifying questions. The workspace panel's planned review→edit + inline editing surface lands inside the same panel that this sprint allows to mount on `/project/[id]`. Mode toggle (`auto | interactive` → `auto | brainstorm`) renames in place; mount points unchanged.
- **Sprint BM-Graph (conditional):** if greenlit, the node-graph drawer pattern uses the same right-side drawer motion as `ProjectCreationDrawer` — one motion vocabulary across the product.

### Tests + verification

876 → 906 (+30 net) + 21 skipped + 10 todo (937 total).
- 12 compose-helper tests (`compose.test.ts`): activity-row composition shape, conversation grouping, source count summing across runs, agent-name dedup, sort by recency, limit cap, fallback kickers, standalone-run row support.
- 6 utils tests (`utils.test.ts`): `composeDescription` edge cases (whitespace, empty inputs, paragraph break) + `formatTimeAgo` time-bucket boundaries (60-min flip, day boundary, year boundary, invalid input).
- 3 `getRunsByProject` workflow module tests (scoped-by-user, scoped-by-project, limit clamping).
- All 876 prior tests still green. Typecheck clean. `next build` succeeds.

### What stays out of scope

- Project settings page (rename, edit name, archive, delete) → Sprint 3.1 (1-2 day follow-up; drawer reuse pattern).
- Project-level workspace panel content → Sprint 3.5 (only if testers flag).
- Project archiving / soft-delete, drag-to-reorder, cross-project search.
- Per-project agent customization (covered architecturally by silent-injection invariant).
- Mobile layout for project homepage (desktop-only baseline; chat is responsive elsewhere).
- Project-scoped onboarding interview rewrite (Piece 7, conditional parallel-track).

### Plan + commit references

- Plan: `~/.claude/plans/sorry-continue-i-put-lazy-diffie.md`.
- PR #37 (`feat/project-as-homepage` → `main`). Single squash commit at merge.
