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

---

## Reference Docs (read on demand)

These docs are NOT auto-loaded. Read them when the current task calls for it.

| When you need... | Read |
|---|---|
| Why a decision was made / past trade-offs | `docs/design-decisions.md` (tagged by topic: `[routing]`, `[memory]`, `[auth]`, `[ui/workspace]`, `[cost]`, `[tools]`, `[streaming]`, `[prompts]`, `[database]`, `[interview]`, `[sessions]`, `[projects]`, `[modules]`, `[workflow]`, `[hitl]`, `[testing]`) |
| What shipped in a specific phase or sprint | `docs/build-history.md` |
| What's next / active sprint plan | `docs/roadmap-post-phase11.md` |
| Sprint M memory upgrade detail | `docs/sprint-m-memory-upgrade.md` |
| Routing audit that drove Phase 11 | `docs/orchestration-audit.md` |
| Strategic positioning / narrative lens | `docs/positioning.md` |
| Original product vision | `trellis-prototype-plan.md` |

**How to use `design-decisions.md`:** Each decision has a tag and phase/sprint reference. ⭐ marks live invariants (also summarized below). Search by tag (e.g., `[memory]`) for topic scan.

**How to use `build-history.md`:** Indexed by phase. Jump to `#phase-N` or `#sprint-N` for the full story. The last 3 sprints live in "Recent Changes" below; older phases have been moved here.

---

## Current State (2026-05-31)

- **Last shipped**: Workstream A — safe perf batch (1 commit `f730a0c`, 2026-05-31). A1 embed-once: the memory query is embedded a single time in `loadRunContext` and threaded via `RunContext.memoryQueryVector` to all 6 retrieval call sites (6 Voyage embeds → 1 per multi-wave run; graceful-degrade preserved; reuse decision = pure `shouldReuseQueryVector`). A2 bundle: `WorkspacePanel` (shared layout) + `SharedMemory` (`/memory`) lazy-loaded via `next/dynamic`, `/memory` route JS → ~505 B; `@next/bundle-analyzer` behind `ANALYZE=true`; NO `optimizePackageImports` (broke the WDK vm bundle — see WDK Orchestrator invariant). A3: removed 8 hot-path `console.log`s (prompt-assembler ×2, ChatPanel ×6). **Surfaced during preview testing**: the engine makes TWO serial LLM calls for even a plain greeting (routing call → answer call) — that's the dominant ~11s latency, NOT the embed work A1 fixed. It's the Tier-2 #1 engine-serialism re-architecture; routed to the deferred engine-collapse brainstorm (collapse route+answer for simple messages), NOT patched here. Prior: Memory cron-fix interlude (11 commits, 2026-05-04).
- **Prior — Memory cron-fix interlude** (11 commits, 2026-05-04). Sprint commit + 10 same-day quality follow-ups driven by real-traffic testing on prod. Original sprint (b684a78): pg_cron migration, 50→200 cap, auto-eval framework, consolidator-supersede branch, agent lens v1, workspace passage shortening. UI iterations (10d59a7 → 4ea3e4b → b563559 → 341635b): collapsed agent lens to compact rows under each agent pill with watercolor-brushstroke top edge; pill threshold dropped 30→1 so sparse accounts see the rollup. Memory-quality fixes (0209631 → a6fdc08 → a6a8977 → 774e7f5): consolidator SUPERSEDE-vs-ADD prompt sharpened (same-artifact-type = same theme + within-batch dedup); parent-exclusion at consolidator input (already-parented raw memories don't recycle into new consolidations every cron tick); review-extraction ABOUT_USER vs ABOUT_WORLD prompt sharpened with decisive test ("would this be true without this user?") + hard-rule list of always-WORLD categories; reconciler RRF gate dropped 0.5→0.1 to catch raw-tier near-duplicates that previously slipped through. Backstop tooling (d1729ed + 7f84785): admin /api/admin/memory-cleanup endpoint with classify (ABOUT_USER vs ABOUT_WORLD) and dedup (per-agent batch) modes, dry-run by default; middleware updated to allow /api/admin/* through (CRON_SECRET bearer in handler).
- **Next**: Sprint 4 — Tool Registry Refactor. (Engine-collapse brainstorm carries the chat-latency fix — the two-serial-LLM-calls-per-greeting cost; see Last shipped.)
- **Tests**: 926 + 21 skipped + 10 todo (957 total). **Modules**: 12 active Layer 2.
- **Sprint sequence**: ✅ Sprint 3 (projects, shipped) → memory cron-fix interlude → 4 (tools) → 5 (runtime) → 6 (Drive) → 7 (write + integrations) → V (agent↔user verification) → BM-Core → M.5 → BM-Graph. Conditional parallel-track: Sprint X (briefId), Piece 7 (interview rewrite). Master plan: `~/.claude/plans/ok-ya-let-s-run-witty-tiger.md` + `docs/roadmap-post-phase11.md`.
- **Active gaps**: see "Active Known Gaps" below.

---

## Architecture Philosophy

### Modular Monolith

The backend is a two-layer modular monolith:

**Layer 1 — Orchestrator**: The brain. Receives user input, resolves intent, coordinates module calls, manages workflows.

**Layer 2 — Feature Modules**: Independent modules with clean typed interfaces. Currently 12 active (agent-execution, agent-management, context-profile, conversation, db, embedding, memory, session, team, templates, tools, user, workflow, project). Planned: progression, realtime, analytics.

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
- **Durable workflows**: Vercel Workflow DevKit (`workflow` + `@workflow/next`, GA 2026-04-16) — the only orchestrator path; the legacy async-generator orchestrator was retired in Stage 4 / Chunk 3 (2026-04-27)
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

## Live Invariants

Rules agents will break if they forget them. **Each invariant is a one-liner. Full rationale + history in `docs/design-decisions.md`** (⭐ entries by tag).

### Modules & Architecture
- Layer 2 modules NEVER import each other. Coordination belongs in the orchestrator.
- Every module: `createXModule(db) → XModule` factory. Plain typed I/O, side effects inside.
- `src/lib/modules.ts` is the composition root — single source of truth for wiring.
- Silent catch blocks forbidden. Use `.catch(err => console.warn('[scope]', err?.message ?? err))`.
- Supabase RPC error-logging uses `.then(onFulfilled, onRejected)`, NOT `.catch()` — `db.rpc()` returns a `PostgrestFilterBuilder`, errors surface via `result.error` on the fulfilled path; `.catch()` only fires on transport failures and silently misses RPC-level errors. See `[memory]` ⭐.
- `supersedeMemory` uses the atomic `supersede_memory` RPC — never reintroduce JS-side SELECT-then-INSERT-then-UPDATE. Same race class as `setTaskStatus`. See `[memory]` ⭐.

### Routing
- ONE merged `team_lead_decision` Haiku call produces `{ route, briefs, kickoffMessage, title, missingRole }`. NO separate router/pre-check/decomposition calls.
- Model swap via `TRELLIS_ROUTING_MODEL` env var. Default: `claude-haiku-4-5-20251001`.
- **`team_lead_decision` runs at `temperature: 0`** (Tier 0.4, 2026-05-02). HAR1 vs HAR2 captured the same prompt producing different routes; routing is a finite-output classification problem and shouldn't sample creatively. Set via `AgentConfig.temperature` at the `decideRoute` call site. See `[routing]` ⭐ Tier 0.4.
- **Two-seam routing eval coverage** (Tier 0.6, 2026-05-02). Stub mode (`route-classification.test.ts`) replays hand-authored stubs through `assembleTeamLeadDecision` + `parseTeamLeadDecision` on every commit — catches code regressions in the assembler/parser. Live mode (`routing-corpus.test.ts`, opt-in via `ROUTING_CORPUS=true ANTHROPIC_API_KEY=...`) issues real Haiku calls — catches prompt + model-version regressions. Single corpus JSON shared by both. Don't reintroduce inline assertion logic in stub mode; reuse `assertFixtureMatch` from `route-replay-helpers.ts`. See `[testing]` ⭐ Tier 0.6.
- `missingRole` is REQUIRED on every classification (use `"none"` for no gap).
- Every streaming SSE event carries a `runId` envelope. Panel store tabs rekeyed by `(runId, agentId)`.
- `handleSingleAgent` does NOT silently fall back to `specialists[0]` on invalid agentId — log warning + degrade to `handleDirect`.
- Review step gets full conversation history + all PCP sections + task briefs.
- **One brief per agentId per dispatch.** Three-layer enforcement: prompt instructs Haiku to combine multi-task asks into one brief; `parseTeamLeadDecision` dedupes with warn-log; `planDispatchWaves` tracks `placed` by brief INDEX (not agentId Set). Don't reintroduce agentId-Set placement tracking — silently breaks Kahn termination invariant. True parallel-same-agent is Sprint X (briefId addressable). See `[routing]` ⭐ Chunk 1.5.
- **`missingRole` is archetype-PRESENCE only** — NOT name-mismatch (user says "Riley", team has Maya/Researcher → use Maya, missingRole="none") and NOT headcount-shortfall (user wants 2 researchers, team has 1 → combine, missingRole="none"). See `[routing]` ⭐ Chunk 1.5.
- **`assembleTeamLeadDecision` MUST receive `executionMode`** — kickoff phrasing must match runtime mode. AUTO → describe parallel waves truthfully; INTERACTIVE → describe sequential hand-back. Mode framing lives in `variableSuffix` so the per-team prompt-cache prefix stays shared across toggles. Default everywhere is `"interactive"` (load-bearing on-ramp); never silently flip to auto. See `[hitl]` ⭐ Sprint exec-mode-ux.

### Memory
- Memory token budget: **800 tokens** (`MEMORY_TOKEN_BUDGET` in `memory-selector.ts`). Lessons first, low-confidence capped at 5.
- Each archetype gets a filtered memory-type subset (see `memory-selector.ts`).
- Embeddings: Voyage AI `voyage-3-large`, 1024 dimensions.
- **Closed-vocab `category` enum** on `memories.category` — 6 values: `voice_and_style | domain_context | factual_preference | process | decision | feedback_pattern`. Enforced by Haiku tool schema (Anthropic API layer) + Postgres CHECK constraint. Adding a 7th category is a deliberate migration, not silent drift. See `[memory]` ⭐ Sprint M Piece 1.
- **Reconciliation gating skips ~70% of Sonnet calls.** Two gates: skip when `source='system_detected'`; skip when top hybrid_search RRF score < 0.5. See `[memory]` ⭐ Sprint M Piece 2.
- **DELETE in reconciliation v1 always converts to `DELETE_SUPPRESSED`** (audited, NOOP-actioned). Operator opt-in via `TRELLIS_MEMORY_ALLOW_DELETE=true` after Sprint M.5 audit-log review. See `[memory]` ⭐ Sprint M Piece 2.
- **Consolidation triggers + 30-min cooldown per (userId, agentId).** Three triggers: active-topic (≥3 same-category raw on saveMemory ADD), volume (≥10 raw), 24h cron backstop. Cooldown ticks even when no patterns warrant consolidation; tracked via `memory_consolidation_attempts` + atomic `mark_consolidation_attempt` RPC. See `[memory]` ⭐ Sprint M Piece 4.
- **`hybrid_memory_search` v3 retrieval boost stack**: base RRF + project_match `+0.3` + tier='consolidated' `+0.4` + agent_id match `+0.15` + provenance `+0.05` (`user_explicit`) / `+0.025` (`user_approved`). **`agent_id` is BOOST, not FILTER** — cross-agent cross-relevance is intentional. Parent-exclusion subquery drops raw memories cited in any consolidated row's `parent_memory_ids`. See `[memory]` ⭐ Sprint M Piece 4.
- **PCP self-evolution: agent-initiated proposals land as `pending_review`.** `proposeUpdateAsAgent` populates `proposed_*` columns; latest overwrites previous pending (one per section). User accepts/rejects via Memory tab → `/api/profile/proposals`. `proposeUpdate` (user-initiated paths) preserves auto-apply. See `[memory]` ⭐ Sprint M Piece 5.
- **Atomic RPCs only for memory mutations.** Never read-modify-write JSONB from JS. `supersedeMemory`, `mark_consolidation_attempt`, `increment_memory_cost` all atomic.
- **Memory is team-wide on the user-facing `/memory` surface.** Per-agent `agent_id` is a retrieval boost (`+0.15` in `hybrid_memory_search` v3), not a UI filter. The shared surface honors the data reality (98%+ NULL `agent_id` as of 2026-04-29 — historical pool predates per-agent attribution) and the system shape (different agents pull different slices of the same shared pool). Per-agent narrative lives on per-dispatch surfaces (italic line + prose passage), not on the agent's profile. Per-agent reorder on `/api/memories/list?agentId=X` is sort-only in v1; full `hybrid_memory_search` boost-only reorder deferred.
- **Consolidation raw-memory cap is 200 per attempt** (`memory/index.ts:consolidateAgent`). Pre-2026-05-03 the cap was 50, which stranded older raw memories on heavy users (Maya at 123 raw → top-50 left 73 unreachable). Sonnet input cost scales linearly; 200 still fits a single tool call (~50K tokens worst case). Beyond 200 needs pre-clustering before Sonnet. See `[memory]` ⭐ memory-cron-fix.
- **Memory consolidation cron runs from Supabase pg_cron + pg_net, NOT Vercel.** Scheduler is the Postgres extension; pg_net.http_get fires the existing `/api/cron/memory-reflection` route in Vercel with `Authorization: Bearer <vault.cron_secret>`. Same pattern for `session-cleanup` and the new `memory-judge`. Pre-deploy: enable extensions, populate `vault.cron_secret`, `ALTER DATABASE postgres SET app.cron_base_url`. `vercel.json` `crons` array MUST stay empty — double-scheduling is the load-bearing failure mode. Audit history lives in `cron.job_run_details` + `net._http_response`. See `[memory]` ⭐ memory-cron-fix.
- **Auto-eval framework: real-traffic LLM-as-judge over sampled retrievals.** Every `searchWithVector` call carrying a `workflowRunId` emits a fire-and-forget `memory_retrieval_events` row. 10% of those flag `sampled_for_judgment=TRUE`. The `/api/cron/memory-judge` cron (00:30 UTC daily) reads the sampled rows from last 24h and asks Sonnet to rate retrieval helpfulness 1-5, name irrelevant_memory_ids, describe missing_memory_signals. Aggregate trend visible via `SELECT * FROM memory_eval_summary;`. Tiny 5-scenario CI stub (`memory-eval-stub.test.ts`) covers JS-side math (computeFinalScore mixing, recency decay, pinned bonus) for hard-regression coverage in CI. **Authoring 30 hand scenarios is NOT the design** — see `[memory]` ⭐ memory-cron-fix.
- **Workspace memory passage spec: 30-60 words, 1-2 paragraphs (not 60-120 / 2-3).** `memory-narrator.ts` VOICE_RULES instructs Haiku to combine related memories into one paragraph; second paragraph only when themes are genuinely unrelated. `NARRATION_MAX_TOKENS=300`. Voice rules (no taxonomy/count leaks, personify, soft provenance) unchanged. See `[memory]` ⭐ memory-cron-fix.
- **`/memory` page agent rollup card surfaces only when an agent pill is selected.** The standalone "What each one keeps in mind" section was removed 2026-05-04 — Kyle's redirection: too much text dumped at once. Replaced by `AgentRollupCard` that renders BELOW the existing `MemoryAgentFilter` pill row and ABOVE the team-wide list, only when `agentFilter !== null`. Visual link to active pill = shared archetype color (pill's left-edge sliver matches card's top-edge watercolor brushstroke gradient — `transparent → archetype-color → transparent`). `AnimatePresence mode="wait"` cross-fades when switching pills. **Team lead INCLUDED** (per the `/api/memories/by-agent` endpoint after 2026-05-04 — Kyle's ask: team lead accumulates consolidated rules too). Empty state (selected agent has 0 consolidated): no card chrome, just an italic warm-stone "{Name} is still learning how you work" line. The standalone `AgentLens` + `AgentLensStack` components were deleted. See `[memory]` ⭐ memory-cron-fix.
- **Consolidator sees existing consolidations + can SUPERSEDE.** `consolidateAgent` fetches existing tier='consolidated' memories for (userId, agentId) and passes them to Sonnet. Sonnet's tool schema gained an optional `supersedesConsolidatedId` field; when set, the caller dismisses the old row (status='dismissed') and saves the new row with `parent_memory_ids = UNION(old.parents, new.parents)` — preserves raw-parent exclusion in retrieval. Three-layer enforcement: prompt instructs Sonnet to prefer SUPERSEDE over ADD when in doubt; `parseConsolidationItem` validates id is in `existingConsolidated` set (drops invalid ids → ADD path); per-batch dedupe prevents two consolidations from superseding the same existing row in one Sonnet call. Without this, repeat consolidation passes covering the same theme produced near-duplicate rules — the noise the auto-eval framework would otherwise flag. See `[memory]` ⭐ memory-cron-fix.
- **Consolidator's SUPERSEDE-vs-ADD prompt anchors on artifact type.** "Same artifact type or same activity = SUPERSEDE, regardless of surface wording" + within-batch dedup ("never return two new consolidations in the same response that both apply to the same artifact type"). Worked examples cover LinkedIn-vs-LinkedIn, social-media-vs-social-media. Prompt also enforces "merged rule MUST preserve all specifics from both old and new evidence — don't summarize away the details." See `[memory]` ⭐ memory-cron-fix (2026-05-04 follow-up).
- **Parent-exclusion at consolidator input.** `consolidateAgent` filters raw memories to exclude those already cited as `parent_memory_ids` in any existing consolidated row for the same (user, agent). Mirrors the parent-exclusion subquery in `hybrid_memory_search` v3 — same invariant, applied at consolidation input. Without this, the same raw memories recycle into new consolidations every cron tick (Kyle's 2026-05-04 diagnostic: Shakespeare had 6 consolidated rules across 3 runs covering 2 themes). See `[memory]` ⭐ memory-cron-fix (2026-05-04 follow-up).
- **Reconciler RRF gate threshold is 0.10, NOT 0.50.** Sprint M Piece 2 launched at 0.5, calibrated for consolidated-tier matches that ride the +0.4 consolidated boost (~0.6+ scores). For raw-tier matches with no consolidated boost — top-match math is base 0.033 + agent 0.15 + provenance 0.05 = ~0.23 — the gate almost never cleared 0.5, so raw-tier near-duplicates ("user wants word counts" × 5 wordings) all got ADD'd. Threshold dropped to 0.10 (2026-05-04) so any match with at least agent attribution + provenance triggers reconciliation. Cost scales ~3x but reconciliation IS the dedup layer; running it more is correct for non-system_detected sources. `TRELLIS_MEMORY_RECONCILER_MODEL` env-swappable to Haiku if cost becomes load-bearing. See `[memory]` ⭐ memory-cron-fix (2026-05-04 follow-up).
- **Review-extraction filters ABOUT_USER vs ABOUT_WORLD via the decisive test.** `assembleReviewHandoff` system prompt asks Sonnet for each candidate: "If this user were removed from the picture entirely, would this fact still be true? If YES → ABOUT_WORLD, do not extract." Plus a hard-rule list of always-WORLD categories: encyclopedic facts, hardware specs, market data, regulatory, scientific findings, software/API docs. Without this, research findings ("llamas are camelids", "MacBook M5 Pro thermals", "Lorazepam half-life") were leaking into memory and consuming the 800-token budget that should be carrying user preferences. See `[memory]` ⭐ memory-cron-fix (2026-05-04 follow-up).
- **`/api/admin/*` is public-prefix in middleware** (matches `/api/cron/*` pattern). Routes do their own auth via `CRON_SECRET` bearer header. Without this, admin tools (e.g., `memory-cleanup`) get redirected to `/login` by Supabase auth middleware before the handler runs.

### Tools
- Anthropic server tools (`web_search_20260209`, `web_fetch_20260209`) MUST include `allowed_callers: ["direct"]` for Sonnet 4. Cast to `Anthropic.Messages.ToolUnion`.
- Empty `tool_config` (`{}`) falls through to archetype defaults — don't treat as "all flags false".
- Synthesis step has NO search tools.
- Exa 30s timeout via `raceWithSignal(promise, callerSignal, 30_000)` in `tools/exa.ts`. `ToolExecutor` signature includes `signal?: AbortSignal`. Researcher archetype only.

### Prompts

Most invariants here cite `[prompts]` ⭐ entries for full rationale + history.

- NEVER mention "training data" or training cutoffs in user-facing text. Exa search is the differentiator.
- Team lead base prompt prohibits promising to restart/re-dispatch/re-run — it generates text, can't control execution.
- Trellis `## Platform Context` injects via `compileSystemPrompt()` — prevents Microsoft Trellis confusion.
- Archetype behavioral protocols injected at runtime, NOT stored in DB. Update `archetypes.ts` and every agent gets it immediately.
- **`SPECIALIST_GUARDRAIL` is single source of truth for cross-archetype specialist rules.** Six bullets in `prompt-assembler.ts`. Per-archetype protocols MUST NOT duplicate.
- **Silent-substitution rule applies to ALL user-facing surfaces.** Specialist: `SPECIALIST_GUARDRAIL` bullet 1. Team lead direct: `buildBaseDirectPrompt`'s "## When you can't verify a user-named specific". Same rule, different voice — structural inheritance, not copy-paste. See `[prompts]` ⭐.
- **Verification discipline shape lives in `SPECIALIST_VERIFICATION_PROTOCOL` (one shared block); archetype-specific triggers + examples in `archetypes.ts`.** Cross-archetype dedup test in `prompt-assembler.test.ts` guards drift. See `[prompts]` ⭐.
- **Instruction hierarchy preamble in `SPECIALIST_GUARDRAIL`**: (1) Specialist Rules > (2) archetype protocol > (3) Verification Protocol > (4) brief > (5) PCP/memory. Brief scopes WHAT, doesn't override HOW.
- **`SPECIALIST_VERIFICATION_PROTOCOL` injected ONLY by specialist assemblers** (`assembleAgentHandoff`, `assembleRevisionHandoff`) — never by `compileSystemPrompt` or team-lead surfaces.
- Don't weaken Class A/B verification to single-keyword gating. Subject-level triggers + default-to-Class-A + cross-domain examples.
- **Methodology rules lead with the answer, anchor in method.** Analyst + Strategist: recommendation BEFORE framework. Only invert when methodology IS the deliverable.
- **User-provided data/constraints/specs are PRIMARY; external sources SECONDARY.** Three cases: user-provided → source of truth; external needed → search + verify; mixed → user's numbers for their data, search only for comparison.
- CRITICAL markers reserved for must-not-fail rules — don't inflate. `assembleTeamLeadDecision` uses CRITICAL only for temporal-qualifier preservation + don't-invent-specifics.
- Before shipping a new archetype `behavioralProtocol` clause, grep the assembler wrappers (`assembleAgentHandoff`/`assembleRevisionHandoff`/`assembleReviewHandoff`/`assembleSynthesisHandoff`) for conflicting language.
- **Team-lead briefs preserve temporal qualifiers VERBATIM** (latest/current/newest/recent/today's/etc.). Don't synonymize, don't genericize.
- **Internal-system identifiers never reach user-facing surfaces.** No vendor names (Anthropic/Voyage/Exa/Supabase → "the AI provider"), no module paths, no raw stack traces. `sanitizeFailureReason` handles failure emits.
- Routing-half of agent↔user verification is ARCHITECTURAL (Sprint V), not a prompt fix. Don't bolt on workarounds.
- **Temporal Context (today's date + reliable knowledge cutoff + months elapsed) injects** into every `compileSystemPrompt` + every team-lead-facing assembler. Insertion: after Platform Context, before PCP. Layer 2 isolation preserved (orchestrator never calls `new Date()` or imports `model-cutoffs.ts`). Project Context (`projectName` + optional `projectBrief`) on the same path. See `[prompts]` ⭐ Chunk 0.6.
- **`MODEL_TRAINING_CUTOFFS` values are *reliable knowledge cutoffs*, not raw training-data cutoffs.** Sonnet 4 = "January 2025"; Haiku 4.5 = "February 2025" — the values Anthropic uses in Claude's own injected prompt. Don't trust model self-report.
- **Memory extraction discipline: review prompt extracts ABOUT_USER only, NOT ABOUT_WORLD.** Research findings live in `workflow_specialist_outputs`, not memory. Per-candidate self-check baked into `assembleReviewHandoff` system prompt with DO/DO NOT examples. See `[memory]` ⭐ Sprint M Piece 3.
- **Review tool dual-tool surface with `tool_choice: "auto"`** — `tools: [submit_review, propose_pcp_update]`. Sonnet may fire one, both, or neither (rare-fallback to `verdict='approve'`). Don't re-force `submit_review`. `propose_pcp_update` `section` bound to closed enum of 14 active PCP keys. See `[memory]` ⭐ Sprint M Piece 5.
- **Review tool `agentId` enum is dynamic per dispatch** — built from `specialistOutputs[].agentId` + `"team_lead"` sentinel. Single source of truth: `briefs[].agentId` = `outputs[].agentId` = the dynamic enum. Sentinel→UUID translates at orchestrator layer before saveMemory. See `[memory]` ⭐ Sprint M Piece 3.

### Voice
- **Voice rules live in `src/lib/voice-block.ts` — single source of truth.** Don't scatter voice/tone language across prompts. Six full-block call sites + prose-archetype slim-block call sites.
- **Two voice surfaces.** (1) Full `buildVoiceBlock(displayName, contextSections)` — name + comm-style + 8 anti-AI-ish rules + identity handling — at conversational team-lead surfaces. (2) Slim `buildSpecialistVoiceBlock(contextSections)` — comm-style + same 8 rules — at prose-archetype specialists only (Writer/Reviewer/Strategist). Researcher/Analyst/Engineer bypass it.
- **Slim voice block returns `{staticRules, communicationStyleLine}` separately by design.** `staticRules` is byte-stable across users (cached prefix); `communicationStyleLine` is per-user (variable suffix). Don't collapse the return shape. `HUMAN_VOICE_RULES` constant is the source of truth for both blocks.
- **Slim block injection lands BETWEEN `SPECIALIST_VERIFICATION_PROTOCOL` and `SPECIALIST_GUARDRAIL`**, only via specialist assemblers. `compileSystemPrompt` does NOT inject the slim block.
- Soft 4500-token system-prompt budget for specialist dispatches via `applyPromptBudgetGuard`. Strips low-confidence memory subsection if over budget. Backstop, not routine.
- **`displayName` threads via `HandleMessageOptions` → `RoutingContext` → assemblers** (conversational only). Orchestrator does NOT import user module — API route fetches and passes in options. Slim specialist block does NOT receive `displayName`.
- `compileSystemPrompt(agent, contextSections, displayName?)` — third param signals "user-facing surface." `undefined` = specialist; `string|null` = conversational.

### Streaming & Reliability
- Streaming always renders Markdown. 80ms throttle.
- `isTransientError` covers overloaded/429/5xx/network errors. Used by `executeAgent` and `streamAgent`.
- **`APIUserAbortError` / native `AbortError` are NEVER transient.** Short-circuited ahead of regex. Network abort regex: `/ECONNABORTED|connection aborted/i` (NOT `/aborted/i`).
- Mid-stream retry gated on `yieldedText` (not `yieldedContent`).
- Transient error after text committed → yield `truncated` and return cleanly.
- Automatic Haiku fallback on Sonnet overload (two retries on primary, then fall back).
- **`AgentConfig.signal` + `ToolExecutor(..., signal?)` + `EmbeddingModule.embed(..., signal?)` are the cancellation surface.** Every WDK step caller wraps in `withStepAbort((signal) => …)`. Voyage has 15s timeout backstop via `AbortSignal.any`.
- **User cancel ≠ failure.** `workflow.ts` top-level catch detects abort via `isUserCancelError` → `finalizeRunStep("cancelled")`. No `run_failed`, no retry button.
- **Failure SSE emits sanitized.** `handleFailureStep` runs `sanitizeFailureReason(reason)` before `run_failed`. Strips module-prefix tags, vendor names → "the AI provider", maps 401/429/5xx/network/parse to friendly copy.
- **Realtime terminal transitions DO NOT trigger reconnect stream.** `handleRealtimeStateChange` short-circuits via `isTerminalRunStatus`. Non-terminal transitions still reconnect.
- **SSE event handlers must be idempotent under replay** (mount-reconnect always uses `startIndex=0`):
  - `task_status=running` clears the checkpoint ONLY on genuine revision transitions (inside `existing.status === "done"` guard).
  - `checkpoint` event classification differs by reconnect context. `skipCheckpointReplay: true` ONLY in checkpoint-resolve `useEffect`.
  - Status-row handlers (`gap_suggestion`, `memory_saved`, `memory_suggestion`) MUST derive `setMessages` row id from server-stable key (`pendingRunId`, `memoryId`), NOT `uuid()`.
- **5 Memory tab SSE event types** follow stable-derived-id pattern: `memory_learned`/`applied`/`reconciled`/`consolidated`/`pcp_proposal`. Dedupe by `(kind, id)`. `memoryEvents` capped 200 per project, NOT persisted to localStorage. Don't reintroduce uuid()-keyed memory event rows. See `[memory]` ⭐ Sprint M Piece 6.
- **Server-side `/api/chat/stream` filter re-reads run state AT EVENT TIME**, never at stream-open. `isStaleCheckpointEvent` matches on `stepIndex`.
- **SSE `messageId` for logical-identity messages MUST equal DB `messages.id`.** Use `messageIdFor(kind, runId, agentId?, revision?)` from `src/lib/uuid.ts` (deterministic UUIDv5). Don't reintroduce partial UNIQUE index on `(conv, run, agent_id-coalesced, role)`.
- **System prompt MUST split into static prefix (cache_control: ephemeral) + variable suffix (uncached).** `AgentConfig.systemBlocks: { staticPrefix, variableSuffix }`. **Static carries**: archetype protocol, Platform Context, slim voice `staticRules`, `SPECIALIST_VERIFICATION_PROTOCOL`, `SPECIALIST_GUARDRAIL` (+ team-lead `directPrompt` + roster + Decision Framework + Examples on the routing surface). **Variable carries**: agent identity, Temporal/Project Context, memoryBlock, PCP, comm-style line, full `buildVoiceBlock`, workspaceSummary. **Putting volatile content in cached prefix breaks caching for the WHOLE request.** Tools also cache: LAST tool entry gets `cache_control: ephemeral`. **`assembleTeamLeadDecision` follows the same split** post Tier 1.1 (2026-05-02): static = team-stable framework (directPrompt + roster + Archetype Reference + Decision Framework + Examples); variable = memoryBlock + PCP + workspaceSummary. Pre-Tier-1.1 the routing assembler put everything in `staticPrefix` and missed cache on every call. See `[prompts]` ⭐ Chunk 0.5 + Chunk 1.1.
- **`agent-execution` emits one `CACHE r=N w=N i=N o=N <model>` console.warn per Anthropic turn.** Front-loaded for Vercel log preview filter (`query="CACHE r="`). Don't expand into per-turn SSE event.

### Database & Workflow
- `workflow_runs` table stores every dispatch for panel rehydration. `workflow` module owns all reads/writes.
- `setTaskStatus` uses atomic JSONB merge via `set_task_status` RPC; `supersedeMemory` uses atomic INSERT+UPDATE via `supersede_memory` RPC. **Never read-modify-write a JSONB column OR compose multi-statement state transitions in JS** — Postgres row locks only serialize individual UPDATEs. Move read-then-write patterns into `CREATE OR REPLACE FUNCTION` with both ops in one transaction. Rule applies to every module.
- `messages.workflow_run_id` stamps specialist messages so pill clicks fetch the exact run.
- **CHECK constraint gotcha**: when adding a new enum value to a TEXT column with `CHECK IN (...)`, widen the constraint in the SAME migration or writes fail silently under try/catch. Always grep for `CHECK.*IN.*(<column>)` first.

### WDK Orchestrator
- Checkpoint waits MUST use WDK hooks (`createHook` + `resumeHook`), never in-process polling.
- All LLM calls, DB reads, tool calls inside an orchestrator workflow MUST be inside `"use step"` functions. Workflow body is deterministic-only.
- Steps write DB state LAST, compute FIRST. Failure-before-write means nothing persists → retry safely idempotent. UNIQUE constraints on `workflow_specialist_outputs (run, agent, revision)` + `workflow_source_urls (output_id, url)` do natural dedup.
- `getWritable()` MUST never be touched in workflow body — all stream writes inside steps. Steps MUST release the writer lock in a finally block or the request never terminates.
- **Normalized orchestration tables are the source of truth for specialist output.** The `workflow_runs.specialist_outputs` JSONB column was retired in Stage 4 (Chunk 3).
- Hook tokens are `checkpoint:<trellisRunId>:<stepIndex>`. POST `/api/checkpoint/[runId]` reads `checkpoint.stepIndex` from the row and calls `resumeHook` with that exact token.
- FatalError inside any step ends the run. Top-level catch stamps `status='failed'` + emits `run_failed`. Use `RetryableError` for transients.
- **Parallel auto-mode multi-agent dispatch routes through `dispatchSpecialistTeamStep` (single step owns all writes); routing is wave-based via per-brief `dependsOn[]`.** `planDispatchWaves(briefs)` (in `dispatch-planner.ts`) computes ordered waves via Kahn's algorithm. Auto mode: multi-brief waves → team-step (single `getWritable()` writer + per-agent `localEmit` buffer + drain in input-brief order); single-brief waves → `dispatchSpecialistStep`. Interactive mode: every brief sequentially via `dispatchSpecialistStep` with checkpoints between. Per-specialist tool lifecycle trackers MUST point at local emit, never `emitToStream` directly. Stale `dependsOn` filtered + warn-logged at plan time; cycles fall back to per-brief sequential. See `[workflow]` ⭐ Chunks 1 + 1.5.
- **The workflow BODY runs in a `node:vm` sandbox with NO `require`** — never `export` (or otherwise make vm-reachable) a non-step helper in `workflow.ts`/`workflow-steps.ts` that references `modules.ts` (the composition root → `exa-js` → `cross-fetch` → `node-fetch`, which calls `require("node:stream")`). Doing so drags that graph into the vm bundle → `ReferenceError: require is not defined` at workflow MODULE INIT, failing EVERY run (even a greeting) before `loadRunContext` executes; the client just sees the chat hang. "use step" fns are fine (proxied to a separate steps bundle that runs in real Node). To unit-test step-internal logic, extract a PURE import-free helper (e.g. `shouldReuseQueryVector`) and test THAT — exporting the singleton-touching fn is the trap. `serverExternalPackages` does NOT help (the WDK builder intentionally doesn't externalize the workflow bundle). Diagnostic: `grep -c exa-js .next/server/app/.well-known/workflow/v1/flow/route.js` must be 0 (compare against a fresh `main` build). Caught 2026-05-31 (perf-batch-a, A1).

### Migrations
- **Migration filenames use 15-digit unique numeric prefixes**: `YYYYMMDD0000NNN_name.sql`. Old `YYYYMMDD_NNN_name.sql` collapses to one version bucket — don't use.
- **Never rename an applied migration file.** DB's `schema_migrations` table locks the version. If a bad name lands, leave it and fix the convention for the next migration.
- **3-file naming exception**: `20260420205530_workflow_runs_realtime.sql`, `20260420232852_workflow_runs_replica_identity_full.sql`, `20260421000119_workflow_runs_rls_fix_auth_to_app_user_id.sql` use 14-digit format (frozen pre-merge applies). Don't rename.
- **Auto-applied on merge to main** via `.github/workflows/db-migrate.yml`. Never run migrations manually in Studio.
- Make every migration idempotent (`ADD COLUMN IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT`, `ON CONFLICT DO NOTHING`).
- `supabase/.temp/` is gitignored — contains pooler URL with embedded password.
- Schema cache staleness: issue `NOTIFY pgrst, 'reload schema';`. "Could not find column X in the schema cache" is cache, not missing column.
- **`to_tsvector('english', text)` inside STORED generated columns requires an IMMUTABLE wrapper function on Postgres 16+.** The 2-arg form is STABLE; wrap in `CREATE OR REPLACE FUNCTION ... LANGUAGE sql IMMUTABLE PARALLEL SAFE`. See `[database]` ⭐.
- **DROP + ADD COLUMN STORED on populated tables needs `SET LOCAL maintenance_work_mem = '128MB';`** at the top of the migration body. Supabase 32 MB default fails on row counts above ~thousands.

### Interview & Identity
- Archetype lowercase normalization at every boundary — Sonnet's `extract_data` is instructed but not enforced. `finalizeInterview`, `workflow.createRun`, `findPendingGapRuns`, `handleGapBlock` all normalize + validate against `ARCHETYPES` enum.
- Task families computed at runtime from archetype + task_family field. NOT stored during interview (preserves Layer 2 isolation).
- Interview client is separate from agent-execution — do not consolidate.

### Auth
- Supabase Auth via `@supabase/ssr`. Two clients: auth (anon + cookies), DB (service role).
- No RLS — app-level auth via service role key + `getAuthenticatedUser()` helper. Sufficient for small beta.
- Middleware refreshes tokens + redirects unauthenticated users.

### UI
- Tailwind v4: use `@plugin "@tailwindcss/typography"`, NOT `@import`.
- Read state from Zustand store at call time (`.getState()`) — don't close over it in `useCallback` deps.
- Workspace panel renders on `/chat` AND `/project/[id]` routes (Sprint 3). Content stays chat-scoped in v1; on `/project/[id]` with no active chat, `TaskPanel.EmptyState` renders.
- **`SidebarLayout`'s `<main>` is the canonical scroll container** (Sprint 3 side-quest fix). Pages render normal block content; if it exceeds viewport, `<main>` scrolls. Don't add `h-full overflow-y-auto` wrappers on page roots — that pattern silently fails when the page root isn't inside a flex parent (the `/settings` bug). Pages that manage their own internal scroll (e.g., `/chat`'s ChatPanel) keep `h-full flex flex-col` and their content fits exactly within `<main>` without overflow.
- **Project navigation IA: nested Projects-as-top-level** (Sprint 3). ProjectSwitcher dropdown retired (file kept as fallback, no longer mounted). Sidebar's Projects section: each project a disclosure (▸/▾), active project auto-expands and renders its own `<ConversationList projectId={id} />`. `+` next to PROJECTS opens `ProjectCreationDrawer`.
- **`projects.description` is BOTH user-visible AND silently injected into every agent's system prompt at dispatch** via Chunk 0.6's `buildProjectContextBlock`. UI label is "What's this project about?" The click-to-edit affordance on the project homepage (`EditableProjectBrief`) PATCHes `/api/projects/[id]` and the next chat picks up the new framing. Don't add a separate `context_brief` column unless splitting user-visible label from LLM-prompt fragment becomes load-bearing.

---

## Recent Changes

One-paragraph summaries only. Full prose for every entry lives in `docs/build-history.md` (deep-link anchors below). When the next sprint ships, the oldest summary rolls out and a new one rolls in.

### Memory cron-fix interlude — pg_cron + 50→200 cap + auto-eval + consolidator-supersede + agent lens + passage shortening — 2026-05-03

Six coupled pieces against the memory-cron-fix plan (`~/.claude/plans/c-users-kyle-downloads-trellis-memory-sp-precious-meadow.md`), shipped to address (a) Vercel Hobby cron unreliability (1-in-6 days; zero `/api/cron/*` requests in 7 days of Vercel runtime logs; 11 `memory_consolidation_attempts` rows in a single 90-second window 2026-05-02 00:34 UTC across 5 beta users), (b) 50-row consolidator cap stranding older raw memories (Maya: 123 raw → top-50 left 73 unreachable forever), (c) the spec-review verdict that hand-authoring 30 memory eval scenarios doesn't fit Kyle's available time, and (d) two UX redirections (memory page should show per-agent consolidated lens + workspace passage too long). **(1) Cron migration**: new migration `202605030000002_memory_cron_pg_cron.sql` enables pg_cron + pg_net and `cron.schedule()`s three jobs (memory-reflection 00:00, session-cleanup 04:00, memory-judge 00:30 UTC daily). Each job calls `net.http_get` against the existing `/api/cron/*` route handler with `Authorization: Bearer <vault.cron_secret>`. Executor unchanged — only the scheduler moves. `vercel.json` reset to `{}`. Pre-deploy: enable extensions, populate `vault.cron_secret`, `ALTER DATABASE postgres SET app.cron_base_url`. Audit history queryable via `cron.job_run_details` + `net._http_response`. **(2) 50→200 cap**: `memory/index.ts:consolidateAgent` raw-fetch limit raised; comment at lines 682-683 corrected (no such constant `MAX_RAW_FOR_PROMPT`). Maya's 123 raw all reach Sonnet now. **(3) Auto-eval framework** (replaces spec §9's manual scenario corpus): new migration `202605030000001_memory_retrieval_events.sql` adds `memory_retrieval_events` (one row per dispatch retrieval, fire-and-forget INSERT) + `memory_retrieval_judgments` (Sonnet's helpfulness 1-5 + irrelevant_memory_ids + missing_memory_signals) + `memory_eval_summary` view. Capture wired in `memory/index.ts:searchWithVector` via `captureRetrievalEvent` helper (mirrors `fireMemoryCostTelemetry` pattern; `.then(onFulfilled, onRejected)` for Supabase RPC error capture). 10% sampled flag bounds judge cost (~$1.50/mo at current scale). New `/api/cron/memory-judge/route.ts` reads sampled events from last 24h, fetches the workflow run's specialist outputs via `workflowModule.getRunById`, calls Sonnet with the `rate_retrieval` tool, INSERTs judgment row. `selectMemoriesForAgent` and `buildAgentMemoryContext`/`buildAgentMemoryBlock` got optional `workflowRunId` + `embeddingLatencyMs` params; all 6 dispatch call sites in `workflow-steps.ts` pass `input.trellisRunId` (handleDirect, streamDirectAnswer, dispatchSpecialistStep, dispatchSpecialistTeamStep, review-step, synthesize). Reconciler-gate `searchWithVector` calls inside `saveMemory` deliberately don't pass it — different purpose, shouldn't pollute eval signal. New 5-scenario CI math-regression stub `memory-eval-stub.test.ts` covers `computeFinalScore` mixing (RRF*0.5 + recency*0.25 + importance*0.25), tier boost ordering, provenance differential, pinned bonus, recency decay window, RRF dominance. **(4) /memory page agent lens**: new section "What each one keeps in mind" at top of /memory page above the existing team-wide library. New `AgentLensStack.tsx` (outer container, sparse-mode aware — renders nothing for 0 specialists or all-zero-consolidated-with-1-specialist) + `AgentLens.tsx` (single agent block: 2px archetype-color hairline as ONLY chrome accent, italic Fraunces small-caps "{Name} keeps in mind", top 3-5 consolidated memories as plain DM Sans prose, "{N} things in all ›" expand affordance via `LayoutGroup`). Verb varies by archetype (researcher: "keeps in mind"; writer: "is holding to"; analyst: "knows"; etc.). New endpoint `/api/memories/by-agent` groups consolidated memories per agent (NULL agent_id excluded — historical, surfaced via team-wide pool below). Team lead deliberately excluded from the lens — its memory surfaces via PCP. `SharedMemory.tsx` mounts `<AgentLensStack />` above the existing Hero. **(5) Workspace memory passage shortening**: `memory-narrator.ts` VOICE_RULES updated to instruct Haiku to combine related memories into one paragraph (60-120 words / 2-3 paragraphs → 30-60 / 1-2). Example passage in prompt replaced (3-paragraph example → 2-sentence single-paragraph that names 3 memories woven together). `narrate_memories` tool's `passageText` description tightened. `NARRATION_MAX_TOKENS` 600 → 300 anchors Haiku to short output. Voice rules (no taxonomy/count leaks, personify, soft provenance) unchanged. New test asserts passage falls within 20-80 words and 1-2 paragraphs. **(6) Consolidator sees existing consolidations + can SUPERSEDE** (closes a gap surfaced during the sprint review — without this, repeated consolidation passes covering the same theme produced near-duplicate rules over weeks; auto-eval would have flagged it but fixing preemptively prevents the noise from ever entering production data). `consolidateAgent` fetches existing tier='consolidated' memories for (userId, agentId) and passes them to Sonnet. `submit_consolidations` tool schema gained an optional `supersedesConsolidatedId` field; when set, the caller (a) UNION-s `parent_memory_ids` (old's + new's) so raw-parent retrieval exclusion is preserved, (b) `dismissMemory(userId, oldId)` first so the retrieval surface flips cleanly, then (c) `saveMemory` the new row with merged parents. Three-layer enforcement: prompt instructs "prefer SUPERSEDE over ADD when in doubt; duplicates are the failure mode we're preventing"; `parseConsolidationItem` validates id is in `existingConsolidated` set (drops invalid ids → ADD path with warn-log); per-batch dedupe prevents two consolidations from superseding the same existing row in one Sonnet call. **NULL agent_id policy** documented inline at `/api/cron/memory-reflection/route.ts:49`: 67 historical memories (predate Sprint M Piece 3) excluded from consolidation by design — including them would mean inventing a "team-wide" virtual agent for the (user_id, agent_id) cooldown ledger. They still surface via retrieval (no agent_id filter on the read path, only boost). New memories ALWAYS have agent_id since 2026-04-27. **Out of scope, deferred**: reinforcement model (`support_count` + `last_seen_at` strengthening of consolidations), retrieval profiles (preferences/sops/project_knowledge), recency boost moved into SQL, project-bucketed consolidation, "Why this?" debug surface. Auto-eval framework is the trigger to re-open these — they wait for evidence. Tests: 906 → 920 + 21 skipped + 10 todo (951 total, +14 net — 5 from eval stub + 9 from supersede branch). Plan: `~/.claude/plans/c-users-kyle-downloads-trellis-memory-sp-precious-meadow.md`. Full detail: [`docs/build-history.md#memory-cron-fix-interlude--2026-05-03`](docs/build-history.md#memory-cron-fix-interlude--2026-05-03).

### Sprint 3 — Project-as-Homepage — 2026-05-03

Reshapes Trellis's IA from "chat is the homepage" to "project is the workspace." New `/project/[id]` editorial homepage (Fraunces 32px display heading; click-to-edit brief with hover-revealed sage "Edit" affordance; recent-activity feed; sage-toned team-here strip; fresh-canvas empty state). Sidebar IA: Phase 9b's flat ProjectSwitcher dropdown + Chats section retired in favor of nested Projects-as-top-level — each project is a disclosure (▸/▾), active project auto-expands and renders its own `<ConversationList projectId={id} />`. New side-drawer `ProjectCreationDrawer` for conversational project creation: 3 prose fields (name, what's it about, anything else) compose `description`. Workspace panel mount condition lifted from `/chat` to `/chat || /project/*`. **No migration** — the silent-injection plumbing for `projects.description` already shipped in Chunk 0.6 (2026-04-25), threading through `/api/chat → wdk-runner → workflow-steps → assembleAgentHandoff → buildProjectContextBlock`. Sprint 3 is the *capture surface* (better questions in the drawer + click-to-edit on the homepage → better content in `description` → better adaptation in prompts) plus the IA shift that makes the project visible. New `workflowModule.getRunsByProject` + `/api/projects/[id]/recent-activity` endpoint with pure-helper composition (`compose.ts`) for unit testability — endpoint glue stays thin. New `getRunsByProject` test + 12 compose-helper tests + 6 utils tests (composeDescription / formatTimeAgo). **Side-quest fix** in same branch: `SidebarLayout`'s `<main>` now has `overflow-y-auto` as the canonical scroll container — fixes the `/settings`-can't-scroll bug Kyle hit (`flex-1 overflow-y-auto` on the settings root was a no-op since `<main>` wasn't a flex container) AND prevents the per-page footgun for any future page added under SidebarLayout. Settings + team page roots tightened to consistent `min-h-full` / `h-full flex-col` patterns; memory page comment updated. **Forward-compat for BM-Core**: `ProjectCreationDrawer` shape will host BM's pre-brief clarifying questions later (single drawer pattern, two use-cases). Mode toggle mount points unchanged when `auto|interactive` collapses to `auto|brainstorm`. **Forward-compat for Sprint 4–7**: `(user_id, project_id)` is now the natural permission boundary for tool-registry grants, runtime artifacts, Drive folder scopes, write-scope elevations. Tests: 876 → 906 (+30 net) + 21 skipped + 10 todo. Plan: `~/.claude/plans/sorry-continue-i-put-lazy-diffie.md`. Full detail: [`docs/build-history.md#sprint-3--project-as-homepage--2026-05-03`](docs/build-history.md#sprint-3--project-as-homepage--2026-05-03).

### Sprint exec-mode-ux — truthful kickoff + visible toggle + onboarding beat + persistence — 2026-05-02

Resolves the execution-mode kickoff/UX mismatch logged 2026-05-02 against `0c033b5` — *"research llamas then write a 200-word post and in parallel analyze migration patterns"* produced a kickoff promising parallel work while interactive mode serialized with checkpoints, tripping the `[prompts]` no-promises invariant on every multi-step interactive dispatch. Four coupled pieces, single squash commit. **(1) Truthful kickoff**: `assembleTeamLeadDecision` gains an 8th optional `executionMode` param; new `buildExecutionModeBlock` (sibling of `buildProjectContextBlock`) emits one of two prefab paragraphs (AUTO: parallel-truthful; INTERACTIVE: sequential framing) into the **variable suffix**, not the static prefix — keeps the Tier-1.1 per-team cache prefix shared across mode toggles. Threaded through `RunContext.executionMode` from `loadRunContext`. **(2) Visible toggle**: `ExecutionModeToggle` lifted out of `WorkspacePanel.tsx` into `src/components/workspace/ExecutionModeToggle.tsx`; mounted in BOTH chat panel header AND workspace header, both bind to the same `panel-store.executionMode`. Component hydrates from `GET /api/profile/execution-preference` on mount and PUTs fire-and-forget on toggle. Tooltip copy refresh communicates WHY (Review = on-ramp for learning what specialists produce; Auto = faster, less ceremony). **(3) Onboarding beat**: team-lead interview prompt grew Phase 5 "Working Style" between Communication and Finalizing — *"do you want to **review each specialist's output before the next one starts** (great for learning what your team does), or **let them run together** (faster, less back-and-forth)?"* `extract_data` field enum gains `executionPreference` (auto|interactive); ambiguous answers map to interactive. Module emits typed `user_preference_update` `InterviewEvent`; `/api/interview/message` consumes and calls `userModule.setExecutionPreference()` (Layer 2 isolation preserved). **(4) Persistence**: migration `202605020000001_users_execution_preference.sql` adds `users.execution_preference TEXT` with CHECK enforcing the enum. New `userModule.getExecutionPreference()`/`setExecutionPreference()` mirror `display_name`. New `/api/profile/execution-preference` (GET + PUT). Chat route now cascades `requestedExecutionMode ?? storedPreference ?? "interactive"`. **Forward-compat for BM-Core**: enum collapse to `auto|brainstorm` is a one-line UPDATE + CHECK widen; toggle UI already shared-component shape. **Same-sprint follow-up** (preview surfaced two more mode-blind surfaces from the same UX promise, fixed in commit `4a61037`): (a) **Synthesis** (`assembleSynthesisHandoff`) now bans execution-mechanic language ("in parallel", "simultaneously", "at the same time", "sequentially") with an explicit override-mirroring clause — synthesis describes deliverables, not orchestration, mode-independent. (b) **Interactive kickoff** strengthened with an explicit "this rule overrides any temporal/literal mirroring" clause + worked examples — the temporal-mirroring instinct (preserve "latest"/"current" verbatim) was beating the "do not promise parallel" instruction; strengthened block names the conflict and gives Haiku a verbatim rephrasing template for the exact preview-bug user phrasing. **Tests**: 854 → 876 + 21 skipped + 10 todo (907 total, +22 net) — user +8, prompt-assembler +7, agent-management interview +7. Two existing tests updated (Chunk-0.5 cache-split for non-empty suffix; interactive-mode prompt-string updated to match strengthened phrasing). Full detail: [`docs/build-history.md#sprint-exec-mode-ux--truthful-kickoff-phrasing--visible-toggle--onboarding-beat--persistence--2026-05-02`](docs/build-history.md#sprint-exec-mode-ux--truthful-kickoff-phrasing--visible-toggle--onboarding-beat--persistence--2026-05-02).

*Older entries (Chat-latency hotfix — 2026-05-02; Option C Chunk 4 — 2026-04-30; Memory Shared Surface — 2026-04-29; Option C Chunk 3 — 2026-04-27; Option C Chunk 1.5 — 2026-04-26; Option C Chunk 1 — 2026-04-26; Sprint M / Chunk 2 — 2026-04-27; Chunks 0 / 0.5 / 0.6 — 2026-04-25; VPR + gap-card fix — 2026-04-24; Fix-sprint Chunks 01-06; WDK Stages 1-3.5a — 2026-04-19→21; everything pre-Option-C) are all in `docs/build-history.md`.*

## Active Known Gaps

Resolved gaps moved to `docs/design-decisions.md` under their respective tags.

- **Token budget enforcement (Sprint M.5)** — research agents can cost $0.08-0.12/deep-query; per-session/per-day caps need wiring before opening to real users. Sprint M.5 consumes Sprint M's cost telemetry (`sessions.memory_operation_costs`, `memory_reconciliations.input_tokens/output_tokens`, `memory_consolidation_attempts.last_consolidations_created`) and adds per-tier dispatch limits + budget checks. Also flips `TRELLIS_MEMORY_ALLOW_DELETE=true` after reviewing `DELETE_SUPPRESSED` audit-log evidence. See `docs/roadmap-post-phase11.md`.
- **`memory_reconciled` + `memory_applied` SSE emission (Sprint M follow-up)** — both are wire-stable on the SSE side; emit-site needs saveMemory return-shape change (`memory_reconciled`) and `selectMemoriesForAgent` threading (`memory_applied`). Memory tab handles absence gracefully. Sprint M.5 evaluates `memory_applied` behind a feature flag (every dispatch fires N events; noisy).
- **Conversation summarization (medium)** — every LLM call sends full history; degrades on long conversations. Prompt caching already implemented; next step is auto-summary after N turns into the session's `context` field.
- **Side-by-side editor UX vision** — resolved by **Sprint BM-Core** (pre-brief clarifying questions + review-then-edit + inline editing + edit-as-signal memory feedback inside the existing workspace panel). Scheduled post-integration-wave so pre-brief/inline editing land on real work. Live Task Web / node graph is conditional Sprint BM-Graph.
- **`/api/memories/list?agentId=X` per-agent reorder is sort-only in v1.** A full `hybrid_memory_search` boost-only reorder (using a synthetic team query vector + the existing boost stack) requires extending the SQL function to support boost-only ranking with no query vector. Deferred to v2. Post-backfill (PR #33, 2026-04-30) the per-agent lens has substance: 139 Maya, 87 NULL, 16 Dr. Reed, 6 Shakespeare, 4 Alex, 1 Riker. Sort-only ordering surfaces meaningful per-agent slices instead of the pre-backfill 99%-NULL pool.
- **Memory archive SSE events still emit server-side but no client subscribes.** `memory_learned`, `memory_reconciled`, `memory_consolidated`, `pcp_proposal` flow through `workflow-steps.ts` for event-log replay continuity and remain explicit no-ops in `sse-processor.ts`. Preserved for a future v2 live-update on `/memory`. If you remove these, also remove the corresponding emit blocks in `workflow-steps.ts`.
- **Auto-eval framework: signal needs ~2 weeks of real traffic before stabilizing.** `memory_eval_summary` view is queryable today (`SELECT * FROM memory_eval_summary;` returns 30-day daily trend). Watch `avg_helpfulness` (target ≥ 3.5) and `avg_noise_count` (target < 1.5) once data accumulates. Pre-deploy infra (extensions, Vault, schedules) shipped + verified 2026-05-04.
- **Auto-eval admin UI deferred.** A /admin/memory-evals page would surface the `memory_eval_summary` view with charts. Not blocking — SQL view is the dashboard until usage justifies a UI.
- **Memory cleanup endpoint: timeout on large batches.** `/api/admin/memory-cleanup` (shipped 2026-05-04 as the post-bug-fix backstop) processes memories sequentially via Sonnet calls. ~500 memories takes ~15 min — exceeds Vercel's function timeout. Workaround: use `?limit=N` (default 500, max 1000) to process in smaller chunks and run multiple times. **Future enhancement if Kyle plans to use it at scale**: refactor to process in batches with intermediate writes (each batch durable even if next times out). Not blocking — current usage is one-shot purge of test accounts.
- **Memory cleanup endpoint: prompt below cache threshold.** `CLASSIFY_SYSTEM_PROMPT` is ~900 tokens — just below the ~1024-token Anthropic cache threshold. Every classify call pays full input cost (`r=0 w=0` in CACHE telemetry). Padding the prompt over 1024 tokens with more worked examples would enable cache hits and cut cost ~70% on subsequent calls. Skip if cleanup is rare; revisit if it becomes recurring.
- **Project settings page deferred to Sprint 3.1.** Sprint 3 ships click-to-edit on the brief inline; rename/archive/delete still need a settings surface. Drawer shape can be reused inverted for editing.
- **Project-level workspace panel deferred to Sprint 3.5.** Workspace panel content stays chat-scoped in v1; the homepage's Recent Activity feed is the project-level surface. Lift `panel-store` to project-scope only if testers flag the inconsistency.

---

## File Structure Reference

```
src/lib/                  → Backend modules (modular monolith)
  modules.ts              → Composition root (wires everything)
  agent-execution/        → LLM calls via Anthropic SDK (ONLY module touching SDK)
  orchestrator/           → Layer 1: intent routing + handoffs + review (WDK-only)
    types.ts              → OrchestratorEvent (runId envelope), RoutingContext, HandoffEnvelope
    prompt-assembler.ts   → Handoff envelopes + assembleTeamLeadDecision (merged call)
    memory-selector.ts    → Archetype-aware memory filtering + MEMORY_TOKEN_BUDGET
    dispatch-planner.ts   → planDispatchWaves (Kahn over per-brief dependsOn)
    workflow.ts           → orchestratorWorkflow ("use workflow")
    workflow-steps.ts     → All "use step" functions (dispatch/review/synthesize/checkpoints/failure)
    wdk-runner.ts         → Sole boundary that calls start(), pipes WDK readable to SSE
    __tests__/workflow-integration.test.ts → Step-mocked composition tests for all 10 scenarios
  templates/content-team.ts → Riley, Morgan, Casey + directAnswerPrompt
  agent-management/       → Agent CRUD + Interview (archetypes.ts, interview-modules.ts)
  context-profile/        → Personal Context Profile (PCP) — 14 sections
  memory/                 → 4 types + hybrid retrieval (Voyage embeddings)
  embedding/, session/, tools/, project/, workflow/, conversation/, team/, user/, db/, supabase/
src/stores/               → Zustand (workspace-store, panel-store, persisted)
src/app/                  → Next.js pages + API routes (routes ARE the adapter)
  api/chat/route.ts            → SSE adapter; calls the WDK runner
  api/chat/stream/route.ts     → Mid-run reconnect via WDK getReadable({ startIndex })
  api/chat/retry/route.ts      → Retry-from-step
  api/checkpoint/[runId]       → HITL — calls resumeHook on pending checkpoint
  api/interview/, api/workflows/, api/memories/, api/profile/proposals/
  api/projects/[id]/recent-activity/  → Sprint 3: project homepage feed (compose.ts pure-helper for tests)
  chat/ team/ interview/ settings/ login/ memory/   → Pages with error boundaries
  project/[id]/             → Sprint 3: editorial project homepage + error boundary
src/middleware.ts         → Route protection + auth token refresh
src/components/           → sidebar/, workspace/, chat/, interview/, settings/, ui/ (shadcn)
  project/                → Sprint 3: ProjectHeader, EditableProjectBrief (click-to-edit), EmptyState,
                            QuickStart, RecentActivity, TeamHere, ProjectCreationDrawer (drawer reused
                            for BM-Core pre-brief later), WhatCanMyTeamDoModal, utils (composeDescription,
                            formatTimeAgo)
docs/                     → build-history (full sprint prose), design-decisions (⭐ invariants by tag),
                            roadmap-post-phase11, sprint-m-memory-upgrade, orchestration-audit
```

---

## Maintaining This File

- **Keep this file under ~3,500 words.** It loads every session.
- **When a new sprint ships:** add a full-detail entry to "Recent Changes" and move the OLDEST entry from Recent Changes to `docs/build-history.md`. Keep Recent Changes capped at ~3 entries.
- **When a decision is made:**
  - If it's a RULE that will be actively enforced going forward (agents will break things if they forget) → add a one-liner to "Live Invariants" here AND a ⭐ entry to `docs/design-decisions.md` under the right tag
  - If it's HISTORICAL CONTEXT or a superseded approach → add to `docs/design-decisions.md` only (no ⭐)
- **When a known gap is resolved:** remove from "Active Known Gaps" here and add the resolution as a ⭐ entry in `docs/design-decisions.md` under the right tag.
- **When a tag in `design-decisions.md` gets a new entry:** no action needed here unless it adds a new tag — then update the Reference Docs table.
- **Current State dashboard**: update the date, "Active work", "Last shipped", and "Active gaps" fields each time a sprint ships.
