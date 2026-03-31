# Phase 6 Design Spec: The Interview Engine

**Date:** 2026-03-31
**Status:** Approved
**Scope:** Conversational agent creation, archetype system, agent-management module, database extensions

---

## Overview

Phase 6 adds the ability for users to create custom AI agents through a guided conversational interview. The interview is conducted by the user's team lead, extracts structured data about the new agent, and produces a high-quality system prompt — all within a single LLM context window.

This phase also introduces the archetype system (6 work-pattern archetypes that define an agent's cognitive style) and a dedicated interview screen with a live trading card preview that builds up as the interview progresses.

---

## Key Design Decisions

### 1. One Agent, Two Modes (Not Two Agents)

The interview and system prompt generation happen in a single LLM conversation — the same agent that conducts the interview also generates the final system prompt. This preserves full conversational context (tone, emphasis, nuance) that would be lost if a separate "Prompt Architect" agent received only extracted fields.

**Rationale:** Multi-agent workflows only help when tasks are genuinely decomposable and can run in parallel. The interview → prompt generation flow is inherently sequential and context-dependent. Splitting it loses signal and adds latency for no benefit. (Reference: [Google DeepMind — Towards a Science of Scaling Agent Systems](https://research.google/blog/towards-a-science-of-scaling-agent-systems-when-and-why-agent-systems-work/))

### 2. Archetypes Are Work Patterns, Not Job Titles

Archetypes define HOW an agent thinks and works. The domain (WHAT it specializes in) comes from the interview. This means a "Researcher" archetype can specialize in biology, marketing, or finance — the archetype is the cognitive style, the domain is the expertise.

### 3. Adaptive Interview Depth

The interview has an essential path (~4-5 turns) that produces a usable agent, and an optional "go deeper" path (2-3 more turns) for users who want fine-grained control. Even the quick path produces a high-quality agent because the LLM infers sensible defaults from the user's description.

### 4. Dual Extraction (Agent + User Context)

Every interview turn extracts data about the agent AND about the user. User-level context (industry, role, client types, preferences) is stored on the user record and used to personalize future interviews and agent behavior.

**User context rules for Phase 6:** Only save explicitly stated facts, not inferences. Full confidence scoring and verification deferred to Phase 7 memory system.

### 5. Dedicated Interview Screen (Not In-Chat)

The interview happens on a dedicated screen (`/interview`) with a split-panel layout, not inside the existing chat. This gives the experience its own identity and supports the live card preview. The team lead conducts the interview, making it feel like the boss is hiring a new teammate.

### 6. agent-management Module Makes Its Own LLM Calls

The interview requires a different kind of LLM interaction than task execution (multi-turn conversation with structured extraction vs. single task handoff). Rather than forcing this through agent-execution, the agent-management module makes its own Anthropic SDK calls. Two modules using the SDK is acceptable when they serve fundamentally different purposes.

---

## Archetypes

Six archetypes covering distinct cognitive work patterns:

| Archetype | Work Pattern | Color | Emoji | Example Use Cases |
|-----------|-------------|-------|-------|------------------|
| **Researcher** | Finds, gathers, synthesizes information | Teal (`#0D9488`) | 🔍 | Market research, literature review, competitive analysis |
| **Writer** | Creates, drafts, refines content | Coral (`#E8795A`) | ✍️ | Blog posts, emails, reports, social copy |
| **Analyst** | Interprets data, finds patterns, reports | Violet (`#7C3AED`) | 📊 | Sales trends, survey results, financial modeling |
| **Strategist** | Plans, organizes, creates roadmaps | Slate Blue (`#4A7C8F`) | 🗺️ | Project plans, launch strategies, workflows |
| **Engineer** | Builds, implements, codes, constructs | Emerald (`#2D7D4F`) | ⚙️ | Code, automations, technical specs, system design |
| **Reviewer** | Evaluates, critiques, quality-checks | Green (`#059669`) | ✅ | Proofreading, code review, QA, feedback |

**Archetype selection flow:** The interview LLM suggests an archetype based on the user's description. The user can confirm or override via a visual archetype picker ("See all archetype options" link). The picker shows all 6 as mini-cards with color, emoji, and short description.

---

## Interview Flow

### Entry Point

User clicks "Add Teammate" button (visible on team/chat page). This navigates to `/interview`.

### Screen Layout

Split panel:
- **Left panel (60%):** Chat-style conversation with the team lead interviewer
- **Right panel (40%):** Live trading card preview that fills in progressively
- **Bottom overlay (on demand):** Archetype picker — appears when relevant, hidden by default

### Interview Phases

**Phase 1 — Purpose (1-2 turns)**
- Team lead asks: "What do you need this new teammate to help with?"
- LLM extracts: purpose, likely archetype, likely domain
- If vague, asks one follow-up
- Card preview: archetype color begins to fade in

**Phase 2 — Identity (1-2 turns)**
- LLM suggests archetype: "Sounds like an Analyst — someone who digs into data and finds patterns. Does that fit?"
- User confirms or overrides via archetype picker
- LLM suggests a name or asks user to choose one
- Avatar emoji gets suggested
- Card preview: name appears, emoji shows, archetype label and color fill in

**Phase 3 — Personality (1 turn)**
- LLM asks about communication style: "How should they communicate? More formal and detailed, or casual and concise?"
- Extracts communication preferences
- Card preview: personality summary text appears

**Phase 4 — Confirmation or Go Deeper**
- LLM presents summary: "Here's your new teammate — [name], a [archetype] specializing in [domain]. Want to fine-tune them, or are they ready to go?"
- If ready → finalize
- If deeper → additional questions about rules/constraints, domain knowledge, team dynamics (2-3 more turns)

**Phase 5 — Finalization**
- LLM generates the full system prompt (same context window, structured output step)
- Agent is written to the database
- Card does a completion animation (glow effect)
- User is taken back to their team view with the new card visible

### Live Card Preview Progression

| After Phase | Card Shows |
|------------|-----------|
| Start | Empty card outline, muted, placeholder "?" emoji |
| Purpose extracted | Archetype color fades in as background tint |
| Identity confirmed | Name, emoji, archetype label appear |
| Personality done | Personality summary text appears |
| Finalized | Full card with glow/polish animation |

### Dual Extraction

Throughout the interview, the LLM also extracts user-level context:
- Industry, role, business type
- Client types, terminology used
- Stated preferences

This is stored in the `users.context` jsonb field and used to personalize future interviews.

---

## Data Model

### Extend `agents` Table (New Columns)

| Column | Type | Purpose |
|--------|------|---------|
| `archetype` | text | One of: `researcher`, `writer`, `analyst`, `strategist`, `engineer`, `reviewer` |
| `avatar_emoji` | text | Visual identity on the card |
| `personality_summary` | text | Short description shown on card |
| `domain` | text | What the agent specializes in |
| `interview_origin` | text | How created: `interview`, `template`, `suggestion` |
| `parent_agent_id` | uuid, nullable, FK → agents.id | For sub-agent relationships (not used in Phase 6) |

### Extend `users` Table (New Column)

| Column | Type | Purpose |
|--------|------|---------|
| `context` | jsonb, default `{}` | User-level context extracted from interviews |

### New `interview_sessions` Table

| Column | Type | Purpose |
|--------|------|---------|
| `id` | uuid, PK | Session identifier |
| `user_id` | uuid, FK → users.id | Who's interviewing |
| `team_id` | uuid, FK → teams.id | Which team the agent joins |
| `status` | text | `active`, `completed`, `abandoned` |
| `conversation_history` | jsonb | Full message array for LLM context |
| `extracted_data` | jsonb | Structured fields extracted so far |
| `resulting_agent_id` | uuid, nullable, FK → agents.id | Set on finalization |
| `created_at` | timestamptz | Session start |
| `updated_at` | timestamptz | Last activity |

**Why jsonb for conversation_history and extracted_data:** These are read-as-a-whole-document patterns (resume an interview, read extracted fields), not queried across many rows. The fields users filter/sort on (archetype, domain) are proper columns. PostgreSQL jsonb is optimized for this — binary storage, indexable if needed later.

### Backfill Existing Agents

Riley, Morgan, and Casey get archetype data via migration:

| Agent | Archetype | Emoji | Personality Summary | Origin |
|-------|-----------|-------|-------------------|--------|
| Riley | `researcher` | 🔍 | Thorough and curious — digs deep to find what matters | `template` |
| Morgan | `writer` | ✍️ | Clear and creative — turns ideas into polished content | `template` |
| Casey | `reviewer` | ✅ | Sharp-eyed and constructive — catches what others miss | `template` |

---

## Module Design: `agent-management`

New Layer 2 module following existing patterns (factory function, plain inputs/outputs, no framework types).

### Module Interface

```
createAgentManagementModule(db) → {
  // Interview flow
  startInterview(userId, teamId) → { sessionId }
  sendInterviewMessage(sessionId, message) → AsyncGenerator<InterviewEvent>
  finalizeInterview(sessionId) → { agent }
  abandonInterview(sessionId) → void
  getInterviewSession(sessionId) → InterviewSession | null

  // Agent CRUD
  getAgent(agentId) → Agent | null
  updateAgent(agentId, fields) → Agent
  deleteAgent(agentId) → void
}
```

### Interview Events (Streamed via SSE)

| Event | Purpose |
|-------|---------|
| `text` | Interviewer's message text (streamed token by token) |
| `extraction` | Structured data extracted: `{ field, value, confidence }` |
| `phase_change` | Interview moved to next phase: `{ phase }` |
| `card_update` | Data for live card preview: `{ name?, archetype?, emoji?, personality?, domain? }` |
| `user_context` | User-level context extracted: `{ key, value }` |
| `done` | Interview turn complete |
| `finalized` | Agent created, includes full agent record |
| `error` | Something went wrong |

### The Interview Meta-Prompt

Lives inside the agent-management module. Structured in sections:

1. **Role** — "You are the team lead. You're interviewing a candidate for a new position on the team."
2. **User context injection** — Any existing user context from previous interviews
3. **Existing team context** — Current team members, so the LLM can consider what's missing
4. **Interview protocol** — Instructions for each phase, what to extract, when to move on, adaptive depth logic
5. **Archetype definitions** — The 6 archetypes with descriptions for accurate matching
6. **Extraction format** — How to emit structured JSON alongside conversational text (e.g., `[EXTRACT: {...}]`)
7. **System prompt generation instructions** — The "prompt engineering playbook" — structure, best practices, what makes a good agent prompt
8. **User context extraction rules** — Only save explicitly stated facts, not inferences

This meta-prompt is the most critical piece of text in the module. It determines both interview quality and agent quality.

---

## API Routes

Three new routes, all thin adapters following existing patterns:

### `POST /api/interview/start`
- Input: `{ teamId }` (anonymous ID from `X-Anonymous-Id` header)
- Validates user, creates interview session
- Returns: `{ sessionId }`

### `POST /api/interview/message`
- Input: `{ sessionId, message }`
- Streams interview events via SSE (same pattern as `/api/chat`)
- Frontend receives `text`, `card_update`, `phase_change`, `extraction` events

### `POST /api/interview/finalize`
- Input: `{ sessionId }`
- Triggers system prompt generation (same LLM context)
- Writes agent to database, updates user context
- Returns: `{ agent }` with full record

### Optional (nice to have)
- `GET /api/interview/:sessionId` — resume an in-progress interview
- `DELETE /api/interview/:sessionId` — abandon an interview

---

## Frontend

### Route: `/interview` (or `/interview/[sessionId]` for resuming)

### Components

- **InterviewScreen** — page-level layout (split panel)
- **InterviewChat** — left panel, chat-style conversation with the team lead
- **LiveCardPreview** — right panel, trading card that fills in progressively
- **ArchetypePicker** — overlay/bottom panel, 6 archetype mini-cards

### Shared Type Extensions

`AgentTemplate` in `src/lib/shared-types/team.ts` gets new optional fields:
- `archetype?: string`
- `avatarEmoji?: string`
- `personalitySummary?: string`
- `domain?: string`

### Design System Compliance

- Warm cream background (`#FAF6F1`), forest green header (`#1B4332`)
- Chat panel uses same styling as existing chat (message bubbles, input)
- Card preview uses Framer Motion for smooth transitions as fields fill in
- No bounce animations — everything eases in organically
- Archetype picker cards use bold archetype colors (the pop-of-color principle)
- Desktop-only for Phase 6

### Dependencies to Add
- **framer-motion** — for card preview animations and archetype picker transitions

---

## Explicitly Out of Scope

- Onboarding flow (Phase 6b)
- Team lead agent suggestions mid-chat (Phase 7b)
- Form-based agent creation (data model supports it, UI deferred)
- Agent editing (create only)
- Agent deletion from interview flow
- Drag-to-reorder cards
- Sub-agent hierarchies (schema field exists, not used)
- Progression/XP system (placeholder only on cards, metaphor TBD)

---

## Revised Phase Plan

For reference, the agreed phase structure going forward:

- **Phase 6:** Interview Engine + Trading Cards (this spec covers the interview engine; trading cards get a separate design brainstorm)
- **Phase 6b:** Onboarding + Team Templates — first-login flow, team lead creation, quick-start templates
- **Phase 7:** Memory + Cross-Conversation Intelligence — Signet-inspired memory system
- **Phase 7b:** Smart Agent Suggestions + Execution Theater — team lead detects capability gaps, animated execution visualization
