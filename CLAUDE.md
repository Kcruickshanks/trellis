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
- **Team Lead**: The orchestrator agent — visible, named, has a personality. Users always talk to their team lead.
- **The Interview**: Conversational agent creation (not forms). Feels like hiring a teammate.
- **Trading Cards**: Visual agent identity. Cards evolve as agents level up (Seedling → Growing → Flourishing → Master)
- **Execution Theater**: Animated visualization showing agents working in real time
- **Lineup Builder**: Horizontal card layout for assembling teams. Zoom-in navigation for sub-agent hierarchies.
- **Memory**: Three types — Lessons (corrections), Knowledge (saved outputs), Habits (auto-detected patterns)
- **Progression**: Agents earn XP and level up. Cards visually evolve. Badges for milestones.

## Architecture Philosophy

### Modular Monolith

The backend is a two-layer modular monolith:

**Layer 1 — Orchestrator**: The brain. Receives user input, resolves intent, coordinates module calls, manages workflows.

**Layer 2 — Feature Modules**: 10 independent modules (agent-management, agent-execution, memory, progression, workflow, team, conversation, user, analytics, realtime). Each has a clean typed interface.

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
- Background: `#FAF6F1` (warm cream)
- Primary: `#1B4332` (deep forest green)
- Energy: `#C45D3E` (terracotta)
- Soft: `#A3B18A` (sage)
- Warm: `#D4943A` (amber)
- Text: `#2D2D2D` (charcoal)
- Card borders: per-archetype bold colors

### Typography
- Display: **Fraunces** (warm serif, variable weight)
- Body: **DM Sans** (geometric, clean)
- Monospace: **JetBrains Mono** (advanced prompt editor only)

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
- **Database**: Supabase PostgreSQL via `@supabase/supabase-js` (service role key server-side)
- **LLM**: Claude Sonnet via `@anthropic-ai/sdk` (Haiku for intent classification)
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

### Memory System
- Three types: Lessons ($0, user-initiated), Knowledge ($0, auto-saved), Habits (~$0, inline detection)
- Memory detection piggybacks on the orchestrator review call — no separate LLM calls
- High confidence → silent save + inline badge. Medium → gentle suggestion. Never intrusive.
- Always inject lessons before agent calls. Knowledge is on-demand (relevance-matched).

## Phased Build Plan (Revised)

The project is built in 7 incremental phases. Each phase ends with something Kyle can verify in the browser. See `trellis-prototype-plan.md` for the original vision document and phase plans in `docs/superpowers/plans/`.

### Current Progress
- **Phase 1: Skeleton + Design Tokens** — COMPLETE
- **Phase 2: Chat Shell** — COMPLETE
- **Phase 3: First LLM Integration** — COMPLETE
- **Phase 4: Hardcoded Team + Orchestrator** — COMPLETE
- **Phase 5: Database + Persistence** — COMPLETE
- **Phase 6: The Interview + Trading Cards** — COMPLETE
- **Phase 7: Memory + Execution Theater** — NEXT

### Phase Summary
1. **Skeleton + Design Tokens** — Next.js + Greenhouse Minimal colors/fonts ✅
2. **Chat Shell** — Chat UI with message list + input ✅
3. **First LLM Integration** — Claude Sonnet streaming via SSE, markdown rendering ✅
4. **Hardcoded Team + Orchestrator** — 3 agents, Haiku intent routing, rich handoffs, multi-bubble streaming ✅
5. **Database + Persistence** — Supabase via JS client, teams/agents/conversations persist, anonymous identity, collapsible bubbles, conversation switcher ✅
6. **The Interview + Trading Cards** — Conversational agent creation, archetype picker, live card preview, team roster page ✅
7. **Memory + Execution Theater** — Lesson memory, visual agent activity panel, cross-conversation memory for the team lead

### Key Decisions Made
- **Database**: Supabase PostgreSQL via `@supabase/supabase-js` (switched from Drizzle ORM due to connection issues; schema.ts kept as reference)
- **Intent routing**: Claude Haiku for classification (fast, cheap, universal — not rule-based)
- **No adapter directory**: Next.js API routes ARE the adapter layer
- **No React Flow yet**: Flexbox lineup is sufficient until genuine graph editing is needed
- **Modules built incrementally**: Start with 5, not 11. Add modules as features ship.
- **System prompts**: Template-based interpolation for MVP, LLM-generated prompts later
- **Single team lead**: Users interact with ONE team lead who delegates to specialists. No multi-lead UI.
- **Visible agent output**: Each agent's output gets its own chat bubble (Option A). Execution Theater in Phase 7 will enhance this.
- **Testing**: Vitest for unit tests. Tests across files covering templates, prompt assembler, router, orchestrator, user, team, conversation, interview extraction, and agent-management modules.
- **Interview architecture**: One LLM in two modes — conversational phase then prompt-generation phase. Structured extraction via `[EXTRACT: {...}]` markers. Dedicated `/interview` page with split-panel layout.
- **Trading card system**: 6 archetypes (Strategist, Engineer, Researcher, Communicator, Analyst, Creative). Cards persist to Supabase. Team roster page shows all agents as cards.

### Phase 7 Memory Design Direction

Kyle's goal: the team lead should remember things across ALL conversations — not just the current session. "I want the team lead to always be able to pull back stuff that was talked about in any chat."

**Design inspiration:** [Signet AI open-source memory handler](https://github.com/Signet-AI/signetai) — study this repo before building Phase 7 memory.

**Key patterns to adopt from Signet:**

1. **Session-start injection** — At the start of every new conversation, retrieve the top-N relevant memories from past conversations and inject them into the team lead's system prompt. The user doesn't have to do anything; the team lead just "remembers."

2. **Session-end extraction** — After each conversation ends, run an async LLM pass to extract learnings (decisions made, facts stated, preferences expressed) and store them as memory rows. Doesn't block the user.

3. **Hybrid retrieval** — Find relevant memories using both semantic similarity (70%) and keyword matching (30%). Semantic finds conceptual matches; keyword finds exact project names, dates, etc.

4. **Memory types** — Align with Trellis's planned types but add structure:
   - **Lessons** (corrections): "Don't use bullet points in my deliverables"
   - **Knowledge** (saved context): "Client X prefers formal tone, works in healthcare"
   - **Habits** (auto-detected patterns): "User always asks for a shorter version after review"
   - **Decisions** (cross-chat): "Team switched to PostgreSQL on 2026-03-15 because of Vercel incompatibility"

5. **Deduplication** — Track which memories were already injected in the current conversation so the team lead doesn't repeat itself.

6. **Knowledge graph (future)** — Entities (projects, clients, tools) with relationships. Constraints (always-surfaced rules) vs. aspects (context-dependent facts). This is post-MVP but worth designing toward.

7. **Confidence + decay** — Each memory has an importance score. Memories decay unless pinned or frequently used. Explicit user-saved memories don't decay.

**What this means for Phase 7 architecture:**
- Extend the `memory/` module with `getContextForConversation(userId)` — called at conversation start
- Extend the orchestrator to call this and inject into the team lead's system prompt
- Add an async post-conversation job: `extractAndSaveMemories(conversationId)` — called after `done` event
- UI: "Team Lead remembered X from a previous conversation" badge (subtle, expandable)

### Backlog
See `docs/backlog.md` for known issues and feature gaps found during testing.

## File Structure Reference

```
src/
  lib/                    → Backend modules (modular monolith)
    modules.ts            → Composition root (wires everything) ✅
    agent-execution/      → LLM calls via Anthropic SDK (ONLY module touching SDK) ✅
    orchestrator/         → Layer 1: intent routing + handoffs ✅
      types.ts            → OrchestratorEvent, HandoffEnvelope, RouteDecision, etc.
      router.ts           → Haiku intent classification (direct/single_agent/team)
      prompt-assembler.ts → Rich handoff envelope construction
      index.ts            → createOrchestrator() factory
    templates/            → Hardcoded team/agent configs ✅
      content-team.ts     → Riley, Morgan, Casey + directAnswerPrompt
    shared-types/         → Types shared across modules (TeamTemplate, AgentTemplate) ✅
    user/                 → Anonymous user identity (ensureUser) ✅
    team/                 → Team CRUD + Content Team seeding ✅
    conversation/         → Message persistence + conversation CRUD ✅
    agent-management/     → Agent CRUD + Interview ✅
    memory/               → Lessons, Knowledge, cross-chat recall — Phase 7
    realtime/             → SSE for Execution Theater — Phase 7
    db/                   → Supabase client connection + reference schema ✅
  app/                    → Next.js pages + API routes (routes ARE the adapter)
    api/chat/route.ts     → Chat endpoint — SSE adapter, user/team/conversation setup ✅
    api/conversations/    → Conversation list, create, delete, messages ✅
    chat/page.tsx         → Chat page with conversation switcher ✅
    interview/page.tsx    → Interview page (split panel: chat + live card preview) ✅
    team/page.tsx         → Team roster (trading card grid + agent detail panel) ✅
    page.tsx              → Landing page ✅
  hooks/
    useAnonymousId.ts     → Browser-generated anonymous ID (localStorage) ✅
  components/
    chat/                 → ChatPanel, MessageInput, ConversationSwitcher ✅
    interview/            → InterviewChat, LiveCardPreview, ArchetypePicker ✅
    ui/                   → shadcn/ui components ✅
  docs/
    backlog.md            → Known issues + feature gaps
    superpowers/specs/    → Design specs
    superpowers/plans/    → Implementation plans
```
