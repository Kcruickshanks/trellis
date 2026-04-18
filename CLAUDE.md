# Trellis — Project Instructions

## About Kyle (the project owner)

Kyle is NOT a developer. He is a business intelligence professional with 12+ years in BI/analytics (Salesforce, Tableau, BigQuery) and a deep interest in AI. He has strong systems thinking and product instincts but does not write code.

**How to work with Kyle:**
- **Explain key development decisions in detail** — especially when there are trade-offs, alternatives, or implications Kyle should understand. Don't just make a choice silently; walk him through WHY.
- **When trade-offs are on the line** (performance vs. simplicity, cost vs. quality, build time vs. feature depth), present the options with clear pros/cons so Kyle can make informed decisions.
- **Use plain language for technical concepts.** Kyle understands architecture at a high level but doesn't need to see raw code to make decisions. Analogies and diagrams help.
- **Don't ask Kyle to debug code.** If something breaks, diagnose and fix it. Surface the problem and the fix, not the stack trace.
- **DO ask Kyle about product decisions.** He has strong opinions about UX, user experience, and what non-technical users need. His instincts on these are sharp.

## What is Trellis?

Trellis is a no-code platform where non-technical users build AI agent teams that collaborate. Users create named agent "teammates" via a conversational interview, assemble them into teams, and get better output than any single chat model — visible orchestration, shared memory, and agents that improve over time.

**Tagline:** "Grow your AI team."

**Target user:** Non-technical professionals (marketers, small business owners, consultants, creators) who want AI that does multi-step work, not just answers questions.

## Mission

Make multi-agent AI accessible to everyone. The architecture is the moat, but the user-facing promise is simplicity and quality. Don't sell "multi-agent" — sell better output, less back-and-forth, and a feeling of having your own AI team.

## Core Product Concepts

- **Teams**: Named groups of AI agents configured by the user
- **Agents**: AI specialists with personas, skills, and memories. Displayed as "trading cards"
- **Team Lead**: The orchestrator agent — visible, named, has a personality the user chose. Users always talk to their team lead. The team lead has its own trading card (always center of the lineup), earns XP, levels up, and has its own memory (learns user preferences for routing). Under the hood, the team lead's system prompt includes routing logic + the team roster + personality from the interview. The orchestrator module is the engine, but the user experiences their named team lead.
- **The Interview**: Conversational agent creation (not forms). Feels like hiring a teammate. The interview also extracts user-level context (industry, role, preferences) alongside agent data — this feeds the memory system and makes future interviews smarter.
- **Trading Cards**: Visual agent identity. Cards evolve as agents level up. (Note: Kyle dislikes the "Seedling → Growing → Flourishing → Master" metaphor — revisit naming during progression design. Use generic level numbers for now.)
- **Execution Theater**: Animated visualization showing agents working in real time — vine-like connection animations, active agent glow pulse, completion bloom, live stats (sources, step X/Y, time, confidence)
- **Lineup Builder**: Horizontal card layout for assembling teams. Zoom-in navigation for sub-agent hierarchies.
- **Memory**: Four types — Lessons (corrections), Knowledge (saved outputs), Habits (auto-detected patterns), Decisions (cross-chat facts). Memory detection is inline during conversations, not end-of-session.
- **Progression**: Agents earn XP (from tasks, lessons, knowledge, feedback) and level up. Cards visually evolve. Achievement badges for milestones.

## Architecture Philosophy

### Modular Monolith

The backend is a two-layer modular monolith:

**Layer 1 — Orchestrator**: The brain. Receives user input, resolves intent, coordinates module calls, manages workflows.

**Layer 2 — Feature Modules**: Independent modules with clean typed interfaces. Currently 12 active (agent-execution, agent-management, context-profile, conversation, db, embedding, memory, session, team, templates, tools, user). Planned: progression, realtime, workflow, analytics.

**Rules that MUST be followed:**
1. **Layer 2 modules NEVER import each other.** Only the orchestrator depends on modules.
2. **Every module function takes plain typed inputs and returns plain typed outputs.** No `req`/`res`, no Next.js objects, no framework types in module interfaces.
3. **Side effects happen INSIDE modules.** DB writes, LLM calls, file I/O — all inside the module, never in the caller.
4. **The composition root (`src/lib/modules.ts`) is the single source of truth** for how modules are wired together.
5. **Modules are designed to be callable from anywhere.** The Next.js adapter is just one entry point. A future CLI, Slack bot, or webhook adapter should require ZERO module changes.

### Why This Matters

- Modules can be swapped, upgraded, or extracted to microservices without touching other modules
- Adding a new adapter (CLI, Slack, etc.) means creating one new file — no module changes
- Any developer can read `modules.ts` and understand the entire system in 30 seconds

## Design System: "Greenhouse Minimal"

A fusion of organic warmth, restrained elegance, and energetic trading card design.

### Principles
- **The app frame is calm.** Warm cream backgrounds, subtle linen texture, generous whitespace, Fraunces serif headings, DM Sans body text.
- **Trading cards are the pops of color.** Each agent archetype has a bold color (teal, coral, violet, emerald, etc.) that only appears on cards.
- **Animations are smooth and organic, never bouncy.** Things ease in naturally like growth. The ONE exception: card reveals (3D flip) and level-up celebrations (confetti) get more energy.
- **The "Canva Illusion"**: users should feel like they're building something incredibly technical while the interaction is dead simple.

### Colors

**App Frame:**
- Background: `#FAF6F1` (warm cream)
- Surface: `#F5F0E8` (parchment — card/panel backgrounds)
- Elevated: `#FFFBF5` (soft white — modals, popovers)
- Primary: `#1B4332` (deep forest green)
- Energy: `#C45D3E` (terracotta)
- Soft: `#A3B18A` (sage)
- Warm: `#D4943A` (amber)
- Text: `#2D2D2D` (charcoal)
- Text secondary: `#7D7168` (warm stone — metadata, timestamps)
- Border: `#E8E4DF` (warm gray — dividers)

**Trading Card Archetype Colors (only on cards):**
- Researcher: Ocean teal `#2B9EA4`
- Writer/Communicator: Warm coral `#E0675A`
- Analyst: Deep violet `#7C5CBF`
- Reviewer: Emerald `#3A8F6B`
- Planner/Strategist: Slate blue `#5B7FA5`
- Engineer: Amber gold `#CC8E35`
- Custom: Forest green `#1B4332`

### Typography
- Display: **Fraunces** (warm serif, variable weight — headings, agent names, hero text)
- Body: **DM Sans** (geometric, clean — UI text, chat, buttons)
- Monospace: **JetBrains Mono** (advanced prompt editor only)

### Animation Durations
- Micro-interactions (hover, focus): 150ms
- Element transitions (panels, badges): 300ms
- Page/view transitions: 400ms
- Card reveal (3D flip): 600ms
- Level-up celebration: 800ms

### Do NOT
- Use Inter, Roboto, Arial, or system fonts
- Use purple gradients, dark themes, or cold palettes
- Use spring/bounce physics (except card reveals and level-up)
- Make the UI data-dense or dashboard-like
- Add visual clutter — when in doubt, use whitespace

## Tech Stack

- **Framework**: Next.js 14+ (App Router, TypeScript)
- **UI**: Tailwind CSS + shadcn/ui
- **Animation**: Framer Motion
- **State**: Zustand
- **Auth**: Supabase Auth via `@supabase/ssr` (email/password, cookie-based sessions)
- **Database**: Supabase PostgreSQL via `@supabase/supabase-js` (service role key server-side)
- **LLM**: Claude Sonnet via `@anthropic-ai/sdk` (Haiku for intent classification, Haiku as automatic fallback when Sonnet is overloaded)
- **Streaming**: Server-Sent Events (SSE)
- **Deploy**: Vercel

## Key Development Rules

### Code Style
- TypeScript strict mode — no `any` types
- Every module exports a factory function: `createXModule(db: Database) → XModule`
- Use Zod for all input validation at adapter boundaries
- Prefer functions over classes. No `this` binding issues.
- Each module has its own `types.ts` for internal types. Shared types live in `src/lib/shared-types/`

### Module Development
- When building a new module: create `index.ts` (factory), internal implementation files, and `types.ts`
- When adding a function to a module: update the module interface type, implement the function, add it to the factory return object
- NEVER import from one Layer 2 module into another. If two modules need to coordinate, that coordination belongs in the orchestrator.
- Test modules in isolation — they accept a `db` and return plain objects

### Frontend Development
- Follow the Greenhouse Minimal design system — check colors, fonts, and animation rules above
- Trading cards are the hero component — they should look crafted, not generic
- Use Framer Motion for animations. CSS transitions for simple hover/focus states.
- Generous whitespace. When in doubt, add more space, not more UI.
- Mobile: chat is responsive, builder is desktop-only

### Orchestrator Behavior
- The orchestrator is SMART about when to use the team vs. a single agent
- Simple questions get fast single-agent answers — no unnecessary orchestration
- Multi-step tasks get visible team coordination with status messages
- The team lead agent is what the user sees — the orchestrator module is the engine underneath

---

## Phased Build Plan

The project is built in incremental phases. Each phase ends with something Kyle can verify in the browser. See `trellis-prototype-plan.md` for the original vision document.

### Current Progress
- **Phase 1: Skeleton + Design Tokens** — COMPLETE
- **Phase 2: Chat Shell** — COMPLETE
- **Phase 3: First LLM Integration** — COMPLETE
- **Phase 4: Hardcoded Team + Orchestrator** — COMPLETE
- **Phase 5: Database + Persistence** — COMPLETE
- **Phase 6: The Interview + Trading Cards** — COMPLETE
- **Phase 6b: Onboarding + Team Lead Creation + Review System** — COMPLETE
- **Phase 7: Memory + Cross-Conversation Intelligence + Session System** — COMPLETE
- **Phase 7b: Agent Tools, Archetype Interviews, Streaming Performance** — COMPLETE
- **Phase 7c: Research Quality + Routing Simplification** — COMPLETE
- **Phase 8a: Memory Intelligence + Token Budgeting + Pre-check Telemetry** — COMPLETE
- **Phase 8b: UX Polish + Cost Reduction + Platform Identity** — COMPLETE
- **Phase 8c: Task Decomposition** — COMPLETE
- **Phase 9a: Authentication** — COMPLETE
- **Phase 9b: Projects + Sidebar Navigation** — COMPLETE
- **Phase 9c: UI Polish (Toasts, Errors, Skeletons, Consistency)** — COMPLETE
- **Phase 10a.1: Workspace Panel Shell** — COMPLETE
- **Phase 10a.2 + 10c: Task Visibility + Specialist Tabs** — COMPLETE
- **Phase 10 Sprint 1: Foundation Fixes** — COMPLETE
- **Phase 10 Sprint 2: Workflow Persistence + Project UX** — COMPLETE
- **Chat Fixes + Retry Robustness (57f6b50)** — COMPLETE
- **Phase 11: Routing Simplification + Skeleton-First Workspace UX** — COMPLETE
- **Sprint 1: HITL Foundation** — COMPLETE
- **Sprint 2: Interview Revamp + PCP Enrichment + Bug 7 Auto-Resume** — COMPLETE

### What Phases 1-9c Delivered

1. **Skeleton + Design Tokens** — Next.js + Greenhouse Minimal colors/fonts ✅
2. **Chat Shell** — Chat UI with message list + input ✅
3. **First LLM Integration** — Claude Sonnet streaming via SSE, markdown rendering ✅
4. **Hardcoded Team + Orchestrator** — 3 agents (Riley/Researcher, Morgan/Writer, Casey/Editor), Haiku intent routing (direct/single_agent/team), rich handoff envelopes, multi-bubble streaming ✅
5. **Database + Persistence** — Supabase via JS client, teams/agents/conversations persist, anonymous identity, collapsible agent bubbles, conversation switcher ✅
6. **The Interview + Trading Cards** — `agent-management` module with interview sessions, structured extraction via `[EXTRACT: {...}]` markers, 6 archetypes (Strategist, Engineer, Researcher, Communicator, Analyst, Creative), live card preview during interview, team roster page (`/team`) with trading card grid + agent detail panel ✅
7. **Onboarding + Team Lead + Review System** — First-login detection → team lead interview (3 questions), Personal Context Profile (PCP) with 7 sections, team lead review + synthesis after every specialist workflow (approve/revise/ask_user), proactive gap detection with [CREATE_AGENT] button, structured agent fields (triggers, steps, gotchas), task-type-vs-domain routing, truncation detection, chat↔interview context passing ✅
8. **Memory + Sessions + Cross-Conversation Intelligence** — Session system (server-side, 2hr timeout, token tracking), memory module (4 types: lessons, knowledge, habits, decisions), Voyage AI embeddings for semantic search, hybrid retrieval (semantic + keyword via RRF), memory injection into team lead prompts, inline memory detection during review, agent introduction system (`introduced` DB flag), team lead dispatch override (pre-check overrides router for contextual follow-ups), interview context passing from chat, specialist [CREATE_AGENT] guardrails, review step gets full conversation history + PCP, global tool use refactor (router/review/interview all use structured tool calls) ✅
9. **Agent Tools + Archetype Interviews + Streaming Performance** — Anthropic web search + web fetch (server tools, `allowed_callers: ["direct"]` required for Sonnet 4) for all agents, Exa neural search for Researchers only, task family branching in specialist interviews (researcher/writer/analyst/strategist), `task_family` stored on agents table, always-render-Markdown streaming with fade-in animation + blinking cursor, team lead self-introduction on first chat load, synthesis skip for single-agent approve, [SYSTEM: messages filtered from LLM history, parallel DB setup + fire-and-forget saves, memoized MessageBubble component, remark-gfm + @tailwindcss/typography for full Markdown quality ✅
10. **Research Quality + Routing Simplification** — Archetype behavioral protocols (runtime-injected methodology rules per archetype, ~400 words for Researcher, ~200 words for others), research review backstop (review checks for source citations and tool use), centralized gap detection via router `missingRole` field (code-level guarantee, replaced 5 scattered prompt-based gap checks), pre-check switched to Haiku for faster direct responses, tool resolution bug fix (empty `tool_config` no longer overrides archetype defaults), sequential pipeline role scoping (downstream agents don't re-research; first agent gets task-scoping note), tool_activity UI transient (only latest shows, removed on stream end), agent intro messages include agent name/role/domain, synthesis step has no search tools (presents specialist work, doesn't re-research), loosened limits (MAX_TOOL_CONTINUATIONS 5→10, DEFAULT_MAX_TOKENS 4096→8192, web_search max_uses 5→10, web_fetch max_uses 3→8, Exa text 1500→3000 chars), terminal tool-use logging for debugging ✅
11. **Memory Intelligence + Token Budgeting + Pre-check Telemetry** — Per-agent archetype-aware memory type filtering (`memory-selector.ts`: each archetype gets only the memory types relevant to its job), hard 800-token budget on memory injection (`buildMemoryBlock` in `prompt-assembler.ts`: lessons first, low-confidence capped at 5, budget is a parameter for test overrides), parallel embed + just-in-time per-agent memory retrieval (embedding starts in parallel with Haiku routing; each agent fetches its own filtered memories immediately before execution), pre-check telemetry via two session counters (`precheck_confirmed`/`precheck_overridden` on `sessions` table, atomically incremented via SQL function), 12 new tests covering archetype mappings, fallback behavior, agentId passthrough, and token budget enforcement ✅
12. **UX Polish + Cost Reduction + Platform Identity** — Trellis platform awareness injected into all agent system prompts (specialists now answer "what is this tool?" correctly), interview "training data" language replaced with Exa-focused capability descriptions, team lead review status ("is reviewing...") removed (no ghost status when review leads to approve), pipeline synthesis replaced with brief 1-2 sentence closing (~95% cost reduction for approved Researcher→Writer tasks), rotating fun building phrases during agent finalization (12 contextual messages cycle every 2.5s), interview chat gets `streaming-content` fade-in animation matching chat behavior ✅
13. **Task Decomposition** — Team lead decomposes requests into scoped task briefs via Haiku before dispatching specialists. Each specialist receives ONLY their brief (no raw message, no full history). Review compares output against the brief. Replaces Phase 7c pipeline scoping notes. "No promises" guardrail prevents team lead from hallucinating re-dispatch. Exa 30s timeout prevents agent execution hangs. Pipeline closing no longer re-decomposes the task. Silent `.catch(() => {})` replaced with console.warn logging (~30 instances). ChatPanel event handler fallback for unrecognized events. 19 new tests ✅
14. **Authentication** — Supabase Auth (email/password with email confirmation) via `@supabase/ssr`. Cookie-based sessions replace anonymous ID headers. Next.js middleware protects routes (redirects to `/login`). Login page with Greenhouse Minimal design. Auth callback route for email confirmation. `getAuthenticatedUser()` helper replaces `X-Anonymous-Id` header extraction in all 12 API routes. `ensureUserByAuthId()` on user module bridges auth identity → app identity. `useAnonymousId` hook deleted. Sign-out button in chat header. Automatic Haiku fallback when Sonnet is overloaded (retry with primary model, then fall back). User-friendly error messages for API overload. ✅
15. **Projects + Sidebar** — Projects system (topic-based grouping for conversations/memories). `project` module with CRUD + `getOrCreateDefaultProject`. Collapsible sidebar (220px expanded, 56px icon rail) with project switcher, conversation list, team agent list, user area. Zustand workspace store persisted to localStorage. Soft memory scoping (+0.3 RRF boost for current project memories, cross-project still accessible). `ConversationSwitcher` retired. Chat and team pages wrapped in `SidebarLayout`. Interview stays full-screen. ✅
16. **UI Polish** — `sonner` toast notifications on key actions (delete, create, errors). Error boundaries (`error.tsx`) for chat, team, interview with Greenhouse Minimal design. Loading skeleton components for sidebar and team page. Design consistency: standardized focus rings (`/20` opacity), replaced hardcoded hex colors with design tokens (`bg-bg-elevated`, `bg-text-primary`, `bg-accent-soft/20`). ARIA labels on sidebar (`role="navigation"`, `aria-current`, `aria-expanded`). Page fade-in transitions (300ms). ✅
17. **Workspace Panel Shell** — Three-column layout: Sidebar | Chat | WorkspacePanel. Collapsible right panel (280-900px, resizable via drag handle, default 360px). Panel state (open/closed, width, active tab) persisted via Zustand `panel-store`. Header shows active project name from workspace store. CSS transitions matching sidebar pattern. Panel only renders on `/chat` route. Toggle button in chat area top-right. Foundation for task visibility (10a.2+), document upload (10b), and specialist tabs (10c). ✅
18. **Task Visibility + Specialist Tabs (10a.2 + 10c)** — `decomposition` + `task_status` SSE events from the orchestrator populate a `TaskPanel` with archetype-colored brief cards. Specialist output streams exclusively to the workspace panel as `SpecialistTabContent` (no chat bubbles) with live Markdown, copy/export toolbar, and expandable source-transparency pills grouped by tool (web_search, web_fetch, Exa). `TabBar` with archetype indicators. Team lead review became a coach that guides users to review in the workspace rather than re-streaming specialist content. `agentMeta` on decomposition event carries archetype/role attribution. Shared `markdown-config.tsx` extracted from MessageBubble. ✅
19. **Phase 10 Sprint 1 — Foundation Fixes** — Softened review research-quality check (judges content over citation format, `ToolCounts` tracked per-agent and threaded through all 3 dispatch paths). Fixed decomposition dark path — when Haiku returns null, both `handleTeam` and `handleSingleAgent` now synthesize minimal briefs and emit the `decomposition` SSE event so the workspace panel doesn't silently render empty while specialists run. `executionMode` (auto | interactive) wired client → server through `BodySchema` + ChatPanel POST + panel-store — Sprint 4 will add the countdown gate. Parallel path gained the missing `tool_call` chunk handler alongside tool-count tracking. ✅
20. **Phase 10 Sprint 2 — Workflow Persistence + Project UX** — New `workflow_runs` table + `workflow` Layer 2 module with `createRun`, `setBriefs`, `setTaskStatus`, `appendSpecialistOutput`, `updateSpecialistContent`, `addToolActivity`, `addSourceUrl`, `markSpecialistDone`, `setReview`, `finalize`, `getRunById`, `getRunsByConversation`, `getLatestForConversation`, `abandonStaleRunning`. Orchestrator instrumented with per-dispatch run tracking; content updates debounced to ~2/sec/agent. New API routes `GET /api/workflows/[id]` and `GET /api/workflows/conversation/[id]`. Panel hydration on conversation load — `loadMessagesAndHydrateWorkflow` fetches runs and calls `hydrateFromRun(runs[0])`. `HydratableRun` shape + `activeRunId` in panel store. "View in workspace" pills replace specialist chat bubbles when a conversation has persisted runs. Project-switch clears the panel. ✅
21. **Chat Fixes + Retry Robustness (57f6b50)** — Six compound fixes squashed. (a) Project routing stale closure — `handleSend` now reads `useWorkspaceStore.getState().activeProjectId` at send time (same pattern as `executionMode`); the `projectId` prop was dropped from `ChatPanel`/`chat/page.tsx`. (b) Workflow pill linkage — new `messages.workflow_run_id` column + optional backfill migration, specialist save sites stamp it, `MessageBubble.handlePillClick` fetches the specific run via `/api/workflows/[id]` and calls `hydrateFromRun`. (c) Per-run serialized workflow write queue — `wfSafe(runId, fn)` with a `Map<string, Promise<void>>` chain per run prevents JSONB read-modify-write races on `workflow_runs.specialist_outputs` that were silently dropping specialists in multi-agent dispatches. (d) Mid-stream retry guard narrowed from `yieldedContent` to `yieldedText` — non-text yields (`server_tool_start`, `tool_call`, `source_url`) can now retry through the fallback chain even after they've been emitted. (e) Broadened `isTransientError` helper covers overloaded, rate limit (429), 5xx, and network errors (ECONNRESET/ETIMEDOUT/socket hang up/fetch failed/aborted) — used by both `executeAgent` and `streamAgent`. (f) Degraded-graceful exit — when a transient error hits mid-stream AFTER text has been committed, `streamAgent` yields `truncated` and returns cleanly instead of hard-throwing, so the caller's existing truncated-handling path preserves partial content. (g) Team Lead brief closing rewired through `assembleSynthesisHandoff(briefMode=true)` — previously the closing had a stale "visible in chat bubbles above" prompt and zero context, causing "I don't see any specialist work" hallucinations; now it receives real outputs + history + 1-2 sentence cap. Tests: 226 → 254. ✅

22. **Phase 11 — Routing Simplification + Skeleton-First Workspace UX** — Resolves Known Gap #7 from the routing audit at `docs/orchestration-audit.md`. The 3-Haiku routing chain (`router.classifyIntent` → `assembleDirectIntentCheck` pre-check → `assembleDecomposition`) collapsed into ONE merged `team_lead_decision` call. The team lead now sees full context (PCP + memory + workspace summary + roster with triggers + archetype reference) in one place and produces `{ route, briefs, kickoffMessage, title, missingRole }` in a single forced tool call. Eliminates the asymmetric-context bugs the audit identified: router blindness (no PCP/memory/workspace), pre-check only fires on `direct`, decomposition can't re-route, and the `handleSingleAgent` silent fallback to `specialists[0]` (Riley-vs-Morgan root cause). `router.ts` + `router.test.ts` deleted entirely. New `TEAM_LEAD_DECISION_MODEL` constant reads `TRELLIS_ROUTING_MODEL` env var — one-line swap between Haiku (default, ~$0.0004/call) and Sonnet (`claude-sonnet-4-20250514`, ~$0.005/call) if Haiku stumbles on the merged task. `RoutingContext` bundle threaded through every decision point + dispatch handler (replaces 12+ positional parameters). Required `runId?` field on every streaming `OrchestratorEvent` variant; panel store `specialistTabs` rekeyed by composite `(runId, agentId)` — fixes the tab-switch corruption bug where clicking a different run pill mid-stream corrupted the displayed tab. `hydrateFromRun` MERGES tabs instead of replacing the array, so in-flight streams aren't wiped on pill click. New `workspace_open` SSE event emitted as the FIRST event in `handleMessage`, before any routing work — frontend slides the panel open in ~200ms with `<TaskPanelSkeleton />` showing the user's request + "your team is planning this…" pulse. New `workspace_close` event emitted on the direct route for graceful fadeout. Routing latency (~600-1200ms) now happens on a visible, alive-looking workspace instead of a blank chat. Haiku validation corpus (10 entries) at `src/lib/orchestrator/__tests__/routing-corpus.json` + gated vitest runner (`ROUTING_CORPUS=true npm test -- routing-corpus`) — covers Riley-vs-Morgan canary, trigger-domain mismatch, confirm pattern, gap detection, and workspace-pin direct-question cases. Telemetry: `[orchestrator] team_lead_decision: model=… latencyMs=… route=… briefs=… missingRole=…` on every routing call + boot-time `[orchestrator] TEAM_LEAD_DECISION_MODEL=…` log. Legacy `decomposeTask` function + dead synthetic-brief fallback removed from `handleSingleAgent` / `handleTeam` — prefetched briefs from the merged call are now required. Tests: 316 → 337 + 11 skipped (corpus, ROUTING_CORPUS=true gated). ✅

23. **Sprint 1 — HITL Foundation** — `executionMode: "interactive"` now pauses the orchestrator between specialists. Database-backed checkpoint coordination: orchestrator writes checkpoint to `workflow_runs.checkpoint` jsonb column, sets run status to `"held"`, yields `checkpoint` SSE event, then polls DB every 2s until the user's decision arrives via `POST /api/checkpoint/[runId]`. CheckpointBar component slides up in the workspace panel with Continue / Revise buttons + 3-minute countdown. Revise flow reuses `assembleRevisionHandoff` — specialist re-runs with user feedback, new output replaces old in workspace panel, then checkpoints again (max 2 revisions). Auto mode unchanged (zero behavioral difference). `ExecutionModeToggle` in workspace panel header (Auto/Review). `maxDuration=300` on chat route for Vercel. Hydration: held runs with pending checkpoints restore CheckpointBar on page refresh. `abandonStaleRunning` extended to clean up stale `held` runs. Tests: 337 → 342 + 11 skipped. ✅

24. **Sprint 2 — Interview Revamp + PCP Enrichment + Bug 7 Auto-Resume** — Three tightly-linked shipped pieces.

    **(a) Adaptive interview + PCP enrichment.** Rewrote `interview-prompt.ts` with module-based discovery flow: specialist interviews now branch by archetype and probe domain-specific discovery topics (e.g., Researcher asks about sources + verification habits, Writer asks about voice + audience). 7 new PCP sections added via migration `20260416_006_pcp_new_sections.sql`: `operating_rhythms`, `dependencies`, `friction_points`, `quality_standards`, `delegation_boundaries`, `mental_models`, `tools_and_systems`. Interview extracts richer user-level context alongside agent data via the `extract_data` tool's `contextSection` field — populates the PCP on the fly during conversation. New `PcpLearningIndicator` component shows what sections were populated during the interview. New `interview-modules.ts` holds per-archetype discovery guidance as pure data. Settings page (`/settings`) added with account reset (full data wipe) + guided onboarding replay.

    **(b) Bug 7 auto-resume (gap-block → create agent → resume).** Orchestrator now persists gap-blocked tasks as `workflow_runs` rows with `status='awaiting_gap'` and `gap_archetype` set to the missing role. Interview finalize emits `resume_available` SSE event when a newly-created agent matches a pending gap run's archetype — chat page receives `?resume=<runId>` URL param, shows `ResumeBanner` with 3-second countdown, and auto-POSTs resume to `/api/chat`. Orchestrator loads the saved `user_message` and dispatches the original task with the complete roster. User never re-types their request. `workflow.findPendingGapRuns({ userId, archetype })` does the lookup; `workflow_runs.gap_archetype` column added via migration `20260416_008_workflow_runs_awaiting_gap.sql`. Falls back to `ResumeBanner` on chat mount via DB check (`findPendingGapRuns` cross-referenced against current team archetypes) if the URL propagation chain broke — structurally robust, not URL-dependent.

    **(c) Auto-resume hardening (six compound fixes from 5 rounds of testing).** Archetype case-normalization at every read/write boundary (`finalizeInterview` validates + lowercases before DB insert; `workflow.createRun` + `findPendingGapRuns` both normalize; `handleGapBlock` validates against `ARCHETYPES` enum). `workflow_runs.status` CHECK constraint widened via migration `20260418_001_workflow_runs_status_check_awaiting_gap.sql` to include `'awaiting_gap'` — the original `20260413_001` constraint whitelist didn't include it, so every gap-block create was silently failing with `workflow_runs_status_check` violation for five rounds before the constraint was discovered. `handleDirect` emits `workspace_close` at completion so the skeleton from a prior workspace_open doesn't linger. Server + client both clear stuck skeleton on orchestrator error. `resumeRunId` persisted to `sessionStorage` so refresh during countdown doesn't orphan the pending run. `handleMessage` defers finalize of the resumed gap run to AFTER dispatch success (not before) — preserves original task if Haiku/dispatch throws. `InterviewChat.sendMessage` resets `resumeInfoRef` at stream start, not inside the `finalized` case — defense against future SSE event re-ordering. DB-backed auto-resume detection on chat mount picks up pending gap runs when the URL chain breaks. Full diagnostic telemetry: `[orchestrator] handleGapBlock ENTRY/persisted=true/FAILED`, `[interview] finalized: archetype=X→Y pendingRuns=N resumeEmitted=bool`, `[chat] intro effect: resume=X skipped=bool`, `[chat] mount: DB-backed resume`. Dead `/api/interview/[sessionId]/finalize/route.ts` deleted (InterviewChat only uses `/api/interview/message`). Tests: 342 + 11 skipped (unchanged). ✅

### Phase 6b: Onboarding + Team Lead Creation

**Goal:** When a new user first arrives, guide them to create their Team Lead — the named, personalized orchestrator agent they'll interact with in every conversation.

**Why this must come before Phase 7:** The memory system needs a personalized team lead to attach memories to. A team lead named "Alex who specializes in marketing strategy" with cross-conversation memory is the core product promise. Without onboarding, users get an anonymous orchestrator that feels generic.

**What ships:**
- First-login detection + onboarding flow
- "Every team needs a lead. Let's set yours up." — short interview: name, communication style (direct/friendly/detailed)
- Team lead card appears at CENTER of the lineup, specialists on either side
- Team lead gets its own trading card, personality, and system prompt
- Pre-built team templates for quick start (Content Creation, Research & Analysis, Client/Customer, Blank)
- "Create your team lead" is the FIRST thing that happens — before any chat

**What this means for the orchestrator:**
- Currently the orchestrator is invisible infrastructure. After 6b, the orchestrator's system prompt includes the team lead's personality and name from the interview.
- Users talk to their team lead by name in chat ("Hey Alex, write me a blog about...")
- The team lead explains what it's doing: "I'm sending this to Riley for research, then Morgan will draft it"
- Under the hood: the team lead IS the orchestrator, just with a face and personality

**What this means for the interview:**
- The interview engine from Phase 6 is reused — same `/interview` page, same extraction
- Team lead interview is a shorter variant (name + communication style, not full agent creation)
- `users` table gets a `user_context` jsonb field populated from interview context extraction

### Phase 7: Memory + Cross-Conversation Intelligence

**Goal:** The team lead remembers things across ALL conversations automatically. "I want the team lead to always be able to pull back stuff that was talked about in any chat."

**Design inspiration:** [Signet AI open-source memory handler](https://github.com/Signet-AI/signetai) — study this repo before building.

**Key patterns:**

1. **Session-start injection** — At new conversation start, retrieve top-N relevant memories from past conversations and inject into team lead's system prompt. User doesn't have to do anything.

2. **Session-end extraction** — After conversation ends, async LLM pass extracts learnings (decisions, facts, preferences) and stores as memory rows. Doesn't block the user.

3. **Hybrid retrieval** — 70% semantic similarity + 30% keyword matching. Semantic finds conceptual matches; keyword finds exact names, dates, etc.

4. **Four memory types:**
   - **Lessons** (corrections): "Don't use bullet points in my deliverables" — user-initiated or auto-detected
   - **Knowledge** (saved context): "Client X prefers formal tone, works in healthcare" — saved from approved outputs
   - **Habits** (auto-detected patterns): "User always asks for a shorter version after review" — detected inline during conversation
   - **Decisions** (cross-chat facts): "Team switched to PostgreSQL on 2026-03-15" — extracted at session end

5. **Inline detection (not end-of-session)** — Memory detection piggybacks on the orchestrator's review step (already runs after every agent output). Two confidence tiers:
   - **HIGH confidence → silent save + inline badge**: `💾 Saved: "Avoid bullet points in blog posts"` — visible but not interruptive. User can click to edit/delete.
   - **MEDIUM confidence → gentle mid-chat prompt**: `💡 Morgan noticed: "You seem to prefer shorter paragraphs — should I always keep them brief?" [Yes, remember this] [Not really]` — max 1 suggestion per conversation.

6. **Deduplication** — Track which memories were already injected so the team lead doesn't repeat itself.

7. **Confidence + decay** — Importance scores. Memories decay unless pinned or frequently used. Explicit user-saved memories don't decay. Knowledge entries older than 6 months flagged as stale.

8. **Shared vs. agent-specific** — Lessons are agent-specific by default (orchestrator can propagate broadly). Habits are agent-specific. Knowledge is team-shared. Team-level lessons affect routing behavior.

**Architecture changes:**
- New `memory/` module: `getContextForConversation(userId)` + `extractAndSaveMemories(conversationId)` + memory CRUD
- Orchestrator calls `getContextForConversation` at start, injects into team lead's system prompt
- Async post-conversation extraction triggered after `done` SSE event
- New Supabase tables for memories (lessons, knowledge_entries, habits)
- UI: "Team Lead remembered X from a previous conversation" badge (subtle, expandable)

**Cost model:** ~$0.0005 extra per review call (200 tokens added to existing call). At 1,000 DAU x 20 interactions/day = ~$10/month. No separate LLM calls needed.

#### Session System (Agentic Durability)

**Problem Phase 7 must solve:** Today each page (chat, interview, team roster) operates in isolation. There's no shared runtime state — no way for one part of the app to know what happened in another, no usage tracking, no crash recovery. Every navigation feels like a context reset. This must change before memory can work properly, because memory needs to understand what happened across an entire user sitting, not just within one conversation.

**Concept:** A **Session** is the universal persistence layer for everything happening during a user's interaction with Trellis. It's not tied to any specific flow or page — it's the container that every feature writes to and reads from. Any action in Trellis (sending a chat message, running an interview, browsing the team roster, future tool use, future MCP integrations) happens within a session.

**New `sessions` table:**
```sql
CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'active', -- active, paused, completed, crashed
  context JSONB DEFAULT '{}', -- accumulated context from all interactions in this session
  token_usage JSONB DEFAULT '{"input": 0, "output": 0}',
  budget JSONB DEFAULT '{}', -- budget limits and warnings
  tool_usage JSONB DEFAULT '[]', -- log of tool/agent invocations
  navigation_state JSONB DEFAULT '{}', -- current page, active conversation/interview, scroll position
  crash_state JSONB DEFAULT '{}', -- state snapshot for seamless resume
  started_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  last_activity_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  ended_at TIMESTAMPTZ
);
```

**New `session/` module:** `createSessionModule(db)` with startSession, getActiveSession, updateActivity, logTokenUsage, logToolUsage, addContext, getContext, setNavigationState, setCrashState, resumeSession, endSession.

**What the session tracks (everything, not just specific flows):**
- **Navigation state:** Which page the user is on, which conversation/interview is active, scroll position. Enables seamless resume on refresh or crash.
- **Accumulated context:** As the user moves through the app — chatting, creating agents, browsing their team — the session accumulates context that any part of the app can read. An interview knows what was discussed in chat. A chat knows an agent was just created. The team roster knows a conversation is in progress.
- **Token usage:** Every LLM call (chat, interview, routing) logs input/output tokens to the active session. Budget limits and warnings surface in the UI before hitting cost ceilings.
- **Tool/agent usage:** Which agents ran, what they produced, what tools were invoked. Foundation for the Execution Theater (Phase 7b) and future analytics.
- **Crash recovery:** On disconnect, refresh, or error — the session stores enough state to resume exactly where the user left off. No lost work, no repeated context.

**How sessions connect to Memory:**
Memory extraction happens at session end, not conversation end. A session captures the full arc of what the user did — across every page and interaction — so memory gets the complete picture. The session's accumulated `context` is the input to memory extraction.

**Frontend implications (to explore during Phase 7 design):**
The frontend doesn't have a strong information architecture yet — it's mostly chat + interview + team roster as separate pages. Sessions may motivate a rethink: something like project folders, a session sidebar, or a workspace concept where the user can see everything happening in their current session in one place. This is an open design question to explore during Phase 7 planning — the backend session system should be built to support whatever frontend shape emerges.

**Orchestrator integration:**
- Every API route receives (or creates) the active session ID
- Every agent execution call logs tokens and context to the session
- Session context is available to the prompt assembler for richer personalization
- Post-session memory extraction gets the full session context

### Phase 7b: Smart Agent Suggestions + Execution Theater

**Goal:** The team lead detects capability gaps and suggests new agents mid-chat. The Execution Theater makes agent coordination visible and satisfying.

**Smart suggestions:**
- Team lead recognizes when a task would benefit from a specialist that doesn't exist yet
- Suggests creating a new agent: "This seems like a legal review task — want me to help you create a Legal Reviewer?"
- Pre-populates the interview from chat context so the user doesn't repeat themselves

**Execution Theater:**
- Animated sidebar showing agent flow during tasks
- Vine-like connection lines grow between cards as work flows (SVG path animation)
- Active agent: card border shifts to archetype color + gentle glow pulse (2s cycle)
- Completed agent: border settles to sage green + checkmark fade-in
- Live stats: sources found, step X/Y, time elapsed, confidence score
- Progress: organic vine grows horizontally beneath active card

### Post-Phase 11 Roadmap (Active)

9-sprint sequence decided 2026-04-15. Full details at `docs/roadmap-post-phase11.md`.

1. **Sprint 1**: HITL foundation (approve-between-specialists)
2. **Sprint 2**: Mid-stream interrupt
3. **Sprint M**: Memory upgrade (5-piece package) — fully planned at `docs/sprint-m-memory-upgrade.md`
4. **Sprint M.5**: Cost governance (workflow limits, budget caps, pricing tiers)
5. **Sprint 3**: Project-as-homepage + project interview + silent context injection
6. **Sprint 4**: Tool registry refactor (pluggable adapter interface)
7. **Sprint 5**: Runtime + data upload (Vercel Sandbox, artifacts, charts)
8. **Sprint 6**: Google Drive (read-only)
9. **Sprint 7**: Write scopes + Notion/Slack/Gmail adapters

### Future Phases (Post-MVP)

These are designed but not scheduled:

- **Progression System**: XP from tasks/lessons/knowledge/feedback, 4-tier card evolution, achievement badges (First Draft, Quick Learner, Voice Master, etc.), level-up celebration animations
- **Sub-Agent Hierarchies**: Agents can have sub-agents. Zoom-in navigation shows same lineup at every depth. Breadcrumb trail for navigation.
- **Knowledge Base Browser**: Browse by category, search, view/edit entries. Memory panel tab on trading cards.
- **Agent Marketplace**: Share/trade leveled trading cards. High-level agents with badges are visibly valuable.
- **Always-On Agents**: Scheduled triggers, event-driven execution (Slack messages, emails, webhooks)
- **CLI/Slack/iMessage Adapters**: Same modules, different entry points. Zero module changes.
- **Multi-Provider LLM**: OpenAI, Gemini, local models alongside Claude
- **MCP Tool Integrations**: Agents use external tools (search, databases, APIs)
- **Multi-Tenancy + RBAC**: Teams, organizations, permissions
- **Virtual Workspaces**: Agent sessions become workspaces — tools can be called, libraries imported, team lead manages context across agents (Kyle's long-term vision)

---

## Known Gaps

Active issues and feature gaps, ordered by severity. These should be addressed in upcoming phases.

### 1. ~~Team lead should be the sole conversational partner (task decomposition)~~ — RESOLVED (Phase 8c)

Resolved in Phase 8c. Team lead now decomposes requests into scoped task briefs via Haiku before dispatching specialists. Specialists receive only their brief, not the raw message or full history. Review compares against briefs. Phase 7c scoping notes retained as fallback only.

**Related UX vision (still open)**: Kyle envisions a side-by-side editor for content tasks — left panel for conversation/status, right panel for the live deliverable where users can edit and collaborate with agents. This replaces chat bubbles for content work and would be part of the Execution Theater evolution.

### 2. ~~Researcher architecture: one adaptive vs. multiple domain-locked~~ — RESOLVED (Sprint 3 plan)

Resolved by the "silent project context injection" approach planned for Sprint 3 (see `docs/roadmap-post-phase11.md`). Instead of project-scoped agents (which Kyle's sister flagged as too cumbersome), projects capture context via a lightweight interview at creation time. Each agent's prompt silently gets the active project's `context_brief` injected at dispatch. One adaptive researcher per user — domain expertise comes from project context + memories, not identity. No `agents.project_id` column needed.

### 3. PCP does not evolve from conversations — PLANNED (Sprint M)

Sprint 2's adaptive interview now enriches the PCP during interview flows (7 new sections + `extract_data` tool extracts `contextSection` values inline). The remaining gap is the chat-time path: memories captured during conversations don't flow back into PCP sections.

**Planned fix (Sprint M, Piece 5):** Team lead gets a `propose_pcp_update` tool during review. When the team lead notices something identity-level about the user, it proposes a PCP update. Updates land as `status: 'pending_review'` for user confirmation. `proposeUpdate()` already exists and auto-accepts — Sprint M changes it to pending-state for agent-initiated proposals while preserving auto-apply for user-initiated updates. Full plan at `docs/sprint-m-memory-upgrade.md`.

### 4. Token budget enforcement before scaling — PLANNED (Sprint M.5)

Research agents with loosened limits can cost $0.08-0.12 per deep query. Per-session/per-day budget caps with UI warnings need to be wired before opening to real users. The session system has `token_usage` tracking and `budget` fields designed for this — plumbing is ready, enforcement is not.

**Planned fix (Sprint M.5 — Cost Governance):** Dedicated sprint immediately after Sprint M. Consumes Sprint M's cost telemetry hooks (`sessions.memory_operation_costs`, `memory_reconciliations` cost fields). Builds: per-user-per-day cost rollup, workflow/dispatch limits per pricing tier (Free/Pro/Team), pre-dispatch budget checks with friendly warning UX. Scheduled before runtime (Sprint 5) where per-user costs start mattering. See `docs/roadmap-post-phase11.md`.

### 5. Conversation summarization — MEDIUM

Every LLM call sends the full conversation history. Performance degrades as conversations grow long. **Prompt caching** is already implemented (Phase 7b). Next step: auto-summarize older messages after N turns. The session system's `context` field was designed for this.

### 6. ~~Conversation switcher dropdown UI polish~~ — RESOLVED (Phase 9b)

Resolved in Phase 9b. `ConversationSwitcher.tsx` retired and replaced by sidebar `ConversationList` with project-aware filtering, hover-to-delete, and skeleton loading states.

### 7. ~~Routing pipeline has 7 decision points with asymmetric context + SSE events carry no runId~~ — RESOLVED (Phase 11)

Full audit at `docs/orchestration-audit.md`. Resolved in Phase 11 via a simpler Option D: the 3-Haiku chain (router + pre-check + decomposition) collapsed into ONE merged `team_lead_decision` call that sees full context (PCP + memory + workspace summary + roster with triggers + archetype reference) and produces route + briefs + kickoff + title + missingRole in one tool output. `runId` envelope added to every streaming SSE event; panel store rekeyed by `(runId, agentId)`. Silent fallback in `handleSingleAgent` killed. Model is one-line swappable via `TRELLIS_ROUTING_MODEL` env var. Skeleton-first workspace UX opens the panel in ~200ms so routing latency happens on a visible surface.

---

## Key Decisions Made

- **Database**: Supabase PostgreSQL via `@supabase/supabase-js` (switched from Drizzle ORM due to connection issues; `schema.sql` kept as reference)
- **Intent routing**: Claude Haiku for classification (fast, cheap, universal — not rule-based). Product must feel universal, not keyword-dependent.
- **No adapter directory**: Next.js API routes ARE the adapter layer
- **No React Flow yet**: Flexbox lineup is sufficient until genuine graph editing is needed
- **System prompts**: Template-based interpolation for MVP, LLM-generated prompts later
- **Single team lead**: Users interact with ONE team lead who delegates to specialists. No multi-lead UI. One relationship = simple (Kyle's product instinct).
- **Visible agent output**: Each agent's output gets its own chat bubble. Execution Theater in Phase 7b will enhance this.
- **Interview architecture**: One LLM in two modes — conversational phase then prompt-generation phase. Structured extraction via `[EXTRACT: {...}]` markers. Dedicated `/interview` page with split-panel layout.
- **User context capture**: Interview extracts user-level context (industry, role, preferences) alongside agent data. Stored in `users.user_context` jsonb field. Feeds future memory system.
- **Trading card system**: 6 archetypes (Strategist, Engineer, Researcher, Communicator, Analyst, Creative). Cards persist to Supabase.
- **Testing**: Vitest for unit tests across templates, prompt assembler, router, orchestrator, user, team, conversation, interview extraction, and agent-management modules.
- **Memory inline, not end-of-session**: Users don't reliably end sessions (close tabs, walk away). Context is freshest during conversation. Piggybacks on existing orchestrator review call.
- **Personal Context Profile (PCP)**: 7 active sections (identity, communication_style, goals_and_priorities, preferences_and_constraints, current_projects, domain_knowledge, decision_log). Stored in `context_sections` table. PCP is the structured storage layer for the memory system.
- **Agent = Skill**: Each agent IS a skill. No sub-skills layer. Structured fields (trigger_phrases, steps, output_example, gotchas) live on the `agents` table. `system_prompt` is compiled from structured fields.
- **Team Lead review + synthesis**: Every specialist workflow ends with team lead reviewing output, optionally requesting one revision, then streaming a synthesis. Specialist bubbles stay visible (collapsible) — visible orchestration is the magic. Team lead bubble is non-collapsible final word.
- **Proactive gap detection**: Team lead identifies when a task needs a specialist that doesn't exist and suggests creating one with `[CREATE_AGENT]` marker rendered as a button.
- **Task-type routing**: Router matches on what the user ASKS TO DO (write, research, code), not just topic domain. Structural guard requires 2+ specialists for "team" intent.
- **Voyage AI for embeddings**: `voyage-3-large` model, 1024 dimensions. Chosen for quality + reasonable cost. Embedding module is adapter-ready for swapping providers.
- **Hybrid memory retrieval**: 70% semantic + 30% keyword via Reciprocal Rank Fusion (RRF). SQL function `hybrid_memory_search` in Supabase. Multi-factor scoring: relevance, recency, confidence, frequency.
- **Tool use via Anthropic SDK**: Router, review, and interview all use structured tool calls (not JSON-in-text parsing). Agent execution supports multi-turn tool loops (max 10 continuations).
- **DB-driven agent introductions**: `introduced` boolean on agents table. Team lead auto-introduces un-introduced agents on chat load. Immune to URL params, browser history, React Strict Mode.
- **Team lead dispatch override**: When router says "direct," team lead gets a pre-check tool call to confirm or redirect to specialists. Full history + PCP + memories available. Adds ~300-500ms per direct message but catches contextual misroutes.
- **Review step has full context**: Review gets full conversation history + all PCP sections — same context as direct answers and synthesis. Removed third-person "the user" language from review prompt.
- **Anthropic server tools**: `web_search_20260209` + `web_fetch_20260209` enabled for all agents. MUST include `allowed_callers: ["direct"]` — Sonnet 4 doesn't support programmatic calling (the default). `code_execution_20260120` removed for the same reason. Server tools must be cast to `Anthropic.Messages.ToolUnion` (not `Anthropic.Tool`) when passed to the SDK.
- **Exa neural search**: Researcher archetype only (`exa-js` SDK, server-side). All other archetypes get Anthropic web search only. Gracefully degrades if `EXA_API_KEY` is missing.
- **Task families**: Specialist interviews branch by archetype → specialization (e.g., Researcher → competitor/academic/market). `task_family` stored on `agents` table. Tool config computed at runtime from archetype + task family — NOT stored during interview (preserves Layer 2 isolation rule). `tools/index.ts` imports from `agent-management/task-families.ts` — approved exception since task-families.ts is pure data with no module dependencies.
- **Streaming always renders Markdown**: Removed raw-text-during-streaming optimization. 80ms throttle limits re-renders to ~12/sec — Markdown parses in <1ms so no performance concern. Fade-in CSS animation (opacity 0.4→1) replaces the visual "blink". Blinking cursor during stream via `isStreaming` flag.
- **Team lead self-introduction**: On first `/chat` load after creation, team lead introduces itself via `[SYSTEM:` message (same mechanism as specialist intros, prioritized over specialist intro). `introduced` flag on `agents` table controls this — works for team leads too.
- **Tailwind v4 plugin syntax**: Use `@plugin "@tailwindcss/typography"` in globals.css, NOT `@import` (which resolves as a CSS file, not a plugin).
- **Modules built incrementally**: Started with 5, now 12 active. Add modules as features ship.
- **Archetype behavioral protocols**: Each archetype has a `behavioralProtocol` string injected at runtime into every agent of that type via `compileSystemPrompt()`. Not stored in DB — existing agents get it immediately, protocol updates apply instantly. Researcher protocol (~400 words) covers: tool-use mandate, verify-before-elaborating, source citation, iterative search, error recovery, confidence calibration. Other archetypes get lighter protocols (~200 words each).
- **Centralized gap detection**: Router's `classify_intent` tool has a `missingRole` field. When no specialist matches the task type, the router outputs what archetype WOULD handle it. The orchestrator emits a code-level `gap_suggestion` event that the frontend renders as a persistent "Add a [Archetype] to your team" card. This replaced 5 scattered prompt-level gap detection attempts that were unreliable.
- **Pre-check uses Haiku**: The dispatch override pre-check (answer vs dispatch classification) uses Haiku instead of Sonnet. Same type of task as routing — structured classification, not creative work. Saves ~$0.009 and ~300ms per direct message.
- **Synthesis has no search tools**: The synthesis step presents specialist work — it does NOT do its own research. Giving it web_search caused the team lead to second-guess specialists and produce conflicting answers.
- **Sequential pipeline role scoping**: In Researcher → Writer pipelines, downstream agents don't get search tools (the research is already done). The first agent gets a task-scoping note ("Focus ONLY on your researcher work. Other specialists will handle the rest.") to prevent researchers from writing content. The user's full message may contain instructions for multiple agents — scoping prevents the first agent from doing everyone's work.
- **Empty toolConfig fallback**: If `tool_config` in the DB is `{}` (empty JSON, not null), `resolveTools()` falls through to archetype defaults instead of treating all flags as false. This was a critical bug that caused agents to get 0 tools.
- **Quality over cost for research**: Kyle prioritizes research quality over token cost savings. Loosened limits are acceptable. Budget enforcement needed before scaling but not before prototype testing.
- **Agent introductions include identity**: The `[SYSTEM:` intro message for new specialists includes the agent's actual name, role, domain, and personality summary — preventing the team lead from hallucinating the wrong identity.
- **Archetype-aware memory type prioritization**: Each agent archetype receives a filtered subset of memory types rather than the full pool. Researcher: `[knowledge, lesson]`; Writer: `[lesson, habit]`; Analyst: `[knowledge, decision]`; Strategist: `[decision, knowledge, lesson]`; Engineer: `[knowledge, lesson, decision]`; Reviewer: `[lesson, habit]`; Team Lead: `[habit, decision, lesson]`. Priority map lives in `src/lib/orchestrator/memory-selector.ts`. Reduces noise in agent context so each agent gets memory types relevant to its job.
- **Hard token budget on memory injection**: `buildMemoryBlock` in `prompt-assembler.ts` enforces an 800-token ceiling (`MEMORY_TOKEN_BUDGET` constant in `memory-selector.ts`) using a ~4 chars/token heuristic. Lessons placed first (highest LLM recall position), low-confidence memories capped at 5 and placed last. Budget is a parameter to enable test overrides. Constant passed explicitly to `buildMemoryBlock` to keep them in sync.
- **Parallel embed + just-in-time per-agent memory retrieval**: Query embedding starts in parallel with the Haiku routing call (likely finishes during routing). Each agent fetches its filtered memories immediately before execution via a `getAgentMemoryBlock` closure — not as a single bulk fetch at request start. Keeps retrieval targeted and avoids pre-fetching context for agents that may not run.
- **Pre-check telemetry via session counters**: Two integer columns (`precheck_confirmed`, `precheck_overridden`) added to `sessions` table via migration `20260407_001_precheck_telemetry.sql`. `increment_precheck_counter` SQL function atomically updates the appropriate counter after each pre-check decision. Purpose: measure whether the Team Lead's dispatch override adds routing value before deciding whether to keep, tune, or remove the pre-check.
- **Trellis platform awareness for all agents**: All agents (specialists and team lead) get a brief `## Platform Context` section in their system prompt via `compileSystemPrompt()` (~45 tokens). Prevents agents from searching the web and finding Microsoft's unrelated Trellis project. Conditional: agents only explain Trellis if the user asks.
- **No "training data" in user-facing text**: Interview prompts and agent descriptions never mention "training data" or "training data cutoffs". Users expect web access as baseline. The differentiator highlighted is Exa's semantic search capabilities. Internal behavioral protocols (in archetypes.ts) may still reference training data for agent methodology guidance.
- **Pipeline brief closing replaces full synthesis**: For approved Researcher→Writer pipelines, the team lead streams a 1-2 sentence closing ("work is complete, let me know if you want revisions") instead of re-streaming the entire specialist output. Saves ~95% of synthesis cost ($0.01-0.02 vs $0.25-0.35). Full synthesis still runs for: parallel multi-agent tasks, revise verdicts, and ask_user verdicts.
- **Review status is silent**: The `reviewAndSynthesize` function no longer emits a "is reviewing..." status before the review call. This prevents ghost status messages when review leads to approve with no team lead response. Synthesis/revision/question phases still show their own status messages.
- **Task decomposition via Haiku**: After routing, the team lead decomposes requests into scoped `TaskBrief` objects (one per specialist) via a forced `decompose_task` tool call on Haiku. Each brief has: task, focus, avoidance, optional relevantContext, optional downstreamNote. Specialists receive ONLY their brief (no raw message, no history). Review compares output against the brief. Falls back to raw message + Phase 7c scoping note if decomposition fails. Cost: ~$0.002 per decomposition. `DECOMPOSE_TASK_TOOL` + `assembleDecomposition()` + `parseDecompositionToolCall()` + `briefToUserMessage()` in prompt-assembler.ts. `maxTokens: 1024` for the Haiku call (512 was too low — Haiku omitted the briefs array).
- **"No promises" guardrail**: Team lead base prompt (`buildBaseDirectPrompt` in content-team.ts) explicitly prohibits promising to restart, re-dispatch, or re-run specialist work. The team lead generates text — it cannot control execution. Users are told to ask again if work needs correction.
- **Pipeline closing uses synthetic message**: The brief closing step (after approved Researcher→Writer pipeline) receives a synthetic user message ("The specialists have finished their work.") instead of the raw request + full history. This prevents the team lead from re-decomposing the task during closing.
- **Review compares against task briefs**: `assembleReviewHandoff` accepts optional `briefs?: TaskBrief[]`. When present, each specialist's output is paired with their brief (Task/Focus/Boundaries) so the review step has explicit acceptance criteria. Raw user message is also included as "Original User Request" for context.
- **Exa 30-second timeout**: `exa.search()` wrapped in `Promise.race` with 30s timeout. Prevents Exa API hangs from stalling the entire agent execution pipeline. Timeout error caught by existing catch block and returned as a message to the agent.
- **Silent catch logging**: All `.catch(() => {})` in the orchestrator (~30 instances) replaced with `.catch(err => console.warn('[orchestrator]', err?.message ?? err))`. Non-blocking but visible during development.
- **Supabase Auth via `@supabase/ssr`**: Two Supabase clients coexist — an auth client (anon key + cookies, for verifying identity) and the existing DB client (service role key, for data access). Auth client is created per-request in API routes and middleware. DB client is unchanged. The `userModule.ensureUserByAuthId(authId)` method bridges auth identity → app identity. `users.auth_id` column links to `auth.users.id`.
- **Cookie-based auth replaces anonymous ID headers**: All API routes use `getAuthenticatedUser()` from `src/lib/supabase/get-user.ts` instead of extracting `X-Anonymous-Id` headers. Cookies are sent automatically with `fetch()` (same-origin) and `sendBeacon()`. No RLS — app-level authorization via service role key (sufficient for small beta).
- **Next.js middleware for route protection**: `src/middleware.ts` refreshes auth tokens and redirects unauthenticated users to `/login`. Public routes: `/`, `/login`, `/auth/callback`, `/api/cron/*`. All other routes require a valid session.
- **Automatic Haiku fallback on API overload**: When Sonnet returns 529/overloaded errors, the agent-execution module retries twice with the primary model (2s, 4s delays), then falls back to Haiku as a last resort. Applies to both streaming (`streamAgent`) and non-streaming (`executeAgent`) calls. Users get Sonnet quality when available but never get stuck. Fallback is logged: `[agent-exec] Succeeded with fallback model...`.
- **Email confirmation required**: Beta testers must confirm their email before accessing the app. The `/auth/callback` route handles confirmation links. Login page shows "Check your email" after signup.
- **Google OAuth deferred**: Login page and callback route are designed to support Google OAuth with minimal changes. Deferred until GCP credentials are configured.
- **Router prompt as decision tree**: System prompt restructured from intent-first rules to a CONVERSATION-vs-TASK decision tree. Gap detection integrated into the main flow. Archetype Reference section maps task keywords to archetypes (research→researcher, build→engineer, etc.). Examples cover role-mismatch cases (specialist exists but role doesn't fit) and partial gaps (route to one specialist + flag another as missing).
- **missingRole is required**: The `classify_intent` tool's `missingRole` field is required (not optional) with `"none"` as the explicit no-gap value. Haiku must decide on every call — can't skip the field. `"none"` is filtered to `undefined` in the parsing code so downstream consumers don't need to change.
- **Structural guards for 0-specialist teams**: Removed the early-return optimization that skipped the LLM call when no specialists existed (it killed gap detection). Added two structural guards: `single_agent` with 0 specialists → overridden to `direct` (preserving missingRole); existing `team` guard also preserves missingRole on downgrade.
- **Pre-check skipped for 0-specialist teams**: The dispatch pre-check (Haiku call that lets the team lead override the router) is skipped when there are no specialists to dispatch to. Saves 600-900ms for new users. Pre-check still runs when specialists exist.
- **Single-agent kickoff message**: `handleSingleAgent` now streams the team lead's decomposition kickoff message before the specialist starts. Users see "here's what I'm going to do" same as the team path.
- **Team lead asks clarifying questions**: Base prompt now includes "When to ask for context" section. Open-ended or multi-directional requests get 1-2 focused clarifying questions instead of the team lead jumping in. Simple, clear requests bypass this.
- **Review checks full request coverage**: Review prompt criterion #5 checks whether the specialist output covers the FULL scope of what the user asked. If only part was addressed, the team lead notes what's still needed.
- **Router decision logging**: Orchestrator logs `[orchestrator] router: intent=..., missingRole=...` after every classification for debugging.
- **Failed-dispatch gap inference**: When the pre-check tries to dispatch to a specialist that doesn't exist, the orchestrator infers the gap from the agent name (e.g., "researcher" → missingRole="researcher") and emits a gap_suggestion. Safety net for when the router misses the gap.
- **Partial gap detection on single_agent**: Router can now set missingRole on `single_agent` and `team` intents, not just `direct`. If a user asks for research AND writing but only a Researcher exists, the router routes to the Researcher and sets missingRole="writer".
- **Projects as topic-based grouping**: Projects group conversations and memories by topic/endeavor (consumer-oriented, not "client"). Team is shared across all projects. Default "General" project auto-created on first login. Conversations with null `project_id` (pre-9b) show under General via `includeUnassigned` flag. Projects table already existed in migrations; Phase 9b added `updated_at` column and the `project` module.
- **Soft memory scoping by project**: `hybrid_memory_search` v2 adds `p_project_id` parameter. Current project's memories get +0.3 RRF boost. Cross-project memories still appear — no hard walls. "Scoped by default, global when needed."
- **Collapsible sidebar replaces per-page headers**: 220px expanded, 56px collapsed icon rail. Warm cream background (#FFFBF5). Sections (Chats, Team) independently collapsible. Both expanded and collapsed views always mounted in DOM (CSS `display:none` toggle) so components keep fetched data — no re-fetch on toggle. `ConversationSwitcher.tsx` retired.
- **Zustand for workspace state**: `workspace-store.ts` tracks `activeProjectId`, `defaultProjectId`, `sidebarExpanded`, `sidebarSections`. Persisted to localStorage via `zustand/middleware/persist`. First Zustand store in the project.
- **Interview stays full-screen**: Sidebar hides on `/interview`. Full-screen 60/40 split preserved. Back button returns to sidebar layout.
- **Sonner for toast notifications**: Styled with Greenhouse Minimal tokens. Success (sage), error (terracotta), info (forest green). `<Toaster />` in root layout.
- **Error boundaries per route**: `error.tsx` in chat, team, interview. Friendly Greenhouse design with leaf emoji, "Try again" button, and optional "Back to Chat" link.
- **Frontend passes `includeUnassigned` flag**: Instead of the server looking up the default project on every conversation list request (extra DB round trip), the frontend knows which project is default and passes `includeUnassigned=true` only for General.
- **Three-column layout with CSS transitions**: Workspace panel uses the same CSS transition pattern as the sidebar (`transition-all` + inline style width + CSS variable durations) rather than Framer Motion. Keeps the SidebarLayout component internally consistent. Framer Motion reserved for content animations (chat, cards).
- **Resizable workspace panel via pointer events**: Drag handle on the panel's left edge uses `onPointerDown` + document-level `pointermove`/`pointerup` listeners. CSS transition disabled during drag for responsive feel, re-enabled on release. Width clamped to 280-900px and persisted in `panel-store`. No drag library needed.
- **Panel-store for workspace panel state**: Second Zustand store (`panel-store.ts`) with `panelOpen`, `panelWidth`, `panelTab`. Separate from `workspace-store` because panel state is independent of project/sidebar state and will grow substantially in 10a.2+ (briefs, task statuses, specialist tabs).
- **Project name in panel header via workspace store**: `activeProjectName` added to workspace store (set by ProjectSwitcher on load and project switch). WorkspacePanel reads it directly — no extra API call.
- **Panel only on /chat route**: SidebarLayout conditionally renders WorkspacePanel based on `pathname === "/chat"`. Team and interview pages don't get the panel.
- **Workflow persistence via `workflow_runs` table**: Every team/single-agent dispatch creates a `workflow_runs` row with the user message, briefs, per-specialist outputs (jsonb), task statuses, and review verdict. Loaded on conversation reload so the workspace panel can rehydrate without re-running the dispatch. The `workflow` Layer 2 module owns all reads/writes; the orchestrator calls it via fire-and-forget to avoid blocking the SSE stream. `HydratableRun` shape is shared between backend and panel store.
- **`messages.workflow_run_id` stamps specialist messages**: `messages` has a nullable `workflow_run_id` FK to `workflow_runs(id)` ON DELETE SET NULL (migration `20260413_002_messages_workflow_run_id.sql`). Specialist `addMessage` call sites in `handleSingleAgent` + `handleTeam` (sequential + parallel) pass `workflowRunId: runId ?? undefined`. Team-lead messages are intentionally NOT stamped (they don't render as pills). Lets `MessageBubble.handlePillClick` fetch the exact run the clicked message belongs to via `/api/workflows/[id]` and call `hydrateFromRun`, instead of always showing the latest run. Legacy pre-migration messages fall through to the "latest run" behavior gracefully. Migration includes an optional one-time backfill guarded by role + agent_id + briefs containment + timestamp window.
- **Per-run serialized workflow write queue**: The orchestrator's `wfSafe(runId, fn)` helper uses a `Map<string, Promise<void>>` chain per run to serialize workflow module writes. Prevents read-modify-write races on `workflow_runs.specialist_outputs` jsonb when multiple writes (append/update/markDone/addToolActivity/addSourceUrl) fire concurrently for the same run — a race that was silently dropping specialists in multi-agent dispatches, directly causing the "second pill does nothing" symptom. Still fire-and-forget from the caller's perspective; the queue only serializes the actual DB writes. Writes clean up when the tail promise settles. ~30 call sites use the `wfSafe(runId, () => workflow?.X({runId,...}))` pattern.
- **`isTransientError` helper + broadened retry predicate**: `agent-execution/index.ts` exports `isTransientError(err)` which matches overloaded (`overloaded_error`, 529), rate limits (429, `rate_limit_error` — Haiku has separate account limits so fallback helps), HTTP 5xx, and network-level failures (ECONNRESET, ETIMEDOUT, EAI_AGAIN, socket hang up, fetch failed, aborted). Used by both `executeAgent` (initial call retry) and `streamAgent` (mid-stream retry). Non-transient errors still throw immediately. 25 focused unit tests in `__tests__/is-transient-error.test.ts` cover each class + edge cases (case-insensitivity, non-Error throws, null/undefined).
- **Mid-stream retry gated on `yieldedText`, not `yieldedContent`**: `streamAgent`'s retry catch block distinguishes text chunks (accumulated by the caller, dangerous to duplicate) from non-text yields (`server_tool_start`, `tool_call`, `source_url`, `truncated` — all handled idempotently downstream). Only `yieldedText` blocks retries. When Anthropic overloads mid-stream AFTER the model has invoked `web_search` but before emitting text, the retry/fallback chain still fires. The caller's tool-activity UI may briefly show duplicate "Deep Research" entries on retry; acceptable noise.
- **Degraded-graceful exit on text-committed mid-stream errors**: When `isTransientError(err) && yieldedText` inside `streamAgent`, instead of hard-throwing the catch block yields `{ type: "truncated" }` and returns cleanly from the generator. The caller's existing truncated-handling path (already used for max_tokens truncation) preserves partial content, appends a "cut off before it could finish" note, and continues through review. Prevents the entire dispatch from dying when Anthropic fails mid-stream after the model has produced partial text between tool calls. Truncation note wording is generic to cover both causes.
- **Team Lead brief closing via `assembleSynthesisHandoff(briefMode=true)`**: The approved-pipeline brief closing previously had an inline divergent prompt that said "specialist output is visible in chat bubbles above" (false since Sprint 2) and was invoked with zero context — causing "I don't see any specialist work" hallucinations. Rewired to go through the existing `assembleSynthesisHandoff` with a new `briefMode` flag that tightens the length cap from 2-4 sentences to 1-2 sentences. Gives the Team Lead real specialist outputs + history + user message + PCP + memory. The ~95% output-token cost saving is preserved. Deletes ~20 lines of duplicated prompt. The synthesis prompt itself also got a "NEVER say things like 'I don't see any specialist work'" guardrail as belt-and-suspenders.
- **ChatPanel reads `activeProjectId` from store at send time**: `handleSend` reads `useWorkspaceStore.getState().activeProjectId` inside the POST body construction — same pattern as `usePanelStore.getState().executionMode` on the next line. The `projectId` prop was dropped from `ChatPanelProps` and `chat/page.tsx` entirely. Replaced a stale-closure bug where `handleSend`'s `useCallback` deps array omitted `projectId`, causing new conversations to always land in General (via `project_id: null` + `includeUnassigned=true`). Makes the closure bug structurally impossible — no prop, no closure capture.
- **Merged team_lead_decision call replaces router + pre-check + decomposition** (Phase 11): ONE Haiku call produces `{ route, briefs, kickoffMessage, title, missingRole }` with full context (PCP + memory + workspace summary + roster with triggers + archetype reference). `assembleTeamLeadDecision` + `parseTeamLeadDecision` in `prompt-assembler.ts`; `teamLeadDecision()` helper + `TEAM_LEAD_DECISION_MODEL` const in `orchestrator/index.ts`. `router.ts` + the pre-check block in `handleDirect` deleted entirely. Eliminates the asymmetric-context pattern the audit identified: previously the router committed to a specialist with no PCP/memory/workspace, the pre-check only fired on `direct`, and decomposition couldn't re-route. Now one decision point sees everything.
- **TRELLIS_ROUTING_MODEL env var for one-line model swap** (Phase 11): `const TEAM_LEAD_DECISION_MODEL = process.env.TRELLIS_ROUTING_MODEL ?? "claude-haiku-4-5-20251001"`. Matches the existing top-of-file constant idiom in `agent-execution/index.ts`. Swap to Sonnet with `TRELLIS_ROUTING_MODEL=claude-sonnet-4-20250514` in Vercel env vars — no code change, no redeploy needed beyond the env var edit. Cold-start log prints the active model: `[orchestrator] TEAM_LEAD_DECISION_MODEL=… (default|from TRELLIS_ROUTING_MODEL env var)`.
- **RoutingContext bundle replaces multi-parameter threading** (Phase 11): One `RoutingContext` interface (in `orchestrator/types.ts`) built once at the top of `handleMessage` containing message, history, PCP sections, `priorWorkByAgent`, workspace handoff/summary blocks, `workspaceContext`, `lastAgentId`, `executionMode`, and a just-in-time `getAgentMemoryBlock` closure. Threaded into `handleDirect`, `handleSingleAgent`, `handleTeam`, and the merged `teamLeadDecision` call. Eliminates the 12+ positional parameter signatures that grew organically. Makes it structurally impossible for one decision point to see different context than another.
- **runId envelope on every streaming SSE event** (Phase 11): Required `runId?: string` field on `agent_start`, `text`, `agent_text`, `agent_done`, `tool_activity`, `source_url`, `task_status`, and `decomposition`. Panel store `SpecialistTab` rekeyed by composite `(runId, agentId)` — tabs from multiple runs can coexist in memory; UI components filter by `activeRunId` before rendering. `hydrateFromRun` now MERGES tabs (removes existing tabs for that runId, adds fresh ones) instead of REPLACING the entire array — fixes the tab-switch corruption bug where clicking a different run pill mid-stream wiped the streaming tabs and let subsequent events corrupt the hydrated run's display.
- **handleSingleAgent silent fallback killed** (Phase 11): Previously `team.agents.find(...) ?? specialists[0]` silently routed invalid agentIds to whichever specialist was first in the roster — on the default Content Team that's Riley (Researcher), which is almost certainly how "make the blog post less AI-sounding" got dispatched to Riley instead of Casey or Morgan. Now invalid agentId → `[orchestrator] final dispatch: agent=<none> via=fallback` warning log + degrades to `handleDirect`. New `dispatchSource` parameter (`"router" | "precheck" | "team-downgrade"`) is included in the final-dispatch log so future routing bugs are diagnosable from Vercel function logs.
- **Skeleton-first workspace UX** (Phase 11): New `workspace_open` SSE event yielded as the FIRST event in `handleMessage`, before any routing work. ChatPanel's handler calls `openSkeletonRun({ userMessage })` which flips `skeletonMode=true` in `panel-store` and opens the panel. `TaskPanel` checks `skeletonMode` first and renders `<TaskPanelSkeleton />` — user's request prominently at top, "your team is planning this…" header with existing `task-pulse` keyframe, 3 generic skeleton cards. When `decomposition` arrives, ChatPanel calls `exitSkeletonIntoRealRun(runId)` which atomically flips `skeletonMode=false` + `beginNewRun(runId)` in one React commit — crossfade from skeleton to real cards. On `workspace_close` (direct route), `closeSkeletonGracefully()` fades the skeleton and `closePanel()` if `runHistory.length === 0`. `skeletonMode` is NOT in `partialize` — refresh never rehydrates into skeleton limbo. Net effect: workspace panel visible in ~200ms regardless of routing latency. Greenhouse Minimal compliant (CSS-only, reuses existing Skeleton primitive + task-pulse keyframe).
- **Haiku validation corpus** (Phase 11): 10-entry JSON corpus at `src/lib/orchestrator/__tests__/routing-corpus.json` covering the Riley-vs-Morgan canary, trigger-domain mismatch, confirm pattern, gap detection, and workspace-pin direct-question cases. Vitest runner at `routing-corpus.test.ts` gated behind `ROUTING_CORPUS=true` env var so CI skips it by default. Run locally with `ROUTING_CORPUS=true npm test -- routing-corpus` against real Haiku (or whatever `TRELLIS_ROUTING_MODEL` points at). Passing bar: ≥9/10. Cost: ~$0.005 per Haiku run, ~$0.05 per Sonnet run. Failure path: swap to Sonnet via env var and re-run.
- **Database-backed checkpoint polling** (Sprint 1): On Vercel serverless, the SSE handler and a checkpoint POST handler are different function invocations that don't share memory. Polling `workflow_runs.checkpoint` every 2s is the simplest reliable coordination mechanism. ~2s max perceived latency after the user clicks, which is fine for a review pause where the user spends 10-60s reading output. The "check first, then sleep" poll loop order eliminates lead-in delays — in tests (where the mock auto-continues) the loop resolves immediately.
- **3-minute checkpoint timeout** (Sprint 1): Vercel's `maxDuration` is 300s. A sequential pipeline (specialist 30s + checkpoint 180s + specialist 30s + checkpoint 180s + review 15s) could exceed 300s with 5-minute timeouts. 3 minutes gives headroom for two sequential checkpoints. `maxDuration=300` exported from the chat route.
- **`assembleRevisionHandoff` reused for user-initiated revisions** (Sprint 1): The existing revision mechanism (used by the team lead's review step) already builds the right envelope: original output + feedback + "revise your output" instruction. User-initiated revisions (from the Revise checkpoint button) use the same function, prefixed with "User feedback: ".
- **Max 2 revision rounds per checkpoint** (Sprint 1): After 2 revisions of the same specialist at the same checkpoint, auto-continue to prevent infinite loops. The user can still give feedback on the next message.
- **`workflow_runs.checkpoint` jsonb column** (Sprint 1): Single column holds the active checkpoint record (agentId, agentName, phase, stepIndex, totalSteps, createdAt, decision). `decision` is null while waiting, populated when the user responds. Overwritten on each new checkpoint (only one active per run). No index needed — reads are always by primary key.
- **`held` status now actively used** (Sprint 1): Previously forward-declared but never written. Now set by `awaitCheckpoint` and cleared when the decision arrives or timeout fires. `abandonStaleRunning` extended to clean up both `running` and `held` runs older than the threshold.
- **Update CHECK constraints alongside new enum values** (Sprint 2 lesson): PostgreSQL CHECK constraints that whitelist specific values must be widened in the SAME migration that introduces a new value. `20260416_008` added the `gap_archetype` column + `awaiting_gap` status in app code but left the `workflow_runs_status_check` constraint whitelist from `20260413_001` untouched. Every `createRun` with the new status failed silently for 5 rounds of debugging because `handleGapBlock`'s try/catch swallowed the violation. Fix: migration `20260418_001_workflow_runs_status_check_awaiting_gap.sql` drops and re-adds the constraint with the full current set (`running`, `held`, `awaiting_gap`, `done`, `cancelled`, `abandoned`). Always grep for `CHECK.*IN.*(<column>)` before adding a new enum value to an existing TEXT column.
- **Adaptive interview + per-archetype discovery modules** (Sprint 2): `interview-modules.ts` holds pure-data discovery guidance per archetype (Researcher: sources + verification habits; Writer: voice + audience; Analyst: data sources + output format; Strategist: decision cadence + frameworks). `buildInterviewSystemPrompt` in `interview-prompt.ts` merges the relevant module's topics into the interview prompt at runtime. Sonnet's interview can now probe domain-specific context without the prompt having to enumerate every archetype's concerns inline. Keeps the prompt short AND the interview deep.
- **PCP richer + extraction flows inline** (Sprint 2): 7 new PCP sections via migration `20260416_006_pcp_new_sections.sql` (`operating_rhythms`, `dependencies`, `friction_points`, `quality_standards`, `delegation_boundaries`, `mental_models`, `tools_and_systems`) capture operational reality, not just preferences. The interview's `extract_data` tool call includes a `contextSection` field; when Sonnet identifies a PCP-worthy learning it populates that section inline during the conversation. `PcpLearningIndicator` component shows the user which sections were populated. Memory-update pathway (chat → PCP) is still open (Sprint M), but the onboarding path now produces a deep PCP from the start.
- **Settings page with account reset + onboarding replay** (Sprint 2): `/settings` exposes account actions — full data wipe (via `user.resetAccount`) + guided onboarding replay (re-runs the team-lead interview + first specialist creation). `ConfirmationDialog` component handles destructive actions with Greenhouse Minimal styling. `users.display_name` column added via migration `20260416_007_users_display_name.sql` + optional field in sign-up flow.
- **Bug 7 auto-resume via awaiting_gap workflow_runs + DB-backed fallback** (Sprint 2): `handleGapBlock` in orchestrator persists the stranded task as `workflow_runs` row (status=`'awaiting_gap'`, `gap_archetype` populated, `user_message` saved). Interview finalize queries `findPendingGapRuns({ userId, archetype })` and emits `resume_available` SSE event with `{ runId, conversationId }`. Interview page builds `/chat?conversation=X&resume=<runId>` navigation; ChatPanel's resume-read effect picks up the param, persists to `sessionStorage` for refresh safety, and shows `ResumeBanner` with 3-second countdown before POST-ing resume. User never re-types their request. DB-backed fallback in `loadMessagesAndHydrateWorkflow` queries `/api/team` + scans for awaiting_gap runs with matching archetype → triggers ResumeBanner even if URL propagation breaks. Structurally robust: URL, SSE, sessionStorage, or the R3-D intro gate can each fail and the fallback catches it. Functional `setResumeRunId((prev) => prev ?? resumable.id)` prevents double-firing.
- **Archetype case-normalization at every boundary** (Sprint 2): Sonnet's `extract_data` tool call for `archetype` is instructed (not enforced) to use lowercase IDs. If it ever title-cases "Writer", downstream features that key on archetype (memory-type selector, tool resolution, pipeline detection, findPendingGapRuns) silently degrade. Fix: `finalizeInterview` in `agent-management/index.ts` lowercases + validates against the `ARCHETYPES` enum before insert (throws if invalid — loud fail instead of silent corruption). `workflow.createRun` + `findPendingGapRuns` + `handleGapBlock` all normalize at their boundary too. `capitalizeFirst` hardened to lowercase input first.
- **`handleDirect` emits `workspace_close` at completion** (Sprint 2): Previously only the routing-level direct branch emitted the event. The `handleDirect`-level emit covers two cases Round 2's routing-level close missed: (a) `handleDirect` reached as a fallback from `handleSingleAgent` (invalid agentId Phase 11 path) where a prior `workspace_open` may have fired, (b) panel hygiene when user had the panel open from a prior run and then sent a direct-route message. Client handler is idempotent.
- **Resume-load defers finalize to after dispatch success** (Sprint 2): Previously `handleMessage` finalized the resumed gap run (`status: "abandoned"`) BEFORE the decision call. If Haiku threw in the next 500ms, the `awaiting_gap` row was gone and the original task was lost. Now captures `resumedGapRunId`, defers, and finalizes AFTER the dispatch `yield*` completes in the try block. Catch block preserves the gap run so the user can retry.

---

## File Structure Reference

```
src/
  lib/                    → Backend modules (modular monolith)
    modules.ts            → Composition root (wires everything) ✅
    agent-execution/      → LLM calls via Anthropic SDK (ONLY module touching SDK) ✅
    orchestrator/         → Layer 1: intent routing + handoffs + review ✅
      types.ts            → OrchestratorEvent (with runId envelope), RoutingContext, HandoffEnvelope, WorkspaceRunContext, TeamLeadDecisionResult, etc.
      prompt-assembler.ts → Handoff envelopes + assembleTeamLeadDecision (Phase 11 merged call) + review/revision/synthesis assembly + buildMemoryBlock (800-token budget)
      memory-selector.ts  → Per-agent archetype-aware memory type filtering + MEMORY_TOKEN_BUDGET constant
      utils.ts            → Shared utilities (extractJson)
      index.ts            → createOrchestrator() factory + TEAM_LEAD_DECISION_MODEL const (TRELLIS_ROUTING_MODEL env override) + teamLeadDecision() helper + reviewAndSynthesize
      __tests__/routing-corpus.json       → 10-entry Haiku validation corpus (ROUTING_CORPUS=true gated)
      __tests__/routing-corpus.test.ts    → Validation runner against real Haiku/Sonnet
    templates/            → Hardcoded team/agent configs ✅
      content-team.ts     → Riley, Morgan, Casey + directAnswerPrompt
    shared-types/         → Types shared across modules (TeamTemplate, AgentTemplate) ✅
    supabase/             → Auth client utilities (browser, server, middleware, get-user) ✅
    user/                 → User identity (ensureUser, ensureUserByAuthId, linkAuthToAnonymous) ✅
    team/                 → Team CRUD + Content Team seeding ✅
    conversation/         → Message persistence + conversation CRUD ✅
    agent-management/     → Agent CRUD + Interview ✅
      interview-prompt.ts → Meta-prompts for team lead + specialist interviews (adaptive per-archetype — Sprint 2)
      interview-modules.ts → Per-archetype discovery topics + probe guidance (pure data, Sprint 2)
      extraction.ts       → Parse [EXTRACT: {...}] markers (incl. contextSection, agentStructure)
      archetypes.ts       → 7 archetype definitions (incl. team_lead)
    context-profile/      → Personal Context Profile (PCP) — 7 sections ✅
      index.ts            → createContextProfileModule() factory
      types.ts            → ContextSection, SectionKey, module interface
      sections.ts         → Section definitions (display name, description, frequency)
    embedding/            → Voyage AI text embeddings for semantic memory search ✅
      index.ts            → createEmbeddingModule() factory (voyage-3-large, 1024 dims)
    session/              → Server-side session tracking + token usage ✅
      index.ts            → createSessionModule() factory (2hr timeout, touchSession, logTokens)
      types.ts            → Session, SessionModule interfaces
    memory/               → Lessons, Knowledge, Habits, Decisions + hybrid retrieval ✅
      index.ts            → createMemoryModule() factory (saveMemory, getRelevantMemories, CRUD)
      types.ts            → Memory, ScoredMemory, MemoryType, MemoryModule interfaces
    tools/                → Tool resolution per archetype (web search, Exa, task families) ✅
      index.ts            → createToolsModule() factory
      types.ts            → ServerTool, CustomTool, AgentToolConfig, TaskFamily, ToolsModule
      registry.ts         → resolveTools(), buildDefaultConfig() — allowed_callers: ["direct"] set here
      exa.ts              → Exa SDK client wrapper + tool executor
    project/              → Project CRUD + default "General" project ✅
      index.ts            → createProjectModule() factory
      types.ts            → Project, ProjectModule interfaces
    realtime/             → SSE for Execution Theater — future
    db/                   → Supabase client connection + reference schema ✅
  stores/
    workspace-store.ts    → Zustand store for sidebar/project state (persisted to localStorage) ✅
    panel-store.ts        → Zustand store for workspace panel state (persisted to localStorage) ✅
  app/                    → Next.js pages + API routes (routes ARE the adapter)
    api/chat/route.ts     → Chat endpoint — SSE adapter, user/team/conversation setup ✅
    api/interview/        → Interview start, message, finalize endpoints ✅
    api/conversations/    → Conversation list, create, delete, move between projects ✅
    api/team/             → Team endpoints + has-team-lead check + introduce agent ✅
    api/projects/         → Project CRUD (list, create, rename, delete) ✅
    api/memories/         → Memory CRUD + confirmation/dismissal ✅
    api/session/end/      → End active session ✅
    api/checkpoint/[runId] → Sprint 1 HITL: POST endpoint for checkpoint decisions ✅
    api/cron/             → Session cleanup cron ✅
    auth/callback/route.ts → Supabase Auth callback (email confirmation + future OAuth) ✅
    login/page.tsx        → Login page (email/password, Greenhouse Minimal design) ✅
    chat/page.tsx         → Chat page with sidebar layout ✅
    chat/error.tsx        → Error boundary for chat ✅
    interview/page.tsx    → Interview page (full-screen, split panel: chat + live card preview) ✅
    interview/error.tsx   → Error boundary for interview ✅
    team/page.tsx         → Team roster with sidebar layout (trading card grid + detail panel) ✅
    team/error.tsx        → Error boundary for team ✅
    settings/page.tsx     → Settings (account reset + guided onboarding replay) — Sprint 2 ✅
    page.tsx              → Landing page (public) ✅
  middleware.ts           → Route protection + auth token refresh ✅
  components/
    sidebar/              → Collapsible sidebar navigation ✅
      Sidebar.tsx         → Main sidebar (expanded + collapsed views, always-mounted)
      SidebarLayout.tsx   → Layout wrapper for authenticated pages (three-column: sidebar + main + panel)
      ProjectSwitcher.tsx → Project dropdown with inline create
      ConversationList.tsx → Recent conversations with delete, skeletons
      TeamList.tsx        → Agent list with archetype colors, skeletons
      UserArea.tsx        → User initials + sign out
    workspace/            → Workspace panel components ✅
      WorkspacePanel.tsx  → Resizable right panel (280-900px, drag handle, project name header)
      TaskPanel.tsx       → Task brief cards with Framer Motion stagger reveal (checks skeletonMode first)
      TaskPanelSkeleton.tsx → Skeleton-first placeholder (user message + "planning…" pulse + 3 gray cards) — Phase 11
      TabBar.tsx          → Filter-by-activeRunId composite-key tab bar
      SpecialistTabContent.tsx → Composite (runId, agentId) tab lookup, markdown stream, source pills
      RunHistoryStrip.tsx → Run history pills with inline title edit
      CheckpointBar.tsx  → Sprint 1 HITL: Continue/Revise buttons + countdown timer
    chat/                 → ChatPanel, MessageInput, MessageBubble, ResumeBanner (Sprint 2 auto-resume) ✅
    interview/            → InterviewChat, LiveCardPreview, ArchetypePicker, PcpLearningIndicator (Sprint 2) ✅
    settings/             → ConfirmationDialog (destructive-action confirmation) — Sprint 2 ✅
    ui/                   → shadcn/ui components + Skeleton ✅
docs/                     → Historical only (all active docs consolidated in this CLAUDE.md)
```
