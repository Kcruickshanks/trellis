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

## Current State (2026-04-25)

- **Active work**: Option C in flight. Chunk 0 (voice-block-for-specialists) shipped. Chunk 0.6 (team-lead silent-substitution rule + global Temporal/Project Context) shipped. Next: Chunk 0.5 (prompt-cache split — handoff bootstrapped at `~/.claude/plans/option-c/03-prompt-cache-split/`).
- **Last shipped**: Chunk 0.6 — team-lead direct-mode substitution rule + global Temporal/Project Context. Three layers: (1) "## When you can't verify a user-named specific" section in `buildBaseDirectPrompt` mirrors `SPECIALIST_GUARDRAIL` bullet 1 for the team-lead surface; (2) Temporal Context block (today's date + reliable knowledge cutoff + months elapsed) injected into every `compileSystemPrompt` + 5 user-facing assemblers; (3) Project Context block when project in scope. New `src/lib/agent-execution/model-cutoffs.ts` exports `MODEL_TRAINING_CUTOFFS` (Sonnet 4 = "January 2025", Haiku 4.5 = "February 2025" — Anthropic's published *reliable knowledge* cutoffs) + helpers. Layer 2 isolation preserved (adapter computes, orchestrator threads strings, mirrors `displayName` pattern). Three new ⭐ Prompts invariants. Drove this: 2026-04-25 preview where Riker confidently asserted "GPT-4o is OpenAI's latest" on a stale-by-15-months prior. Full detail in Recent Changes below.
- **Active gaps**: Chunk 0.5 (prompt-cache split). Stage 3.5 (parallel auto-mode dispatch under WDK + `@workflow/vitest` integration tests). Sprint M (per-agent memory attribution + reconciliation + consolidation + PCP self-evolution + Memory tab — bridges the "memory doesn't stick" failure trace surfaced by Chunk 0 preview testing). Sprint M.5 (token budget enforcement). Sprint V (agent↔user verification — expanded scope per master plan §14.1 to cover team-lead pre-response Exa verification, the architectural fix that Chunk 0.6's prompt rules anchor toward).
- **Modules**: 12 active Layer 2 modules.
- **Tests**: 665 + 21 skipped (routing corpus gated behind `ROUTING_CORPUS=true`; VPR live LLM regression corpus gated behind `PROMPT_REGRESSION=true`).
- **Sprint sequence**: Option C — Chunk 0.5 → Chunk 1 (Stage 3.5-parallel) → Chunk 2 (Sprint M) → Chunk 3 (Stage 4 retirement) → Chunk 4 (Stage 3.5 integration tests). Then post-Option-C: Sprint M.5 → Sprint 3 (projects) → Sprint 4 (tool registry) → Sprint 5 (runtime) → Sprint 6 (Drive) → Sprint 7 (write + integrations) → Sprint V (agent↔user verification, expanded scope) → Sprint BM-Core → Sprint BM-Graph. See `~/.claude/plans/ok-ya-let-s-run-witty-tiger.md` (master plan) + `docs/roadmap-post-phase11.md`.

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
- **Durable workflows**: Vercel Workflow DevKit (`workflow` + `@workflow/next`, GA 2026-04-16) — Stage 3+ orchestrator behind `USE_WDK_ORCHESTRATOR_USER_IDS` flag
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

### Memory
- Memory token budget: **800 tokens** (`MEMORY_TOKEN_BUDGET` in `memory-selector.ts`). Lessons first, low-confidence capped at 5.
- Each archetype gets a filtered memory-type subset (see `memory-selector.ts`).
- Embeddings: Voyage AI `voyage-3-large`, 1024 dimensions.
- Hybrid retrieval: 70% semantic + 30% keyword via RRF. Current-project memories get +0.3 boost.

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
- **Parallel auto-mode multi-agent dispatch routes through `dispatchSpecialistTeamStep` (single step owns all writes).** Per-specialist `dispatchSpecialistStep` is reserved for single-agent dispatches and sequential team flows (interactive mode + Researcher → Writer pipelines). Multiple parallel `dispatchSpecialistStep` calls would each acquire their own `getWritable()` writer, and writes from concurrent specialists' transform streams would race — re-opening the 2026-04-22 "kickoff bubble missing" bug class. The team-step solves this by (1) wrapping its body in `withStepWriter` so all `emitToStream` calls share ONE writer, and (2) buffering each specialist's stream events into a LOCAL emit sink (push-to-array via a per-agent `localEmit` closure) during `Promise.all`, then draining the buffers through the single writer in deterministic input-brief order after all specialists complete. Per-specialist tool lifecycle trackers MUST point at the local emit, never at `emitToStream` directly. Routing decision is the pure helper `shouldUseParallelDispatch({executionMode, briefs, team})` — gates on `executionMode === "auto"` AND `briefs.length > 1` AND no Researcher → Writer/Communicator pipeline (writer needs researcher's output as input).

### Migrations
- **Migration filenames use 15-digit unique numeric prefixes**: `YYYYMMDD0000NNN_name.sql` (e.g., `202604160000007_users_display_name.sql`). Do NOT use the old `YYYYMMDD_NNN_name.sql` format — Supabase CLI collapses shared date prefixes into one version bucket and can't track them individually.
- **Never rename an applied migration file.** Once a migration's filename has been pushed to main OR applied via a branch's `workflow_dispatch` run, the DB's `schema_migrations` table has that version locked in. Renaming the local file breaks `supabase db push`'s version-match check with `"Remote migration versions not found in local migrations directory"` and silently blocks every future migration. If a bad filename lands, LEAVE IT — fix the convention for the NEXT migration instead. Chunk 05 (fix-sprint/05-runtime-polish) unblocked exactly this CI failure by renaming 3 local files BACK to match the frozen DB versions.
- **3-file naming exception**: `20260420205530_workflow_runs_realtime.sql`, `20260420232852_workflow_runs_replica_identity_full.sql`, `20260421000119_workflow_runs_rls_fix_auth_to_app_user_id.sql` use the 14-digit Supabase-CLI-default format, not the 15-digit convention. These 3 migrations were applied from the `sprint/wdk-stage-3` branch via `workflow_dispatch` on 2026-04-19 BEFORE that branch merged to main — the DB versions are frozen at the 14-digit shape and the repo filenames must match them. Do not rename.
- **Auto-applied on merge to main** via `.github/workflows/db-migrate.yml`. Runs `supabase db push` in CI using three GitHub secrets (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_ID`). Never run migrations manually in Studio.
- **Make every migration idempotent** (`ADD COLUMN IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT`, `ON CONFLICT DO NOTHING`). Re-runs in staging/dev mustn't hard-fail.
- **`supabase/.temp/` is gitignored** — contains the pooler URL with the embedded DB password.
- **When schema changes seem absent after push**: issue `NOTIFY pgrst, 'reload schema';` to refresh PostgREST's cache. "Could not find column X in the schema cache" is cache staleness, not a missing column.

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

### Option C Chunk 0.6 — Team-lead silent-substitution rule + global Temporal/Project Context — 2026-04-25

Closes the team-lead silent-substitution failure mode Kyle surfaced in Chunk 0's preview test: Riker confidently asserted *"GPT-4o is OpenAI's latest major release"* on 2026-04-25 — silently stale by ~15 months past Sonnet 4's reliable knowledge cutoff (January 2025). Master plan §4.6 + §6.11 documented three structural gaps; this chunk closes Gaps 1 + 2. Gap 3 (architectural team-lead pre-response verification capability) is Sprint V's expanded scope (master plan §14.1).

**Three-layer fix (commit `2abcc75`, +952 / −12 across 15 files):**

- **Layer 1 — silent-substitution rule for team-lead direct mode.** New "## When you can't verify a user-named specific" section in `buildBaseDirectPrompt` (`content-team.ts`). Mirrors `SPECIALIST_GUARDRAIL` bullet 1 for the conversational surface — same RULE, different voice. Names the verification offer ("could you share a link, or want me to have a Researcher look into it?"), the routing-decision affordance (Researcher dispatch with verify-X brief, or `missingRole="researcher"` gap), and explicitly references the symmetric specialist rule for cross-surface contract visibility. Single-source-of-truth via structural inheritance, NOT copy-paste of identical wording.

- **Layer 2 — global Temporal Context primitive.** New `buildTemporalContextBlock(ctx)` helper. `compileSystemPrompt` gains 4th optional param `temporal?: TemporalProjectContext`. Block injects AFTER Platform Context, BEFORE PCP. Same block also injects in the four assemblers that bypass `compileSystemPrompt` (`assembleDirectHandoff`, `assembleSynthesisHandoff`, `assembleReviewHandoff`, threading on `assembleAgentHandoff` / `assembleRevisionHandoff`). Block prose: *"Today is [Day, Month DD, YYYY]. Your training data has a cutoff of [Month YYYY] — that's [N] months before today. When the user names a subject that changes frequently (products, prices, versions, policy, news, sports rosters, public figures' roles, current events), assume your knowledge may be stale and verify before asserting."*

- **Layer 3 — active project name (when in scope).** New `buildProjectContextBlock(ctx)` helper renders `## Project Context\nYou're working in the user's "[Name]" project. [optional brief.]` after Temporal Context.

- **Plumbing — `MODEL_TRAINING_CUTOFFS` + adapter threading.** New file `src/lib/agent-execution/model-cutoffs.ts` exporting `MODEL_TRAINING_CUTOFFS` (Sonnet 4 = "January 2025", Haiku 4.5 = "February 2025" — Anthropic's published *reliable knowledge* cutoffs, the values Anthropic itself uses in Claude's own injected system prompt) + `formatCurrentDate` + `monthsSinceCutoff` + `getTrainingCutoff` helpers. API adapters (`chat/route.ts` + `chat/retry/route.ts`) compute the four temporal fields ONCE per request via the helpers + `projectModule.getProject(projectId)?.name` for project name. Threading: `HandleMessageOptions` (legacy) / `WdkStartParams → OrchestratorWorkflowInput` (WDK) → `RoutingContext` / step input → `temporalFromCtx(ctx)` / `temporalFromInput(input)` → assemblers. **Layer 2 isolation preserved**: orchestrator never calls `new Date()` itself, never imports `model-cutoffs.ts`, never calls `projectModule`. Mirrors `displayName`'s threading pattern exactly.

**CLAUDE.md invariants added:** 3 new ⭐ Prompts (silent-substitution applies to all user-facing surfaces; Temporal Context contract; reliable-knowledge-cutoff values, not raw training-data). Plus 1 ⭐ entry in `docs/design-decisions.md` `[prompts]`.

**What this unlocks + what's deferred:**
- **Unlocks**: Riker now flags unverifiable user-named specifics honestly (preview-tested 2026-04-25 — answered "I can't verify GPT 5.5 — could you share a link, or would you prefer I have Maya research what's actually known?" without substituting GPT-4o-style adjacent claims). Every prompt is structurally anchored to "now". The Chunk 0.5 (prompt-cache split) prefix/suffix layout cleanly accommodates Temporal/Project Context as variable-suffix blocks.
- **Deferred to Sprint V (master plan §14.1)**: architectural team-lead verification capability — `subjectVerificationNeeded` + `verificationQuery` extension to `team_lead_decision` + a pre-response Exa search inlined as `## Verification Result` into the team-lead's context. ~$0.01 + 1-2s when verification fires; gated by Haiku's flag. Cost/latency justified by closing the silent-substitution class entirely.
- **Deferred to Sprint M**: user locale/timezone/language (PCP schema add).
- **Deferred to Stage 3.5 / Sprint M**: run-mode (auto vs interactive) prompt injection.
- **Deferred to a future sprint**: per-agent-model cutoff lookup. Today the adapter pins Sonnet 4 for the cutoff; a Haiku-fallback specialist sees a 1-month-too-old cutoff. Discrepancy is small; the rule's spirit still anchors correctly.

Tests: 619 → **665 + 21 skipped** (+46 across `model-cutoffs.test.ts` (12), `prompt-assembler.test.ts` (25+ for Temporal/Project blocks + threading regressions), `content-team.test.ts` (9 for Layer 1 silent-substitution), `wdk-runner.test.ts` (fixture extension)). Typecheck clean.

### Option C Chunk 0 — Voice-block-for-specialists tactical patch — 2026-04-25

Pre-fix: `buildVoiceBlock` was injected only at conversational team-lead surfaces (direct / review / synthesis / interview). Specialist dispatch deliberately bypassed it on the principle that specialists produce deliverables, not chat. But Kyle's most-corrected agent is Casey the Writer ("less formal, drop the jargon, more human"), and the corrections never stuck because no anti-AI-ish writing rule reached Casey's prompt with structural weight. Chunk 0 ships the relief patch (1-2 days); Sprint M is the architectural fix (3-5 ships out).

**What shipped (commit `27b3cbd` via PR #17, +736 / −22 across 6 files):**

- **`src/lib/voice-block.ts`** — module-level `HUMAN_VOICE_RULES` constant (single source of truth for the 8 anti-AI-ish bullets). New `buildSpecialistVoiceBlock(contextSections?): { staticRules, communicationStyleLine }` returns the two-half shape designed for Chunk 0.5's cache split (static rules → cached prefix; comm-style line → variable suffix). Skip-list excludes greeting paragraph (specialists don't address user), identity-question handling, warmth-from-substance — none apply to specialist deliverables.
- **`src/lib/orchestrator/prompt-assembler.ts`** — `PROSE_VOICE_ARCHETYPES = {writer, reviewer, strategist}` set + `buildSpecialistVoiceForAgent(agent, contextSections)` helper. Wired into `assembleAgentHandoff` + `assembleRevisionHandoff` BETWEEN `SPECIALIST_VERIFICATION_PROTOCOL` and `SPECIALIST_GUARDRAIL`. Soft 4500-token guard (`applyPromptBudgetGuard`) on the composed specialist prompt — over budget AND low-confidence memory present → strip via `stripLowConfidenceMemorySection`; otherwise log `[prompt-assembler.budget-overflow]`.
- **Skip-list (no slim block)**: Researcher (reference docs with structure governed by Researcher's Output Structure + Sources sections), Analyst (data outputs are Methodology-First + Actionable Output, not prose), Engineer (code/config artifact-shapes, not prose). Locked per-archetype gating list in `docs/design-decisions.md` `[prompts]` ⭐ entry.

**CLAUDE.md `Voice` section** overhauled (4 → 7 bullets) covering: two voice surfaces (full vs slim); structured `{staticRules, communicationStyleLine}` return shape rationale; injection-point composition order; soft 4500-token budget; displayName threading (full block only); `compileSystemPrompt` displayName signal.

**Preview-test (2026-04-25) surfaced two architectural truths the patch was always going to be limited by:**
1. **Interview-baked agent prompts can override late voice rules.** Kyle's Alex (Writer) had interview-generated `system_prompt` clauses like *"You communicate in a straightforward, professional tone... use comparison tables and bullet points strategically"* that directly contradicted the slim block's "Prefer prose over bullet-lists" rule. Identity statements at the TOP of the prompt outrank late voice rules in transformer attention. Tactical fix: Alex's `system_prompt` rewritten directly in production DB (Supabase MCP UPDATE, scoped to Kyle's account; original preserved in `~/.claude/plans/option-c/01-voice-block-tactical/feedback/agent.md`). Structural fix: Sprint M Piece 7 (editable agent system_prompt UI + interview-flow rewrite that produces less prescriptive voice instructions).
2. **Memory captures the corrections but never consolidates.** Supabase MCP query confirmed Kyle's user has 158 confirmed memories, 100% unattributed (`agent_id = null`), of which ~30 are explicitly about avoiding AI-ish writing patterns. None consolidated. Memory selector's 800-token budget admits ~5-8 per dispatch via hybrid retrieval; even those land as 5-8 separate ~50-100-token rules competing for Sonnet's attention, not one durable signal. Validates Sprint M scope (Pieces 3 + 4: per-agent attribution + consolidation).

Tests: 585 → **619 + 21 skipped** (+34 across `voice-block.test.ts` (13 pins for structured return + cache-stability) + `prompt-assembler.test.ts` (21 pins for prose-DOES-include + non-prose-DOES-NOT-include + ordering + budget guard happy/trim/overflow paths)). Typecheck clean.

### Shared Verification Protocol refactor (VPR) + gap-card replay-idempotence fix — 2026-04-24

Two pieces of work shipped together on `refactor/verification-protocol-shared-block`. (a) The Verification Protocol Refactor (VPR) factors the Class A/B + Source-of-X + Error Recovery + Output Structure + Confidence Calibration shape out of six archetype `behavioralProtocol` strings into ONE shared `SPECIALIST_VERIFICATION_PROTOCOL` block, plus adds an instruction-hierarchy preamble to `SPECIALIST_GUARDRAIL`. Plan at `~/.claude/plans/shared-verification-protocol-refactor.md` (T1-T11.5, all checked). (b) A root-cause fix Kyle caught during VPR's preview-test run: the "Create [archetype]" gap-suggestion card rendered twice when the team lead identified a missing role (DoubleAskingForStrategistHAR.ha, `49fb4e3`).

**(a) VPR — what shipped (13 commits, T1 → T11.5):**

- **T1 — instruction-hierarchy preamble in `SPECIALIST_GUARDRAIL`** (`prompt-assembler.ts`). New 2-3 sentence preamble at the top of the GUARDRAIL block names the precedence order: (1) Specialist Rules > (2) archetype protocol > (3) Verification Protocol > (4) brief > (5) PCP/memory. The brief can scope WHAT a specialist does for a run; it does NOT override HOW they verify or the six Specialist Rules. Closes the C21 instruction-hierarchy-explicitness class from the meta-review (`plans/hi-please-review-system-starry-thacker.md`). Existing 6 GUARDRAIL bullets unchanged.

- **T2 — `SPECIALIST_VERIFICATION_PROTOCOL` constant** (`prompt-assembler.ts`, ~420 tokens). Carries: (1) Class A/B classification shape + default-to-Class-A fallback + subject-level backstop against keyword-stripping; (2) the three-case User-Provided-Inputs-Primary pattern; (3) Error Recovery; (4) default Output Structure (flags → findings → gaps, with archetype-may-refine clause); (5) Confidence Calibration. Each archetype protocol continues to name its OWN Class A triggers, cross-domain examples, Source-of-X cases, domain-specific output sections, and any archetype-unique rules.

- **T3 — inject the shared block in specialist assemblers ONLY** (`assembleAgentHandoff` + `assembleRevisionHandoff`). Block order in composed specialist prompts becomes `[interview systemPrompt]` → `[archetype behavioralProtocol (slimmer)]` → `Platform Context` → `memoryBlock` → `PCP` → **`SPECIALIST_VERIFICATION_PROTOCOL` (NEW)** → `SPECIALIST_GUARDRAIL` (with new preamble). Team-lead surfaces (direct / review / synthesis / decomposition / decision / intent-check) NOT touched — those aren't deliverable-production contexts and have their own dedicated prompts. `compileSystemPrompt` does NOT include the new block (same boundary contract as `SPECIALIST_GUARDRAIL`).

- **T4-T9 — strip shared shape from six archetypes** (`archetypes.ts`). Researcher (T4), Writer (T5), Analyst (T6), Strategist (T7), Engineer (T8), Reviewer (T9) all shrink 15-45% each as they drop the shape that's now in the shared block. They KEEP their domain-specific Class A triggers (Researcher: 3 categories + 10-domain time-varying-subject list + domain-adaptive 2-weeks/1-quarter/1-year thresholds; Writer: 3 categories for prose; Reviewer: 3 categories for spot-check; Strategist: 3 categories for market/policy/people state; Engineer: 5 categories for version state), their cross-domain examples, their Source-of-X cases, and their archetype-unique refinements (Researcher's Tool Use / Stop Conditions / Iterative Search / Source Citation; Writer's Structure Before Prose / Match the Format / Revisions Replace; Analyst's Methodology-Visible-Conclusion-First / Confidence Levels / Actionable Output; Strategist's Framework Selection / Always Name One Risk Per Path / Prioritization Rationale; Engineer's Security / Error Handling / Produce the Right Deliverable Shape / Explain Trade-offs; Reviewer's What Review Means Here / Internal Quality Standards / What to Surface / fix-don't-annotate output override). Researcher specifically adopted the cleaner Tool Use + Output Structure prose from Kyle's `researcher-prompt-rewrite.md` draft WHILE PRESERVING the Class A/B naming + trigger list + domain-adaptive thresholds the draft omitted. `team_lead` archetype untouched (no `behavioralProtocol`).

- **T10 — cross-archetype dedup assertion** (`prompt-assembler.test.ts`). Test pin: for each pair of archetypes, no shape-fragment string from the shared block appears in both protocols. Guards against drift back to per-archetype duplication.

- **T11 — CLAUDE.md invariants + design-decisions entry.** Five new ⭐ Prompts invariants: shape lives in shared block (with archetype-specific triggers + examples per-archetype); instruction hierarchy explicit in GUARDRAIL preamble; shared block injected only by specialist assemblers, never by `compileSystemPrompt`; do NOT weaken Class A/B to single-keyword gating. design-decisions.md `[prompts]` ⭐ entry naming the meta-review and the per-archetype application map.

- **T11.5 — live LLM regression corpus** (`verification-regression-corpus.test.ts`, gated behind `PROMPT_REGRESSION=true`). Five canned scenarios run Sonnet against the shared-block-equipped specialists and use Haiku as a structured grader. All 5 scenarios pass on the latest run: Class A time-varying subject (Intel/Mac), Class B evergreen concept (x86 architecture), user-provided data primacy (Q3 numbers), instruction-hierarchy conflict (avoidance vs Source Citation), revision persists the shared block. Cost ~$0.40 per full run; not in CI; Claude runs locally.

**(b) Gap-card replay-idempotence fix (1 commit, `49fb4e3`).** Reported by Kyle on 2026-04-24 from the Strategist gap-block scenario. Captured in `DoubleAskingForStrategistHAR.ha` — two SSE streams replayed the same five WDK-indexed events (POST `/api/chat` at 22:43:55, 14.5s total; GET `/api/chat/stream?startIndex=0` reconnect at 22:44:09, 0.8s total). The team-lead bubble (`agent_start`/`text`/`agent_done` keyed on UUIDv5 messageId from Chunk 05) survived; the gap-suggestion card (keyed on per-event `uuid()`) duplicated.

- **Root cause: status-row handlers (`gap_suggestion`, `memory_saved`, `memory_suggestion`) violated the SSE-idempotence-under-replay invariant.** All three used `id: uuid()` per event in `setMessages`, so the local-state dedup (`prev.some(m => m.id === id)`) could not match across replay. Same architectural shape Chunk 05 fixed for the bubble path; this event family was missed in that pass.
- **Trigger of stream B: `markAwaitingGap` writes status='awaiting_gap' to `workflow_runs` BEFORE the gap-step's SSE events flow through.** Realtime fires on the status change. `awaiting_gap` is correctly NOT in `TERMINAL_RUN_STATUSES` (the reconnect is a real safety net for connection drops mid-step — without it, a Vercel infra cut between `markAwaitingGap` and the gap_suggestion emit would leave the user waiting forever for events that never arrive). The right fix is on the handler, not the terminal classification.
- **Fix.** Each handler now derives its `setMessages` row id from a server-stable key. `gap_suggestion`: `gap-suggestion:${pendingRunId}` (one card per blocked run; falls back to `gap-suggestion:${archetype}:${userTask}` for the legacy informational path that emits no run id). `memory_saved`: `memory-saved:${memoryId}`. `memory_suggestion`: `memory-suggestion:${memoryId}`. Added `memoryId` to the `memory_saved` server emit at `workflow-steps.ts:saveMemory` and `orchestrator/index.ts` (legacy path) — `memory_suggestion` already had it. Each handler also runs the `prev.some(m => m.id === id) ? prev : [...]` guard so a replay returns prev unchanged. +7 unit tests in `sse-processor.test.ts`.
- **Sibling sweep** (per `feedback_broaden_fixes.md`). `tool_activity` already idempotent (filters all prior tool-activity rows before adding one). `status` working-active row duplicates filtered at end-of-stream. No other status-row handlers needed touching. New ⭐ invariant added to Streaming & Reliability: "Status-row handlers MUST derive their `setMessages` row id from a server-provided stable key, NOT `uuid()`."

**Strategist routing in the original HAR was correct, not a bug.** "Plan for Q4" needs strategic planning; the team lead correctly flagged the missing role. The conservative call to gap-block fully rather than dispatch Analyst on the analysis half is a routing-policy judgment, not a bug. Side effect: VPR's preview-test scenario 3 (Analyst Source-of-Data primacy) didn't actually exercise the rule on this prompt — to test it cleanly, prompt only the analysis half ("analyze my Q3 — revenue $240k, profit $10k, churn 8%") OR add a Strategist to the team first.

**What this unlocks:**
- Future new archetypes (when `tool_registry` / Sprint 4 adds them) inherit the verification shape structurally via the shared block rather than needing to re-adopt the rules. Slim-down per archetype is now a one-line strip rather than a full rewrite.
- Per-dispatch token cost: shared block ~+420 tokens, six archetypes shrink ~−100 to −400 tokens each, net per-dispatch tokens ~unchanged or slightly lower depending on which specialist runs. Researcher net negative; smaller archetypes net positive but small.
- Refresh / reconnect path is now safe for status-row events too — the gap-card and memory-suggestion / memory-saved variants of the bubble-doubling bug Chunk 05 fixed are closed.

**Out of scope (deferred):** Task 12 preview-verification (5 scenarios Kyle runs in Vercel preview); a second prompt audit (handoff at `docs/handoff-prompt-audit.md`, written this morning before the VPR refactor pre-empted it — open question whether to run it).

Tests: 549 → **585 + 21 skipped** (+36 across VPR-T1/T2/T3/T10 prompt-assembler pins + VPR-T11.5 corpus + gap-card SSE idempotence + memory-event idempotence + Chunk 06's other test additions). Typecheck clean.

*Older entries (Fix-sprint Chunk 06 — 2026-04-24; Fix-sprint Chunk 05 — 2026-04-24; Fix-sprint Chunk 04 — 2026-04-23; Fix-sprint Chunk 03 — 2026-04-22; Fix-sprint Chunk 02 + realtime terminal-reconnect hotfix — 2026-04-22; Fix-sprint Chunk 01 — 2026-04-22; Workflow audit — 2026-04-22; WDK Stage 3.5a — 2026-04-21; WDK Stage 3 — 2026-04-21; WDK Stage 2 — 2026-04-19; WDK Stage 1 + Brief Mirror-Framing — 2026-04-19; Voice & Personality Block + Profile Editor + Supabase Auto-Migration — 2026-04-19) moved to `docs/build-history.md`.*

## Active Known Gaps

Resolved gaps moved to `docs/design-decisions.md` under their respective tags.

### 1. PCP does not evolve from conversations — PLANNED (Sprint M)

Sprint 2's adaptive interview enriches the PCP during interview flows. The remaining gap is the chat-time path: memories captured during conversations don't flow back into PCP sections.

**Planned fix (Sprint M, Piece 5):** Team lead gets a `propose_pcp_update` tool during review. When the team lead notices something identity-level, it proposes a PCP update. Updates land as `status: 'pending_review'` for user confirmation. `proposeUpdate()` already exists and auto-accepts — Sprint M changes it to pending-state for agent-initiated proposals while preserving auto-apply for user-initiated updates. Full plan at `docs/sprint-m-memory-upgrade.md`.

### 2. Token budget enforcement before scaling — PLANNED (Sprint M.5)

Research agents with loosened limits can cost $0.08-0.12 per deep query. Per-session/per-day budget caps with UI warnings need to be wired before opening to real users. The session system has `token_usage` tracking and `budget` fields designed for this — plumbing is ready, enforcement is not.

**Planned fix (Sprint M.5):** Dedicated sprint immediately after Sprint M. Consumes Sprint M's cost telemetry hooks. Builds: per-user-per-day cost rollup, workflow/dispatch limits per pricing tier (Free/Pro/Team), pre-dispatch budget checks with friendly warning UX. See `docs/roadmap-post-phase11.md`.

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
    feature-flags.ts      → isWdkOrchestratorEnabledForUser (Stage 3 allowlist)
    agent-execution/      → LLM calls via Anthropic SDK (ONLY module touching SDK)
    orchestrator/         → Layer 1: intent routing + handoffs + review
      types.ts            → OrchestratorEvent (with runId envelope + run_failed), RoutingContext, HandoffEnvelope, etc.
      prompt-assembler.ts → Handoff envelopes + assembleTeamLeadDecision (merged call)
      memory-selector.ts  → Per-agent archetype-aware memory type filtering + MEMORY_TOKEN_BUDGET
      index.ts            → Legacy createOrchestrator() factory (behind WDK flag; retired in Stage 4)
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
    api/chat/route.ts            → Chat endpoint — SSE adapter (Stage 3: gates on USE_WDK_ORCHESTRATOR_USER_IDS)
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
