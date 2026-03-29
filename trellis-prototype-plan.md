# Trellis: No-Code Multi-Agent Team Builder

> "Grow your AI team." — Simple interactions, visibly sophisticated results.

## Context

Kyle built "AgentTeam" — a file-based system that turns Cursor into a multi-agent orchestrator with 7 specialist agents, handoff envelopes, shared memory, quality gates, and learning protocols. It works, but requires a technical user comfortable with IDEs, markdown, and YAML.

**The thesis**: there's a market gap for a no-code tool that lets non-technical users build, manage, and iterate multi-agent teams with real autonomy — true collaboration, shared memory, and delegation between agents, not just many prompts with an orchestrator doing all the work.

**Market validation**:
- $7.84B market in 2025 → $52.62B by 2030 (46.3% CAGR)
- Gartner: 1,445% surge in multi-agent system inquiries (Q1 2024 → Q2 2025)
- No tool currently combines: true multi-agent collab + no-code + general-purpose + affordable pricing
- Closest competitors all have gaps: CrewAI (code-first), Bika.ai (solopreneur-only), Relevance AI ($599/mo for multi-agent), Paperclip (self-host/technical)
- Emergence ($97.2M Series A) targets enterprise — leaves SMB/prosumer wide open

**Goal**: Build a working prototype that validates the core experience — can a non-technical user create an agent team and get useful collaborative output?

**Important**: This is NOT a clone of Kyle's AgentTeam. AgentTeam's architecture is the blueprint for how multi-agent collaboration works under the hood. But Trellis is a general-purpose platform — any non-technical user, any domain (content creation, biology research, event planning, real estate, HR, etc.). Kyle's specific agents/workflows are reference implementations, not the product.

---

## Design Vision: The "Canva Illusion"

**Core principle**: Users should feel like they're building something incredibly technical — sophisticated AI infrastructure that would normally require a developer — while the actual interaction is dead simple. Like Canva makes you feel like a designer, Trellis makes you feel like an AI engineer.

**How we achieve this**:
- **Approachable surface**: Warm colors, rounded shapes, friendly agent personas with names and avatars. Feels like assembling a team, not configuring a system.
- **Visible sophistication**: When agents run, users see animated execution flows, progress bars, confidence scores, handoff arrows, source counts. The complexity isn't hidden — it's *showcased* as the reward for one simple input.
- **Template-first setup**: Users pick pre-built agent types (Researcher, Writer, Analyst) and customize — never start from a blank prompt. The Canva pattern: start from a template, make it yours.
- **Recursive depth**: Agent teams can contain sub-teams (an agent can have its own agents beneath it). The zoom-in navigation keeps every level looking like the same clean lineup — infinite depth, constant simplicity.

### Design System: "Greenhouse Minimal"

A fusion of three directions: Greenhouse Tech's organic warmth and identity, Warm Minimal's restrained elegance, and Candy Tech's energetic card design. The app frame is calm and textured. The trading cards are where the personality, color, and fun lives.

#### Color Palette

**App Frame (calm, warm, recessive):**
- `--bg-primary`: Warm cream `#FAF6F1` — subtle linen texture, not flat
- `--bg-surface`: Parchment `#F5F0E8` — card/panel backgrounds
- `--bg-elevated`: Soft white `#FFFBF5` — modals, popovers
- `--text-primary`: Charcoal `#2D2D2D` — main text
- `--text-secondary`: Warm stone `#7D7168` — metadata, timestamps
- `--border-subtle`: Warm gray `#E8E4DF` — dividers, inactive borders
- `--accent-primary`: Deep forest green `#1B4332` — primary buttons, nav highlights
- `--accent-energy`: Terracotta `#C45D3E` — active states, notifications, urgency
- `--accent-soft`: Sage `#A3B18A` — success, confidence-high, subtle accents
- `--accent-warm`: Amber `#D4943A` — progress bars, level-up moments, gold tier

**Trading Card Colors (bold, per-archetype — only on cards):**
- Researcher: Ocean teal `#2B9EA4`
- Writer: Warm coral `#E0675A`
- Analyst: Deep violet `#7C5CBF`
- Reviewer: Emerald `#3A8F6B`
- Planner: Slate blue `#5B7FA5`
- Communicator: Amber gold `#CC8E35`
- Custom: Forest green `#1B4332` (matches brand)

These archetype colors appear ONLY on card borders, card accent elements, and the Execution Theater when that agent is active. The app frame stays warm/neutral — cards are the pops of color.

**Status Colors (muted, never shouty):**
- Complete: Sage `#A3B18A`
- Needs-revision: Terracotta `#C45D3E`
- Blocked: Warm stone `#7D7168`
- Escalated: Amber `#D4943A`
- Confidence High: Sage `#A3B18A`
- Confidence Medium: Amber `#D4943A`
- Confidence Low: Terracotta `#C45D3E`

#### Typography

**Display: Fraunces** (Google Fonts, variable)
- Warm serif with optical sizing — playful but sophisticated
- Used for: page headings, agent names on trading cards, landing page hero, level numbers, the Trellis wordmark
- Weights: 400 for card names, 600 for headings, 800 for hero text
- Optical sizing enabled — automatically adjusts letterforms at different sizes

**Body: DM Sans** (Google Fonts)
- Geometric, clean, modern — friendly without being childish
- Used for: all UI text, chat messages, button labels, descriptions, metadata
- Weights: 400 regular, 500 medium (buttons, labels), 700 bold (emphasis)
- Generous letter-spacing at small sizes (+0.01em below 14px)

**Monospace: JetBrains Mono** (for advanced prompt editor only)
- Only appears when users open the raw system prompt editor
- 400 weight, subtle — never dominates

#### Textures & Backgrounds

- Main background: subtle linen/paper texture overlay (CSS noise at 2-3% opacity on warm cream)
- Builder canvas: faint grid lines behind the lineup (like aged graph paper, `#E8E4DF` at 30% opacity)
- Card surfaces: very subtle pressed-paper feel (inner shadow + micro-texture)
- NO heavy patterns, NO gradients on backgrounds — texture is felt, not seen
- Generous negative space throughout — let the warm background breathe
- Thin 1px divider lines (`--border-subtle`) for section separation

#### Motion & Animation

**Philosophy: Smooth and organic, never bouncy or spring-physics.** Movements feel like natural growth — things ease in and settle gently. The only exception is trading card celebrations (level-up, reveal) which get more energy.

**Easing curves:**
- Default: `cubic-bezier(0.25, 0.1, 0.25, 1.0)` — smooth, natural
- Enter: `cubic-bezier(0.0, 0.0, 0.2, 1.0)` — gentle appearance
- Exit: `cubic-bezier(0.4, 0.0, 1.0, 1.0)` — graceful departure

**Durations:**
- Micro-interactions (hover, focus): 150ms
- Element transitions (panels, badges): 300ms
- Page/view transitions: 400ms
- Card reveal animation: 600ms
- Level-up celebration: 800ms

**Specific animations:**

*Execution Theater:*
- Agent connections: thin vine-like lines that grow organically from one card to the next as work flows (SVG path animation, 400ms)
- Active agent: card border shifts to archetype color + gentle glow pulse (2s cycle, terracotta warmth)
- Completed agent: border settles to sage green, small checkmark fades in (300ms)
- Progress: thin vine grows horizontally beneath the active card — organic, not a flat bar
- Stats overlay: numbers count up smoothly (no snapping)

*Trading Cards:*
- Hover: subtle lift (translateY -2px) + shadow deepens (300ms ease)
- Card reveal after interview: 3D flip from back to front (600ms) — the one moment of flashy energy. Card back shows the archetype pattern, front reveals the full profile.
- Level-up: card border animates to new tier's style + brief golden shimmer ripple + small confetti burst (8-12 particles, archetype-colored, 800ms). This is the BIG celebration moment — earned and special.
- XP gain: thin progress bar beneath card fills smoothly toward next level

*Memory Badges (in chat):*
- `💾 Saved` badge: fades in from left (300ms), sage green text, seedling icon. Subtle, not interruptive.
- `💡 Suggestion` prompt: slides in gently between messages (400ms), thin bordered card with leaf icon. Dismisses with fade-out.

*Interview Flow:*
- Questions appear one at a time with smooth fade-in + slight upward movement (300ms stagger)
- Option chips: gentle scale on hover (1.02x), archetype color fill on select
- Deep dive section expands with smooth height animation (400ms)

*Page Transitions:*
- Builder → Chat: horizontal slide (400ms)
- Zoom-in (to sub-agents): smooth zoom + fade (400ms), breadcrumb slides in from left
- Zoom-out: reverse of above

#### Spatial Composition

- **Generous whitespace** — the warm textured background is a design element, not dead space
- **Card lineup**: horizontal row with 24-32px gaps between cards, centered in viewport
- **Chat layout**: single column, max-width 720px, centered. Execution Theater panel slides in from right as a 360px sidebar (collapsible).
- **Builder layout**: lineup centered vertically and horizontally. Config panel slides in from right when agent selected.
- **Asymmetric breathing room**: content shifted slightly left of center (40/60 split when sidebar is open) — avoids the rigid centered-everything feel
- **No visual clutter**: one action per screen area. Builder is just the lineup. Chat is just messages. Depth is via zoom and panels, not cramming everything visible at once.

#### Trading Card Design (Detailed)

The trading card is the visual centerpiece of Trellis. It appears in the builder lineup, the execution theater, the interview reveal, and eventually the marketplace. It must look distinctive, crafted, and worth investing in.

**Card Anatomy (all levels):**
```
┌─ [archetype color border] ───────────┐
│                                       │
│   [emoji icon]                        │
│   [Name]          ← Fraunces, 600     │
│   [Role title]    ← DM Sans, 400     │
│                                       │
│   [One-line personality summary]      │
│                    ← DM Sans, 400     │
│                                       │
│   [Trait badges as pills]             │
│   ● Conversational  ● No jargon      │
│                                       │
│   Lv.[N]  [XP bar]  [star rating]    │
│                                       │
│   [Achievement badges, if any]        │
│                                       │
└───────────────────────────────────────┘
```

**Level 1-3 (Seedling):**
- Border: 2px solid, archetype color at 40% opacity (muted)
- Background: `--bg-surface` with subtle paper texture
- No star rating, no XP bar visible yet
- Small "Lv.1" in warm stone text, bottom-left
- Feels fresh, clean, potential waiting to grow

**Level 4-6 (Growing):**
- Border: 2px solid, archetype color at 70% opacity
- Star rating appears (1-3 stars, warm amber)
- XP progress bar visible (thin, below card, archetype color)
- Task count and lesson count appear as subtle metadata
- Botanical corner detail: thin vine/leaf line art in two corners (archetype color, 15% opacity)

**Level 7-9 (Flourishing):**
- Border: 3px solid, archetype color at full opacity
- Subtle outer glow in archetype color (box-shadow, 8px blur)
- All four corners have botanical vine details (25% opacity)
- Achievement badges appear as small icons with amber accents
- Card feels noticeably more substantial and earned

**Level 10+ (Master / Full Bloom):**
- Border: 3px solid archetype color + 1px gold (`--accent-warm`) inner border
- Animated holographic shimmer on hover (subtle CSS gradient shift, 3s cycle)
- Full botanical frame — vine illustrations around entire border (delicate, not heavy)
- Achievement badges displayed prominently
- Golden "✦" icon next to level number
- On first view: confetti burst (12 particles in archetype color + gold, 800ms)
- The card commands attention without being gaudy

**Card Back (seen during 3D flip reveal):**
- Solid archetype color background
- Centered Trellis logo (Fraunces "T" in warm cream)
- Subtle botanical pattern overlay (10% opacity)
- Feels like the back of a real trading card

---

## Backend Architecture: Modular Monolith

### Philosophy

Two-layer modular monolith. Clean module boundaries with typed TypeScript interfaces, deployed as one Next.js app. Every module is designed to be callable from anywhere — currently from Next.js API routes, but future CLI, Slack, iMessage, or webhook adapters require ZERO module changes.

```
[Adapters]  ← Next.js API routes | future: CLI, Slack, webhooks
     ↓
[Layer 1: Orchestrator]  ← The brain. Coordinates everything.
     ↓
[Layer 2: Feature Modules]  ← Independent, swappable, no cross-dependencies
  ├── agent-management     (CRUD, Interview, prompt generation)
  ├── agent-execution      (LLM calls via Anthropic SDK)
  ├── memory               (lessons, knowledge, habits)
  ├── progression          (XP, levels, tiers, badges)
  ├── workflow             (workflow template definitions)
  ├── team                 (team CRUD, settings)
  ├── conversation         (message history)
  ├── user                 (accounts, preferences)
  ├── analytics            (usage tracking, cost tracking)
  └── realtime             (SSE for Execution Theater)
```

**Key rules:**
- Layer 2 modules NEVER import each other — only the orchestrator can depend on modules
- Every module function takes plain typed inputs and returns plain typed outputs — no `req/res`, no framework objects
- Side effects (DB writes, LLM calls) happen INSIDE modules, not outside
- The composition root (`modules.ts`) wires everything together — one file shows the entire dependency graph

### Tech Stack

| Layer | Choice | Why |
|-------|--------|-----|
| Framework | Next.js 14+ (App Router, TypeScript) | One deployable, server components + API routes + UI |
| Visual Builder | React Flow (`@xyflow/react`) | Lineup layout + zoom navigation |
| UI | Tailwind + shadcn/ui | Professional look with zero custom design |
| Animation | Framer Motion | Execution Theater animations, card reveals |
| State | Zustand | Lightweight client state |
| Database | SQLite via Drizzle ORM | Zero infrastructure, typed queries |
| LLM | Claude Sonnet via Anthropic SDK | Fast, cost-effective for prototype |
| Streaming | Server-Sent Events (SSE) | Real-time Execution Theater updates |
| Deploy | Vercel (free tier) | Zero config deployment |

### Module Map (11 modules)

#### Layer 1: Orchestrator
**The brain** — receives all user input, resolves intent, coordinates module calls, manages workflow execution.

**Owns:** `workflow_runs`, `workflow_run_steps`, `approval_gates` tables

**Request lifecycle:**
1. Adapter receives user input → passes plain object to `orchestrator.handleMessage()`
2. Persist user message via `conversation` module
3. Load conversation history
4. Load relevant memory context via `memory` module
5. **Intent resolution** — lightweight LLM call classifies intent (direct agent task, workflow, team management, simple Q&A, approval response, or ambiguous)
6. **Dispatch** — deterministic code routes to appropriate modules based on classified intent
7. For agent tasks: get agent config → generate system prompt → inject memories → execute via LLM → award XP → optionally save knowledge
8. For workflows: walk steps sequentially, pause at approval gates, resume on user approval
9. Persist assistant response, track analytics, publish to Execution Theater via realtime module
10. Return `OrchestratorResult` to adapter

**Key interface:**
```typescript
handleMessage(input: {
  teamId: string;
  conversationId: string;
  userId: string;
  content: string;
}) → OrchestratorResult

resolveApprovalGate(input: {
  gateId: string;
  decision: 'approve' | 'reject' | 'revise';
  feedback?: string;
}) → OrchestratorResult
```

**`OrchestratorResult` contains:** response text, agents involved (for Theater), workflow state, pending approvals, XP events, memory updates — everything the frontend needs to render.

#### Layer 2 Modules:

| Module | Responsibility | Owns (tables) | Key Functions |
|--------|---------------|---------------|---------------|
| **agent-management** | Agent CRUD, Interview flow, system prompt generation | `agents`, `agent_traits`, `interview_sessions` | `createAgent`, `startInterview`, `continueInterview`, `finalizeInterview`, `generateSystemPrompt` |
| **agent-execution** | Runs agents against Claude LLM. Only module that touches Anthropic SDK. | `execution_log` | `executeAgent`, `streamAgent` |
| **memory** | Three memory types: lessons, knowledge, habits. Retrieval for prompt injection. | `lessons`, `knowledge_entries`, `habits` | `addLesson`, `saveKnowledge`, `searchKnowledge`, `detectHabits`, `getMemoryContext` |
| **progression** | XP calculation, level/tier computation, badge awarding, trading card data | `xp_events`, `badges`, `agent_badges` | `awardXP`, `checkAndAwardBadges`, `getTradingCard`, `getProgression` |
| **workflow** | Workflow template CRUD and validation (definitions only — orchestrator runs them) | `workflow_templates`, `workflow_template_steps` | `createWorkflow`, `getWorkflow`, `validateWorkflow` |
| **team** | Team CRUD, team-level settings | `teams`, `team_settings` | `createTeam`, `getTeam`, `updateTeamSettings` |
| **conversation** | Conversation + message persistence | `conversations`, `messages` | `createConversation`, `addMessage`, `getMessages` |
| **user** | User accounts, auth, preferences | `users`, `user_preferences` | `createUser`, `getUserById`, `getPreferences` |
| **analytics** | Usage tracking, cost tracking, observability | `analytics_events`, `usage_summaries` | `trackEvent`, `getUsageSummary`, `getTeamDashboard` |
| **realtime** | SSE stream management for Execution Theater | None (in-memory) | `createStream`, `publishEvent` |

**Total: 20 database tables across 11 modules.**

### Module Wiring: Composition Root

All modules wired in one file — `src/lib/modules.ts`:

```typescript
const db = createDatabase();

// Layer 2 — no dependencies on each other, only on db
export const agentManagement = createAgentManagementModule(db);
export const agentExecution = createAgentExecutionModule(db);
export const memory = createMemoryModule(db);
export const progression = createProgressionModule(db);
export const workflow = createWorkflowModule(db);
export const team = createTeamModule(db);
export const conversation = createConversationModule(db);
export const user = createUserModule(db);
export const analytics = createAnalyticsModule(db);
export const realtime = createRealtimeModule();

// Layer 1 — receives all Layer 2 modules
export const orchestrator = createOrchestrator({
  agentManagement, agentExecution, memory, progression,
  workflow, team, conversation, analytics, realtime,
});
```

A new developer reads this file and understands the entire system in 30 seconds.

### Adapter Layer

Adapters are thin translation layers — they convert protocol-specific inputs into plain typed objects, call modules, and convert outputs back. They contain ZERO business logic.

**Current adapter: Next.js API routes**
```typescript
// Example: src/adapters/nextjs/api/message/route.ts
export async function POST(req: Request) {
  const input = messageSchema.parse(await req.json());
  const result = await orchestrator.handleMessage(input);
  return Response.json(result);
}
```

**Future adapters (zero module changes required):**
- **CLI**: `readline` → `orchestrator.handleMessage()` → `console.log()`
- **Slack bot**: `SlackEvent` → `orchestrator.handleMessage()` → `slackClient.postMessage()`
- **Webhook**: `POST /webhook` → `orchestrator.handleMessage()` → callback URL
- **iMessage**: same pattern — translate input, call module, translate output

The modules don't know adapters exist. Adding a new adapter is just a new file under `src/adapters/`.

### No Circular Dependencies (Enforced)

- **Structural**: Layer 2 module factories accept ONLY `db: Database`. Never other modules.
- **ESLint**: `no-restricted-imports` rule — files in `src/lib/memory/` cannot import from `src/lib/progression/`, etc.
- **Convention**: Only `src/lib/modules.ts` and `src/lib/orchestrator/` import module factories.

### Error Handling

Every module throws typed `TrellisError` with: module name, error code, whether it's retryable. The orchestrator catches these and decides the strategy:
- Single agent fails → return error to user, no XP
- Workflow step fails → retry, skip, or halt based on step config
- LLM rate limited → exponential backoff (3 retries inside agent-execution)
- DB error → bubble up as user-friendly message

### Future: Modular Monolith → Microservices

Any module can be extracted to a standalone service:
1. Copy module to new repo, add HTTP server
2. Create a remote client in the monolith that implements the same TypeScript interface but makes HTTP calls
3. Swap one line in `modules.ts`: `createMemoryModule(db)` → `createRemoteMemoryModule(url)`
4. Zero changes to orchestrator, adapters, or any other module

**Extraction priority** (when scale demands it): agent-execution first (LLM calls are slow), then memory, analytics, realtime.

---

## Core Components

### 1. The Orchestrator Agent — Your Team Lead

The orchestrator is NOT invisible infrastructure. It's a **visible, named agent** that the user creates during onboarding — their team lead. This is the agent users talk to in chat. It has its own trading card, personality, and memory.

**During onboarding:**
- After creating their first team, users are prompted: "Every team needs a lead. Let's set yours up."
- Short interview: "What should your team lead be called?" → "How should they communicate with you?" (direct & efficient / friendly & conversational / detailed & thorough)
- The team lead card appears at the CENTER of the lineup, with specialist agents on either side

**In chat:**
- Users always talk to the team lead by name ("Hey Alex, write me a blog about...")
- The team lead responds conversationally, explains what it's doing ("I'm sending this to Riley for research, then Morgan will draft it")
- When a task is simple enough for one agent, the team lead either answers directly or delegates to a single specialist — no unnecessary orchestration theater
- When a task needs the full team, the team lead coordinates visibly

**What makes this different from just an orchestrator:**
- It has a NAME and PERSONALITY the user chose
- It has its own trading card in the lineup (always the first/central card)
- It earns XP and levels up (from successful task coordination, good routing decisions)
- It has its own memory (learns user preferences for routing: "always send technical topics to the Analyst first")
- It can be reconfigured: the user can change its communication style anytime

**Under the hood:** The team lead's system prompt includes the orchestrator's routing logic, the team's agent roster, and its own personality/communication style from the interview. The orchestrator module handles the actual coordination, but the user experiences it as their team lead doing the work.

### 2. Team Builder — Lineup with Zoom (`src/app/teams/[teamId]/builder/`)

**Primary view: The Lineup**
- Horizontal row of agent "trading cards" with connection arrows showing the workflow flow
- Each card shows: auto-generated avatar/icon, name, role, personality traits, and a subtle badge if it has sub-agents ("▤ 3 sub")
- `[ + Add Agent ]` and `[ + From Template ]` buttons
- Drag to reorder agents in the lineup
- Click any agent card to open its full profile or edit

**Zoom-in for sub-agents**
- Click the sub-agent badge (or a "zoom in" action) to navigate into that agent's sub-team
- Sub-team view is the SAME lineup layout — same clean view at every depth
- Breadcrumb trail at top: `Team > Classifier > Lichen Families`
- Back button returns to parent level

**No free-form canvas** — the lineup is the primary metaphor. It's simpler, more approachable, and the zoom navigation handles complexity better than spatial arrangement for non-technical users.

### 3. Agent Creation Flow — "The Interview" (`src/components/builder/AgentInterview.tsx`)

The most important interaction in the product. Feels like onboarding a new team member, not configuring software.

**Step 1: Pick archetype from template gallery**
- Visual gallery of agent types: Researcher, Writer, Analyst, Reviewer, Planner, Communicator, Custom
- Each archetype card shows: icon, name, one-line description, example use cases

**Step 2: The Interview (Phase 1 — Quick Setup, ~30 seconds)**
Conversational UI asks 3-4 core questions. Each question is a chat-like bubble, not a form field:
1. "Give them a name" → free text (pre-filled with a suggested name from the archetype)
2. "What will [name] do?" → free text describing the agent's job in the user's own words
3. "Who's the audience for their work?" → select chips (General public / Professionals / Internal team / Other)
4. "How should they sound?" → select chips (Friendly & conversational / Professional & polished / Technical & detailed / Bold & opinionated)

At this point the agent is FUNCTIONAL — user can click `[ Create [name] → ]` and get a working agent.

**Step 2b: The Deep Dive (Phase 2 — Optional, ~2 minutes)**
A `[ ✨ Make [name] even better ]` button reveals deeper questions:
5. "Paste an example of writing/work you love" → free text area. The system analyzes style and incorporates it into the prompt. This is the power move — the agent literally learns your voice.
6. "Anything [name] should NEVER do?" → free text. Directly becomes rules in the system prompt.
7. "Special knowledge [name] needs?" → free text. Domain-specific context injected into the prompt.
8. Format/length preferences → archetype-specific options (word count for writers, detail level for researchers, etc.)

**The more detail a user provides, the more personalized the agent becomes.** The interview is designed to make this feel rewarding, not tedious — each answer visibly shapes the agent.

**Step 3: The Reveal — Agent Trading Card**
After clicking "Create," the agent appears as an animated trading card:
- Auto-generated avatar icon
- Name and role title
- One-line personality summary (generated from interview answers)
- Trait badges (e.g., "Conversational · No jargon · B-Corp aware · ~800 words")
- **Sample response** — the system actually runs a quick test prompt through the agent and shows a snippet of how it would respond. This is PROOF the agent works the way you configured it.
- `[ ⚙ Edit ]` button → returns to interview or opens advanced mode (raw system prompt)
- `[ Add to Team → ]` button → places the card in the lineup

**The trading card concept** is the visual identity of agents throughout the product:
- Cards appear in the lineup builder
- Cards appear in the Execution Theater (animated during runs)
- Cards appear in the future marketplace (share/trade agent configurations)
- Every agent feels like a unique, crafted entity — not a generic config blob

**Under the hood**: The interview answers are fed to an LLM call that generates the full system prompt. The system prompt is stored in `agents.system_prompt` and is always viewable/editable in "Advanced mode" for users who want that control. But most users never need to see it.

**Archetype-specific interview variations**: Each archetype asks slightly different questions. A Writer interview asks about tone/length/examples. A Researcher interview asks about source preferences (academic? web? industry reports?), depth level, and output format. A Reviewer interview asks about what to check for, how strict to be, and what standards to enforce. The core structure (quick setup + optional deep dive + trading card reveal) is the same for all.

### 4. Agent Progression System — "Leveling Up"

Agents earn XP and visibly evolve as they work. The trading card IS the progression — its visual design changes as the agent levels up. This gamification layer incentivizes usage, feedback, and knowledge building.

**XP Sources (weighted differently, all contribute):**
| Action | XP Weight | Why |
|--------|-----------|-----|
| Task completed | Medium | Core metric — how much work has this agent done? |
| Lesson learned (correction) | High | Getting corrected = getting smarter. Incentivizes users to give feedback. |
| Knowledge accumulated | Medium | Agent's outputs saved to knowledge base = institutional memory growth |
| Positive feedback (thumbs up) | Low | Direct quality signal, but easy to give — lower weight prevents inflation |

**Progression is deliberately hard to max out.** Level caps and XP curves will be tuned later, but the design intent is: a Level 10+ agent represents genuine accumulated experience, not a few hours of use. This makes high-level agents valuable (future marketplace angle).

**Card Evolution (visual progression, Pokemon-inspired):**

| Level Range | Card Visual | Unlocks |
|-------------|-------------|---------|
| 1-3 (Fresh) | Simple border, basic design, muted colors | Agent name, role, trait badges |
| 4-6 (Trained) | Colored border matching agent's archetype, star rating appears | XP progress bar, task count, lesson count |
| 7-9 (Experienced) | Richer border with subtle glow, accent color intensifies | Achievement badges start appearing |
| 10+ (Master) | Premium "holographic" border effect, sparkle/glow animations | Mastery badges, full stat display, premium visual flair |

**Achievement Badges (examples):**
- "First Draft" — completed first task
- "Quick Learner" — 5 lessons learned
- "Voice Master" — style consistency score above threshold
- "Marathon Runner" — 25 tasks completed
- "Never Wrong" — 10 tasks in a row with positive feedback
- "Deep Knowledge" — 20+ knowledge entries
- "Team Player" — involved in 10+ multi-agent workflows

**Implementation:**
- `agents` table gets new fields: `xp` (integer), `level` (integer), `badges` (JSON array)
- `src/lib/engine/progression.ts` — calculates XP awards after each task, determines level-ups, checks badge conditions
- `src/components/builder/AgentTradingCard.tsx` — renders different card designs based on level range
- XP calculation runs after every task completion, lesson logged, knowledge saved, or thumbs-up
- Level-up moment: animated celebration on the trading card when an agent crosses a level threshold (satisfying micro-interaction)

**Why this matters for the product:**
1. **Retention** — users come back to see their agents grow
2. **Feedback loop** — correcting agents (logging lessons) gives XP, so users are incentivized to improve their agents
3. **Knowledge building** — saving outputs to the knowledge base gives XP, so the team's institutional memory grows naturally
4. **Marketplace readiness** — leveled agents with badges are visibly more valuable than fresh ones
5. **Emotional attachment** — users care about their agents. A Level 12 Morgan with Voice Master badge feels like something you built and invested in.

### 5. Chat Interface + Execution Theater (`src/app/teams/[teamId]/chat/`)

**Chat panel (left/main)**
- Simple single-column chat — user types, agents respond attributed with name + avatar
- Each agent message shows subtle metadata: `[High confidence · 23s · 6 sources]`
- Tap any agent message for deeper details (research brief, full handoff envelope)
- "Log as lesson" button on corrections → saved to knowledge base
- Orchestrator messages explain what's happening: "Sending to Riley (Research) first..."

**Execution Theater (right panel, collapsible)**
- Animated lineup showing the agent flow for the current task
- Active agent pulses/glows with progress indicator
- Completed agents show checkmark + time taken
- Handoff arrows animate as work passes between agents
- Live stats: confidence, sources found, step X of Y, estimated time remaining
- Status badges update in real time (working → complete → next agent activates)

**The theater is the "illusion"** — user typed one sentence, and they're watching a sophisticated AI team execute a multi-step workflow with visible progress, confidence scoring, and handoff coordination. It feels like commanding a team.

### 5. Pre-built Templates (General-Purpose, NOT Kyle-Specific)

**Team templates** (one-click instantiation):
- **Content Creation Team**: Researcher → Writer → Editor. For anyone creating blogs, newsletters, social posts.
- **Research & Analysis Team**: Researcher → Analyst → Report Writer. For anyone needing structured research.
- **Client/Customer Team**: Background Researcher → Strategist → Communicator. For anyone managing external relationships.
- **Blank Team**: Just the orchestrator. User builds from scratch.

**Agent archetypes** (drag onto any team):
- Researcher — finds and synthesizes sources
- Writer — drafts content in a configurable voice/tone
- Analyst — reviews, validates, identifies gaps
- Editor/Reviewer — quality checks, style enforcement
- Planner — creates structured plans and timelines
- Communicator — drafts client/external-facing messages
- Custom — blank agent, user defines everything

These are generalized from AgentTeam's specialist agents but stripped of Kyle's BI-specific context. The system prompts reference the user's own context (whatever they put in their team's knowledge base), not Salesforce/Tableau.

### 7. Memory System — Three Types, Cost-Efficient (`src/lib/engine/memory.ts`)

The memory system is Trellis's biggest moat — no competitor has persistent agent learning. It uses three distinct memory types with different trigger mechanisms, costs, and injection strategies.

**Type 1: Lessons (from corrections) — $0 cost**
- **Trigger**: User clicks "Log as lesson" on an agent's output
- **Storage**: Explicit, user-initiated. Stored in `knowledge_entries` with `category = 'lessons'`
- **Injection**: Always injected into that agent's context before every call
- **UX**: Appears in agent's Memory tab as editable/deletable entries with "Applied Nx" counter
- **XP**: Awards HIGH XP (incentivizes feedback)
- **Example**: User corrects Morgan's output → clicks "Log lesson: use shorter paragraphs" → Morgan always gets this lesson injected → Morgan improves

**Type 2: Knowledge (from outputs) — $0 cost**
- **Trigger**: Approved agent output is saved to the knowledge base
- **Storage**: System-initiated on approval. Stored in `knowledge_entries` with appropriate category
- **Injection**: On-demand — only injected when the orchestrator determines it's relevant to the current task (keyword matching on task description vs. knowledge titles)
- **UX**: Browsable in Knowledge Base UI, also visible in agent's Memory tab under "Knowledge"
- **XP**: Awards MEDIUM XP
- **Example**: Riley produces a research brief → user approves → saved as knowledge → future tasks about similar topics get this brief injected as context

**Type 3: Habits & Auto-Lessons (inline detection, NOT end-of-session)**

Memory detection happens **during the conversation**, not after. The orchestrator's review step (which already runs after every agent output) is extended to also check for memory-worthy moments. This piggybacks on an LLM call we're already making — minimal extra cost.

**Two confidence tiers determine behavior:**

**HIGH confidence → Silent save + inline badge (ChatGPT-style)**
- Trigger: Orchestrator's review step detects a clear correction, preference, or fact worth remembering
- Examples: User explicitly says "never use bullet points," user provides a company name/detail, user rewrites an agent's output with obvious pattern changes
- UX: Small inline badge appears in chat: `💾 Saved: "Avoid bullet points in blog posts"` — visible but not interruptive
- Storage: Auto-saved to `knowledge_entries` as a lesson or shared knowledge
- User can click the badge to edit or delete the memory
- XP: Awards XP silently (agent leveled up without the user having to do anything)

**MEDIUM/LOW confidence → Gentle mid-chat prompt**
- Trigger: Orchestrator notices something that MIGHT be a pattern or preference but isn't certain
- Examples: User seems to prefer shorter paragraphs (edited once, not explicitly stated), user asked for academic sources twice
- UX: Gentle non-blocking prompt in the chat flow at a natural pause (after an agent completes, not mid-stream):

  ```
  💡 Morgan noticed something:
  "You seem to prefer shorter paragraphs — should I always keep them brief?"
  [ Yes, remember this ]  [ Not really ]
  ```
- Timing: Only surfaces between agent steps or after output delivery — never interrupts active work
- Frequency cap: Max 1 suggestion per conversation to avoid annoyance
- If approved → saved as lesson/habit, XP awarded
- If dismissed → pattern noted but not suggested again for that specific thing

**Why inline, not end-of-session:**
- Users don't reliably end sessions (close tabs, walk away, switch tasks)
- Context is freshest during the conversation — suggestions make more sense in the moment
- The ChatGPT "Memory saved" badge has proven that inline memory notifications feel natural, not intrusive
- Piggybacks on the orchestrator review call we're already making (review-gate.ts checks quality AND memory in the same LLM call)

**Cost impact:**
- No additional LLM calls — memory detection is added to the orchestrator's existing review prompt
- Review prompt grows by ~200 tokens to include: "Also identify any user preferences, corrections, or facts worth remembering. Rate confidence HIGH or MEDIUM."
- Cost delta: negligible (~$0.0005 extra per review call)

**Example flow:**
1. User: "Write a blog about sustainable packaging"
2. Orchestrator routes to Riley (Research) → Riley returns brief
3. Orchestrator routes to Morgan (Writer) → Morgan drafts post
4. Orchestrator reviews Morgan's output (quality gate + memory check)
5. User reads draft, says "This is good but way too formal, make it sound like a friend talking"
6. Morgan revises with casual tone
7. Orchestrator review detects HIGH confidence preference: user wants casual tone
8. `💾 Saved: "Morgan should use casual, conversational tone"` — appears as subtle badge
9. User says "also can you always include at least one real statistic?"
10. Orchestrator detects HIGH confidence: explicit instruction
11. `💾 Saved: "Always include real statistics in posts"` — badge appears
12. Next conversation, both memories are auto-injected into Morgan's context. Morgan writes casually with stats without being asked.

**Why 3 types instead of 1:**
| Type | Trigger | Cost | Accuracy | User Control |
|------|---------|------|----------|--------------|
| Lessons (explicit) | User clicks "Log lesson" | $0 | Perfect (user wrote it) | Full |
| Lessons (auto-detected) | Inline during chat, piggybacked on review call | ~$0 extra | High confidence = silent save; medium = user prompted | Edit/delete badge, approve/dismiss prompt |
| Knowledge | Semi-auto (user approves output) | $0 | High (approved content) | Full |
| Habits | Inline detection of recurring patterns | ~$0 extra | Medium+ (prompted to user) | Approve/dismiss/toggle |

**Cost at scale:**
- Memory detection piggybacks on the orchestrator review call (already happening) — adds ~200 tokens per call
- No separate memory LLM calls needed
- 1,000 DAU × 20 interactions/day × ~$0.0005 extra per review = **~$10/month**
- Compare to ChatGPT's always-inject approach: ~$1,800/month
- **180x cheaper** while delivering more sophisticated memory

**Memory injection flow (before each agent call):**
1. Load all lessons for this agent → always inject (small, explicit, high-value)
2. Load approved habits for this agent → always inject (user-approved rules)
3. Query knowledge base for entries relevant to current task → inject top 3-5 matches (on-demand, not everything)
4. Total injected context stays bounded — never dump the entire knowledge base into a prompt

**Memory decay:**
- Knowledge entries older than 6 months flagged as potentially stale (visual indicator in UI)
- Habits with "Applied 0x" after 30 days get surfaced for review: "This habit hasn't been useful. Keep or remove?"
- Lessons are never auto-decayed (user-created, user-managed)

**Memory Panel on Trading Card:**
The agent's trading card has two tabs: `[Profile]` and `[Memory]`

Memory tab shows:
- **Lessons** (count) — list of corrections, each with date learned and "Applied Nx" counter. Editable, deletable.
- **Habits** (count) — list of approved behavioral rules, each toggleable on/off. Shows "Applied Nx" counter.
- **Knowledge** (count) — link to filtered knowledge base view showing entries this agent has produced or uses.
- Each memory type clearly labeled so users understand what they're looking at

**Shared vs. Agent-Specific Memory:**
- **Lessons**: Agent-specific by default. Orchestrator can propagate a lesson to multiple agents if it's broadly applicable (e.g., "always cite sources" applies to all agents).
- **Habits**: Agent-specific. Each agent develops its own behavioral patterns based on how the user interacts with it.
- **Knowledge**: Team-shared. All agents can access the knowledge base (filtered by their `tool_permissions`).
- **Team-level lessons**: The orchestrator itself can have lessons that affect routing behavior (e.g., "always send technical topics to the Analyst first")

**Implementation files:**
- `src/lib/engine/memory.ts` — retrieval and injection logic (load lessons, habits, relevant knowledge)
- `src/lib/engine/habit-detector.ts` — end-of-session batch review, pattern extraction, suggestion surfacing
- `src/components/builder/MemoryPanel.tsx` — Memory tab UI on trading card
- `src/components/chat/HabitSuggestion.tsx` — the 💡 pattern suggestion notification in chat

---

## Phased Build Plan

Nothing is cut — everything is sequenced. Each phase is independently testable, delivers user value, and builds on the previous phase. Phase 1 is the MVP that proves the core thesis.

### Key insight from feedback:
The orchestrator should be SMART about when to use the full team vs. a single agent. Simple questions get fast single-agent answers. Multi-step tasks get the visible team orchestration. This keeps the product fast and avoids gimmickry.

---

### PHASE 1: MVP — "Prove the Thesis" (~2-3 sessions)
**Question to answer: Can a non-technical user build an agent team that produces better collaborative output than a single chat?**

**What ships:**
- Modular backend foundation (all 11 modules scaffolded, core ones implemented)
- Orchestrator with smart routing (knows when to use team vs. solo agent)
- The Interview (agent creation — quick setup + optional deep dive)
- Simple trading cards (name, role, traits, task count — no level tiers yet)
- 3 agent archetypes (Researcher, Writer, Reviewer)
- 1 hero workflow: Content Creation (research → write → review)
- Chat with agent attribution and status messages ("Riley is researching...")
- Lesson memory ("Log as lesson" button + auto-injection on next call)
- Knowledge auto-save (approved outputs silently saved)
- Inline memory badges (high-confidence silent saves)
- Greenhouse Minimal design system (colors, typography, textures)

**What this proves:** A non-technical user creates a Content Team via the Interview, types "Write a blog about sustainable packaging," and gets visibly better output than ChatGPT alone — with named agents, attributed responses, and a team that remembers corrections.

**Build order:**
1. Scaffold Next.js + Tailwind + shadcn/ui, implement Greenhouse Minimal design tokens
2. Drizzle schema (all 20 tables) + SQLite setup — build the full schema now, even if not all modules are active
3. Composition root (`modules.ts`) + module factories (agent-execution, agent-management, memory, conversation, team, orchestrator)
4. `agent-execution` module — Anthropic SDK wrapper, execute + stream
5. `orchestrator` module — intent resolution, smart routing (team vs. solo), agent dispatch
6. `memory` module — lessons CRUD, knowledge CRUD, memory injection into prompts
7. `agent-management` module — agent CRUD, Interview flow, prompt generation from interview answers
8. Chat UI — message list, SSE streaming, agent name/avatar attribution, confidence badges
9. Agent status messages in chat ("Sending to Riley..." → "Riley found 6 sources" → "Morgan is drafting...")
10. "Log as lesson" button + inline memory badges (💾 "Saved: ...")
11. Simple trading card component (name, role, traits, task count — static design, no evolution yet)
12. Template gallery — pick Researcher/Writer/Reviewer archetype
13. The Interview UI — conversational flow, quick setup + deep dive, 3D card flip reveal
14. Content Creation workflow (hardcoded: research → user approval → write → review)
15. Seed with Content Creation Team template

**Phase 1 verification:**
1. Create a Writer via the Interview (quick setup). Verify trading card appears with correct traits.
2. Send "Write a blog about X" to the Content Team. Verify orchestrator routes to Researcher first, then Writer, then Reviewer.
3. Verify agent messages are attributed with names and include status updates.
4. Correct the Writer's output, click "Log as lesson." Send a similar request. Verify the lesson changes the output.
5. Send a simple question ("What's the capital of France?"). Verify the orchestrator answers directly without spinning up the full team.

---

### PHASE 2: Execution Theater + Team Builder (~1-2 sessions)
**Adds: visual team building and the animated execution experience**

**What ships:**
- Lineup builder with agent cards + connection arrows
- Drag-to-reorder, add/remove agents from template library
- Execution Theater panel (animated agent flow during tasks)
- Active agent pulse, handoff animations, progress indicators, live stats
- Pre-built team templates (Content, Research, Client)
- Workflow editor (reorder agents, mark approval gates)
- Mid-chat memory suggestions (💡 medium-confidence prompts)
- Thumbs up/down on agent outputs

**What this proves:** The "Canva Illusion" — users SEE their team working. Simple input, spectacular visible output. Building and customizing teams is visual and approachable.

**Build order:**
1. `workflow` module — template CRUD + validation
2. `realtime` module — SSE stream manager for Theater events
3. Lineup builder view (React Flow horizontal layout) with agent trading cards
4. Template gallery page — browse and instantiate pre-built teams
5. Agent config panel (click card → edit name, role, prompt via guided mode or advanced)
6. Workflow editor (connect agents, set approval gates between steps)
7. Execution Theater sidebar — animated agent cards during execution
8. Vine-like connection animations, active agent glow, completion bloom
9. Live stats overlay (sources, step X/Y, time elapsed, confidence)
10. Memory suggestion prompts (💡) between agent steps
11. Thumbs up/down feedback buttons on agent messages
12. Builder ↔ runtime sync (add agent on canvas → immediate routing update)

**Phase 2 verification:**
1. Build a custom team via the lineup builder (add Researcher + Writer + custom agent). Run a task. Verify all agents are used.
2. Watch the Execution Theater during a 3-agent workflow. Verify animated handoffs, status transitions, and live stats.
3. Instantiate the Research & Analysis template. Run end-to-end.
4. Receive a 💡 memory suggestion mid-chat. Approve it. Verify it's saved and injected next time.
5. Modify a workflow (reorder agents, add approval gate). Run it. Verify the new order and approval gate work.

---

### PHASE 3: Progression + Card Evolution (~1-2 sessions)
**Adds: agents level up, cards evolve, gamification drives retention**

**What ships:**
- `progression` module — XP calculation, level/tier computation, badge awarding
- XP from: task completion, lessons, knowledge, thumbs-up (weighted)
- 4-tier card evolution (Seedling → Growing → Flourishing → Master)
- Botanical card border details that grow with level
- Level-up celebration animation (golden shimmer + confetti)
- Achievement badges (First Draft, Quick Learner, Voice Master, etc.)
- Memory panel on trading card ([Profile] [Memory] tabs)
- "Applied Nx" counters on lessons and habits
- Agent leaderboard (team-level view)

**What this proves:** Users care about their agents. The progression system creates emotional attachment and incentivizes continued use and feedback.

**Build order:**
1. `progression` module — XP engine, level thresholds, tier calculation
2. Badge definitions + awarding logic
3. Trading card visual evolution (4 tier designs with CSS/Framer Motion)
4. Level-up animation (shimmer + confetti burst)
5. XP integration into orchestrator (award after task completion, lessons, knowledge saves, feedback)
6. Memory panel tab on trading card (lessons list, habits list, knowledge count)
7. "Applied Nx" counters on memory entries
8. Agent leaderboard view
9. `analytics` module — basic usage tracking, cost tracking

**Phase 3 verification:**
1. Complete 5 tasks with an agent. Verify XP accumulates and level increases.
2. Log 3 lessons. Verify HIGH XP awarded and card border evolves.
3. Reach Level 4 (tier change). Verify card visual changes and celebration animation fires.
4. Check Memory panel — verify lessons, knowledge entries, and Applied counters are correct.
5. Earn the "First Draft" badge. Verify it appears on the card.

---

### PHASE 4: Sub-Agent Hierarchies + Knowledge Browser (~1-2 sessions)
**Adds: deep agent nesting and visible knowledge management**

**What ships:**
- Sub-agent creation ("Add sub-agent" on any card)
- Zoom-in navigation (click → see sub-team as same clean lineup)
- Breadcrumb trail for navigation depth
- Recursive agent delegation in the orchestrator
- Execution Theater shows nested execution (zoom into active sub-team)
- Knowledge base browser UI (browse by category, search, view/edit entries)
- Memory decay (stale knowledge flagged, unused habits reviewed)
- Shared vs. agent-specific memory controls
- Habit detection (recurring pattern detection + approve/dismiss UX)

**What this proves:** The platform handles real complexity (biology team with lichen sub-classifiers) while keeping the same approachable UI at every depth level.

**Build order:**
1. `parent_agent_id` support in agent-management module
2. Sub-agent creation UI (add sub-agent button on card)
3. Zoom-in navigation + breadcrumb trail
4. Recursive delegation in orchestrator (agent delegates to its sub-agents)
5. Execution Theater nested view
6. Knowledge base browser page (category filter, search, view/edit)
7. Memory decay logic (staleness flags, review prompts)
8. Habit detection in orchestrator review step
9. Habit approve/dismiss UX in chat
10. Habit toggle on/off in Memory panel

**Phase 4 verification:**
1. Create an agent with 3 sub-agents. Zoom in, verify same lineup view.
2. Send a task requiring sub-agent delegation. Verify correct routing.
3. Browse knowledge base. Verify entries are searchable and editable.
4. Trigger habit detection (repeat a preference 3+ times). Verify suggestion appears.
5. Approve a habit. Verify it's injected on future calls and shown in Memory panel.

---

### PHASE 5: Polish + Beta Readiness (~1-2 sessions)
**Adds: onboarding, error handling, export, and production readiness**

**What ships:**
- Landing page with animated Execution Theater demo
- Onboarding flow (pick template team → customize one agent → first task)
- `user` module — accounts, auth, preferences
- Error handling + loading states throughout
- Export/import team configs as JSON
- Mobile-responsive chat (builder stays desktop-only)
- 3 fully tested end-to-end workflow templates
- Basic analytics dashboard (usage, cost, agent stats)

**What this proves:** Ready for 10+ beta testers. Smooth first-run experience. No rough edges that block non-technical users.

**Phase 5 verification:**
1. New user onboarding: from landing page → first team → first task output in under 5 minutes.
2. Export a team config. Import it fresh. Verify everything works.
3. Run all 3 workflow templates end-to-end.
4. Test on mobile (chat only). Verify responsive layout.
5. Check analytics dashboard — verify usage and cost data is accurate.

---

### FUTURE: Post-Beta Enhancements (not built now, fully designed)
These features are fully specified in this plan and ready to build when validated:

- **Agent Marketplace** — share/trade leveled trading cards. High-level agents with badges are visibly valuable.
- **Always-on agents** — scheduled triggers, event-driven execution (Slack messages, emails, webhooks)
- **CLI adapter** — trigger teams from terminal, scripts, CI/CD
- **Slack/iMessage adapters** — interact with teams from messaging platforms
- **Multi-provider LLM support** — OpenAI, Gemini, local models
- **MCP tool integrations** — agents use external tools (search, databases, APIs)
- **Embedding-based knowledge search** — replace keyword matching with semantic search at scale
- **Multi-tenancy + RBAC** — teams, organizations, permissions
- **Real-time collaboration** — multiple users on the same team simultaneously

---

## Phase Summary

| Phase | Focus | Sessions | Testable Milestone |
|-------|-------|----------|-------------------|
| 1 - MVP | Core loop + Interview + Memory | 2-3 | Non-tech user creates team, gets better output than single chat |
| 2 - Theater + Builder | Visual execution + team building UI | 1-2 | Users see agents work, build custom teams visually |
| 3 - Progression | Leveling, card evolution, badges | 1-2 | Agents visibly improve, users feel ownership |
| 4 - Depth | Sub-agents, knowledge browser, habits | 1-2 | Deep hierarchies, full memory system |
| 5 - Beta | Onboarding, auth, polish | 1-2 | Ready for 10+ beta testers |

**Note:** "Session" = one focused Claude Code working session with Kyle available for feedback. The main bottleneck is not coding speed — it's design iteration, prompt tuning, and Kyle's feedback at key decision points.

---

## File Structure

```
trellis/
  src/
    lib/                                    # BACKEND — Modular monolith
      shared-types/                         # Shared TypeScript types (all modules import)
        index.ts                            # Re-exports all shared types
        agent.ts, conversation.ts, execution.ts, memory.ts,
        progression.ts, workflow.ts, team.ts, user.ts,
        errors.ts, theater.ts
      shared/                               # Cross-cutting utilities (no business logic)
        logger.ts, timing.ts, id.ts, validation.ts
      db/                                   # Database layer
        index.ts                            # createDatabase()
        schema.ts                           # All 20 Drizzle table definitions
        migrations/
      orchestrator/                         # Layer 1 — the brain
        index.ts                            # createOrchestrator() factory
        handle-message.ts                   # Main request handler
        intent-resolver.ts                  # LLM-based intent classification
        workflow-runner.ts                  # Workflow execution engine
        agent-dispatcher.ts                 # Single-agent dispatch logic
        prompt-assembler.ts                 # Combines system prompt + memories + context
        types.ts
      agent-management/                     # Agent CRUD + Interview
        index.ts                            # createAgentManagementModule() factory
        crud.ts, interview.ts, prompt-generator.ts, types.ts
      agent-execution/                      # LLM execution (Anthropic SDK)
        index.ts                            # createAgentExecutionModule() factory
        executor.ts, anthropic-client.ts, token-counter.ts, types.ts
      memory/                               # Lessons, Knowledge, Habits
        index.ts                            # createMemoryModule() factory
        lessons.ts, knowledge.ts, habits.ts, retrieval.ts, types.ts
      progression/                          # XP, levels, tiers, badges
        index.ts                            # createProgressionModule() factory
        xp.ts, levels.ts, badges.ts, trading-card.ts, types.ts
      workflow/                             # Workflow template management
        index.ts, crud.ts, validation.ts, types.ts
      team/                                 # Team management
        index.ts, crud.ts, settings.ts, types.ts
      conversation/                         # Message persistence
        index.ts, crud.ts, messages.ts, types.ts
      user/                                 # User accounts
        index.ts, crud.ts, preferences.ts, auth.ts, types.ts
      analytics/                            # Usage tracking
        index.ts, tracker.ts, summaries.ts, types.ts
      realtime/                             # SSE for Execution Theater
        index.ts, stream-manager.ts, types.ts
      modules.ts                            # COMPOSITION ROOT — wires everything

    adapters/                               # ADAPTER LAYER
      nextjs/                               # Current adapter
        middleware.ts                       # Auth middleware
        app/api/
          message/route.ts                  # POST — send message to orchestrator
          stream/route.ts                   # GET — SSE stream for Theater
          teams/route.ts                    # Team CRUD
          teams/[teamId]/
            route.ts
            agents/route.ts
            agents/[agentId]/route.ts
            agents/[agentId]/card/route.ts  # Trading card data
            workflows/route.ts
            conversations/route.ts
            analytics/route.ts
          interview/route.ts                # Interview flow
          approval/[gateId]/route.ts        # Approval gates

    app/                                    # FRONTEND — Next.js pages
      page.tsx                              # Landing page
      teams/
        page.tsx                            # Team list
        [teamId]/
          builder/page.tsx                  # Lineup builder with zoom
          chat/page.tsx                     # Chat + Execution Theater
          knowledge/page.tsx                # Knowledge base browser

    components/                             # FRONTEND — React components
      builder/
        AgentLineup.tsx                     # Main lineup view
        AgentTradingCard.tsx                # Trading card (used everywhere)
        AgentInterview.tsx                  # Conversational agent creation
        AgentInterviewDeepDive.tsx          # Optional deep-dive questions
        AgentReveal.tsx                     # 3D card flip reveal animation
        WorkflowArrows.tsx                  # Connection arrows between agents
        TemplateGallery.tsx                 # Agent archetype picker
        BreadcrumbNav.tsx                   # Zoom navigation breadcrumbs
        AdvancedPromptEditor.tsx            # Raw system prompt editing
        MemoryPanel.tsx                     # Memory tab on trading card
      chat/
        ChatPanel.tsx                       # Message list and input
        ExecutionTheater.tsx                # Animated agent flow panel
        AgentMessage.tsx                    # Message with attribution + metadata
        LessonLogger.tsx                    # "Log as lesson" correction UI
        MemoryBadge.tsx                     # Inline "Memory saved" badge
        MemorySuggestion.tsx                # Mid-chat memory suggestion
        ConfidenceBadge.tsx                 # Confidence indicator
        TheaterStats.tsx                    # Live stats overlay
      knowledge/
        KnowledgeBrowser.tsx                # Category-filtered list
        KnowledgeEntry.tsx                  # Single entry viewer/editor
      shared/
        StatusBadge.tsx                     # Status indicators
        TeamSelector.tsx                    # Team picker

    templates/                              # Pre-built team + agent configs
      teams/*.json
      agents/*.json

  drizzle/migrations/
  public/
  .env.local                                # ANTHROPIC_API_KEY
```

---

## Critical Decisions

1. **Orchestrator routing is LLM-assisted, not rule-based** — handles natural language variation without manual keyword mapping
2. **System prompts: template-first with raw editing available** — guided builder generates prompts from simple questions; advanced users can always edit the raw prompt. Never force users to write prompts, never prevent them from doing so.
3. **Handoff envelopes are always JSON** — orchestrator LLM returns structured output; code constructs the formal envelope
4. **Agent execution is sequential** — no parallel execution for prototype; simplifies engine enormously
5. **Builder and runtime share same DB** — no deploy step; change an agent in the lineup, next chat message uses it
6. **Lineup-first, not canvas-first** — simpler for non-technical users; zoom navigation handles depth better than spatial arrangement
7. **Recursive agent hierarchy via `parent_agent_id`** — enables arbitrary nesting depth with same clean lineup at every level
8. **General-purpose templates, not domain-specific** — agent archetypes (Researcher, Writer, Analyst) work across any domain; the user's knowledge base provides domain specificity
