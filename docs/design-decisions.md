# Trellis — Design Decisions Log

All architecture decisions, trade-offs, and "why we did it this way" notes. Organized by tag.

**Legend:**
- ⭐ = Live invariant (actively enforced; summary also lives in CLAUDE.md)
- (Phase/Sprint X) = When the decision was made
- *superseded by …* = Historical context; current approach is elsewhere

**Tags:** [routing] · [memory] · [auth] · [ui/workspace] · [cost] · [tools] · [streaming] · [prompts] · [database] · [interview] · [sessions] · [projects] · [modules] · [workflow] · [hitl] · [testing]

---

## [routing]

- ⭐ **Merged `team_lead_decision` call** (Phase 11) — ONE Haiku call produces `{ route, briefs, kickoffMessage, title, missingRole }` with full context (PCP + memory + workspace summary + roster with triggers + archetype reference). Replaced the 3-Haiku chain (router → pre-check → decomposition) which had asymmetric context at each step. `assembleTeamLeadDecision` + `parseTeamLeadDecision` in `prompt-assembler.ts`; `teamLeadDecision()` helper in `orchestrator/index.ts`. `router.ts` + the pre-check block in `handleDirect` deleted entirely.
- ⭐ **`TRELLIS_ROUTING_MODEL` env var for model swap** (Phase 11) — `TEAM_LEAD_DECISION_MODEL = process.env.TRELLIS_ROUTING_MODEL ?? "claude-haiku-4-5-20251001"`. Swap to Sonnet with one env var if Haiku stumbles. Cold-start logs the active model.
- ⭐ **`RoutingContext` bundle replaces multi-parameter threading** (Phase 11) — One interface (in `orchestrator/types.ts`) built once at top of `handleMessage` containing message, history, PCP sections, `priorWorkByAgent`, workspace handoff/summary blocks, `workspaceContext`, `lastAgentId`, `executionMode`, and a just-in-time `getAgentMemoryBlock` closure. Threaded into `handleDirect`, `handleSingleAgent`, `handleTeam`. Eliminates 12+ positional params and makes it structurally impossible for one decision point to see different context than another.
- ⭐ **`handleSingleAgent` silent fallback killed** (Phase 11) — Previously `team.agents.find(...) ?? specialists[0]` silently routed invalid agentIds to whichever specialist was first (Riley on the default Content Team — root cause of "make the blog less AI-sounding" going to the Researcher). Now invalid agentId → warning log + degrades to `handleDirect`. New `dispatchSource` parameter (`"router" | "precheck" | "team-downgrade"`) logged for diagnosis.
- ⭐ **Intent routing uses an LLM, not rules** (Phase 4) — Haiku classifier (now merged into `team_lead_decision`). Kyle: "Product must feel universal, not keyword-dependent."
- ⭐ **Task-type routing, not just topic** (Phase 6b) — Router matches what the user ASKS TO DO (write, research, code), not just domain. Structural guard requires 2+ specialists for "team" intent.
- ⭐ **`missingRole` is required** (Phase 9a) — The `classify_intent` tool's `missingRole` field is required (not optional) with `"none"` as the explicit no-gap value. Haiku must decide on every call. `"none"` filtered to `undefined` downstream.
- ⭐ **Centralized gap detection via `missingRole`** (Phase 7c) — When no specialist matches, the router outputs what archetype WOULD handle it. Orchestrator emits a code-level `gap_suggestion` event rendered as a persistent "Add a [Archetype] to your team" card. Replaced 5 scattered prompt-level gap detection attempts.
- ⭐ **Structural guards for 0-specialist teams** (Phase 9a) — No early-return optimization (it killed gap detection). `single_agent` with 0 specialists → overridden to `direct` (preserving missingRole). `team` guard also preserves missingRole on downgrade.
- ⭐ **Partial gap detection on `single_agent`/`team`** (Phase 9a) — If a user asks for research AND writing but only a Researcher exists, route to Researcher and set `missingRole="writer"`.
- ⭐ **Failed-dispatch gap inference** (Phase 9a) — When pre-check tried to dispatch to a non-existent specialist, infer gap from the name (e.g., "researcher" → missingRole="researcher"). Safety net for router misses.
- ⭐ **Single-agent kickoff message** (Phase 9a) — `handleSingleAgent` streams the team lead's decomposition kickoff before specialist starts. Users see "here's what I'm going to do" same as team path.
- ⭐ **Review step has full context** (Phase 7) — Review gets full conversation history + all PCP sections — same context as direct answers and synthesis. No third-person "the user" language.
- ⭐ **Review compares against task briefs** (Phase 8c) — `assembleReviewHandoff` accepts optional `briefs`. When present, each specialist's output paired with Task/Focus/Boundaries. Raw user message included as "Original User Request" for context.
- ⭐ **Review checks full request coverage** (Phase 9a) — Criterion #5 checks whether specialist output covers the FULL scope. If only part was addressed, team lead notes what's still needed.
- ⭐ **Review status is silent** (Phase 8b) — No "is reviewing..." status before the review call. Prevents ghost status when review leads to approve with no team lead response.
- ⭐ **Router decision logging** (Phase 9a) — Orchestrator logs `[orchestrator] team_lead_decision: model=… latencyMs=… route=… briefs=… missingRole=…` after every call.
- **Team Lead review + synthesis** (Phase 6b) — Every specialist workflow ends with team lead review (approve/revise/ask_user). Specialist bubbles stay visible (collapsible). Team lead bubble is non-collapsible final word.
- **Task decomposition via Haiku** (Phase 8c) — *Merged into `team_lead_decision` in Phase 11.* Previously: separate Haiku call after routing produced `TaskBrief[]` via a forced `decompose_task` tool call. Each brief: task, focus, avoidance, optional relevantContext, optional downstreamNote. maxTokens=1024 (512 was too low).
- **Team lead dispatch override (pre-check)** (Phase 7) — *Removed in Phase 11.* Originally a second Haiku call that let team lead override the router for contextual follow-ups. Added ~300-500ms per direct message. Merged into `team_lead_decision`.
- **Router prompt as decision tree** (Phase 9a) — *Router deleted Phase 11.* Prompt was restructured from intent-first to CONVERSATION-vs-TASK. Archetype Reference section mapped task keywords to archetypes.
- **Pre-check uses Haiku** (Phase 7c) — *Pre-check removed Phase 11.* Pre-check classification was moved from Sonnet to Haiku. Saved ~$0.009 and ~300ms per direct message.
- **Pre-check skipped for 0-specialist teams** (Phase 9a) — *Pre-check removed Phase 11.* Skipped when no specialists existed. Saved 600-900ms for new users.
- **Archetype descriptions duplicated between routing prompt and archetypes.ts — open** (WDK Stage 3 preview, 2026-04-21) — `archetypes.ts` has rich `description` + `workPattern` + `behavioralProtocol` fields per archetype, used for agent system prompts + interview flows. The routing prompt (`## Archetype Reference` block in `assembleTeamLeadDecision`) hardcodes its own independent mini-list. No compile-time link — if archetypes.ts evolves, the routing list silently drifts. Surface bug that revealed the duplication: team lead picked `engineer` for "build me a financial forecast model with Monte Carlo simulations" because the routing mini-list's engineer entry said "build, create, code, implement..." and the analyst entry lacked modeling/forecasting vocabulary. Stage 3 refreshes all six routing-list lines to consistent depth but doesn't fix the duplication. Candidate future fix: add a `routingDescription` (or `taskTypeHints`) field to each archetype in `archetypes.ts`, have `assembleTeamLeadDecision` generate the reference block from it. One source of truth, no drift. Small refactor (~30 min), good candidate for the next routing-focused sprint or a small polish commit.

---

## [memory]

- ⭐ **Memory detection inline, not end-of-session** (Phase 7) — Users don't reliably end sessions. Context is freshest during conversation. Piggybacks on existing orchestrator review call.
- ⭐ **Personal Context Profile (PCP)** (Phase 7) — 7 original sections + 7 Sprint 2 additions (identity, communication_style, goals_and_priorities, preferences_and_constraints, current_projects, domain_knowledge, decision_log, operating_rhythms, dependencies, friction_points, quality_standards, delegation_boundaries, mental_models, tools_and_systems). Stored in `context_sections` table.
- ⭐ **Voyage AI for embeddings** (Phase 7) — `voyage-3-large` model, 1024 dimensions. Embedding module is adapter-ready for swapping providers.
- ⭐ **Hybrid memory retrieval (RRF)** (Phase 7) — 70% semantic + 30% keyword via Reciprocal Rank Fusion. SQL function `hybrid_memory_search` in Supabase. Multi-factor scoring: relevance, recency, confidence, frequency.
- ⭐ **Archetype-aware memory type prioritization** (Phase 8a) — Each archetype gets a filtered subset. Researcher: `[knowledge, lesson]`; Writer: `[lesson, habit]`; Analyst: `[knowledge, decision]`; Strategist: `[decision, knowledge, lesson]`; Engineer: `[knowledge, lesson, decision]`; Reviewer: `[lesson, habit]`; Team Lead: `[habit, decision, lesson]`. Priority map in `src/lib/orchestrator/memory-selector.ts`.
- ⭐ **Hard token budget on memory injection** (Phase 8a) — 800-token ceiling (`MEMORY_TOKEN_BUDGET` in `memory-selector.ts`) using ~4 chars/token heuristic. Lessons first (highest LLM recall position). Low-confidence capped at 5 and placed last. Budget is a parameter for test overrides.
- ⭐ **Parallel embed + just-in-time per-agent retrieval** (Phase 8a) — Query embedding starts in parallel with Haiku routing. Each agent fetches its filtered memories via `getAgentMemoryBlock` closure immediately before execution — not bulk-fetched at request start.
- ⭐ **Soft memory scoping by project** (Phase 9b) — `hybrid_memory_search` v2 adds `p_project_id`. Current project memories get +0.3 RRF boost. Cross-project still accessible. "Scoped by default, global when needed."
- ⭐ **PCP extraction inline during interview** (Sprint 2) — `extract_data` tool includes a `contextSection` field. When Sonnet identifies PCP-worthy learning, it populates the section inline during conversation. `PcpLearningIndicator` shows what was populated.

---

## [auth]

- ⭐ **Supabase Auth via `@supabase/ssr`** (Phase 9a) — Two Supabase clients coexist: auth client (anon key + cookies) and DB client (service role key). `userModule.ensureUserByAuthId(authId)` bridges auth identity → app identity. `users.auth_id` column links to `auth.users.id`.
- ⭐ **Cookie-based auth replaces anonymous ID headers** (Phase 9a) — All API routes use `getAuthenticatedUser()` from `src/lib/supabase/get-user.ts`. Cookies sent automatically with `fetch()` (same-origin) and `sendBeacon()`. No RLS — app-level authorization via service role key (sufficient for small beta).
- ⭐ **Next.js middleware for route protection** (Phase 9a) — `src/middleware.ts` refreshes auth tokens, redirects unauthenticated users to `/login`. Public: `/`, `/login`, `/auth/callback`, `/api/cron/*`.
- ⭐ **Email confirmation required** (Phase 9a) — Beta testers must confirm email. `/auth/callback` handles confirmation links. Login page shows "Check your email" after signup.
- **Google OAuth deferred** (Phase 9a) — Login page + callback designed to support it. Waiting on GCP credentials.

---

## [ui/workspace]

- ⭐ **Collapsible sidebar replaces per-page headers** (Phase 9b) — 220px expanded, 56px collapsed icon rail. Both views always mounted in DOM (CSS `display:none`) so components keep fetched data. `ConversationSwitcher.tsx` retired.
- ⭐ **Zustand for workspace state** (Phase 9b) — `workspace-store.ts` tracks `activeProjectId`, `defaultProjectId`, `sidebarExpanded`, `sidebarSections`. Persisted to localStorage. First Zustand store in the project.
- ⭐ **Interview stays full-screen** (Phase 9b) — Sidebar hides on `/interview`. Full-screen 60/40 split preserved.
- ⭐ **Sonner for toast notifications** (Phase 9c) — Styled with Greenhouse Minimal tokens. Success (sage), error (terracotta), info (forest green).
- ⭐ **Error boundaries per route** (Phase 9c) — `error.tsx` in chat, team, interview, settings. Friendly Greenhouse design with leaf emoji, "Try again" button.
- ⭐ **Three-column layout with CSS transitions** (Phase 10a.1) — Workspace panel uses same CSS pattern as sidebar (transition-all + inline width + CSS variable durations). Framer Motion reserved for content animations.
- ⭐ **Resizable workspace panel via pointer events** (Phase 10a.1) — Drag handle uses `onPointerDown` + document-level listeners. CSS transition disabled during drag, re-enabled on release. Width clamped 280-900px, persisted in `panel-store`. No drag library needed.
- ⭐ **`panel-store` for workspace panel state** (Phase 10a.1) — Second Zustand store. Separate from `workspace-store` because panel state is independent of project/sidebar state.
- ⭐ **Project name in panel header via workspace store** (Phase 10a.1) — `activeProjectName` set by ProjectSwitcher on load and project switch. WorkspacePanel reads it directly — no extra API call.
- ⭐ **Panel only on `/chat` route** (Phase 10a.1) — SidebarLayout conditionally renders based on pathname. Team/interview pages don't get the panel.
- ⭐ **ChatPanel reads `activeProjectId` from store at send time** (57f6b50) — `handleSend` reads `useWorkspaceStore.getState().activeProjectId` inside POST body. The `projectId` prop was dropped. Structurally prevents the stale-closure routing bug.
- ⭐ **Skeleton-first workspace UX** (Phase 11) — `workspace_open` SSE event yielded FIRST in `handleMessage`, before any routing work. ChatPanel calls `openSkeletonRun({ userMessage })`, flips `skeletonMode=true`, opens panel. `TaskPanel` checks `skeletonMode` first and renders `<TaskPanelSkeleton />`. On `decomposition`, `exitSkeletonIntoRealRun(runId)` flips atomically in one React commit. On `workspace_close`, `closeSkeletonGracefully()`. `skeletonMode` NOT in `partialize` — refresh never rehydrates into skeleton limbo.
- ⭐ **`handleDirect` emits `workspace_close` at completion** (Sprint 2) — Covers: `handleDirect` reached as fallback from `handleSingleAgent` (invalid agentId path) where prior `workspace_open` fired; panel hygiene when user had panel open from a prior run. Client handler is idempotent.
- ⭐ **Settings page** (Sprint 2) — `/settings` exposes account reset (full data wipe via `user.resetAccount`) + guided onboarding replay. `ConfirmationDialog` handles destructive actions with Greenhouse styling.
- ⭐ **Tailwind v4 plugin syntax** (Phase 7b) — Use `@plugin "@tailwindcss/typography"` in globals.css, NOT `@import` (which resolves as a CSS file, not a plugin).
- ⭐ **Frontend passes `includeUnassigned` flag** (Phase 9b) — Instead of server looking up default project on every request, frontend knows which is default and passes `includeUnassigned=true` only for General.
- **No adapter directory** (Phase 4) — Next.js API routes ARE the adapter layer.
- **No React Flow yet** (Phase 1) — Flexbox lineup sufficient until genuine graph editing is needed. **Revisit when Sprint BM-Graph is greenlit** (post-Phase 11 roadmap): the Live Task Web UI IS genuine graph editing, so the deferral condition fires IF AND WHEN BM-Graph meets its engagement-or-marketing gating criteria (see `docs/roadmap-post-phase11.md`). Sprint BM-Core does NOT use React Flow — it inline-edits within the existing workspace panel. Original deferral stands until BM-Graph is greenlit.
- **Visible agent output** (Phase 4) — Each agent's output gets its own chat bubble. Execution Theater later enhances this.
- **Single team lead** (Phase 6b) — Users interact with ONE team lead. No multi-lead UI. "One relationship = simple" (Kyle's product instinct).
- **Trading card system** (Phase 6) — 6 archetypes (Strategist, Engineer, Researcher, Communicator, Analyst, Creative). Cards persist to Supabase.

---

## [cost]

- ⭐ **Automatic Haiku fallback on API overload** (Phase 9a) — When Sonnet returns 529/overloaded, agent-execution retries twice with primary (2s, 4s delays), then falls back to Haiku. Applies to both `streamAgent` and `executeAgent`. Fallback logged: `[agent-exec] Succeeded with fallback model...`.
- ⭐ **Quality over cost for research** (Phase 7c) — Kyle prioritizes research quality over token savings. Loosened limits acceptable. Budget enforcement needed before scaling but not before prototype testing.
- ⭐ **Pipeline brief closing replaces full synthesis** (Phase 8b) — For approved Researcher→Writer pipelines, team lead streams 1-2 sentence closing instead of re-streaming specialist output. Saves ~95% of synthesis cost ($0.01-0.02 vs $0.25-0.35). Full synthesis still runs for: parallel multi-agent tasks, revise verdicts, ask_user verdicts.
- ⭐ **Team Lead brief closing via `assembleSynthesisHandoff(briefMode=true)`** (57f6b50) — Previously inline divergent prompt said "specialist output is visible in chat bubbles above" (false since Sprint 2) and was invoked with zero context, causing "I don't see any specialist work" hallucinations. Rewired through existing synthesis handoff with `briefMode` flag tightening length cap to 1-2 sentences. Synthesis prompt also got "NEVER say things like 'I don't see any specialist work'" guardrail as belt-and-suspenders.

---

## [tools]

- ⭐ **Anthropic server tools require `allowed_callers: ["direct"]`** (Phase 7b) — Sonnet 4 doesn't support programmatic calling (the default). MUST be cast to `Anthropic.Messages.ToolUnion` (not `Anthropic.Tool`). `code_execution_20260120` removed for the same reason.
- ⭐ **Exa neural search** (Phase 7b) — Researcher archetype only. `exa-js` SDK, server-side. All other archetypes get Anthropic web search only. Gracefully degrades if `EXA_API_KEY` is missing.
- ⭐ **Task families** (Phase 7b) — Specialist interviews branch by archetype → specialization (Researcher → competitor/academic/market). `task_family` stored on `agents` table. Tool config computed at runtime from archetype + task family — NOT stored during interview (preserves Layer 2 isolation). `tools/index.ts` imports from `agent-management/task-families.ts` — approved exception since task-families.ts is pure data.
- ⭐ **Empty `toolConfig` fallback** (Phase 7c) — If `tool_config` in DB is `{}` (empty JSON, not null), `resolveTools()` falls through to archetype defaults instead of treating all flags as false. Was a critical bug that caused agents to get 0 tools.
- ⭐ **Synthesis has no search tools** (Phase 7c) — Synthesis presents specialist work — it does NOT research. Giving it web_search caused team lead to second-guess specialists.
- ⭐ **Exa 30-second timeout** (Phase 8c) — `exa.search()` wrapped in `Promise.race` with 30s timeout. Prevents Exa hangs from stalling agent pipeline.

---

## [streaming]

- ⭐ **Streaming always renders Markdown** (Phase 7b) — Removed raw-text-during-streaming optimization. 80ms throttle limits re-renders to ~12/sec — Markdown parses in <1ms. Fade-in CSS animation (opacity 0.4→1) replaces visual "blink". Blinking cursor during stream via `isStreaming` flag.
- ⭐ **`runId` envelope on every streaming SSE event** (Phase 11) — Required `runId?: string` on `agent_start`, `text`, `agent_text`, `agent_done`, `tool_activity`, `source_url`, `task_status`, `decomposition`. Panel store `SpecialistTab` rekeyed by composite `(runId, agentId)` — tabs from multiple runs coexist; UI filters by `activeRunId`. `hydrateFromRun` MERGES tabs instead of REPLACING — fixes tab-switch corruption bug where clicking a different run pill mid-stream wiped streaming tabs.
- ⭐ **`isTransientError` helper + broadened retry predicate** (57f6b50) — Matches overloaded (`overloaded_error`, 529), rate limits (429, `rate_limit_error`), HTTP 5xx, network failures (ECONNRESET, ETIMEDOUT, EAI_AGAIN, socket hang up, fetch failed, aborted). Used by both `executeAgent` and `streamAgent`. 25 unit tests in `__tests__/is-transient-error.test.ts`.
- ⭐ **Mid-stream retry gated on `yieldedText`, not `yieldedContent`** (57f6b50) — Distinguishes text chunks (dangerous to duplicate) from non-text yields (`server_tool_start`, `tool_call`, `source_url`, `truncated` — handled idempotently). Only `yieldedText` blocks retries. When Anthropic overloads mid-stream AFTER model invoked `web_search` but before text, retry/fallback still fires.
- ⭐ **Degraded-graceful exit on text-committed mid-stream errors** (57f6b50) — When `isTransientError(err) && yieldedText`, catch block yields `{ type: "truncated" }` and returns cleanly instead of hard-throwing. Caller's existing truncated-handling path preserves partial content. Prevents entire dispatch from dying when Anthropic fails mid-stream.

---

## [prompts]

- ⭐ **Tool use via Anthropic SDK** (Phase 7) — Router, review, interview all use structured tool calls (not JSON-in-text parsing). Agent execution supports multi-turn tool loops (max 10 continuations).
- ⭐ **Archetype behavioral protocols** (Phase 7c) — Each archetype has a `behavioralProtocol` string injected at runtime via `compileSystemPrompt()`. NOT stored in DB — existing agents get it immediately, updates apply instantly. Researcher protocol (~400 words): tool-use mandate, verify-before-elaborating, source citation, iterative search, error recovery, confidence calibration. Others get ~200 words.
- ⭐ **Trellis platform awareness for all agents** (Phase 8b) — All agents get brief `## Platform Context` section via `compileSystemPrompt()` (~45 tokens). Prevents agents from searching web and finding Microsoft's unrelated Trellis project. Conditional: agents only explain Trellis if user asks.
- ⭐ **No "training data" in user-facing text** (Phase 8b) — Interview prompts and agent descriptions never mention "training data" or cutoffs. Users expect web access as baseline. Differentiator is Exa's semantic search. Internal behavioral protocols (archetypes.ts) may still reference for methodology guidance.
- ⭐ **"No promises" guardrail** (Phase 8c) — Team lead base prompt (`buildBaseDirectPrompt` in content-team.ts) prohibits promising to restart, re-dispatch, or re-run specialist work. The team lead generates text — it cannot control execution. Users told to ask again if work needs correction.
- ⭐ **Team lead asks clarifying questions** (Phase 9a) — Base prompt includes "When to ask for context" section. Open-ended or multi-directional requests get 1-2 focused clarifying questions instead of jumping in.
- ⭐ **Voice rules consolidated in `src/lib/voice-block.ts`** (Voice Block ship, 2026-04-19) — Single source of truth for tone/voice: greeting rule (uses `display_name` when set), PCP `communication_style` calibration (falls back to "warm, direct, concise"), explicit anti-AI-ish rules (no "I'd be happy to" openers, no meta-narration, no fluffy hedging, no emoji unless user used them, no AI em-dash tics), identity-question anti-enumeration guidance ("don't do parallel structure: 'You're X. You prefer Y.' That's the AI profile-dump pattern"), warmth-from-substance framing. Six injection sites: `compileSystemPrompt` (opt-in via `displayName` third param), `assembleDirectHandoff`, `assembleReviewHandoff`, `assembleSynthesisHandoff`, `buildTeamLeadInterviewPrompt`, `buildInterviewSystemPrompt`. Specialist dispatch + revision intentionally bypass — deliverable production, not chat.
- ⭐ **`displayName` threads via `HandleMessageOptions` → `RoutingContext` → assemblers** (Voice Block ship) — Orchestrator + agent-management do NOT import the user module. API routes (chat, interview) fetch `userModule.getDisplayName(user.id)` and pass it through options. Layer 2 isolation preserved.
- ⭐ **Voice block moved to `src/lib/voice-block.ts` (top-level utility)** (Voice Block ship) — Started in `src/lib/orchestrator/voice-block.ts`; moved to `src/lib/` so both `orchestrator` (Layer 1) and `agent-management` (Layer 2) can import cleanly without cross-Layer-2 coupling. Pure string utility; only types-only import from `context-profile/types` (already-accepted pattern).
- ⭐ **Specialists do not ask the user directly** (Voice Block ship) — Protocol language in `archetypes.ts` for Researcher (Verify Before Elaborating), Writer (Audience First), and Engineer (State Environment Assumptions) rewritten to match reality: specialists state assumptions in output, team lead confirms with the user via review/ask_user. Previous wording ("ask if unsure") was architecturally impossible since specialists only receive team-lead-generated briefs, never raw user messages.
- **System prompts template-based** (Phase 4) — Template interpolation for MVP, LLM-generated prompts later.
- **Pipeline closing uses synthetic message** (Phase 8c) — *Superseded by Phase 11 merged call and 57f6b50 brief closing rewire.* Previously passed synthetic "The specialists have finished their work." to prevent re-decomposition during closing.
- **Scattered voice/tone rules in `content-team.ts` + `interview-prompt.ts`** (Phase 6b–Sprint 2) — *Superseded by voice-block.ts consolidation (2026-04-19).* The `buildBaseDirectPrompt` "## How to communicate" section and interview prompts' "## Your Personality" blocks previously held tone language. All moved to voice-block.ts as one source of truth.
- **Revision feedback has no structured intent — open** (WDK Stage 3 preview, 2026-04-21) — `REVIEW_TOOL.feedback` is a free-text string. The specialist has to infer whether it means extend / fix / rewrite from prose. Stage 3 prompt fix in `assembleRevisionHandoff` adds ADD/FIX/REWRITE mode language so Haiku classifies correctly, but the underlying asymmetry is real: initial dispatch has structured briefs (`task` / `focus` / `avoidance`), while revision has an unstructured text blob. Candidate future fix: add `reviewIntent: "extend" | "fix" | "rewrite"` to the `submit_review` tool schema; `assembleRevisionHandoff` branches on it. Belongs to Sprint BM-Core where review-then-edit UX is already in scope. Surface bug: Riley restructured "extend" feedback as a full rewrite on preview (macbook research extension).
- **Specialists can't identify message speakers — partial fix 2026-04-21, open generally** (WDK Stage 3 preview) — Specialists see a sequence of `user`-role messages and can't tell which came from the end user vs. the team lead vs. earlier self. Stage 3 adds an explicit header ("Internal Feedback from the Team Lead — NOT from the user") for the revision path only, which stopped the "You're absolutely right, I made a major error" acknowledgment preface. The same ambiguity exists everywhere specialists receive context. Candidate future fix: tag all message sources in specialist context blocks ("USER REQUEST:", "TEAM LEAD BRIEF:", "PRIOR OUTPUT FROM YOU:") as a general principle. Low cost, high clarity. Could land in any future prompt-polish pass.
- **Review step's scope is implicitly open-ended — open** (WDK Stage 3 preview, 2026-04-21) — `assembleReviewHandoff` lists 5 positive evaluation criteria (answer, completeness, length, short follow-ups, full scope) but never states what's OUT of scope. Haiku will find *something* to evaluate when handed output without a hard scope boundary — in this case, fact-checking product names it hadn't heard of ("MacBook Neo doesn't exist"), triggering a revision that regressed correct content to outdated info. Stage 3 patches the fact-check case specifically with a CRITICAL do-not-fact-check paragraph. Candidate future fix: reframe review around three closed questions — (a) did all briefs get addressed, (b) is anything outside the specialist's lane, (c) does anything need user input before we continue — instead of the current open "evaluate the output" framing. Ties to Sprint BM-Core's review-then-edit design.
- **Internal plumbing leaks into user surface — ongoing pattern** (WDK Stage 3 preview, 2026-04-21) — Two separate bugs surfaced in one preview session had the same root shape: moments where backend internals become visible to non-developer users. (1) specialist revisions acknowledging review feedback conversationally ("You're absolutely right, I made a major error"); (2) Stage 3 failure copy mentioning `.env.local` in user-facing error messages. Different code paths, same trust cost — a user who sees internal language loses confidence in the product. Candidate framing for any future UX pass: audit every string that could reach a chat surface for "would a non-developer understand this as a human teammate speaking?". Specific open instance: failure error copy in `handleFailureStep`.

---

## [database]

- ⭐ **Supabase PostgreSQL via `@supabase/supabase-js`** (Phase 5) — Switched from Drizzle ORM due to connection issues. `schema.sql` kept as reference.
- ⭐ **Update CHECK constraints alongside new enum values** (Sprint 2 lesson) — PostgreSQL CHECK constraints that whitelist specific values must be widened in the SAME migration that introduces a new value. Migration `20260416_008` added `gap_archetype` + `awaiting_gap` status in app code but left the `workflow_runs_status_check` whitelist from `20260413_001` untouched. Every `createRun` with the new status failed silently for 5 rounds of debugging because `handleGapBlock`'s try/catch swallowed the violation. Fix: `20260418_001` drops and re-adds constraint with full current set. **Always grep for `CHECK.*IN.*(<column>)` before adding a new enum value to an existing TEXT column.**
- ⭐ **Migration filenames use 15-digit unique numeric prefixes** (Voice Block ship, 2026-04-19) — `YYYYMMDD0000NNN_name.sql` (e.g., `202604160000007_users_display_name.sql`). Renamed all 19 existing files from the old `YYYYMMDD_NNN_name.sql` format because Supabase CLI was collapsing shared date prefixes into one per-date version bucket — six `20260404_*` files all got tracked as one version. Individual tracking via unique prefix is required for reliable `supabase db push` and migration history management.
- ⭐ **Supabase auto-migration on push to main** (Voice Block ship, 2026-04-19) — `.github/workflows/db-migrate.yml` runs `supabase db push` whenever `supabase/migrations/**` changes on main. Three GitHub secrets (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID`). Path-filtered so non-migration commits don't waste CI minutes. Manual trigger via `workflow_dispatch`. Runs BEFORE Vercel deploys, so schema's ready when new code boots.
- ⭐ **Migrations must be idempotent** (Voice Block ship) — `ADD COLUMN IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT`, `ON CONFLICT ... DO NOTHING`. Re-runs in staging/dev and CI retries mustn't hard-fail. Older migrations (pre-Voice-Block) didn't all follow this and had to be worked around via `migration repair`.
- ⭐ **`supabase/.temp/` is gitignored** (Voice Block ship) — Link-state cache contains the pooler URL with embedded DB password. Added to `.gitignore`.
- ⭐ **`NOTIFY pgrst, 'reload schema'` fixes stale PostgREST cache** (Voice Block ship) — When a migration adds a column and the API still returns "Could not find column X in the schema cache," PostgREST's cache is stale, not the column missing. Append `NOTIFY pgrst, 'reload schema';` to the migration (or run it out-of-band) and the cache refreshes within seconds.
- ⭐ **Supabase CLI link uses access token, not DB password** (Voice Block ship) — Once logged in via `supabase login`, the CLI pulls DB credentials via the Supabase management API. Password reset in the dashboard auto-propagates on the next `supabase link` call. Local cache lives in `supabase/.temp/pooler-url`.

---

## [interview]

- ⭐ **Interview architecture** (Phase 6) — One LLM in two modes: conversational phase then prompt-generation phase. Structured extraction via `[EXTRACT: {...}]` markers. Dedicated `/interview` page with split-panel layout.
- ⭐ **User context capture** (Phase 6) — Interview extracts user-level context alongside agent data. Stored in `users.user_context` jsonb. Feeds memory system.
- ⭐ **Agent = Skill** (Phase 6b) — Each agent IS a skill. No sub-skills layer. Structured fields (trigger_phrases, steps, output_example, gotchas) live on `agents` table. `system_prompt` compiled from structured fields.
- ⭐ **DB-driven agent introductions** (Phase 7) — `introduced` boolean on agents table. Team lead auto-introduces un-introduced agents on chat load. Immune to URL params, browser history, React Strict Mode.
- ⭐ **Team lead self-introduction** (Phase 7b) — On first `/chat` load after creation, team lead introduces itself via `[SYSTEM:` message (prioritized over specialist intro). `introduced` flag controls this.
- ⭐ **Agent introductions include identity** (Phase 7c) — `[SYSTEM:` intro message for new specialists includes actual name, role, domain, personality summary — preventing team lead hallucination of wrong identity.
- ⭐ **Adaptive interview + per-archetype discovery modules** (Sprint 2) — `interview-modules.ts` holds pure-data discovery guidance per archetype (Researcher: sources + verification habits; Writer: voice + audience; Analyst: data sources + output format; Strategist: decision cadence + frameworks). `buildInterviewSystemPrompt` merges relevant module's topics at runtime. Keeps prompt short AND interview deep.
- ⭐ **Archetype case-normalization at every boundary** (Sprint 2) — Sonnet's `extract_data` tool call is INSTRUCTED (not enforced) to use lowercase IDs. If it title-cases "Writer", downstream features (memory-type selector, tool resolution, pipeline detection, findPendingGapRuns) silently degrade. Fix: `finalizeInterview` lowercases + validates against `ARCHETYPES` enum before insert (throws on invalid). `workflow.createRun` + `findPendingGapRuns` + `handleGapBlock` all normalize at their boundary. `capitalizeFirst` hardened to lowercase input first.
- **Interview client separate** (Phase 6) — Interview has its own Anthropic client. Do not consolidate into agent-execution.

---

## [sessions]

- ⭐ **Session system (agentic durability)** (Phase 7) — Server-side sessions. 2hr timeout. `touchSession`, `logTokens`, `addContext`, `getContext`, `setNavigationState`, `setCrashState`, `resumeSession`, `endSession`. Foundation for memory extraction, Execution Theater, token budgets.
- **Pre-check telemetry via session counters** (Phase 8a) — *Pre-check removed Phase 11, telemetry obsolete.* Two integer columns (`precheck_confirmed`, `precheck_overridden`) added via `20260407_001_precheck_telemetry.sql`. `increment_precheck_counter` SQL function atomically updated counters.

---

## [projects]

- ⭐ **Projects as topic-based grouping** (Phase 9b) — Projects group conversations and memories by topic/endeavor (consumer-oriented, not "client"). Team is shared across all projects. Default "General" project auto-created on first login. Conversations with null `project_id` (pre-9b) show under General via `includeUnassigned` flag.
- ⭐ **Silent project context injection** (Sprint 3 plan) — No project-scoped agents. Projects capture context via lightweight interview at creation. Each agent's prompt silently gets active project's `context_brief` injected at dispatch. One adaptive researcher per user — domain expertise from project context + memories, not identity.

---

## [workflow]

- ⭐ **Workflow persistence via `workflow_runs` table** (Phase 10 Sprint 2) — Every team/single-agent dispatch creates a `workflow_runs` row with user message, briefs, per-specialist outputs (jsonb), task statuses, review verdict. Loaded on conversation reload so workspace panel can rehydrate without re-running dispatch. `workflow` Layer 2 module owns all reads/writes. Orchestrator calls it via fire-and-forget to avoid blocking SSE stream.
- ⭐ **`messages.workflow_run_id` stamps specialist messages** (57f6b50) — Nullable FK to `workflow_runs(id)` ON DELETE SET NULL (migration `20260413_002`). Specialist `addMessage` calls pass `workflowRunId: runId ?? undefined`. Team-lead messages intentionally NOT stamped. Lets `MessageBubble.handlePillClick` fetch the exact run the clicked message belongs to. Legacy pre-migration messages fall through to "latest run" behavior.
- ⭐ **Per-run serialized workflow write queue** (57f6b50) — `wfSafe(runId, fn)` helper uses `Map<string, Promise<void>>` chain per run to serialize workflow module writes. Prevents read-modify-write races on `workflow_runs.specialist_outputs` jsonb when multiple writes (append/update/markDone/addToolActivity/addSourceUrl) fire concurrently — a race that was silently dropping specialists in multi-agent dispatches. ~30 call sites use `wfSafe(runId, () => workflow?.X({runId,...}))`.
- ⭐ **Bug 7 auto-resume via `awaiting_gap` workflow_runs + DB-backed fallback** (Sprint 2) — `handleGapBlock` persists stranded task as `workflow_runs` row (status=`'awaiting_gap'`, `gap_archetype` populated, `user_message` saved). Interview finalize queries `findPendingGapRuns({ userId, archetype })` and emits `resume_available` SSE. Interview builds `/chat?conversation=X&resume=<runId>`. ChatPanel's resume-read effect picks up param, persists to `sessionStorage`, shows `ResumeBanner` with 3-second countdown before POST-ing resume. User never re-types request. DB-backed fallback in `loadMessagesAndHydrateWorkflow` queries awaiting_gap runs with matching archetype → triggers ResumeBanner even if URL chain breaks. Functional `setResumeRunId((prev) => prev ?? resumable.id)` prevents double-firing.
- ⭐ **Resume-load defers finalize to after dispatch success** (Sprint 2) — Previously `handleMessage` finalized resumed gap run (`status: "abandoned"`) BEFORE the decision call. If Haiku threw in the next 500ms, `awaiting_gap` row was gone and original task was lost. Now captures `resumedGapRunId`, defers, and finalizes AFTER dispatch `yield*` completes in try block. Catch block preserves gap run so user can retry.
- **Normalized orchestration tables + dual-write** (WDK Stage 1) — Three tables replace the `workflow_runs.specialist_outputs` JSONB blob: `workflow_specialist_outputs` (UNIQUE on `run_id, agent_id, revision_index`), `workflow_tool_activities` (append-only, one row per tool call), `workflow_source_urls` (UNIQUE on `specialist_output_id, url` for dedup). Migrations `202604200000001_workflow_normalized_outputs.sql` + `202604200000002_workflow_runs_wdk_and_status.sql`. `src/lib/workflow/normalized.ts` exposes write methods (`createSpecialistOutput`, `appendToolActivity`, `appendSourceUrl`, `updateSpecialistContent`, `markSpecialistDone/Failed`). Existing JSONB-mutation methods dual-write — primary JSONB first, then normalized shadow via `.catch(warn)` so shadow failures don't break the primary path. Layer 2 isolation preserved. Status CHECK widened for `'failed'` and `'interrupted'` + `wdk_run_id` / `retry_of` / `failure_reason` columns added. Zero user-visible change at Stage 1 — data-model groundwork for Stages 2–4.
- **UI reads from normalized tables with unique-agent-id fallback** (WDK Stage 2) — `getSpecialistOutputsForRun` in `normalized.ts` joins the three Stage 1 tables into a `SpecialistOutput[]` identical to what JSONB-parse used to return (nested `toolActivities` + `sourceUrls`, optional fields conditionally spread, `failed` status mapped to `done` for UI compat). `hydrateRun` helper in `workflow/index.ts` wires `getRunById` / `getRunsByConversation` / `getLatestForConversation` through it. Fallback to JSONB triggers on **unique-agent-id shortfall**, not raw length comparison — the HITL revision path (`rerunSpecialist`) appends duplicate JSONB entries for the same agent while the normalized table upserts onto the same `(run, agent, revision)` row, so a length check would false-fire on every revised run. `[workflow.readFallback]` warning scope fires when normalized is missing an agent JSONB saw (catches silently-dropped Stage 1 shadow writes). Zero user-visible change; JSONB stays as read-only safety net until Stage 4 drops it.

---

## [hitl]

- ⭐ **Database-backed checkpoint polling** (Sprint 1) — Vercel serverless: SSE handler and checkpoint POST handler are different function invocations that don't share memory. Polling `workflow_runs.checkpoint` every 2s is the simplest reliable coordination. ~2s max perceived latency, fine for a pause where user spends 10-60s reading. "Check first, then sleep" loop order eliminates lead-in delays.
- ⭐ **3-minute checkpoint timeout** (Sprint 1) — Vercel's `maxDuration` is 300s. Sequential pipeline with two 5-minute checkpoints could exceed. 3 minutes gives headroom for two sequential checkpoints. `maxDuration=300` exported from chat route.
- ⭐ **`assembleRevisionHandoff` reused for user-initiated revisions** (Sprint 1) — Existing revision mechanism (team lead's review step) already builds the right envelope: original output + feedback + "revise your output" instruction. User-initiated revisions prefixed with "User feedback: ".
- ⭐ **Max 2 revision rounds per checkpoint** (Sprint 1) — After 2 revisions of the same specialist at the same checkpoint, auto-continue to prevent infinite loops. User can still give feedback on next message.
- ⭐ **`workflow_runs.checkpoint` jsonb column** (Sprint 1) — Single column holds active checkpoint (agentId, agentName, phase, stepIndex, totalSteps, createdAt, decision). `decision` null while waiting, populated when user responds. Overwritten on each new checkpoint. No index needed — reads always by primary key.
- ⭐ **`held` status now actively used** (Sprint 1) — Previously forward-declared but never written. Now set by `awaitCheckpoint` and cleared when decision arrives or timeout fires. `abandonStaleRunning` extended to clean up both `running` and `held` runs older than threshold.
- **User review of team-lead review feedback — deferred to Sprint BM-Core** (WDK Stage 3 preview, 2026-04-21) — Today when the team lead review step flags `verdict: "revise"`, the revision dispatch fires automatically without user input. Kyle raised whether the user should get a chance to review/approve/edit the review feedback first — surfaced after observing the review step hallucinate fact-checks and trigger a revision that regressed the output to outdated info. Real UX question, substantial addition (new checkpoint type + new UI surface), overlaps squarely with Sprint BM-Core's review-then-edit ownership. Logged and deferred, not planned for near-term sprints outside BM-Core.

---

## [modules]

- ⭐ **Modular monolith with strict Layer 2 isolation** (Phase 4) — Layer 2 modules NEVER import each other. Only orchestrator depends on modules. Composition root `src/lib/modules.ts` is single source of truth.
- ⭐ **Factory function pattern** (Phase 4) — Every module exports `createXModule(db: Database) → XModule`.
- ⭐ **Plain typed inputs and outputs** (Phase 4) — No `req`/`res`, no Next.js objects, no framework types in module interfaces.
- ⭐ **Side effects inside modules** (Phase 4) — DB writes, LLM calls, file I/O all inside the module, never in the caller.
- ⭐ **Silent catch logging** (Phase 8c) — All `.catch(() => {})` in orchestrator (~30 instances) replaced with `.catch(err => console.warn('[orchestrator]', err?.message ?? err))`. Non-blocking but visible during development.
- **Modules built incrementally** (Phase 4) — Started with 5, now 12 active.

---

## [testing]

- ⭐ **Vitest for unit tests** (Phase 4) — Across templates, prompt assembler, router, orchestrator, user, team, conversation, interview extraction, agent-management.
- ⭐ **Haiku validation corpus** (Phase 11) — 10-entry JSON at `src/lib/orchestrator/__tests__/routing-corpus.json`. Covers Riley-vs-Morgan canary, trigger-domain mismatch, confirm pattern, gap detection, workspace-pin direct-question. Vitest runner at `routing-corpus.test.ts` gated behind `ROUTING_CORPUS=true`. Passing bar: ≥9/10. Cost: ~$0.005 per Haiku run, ~$0.05 per Sonnet run. Failure path: swap to Sonnet via env var and re-run.
