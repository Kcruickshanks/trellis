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

## Current State (2026-04-24)

- **Active work**: None active. Fix-sprint from modular audit fully shipped (Chunks 01-06). Verification Protocol Refactor (VPR) shipped. Status-row replay-idempotence fix shipped. Next available work is Stage 3.5 (parallel auto-mode dispatch under WDK + `@workflow/vitest` integration tests).
- **Last shipped**: Shared Verification Protocol refactor (VPR) + gap-card replay-idempotence fix — 2026-04-24, on `refactor/verification-protocol-shared-block`. Two pieces of work on one branch. (a) VPR factored Class A/B + Source-of-X + Error Recovery + Output Structure + Confidence Calibration shape out of six archetype `behavioralProtocol` strings into ONE shared `SPECIALIST_VERIFICATION_PROTOCOL` block injected by `assembleAgentHandoff` / `assembleRevisionHandoff`; added an instruction-hierarchy preamble to `SPECIALIST_GUARDRAIL`; six archetypes shrunk 15-45% each; cross-archetype dedup test pin guards drift; live LLM regression corpus (5 scenarios, all passing) gated behind `PROMPT_REGRESSION=true`. (b) Gap-card double-render fix Kyle caught during VPR preview-test: `gap_suggestion`, `memory_saved`, `memory_suggestion` SSE handlers were creating their `setMessages` row with `id: uuid()` per event, defeating the local dedup under any replay scenario (Realtime-on-awaiting_gap, mount-reconnect, continuity); now derive id from a server-stable key (`pendingRunId` for gap; `memoryId` for memory events). Six new ⭐ Live Invariants total (5 Prompts for VPR; 1 Streaming & Reliability for status-row idempotence). Fix-sprint Chunk 06 (hygiene cleanup — P3 code + per-archetype prompt + interview cleanups, 11 commits including AE-F4/F5/F6, MEM-F4, CS-F4, CV-F2, RES-F1, WRI-F3, STR-F4, ENG-F1, TLD-F2/F3/F4, RVW-F1/F2, DIR-F2, INT-F1/F3/F4/F5/F6) shipped in the same merge wave. Full detail in Recent Changes below.
- **Active gaps**: `@workflow/vitest` integration tests (Stage 3.5). Parallel auto-mode dispatch under WDK (Stage 3.5 — unblocked since Chunk 02). VPR Task 12 preview-verification (5 scenarios Kyle runs in Vercel preview — non-blocking). PCP chat-time updates (Sprint M). Token budget enforcement (Sprint M.5). Conversation summarization (backlog). One-line wording follow-up: rename "budget" to "remaining tool-call allowance" in Researcher RES-F1 Stop Conditions to avoid colliding with Sprint M.5's cost-governance "budget" concept. A second prompt audit (handoff at `docs/handoff-prompt-audit.md`) was authored before VPR pre-empted it; open question whether to run it now that VPR shipped. Latent risks in `workflow-audit-findings.md` deferred for future-sprint triage.
- **Modules**: 12 active Layer 2 modules.
- **Tests**: 585 + 21 skipped (routing corpus gated behind `ROUTING_CORPUS=true`; VPR live LLM regression corpus gated behind `PROMPT_REGRESSION=true`).
- **Sprint sequence**: Stage 3.5 (parallel + `@workflow/vitest` integration tests) → Stage 4 (legacy retirement) → Sprint M → M.5 → Sprint 3 (projects) → Sprint 4 (tool registry) → Sprint 5 (runtime) → Sprint 6 (Drive) → Sprint 7 (write + integrations) → Sprint V (agent↔user verification) → Sprint BM-Core (Brainstorm MVP) → Sprint BM-Graph (conditional Live Task Web UI). Mid-Stream Interrupt removed. See `docs/roadmap-post-phase11.md`.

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
- NEVER mention "training data" or training cutoffs in user-facing text. Exa semantic search is the differentiator.
- Team lead base prompt prohibits promising to restart/re-dispatch/re-run. The team lead generates text — it can't control execution.
- Trellis `## Platform Context` section injected into all agent prompts via `compileSystemPrompt()`. Prevents finding Microsoft's unrelated Trellis project.
- Archetype behavioral protocols injected at runtime — NOT stored in DB. Update `archetypes.ts` and every agent gets it immediately.
- **`SPECIALIST_GUARDRAIL` is the single source of truth for cross-archetype specialist rules.** Six bullets in `prompt-assembler.ts`: never silently substitute, focus on your role, produce deliverable-shape (not conversational), ignore teammate-delegation instructions only (keep external-reference name mentions as content), don't address other specialists, no `[CREATE_AGENT]`. Per-archetype behavioral protocols in `archetypes.ts` MUST NOT duplicate any of these — duplicates drift into inconsistent wording and one specialist ends up with slightly different rules than the others. When a new rule applies to every specialist, add it to GUARDRAIL and delete any archetype-level copies.
- **Specialists NEVER silently substitute for user-named specifics they can't verify.** Lives in `SPECIALIST_GUARDRAIL` (bullet 1). If a user names a specific product/term/date/version/person/location/law and tools/knowledge can't confirm it, flag explicitly at top of output ("I couldn't verify X — you may mean Y — confirm and I'll redo this") — do NOT substitute adjacent/older/generic data. Silent substitution produces plausible-sounding wrong deliverables.
- **Verification discipline shape lives in `SPECIALIST_VERIFICATION_PROTOCOL` — ONE shared block; archetype-specific triggers + examples stay in the archetype `behavioralProtocol`.** The shared block in `prompt-assembler.ts` carries: (1) Class A/B classification shape + default-to-Class-A + subject-level backstop against upstream keyword stripping; (2) the three-case User-Provided-Inputs-Primary pattern; (3) Error Recovery; (4) default Output Structure (flags → findings → gaps, with archetype-may-refine clause); (5) Confidence Calibration. Each archetype protocol names its OWN Class A triggers (Researcher: 3 categories + 10-domain time-varying-subject list + domain-adaptive 2-weeks/1-quarter/1-year thresholds; Writer: 3 categories for prose; Reviewer: 3 categories for spot-check; Strategist: 3 categories for market/policy/people state; Engineer: 5 categories for version state), its OWN cross-domain example set, and any archetype-specific Output-Structure refinements (Researcher adds a Sources section; Analyst adds Actionable Output; Strategist adds Always Name One Risk Per Path; Reviewer overrides to produce the polished deliverable directly with no preamble). Do NOT collapse the shared block back into any archetype. Do NOT copy shared-block wording into an archetype (the cross-archetype dedup test in `prompt-assembler.test.ts` guards this).
- **Instruction hierarchy is explicit in `SPECIALIST_GUARDRAIL`'s preamble: (1) Specialist Rules > (2) archetype protocol > (3) Verification Protocol > (4) brief > (5) PCP/memory.** The brief can scope WHAT a specialist does for a run; it does NOT override HOW they verify or the six Specialist Rules. Preamble lives at the top of `SPECIALIST_GUARDRAIL` in `prompt-assembler.ts`.
- **`SPECIALIST_VERIFICATION_PROTOCOL` is injected ONLY by specialist assemblers (`assembleAgentHandoff`, `assembleRevisionHandoff`) — never by `compileSystemPrompt`.** Same contract as `SPECIALIST_GUARDRAIL`. Team lead surfaces (`assembleDirectHandoff`, `assembleReviewHandoff`, `assembleSynthesisHandoff`, `assembleDecomposition`, `assembleDirectIntentCheck`, `assembleTeamLeadDecision`) do NOT receive the block — those aren't specialist-deliverable contexts and have their own dedicated prompts.
- **Do NOT weaken Class A/B to single-keyword gating** ("if the task has factual claims" / "when the content includes statistics"). That's the pre-Chunk-03 anti-pattern. The shared block preserves the original invariant: subject-level triggers, default-to-Class-A, cross-domain examples. Archetypes name the triggers; the shared block carries the classification shape.
- **Methodology rules lead with the answer, anchor in method.** Analyst "Methodology Visible, Conclusion First" and Strategist "Lead With the Recommendation, Anchor in Constraints" state the recommendation/conclusion BEFORE the framework/methodology/constraints. Only invert when methodology IS the deliverable (e.g., "build me a forecasting model"). Burying the answer behind methodology kills trust for BLUF-preferring users; burying methodology hides what would change the answer.
- **User-provided data/constraints/specs are PRIMARY; external sources are SECONDARY.** Analyst "Source of Data", Strategist "Source-of-input order", Engineer "Environment Assumptions" all encode three cases: (1) user provided the data → that's the source of truth; don't web-search for generic benchmarks unless the user asked for comparison; (2) external data needed → search and verify; (3) mixed → use the user's numbers for their data, search only for the comparison they asked for.
- **CRITICAL markers in prompts are reserved for must-not-fail rules.** Don't inflate. `assembleTeamLeadDecision` keeps CRITICAL on temporal-qualifier preservation + don't-invent-specifics (the load-bearing combo); other sub-sections use standard `###` headers. Synthesis + directAnswerPrompt were consolidated in Chunk 03 — don't reintroduce repeated NEVER/HARD-LIMIT hammers.
- **Prompt-vs-wrapper contradictions must be cross-checked at authoring time.** Any rule added to an archetype's `behavioralProtocol` in `archetypes.ts` must be consistent with the handoff wrappers in `prompt-assembler.ts` (`assembleAgentHandoff`, `assembleRevisionHandoff`, `assembleReviewHandoff`, `assembleSynthesisHandoff`). The WRI-F1 Writer-revisions contradiction was exactly this class — protocol said "explain what you changed" while wrapper said "no meta-commentary." Before shipping a new protocol clause, grep the wrappers for conflicting language.
- **Team-lead briefs preserve temporal qualifiers VERBATIM.** `assembleTeamLeadDecision` has a CRITICAL rule before the mirror-framing paragraph: if the user used a temporal word (latest/current/newest/recent/today's/etc.), COPY it into the brief's task field exactly as written. Do not synonymize ("latest" → "recent") or genericize ("Apple's latest MacBook lineup" stays, "Apple's MacBook lineup" is wrong). Complementary to "don't invent specifics"; the two rules are orthogonal (preserve user's temporal words AND don't invent model names / years / entities). Without this rule, Haiku would drop "latest" ~1/3 of the time and the specialist's Class A trigger depended on keyword alone — root cause of the 2026-04-22 Intel/Mac scenario failure.
- **Internal-system identifiers never reach user-facing surfaces.** No vendor names (Anthropic/Voyage/Exa/Supabase → "the AI provider" / "deep semantic search" / etc.), no module paths (`[wdk.X]`), no file paths (`.env.local`), no raw stack-trace shape. `sanitizeFailureReason` (server-side `workflow-steps.ts`) handles failure emits; interview prompts and user-facing copy handle themselves. When adding a new user-facing string, ask "would a non-developer understand this as a human teammate speaking?"
- **Routing-half of agent↔user verification is ARCHITECTURAL (Sprint V), not a prompt fix.** Prompt guardrails catch the "flag don't substitute" half but can't route the flag back to the user mid-dispatch. Full routing solution is Sprint V (new WDK checkpoint + `ask_user` available to every archetype). Do not attempt to bolt on piecemeal workarounds in the meantime — see `docs/design-decisions.md` `[hitl]` ⭐ entry.
- **Silent-substitution rule applies to ALL user-facing surfaces, not just specialist dispatches.** The team-lead direct-mode rule lives in `buildBaseDirectPrompt` (`content-team.ts`) under "## When you can't verify a user-named specific" — same RULE as `SPECIALIST_GUARDRAIL` bullet 1, applied to the conversational surface. Single-source-of-truth principle preserved by structural inheritance, NOT by copy-pasting identical wording: each surface expresses the rule in its own voice (specialist version says "flag at top of output, then proceed"; team-lead version says "acknowledge the gap, offer Researcher dispatch or share-a-source"). When adding new user-facing surfaces (future BM-Core, Sprint V agent↔user verification, Memory tab agent dialog), apply the same rule structurally — don't duplicate wording, do extend the contract. The team-lead rule explicitly names the symmetric specialist rule so the cross-surface contract is visible to anyone reading either prompt. Drove this: 2026-04-25 preview where Riker silently asserted "GPT-4o is OpenAI's latest" on a stale-by-15-months prior (master plan §4.6 + §6.11).
- **Temporal Context (today's date + reliable knowledge cutoff + months elapsed) injects into every `compileSystemPrompt` call AND every team-lead-facing assembler (`assembleDirectHandoff`, `assembleSynthesisHandoff`, `assembleReviewHandoff`).** Date computed in the API adapter via `formatCurrentDate(new Date())` (lives in `src/lib/agent-execution/model-cutoffs.ts`); cutoff via `getTrainingCutoff(modelId)` against the `MODEL_TRAINING_CUTOFFS` constant (Sonnet 4 = "January 2025", Haiku 4.5 = "February 2025" — values are Anthropic's published *reliable knowledge* cutoffs, not raw training-data cutoffs); months elapsed via `monthsSinceCutoff(now, cutoff)`. Adapter packs them into `HandleMessageOptions` (legacy) or `OrchestratorWorkflowInput` (WDK). Orchestrator (Layer 1) threads through to assemblers via `RoutingContext` / step input; the assemblers consume via the `TemporalProjectContext` parameter. **Layer 2 isolation preserved**: orchestrator does NOT compute dates or look up cutoffs itself — same threading pattern as `displayName`. Project Context (`projectName` + optional `projectBrief`) injects on the same path when a project is in scope. Insertion point: after Platform Context, before the PCP block.
- **`MODEL_TRAINING_CUTOFFS` values are *reliable knowledge cutoffs*, not raw training-data cutoffs.** Anthropic publishes both per model — the reliable cutoff is the date past which the model should NOT be confident, which is what we want anchored in the prompt. Anthropic itself uses this in Claude's own injected system prompt. Constant name keeps `MODEL_TRAINING_CUTOFFS` for surface readability, but values are the reliable cutoffs. When adding a new model, check Anthropic's published metadata for the reliable cutoff (or the system-prompt cutoff Anthropic injects) — DON'T trust the model's own self-report of its training cutoff (recursion: a stale model gives a stale cutoff string).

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
- **`APIUserAbortError` / native `AbortError` are NEVER transient.** Short-circuited ahead of the regex so deliberate user cancels don't trigger retry/fallback (no re-billing on cancelled work). Network-level abort regex narrowed from `/aborted/i` to `/ECONNABORTED|connection aborted/i` so TCP-level aborts still retry but SDK cancels don't leak through.
- Mid-stream retry gated on `yieldedText` (not `yieldedContent`) — non-text yields can retry through fallback chain.
- Transient error after text committed → yield `truncated` and return cleanly. Don't hard-throw.
- Automatic Haiku fallback on Sonnet overload (two retries on primary, then fall back).
- **`AgentConfig.signal` + `ToolExecutor(name, input, signal?)` + `EmbeddingModule.embed(text, signal?)` are the cancellation surface.** Every WDK step caller wraps in `withStepAbort((signal) => …)` which creates a per-step `AbortController` and aborts in `finally`. Voyage has a 15s timeout backstop via `AbortSignal.any([caller, timeout])` — a provider hang degrades to empty memory block instead of riding Vercel's 300s function timeout.
- **User cancel ≠ failure.** `workflow.ts` top-level catch detects `APIUserAbortError` / `AbortError` via `isUserCancelError` and routes to `finalizeRunStep("cancelled")` — no `handleFailureStep`, no `run_failed` SSE, no retry button. Partial text already streamed stays in the workspace tab.
- **Failure SSE emits are sanitized.** `handleFailureStep` runs `sanitizeFailureReason(reason)` before the `run_failed` event. Strips module-prefix `[scope.func]` tags, vendor names (Anthropic/Voyage/Exa/Supabase → "the AI provider"), and maps 401/429/5xx/network/parse to friendly one-sentence copy. Raw reason still persists to `workflow_runs.failure_reason` for operator logs.
- **Realtime `workflow_runs` terminal transitions (`running → done / failed / cancelled / abandoned`) DO NOT trigger a reconnect stream.** `handleRealtimeStateChange` in `ChatPanel.tsx` uses `isTerminalRunStatus` (from `src/components/chat/realtime-reconnect-decision.ts`) to short-circuit: no reconnect, but **clear `isLoading` + sync `panel-store.updateRunSummary` as backstops** for the case where the previous stream's terminal sentinel was missed (network blip, backgrounded tab, sibling reconnect cancelled before its `done` arrived). Why: `getReadable({startIndex: past-terminal})` never closes — WDK waits for future events that'll never come while the 15s keepalive holds the TCP connection alive until `maxDuration=300s`. Meanwhile `openReconnectStream`'s synchronous `setIsLoading(true)` locks the input. The `observedTerminal`/`onTerminal` defense upstream doesn't rescue this — there are zero events past the terminal for a processor to observe. Non-terminal transitions (`running→held`, `held→running`, checkpoint SET/MODIFIED/CLEARED) still reconnect as before.
- **SSE event handlers must be idempotent under replay.** CS-F3 made mount-reconnect always use `startIndex=0` to rebuild mid-stream specialist content from the WDK event buffer — the authoritative source of truth (no DB-lag, no chunking granularity). Any side effect in a handler that isn't idempotent under replay becomes a bug. Three concrete rules:
  - **`task_status=running` clears the checkpoint ONLY on genuine revision transitions** (existing tab was `done`, now re-running). `clearCheckpoint()` in sse-processor.ts lives INSIDE the `if (existing && existing.status === "done")` guard alongside `resetSpecialistTabForRevision`. Both are revision-only side effects. The pre-Chunk-05 placement of `clearCheckpoint` outside the guard was the SSE-F1 bug — every replayed task_status=running event wiped any checkpoint set earlier in the same replay stream, and the shelf never stabilized on mid-stream refresh.
  - **`checkpoint` event classification differs by reconnect context.** During the original stream, mount-reconnect-before-resolve, or any Realtime-while-held trigger, `checkpoint` IS terminal (workflow is suspended, user decision pending — `fireTerminal` + `setCheckpoint` both fire). During the checkpoint-resolve reconnect (opened BECAUSE the user just resolved the checkpoint), it's stale history — no-op. The `skipCheckpointReplay: boolean` dep in `SseProcessorDeps` makes the caller's knowledge explicit; only the checkpoint-resolve `useEffect` in `ChatPanel.tsx` sets it to `true`. Without this flag, the replayed checkpoint at cursor+1 re-sets the shelf AND breaks the outer chain-reconnect loop — the SSE-F2 "flicker, need 2 clicks" bug.
  - **Status-row handlers (`gap_suggestion`, `memory_saved`, `memory_suggestion`) MUST derive their `setMessages` row id from a server-provided stable key, NOT `uuid()`.** Same dedup-under-replay invariant as the bubble path, different event family. `gap_suggestion` keys on `pendingRunId` (one card per blocked run; falls back to `(archetype + userTask)` for informational gaps without a run). `memory_saved` and `memory_suggestion` key on `memoryId` (the persisted memory row's UUID — server emits it on both events; workflow-steps.ts:saveMemory and orchestrator/index.ts both pass `saved.id`). Each handler also runs `prev.some(m => m.id === id) ? prev : [...]` so a replay returns prev unchanged. Pre-fix bug: any reconnect (Realtime-on-awaiting_gap, mount-reconnect, continuity-reconnect) duplicated the visual — Kyle reported the gap card doubling on 2026-04-24 (DoubleAskingForStrategistHAR.ha confirmed two SSE streams replaying the same UUIDv5-bubble + uuid()-gap-card pair; bubble survived, card doubled). Why specifically this trigger fires: `markAwaitingGap` writes status='awaiting_gap' BEFORE the gap-step's SSE events flow; Realtime fires immediately; `awaiting_gap` is NOT in `TERMINAL_RUN_STATUSES` (correctly — the reconnect is a real safety net for connection drops mid-step, so don't reclassify it; fix the handler instead).
- **Server-side checkpoint freshness re-reads run state AT EVENT TIME, never at stream-open.** `/api/chat/stream` (`src/app/api/chat/stream/route.ts`) re-queries `workflowModule.getRunById` each time a `checkpoint` event flows through the WDK readable, then hands the result to `isStaleCheckpointEvent(event, {currentStepIndex: run.checkpoint?.stepIndex ?? null})`. A checkpoint event is LIVE iff `event.stepIndex === currentStepIndex`. Why per-event re-read and not an open-time snapshot: run state transitions mid-stream (a mount-reconnect opens while status=`running` / checkpoint=null; the workflow later reaches the hook and transitions to status=`held`; the LIVE checkpoint event is what we want to forward). The pre-SSE-F3 `runStatusAtOpen === "held"` check was the sym 1 bug — it dropped live checkpoints emitted AFTER a reconnect had opened, and the shelf never appeared. Why stepIndex match (not just `status === "held"`): interactive runs have TWO suspend points (post_specialist + pre_review) sharing the same held status; stepIndex is the precise identity check that distinguishes them during replay.
- **SSE `messageId` for logical-identity messages MUST equal the DB `messages.id`.** Every WDK-era emit site (kickoff, synthesis, direct, gap, failure, dispatch) derives its id via `messageIdFor(kind, runId, agentId?, revision?)` in `src/lib/uuid.ts` — a deterministic UUIDv5 over a fixed project namespace. The SAME value is emitted in the SSE event AND passed to `conversationModule.addMessage` as the row's `id`. Why this is load-bearing: (a) under CS-F3's full-replay, the SSE agent_start's messageId must match the DB row that mount-hydrate already loaded — otherwise sse-processor's dedup (`prev.some(m => m.id === messageId)`) misses and creates a duplicate bubble (sym 3 pre-Chunk-05); (b) under WDK step retry, the same UUIDv5 collides on `messages_pkey` → `addMessage`'s 23505 catch returns the existing row, idempotently. **Do NOT** use the older string format `"kickoff:<runId>"` or `"synthesis:<runId>"` as the messageId — UUIDv5 of that string is what goes in the event. **Do NOT** reintroduce a partial UNIQUE index on `(conv, run, agent_id-coalesced, role)` — the design collapsed legitimate multiple team-lead messages per run (kickoff + synthesis share the key) and 34 production rows would fail the constraint. Natural PK uniqueness handles retry-dedup without that mistake.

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

### Fix-sprint Chunk 06 — Hygiene cleanup (P3 code + per-archetype prompt + interview cleanups) — 2026-04-23 → 2026-04-24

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

### Fix-sprint Chunk 05 — Runtime polish + refresh-only bug class sweep — 2026-04-24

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



*Older entries (Fix-sprint Chunk 04 — Code reliability — 2026-04-23; Fix-sprint Chunk 03 — Prompt-architecture patterns — 2026-04-22; Fix-sprint Chunk 02 + realtime terminal-reconnect hotfix — 2026-04-22; Fix-sprint Chunk 01 — P1 beta blockers — 2026-04-22; Workflow audit end-to-end route-kind code walk + 10 fixes — 2026-04-22; WDK Orchestrator Migration Stage 3.5a — 2026-04-21; WDK Stage 3 + Sequential source_url fix — 2026-04-21; WDK Stage 2 — 2026-04-19; WDK Stage 1 + Brief Mirror-Framing — 2026-04-19; Voice & Personality Block + Profile Editor + Supabase Auto-Migration — 2026-04-19) moved to `docs/build-history.md`.*

---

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
