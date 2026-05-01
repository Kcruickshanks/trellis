# Post-Phase 11 Roadmap

Sequenced by **tester-value-per-ship**, not calendar math. Build time is not the constraint (Claude Code implements; Kyle's active tester cohort is ~3 people). The ordering question is "which ship generates the most real-work capability so testers produce usable feedback next."

Each sprint ships as one worktree + one squash commit.

## The Sequence

| Order | Sprint | What ships | What it unlocks | Unlock |
|---|---|---|---|---|
| 1 | **Sprint M — Memory Upgrade** | 5-piece package: A-MEM enrichment, Mem0 reconciliation, per-agent attribution, reflection/consolidation, PCP self-evolution + Memory tab. | Memory feels like real learning. Agents consolidate feedback into generalized rules. PCP evolves. Each agent has a visible notebook. The core product promise becomes real, not aspirational. | 🔥🔥🔥 |
| 2 | **Sprint M.5 — Cost Governance** | Per-user-per-day cost rollup, workflow/dispatch limits per pricing tier, pre-dispatch budget checks with friendly warnings. Consumes Sprint M's cost telemetry hooks. | Safe to run Sonnet-heavy memory operations without runaway costs. Invisible to testers; protects Kyle. Resolves Known Gap #4. | 🔥 |
| 3 | **Sprint 3 — Project-as-Homepage** | New `/project/[id]` homepage. Sidebar reshape (projects top-level, chats nested). Project interview captures `context_brief` at creation. Silent per-project context injection into agent prompts. Workspace panel lives at project level. | Projects become real workspaces. Testers organize ongoing work. Integrations (Drive, runtime) have a project surface to land on. Agents adapt contextually without user-visible roster sprawl. | 🔥🔥 |
| 4 | **Sprint 4 — Tool Registry Refactor** | `tools` module becomes pluggable registry with adapter interface. **MCP as wire protocol** (validated by ecosystem coverage audit). Built-in tools (web_search, Exa, **Anthropic `code_execution`**) wrapped as adapters. Permission grant table + scope checking primitives. | Foundation for Sprints 5–7. Adding a new tool = one adapter file. Sprint 6/7 integrations ride community MCP servers instead of N hand-built ones. | 🔥 |
| 5 | **Sprint 5 — Runtime + Data Upload** | Vercel Sandbox adapter. File upload UI per project (Vercel Blob). `run_code` + file ops as tools. Artifact storage + chart/HTML rendering in specialist tabs. | Biggest capability leap on the roadmap. "Can I analyze my data here?" → yes. First "Trellis made me something" moment. | 🔥🔥🔥 |
| 6 | **Sprint 6 — Google Drive (Read-Only)** | Drive adapter with OAuth. Per-project folder scoping. Read-only scope. | "Does it know my stuff?" → yes. First real integration. Proves the adapter model on a well-understood service. | 🔥🔥🔥 |
| 7 | **Sprint 7 — Write Scopes + More Integrations** | Drive write with diff preview. Notion, Slack, Gmail adapters. Project permission settings page. Scope elevation flows. | Full collaboration loop. Trellis does actual work across the user's real apps. | 🔥🔥🔥 |
| 8 | **Sprint V — Agent ↔ User Verification Loop** | New `ask_user` tool available to every archetype (today only the team lead has it at review). New WDK checkpoint type for specialist mid-dispatch uncertainty (`createHook` suspends workflow, team lead relays question to user, hook resumes with answer). Per-archetype uncertainty triggers (researcher: unfindable terms + stale sources; analyst: ambiguous time windows; writer: missing tone/audience; engineer: missing platform/version). Rate-limiting to prevent pestering. Consistency pass on the existing team-lead pre-dispatch + review-level `ask_user` paths. | Establishes the invariant "every agentic action has a verification path to the user before producing wrong work." Unblocks trustworthy deep work: specialists in Sprint 5 (runtime) can ask before running destructive ops; Sprint 6 (Drive) specialists can ask before assuming folder scope; Sprint 7 (write) specialists can ask before committing to platform APIs they can't confirm. Also absorbs BM-Core's pre-brief clarifying-questions piece into one unified checkpoint machinery — BM-Core then becomes editing-focused, not both. Prompt-layer mitigations shipped in WDK Stage 3 PR (specialist "never silently substitute" guardrail + Researcher always-on Freshness Check) are the catching half — Sprint V ships the routing half. | 🔥🔥🔥 |
| 9 | **Sprint BM-Core — Brainstorm Mode MVP** | Team-Lead-reviews-then-user-edits ownership, inline editing in the existing workspace panel, edit-as-signal feeding Sprint M memory, mode toggle + contextual suggestion. No node graph — builds on the workspace panel Sprint 3–7 left behind. **Pre-brief clarifying questions piece migrated into Sprint V** (same checkpoint machinery). | Polishes real work (which now exists). Inline edits operate on real outputs (code, data, Drive docs, prose). Edit-as-signal harvests lessons from real work, not toy drafts. Resolves "Related UX vision" gap. | 🔥🔥 |
| 10 | **Sprint BM-Graph — Live Task Web UI** (conditional) | Interactive node graph replacing horizontal lineup. Content-type-polymorphic drawer. Evolution of Execution Theater. **Ships only on a gating trigger — see below.** | Differentiated demo asset; conditional on evidence it drives retention, not just screenshots. | ❓ |

**Mid-Stream Interrupt** (this roadmap's original Sprint 2) is **removed**. Sprint 1 HITL checkpoints + BM-Core's review-then-edit flow cover the underlying need (user control over specialist work) more cleanly than pausing a stream. Mid-stream state preservation added complexity without proportional user value once the checkpoint-then-edit model existed.

**Sprint V placement trade-off.** Sprint V is architectural safety infrastructure — it could legitimately slot as early as position 3 (right after Cost Governance) on the argument that every later sprint benefits from agents knowing when to ask rather than guess. Default placement here is position 8, right before BM-Core, because (a) specialists don't have a rich enough work surface to benefit from mid-dispatch clarification until Runtime + Drive + Write scopes exist, and (b) BM-Core's pre-brief piece uses the same checkpoint machinery, so shipping them together prevents a design-by-committee split. If preview feedback during Sprints 5–7 keeps surfacing "agent confidently produced wrong thing" issues, promote Sprint V earlier — the prompt-layer mitigations shipped in WDK Stage 3 are a partial stopgap but not a full substitute.

**Dogfooding exception**: BM-Core can slot earlier than position 8 if Kyle wants Brainstorm Mode as his own dogfooding surface during integration sprints (Sprint 5/6/7). The default ordering is late specifically to maximize tester-signal quality — pre-brief questions and inline editing are more valuable once real work exists to brief and edit. But if Kyle's own use of the product benefits from BM-Core earlier, the dependencies allow it to land any time after Sprint M (Piece 5 is the only hard prerequisite). Decide per-build; don't treat position 8 as immovable.

## Key Architectural Decisions

### No project-scoped specialists (silent context injection instead)

Kyle's sister flagged that managing per-project agents would be too cumbersome. Instead of `agents.project_id` and visible duplicate specialists, projects capture context via a lightweight interview. At dispatch time, each agent's system prompt silently gets the active project's `context_brief` injected. Casey becomes a social-media writer in the Social Media project and a blog writer in the Content Marketing project — but to the user, it's always just Casey. One team, adapting contextually.

### Unified tool registry (MCP as the protocol)

Three adapter types behind one interface: built-in (web_search, Exa, Anthropic `code_execution`), integrations (Drive, Notion, Slack), and runtime (Vercel Sandbox). All share `listTools()`, `executeTool()`, `listScopes()`. Adding a new integration = one file in `src/lib/tools/integrations/`. No Layer 2 cross-imports.

**Wire protocol is MCP** (Model Context Protocol — open standard from Anthropic, adopted across the agent ecosystem including Cursor SDK and Claude Agent SDK). Trellis owns the *registry, dispatcher, and permission layer*; tools themselves are MCP servers (stdio / SSE / streamable HTTP / in-process) that any MCP-compliant tool can plug into.

**Why MCP, not a proprietary format**: hundreds of community MCP servers already exist. Building a proprietary tool format means writing every integration manually, locking out user-contributed tools, and fighting the ecosystem standard. Sprint 6/7 integrations (Drive, Notion, Slack, Gmail) ride community MCP servers where they exist; bespoke adapters only where they don't.

**Pre-Sprint-4 validation** (~30 min): audit `modelcontextprotocol.io/servers` for coverage of planned integrations (Drive, Notion, Slack, Gmail, Calendar, Postgres, Stripe). If 70%+ of targets have maintained community servers, MCP is locked in. Otherwise, ship bespoke adapters with MCP-shaped interfaces so the registry can absorb MCP later when the ecosystem catches up.

### Anthropic `code_execution` as inline tool (Sprint 4 add)

Anthropic ships a `code_execution` server tool alongside `web_search_20260209` and `web_fetch_20260209` — Claude calls it inline during a normal dispatch, runs Python in Anthropic's sandbox, returns the result. Same shape as the existing web_search wrapper.

**Why include it in Sprint 4** (before Sprint 5's full runtime ships):
- Near-zero effort: one wrapper file in `tools/`, joins existing tool dispatch with `allowed_callers: ["direct"]` cast for Sonnet 4.
- Researcher and Analyst archetypes get inline calculation/validation immediately ("research market sizing AND validate the numbers").
- Defers the bigger Vercel Sandbox build until Sprint 5 actually lands. By the time users need long-running, file-handling, custom-dependency execution, Sprint 5 is in scope. Inline `code_execution` covers the "validate this calculation" use case in the meantime.

**What it does NOT cover** (Sprint 5's job): long-running tasks (>60s), custom dependencies, user-uploaded files, languages other than Python, persistent workspace state. Those are Vercel Sandbox's slot.

### Vercel Sandbox over Anthropic Managed Agents (Sprint 5)

Anthropic offers two sandboxed-execution paths: (1) the inline `code_execution` server tool (Sprint 4 add, above), and (2) Managed Agents — a hosted product that bundles a sandbox with Anthropic's agent loop. Sprint 5 uses **Vercel Sandbox** (Firecracker microVMs, GA since January 2026, native Vercel infrastructure) for the heavy runtime. Not Managed Agents.

**Why NOT Managed Agents**:
- Bundles sandbox with the agent loop — you can't get the sandbox without buying into Anthropic's hosted runtime. Trellis's orchestrator IS the agent loop. Two competing loops.
- Beta product (`anthropic-beta: managed-agents-2026-04-01`); multi-agent gated behind a separate Research Preview form; one-level subagent delegation only.
- Pricing: standard tokens **plus $0.08/session-hour** for the hosted sandbox. Wrong-shaped for short-burst executions; right-shaped for long-lived sessions Trellis doesn't have.
- Anthropic's coordinator decides dispatch order — can't declare a wave-dispatch DAG, can't preserve `dependsOn[]` semantics.
- File artifacts live in Anthropic's hosted event log; round-trip required to land in Trellis's `workflow_specialist_outputs`.
- Behavior may shift between releases (verbatim from beta notes: *"Behaviors may be refined between releases to improve outputs"*) — risk profile mismatch with Trellis's stable-WDK story.

**Why Vercel Sandbox**:
- GA, native to Trellis's existing platform — no new vendor surface, no new billing layer.
- Same Firecracker microVM primitive Cursor SDK uses internally for its cloud agents.
- Per-millisecond billing, predictable for short-burst executions.
- Clean Layer 2 module fit: `createRuntimeModule(db) → RuntimeModule` with `executeCode({ language, code, files, signal })` surface. Orchestrator dispatches to it like any other tool. Layer 2 isolation preserved.
- Cancellation threading works — Vercel Sandbox supports abort, plugs into Trellis's existing `AgentConfig.signal` chain.
- Multi-language (Node, Python, Bun, Rust); custom dependency installation; user-uploaded file handling.

**The credential vault gap** (worth flagging now): Managed Agents has a built-in encrypted credential vault for sandboxed agents. Vercel Sandbox doesn't. When Sprint 6/7 integrations need user secrets *inside* sandboxed execution (user's Postgres credentials, Stripe keys, etc.), Trellis-side secret storage is the path — Supabase Vault or Vercel Edge Config + per-user encryption. NOT round-tripping secrets through Anthropic's vault; that's the wrong trust boundary.

### Why NOT pivot the orchestrator to Cursor SDK or Claude Agent SDK

Captured here so this doesn't get re-litigated. Both SDKs let you *configure their agent loop from code*; neither lets you *bring your own*. Specific blockers:
- **Subagent context isolation** (Claude Agent SDK, verbatim): *"Each subagent runs in its own fresh conversation. Intermediate tool calls and results stay inside the subagent; only its final message returns to the parent."* Breaks Trellis's review step which depends on full specialist outputs in the team-lead's context.
- **One-level subagent nesting** (both SDKs): no DAG depth. Trellis's wave dispatch cannot be expressed.
- **No declared DAG** (both SDKs): the parent agent decides dispatch in-flight, not the user. Trellis's pre-declared `dependsOn[]` and visible wave panels would have to be reverse-engineered from event streams.
- **No durable per-agent identity in their data model**: subagents are ephemeral config passed in per call. The "Maya earns XP, accumulates memory, levels up, has a trading card" mechanic has nowhere to live. You'd build it yourself in your DB — at which point what does the SDK save you?
- **Auto-managed prompt caching**: no `cache_control` directive control. Loses the static-prefix/variable-suffix discipline that's a real cost lever for Trellis.
- **Cursor SDK is coding-shaped**: codebase indexing, auto-PR, MCP tools defaulted to dev tools — features Trellis users (marketers, consultants) can't use.

The borrowable patterns (MCP as protocol, Skills format for archetype packaging, sandboxed-microVM runtime) all have non-SDK paths captured above.

### Scoped trust permission model

Tools declare scopes (e.g., `drive.read`, `sandbox.execute`). Users grant scopes at three granularities: per-resource ("this Drive folder"), per-scope ("auto-approve reads"), or per-call ("ask every time"). Kyle's "just give it access to cleaned folders and let it go" flow: connect Drive → pick folders → auto-approve reads within those folders → writes still ask.

### Sonnet for high-stakes memory operations

Enrichment (keywords/tags) uses Haiku — low stakes. Reconciliation (ADD/UPDATE/DELETE/NOOP) and consolidation (turn raw memories into generalized rules) use Sonnet — judgment quality matters more than the cost delta. All models are env-var swappable.

### Cost governance is a distinct sprint

Sprint M.5 consumes Sprint M's telemetry hooks to build workflow limits, per-tier dispatch caps, and budget warnings. Scheduled before runtime (Sprint 5) where per-user costs start mattering more. Memory sprint adds telemetry infrastructure; cost governance adds enforcement.

### Brainstorm Mode replaces Interactive mode (BM-Core)

Sprint 1's pause-between-specialists pattern becomes the default behavior **inside** Brainstorm, not a separate mode of its own. `executionMode` collapses from `auto | interactive` to `auto | brainstorm`. Trade-off: two user-facing modes is easier to communicate to non-technical users than three. Simpler surface, same power.

### Pre-brief clarifying questions as always-on gate (BM-Core)

Before dispatching specialists, the Team Lead drafts briefs and asks the user 1–2 focused questions whose answers would most sharpen them. Only then dispatches. Replaces today's optional "when to ask for clarification" prompt section in Brainstorm mode. Trade-off: adds friction upfront but eliminates the friction of "wait, that's not what I meant" after 45 seconds of specialist work. Upfront alignment > post-hoc revision.

### Review-then-edit ownership handoff (BM-Core)

Team Lead reviews the output FIRST, then the user edits. No concurrent editing during specialist streaming. Trade-off: locks the collaboration model cleanly — AI-owned during streaming and review, user-owned after. Kills an entire class of conflict problems (what does review see, what's canonical, what's memory-extracted). Maps to how humans collaborate with draft-producing colleagues. Review's memory-extraction logic stays grounded in the AI-owned version; user edits become a separate signal.

### Inline editing in the workspace panel post-review (BM-Core)

Notion-style editing directly in the existing workspace panel. `updateSpecialistContent` at `src/lib/workflow/index.ts:181-187` + jsonb `specialist_outputs` column already exist; BM-Core adds a PATCH API route and the editor UI. **Content-type support is whatever the workspace panel already renders by Sprint 7** — text baseline, plus any code/artifact/Drive-excerpt rendering Sprints 5/6 shipped. BM-Core makes what's rendered editable, rather than building a new rendering system. The workspace panel becomes polymorphic naturally via the integration sprints; BM-Core inherits that polymorphism.

### Edit-as-signal for memory (BM-Core)

After the user finishes editing post-review, diff the post-review version against the user-final version. Haiku batched pass (session end or cron): "user accepted X but changed Y→Z, what's the lesson?" Two extraction paths:
- **User-preference** → PCP proposal via Sprint M Piece 5's `pending_review` flow, or lesson memory ("this user tightens paragraphs").
- **Agent-level** → habit memory ("Morgan's drafts run long, trim before handoff").

Piggybacks entirely on Sprint M plumbing (Piece 2 reconciler, Piece 5 proposal flow, Piece 1 enricher) — no new infrastructure, just a new extraction prompt + input source. **Content-type aware from day one**: extraction prompt takes content type in its input envelope (prose edits ≠ code edits ≠ chart regenerations). Originally sketched as "Sprint M Piece 7"; moved to BM-Core because BM-Core is the only consumer and the inline editor is the diff source.

### Mode discovery: toggle + contextual suggestion (BM-Core)

Toggle in workspace panel header (evolution of Sprint 1's Auto/Review toggle). Contextual suggestion: on vague or multi-directional first messages, Team Lead proactively offers *"This feels like something we should work on together — want to switch to Brainstorm mode?"* Mode selection becomes a relationship moment, not a settings panel.

### Specialist-question prediction during decomposition (BM-Core)

Pre-brief clarifying questions (above) catch **user-intent ambiguity** at the team-lead level. They don't catch **domain-specific ambiguity** the specialist would have once they receive the brief (e.g., a CRM-research brief that doesn't say "US-only or global?"). Specialists never talk to the user directly, so that ambiguity either gets guessed (risk) or surfaces post-hoc via the review / ask_user path (late).

Fix: during decomposition, the team lead's prompt explicitly asks *"For each brief, what domain-specific questions would this specialist likely have that aren't answered here?"* Surfaced questions get handled one of two ways: (a) answered from PCP/memory when the answer is there, or (b) bundled into the pre-brief ask to the user. Rides on BM-Core's pre-brief infrastructure — a prompt change, not a new orchestrator capability.

**Trade-off.** The team lead is guessing what the specialist would ask — hit rate is lower than the real thing. The richer alternative is a mid-dispatch clarification gate where the specialist emits a `needs_clarification` signal on brief receipt and the orchestrator pauses + round-trips to the team lead + user. That's a new orchestrator capability (pause/resume + SSE event + UI) and is deferred until post-BM-Core. If BM-Core data shows the prompt-level prediction misses material domain ambiguity, evaluate the gate then.

### Sprint BM-Graph — Conditional Sprint

Brainstorm Mode's Live Task Web UI reworks the horizontal lineup into an interactive node graph. Agents = nodes, dependencies = edges. Node states: `queued / briefing / working / needs-you / done / user-edited`. Questions pulse on nodes (non-blocking). Clicking opens a side drawer (not a popup — popups fight text editing) via a content-type adapter interface. Auto-fit by default. Explicitly the evolution of Execution Theater planned in Phase 7b — vine-like connection animations, glow pulses, completion blooms — leveled up into genuine graph interaction.

**Greenlight requires ONE of:**
- **Engagement evidence** from BM-Core: >50% of Brainstorm-mode-eligible requests route through Brainstorm for ≥2 consecutive weeks across ≥5 active users, with measurable quality lift (edit density decreasing, or user-reported satisfaction higher). Thresholds are first-pass and should be revisited when approaching the decision.
- **Marketing moment**: launch, funding announcement, or conference where a shareable 20-second demo beats marketing copy.

**Trade-offs (why conditional, not committed):**
- **Demo-shareable ≠ daily-useful.** Linear/Figma won on UX quality (clarity, speed, craft), not visual novelty. A live node graph risks three failure modes: cluttered on complex tasks, laggy under streaming, gimmicky on simple ones (animating a graph for a request that routes to direct will feel silly). Some of the most-screenshotted AI products have mediocre week-4 retention.
- **Differentiation vs. table stakes.** Building BM-Graph speculatively without engagement evidence or a marketing trigger is the classic startup failure pattern — the cool feature that doesn't drive retention. Routing time to BM-Graph instead of integrations (Drive, runtime) would delay Trellis's "can a consultant do a full Tuesday here" threshold.

**Node drawer uses content-type adapter pattern** (when greenlit). Mirrors Sprint 4 Tool Registry so the product has one interface pattern, not many. Adapters include: `markdown` (from BM-Core), `code` (from Sprint 5 runtime), `chart/artifact` (Sprint 5), `html` (Sprint 5), `drive_excerpt` (Sprint 6 if needed). Each adapter renders + edits its content type; the graph itself stays uniform across task types.

### Sprint X — Brief-as-addressable-unit (Conditional)

**Trigger**: real users report that combined-brief outputs ("Maya researches alpacas AND llamas in one brief") feel shallow vs. the same Maya doing two focused dispatches. Until that signal, ship the simpler "one brief per agentId" contract that Chunk 1.5's follow-up enforces.

**What ships when greenlit.** Make `briefId` the addressable unit instead of `agentId`. Today everything keys on `agentId`: workspace tabs, `workflow_specialist_outputs (run, agent, revision)` UNIQUE, SSE event routing, the review tool's target field, team-step Phase 3 drain. Sprint X reshapes them so two parallel "Maya" briefs can run with their own tabs, their own DB rows, their own review targets — while still attributing memories to the shared `agentId` (Maya's persona is one entity, instance count varies per dispatch).

**Files touched (estimate, ~2-3 days):**
- DB migration: add `brief_id` column to `workflow_specialist_outputs`, change UNIQUE to `(run, brief_id)`. Backfill existing rows with synthetic `briefId = run + agent + revision`.
- `src/lib/orchestrator/types.ts`: add `briefId` to `TaskBrief`, generated at parse time from `(runId, agentId, briefIndex)`.
- `src/lib/orchestrator/workflow-steps.ts`: thread `briefId` through every per-brief write (`appendSpecialistOutput`, `updateSpecialistContent`, `addSourceUrl`, `addToolActivity`, `markSpecialistDone`, `setTaskStatus`) and every SSE event (`task_status`, `agent_start`, `agent_done`, `text`, `source_url`, `tool_activity`).
- `src/lib/orchestrator/prompt-assembler.ts`: relax the parser's duplicate-agentId dedupe — now duplicates are legal as long as Haiku marks each with a distinct task. Augment with display-name composition (`"Maya · alpacas"` vs `"Maya · llamas"`).
- `src/lib/workflow/normalized.ts`: read methods key on `briefId`; `getSpecialistOutputsForRun` returns one row per brief.
- Frontend (`workspace-store.ts`, `panel-store.ts`, `TaskPanel.tsx`, `SpecialistTabContent.tsx`): tabs key on `briefId` not `agentId`; display names from brief's task field.
- `team-lead` review tool (`assembleReviewHandoff`): `target` field is `briefId` instead of `agentId`.
- Memory: still attributes to `agentId` (no change). Both Mayas feed Maya's memory bucket.

**What this unlocks.**
- True parallel-same-agent: when the user wants two parallel research streams from one Researcher, the team-lead can produce two briefs with the same `agentId` and the wave dispatcher runs them concurrently with separate workspace tabs.
- Per-topic depth: each brief gets its own full token budget, focused attention, and source list.
- Cleaner UI for multi-topic research: each topic gets its own labeled tab.

**Trade-offs (why conditional, not committed).**
- Combined-brief output may already be good enough at v1 — testing first prevents over-engineering.
- Real cost: 2x system prompt + 2x PCP + 2x memory block per parallel-same-agent dispatch. Chunk 0.5's prompt cache absorbs the static prefix but the variable suffix still re-injects.
- Memory attribution stays at `agentId` so Sprint M Piece 3's "did Maya consistently miss X" pattern detection still works — but signals get noisier (one Maya might miss something the other catches; consolidation logic needs to consider this).
- Two Maya tabs can read as "duplicate work" rather than "focused parallel research" if the labeling isn't crisp. UX requires care.

**Greenlight signal**: ≥3 distinct preview users explicitly request parallel-same-agent OR research-depth complaints exceed N% of multi-task dispatches in production telemetry. Chunk 1.5 follow-up's parser warn-log (`[team_lead_decision] Dropping duplicate-agentId brief`) is the leading indicator — when that fires more than rarely, it's evidence that Haiku is still being asked to produce parallel-same-agent dispatches and the combined-brief workaround is being hit often.

**What stays in scope of the simpler v1 (Chunk 1.5 follow-up):** one brief per agentId; combined task field for multi-topic asks to the same specialist; kickoffMessage explains "I only have one Researcher, she'll cover both" so the user can choose to add another specialist. Architecturally honest: the answer to "I want true parallelism" is *"add another Researcher to your team."*

### React Flow deferral revisited (conditional)

Original decision at `docs/design-decisions.md` under `[ui/workspace]`: *"No React Flow yet — Flexbox lineup sufficient until genuine graph editing is needed."*

Addendum: **revisit when BM-Graph is greenlit.** BM-Graph IS genuine graph editing — the deferral condition fires IF AND WHEN BM-Graph meets its gating criteria. BM-Core does NOT use React Flow; it inline-edits within the existing workspace panel. Original decision preserved in `design-decisions.md`.

## Dependencies

```
Sprint M (Memory) ──→ Sprint M.5 (Cost Gov) ──→ Sprint 3 (Projects)
                                                         │
                                                    Sprint 4 (Tool Registry)
                                                         │
                                                    Sprint 5 (Runtime)
                                                         │
                                                    Sprint 6 (Drive read-only)
                                                         │
                                                    Sprint 7 (Write + integrations)
                                                         │
                                                    Sprint V (Verification Loop) ◀── architectural safety infra; can slot earlier on signal
                                                         │
                                                    Sprint BM-Core (Brainstorm MVP) ◀── inherits Sprint V's checkpoint machinery
                                                         │
                                                [ engagement evidence OR marketing moment ]
                                                         │
                                                    Sprint BM-Graph (conditional)
```

BM-Core's hard prerequisites are Sprint M Piece 5 (`pending_review` PCP proposal flow) and Sprint V (shared checkpoint machinery for pre-brief questions). Everything else between Sprint M and BM-Core is soft ordering — optimizing for tester-value-per-ship, not blocking dependency. Sprint V's placement (default position 8) is soft — promote earlier if Sprints 5–7 preview work shows agents confidently producing wrong output despite the Stage 3 prompt-layer mitigations.

## Detailed Plans

- **Sprint M (Memory Upgrade)**: Fully planned at `docs/sprint-m-memory-upgrade.md`. 5 database migrations, 3 new memory module files (enricher, reconciler, consolidator), PCP self-evolution, Memory tab in workspace panel. 30+ new tests.
- **Sprint V (Agent ↔ User Verification Loop)**: Full architectural rationale captured in `docs/design-decisions.md` under `[hitl]` ⭐ entry. Detailed sprint plan drafted when its slot arrives; prerequisites are stable WDK checkpoint patterns (shipped Stage 3) and a mature `ask_user` UI surface (partially exists via Sprint 1 HITL bar — needs rework for specialist-initiated questions).
- **All other sprints**: Design-level descriptions only (this doc). Each gets its own detailed plan when it's next in the queue. BM-Core and BM-Graph both get detailed plans when their slot arrives; BM-Graph's plan is deferred until greenlight criteria are met.

## Known Gaps Still Open

- **Known Gap #2 (Researcher architecture)** — resolved by silent project context injection in Sprint 3.
- **Known Gap #3 (PCP evolution)** — resolved by Sprint M, Piece 5.
- **Known Gap #4 (Token budget enforcement)** — resolved by Sprint M.5.
- **Known Gap #5 (Conversation summarization)** — not yet scheduled. Could slot between any sprints as a smaller effort.
- **Side-by-side editor vision** (CLAUDE.md "Related UX vision") — resolved by Sprint BM-Core.

## Open Questions (capture, don't resolve)

- **Mobile story for Brainstorm Mode.** Desktop-only baseline; mobile gets casual chat/review flow. Revisit when BM-Core is scoped in detail.
- **Upper bound on pre-brief questions.** First pass is 1–2. Should this scale with request complexity, or stay capped?
- **BM-Core ↔ Sprint 1 HITL interaction.** Does BM-Core's review-then-edit flow supersede, extend, or coexist with Sprint 1's per-specialist checkpoints? Likely supersedes (HITL becomes Auto-mode-only), but confirm when BM-Core is scoped.
- **BM-Graph gating thresholds.** The ">50% routing / 2 weeks / 5 users" figures are first-pass. Revisit when approaching the greenlight decision — we'll know more about what "good engagement" looks like after BM-Core ships.
- **Content-type adapters at BM-Core time.** Does BM-Core take a first pass at a `code` or `drive_excerpt` adapter if Sprints 5/6 already shipped by then, or does it stay text-only and adapters are a follow-up? Baseline assumption: inherit whatever the workspace panel renders — no new adapter framework in BM-Core. Revisit at implementation.
- **Dogfooding path.** Does Kyle want BM-Core earlier for personal validation during integration work? If yes, at what slot (right after Sprint M? After Sprint 5?). Default recommendation is position 8 for tester signal; earlier placement is legitimate for personal-use validation.
