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

- **Active work**: Fix-sprint from modular audit — **Chunks 01-05 shipped**. Chunk 06 (hygiene cleanup — P3 code fixes + per-archetype/orchestration/interview prompt cleanups) is the final chunk; plan at `C:\Users\Kyle\.claude\plans\fix-sprint-from-audit\06-hygiene-cleanup\plan.md`. A fresh agent handoff for Chunk 06 + what's next after lives at `docs/handoff-next-chunk.md`.
- **Last shipped**: Fix-sprint Chunk 05 + refresh-only bug class sweep (PR #14, squash-merged as `785eb29`). Shipped the 7 planned Chunk 05 fixes (CS-F1/F2/F3 + WF-F2/F3 + CV-F1) AND a full root-cause sweep of three refresh-only bugs Kyle reported mid-sprint (sym 1 shelf-doesn't-auto-appear-mid-stream-refresh → SSE-F1 + SSE-F3; sym 2 shelf-flicker-needs-2-clicks → SSE-F2; sym 3 kickoff-message-duplicated → deterministic UUIDv5 messageIds across 6 emit sites). Also shipped: CI db-migrate unblocked (3 migration filename aligns, now passing first time since 2026-04-19); broken `messages_wdk_dedup` migration deleted (design collapsed legitimate kickoff+synthesis pairs; replaced by natural PK uniqueness via deterministic UUIDv5 ids); 9 new CLAUDE.md invariants (4 Streaming & Reliability + 2 Migrations + 1 messageIds + prior Chunk 04 rollups). Full detail in Recent Changes below.
- **Active gaps**: Chunk 06 of the audit fix sprint (hygiene — P3 code + per-archetype prompt cleanups). `@workflow/vitest` integration tests (Stage 3.5). Parallel auto-mode dispatch under WDK (Stage 3.5 — unblocked by Chunk 02). PCP chat-time updates (Sprint M). Token budget enforcement (Sprint M.5). Conversation summarization (backlog). Latent risks in workflow-audit-findings.md deferred for future-sprint triage.
- **Modules**: 12 active Layer 2 modules.
- **Tests**: 549 + 16 skipped (routing corpus gated behind `ROUTING_CORPUS=true`).
- **Sprint sequence**: Fix-sprint Chunk 06 → Stage 3.5 (parallel + `@workflow/vitest` integration tests) → Stage 4 (legacy retirement) → Sprint M → M.5 → Sprint 3 (projects) → Sprint 4 (tool registry) → Sprint 5 (runtime) → Sprint 6 (Drive) → Sprint 7 (write + integrations) → Sprint V (agent↔user verification) → Sprint BM-Core (Brainstorm MVP) → Sprint BM-Graph (conditional Live Task Web UI). Mid-Stream Interrupt removed. See `docs/roadmap-post-phase11.md`.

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
- **Verification protocols across archetypes use Class A / Class B framing, not single-keyword gating.** Researcher Freshness Check, Writer Fact-Check, Reviewer Spot-Check Facts, Strategist Verify Market Claims, Engineer Version Awareness — all classify the task FIRST (Class A = time-varying subject OR temporal keyword OR claims-about-world; Class B = evergreen concept / opinion / instruction / creative). Then apply verification on Class A, skip on Class B. Default to Class A on ambiguity — over-verification is cheap, plausible-wrong deliverables are expensive. A subject-level trigger (time-varying domain: products, policy, prices, health, roster, etc.) is the backstop against upstream prompts stripping the temporal keyword. Researcher's Freshness thresholds are domain-adaptive (2 weeks daily news / 1 quarter periodic / 1 year slow-moving policy — don't replace with a single fixed threshold). Do NOT weaken any of these five sub-sections to "if the task has factual claims" or "when the content includes statistics" single-keyword gating — that's the pre-Chunk 03 anti-pattern.
- **Methodology rules lead with the answer, anchor in method.** Analyst "Methodology Visible, Conclusion First" and Strategist "Lead With the Recommendation, Anchor in Constraints" state the recommendation/conclusion BEFORE the framework/methodology/constraints. Only invert when methodology IS the deliverable (e.g., "build me a forecasting model"). Burying the answer behind methodology kills trust for BLUF-preferring users; burying methodology hides what would change the answer.
- **User-provided data/constraints/specs are PRIMARY; external sources are SECONDARY.** Analyst "Source of Data", Strategist "Source-of-input order", Engineer "Environment Assumptions" all encode three cases: (1) user provided the data → that's the source of truth; don't web-search for generic benchmarks unless the user asked for comparison; (2) external data needed → search and verify; (3) mixed → use the user's numbers for their data, search only for the comparison they asked for.
- **CRITICAL markers in prompts are reserved for must-not-fail rules.** Don't inflate. `assembleTeamLeadDecision` keeps CRITICAL on temporal-qualifier preservation + don't-invent-specifics (the load-bearing combo); other sub-sections use standard `###` headers. Synthesis + directAnswerPrompt were consolidated in Chunk 03 — don't reintroduce repeated NEVER/HARD-LIMIT hammers.
- **Prompt-vs-wrapper contradictions must be cross-checked at authoring time.** Any rule added to an archetype's `behavioralProtocol` in `archetypes.ts` must be consistent with the handoff wrappers in `prompt-assembler.ts` (`assembleAgentHandoff`, `assembleRevisionHandoff`, `assembleReviewHandoff`, `assembleSynthesisHandoff`). The WRI-F1 Writer-revisions contradiction was exactly this class — protocol said "explain what you changed" while wrapper said "no meta-commentary." Before shipping a new protocol clause, grep the wrappers for conflicting language.
- **Team-lead briefs preserve temporal qualifiers VERBATIM.** `assembleTeamLeadDecision` has a CRITICAL rule before the mirror-framing paragraph: if the user used a temporal word (latest/current/newest/recent/today's/etc.), COPY it into the brief's task field exactly as written. Do not synonymize ("latest" → "recent") or genericize ("Apple's latest MacBook lineup" stays, "Apple's MacBook lineup" is wrong). Complementary to "don't invent specifics"; the two rules are orthogonal (preserve user's temporal words AND don't invent model names / years / entities). Without this rule, Haiku would drop "latest" ~1/3 of the time and the specialist's Class A trigger depended on keyword alone — root cause of the 2026-04-22 Intel/Mac scenario failure.
- **Internal-system identifiers never reach user-facing surfaces.** No vendor names (Anthropic/Voyage/Exa/Supabase → "the AI provider" / "deep semantic search" / etc.), no module paths (`[wdk.X]`), no file paths (`.env.local`), no raw stack-trace shape. `sanitizeFailureReason` (server-side `workflow-steps.ts`) handles failure emits; interview prompts and user-facing copy handle themselves. When adding a new user-facing string, ask "would a non-developer understand this as a human teammate speaking?"
- **Routing-half of agent↔user verification is ARCHITECTURAL (Sprint V), not a prompt fix.** Prompt guardrails catch the "flag don't substitute" half but can't route the flag back to the user mid-dispatch. Full routing solution is Sprint V (new WDK checkpoint + `ask_user` available to every archetype). Do not attempt to bolt on piecemeal workarounds in the meantime — see `docs/design-decisions.md` `[hitl]` ⭐ entry.

### Voice
- **Voice rules live in `src/lib/voice-block.ts` — single source of truth.** Do NOT scatter voice/tone language across prompts (`content-team.ts`, archetype protocols, interview prompts). Add to voice-block.ts; it's appended at six call sites.
- **Voice block injected ONLY at conversation-mode surfaces** (team lead direct, review, synthesis, team-lead interview, specialist interview). Specialist dispatch + revision bypass it — they produce deliverables, not chat.
- **`displayName` threads via `HandleMessageOptions` → `RoutingContext` → assemblers.** Orchestrator does NOT import user module; the API route (chat, interview) fetches `userModule.getDisplayName(user.id)` and passes it in options. Preserves Layer 2 isolation.
- **`compileSystemPrompt(agent, contextSections, displayName?)`** — third parameter signals "user-facing surface." `undefined` = specialist (no voice); `string | null` = conversational surface (voice appended).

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
- **SSE event handlers must be idempotent under replay.** CS-F3 made mount-reconnect always use `startIndex=0` to rebuild mid-stream specialist content from the WDK event buffer — the authoritative source of truth (no DB-lag, no chunking granularity). Any side effect in a handler that isn't idempotent under replay becomes a bug. Two concrete rules:
  - **`task_status=running` clears the checkpoint ONLY on genuine revision transitions** (existing tab was `done`, now re-running). `clearCheckpoint()` in sse-processor.ts lives INSIDE the `if (existing && existing.status === "done")` guard alongside `resetSpecialistTabForRevision`. Both are revision-only side effects. The pre-Chunk-05 placement of `clearCheckpoint` outside the guard was the SSE-F1 bug — every replayed task_status=running event wiped any checkpoint set earlier in the same replay stream, and the shelf never stabilized on mid-stream refresh.
  - **`checkpoint` event classification differs by reconnect context.** During the original stream, mount-reconnect-before-resolve, or any Realtime-while-held trigger, `checkpoint` IS terminal (workflow is suspended, user decision pending — `fireTerminal` + `setCheckpoint` both fire). During the checkpoint-resolve reconnect (opened BECAUSE the user just resolved the checkpoint), it's stale history — no-op. The `skipCheckpointReplay: boolean` dep in `SseProcessorDeps` makes the caller's knowledge explicit; only the checkpoint-resolve `useEffect` in `ChatPanel.tsx` sets it to `true`. Without this flag, the replayed checkpoint at cursor+1 re-sets the shelf AND breaks the outer chain-reconnect loop — the SSE-F2 "flicker, need 2 clicks" bug.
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

### Fix-sprint Chunk 04 — Code reliability (AE-F2 / AE-F3 / MEM-F2 / MEM-F3) — 2026-04-23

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

**What this unlocks:**
- Chunks 05-06 can pick up; Chunk 05 is the next-available work (runtime polish — WF-F2 hydrateRun fallback + WF-F3 createRetryRun dedup).
- Sprint M (memory reconciliation) can wire `supersedeMemory` without inheriting the two-phase race from day one — atomic semantics in place before the first real caller ships.
- The `.then(onFulfilled, onRejected)` pattern is now established for any future fire-and-forget Supabase RPC; may harden into a convention/utility in a later sprint.

**Out of scope (deferred to other chunks):** AE-F4 source URL double-emit, AE-F5 `executeAgent` pause_turn cap, AE-F6 streamAgent fallback-schedule test gap → Chunk 06. MEM-F4 dead code + `updateMemory` user-id scope → Chunk 06. WF-F2 / WF-F3 → Chunk 05. Parallel auto-mode dispatch implementation itself → Stage 3.5 sprint.

Tests: 508 → **517 + 16 skipped** (+9). Typecheck clean. Post-review at `plans/fix-sprint-from-audit/04-code-reliability/feedback/post-review.md`; `.catch()` → `.then()` deviation note at `feedback/agent.md` NOTE[1].

### Fix-sprint Chunk 03 — Prompt-architecture patterns (8 cross-cutting fixes) — 2026-04-22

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

**What this unlocks:**
- Chunks 04-06 (the rest of the fix sprint) can pick up; Chunk 04 is disjoint from Chunk 03 and can start immediately.
- Stage 3.5 + Stage 4 + Sprint M / M.5 all benefit — every specialist-facing prompt is now more structurally sound, so parallel dispatch, legacy retirement, and memory upgrade work on a cleaner base.
- Future new archetypes (when `tool_registry` / Sprint 4 adds them) inherit the patterns structurally via SPECIALIST_GUARDRAIL rather than needing to re-adopt the rules.

**Out of scope (deferred to Chunk 06):** individual P2/P3 findings that don't fit a cross-cutting pattern — RES-F1 (Stop Conditions tiebreaker), WRI-F3 (length-source precedence), ENG-F1 (artifact-aware framing), TLD-F2/F3/F4 (examples coverage, history.slice(-10), brief field length caps), DIR-F2 (ask-for-context examples), INT-F1 (stale "Creative" reference), INT-F3/F4/F5/F6 (interview prompt cleanups), § 4.4.3 "Custom" archetype non-existence question.

Tests: **508 + 16 skipped** unchanged (prompt-content changes aren't unit-testable at the content level; structural test pins preserved — "Specialist Rules" header, "Presenting Your Team's Work", "CONTINUATION briefs", "Workspace Context", "## Decision Framework", route/missingRole/tool-choice). Typecheck clean. Preview-verification on 10 stress-test scenarios confirmed by Kyle before merge.

*Older entries (Fix-sprint Chunk 02 + realtime terminal-reconnect hotfix — 2026-04-22; Fix-sprint Chunk 01 — P1 beta blockers — 2026-04-22; Workflow audit end-to-end route-kind code walk + 10 fixes — 2026-04-22; WDK Orchestrator Migration Stage 3.5a — 2026-04-21; WDK Stage 3 + Sequential source_url fix — 2026-04-21; WDK Stage 2 — 2026-04-19; WDK Stage 1 + Brief Mirror-Framing — 2026-04-19; Voice & Personality Block + Profile Editor + Supabase Auto-Migration — 2026-04-19) moved to `docs/build-history.md`.*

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
