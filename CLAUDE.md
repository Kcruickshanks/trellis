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

## Current State (2026-04-27)

- **Active work**: Option C in flight. Chunks 0 / 0.6 / 0.5 / 1 / 1.5 / 2 (Sprint M) shipped. Sprint M's deploy required two same-day migration hotfixes (PR #26 + #27) before all 7 migrations landed cleanly. Allowlist gate retired in PR #28 (`isWdkOrchestratorEnabledForUser` returns `true` unconditionally) — every user is now on the WDK orchestrator and the telemetry gate becomes a non-issue. Next: **Chunk 3 (Stage 4 — legacy retirement)** — delete `orchestrator/index.ts` (~2141 lines), `feature-flags.ts`, the two call sites in `api/chat/route.ts` + `api/chat/retry/route.ts`, drop `workflow_runs.specialist_outputs` JSONB column, retire `USE_WDK_ORCHESTRATOR_USER_IDS` env var. Bootstrap at `~/.claude/plans/option-c/06-stage-4-retirement/`. Pre-Stage-4 prerequisite: backfill `trina13c@gmail.com`'s 1 JSONB-only `workflow_runs` row into the normalized tables (the other 19 are already dual-written).
- **Last shipped**: Sprint M (Chunk 2 — Memory Upgrade) — 6-piece package squash-merged via PR #24. (1) **A-MEM enrichment** — Haiku adds closed-vocab `category` enum (6 values) + 3-8 keywords + `context_description` in parallel with Voyage embedding. (2) **Mem0 reconciliation on save** — Sonnet decides ADD/UPDATE/NOOP/DELETE-suppressed against top-10 similar; ~70% Sonnet-call gating via Gate 1 (skip system_detected) + Gate 2 (skip topRrf < 0.5); audit table captures every decision. DELETE always converts to NOOP in v1 + audited as `DELETE_SUPPRESSED` (operator opt-in via `TRELLIS_MEMORY_ALLOW_DELETE` after audit-log review). (3) **Per-agent attribution** — review tool's `memories[].agentId` is dynamic enum from actual specialist UUIDs in this dispatch + `"team_lead"` sentinel; review prompt enforces ABOUT_USER vs ABOUT_WORLD self-check (research findings stay in `workflow_specialist_outputs`, not memory). (4) **Reflection / consolidation loops** — 3 triggers (active-topic ≥3 same-category, volume ≥10 raw, 24h cron backstop), 30-min cooldown per (userId, agentId), Sonnet generalizes raw memories into `tier='consolidated'` rules with `parent_memory_ids`; `hybrid_memory_search` v3 stacks +0.4 consolidated boost + +0.15 agent_id BOOST (replacing v2 filter; behavior change) + +0.05/+0.025 source provenance + parent-exclusion subquery. (5) **PCP self-evolution** — team lead's review gains optional `propose_pcp_update` companion tool; proposals land as `pending_review` (latest overwrites previous pending per section); user accepts/rejects via Memory tab + `/api/profile/proposals`. (6) **Memory tab in workspace panel** — rightmost tab with live events feed (top third) + per-agent notebook (bottom two-thirds; consolidated rules elevated with raw parents collapsed inside). 5 wire-stable SSE event types added (`memory_learned` + `memory_consolidated` + `pcp_proposal` emit in this commit; `memory_reconciled` + `memory_applied` wire-stable but emission deferred). 7 migrations + 2 new memory module files (enrichment / reconciliation / consolidation factories). Full detail in Recent Changes below.
- **Active gaps**: **Sprint M.5** (token budget enforcement; consumes Sprint M's `sessions.memory_operation_costs` JSONB telemetry — per-user-per-day caps + pricing-tier gating). **`memory_reconciled` + `memory_applied` SSE emission** (wire-stable; emit-site requires saveMemory return-shape change OR selectMemoriesForAgent threading; small follow-ups). **DELETE authorization flip** via `TRELLIS_MEMORY_ALLOW_DELETE=true` once `memory_reconciliations` audit table evidence is reviewed (Sprint M.5). **Memory tab provenance click-through** (memory card → source conversation; UI surface ready, navigation deferred). **Piece 7** (interview-prompt rewrite + editable agent voice UI) — *conditional* on whether Sprint M's per-agent consolidation alone fixes the AI-ish-ness regression in preview; if not, ships as a follow-up sprint with both Option A (editable voice UI) and Option B (interview rewrite). Sprint V (agent↔user verification — expanded scope per master plan §14.1). Stage 4 (legacy orchestrator retirement — Chunk 3, next). Stage 3.5 integration tests (`@workflow/vitest` suite — Chunk 4). **Sprint X (brief-as-addressable-unit)** — *conditional* per Chunk 1.5 close-handoff.
- **Modules**: 12 active Layer 2 modules.
- **Tests**: 882 + 21 skipped (routing corpus gated behind `ROUTING_CORPUS=true`; VPR live LLM regression corpus gated behind `PROMPT_REGRESSION=true`).
- **Sprint sequence**: Option C — Chunk 2 (Sprint M) ✅ → **Chunk 3 (Stage 4 retirement)** → Chunk 4 (Stage 3.5 integration tests). Then post-Option-C: Sprint M.5 → Sprint 3 (projects) → Sprint 4 (tool registry) → Sprint 5 (runtime) → Sprint 6 (Drive) → Sprint 7 (write + integrations) → Sprint V (agent↔user verification, expanded scope) → Sprint BM-Core → Sprint BM-Graph. Sprint X (brief-as-unit) + Piece 7 (interview rewrite) parallel-track as conditional. See `~/.claude/plans/ok-ya-let-s-run-witty-tiger.md` (master plan) + `docs/roadmap-post-phase11.md`.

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
- **Durable workflows**: Vercel Workflow DevKit (`workflow` + `@workflow/next`, GA 2026-04-16) — sole orchestrator path as of 2026-04-27 (PR #28 retired the `USE_WDK_ORCHESTRATOR_USER_IDS` allowlist gate; legacy generator file deletion ships in Stage 4 / Chunk 3)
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

Rules agents will break if they forget them. Full rationale + phase/sprint reference in `docs/design-decisions.md` (⭐-marked entries).

### Modules & Architecture
- Layer 2 modules NEVER import each other. Coordination belongs in the orchestrator.
- Every module: `createXModule(db) → XModule` factory. Plain typed I/O, side effects inside.
- `src/lib/modules.ts` is the composition root — single source of truth for wiring.
- Silent catch blocks forbidden. Use `.catch(err => console.warn('[scope]', err?.message ?? err))`.
- **Supabase RPC error-logging uses `.then(onFulfilled, onRejected)`, NOT `.catch()`.** `db.rpc(...)` returns a `PostgrestFilterBuilder`, not a `Promise` — it does not expose `.catch()`. More important than the typecheck issue: RPC errors surface via `result.error` on the fulfilled path (signature mismatch, constraint violation, PostgREST error), while `onRejected` only fires on network/transport failures. Fire-and-forget RPC calls that want the silent-catch invariant's breadcrumb MUST use the two-arg `.then()` form: `db.rpc(...).then((r) => { if (r?.error) console.warn(...) }, (err) => console.warn(...))`. Plain `.catch()` silently misses the primary (RPC-level) failure surface.
- **`supersedeMemory` uses the atomic `supersede_memory` RPC (migration 202604230000001) — never reintroduce a JS-side SELECT-then-INSERT-then-UPDATE.** Same read-modify-write class as `setTaskStatus`'s race; the two-phase JS implementation had a 50-200ms window where a concurrent `hybrid_memory_search` returned both the old and new rows as `confirmed`. The Postgres function does both writes in one transaction; snapshot isolation guarantees a reader sees either the pre-state or the post-state, never the mixed state. Embedding generation stays JS-side (Voyage API key is server-only); the vector + content + old id pass into the RPC.

### Routing
- ONE merged `team_lead_decision` Haiku call produces `{ route, briefs, kickoffMessage, title, missingRole }`. NO separate router/pre-check/decomposition calls.
- Model swap via `TRELLIS_ROUTING_MODEL` env var. Default: `claude-haiku-4-5-20251001`.
- `missingRole` field is REQUIRED on every classification (use `"none"` for no gap).
- Every streaming SSE event carries a `runId` envelope. Panel store tabs rekeyed by `(runId, agentId)`.
- `handleSingleAgent` does NOT silently fall back to `specialists[0]` on invalid agentId — log warning + degrade to `handleDirect`.
- Review step gets full conversation history + all PCP sections + task briefs.
- **One brief per agentId per dispatch** (Chunk 1.5 follow-up). Workflow tables UNIQUE on `(run, agent, revision)`, workspace UI keys tabs on `agentId`, team-step Phase 3 drains via `results.find(r => r.agent.id === agent.id)` — duplicate agentIds break all three (and the wave planner's termination invariant). Three-layer enforcement: (1) the team-lead routing prompt instructs Haiku to combine multi-task asks for the same specialist into ONE brief whose task field covers all aspects; (2) `parseTeamLeadDecision` dedupes duplicate agentIds with a `[team_lead_decision] Dropping duplicate-agentId brief` warn-log as a safety net; (3) `planDispatchWaves` tracks `placed` by brief INDEX (not agentId Set) so the algorithm stays correct even if the contract is bypassed. **Don't reintroduce agentId-Set placement tracking** — it silently breaks the cycle-detection termination invariant when duplicates exist. *True* parallel-same-agent (e.g., 2 parallel research streams from one Researcher) requires a separate sprint to make `briefId` the addressable unit instead of `agentId` — see `docs/roadmap-post-phase11.md` Sprint X.
- **`missingRole` is archetype-PRESENCE, not name-mismatch and not headcount-shortfall** (Chunk 1.5 follow-up). Set `missingRole=<archetype>` ONLY when the team has ZERO specialists of that archetype. Two false positives the routing prompt explicitly prevents: (1) **name mismatch** — user named "Riley" (not on team) for research; team has Maya (Researcher) → use Maya, missingRole="none"; (2) **headcount shortfall** — user wanted 2 parallel researchers; team has 1 → combine into one brief, missingRole="none". The prompt's `### When the user names a specialist by name` section codifies "match by ARCHETYPE, not by user-spoken name."

### Memory
- Memory token budget: **800 tokens** (`MEMORY_TOKEN_BUDGET` in `memory-selector.ts`). Lessons first, low-confidence capped at 5.
- Each archetype gets a filtered memory-type subset (see `memory-selector.ts`).
- Embeddings: Voyage AI `voyage-3-large`, 1024 dimensions.
- **Closed-vocab `category` enum on `memories.category`** (Sprint M Piece 1) — 6 values: `voice_and_style | domain_context | factual_preference | process | decision | feedback_pattern`. Drift-prevented at write time by Haiku's forced `submit_enrichment` tool schema (Anthropic enforces enum at the API layer); drift-prevented at the DB layer by the CHECK constraint kept in sync with `MEMORY_CATEGORIES` constant in `memory/enrichment.ts`. **Adding a 7th category is a deliberate migration**, not silent drift. Empty-content saves OR Haiku failures result in `category=null` (gracefully retrievable via embedding + raw-content keyword; only category-grouped operations like consolidation skip them).
- **Reconciliation gating skips ~70% of Sonnet calls** (Sprint M Piece 2). Two gates: (1) skip when `source='system_detected'` (lower stakes; consolidation catches duplicates later); (2) skip when top hybrid_search RRF score < `RECONCILER_RRF_GATE_THRESHOLD` (0.5) — candidate is genuinely new, no semantic / keyword overlap to merge against. Combined effect ~70% reduction. The 30% of calls that DO run are exactly the cases where merge judgment matters (e.g., "less formal" ≈ "drop jargon"). Sprint M.5 may tune the 0.5 threshold based on observed false-positive rates.
- **DELETE in reconciliation v1 always converts to `DELETE_SUPPRESSED`** (Sprint M Piece 2). Sonnet's DELETE action is recorded in the `memory_reconciliations` audit table but NOT actioned — the candidate is dropped (NOOP) and the supposedly-contradicted target memory is left untouched. Operator opt-in via `TRELLIS_MEMORY_ALLOW_DELETE=true` after audit-log review (`isDeleteAuthorized()` reads the env var; the branching code path exists; Sprint M.5 reviews the audit-table evidence + flips the flag if Sonnet's DELETE judgment proves trustworthy). DO NOT default-enable without that audit gate.
- **Consolidation triggers + cooldown** (Sprint M Piece 4). Three triggers: (1) **active-topic** — fires immediately on saveMemory ADD when ≥3 raw memories share the same `category` for that (userId, agentId); (2) **volume** — fires when total raw count ≥ 10 for that (userId, agentId); (3) **24h cron backstop** at `/api/cron/memory-reflection`. **30-min cooldown per (userId, agentId)** tracked via the `memory_consolidation_attempts` table + atomic `mark_consolidation_attempt` UPSERT RPC; cooldown ticks even when Sonnet decides no patterns warrant consolidation, preventing trigger thrash. Quality gate (`passesQualityGate` — average `memoryImportance` clears 0.3) skips consolidating low-signal `system_detected` piles.
- **`hybrid_memory_search` v3 retrieval boost stack** (Sprint M Piece 4): base RRF + project_match `+0.3` (when `p_project_scope='boost'`) + tier='consolidated' `+0.4` (when `p_prefer_tier='consolidated'`) + agent_id match `+0.15` + provenance `+0.05` for `source='user_explicit'` / `+0.025` for `'user_approved'`. **Behavior change from v2: `agent_id` is now a BOOST, not a FILTER.** Pre-Sprint-M v2 only returned memories with `agent_id IS NULL OR agent_id = p_agent_id`; v3 returns ALL archetype-eligible memories and boosts the dispatched agent's. Cross-agent cross-relevance is intentional. Parent-exclusion subquery drops raw memories cited in any consolidated row's `parent_memory_ids` from retrieval (preserved as provenance, not active signal).
- **PCP self-evolution: agent-initiated proposals land as `pending_review`** (Sprint M Piece 5). `proposeUpdateAsAgent(userId, key, content, reasoning, agentId, sourceMemoryId?)` lands the proposal on the existing `context_sections` row's `proposed_*` columns + flips `status` to `'pending_review'`. **Latest proposal overwrites previous pending** (one pending per section by design). User accepts/rejects via Memory tab → `/api/profile/proposals` POST `{ section, action: 'accept'|'reject' }`; accept promotes `proposed_content` → `content` + increments version, reject clears pending fields with content+version unchanged. Existing `proposeUpdate` preserves auto-apply for user-initiated paths (interview / onboarding / explicit user updates).
- **Atomic RPCs only for memory mutations** (Sprint M Piece 4 reinforces). `supersedeMemory` uses the existing `supersede_memory` RPC (Piece 2 reuses for UPDATE branch). `mark_consolidation_attempt` upserts cooldown atomically. `increment_memory_cost` (Piece 1 telemetry) merges JSONB atomically via `jsonb_set` chain in a single UPDATE. **Never read-modify-write a JSONB column from JS** — see CLAUDE.md `Database & Workflow` ⭐ entry on the atomic-RPC rule.

### Tools
- Anthropic server tools (`web_search_20260209`, `web_fetch_20260209`) MUST include `allowed_callers: ["direct"]` for Sonnet 4. Cast to `Anthropic.Messages.ToolUnion` (not `Anthropic.Tool`).
- Empty `tool_config` (`{}`) falls through to archetype defaults — don't treat as "all flags false".
- Synthesis step has NO search tools. It presents specialist work, doesn't research.
- Exa 30s timeout via `raceWithSignal(promise, callerSignal, 30_000)` in `tools/exa.ts` — combines caller's cancel signal with internal timeout. `ToolExecutor` signature includes `signal?: AbortSignal`. Researcher archetype only.

### Prompts

Most invariants below cite `docs/design-decisions.md [prompts]` ⭐ entries for full rationale + history. CLAUDE.md keeps the rule + the load-bearing clause; deeper context lives in design-decisions.

- NEVER mention "training data" or training cutoffs in user-facing text. Exa semantic search is the differentiator.
- Team lead base prompt prohibits promising to restart/re-dispatch/re-run. Team lead generates text — it can't control execution.
- Trellis `## Platform Context` section injected into all agent prompts via `compileSystemPrompt()`. Prevents finding Microsoft's unrelated Trellis project.
- Archetype behavioral protocols injected at runtime — NOT stored in DB. Update `archetypes.ts` and every agent gets it immediately.
- **`SPECIALIST_GUARDRAIL` is the single source of truth for cross-archetype specialist rules.** Six bullets in `prompt-assembler.ts`. Per-archetype protocols MUST NOT duplicate them — drift produces inconsistent wording across specialists.
- **Silent-substitution rule applies to ALL user-facing surfaces, not just specialist dispatches.** Specialists: `SPECIALIST_GUARDRAIL` bullet 1 — flag at top of output, never substitute adjacent/older data. Team lead direct mode: `buildBaseDirectPrompt`'s "## When you can't verify a user-named specific" section — acknowledge the gap, offer Researcher dispatch or share-a-source. Same rule, different voice; structural inheritance, not copy-paste. Apply to every new user-facing surface (BM-Core, Sprint V, Memory tab agent dialog).
- **Verification discipline shape lives in `SPECIALIST_VERIFICATION_PROTOCOL` (one shared block); archetype-specific triggers + examples stay in `archetypes.ts`.** Shared block carries Class A/B classification + default-to-Class-A + User-Provided-Inputs-Primary 3-case + Error Recovery + Output Structure + Confidence Calibration. Each archetype names its OWN Class A triggers + cross-domain examples + archetype-specific Output-Structure refinements. Cross-archetype dedup test in `prompt-assembler.test.ts` guards drift. Don't collapse back into archetypes. Don't copy shared-block wording into an archetype.
- **Instruction hierarchy preamble at top of `SPECIALIST_GUARDRAIL`: (1) Specialist Rules > (2) archetype protocol > (3) Verification Protocol > (4) brief > (5) PCP/memory.** Brief scopes WHAT, doesn't override HOW.
- **`SPECIALIST_VERIFICATION_PROTOCOL` injected ONLY by specialist assemblers (`assembleAgentHandoff`, `assembleRevisionHandoff`) — never by `compileSystemPrompt` or team-lead surfaces.** Team-lead surfaces have their own dedicated prompts.
- **Do NOT weaken Class A/B to single-keyword gating.** Subject-level triggers + default-to-Class-A + cross-domain examples. Archetypes name the triggers; shared block carries the classification shape.
- **Methodology rules lead with the answer, anchor in method.** Analyst "Methodology Visible, Conclusion First" + Strategist "Lead With the Recommendation, Anchor in Constraints" — recommendation BEFORE framework. Only invert when methodology IS the deliverable.
- **User-provided data/constraints/specs are PRIMARY; external sources are SECONDARY.** Analyst Source of Data + Strategist Source-of-input order + Engineer Environment Assumptions encode three cases: user-provided → source of truth (don't search); external needed → search + verify; mixed → user's numbers for their data, search only for comparison.
- **CRITICAL markers in prompts are reserved for must-not-fail rules — don't inflate.** `assembleTeamLeadDecision` keeps CRITICAL only on temporal-qualifier preservation + don't-invent-specifics.
- **Prompt-vs-wrapper contradictions must be cross-checked at authoring time.** Before shipping a new archetype `behavioralProtocol` clause, grep the assembler wrappers (`assembleAgentHandoff` / `assembleRevisionHandoff` / `assembleReviewHandoff` / `assembleSynthesisHandoff`) for conflicting language.
- **Team-lead briefs preserve temporal qualifiers VERBATIM.** If the user used a temporal word (latest/current/newest/recent/today's/etc.), COPY it into the brief's task field exactly. Don't synonymize, don't genericize. Complementary to don't-invent-specifics.
- **Internal-system identifiers never reach user-facing surfaces.** No vendor names (Anthropic/Voyage/Exa/Supabase → "the AI provider"), no module paths, no file paths, no raw stack traces. `sanitizeFailureReason` handles failure emits.
- **Routing-half of agent↔user verification is ARCHITECTURAL (Sprint V), not a prompt fix.** Prompt guardrails catch "flag don't substitute" but can't route the flag back to the user mid-dispatch. Full solution: Sprint V's expanded scope (master plan §14.1) — new WDK checkpoint + `ask_user` for every archetype + team-lead pre-response Exa verification. Don't bolt on workarounds.
- **Temporal Context (today's date + reliable knowledge cutoff + months elapsed) injects into every `compileSystemPrompt` call + every team-lead-facing assembler (`assembleDirectHandoff`, `assembleSynthesisHandoff`, `assembleReviewHandoff`, threading on `assembleAgentHandoff` / `assembleRevisionHandoff`).** Date + cutoff + months computed by the API adapter via `formatCurrentDate` / `getTrainingCutoff` / `monthsSinceCutoff` (lives in `src/lib/agent-execution/model-cutoffs.ts`). Threaded via `HandleMessageOptions` / `OrchestratorWorkflowInput` → `RoutingContext` / step input → assemblers (`TemporalProjectContext` param). Layer 2 isolation preserved (orchestrator never calls `new Date()`, never imports `model-cutoffs.ts`). Mirror of `displayName` threading. Project Context (`projectName` + optional `projectBrief`) injects on the same path. Insertion point: after Platform Context, before PCP block.
- **`MODEL_TRAINING_CUTOFFS` values are *reliable knowledge cutoffs*, not raw training-data cutoffs.** Sonnet 4 = "January 2025"; Haiku 4.5 = "February 2025". These are the values Anthropic uses in Claude's own injected system prompt — the date past which the model should NOT be confident. When adding a new model, check Anthropic's published metadata; DON'T trust the model's self-report (recursion: a stale model gives a stale cutoff).
- **Memory extraction discipline: review prompt extracts memories ABOUT_USER only, NOT ABOUT_WORLD** (Sprint M Piece 3). The team lead's review prompt bakes a per-candidate self-check: *"Is this fact about the USER's context (preferences/role/industry/tools/decisions/patterns), or is this a fact ABOUT THE WORLD (research findings/market data/external state/world knowledge)? If world: DO NOT extract."* Research outputs live in `workflow_specialist_outputs` (workspace panel), not memory. DO examples ("user prefers casual tone", "user works in B2B SaaS marketing", "user approves blog drafts in 2 rounds", "user chose Postgres over Mongo for project X"). DO NOT examples (Q3 SaaS CAC averages, Stripe API deprecations, "Postgres handles JSON better than Mongo"). The discipline is enforced in the prompt, not the schema — renaming `knowledge` type was considered + rejected (touches ~15 files; the actual problem is what Sonnet extracts under that label, not the label itself). Test pin: `assembleReviewHandoff` system prompt contains the ABOUT_USER vs ABOUT_WORLD self-check phrasing + DO/DO NOT examples.
- **Review tool dual-tool surface with `tool_choice: "auto"`** (Sprint M Piece 5). The review step's executeAgent call sends `tools: [submit_review, propose_pcp_update]` with `toolChoice: { type: "auto" }` — Sonnet may fire one, both, or neither. Pre-Sprint-M was `toolChoice: { type: "tool", name: "submit_review" }` (forced); the flip to `auto` lets the optional `propose_pcp_update` companion fire only when an identity-level shift is genuinely worth surfacing. Fallback: if Sonnet returns no tool call at all (rare with auto + a clear prompt), `parseReviewToolCall` defaults to `verdict='approve'` with no memories and no proposals. **Don't re-force `submit_review`** — that breaks PCP self-evolution. The `propose_pcp_update` `section` field is bound to a closed enum of 14 active PCP section keys (V2-deferred sections excluded — Sonnet shouldn't propose updates to inactive sections).
- **Review tool `agentId` enum is dynamic per dispatch** (Sprint M Piece 3). `buildReviewTool(specialistOutputs)` builds the agentId enum at runtime from `specialistOutputs[].agentId` + the literal `"team_lead"` sentinel. Same dynamic-enum pattern as `team_lead_decision`'s. The team lead's actual UUID is included in the enum (alongside the sentinel) for cross-cutting team-wide observations. **Single source of truth on agentIds: `briefs[].agentId` = `outputs[].agentId` = the dynamic enum.** Don't introduce a separate "valid agentIds for memory attribution" registry. Hallucinated values (Anthropic should reject at the API layer) are defensively dropped at parse time with a warn-log; the `parseReviewToolCall(toolCall, validAgentIds?)` second param validates against the dynamic set. The `"team_lead"` sentinel translates to the team lead's actual agent UUID before saveMemory (sentinel→UUID happens at the orchestrator layer; memory module's `agent_id` column always carries a real FK).

### Voice
- **Voice rules live in `src/lib/voice-block.ts` — single source of truth.** Do NOT scatter voice/tone language across prompts (`content-team.ts`, archetype protocols, interview prompts). Add to voice-block.ts; it's appended at six call sites for the full block + the prose-archetype specialist call sites for the slim block.
- **Two voice surfaces.** (1) Full `buildVoiceBlock(displayName, contextSections)` — name greeting + comm-style + 8 anti-AI-ish rules + identity-question handling + warmth-from-substance. Injected at conversational team-lead surfaces (direct, review, synthesis, team-lead/specialist interview) + the team-lead-displayName path through `compileSystemPrompt`. (2) Slim `buildSpecialistVoiceBlock(contextSections)` — comm-style line (PCP-derived, nullable; no default-tone fallback) + the same 8 anti-AI-ish rules. Injected at prose-archetype specialist dispatch + revision (Writer / Reviewer / Strategist). Researcher / Analyst / Engineer dispatch + revision bypass it — their deliverables aren't prose; archetype protocols govern output shape.
- **Slim voice block returns `{staticRules, communicationStyleLine}` separately, by design.** `staticRules` is identical for every user and every dispatch — built for Chunk 0.5's cached prompt prefix. `communicationStyleLine` is per-user (PCP-derived) — built for the variable suffix. The two halves concatenate in `prompt-assembler.ts:buildSpecialistVoiceForAgent` today; Chunk 0.5 splits them across cache boundaries with a one-line caller change. Do NOT collapse the return shape into one string. The same 8-bullet `HUMAN_VOICE_RULES` constant is the source of truth for both `buildVoiceBlock` and `buildSpecialistVoiceBlock` — keep them in sync via the constant, never by edit-both.
- **Slim block injection lands BETWEEN `SPECIALIST_VERIFICATION_PROTOCOL` and `SPECIALIST_GUARDRAIL`.** Same contract as the verification protocol: only the specialist assemblers (`assembleAgentHandoff`, `assembleRevisionHandoff`) inject it. `compileSystemPrompt` does NOT inject the slim block — keeps the team-lead-vs-specialist surface boundary clean. The composition order is `[archetype protocol] → Platform Context → memoryBlock → PCP → SPECIALIST_VERIFICATION_PROTOCOL → SPECIALIST_VOICE_BLOCK (prose archetypes only) → SPECIALIST_GUARDRAIL`. Order is load-bearing — the GUARDRAIL's Rule-priority preamble names "the Verification Protocol above" which now sits two positions back; no rule in the slim block competes with that hierarchy because the slim block describes HOW to write prose, not WHAT to verify or WHO to listen to.
- **Soft 4500-token system-prompt budget for specialist dispatches.** `applyPromptBudgetGuard` in `prompt-assembler.ts` measures the composed specialist prompt after slim-voice + verification + guardrail are appended. If over 4500 tokens AND a low-confidence memory subsection is present, strip it via `stripLowConfidenceMemorySection`. Logs `[prompt-assembler.budget-trim]` or `[prompt-assembler.budget-overflow]` either way for telemetry. Per-component caps (memory 800, archetype protocols ~1200-1800 post-VPR, slim voice ~310, guardrail ~600) make binding rare in practice — the guard is a backstop, not a routine event. Only the specialist branch fires the guard; team lead and revision-side surfaces have their own composition shapes.
- **`displayName` threads via `HandleMessageOptions` → `RoutingContext` → assemblers** (conversational surfaces only). Orchestrator does NOT import user module; the API route (chat, interview) fetches `userModule.getDisplayName(user.id)` and passes it in options. Preserves Layer 2 isolation. The slim specialist voice block does NOT receive `displayName` — specialists never address the user directly; the team lead handles that in synthesis/direct.
- **`compileSystemPrompt(agent, contextSections, displayName?)`** — third parameter signals "user-facing surface." `undefined` = specialist (no full voice block from this path; the assembler may still inject the slim block when archetype is prose); `string | null` = conversational surface (full voice block appended).

### Streaming & Reliability
- Streaming always renders Markdown. 80ms throttle.
- `isTransientError` covers overloaded/429/5xx/network errors. Used by both `executeAgent` and `streamAgent`.
- **`APIUserAbortError` / native `AbortError` are NEVER transient.** Short-circuited ahead of the regex so deliberate user cancels don't trigger retry/fallback. Network abort regex is `/ECONNABORTED|connection aborted/i` (NOT `/aborted/i`).
- Mid-stream retry gated on `yieldedText` (not `yieldedContent`) — non-text yields can retry through fallback chain.
- Transient error after text committed → yield `truncated` and return cleanly. Don't hard-throw.
- Automatic Haiku fallback on Sonnet overload (two retries on primary, then fall back).
- **`AgentConfig.signal` + `ToolExecutor(..., signal?)` + `EmbeddingModule.embed(..., signal?)` are the cancellation surface.** Every WDK step caller wraps in `withStepAbort((signal) => …)` — per-step `AbortController` aborts in `finally`. Voyage has a 15s timeout backstop via `AbortSignal.any([caller, timeout])`.
- **User cancel ≠ failure.** `workflow.ts` top-level catch detects `APIUserAbortError` / `AbortError` via `isUserCancelError` → routes to `finalizeRunStep("cancelled")`. No `run_failed` SSE, no retry button. Partial text stays.
- **Failure SSE emits sanitized.** `handleFailureStep` runs `sanitizeFailureReason(reason)` before `run_failed`. Strips module-prefix tags, vendor names → "the AI provider", maps 401/429/5xx/network/parse to friendly copy. Raw reason persists to `workflow_runs.failure_reason`.
- **Realtime terminal transitions (`running → done/failed/cancelled/abandoned`) DO NOT trigger a reconnect stream.** `handleRealtimeStateChange` short-circuits via `isTerminalRunStatus`; clears `isLoading` + syncs `panel-store.updateRunSummary` as backstops for missed terminal sentinels. Why: `getReadable({startIndex: past-terminal})` never closes; meanwhile `openReconnectStream` synchronously locks `isLoading`. Non-terminal transitions (`running↔held`, checkpoint SET/MODIFIED/CLEARED) still reconnect.
- **SSE event handlers must be idempotent under replay.** CS-F3 made mount-reconnect always use `startIndex=0` to rebuild mid-stream specialist content from WDK's event buffer (the authoritative source). Three concrete rules:
  - **`task_status=running` clears the checkpoint ONLY on genuine revision transitions** (existing tab was `done`, now re-running). `clearCheckpoint()` lives INSIDE the `if (existing && existing.status === "done")` guard alongside `resetSpecialistTabForRevision`. Pre-Chunk-05 placement outside the guard wiped checkpoints under replay (SSE-F1).
  - **`checkpoint` event classification differs by reconnect context.** Original stream / mount-reconnect-before-resolve / Realtime-while-held → terminal (`fireTerminal` + `setCheckpoint`). Checkpoint-resolve reconnect → stale history, no-op. `skipCheckpointReplay: boolean` dep set to `true` ONLY in the checkpoint-resolve `useEffect`; defaults `false` everywhere else (SSE-F2 fix).
  - **Status-row handlers (`gap_suggestion`, `memory_saved`, `memory_suggestion`) MUST derive `setMessages` row id from a server-stable key, NOT `uuid()`.** `gap_suggestion` keys on `pendingRunId` (falls back to `archetype + userTask`); `memory_*` key on `memoryId`. Each runs `prev.some(m => m.id === id) ? prev : [...]`. Pre-fix bug: any reconnect duplicated gap card / memory rows.
- **Sprint M Piece 6: 5 new SSE event types in `OrchestratorEvent` for the Memory tab live feed** — `memory_learned` (key: `memoryId`), `memory_applied` (key: `memoryId`; emission deferred), `memory_reconciled` (key: `resultingMemoryId`; emission deferred), `memory_consolidated` (key: `consolidatedMemoryId`), `pcp_proposal` (key: `section` — one pending per section by design). All 5 follow the stable-derived-id pattern; sse-processor handlers route through `panel-store.appendMemoryEvent` which dedupes by `(kind, id)`. The `memoryEvents` array is capped at 200 per project, NOT persisted to localStorage — Memory tab open re-fetches from `/api/memories/events/recent` and merges with in-session SSE accumulation. `setPanelTab('memory')` auto-clears `memoryTabUnreadCount`. **Don't reintroduce uuid()-keyed memory event rows** — same anti-pattern as the gap_suggestion bug.
- **Server-side `/api/chat/stream` filter re-reads run state AT EVENT TIME, never at stream-open.** `isStaleCheckpointEvent(event, {currentStepIndex})` matches on `stepIndex` (not `status === "held"` — interactive runs have two suspend points sharing held status). Pre-SSE-F3 `runStatusAtOpen` snapshot dropped live checkpoints emitted AFTER a reconnect opened.
- **SSE `messageId` for logical-identity messages MUST equal DB `messages.id`.** Every WDK-era emit site derives its id via `messageIdFor(kind, runId, agentId?, revision?)` in `src/lib/uuid.ts` — deterministic UUIDv5 over a fixed namespace. Same value in the SSE event AND passed to `conversationModule.addMessage`. Survives replay-dedup AND step retry (PK collision → 23505 catch returns existing row). Don't use older string format (`"kickoff:<runId>"`). Don't reintroduce partial UNIQUE index on `(conv, run, agent_id-coalesced, role)` — collapses legitimate multiple team-lead messages per run.
- **System prompt MUST split into static prefix (cache_control: ephemeral) + variable suffix (uncached) — Chunk 0.5.** `AgentConfig.systemBlocks: { staticPrefix, variableSuffix }` is the canonical shape; agent-execution sends a 2-element `system` content array (1 element when suffix is empty). All 5 user-facing assemblers (`assembleAgentHandoff`, `assembleRevisionHandoff`, `assembleDirectHandoff`, `assembleReviewHandoff`, `assembleSynthesisHandoff`) populate `HandoffEnvelope.systemBlocks` directly; the legacy `systemPrompt` field is the concatenation, kept only for backward-compat with tests / read-only inspectors. **Static prefix carries**: archetype `behavioralProtocol`, Platform Context, slim voice block's `staticRules` (prose archetypes only), `SPECIALIST_VERIFICATION_PROTOCOL`, `SPECIALIST_GUARDRAIL`; for team-lead surfaces, the `directPrompt` content (which already includes Chunk 0.6's "## When you can't verify a user-named specific" section). **Variable suffix carries**: agent identity (interview-derived), `## Temporal Context`, `## Project Context`, `memoryBlock`, `## About This User` (PCP), slim voice `communicationStyleLine`, full `buildVoiceBlock` for team-lead surfaces. **Order change**: in the rendered prompt for specialist dispatches, archetype rules + Platform + Verification + Guardrail come BEFORE agent identity (the cross-user cache benefit dominates the order-shift cost; modern LLMs handle this fine). **Putting volatile content (Temporal, Project, memory, PCP, comm-style, workspace block) in the cached prefix breaks caching for the WHOLE request** — the prefix is byte-stable across users for shared content and byte-unstable per request when contaminated. Routing-decision assemblers (`assembleTeamLeadDecision`, `assembleDecomposition`, `assembleDirectIntentCheck`) put their whole prompt in `staticPrefix` with empty suffix — same caching as pre-0.5 (one-shot, Haiku, cheap). Tools also cache: when `tools` are passed, the LAST tool entry gets `cache_control: ephemeral` to cumulatively cache the whole tool schema.
- **`agent-execution` emits one `CACHE r=N w=N i=N o=N <model>` console.warn per Anthropic turn (both `executeAgent` and `streamAgent`).** Lightweight cost-analysis surface kept in production after the Chunk 0.5 cache-split verification — one log line per LLM turn, bounded. Format is front-loaded so the cache-read / cache-creation tokens fit in Vercel's log-table message-column preview (~30 chars), making `query="CACHE r="` filtering cheap. Use it when re-investigating cache behavior, debugging a regression in the cache-split contract, or doing a cost rollup against a deployment. Don't expand it into a per-turn SSE event — the diagnostic SSE event surface (`cache_debug`) was reverted post-verification to keep the production wire-shape clean; if structured cache telemetry is wanted later, route it through the session/tokens log surface instead of the SSE wire.

### Database & Workflow
- `workflow_runs` table stores every dispatch for panel rehydration. `workflow` module owns all reads/writes.
- `setTaskStatus` uses atomic JSONB merge via the `set_task_status` RPC (migration 202604220000006). `supersedeMemory` uses atomic INSERT+UPDATE via the `supersede_memory` RPC (migration 202604230000001). Other `workflow_runs` writes use direct UPDATE on specific columns and serialize via row-level locks. **Never read-modify-write a JSONB column OR compose multi-statement state transitions in JS** — Postgres row locks only serialize individual UPDATEs, not a SELECT-then-UPDATE sequence or an INSERT-then-UPDATE sequence, so in-memory merges / two-phase flips are races under concurrent workers. Rule applies to every module, not just `workflow_runs`. When you find such a pattern, move it to a `CREATE OR REPLACE FUNCTION` doing both operations in one transaction.
- `messages.workflow_run_id` stamps specialist messages so pill clicks fetch the exact run.
- **CHECK constraint gotcha**: When adding a new enum value to a TEXT column with `CHECK IN (...)`, widen the constraint in the SAME migration or writes fail silently under try/catch. Always grep for `CHECK.*IN.*(<column>)` first.

### WDK Orchestrator (Stage 3+)
- **Checkpoint waits MUST use WDK hooks** (`createHook` + `resumeHook`), never in-process polling. The legacy `awaitCheckpoint` poll loop is retired in Stage 4.
- **All LLM calls, DB reads, tool calls inside an orchestrator workflow MUST be inside `"use step"` functions** — workflow body is deterministic-only. Violating this breaks replay and can silently produce non-idempotent side effects.
- **Steps write DB state LAST, compute FIRST**. Ensures failure-before-write means nothing persists → retry is safely idempotent. UNIQUE constraints on `workflow_specialist_outputs (run, agent, revision)` + `workflow_source_urls (output_id, url)` do the natural dedup.
- **`getWritable()` must never be touched in workflow body** — all stream writes happen inside steps (WDK determinism rule). Workflow body passes the stream implicitly; steps call `getWritable().getWriter().write(event)` and MUST release the lock in a finally block or the request never terminates.
- **Normalized orchestration tables are the source of truth for specialist output**. JSONB `specialist_outputs` column is legacy (read-only during Stage 3 transition, dropped in Stage 4).
- **Hook tokens are `checkpoint:<trellisRunId>:<stepIndex>`** — POST `/api/checkpoint/[runId]` reads `checkpoint.stepIndex` from the row and calls `resumeHook` with that exact token.
- **FatalError inside any step ends the run**. The workflow's top-level catch stamps `status='failed'` + emits `run_failed`. WDK does NOT retry FatalError — use `RetryableError` for transient errors that should retry.
- **Parallel auto-mode multi-agent dispatch routes through `dispatchSpecialistTeamStep` (single step owns all writes); routing is wave-based via per-brief `dependsOn[]`.** Per-specialist `dispatchSpecialistStep` is reserved for single-brief waves and sequential team flows (interactive mode). Multiple parallel `dispatchSpecialistStep` calls would each acquire their own `getWritable()` writer, and writes from concurrent specialists' transform streams would race — re-opening the 2026-04-22 "kickoff bubble missing" bug class. The team-step solves this by (1) wrapping its body in `withStepWriter` so all `emitToStream` calls share ONE writer, and (2) buffering each specialist's stream events into a LOCAL emit sink (push-to-array via a per-agent `localEmit` closure) during `Promise.all`, then draining the buffers through the single writer in deterministic input-brief order after all specialists complete. Per-specialist tool lifecycle trackers MUST point at the local emit, never at `emitToStream` directly. **Routing (Chunk 1.5):** the team lead declares per-brief `dependsOn?: string[]` via the `team_lead_decision` tool schema; `planDispatchWaves(briefs)` (in `src/lib/orchestrator/dispatch-planner.ts`) computes ordered waves via Kahn's algorithm — specialists with no unresolved deps run together; downstream waves run with upstream-wave outputs as `priorOutputs` context. Auto mode dispatches each multi-brief wave through `dispatchSpecialistTeamStep` and each single-brief wave through `dispatchSpecialistStep`; interactive mode dispatches every brief in topological order through `dispatchSpecialistStep` with checkpoints between (per-brief, not per-wave). Stale `dependsOn` (referencing agentIds NOT in this dispatch's briefs) is filtered + warn-logged at plan time; cycles fall back to per-brief sequential in input order with a warn-log. Self-references are dropped at parser time in `parseTeamLeadDecision`. The legacy team-archetype heuristic gate (`shouldUseParallelDispatch`) was retired in Chunk 1.5 — too coarse: it forced Researcher+Writer teams sequential even when their briefs were on independent topics.

### Migrations
- **Migration filenames use 15-digit unique numeric prefixes**: `YYYYMMDD0000NNN_name.sql` (e.g., `202604160000007_users_display_name.sql`). Do NOT use the old `YYYYMMDD_NNN_name.sql` format — Supabase CLI collapses shared date prefixes into one version bucket and can't track them individually.
- **Never rename an applied migration file.** Once a migration's filename has been pushed to main OR applied via a branch's `workflow_dispatch` run, the DB's `schema_migrations` table has that version locked in. Renaming the local file breaks `supabase db push`'s version-match check with `"Remote migration versions not found in local migrations directory"` and silently blocks every future migration. If a bad filename lands, LEAVE IT — fix the convention for the NEXT migration instead. Chunk 05 (fix-sprint/05-runtime-polish) unblocked exactly this CI failure by renaming 3 local files BACK to match the frozen DB versions.
- **3-file naming exception**: `20260420205530_workflow_runs_realtime.sql`, `20260420232852_workflow_runs_replica_identity_full.sql`, `20260421000119_workflow_runs_rls_fix_auth_to_app_user_id.sql` use the 14-digit Supabase-CLI-default format, not the 15-digit convention. These 3 migrations were applied from the `sprint/wdk-stage-3` branch via `workflow_dispatch` on 2026-04-19 BEFORE that branch merged to main — the DB versions are frozen at the 14-digit shape and the repo filenames must match them. Do not rename.
- **Auto-applied on merge to main** via `.github/workflows/db-migrate.yml`. Runs `supabase db push` in CI using three GitHub secrets (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID`). Never run migrations manually in Studio.
- **Make every migration idempotent** (`ADD COLUMN IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT`, `ON CONFLICT DO NOTHING`). Re-runs in staging/dev mustn't hard-fail.
- **`supabase/.temp/` is gitignored** — contains the pooler URL with the embedded DB password.
- **When schema changes seem absent after push**: issue `NOTIFY pgrst, 'reload schema';` to refresh PostgREST's cache. "Could not find column X in the schema cache" is cache staleness, not a missing column.
- **`to_tsvector('english', text)` inside a STORED generated column expression requires an IMMUTABLE wrapper function on Postgres 16+.** The two-arg `to_tsvector(regconfig, text)` is classified STABLE (the dictionary lookup CAN change at session level via `default_text_search_config`); Postgres 16+ rejects STABLE expressions in STORED generated columns with `ERROR: generation expression is not immutable (SQLSTATE 42P17)`. The standard workaround is a `CREATE OR REPLACE FUNCTION ... LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT to_tsvector('english'::regconfig, ...) $$;` wrapper — IMMUTABLE is asserted by us, safe in our deployment because we never override the dictionary at runtime. Sprint M's `memories.search_text` rewrite hit this in CI run 25006907973 and was fixed via PR #26 introducing `memories_compute_search_text(...)`. Older migrations (e.g. `202604040000003_create_memories.sql:28`) that applied the raw two-arg form successfully on a then-older Postgres are vestigial — the column gets dropped + re-added through the wrapper by Sprint M's migration; the raw pattern is historical record only.
- **Migrations that DROP + ADD COLUMN ... STORED need `SET LOCAL maintenance_work_mem = '128MB';` at the top of the migration body if the table has any meaningful row count.** The per-row backfill that runs as part of ADD COLUMN STORED rewrites the table and exceeds Supabase's 32 MB `maintenance_work_mem` default — for `memories`, the failure mode is `ERROR: memory required is 41 MB, maintenance_work_mem is 32 MB (SQLSTATE 54000)` (CI run 25007390251). `SET LOCAL` only applies inside the current transaction (Supabase CLI wraps each migration in BEGIN/COMMIT), so other sessions and the connection pool are unaffected. 128 MB is comfortably above the observed need and gives headroom for table growth. Apply prophylactically to any migration that does ADD COLUMN STORED on a populated table.

### Interview & Identity
- **Archetype lowercase normalization at every boundary** — Sonnet's extract_data is instructed but not enforced; `finalizeInterview`, `workflow.createRun`, `findPendingGapRuns`, `handleGapBlock` all normalize + validate against `ARCHETYPES` enum.
- Task families computed at runtime from archetype + task_family field. NOT stored during interview (preserves Layer 2 isolation).
- Interview client is separate from agent-execution — do not consolidate.

### Auth
- Supabase Auth via `@supabase/ssr`. Two clients coexist: auth (anon + cookies), DB (service role).
- No RLS — app-level auth via service role key + `getAuthenticatedUser()` helper. Sufficient for small beta.
- Middleware refreshes tokens + redirects unauthenticated users.

### UI
- Tailwind v4: use `@plugin "@tailwindcss/typography"`, NOT `@import`.
- Read state from Zustand store at call time (`.getState()`) — don't close over it in `useCallback` deps. (Stale-closure bug in 57f6b50.)
- Workspace panel only renders on `/chat` route.

---

## Recent Changes (last 3 sprints, full detail)

When the next sprint ships, the oldest entry rolls to `docs/build-history.md`.

### Option C Chunk 2 — Sprint M (Memory Upgrade) — 2026-04-27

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

### Option C Chunk 1.5 — DAG dispatch (per-brief dependsOn) + one-brief-per-agentId contract — 2026-04-26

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

### Option C Chunk 1 — Stage 3.5-parallel (auto-mode parallel dispatch) + workspace_open ordering fix — 2026-04-26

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

*Older entries (Option C Chunk 0.5 — 2026-04-25; Option C Chunk 0.6 — 2026-04-25; Option C Chunk 0 — 2026-04-25; Shared Verification Protocol refactor (VPR) + gap-card replay-idempotence fix — 2026-04-24; Fix-sprint Chunks 01-06; Workflow audit — 2026-04-22; WDK Stages 1-3.5a — 2026-04-19→21; Voice & Personality Block + Profile Editor + Supabase Auto-Migration — 2026-04-19) moved to `docs/build-history.md`.*

## Active Known Gaps

Resolved gaps moved to `docs/design-decisions.md` under their respective tags.

### 1. Token budget enforcement before scaling — PLANNED (Sprint M.5)

Research agents with loosened limits can cost $0.08-0.12 per deep query. Per-session/per-day budget caps with UI warnings need to be wired before opening to real users. The session system has `token_usage` tracking and `budget` fields designed for this — plumbing is ready, enforcement is not.

**Planned fix (Sprint M.5):** Dedicated sprint immediately after Stage 4 retirement. Consumes Sprint M's cost telemetry hooks (`sessions.memory_operation_costs` JSONB + `increment_memory_cost` RPC; `memory_reconciliations.input_tokens/output_tokens` per-decision; `memory_consolidation_attempts.last_consolidations_created`). Builds: per-user-per-day cost rollup, workflow/dispatch limits per pricing tier (Free/Pro/Team), pre-dispatch budget checks with friendly warning UX. Also handles the DELETE authorization flip via `TRELLIS_MEMORY_ALLOW_DELETE=true` after reviewing `memory_reconciliations` audit-table evidence of `DELETE_SUPPRESSED` decisions (Sprint M Piece 2's safety gate). See `docs/roadmap-post-phase11.md`.

### 2. `memory_reconciled` + `memory_applied` SSE emission — DEFERRED (Sprint M follow-up)

Sprint M Piece 6 added 5 wire-stable SSE event types to `OrchestratorEvent`. 3 emit in this commit (`memory_learned`, `memory_consolidated`, `pcp_proposal`). 2 remain wire-stable but emission is deferred:

- **`memory_reconciled`** — would fire from `saveMemory`'s reconciliation branch (Piece 2). Requires saveMemory return-shape change to surface the reconciler's outcome (action + targetMemoryId + resultingMemoryId + reasoning) so the orchestrator can emit. Small follow-up — wire-stable today; the SSE handler in `chat/sse-processor.ts` is already in place. The Memory tab live feed handles its absence gracefully.
- **`memory_applied`** — would fire from `selectMemoriesForAgent` per memory used in a specialist's prompt. Requires hooking into the per-dispatch retrieval path. Useful telemetry but bounded value vs. cost (every dispatch fires N events; noisy). Sprint M.5 evaluates whether to ship behind a feature flag.

### 3. Conversation summarization — MEDIUM

Every LLM call sends the full conversation history. Performance degrades as conversations grow long. Prompt caching is already implemented. Next step: auto-summarize older messages after N turns. The session system's `context` field was designed for this.

### Related UX vision — PLANNED via Sprint BM-Core

Kyle's side-by-side editor vision (chat left, live deliverable right, inline edits flowing back to agents) is resolved by **Sprint BM-Core (Brainstorm Mode MVP)** — pre-brief clarifying questions + review-then-edit ownership + inline editing + edit-as-signal memory feedback, inside the existing workspace panel. See `docs/roadmap-post-phase11.md`. Scheduled post-integration-wave (position 8) so pre-brief and inline editing land on real work, not toy drafts. Live Task Web / node graph UI is a separate conditional sprint (BM-Graph).

---

## File Structure Reference

```
src/
  lib/                    → Backend modules (modular monolith)
    modules.ts            → Composition root (wires everything)
    feature-flags.ts      → isWdkOrchestratorEnabledForUser (returns true unconditionally as of PR #28; full deletion in Stage 4)
    agent-execution/      → LLM calls via Anthropic SDK (ONLY module touching SDK)
    orchestrator/         → Layer 1: intent routing + handoffs + review
      types.ts            → OrchestratorEvent (with runId envelope + run_failed), RoutingContext, HandoffEnvelope, etc.
      prompt-assembler.ts → Handoff envelopes + assembleTeamLeadDecision (merged call)
      memory-selector.ts  → Per-agent archetype-aware memory type filtering + MEMORY_TOKEN_BUDGET
      index.ts            → Legacy createOrchestrator() factory (dead code as of PR #28; deletion in Stage 4)
      workflow.ts         → Stage 3: orchestratorWorkflow ("use workflow") — composes steps into a durable run
      workflow-steps.ts   → Stage 3: all "use step" functions (dispatch/review/synthesize/checkpoints/failure)
      wdk-runner.ts       → Stage 3: sole boundary that calls start(), pipes WDK readable to SSE
      __tests__/routing-corpus.json       → 10-entry Haiku validation corpus
      __tests__/routing-corpus.test.ts    → Validation runner (ROUTING_CORPUS=true gated)
      __tests__/workflow-steps.test.ts    → Unit tests for pure helpers (full @workflow/vitest integration in Stage 3.5)
    templates/            → Hardcoded team/agent configs
      content-team.ts     → Riley, Morgan, Casey + directAnswerPrompt
    shared-types/         → Types shared across modules
    supabase/             → Auth client utilities (browser, server, middleware, get-user)
    user/                 → User identity (ensureUser, ensureUserByAuthId)
    team/                 → Team CRUD + Content Team seeding
    conversation/         → Message persistence + conversation CRUD
    agent-management/     → Agent CRUD + Interview (adaptive per-archetype per Sprint 2)
      interview-modules.ts → Per-archetype discovery topics (pure data)
      archetypes.ts       → 7 archetype definitions (incl. team_lead)
    context-profile/      → Personal Context Profile (PCP) — 14 sections
    embedding/            → Voyage AI text embeddings (voyage-3-large, 1024 dims)
    session/              → Server-side session tracking + token usage
    memory/               → Lessons, Knowledge, Habits, Decisions + hybrid retrieval
    tools/                → Tool resolution per archetype (web search, Exa, task families)
    project/              → Project CRUD + default "General" project
    workflow/             → workflow_runs persistence for panel rehydration
    db/                   → Supabase client connection + reference schema
  stores/
    workspace-store.ts    → Zustand: sidebar/project state (persisted)
    panel-store.ts        → Zustand: workspace panel state (persisted)
  app/                    → Next.js pages + API routes (routes ARE the adapter)
    api/chat/route.ts            → Chat endpoint — SSE adapter (calls WDK runner unconditionally; the legacy branch is dead code as of PR #28, removed in Stage 4)
    api/chat/stream/route.ts     → Stage 3: mid-run reconnect via WDK getReadable({ startIndex })
    api/chat/retry/route.ts      → Stage 3: retry-from-step (requires WDK flag)
    api/interview/               → Interview start, message, finalize
    api/checkpoint/[runId]       → Sprint 1 HITL + Stage 3: calls resumeHook when wdk_run_id is set
    api/workflows/               → Panel rehydration endpoints
    chat/ team/ interview/ settings/ login/   → Pages with error boundaries
  middleware.ts           → Route protection + auth token refresh
  components/
    sidebar/              → Sidebar, SidebarLayout, ProjectSwitcher, ConversationList, TeamList, UserArea
    workspace/            → WorkspacePanel, TaskPanel, TaskPanelSkeleton, TabBar, SpecialistTabContent, RunHistoryStrip, CheckpointBar
    chat/                 → ChatPanel, MessageInput, MessageBubble, ResumeBanner
    interview/            → InterviewChat, LiveCardPreview, ArchetypePicker, PcpLearningIndicator
    settings/             → ConfirmationDialog
    ui/                   → shadcn/ui components + Skeleton
docs/
  build-history.md        → Full detail on shipped phases/sprints (pre-Phase 11)
  design-decisions.md     → All architecture decisions, tagged + dated, ⭐ for live invariants
  roadmap-post-phase11.md → Active 9-sprint plan
  sprint-m-memory-upgrade.md → Sprint M detailed plan
  orchestration-audit.md  → Routing audit that drove Phase 11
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
