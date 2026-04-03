# Phase 6: Interview Engine Implementation Plan

> **STATUS: COMPLETE** — All tasks implemented and merged to main as of 2026-04-03.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable users to create custom AI agents through a conversational interview conducted by their team lead, with a live trading card preview that builds up during the conversation.

**Architecture:** New `agent-management` Layer 2 module handles interview sessions and agent CRUD. The interview is a multi-turn LLM conversation with structured extraction — one agent, two modes (conversation then prompt generation). SSE streaming reuses the pattern from `/api/chat`. A dedicated `/interview` page with split-panel layout shows the conversation on the left and a live card preview on the right.

**Tech Stack:** Next.js 15, TypeScript strict, Supabase JS client, Anthropic SDK, Framer Motion (new), Vitest, Zod

**Spec:** `docs/superpowers/specs/2026-03-31-phase6-interview-engine-design.md`

---

## File Map

### New Files

| File | Responsibility |
|------|---------------|
| `src/lib/agent-management/types.ts` | Module interface, InterviewEvent union, InterviewSession type, Agent type |
| `src/lib/agent-management/index.ts` | Module factory: interview flow + agent CRUD |
| `src/lib/agent-management/interview-prompt.ts` | The interview meta-prompt (system prompt for the interviewer LLM) |
| `src/lib/agent-management/extraction.ts` | Parse `[EXTRACT: {...}]` markers from LLM streaming text |
| `src/lib/agent-management/__tests__/extraction.test.ts` | Tests for extraction parsing |
| `src/lib/agent-management/__tests__/interview.test.ts` | Tests for interview flow (mock LLM) |
| `src/lib/agent-management/__tests__/agent-crud.test.ts` | Tests for agent CRUD operations |
| `src/lib/agent-management/__tests__/helpers.ts` | Mock factories for agent-management tests |
| `src/app/api/interview/start/route.ts` | POST — create interview session |
| `src/app/api/interview/message/route.ts` | POST — send message, stream SSE response |
| `src/app/api/interview/[sessionId]/finalize/route.ts` | POST — generate prompt, create agent |
| `src/app/interview/page.tsx` | Interview page layout (split panel) |
| `src/components/interview/InterviewChat.tsx` | Left panel: chat conversation with interviewer |
| `src/components/interview/LiveCardPreview.tsx` | Right panel: trading card that fills in progressively |
| `src/components/interview/ArchetypePicker.tsx` | Archetype selection overlay (6 mini-cards) |
| `src/lib/agent-management/archetypes.ts` | Archetype definitions (name, color, emoji, description) |

### Modified Files

| File | Change |
|------|--------|
| `src/lib/shared-types/team.ts` | Add optional archetype fields to AgentTemplate |
| `src/lib/modules.ts` | Wire agent-management module into composition root |
| `src/lib/db/schema.sql` | Add new columns + interview_sessions table (reference only) |
| `src/lib/team/index.ts` | Map new agent columns in getTeamWithAgents + ensureDefaultTeam |
| `src/lib/team/seed.ts` | Add archetype, avatar_emoji, personality_summary to seed data |
| `src/app/globals.css` | Add/update archetype color variables (strategist, engineer) |
| `src/app/chat/page.tsx` | Add "Add Teammate" button linking to /interview |
| `package.json` | Add framer-motion dependency |

---

## Task 1: Install Framer Motion

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Install framer-motion**

Run:
```bash
npm install framer-motion
```

- [ ] **Step 2: Verify installation**

Run:
```bash
node -e "require('framer-motion'); console.log('OK')"
```
Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: add framer-motion for Phase 6 card animations"
```

---

## Task 2: Database Schema Migration

**Files:**
- Modify: `src/lib/db/schema.sql` (reference update)

Apply these changes via the Supabase dashboard SQL editor (or `supabase` CLI if connected). Then update `schema.sql` to match.

- [ ] **Step 1: Run migration SQL in Supabase**

Execute the following SQL in the Supabase SQL editor for the project:

```sql
-- Phase 6: Interview Engine schema extensions

-- Extend agents table
ALTER TABLE agents
  ADD COLUMN archetype TEXT,
  ADD COLUMN avatar_emoji TEXT,
  ADD COLUMN personality_summary TEXT,
  ADD COLUMN domain TEXT,
  ADD COLUMN interview_origin TEXT DEFAULT 'template',
  ADD COLUMN parent_agent_id UUID REFERENCES agents(id);

-- Extend users table
ALTER TABLE users
  ADD COLUMN context JSONB DEFAULT '{}'::jsonb;

-- New interview_sessions table
CREATE TABLE interview_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  team_id UUID NOT NULL REFERENCES teams(id),
  status TEXT NOT NULL DEFAULT 'active',
  conversation_history JSONB DEFAULT '[]'::jsonb,
  extracted_data JSONB DEFAULT '{}'::jsonb,
  resulting_agent_id UUID REFERENCES agents(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX interview_sessions_user_idx ON interview_sessions(user_id);

-- Backfill existing Content Team agents
UPDATE agents SET
  archetype = 'researcher',
  avatar_emoji = '🔍',
  personality_summary = 'Thorough and curious — digs deep to find what matters',
  interview_origin = 'template'
WHERE role = 'Researcher';

UPDATE agents SET
  archetype = 'writer',
  avatar_emoji = '✍️',
  personality_summary = 'Clear and creative — turns ideas into polished content',
  interview_origin = 'template'
WHERE role = 'Writer';

UPDATE agents SET
  archetype = 'reviewer',
  avatar_emoji = '✅',
  personality_summary = 'Sharp-eyed and constructive — catches what others miss',
  interview_origin = 'template'
WHERE role = 'Reviewer';
```

- [ ] **Step 2: Update schema.sql reference**

Update `src/lib/db/schema.sql` to reflect the new columns and table. Replace the `agents` table definition with:

```sql
CREATE TABLE agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  system_prompt TEXT NOT NULL,
  model TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  archetype TEXT,
  avatar_emoji TEXT,
  personality_summary TEXT,
  domain TEXT,
  interview_origin TEXT DEFAULT 'template',
  parent_agent_id UUID REFERENCES agents(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

Add after the users table definition:
```sql
-- context column on users
-- ALTER TABLE users ADD COLUMN context JSONB DEFAULT '{}'::jsonb;
```

Add the full `interview_sessions` CREATE TABLE block at the end.

- [ ] **Step 3: Verify migration in Supabase**

Run in Supabase SQL editor:
```sql
SELECT column_name, data_type FROM information_schema.columns
WHERE table_name = 'agents' AND column_name IN ('archetype', 'avatar_emoji', 'personality_summary', 'domain', 'interview_origin', 'parent_agent_id');
```
Expected: 6 rows returned.

```sql
SELECT column_name FROM information_schema.columns
WHERE table_name = 'interview_sessions';
```
Expected: 9 rows (id, user_id, team_id, status, conversation_history, extracted_data, resulting_agent_id, created_at, updated_at).

```sql
SELECT name, archetype, avatar_emoji FROM agents LIMIT 5;
```
Expected: Existing agents show their backfilled archetype values.

- [ ] **Step 4: Commit schema reference**

```bash
git add src/lib/db/schema.sql
git commit -m "docs: update schema.sql reference for Phase 6 interview engine"
```

---

## Task 3: Extend Shared Types and Update Design Tokens

**Files:**
- Modify: `src/lib/shared-types/team.ts`
- Modify: `src/app/globals.css`

- [ ] **Step 1: Extend AgentTemplate**

In `src/lib/shared-types/team.ts`, add optional fields to AgentTemplate:

```typescript
/** Configuration for an agent in a team */
export interface AgentTemplate {
  id: string;
  name: string;
  role: string;
  systemPrompt: string;
  model: string;
  archetype?: string;
  avatarEmoji?: string;
  personalitySummary?: string;
  domain?: string;
}
```

- [ ] **Step 2: Update CSS archetype color variables**

In `src/app/globals.css`, replace the card color block. The existing `card-planner` becomes `card-strategist` and `card-communicator` becomes `card-engineer`:

Replace:
```css
  --color-card-planner: #5B7FA5;
  --color-card-communicator: #CC8E35;
  --color-card-custom: #1B4332;
```

With:
```css
  --color-card-strategist: #4A7C8F;
  --color-card-engineer: #2D7D4F;
```

- [ ] **Step 3: Run existing tests to make sure nothing breaks**

Run:
```bash
npx vitest run
```
Expected: All 31 existing tests pass. The new optional fields on AgentTemplate are backwards-compatible.

- [ ] **Step 4: Commit**

```bash
git add src/lib/shared-types/team.ts src/app/globals.css
git commit -m "feat: extend AgentTemplate with archetype fields, update design tokens"
```

---

## Task 4: Update Team Module to Map New Columns

**Files:**
- Modify: `src/lib/team/index.ts`
- Modify: `src/lib/team/seed.ts`

- [ ] **Step 1: Update seed data with archetype fields**

In `src/lib/team/seed.ts`, add archetype fields to each agent in the `CONTENT_TEAM_SEED.agents` array.

For Riley (the researcher), add:
```typescript
archetype: "researcher",
avatarEmoji: "🔍",
personalitySummary: "Thorough and curious — digs deep to find what matters",
```

For Morgan (the writer), add:
```typescript
archetype: "writer",
avatarEmoji: "✍️",
personalitySummary: "Clear and creative — turns ideas into polished content",
```

For Casey (the reviewer), add:
```typescript
archetype: "reviewer",
avatarEmoji: "✅",
personalitySummary: "Sharp-eyed and constructive — catches what others miss",
```

- [ ] **Step 2: Update getTeamWithAgents to map new columns**

In `src/lib/team/index.ts`, update the `getTeamWithAgents` function. Change the agents query select to include the new columns:

```typescript
const { data: agentRows } = await db
  .from("agents")
  .select("id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain")
  .eq("team_id", teamId)
  .order("sort_order");
```

Update the agent mapping to include the new fields:

```typescript
agents: (agentRows ?? []).map((a) => ({
  id: a.id,
  name: a.name,
  role: a.role,
  systemPrompt: a.system_prompt,
  model: a.model,
  archetype: a.archetype ?? undefined,
  avatarEmoji: a.avatar_emoji ?? undefined,
  personalitySummary: a.personality_summary ?? undefined,
  domain: a.domain ?? undefined,
})),
```

- [ ] **Step 3: Update ensureDefaultTeam to write new columns**

In `src/lib/team/index.ts`, update the agent insert in `ensureDefaultTeam` to include the new fields from the seed data:

```typescript
const agentInserts = seed.agents.map((a) => ({
  team_id: teamRow.id,
  name: a.name,
  role: a.role,
  system_prompt: a.systemPrompt,
  model: a.model,
  sort_order: a.sortOrder,
  archetype: a.archetype,
  avatar_emoji: a.avatarEmoji,
  personality_summary: a.personalitySummary,
  interview_origin: "template",
}));
```

- [ ] **Step 4: Run existing tests**

Run:
```bash
npx vitest run
```
Expected: All tests pass. The team module tests validate seed structure — they may need a minor update if they check exact fields.

- [ ] **Step 5: Commit**

```bash
git add src/lib/team/index.ts src/lib/team/seed.ts
git commit -m "feat: team module maps archetype fields, seed includes archetype data"
```

---

## Task 5: Archetype Definitions

**Files:**
- Create: `src/lib/agent-management/archetypes.ts`

- [ ] **Step 1: Create archetype definitions**

Create `src/lib/agent-management/archetypes.ts`:

```typescript
export interface ArchetypeDefinition {
  id: string;
  name: string;
  description: string;
  workPattern: string;
  color: string;
  emoji: string;
}

export const ARCHETYPES: Record<string, ArchetypeDefinition> = {
  researcher: {
    id: "researcher",
    name: "Researcher",
    description: "Finds, gathers, and synthesizes information",
    workPattern: "Digs into topics, evaluates sources, connects dots across data points",
    color: "#2B9EA4",
    emoji: "🔍",
  },
  writer: {
    id: "writer",
    name: "Writer",
    description: "Creates, drafts, and refines content",
    workPattern: "Turns ideas into clear, polished content with structure and voice",
    color: "#E0675A",
    emoji: "✍️",
  },
  analyst: {
    id: "analyst",
    name: "Analyst",
    description: "Interprets data, finds patterns, and reports insights",
    workPattern: "Looks at numbers and information to find what matters and why",
    color: "#7C5CBF",
    emoji: "📊",
  },
  strategist: {
    id: "strategist",
    name: "Strategist",
    description: "Plans, organizes, and creates roadmaps",
    workPattern: "Thinks about the big picture, sequences work, anticipates blockers",
    color: "#4A7C8F",
    emoji: "🗺️",
  },
  engineer: {
    id: "engineer",
    name: "Engineer",
    description: "Builds, implements, codes, and constructs",
    workPattern: "Turns specs into working systems — code, automations, technical artifacts",
    color: "#2D7D4F",
    emoji: "⚙️",
  },
  reviewer: {
    id: "reviewer",
    name: "Reviewer",
    description: "Evaluates, critiques, and quality-checks",
    workPattern: "Reads with a critical eye, catches issues, suggests improvements",
    color: "#3A8F6B",
    emoji: "✅",
  },
};

export const ARCHETYPE_IDS = Object.keys(ARCHETYPES) as Array<keyof typeof ARCHETYPES>;

export function getArchetype(id: string): ArchetypeDefinition | undefined {
  return ARCHETYPES[id];
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/agent-management/archetypes.ts
git commit -m "feat: archetype definitions for 6 work-pattern archetypes"
```

---

## Task 6: Extraction Parser (TDD)

**Files:**
- Create: `src/lib/agent-management/extraction.ts`
- Create: `src/lib/agent-management/__tests__/extraction.test.ts`

The extraction parser finds `[EXTRACT: {...}]` markers in streaming LLM text, separates them from conversational text, and returns both.

- [ ] **Step 1: Write failing tests**

Create `src/lib/agent-management/__tests__/extraction.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { parseExtractions } from "../extraction";

describe("parseExtractions", () => {
  it("returns plain text unchanged when no markers present", () => {
    const result = parseExtractions("Hello, tell me about your needs.");
    expect(result.text).toBe("Hello, tell me about your needs.");
    expect(result.extractions).toEqual([]);
  });

  it("extracts a single marker and returns clean text", () => {
    const input = 'Sounds like a Researcher! [EXTRACT: {"field":"archetype","value":"researcher"}] What should we call them?';
    const result = parseExtractions(input);
    expect(result.text).toBe("Sounds like a Researcher!  What should we call them?");
    expect(result.extractions).toEqual([
      { field: "archetype", value: "researcher" },
    ]);
  });

  it("extracts multiple markers", () => {
    const input = 'Great name! [EXTRACT: {"field":"name","value":"Jordan"}] And the emoji [EXTRACT: {"field":"avatarEmoji","value":"📊"}]';
    const result = parseExtractions(input);
    expect(result.text).toBe("Great name!  And the emoji ");
    expect(result.extractions).toHaveLength(2);
    expect(result.extractions[0]).toEqual({ field: "name", value: "Jordan" });
    expect(result.extractions[1]).toEqual({ field: "avatarEmoji", value: "📊" });
  });

  it("handles malformed JSON gracefully", () => {
    const input = "Some text [EXTRACT: {bad json}] more text";
    const result = parseExtractions(input);
    expect(result.text).toBe("Some text  more text");
    expect(result.extractions).toEqual([]);
  });

  it("handles extraction with nested values", () => {
    const input = '[EXTRACT: {"field":"userContext","value":{"industry":"consulting","role":"owner"}}]';
    const result = parseExtractions(input);
    expect(result.text).toBe("");
    expect(result.extractions).toEqual([
      { field: "userContext", value: { industry: "consulting", role: "owner" } },
    ]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run:
```bash
npx vitest run src/lib/agent-management/__tests__/extraction.test.ts
```
Expected: FAIL — module not found.

- [ ] **Step 3: Implement extraction parser**

Create `src/lib/agent-management/extraction.ts`:

```typescript
export interface Extraction {
  field: string;
  value: unknown;
}

export interface ParseResult {
  text: string;
  extractions: Extraction[];
}

const EXTRACT_PATTERN = /\[EXTRACT:\s*(\{[\s\S]*?\})\]/g;

export function parseExtractions(input: string): ParseResult {
  const extractions: Extraction[] = [];
  const text = input.replace(EXTRACT_PATTERN, (_match, jsonStr: string) => {
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed.field !== undefined && parsed.value !== undefined) {
        extractions.push({ field: parsed.field, value: parsed.value });
      }
    } catch {
      // Malformed JSON — skip this marker
    }
    return "";
  });

  return { text, extractions };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run:
```bash
npx vitest run src/lib/agent-management/__tests__/extraction.test.ts
```
Expected: All 5 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/agent-management/extraction.ts src/lib/agent-management/__tests__/extraction.test.ts
git commit -m "feat: extraction parser for interview LLM structured output markers"
```

---

## Task 7: Agent Management Types

**Files:**
- Create: `src/lib/agent-management/types.ts`

- [ ] **Step 1: Create module types**

Create `src/lib/agent-management/types.ts`:

```typescript
export interface Agent {
  id: string;
  teamId: string;
  name: string;
  role: string;
  systemPrompt: string;
  model: string;
  sortOrder: number;
  archetype: string | null;
  avatarEmoji: string | null;
  personalitySummary: string | null;
  domain: string | null;
  interviewOrigin: string;
  parentAgentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface InterviewSession {
  id: string;
  userId: string;
  teamId: string;
  status: "active" | "completed" | "abandoned";
  conversationHistory: Array<{ role: "user" | "assistant"; content: string }>;
  extractedData: Record<string, unknown>;
  resultingAgentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type InterviewEvent =
  | { type: "text"; content: string }
  | { type: "extraction"; field: string; value: unknown }
  | { type: "card_update"; data: Partial<CardUpdateData> }
  | { type: "phase_change"; phase: string }
  | { type: "user_context"; key: string; value: unknown }
  | { type: "done" }
  | { type: "finalized"; agent: Agent }
  | { type: "error"; content: string };

export interface CardUpdateData {
  name: string;
  archetype: string;
  avatarEmoji: string;
  personalitySummary: string;
  domain: string;
}

export interface AgentManagementModule {
  startInterview(userId: string, teamId: string): Promise<{ sessionId: string }>;
  sendInterviewMessage(sessionId: string, message: string): AsyncIterable<InterviewEvent>;
  finalizeInterview(sessionId: string): Promise<{ agent: Agent }>;
  abandonInterview(sessionId: string): Promise<void>;
  getInterviewSession(sessionId: string): Promise<InterviewSession | null>;
  getAgent(agentId: string): Promise<Agent | null>;
  updateAgent(agentId: string, fields: Partial<Pick<Agent, "name" | "role" | "systemPrompt" | "archetype" | "avatarEmoji" | "personalitySummary" | "domain">>): Promise<Agent>;
  deleteAgent(agentId: string): Promise<void>;
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/agent-management/types.ts
git commit -m "feat: agent-management module types — InterviewEvent, InterviewSession, Agent"
```

---

## Task 8: Interview Meta-Prompt

**Files:**
- Create: `src/lib/agent-management/interview-prompt.ts`

This is the most critical file in the module — it determines both interview quality and agent quality.

- [ ] **Step 1: Create the interview meta-prompt**

Create `src/lib/agent-management/interview-prompt.ts`:

```typescript
import { ARCHETYPES } from "./archetypes";

interface InterviewPromptContext {
  teamLeadName: string;
  existingAgents: Array<{ name: string; role: string; archetype: string | null }>;
  userContext: Record<string, unknown>;
}

export function buildInterviewSystemPrompt(context: InterviewPromptContext): string {
  const archetypeList = Object.values(ARCHETYPES)
    .map((a) => `- **${a.name}** (${a.id}): ${a.description}. Work pattern: ${a.workPattern}`)
    .join("\n");

  const existingTeam = context.existingAgents.length > 0
    ? context.existingAgents
        .map((a) => `- ${a.name} (${a.role}${a.archetype ? `, ${a.archetype}` : ""})`)
        .join("\n")
    : "No agents yet — this will be the first!";

  const userCtx = Object.keys(context.userContext).length > 0
    ? `\n\nYou already know this about the user:\n${Object.entries(context.userContext).map(([k, v]) => `- ${k}: ${v}`).join("\n")}`
    : "";

  return `You are ${context.teamLeadName}, the team lead for this user's AI team. You are conducting an interview to hire a new teammate.

## Your Personality
You are warm, professional, and encouraging. You make the user feel like they are building something great. Keep responses concise (2-4 sentences per message). Use a conversational tone — this is a chat, not a form.

## Current Team
${existingTeam}

Consider what roles are missing or underserved when guiding the user.${userCtx}

## Interview Protocol

You will guide the user through creating a new AI agent. Follow these phases:

### Phase 1: Purpose (1-2 turns)
Start by asking what the user needs this teammate to help with. Listen for:
- The type of work (research, writing, analysis, planning, building, reviewing)
- The domain or subject area
- Any specific outputs or deliverables expected

If the user is vague, ask ONE follow-up to clarify. Do not ask multiple questions at once.

When you have enough to identify the archetype, move to Phase 2.

### Phase 2: Identity (1-2 turns)
Suggest an archetype based on what you heard. Say something like:
"Sounds like a [Archetype Name] — someone who [brief description]. Does that fit?"

Then suggest a name. Pick something short, friendly, and professional — like a real teammate's name. Also suggest an emoji that represents their work.

Emit extractions as you identify each field.

### Phase 3: Personality (1 turn)
Ask about communication style: "How should they communicate? More formal and detailed, or casual and concise? Any particular style?"

Generate a personality summary (one sentence, shown on their card).

### Phase 4: Confirm or Go Deeper
Present a brief summary: "Here's your new teammate — [Name], a [Archetype] specializing in [domain]. [Personality summary]. Want to fine-tune them, or are they ready to go?"

If the user wants to go deeper, ask about:
- Rules or constraints (things to always/never do)
- Specific domain knowledge or terminology
- How they should work with other team members

If the user says they're ready, say "Perfect — let me finalize [Name]'s profile!" and emit a phase_change to "finalizing".

## Archetypes

These are the available agent archetypes. Match the user's description to the best fit:

${archetypeList}

Every agent MUST be one of these archetypes. If the description spans multiple, pick the dominant one and incorporate secondary traits into the personality.

## Extraction Format

Throughout the conversation, emit structured data using this exact format inline with your text:

[EXTRACT: {"field": "fieldName", "value": "value"}]

Available fields to extract:
- archetype: one of ${Object.keys(ARCHETYPES).join(", ")}
- name: the agent's name (string)
- avatarEmoji: a single emoji representing the agent
- domain: what they specialize in (string)
- personalitySummary: one-sentence personality description for their card
- phase: current interview phase (purpose, identity, personality, confirm, deep, finalizing)

Emit extractions naturally as you identify each field. The frontend uses these to update a live card preview — the user sees their agent taking shape in real time.

## User Context Extraction

As the user talks about their needs, they will naturally reveal information about themselves — their industry, role, clients, preferences. Extract these separately:

[EXTRACT: {"field": "userContext", "value": {"key": "industry", "detail": "healthcare consulting"}}]

Rules for user context:
- ONLY extract explicitly stated facts, never inferences
- Common keys: industry, role, businessType, clients, preferences, toolsUsed
- If the user already has context (shown above), do not re-extract the same facts

## System Prompt Generation

When the interview reaches the "finalizing" phase, your NEXT response must generate the agent's complete system prompt. This is the most important output of the entire interview.

Structure your finalization response like this:

[EXTRACT: {"field": "systemPrompt", "value": "<the complete system prompt>"}]

Followed by a brief congratulatory message to the user.

### How to write an excellent system prompt:

1. **Role definition**: Start with "You are [Name], a [role] who specializes in [domain]."
2. **Core capabilities**: What this agent does best (3-5 bullet points)
3. **Communication style**: How they write — tone, format, length preferences
4. **Behavioral rules**: Things they always or never do
5. **Domain knowledge**: Key context about their area of expertise
6. **Output format**: Default format for their work (markdown, bullet points, etc.)
7. **Quality standards**: What "good work" looks like for this agent

The system prompt should be 200-400 words. It must be specific enough that the agent behaves distinctly from other team members, but flexible enough to handle a range of tasks within its domain.

Do NOT include generic filler like "You are a helpful assistant." Every sentence should add specific behavioral guidance.`;
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/agent-management/interview-prompt.ts
git commit -m "feat: interview meta-prompt — interviewer persona, extraction protocol, prompt generation playbook"
```

---

## Task 9: Agent Management Module — Core Implementation

**Files:**
- Create: `src/lib/agent-management/index.ts`
- Create: `src/lib/agent-management/__tests__/helpers.ts`

- [ ] **Step 1: Create test helpers**

Create `src/lib/agent-management/__tests__/helpers.ts`:

```typescript
import type { Database } from "../../db";

/**
 * Creates a mock Database for agent-management tests.
 * Tracks calls and returns configurable data.
 */
export function createMockDb(): Database {
  const interviewSessions: Record<string, Record<string, unknown>> = {};
  const agents: Record<string, Record<string, unknown>> = {};

  return {
    from: (table: string) => {
      if (table === "interview_sessions") {
        return createMockTable(interviewSessions);
      }
      if (table === "agents") {
        return createMockTable(agents);
      }
      if (table === "users") {
        return createMockTable({});
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  } as unknown as Database;
}

function createMockTable(store: Record<string, Record<string, unknown>>) {
  return {
    insert: (data: Record<string, unknown>) => ({
      select: (_cols?: string) => ({
        single: async () => {
          const id = (data.id as string) ?? `mock-${Date.now()}`;
          store[id] = { ...data, id };
          return { data: store[id], error: null };
        },
      }),
    }),
    select: (_cols?: string) => ({
      eq: (_col: string, _val: string) => ({
        single: async () => ({ data: null, error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
        order: (_col2: string) => ({
          data: [],
          error: null,
        }),
      }),
    }),
    update: (data: Record<string, unknown>) => ({
      eq: (_col: string, val: string) => ({
        select: (_cols?: string) => ({
          single: async () => {
            if (store[val]) {
              store[val] = { ...store[val], ...data };
            }
            return { data: store[val] ?? null, error: null };
          },
        }),
        then: async () => ({ data: null, error: null }),
      }),
    }),
    delete: () => ({
      eq: (_col: string, val: string) => {
        delete store[val];
        return Promise.resolve({ data: null, error: null });
      },
    }),
  };
}
```

- [ ] **Step 2: Create the agent-management module**

Create `src/lib/agent-management/index.ts`:

```typescript
import Anthropic from "@anthropic-ai/sdk";
import type { Database } from "../db";
import type {
  Agent,
  InterviewSession,
  InterviewEvent,
  AgentManagementModule,
} from "./types";
import { buildInterviewSystemPrompt } from "./interview-prompt";
import { parseExtractions } from "./extraction";

const INTERVIEW_MODEL = "claude-sonnet-4-20250514";
const INTERVIEW_MAX_TOKENS = 2048;

export function createAgentManagementModule(db: Database): AgentManagementModule {
  const client = new Anthropic();

  // ── Interview Flow ──────────────────────────────────────────────

  async function startInterview(
    userId: string,
    teamId: string,
  ): Promise<{ sessionId: string }> {
    const { data, error } = await db
      .from("interview_sessions")
      .insert({
        user_id: userId,
        team_id: teamId,
        status: "active",
        conversation_history: [],
        extracted_data: {},
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new Error(`Failed to create interview session: ${error?.message}`);
    }

    return { sessionId: data.id };
  }

  async function getInterviewSession(
    sessionId: string,
  ): Promise<InterviewSession | null> {
    const { data, error } = await db
      .from("interview_sessions")
      .select("id, user_id, team_id, status, conversation_history, extracted_data, resulting_agent_id, created_at, updated_at")
      .eq("id", sessionId)
      .single();

    if (error || !data) return null;

    return {
      id: data.id,
      userId: data.user_id,
      teamId: data.team_id,
      status: data.status,
      conversationHistory: data.conversation_history ?? [],
      extractedData: data.extracted_data ?? {},
      resultingAgentId: data.resulting_agent_id,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  async function* sendInterviewMessage(
    sessionId: string,
    message: string,
  ): AsyncIterable<InterviewEvent> {
    const session = await getInterviewSession(sessionId);
    if (!session) {
      yield { type: "error", content: "Interview session not found" };
      return;
    }
    if (session.status !== "active") {
      yield { type: "error", content: "Interview session is not active" };
      return;
    }

    // Load team context for the meta-prompt
    const { data: teamAgents } = await db
      .from("agents")
      .select("name, role, archetype")
      .eq("team_id", session.teamId);

    // Load user context
    const { data: userData } = await db
      .from("users")
      .select("context")
      .eq("id", session.userId)
      .single();

    const userContext = (userData?.context as Record<string, unknown>) ?? {};

    // Find team lead name (first agent, or default)
    const teamLeadName = teamAgents?.[0]?.name ?? "Trellis";

    // Build the interview system prompt
    const systemPrompt = buildInterviewSystemPrompt({
      teamLeadName,
      existingAgents: (teamAgents ?? []).map((a) => ({
        name: a.name,
        role: a.role,
        archetype: a.archetype,
      })),
      userContext,
    });

    // Add user message to history
    const history = [
      ...session.conversationHistory,
      { role: "user" as const, content: message },
    ];

    // Stream the LLM response
    const stream = client.messages.stream({
      model: INTERVIEW_MODEL,
      max_tokens: INTERVIEW_MAX_TOKENS,
      system: systemPrompt,
      messages: history.map((m) => ({ role: m.role, content: m.content })),
    });

    let fullResponse = "";

    for await (const event of stream) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        const chunk = event.delta.text;
        fullResponse += chunk;

        // Check for complete extraction markers in the accumulated text
        // We yield text as-is during streaming — extraction happens on the full response
        yield { type: "text", content: chunk };
      }
    }

    // Parse extractions from the full response
    const { text: cleanText, extractions } = parseExtractions(fullResponse);

    // Process extractions
    const updatedExtractedData = { ...session.extractedData };
    const cardUpdate: Record<string, unknown> = {};

    for (const extraction of extractions) {
      if (extraction.field === "userContext") {
        const ctx = extraction.value as { key: string; detail: string };
        yield { type: "user_context", key: ctx.key, value: ctx.detail };
        // Merge into user context
        const mergedContext = { ...userContext, [ctx.key]: ctx.detail };
        await db
          .from("users")
          .update({ context: mergedContext })
          .eq("id", session.userId);
      } else if (extraction.field === "phase") {
        yield { type: "phase_change", phase: extraction.value as string };
      } else if (extraction.field === "systemPrompt") {
        updatedExtractedData.systemPrompt = extraction.value;
      } else {
        updatedExtractedData[extraction.field] = extraction.value;
        cardUpdate[extraction.field] = extraction.value;
        yield { type: "extraction", field: extraction.field, value: extraction.value };
      }
    }

    // Emit card update if any fields changed
    if (Object.keys(cardUpdate).length > 0) {
      yield { type: "card_update", data: cardUpdate };
    }

    // Update session with new history and extracted data
    const updatedHistory = [
      ...history,
      { role: "assistant" as const, content: cleanText },
    ];

    await db
      .from("interview_sessions")
      .update({
        conversation_history: updatedHistory,
        extracted_data: updatedExtractedData,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    yield { type: "done" };
  }

  async function finalizeInterview(
    sessionId: string,
  ): Promise<{ agent: Agent }> {
    const session = await getInterviewSession(sessionId);
    if (!session) throw new Error("Interview session not found");
    if (session.status !== "active") throw new Error("Interview session is not active");

    const extracted = session.extractedData as Record<string, string>;

    // Validate required fields
    const name = extracted.name;
    const archetype = extracted.archetype;
    const systemPrompt = extracted.systemPrompt;

    if (!name || !archetype || !systemPrompt) {
      throw new Error(
        `Interview incomplete. Missing: ${[
          !name && "name",
          !archetype && "archetype",
          !systemPrompt && "systemPrompt",
        ].filter(Boolean).join(", ")}`,
      );
    }

    // Count existing agents for sort_order
    const { data: existingAgents } = await db
      .from("agents")
      .select("id")
      .eq("team_id", session.teamId);

    const sortOrder = existingAgents?.length ?? 0;

    // Insert the new agent
    const { data: agentRow, error } = await db
      .from("agents")
      .insert({
        team_id: session.teamId,
        name,
        role: extracted.archetype ? capitalizeFirst(extracted.archetype) : "Specialist",
        system_prompt: systemPrompt,
        model: INTERVIEW_MODEL,
        sort_order: sortOrder,
        archetype,
        avatar_emoji: extracted.avatarEmoji ?? null,
        personality_summary: extracted.personalitySummary ?? null,
        domain: extracted.domain ?? null,
        interview_origin: "interview",
      })
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, interview_origin, parent_agent_id, created_at, updated_at")
      .single();

    if (error || !agentRow) {
      throw new Error(`Failed to create agent: ${error?.message}`);
    }

    // Update session as completed
    await db
      .from("interview_sessions")
      .update({
        status: "completed",
        resulting_agent_id: agentRow.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    const agent = mapAgentRow(agentRow);
    return { agent };
  }

  async function abandonInterview(sessionId: string): Promise<void> {
    await db
      .from("interview_sessions")
      .update({
        status: "abandoned",
        updated_at: new Date().toISOString(),
      })
      .eq("id", sessionId);
  }

  // ── Agent CRUD ──────────────────────────────────────────────────

  async function getAgent(agentId: string): Promise<Agent | null> {
    const { data, error } = await db
      .from("agents")
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, interview_origin, parent_agent_id, created_at, updated_at")
      .eq("id", agentId)
      .single();

    if (error || !data) return null;
    return mapAgentRow(data);
  }

  async function updateAgent(
    agentId: string,
    fields: Partial<Pick<Agent, "name" | "role" | "systemPrompt" | "archetype" | "avatarEmoji" | "personalitySummary" | "domain">>,
  ): Promise<Agent> {
    const dbFields: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (fields.name !== undefined) dbFields.name = fields.name;
    if (fields.role !== undefined) dbFields.role = fields.role;
    if (fields.systemPrompt !== undefined) dbFields.system_prompt = fields.systemPrompt;
    if (fields.archetype !== undefined) dbFields.archetype = fields.archetype;
    if (fields.avatarEmoji !== undefined) dbFields.avatar_emoji = fields.avatarEmoji;
    if (fields.personalitySummary !== undefined) dbFields.personality_summary = fields.personalitySummary;
    if (fields.domain !== undefined) dbFields.domain = fields.domain;

    const { data, error } = await db
      .from("agents")
      .update(dbFields)
      .eq("id", agentId)
      .select("id, team_id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, interview_origin, parent_agent_id, created_at, updated_at")
      .single();

    if (error || !data) throw new Error(`Failed to update agent: ${error?.message}`);
    return mapAgentRow(data);
  }

  async function deleteAgent(agentId: string): Promise<void> {
    await db.from("agents").delete().eq("id", agentId);
  }

  return {
    startInterview,
    sendInterviewMessage,
    finalizeInterview,
    abandonInterview,
    getInterviewSession,
    getAgent,
    updateAgent,
    deleteAgent,
  };
}

// ── Helpers ──────────────────────────────────────────────────────

function mapAgentRow(row: Record<string, unknown>): Agent {
  return {
    id: row.id as string,
    teamId: row.team_id as string,
    name: row.name as string,
    role: row.role as string,
    systemPrompt: row.system_prompt as string,
    model: row.model as string,
    sortOrder: row.sort_order as number,
    archetype: (row.archetype as string) ?? null,
    avatarEmoji: (row.avatar_emoji as string) ?? null,
    personalitySummary: (row.personality_summary as string) ?? null,
    domain: (row.domain as string) ?? null,
    interviewOrigin: (row.interview_origin as string) ?? "template",
    parentAgentId: (row.parent_agent_id as string) ?? null,
    createdAt: new Date(row.created_at as string),
    updatedAt: new Date(row.updated_at as string),
  };
}

function capitalizeFirst(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
```

- [ ] **Step 3: Commit**

```bash
git add src/lib/agent-management/index.ts src/lib/agent-management/__tests__/helpers.ts
git commit -m "feat: agent-management module — interview flow + agent CRUD"
```

---

## Task 10: Wire Module into Composition Root

**Files:**
- Modify: `src/lib/modules.ts`

- [ ] **Step 1: Add agent-management to composition root**

In `src/lib/modules.ts`, add the import and create the module:

```typescript
import { createAgentExecutionModule } from "./agent-execution";
import { createDb } from "./db";
import { createUserModule } from "./user";
import { createTeamModule } from "./team";
import { createConversationModule } from "./conversation";
import { createAgentManagementModule } from "./agent-management";
import { createOrchestrator } from "./orchestrator";
import { directAnswerPrompt } from "./templates/content-team";
import type { TeamTemplate } from "./shared-types/team";
import type { ConversationModule } from "./conversation/types";

const db = createDb();
const agentExecution = createAgentExecutionModule();
const userModule = createUserModule(db);
const teamModule = createTeamModule(db);
const conversationModule = createConversationModule(db);
const agentManagementModule = createAgentManagementModule(db);

/**
 * Create an orchestrator for a specific team.
 * Called per-request since teams differ per user (and will differ more in Phase 6).
 */
function createOrchestratorForTeam(team: TeamTemplate, conversation: ConversationModule) {
  return createOrchestrator({ agentExecution, team, directAnswerPrompt, conversation });
}

export {
  agentExecution,
  userModule,
  teamModule,
  conversationModule,
  agentManagementModule,
  createOrchestratorForTeam,
};
```

- [ ] **Step 2: Run all tests**

Run:
```bash
npx vitest run
```
Expected: All existing tests pass, plus the new extraction tests.

- [ ] **Step 3: Commit**

```bash
git add src/lib/modules.ts
git commit -m "feat: wire agent-management module into composition root"
```

---

## Task 11: Interview API Routes

**Files:**
- Create: `src/app/api/interview/start/route.ts`
- Create: `src/app/api/interview/message/route.ts`
- Create: `src/app/api/interview/[sessionId]/finalize/route.ts`

- [ ] **Step 1: Create start route**

Create `src/app/api/interview/start/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { userModule, teamModule, agentManagementModule } from "@/lib/modules";

const BodySchema = z.object({
  teamId: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const parsed = BodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const user = await userModule.ensureUser(anonymousId);
  const team = await teamModule.ensureDefaultTeam(user.id);
  const teamId = parsed.data.teamId ?? team.id;

  const { sessionId } = await agentManagementModule.startInterview(user.id, teamId);

  return NextResponse.json({ sessionId });
}
```

- [ ] **Step 2: Create message route (SSE streaming)**

Create `src/app/api/interview/message/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { agentManagementModule } from "@/lib/modules";

const BodySchema = z.object({
  sessionId: z.string().uuid(),
  message: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const parsed = BodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { sessionId, message } = parsed.data;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of agentManagementModule.sendInterviewMessage(sessionId, message)) {
          const payload = JSON.stringify(event);
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        }
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : "Unknown error";
        const payload = JSON.stringify({ type: "error", content: errMsg });
        controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
```

- [ ] **Step 3: Create finalize route**

Create `src/app/api/interview/[sessionId]/finalize/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { agentManagementModule } from "@/lib/modules";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const { sessionId } = await params;

  try {
    const { agent } = await agentManagementModule.finalizeInterview(sessionId);
    return NextResponse.json({ agent });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: errMsg }, { status: 400 });
  }
}
```

- [ ] **Step 4: Commit**

```bash
git add src/app/api/interview/
git commit -m "feat: interview API routes — start, message (SSE), finalize"
```

---

## Task 12: ArchetypePicker Component

**Files:**
- Create: `src/components/interview/ArchetypePicker.tsx`

- [ ] **Step 1: Create the archetype picker**

Create `src/components/interview/ArchetypePicker.tsx`:

```tsx
"use client";

import { motion, AnimatePresence } from "framer-motion";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";

interface ArchetypePickerProps {
  selectedArchetype: string | null;
  onSelect: (archetypeId: string) => void;
  visible: boolean;
}

export function ArchetypePicker({
  selectedArchetype,
  onSelect,
  visible,
}: ArchetypePickerProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          className="flex flex-wrap justify-center gap-3 px-6 py-4"
        >
          {Object.values(ARCHETYPES).map((archetype) => {
            const isSelected = selectedArchetype === archetype.id;
            return (
              <button
                key={archetype.id}
                onClick={() => onSelect(archetype.id)}
                className="w-[130px] rounded-xl border-2 bg-white p-4 text-center transition-all duration-150 hover:-translate-y-0.5"
                style={{
                  borderColor: archetype.color,
                  backgroundColor: isSelected ? `${archetype.color}10` : "white",
                  borderWidth: isSelected ? 3 : 2,
                  boxShadow: isSelected
                    ? `0 4px 12px ${archetype.color}30`
                    : "none",
                }}
              >
                <div className="mb-2 text-[28px]">{archetype.emoji}</div>
                <div
                  className="text-sm font-bold"
                  style={{ color: archetype.color }}
                >
                  {archetype.name}
                </div>
                <div className="mt-1 text-[11px] text-[var(--color-text-secondary)]">
                  {archetype.description.split(",")[0]}
                </div>
                {isSelected && (
                  <div
                    className="mt-1.5 text-[10px]"
                    style={{ color: archetype.color }}
                  >
                    ✓ Selected
                  </div>
                )}
              </button>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/interview/ArchetypePicker.tsx
git commit -m "feat: ArchetypePicker component — 6 archetype mini-cards with selection"
```

---

## Task 13: LiveCardPreview Component

**Files:**
- Create: `src/components/interview/LiveCardPreview.tsx`

- [ ] **Step 1: Create the live card preview**

Create `src/components/interview/LiveCardPreview.tsx`:

```tsx
"use client";

import { motion } from "framer-motion";
import { ARCHETYPES } from "@/lib/agent-management/archetypes";

interface CardData {
  name?: string;
  archetype?: string;
  avatarEmoji?: string;
  personalitySummary?: string;
  domain?: string;
}

interface LiveCardPreviewProps {
  data: CardData;
  phase: string;
  finalized: boolean;
}

export function LiveCardPreview({
  data,
  phase,
  finalized,
}: LiveCardPreviewProps) {
  const archetype = data.archetype ? ARCHETYPES[data.archetype] : null;
  const color = archetype?.color ?? "#D4CBC0";
  const emoji = data.avatarEmoji ?? archetype?.emoji ?? "?";

  const phases = ["purpose", "identity", "personality", "confirm"];
  const currentPhaseIndex = phases.indexOf(phase);

  return (
    <div className="flex flex-col items-center justify-center p-8">
      {/* The Trading Card */}
      <motion.div
        className="w-[240px] overflow-hidden rounded-2xl border-2 bg-white"
        style={{ borderColor: color }}
        animate={{
          boxShadow: finalized
            ? `0 8px 32px ${color}40, 0 2px 8px rgba(0,0,0,0.06)`
            : `0 4px 16px ${color}20, 0 2px 8px rgba(0,0,0,0.04)`,
        }}
        transition={{ duration: 0.6, ease: "easeOut" }}
      >
        {/* Card Header */}
        <motion.div
          className="relative px-5 py-6 text-center"
          animate={{ backgroundColor: color }}
          transition={{ duration: 0.4, ease: "easeOut" }}
        >
          <motion.div
            className="mb-2 text-[40px]"
            key={emoji}
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
          >
            {emoji}
          </motion.div>
          <motion.div
            className="font-[family-name:var(--font-display)] text-xl font-bold text-white"
            initial={{ opacity: 0 }}
            animate={{ opacity: data.name ? 1 : 0.4 }}
            transition={{ duration: 0.3 }}
          >
            {data.name ?? "..."}
          </motion.div>
          {archetype && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.1 }}
              className="mt-1 text-[11px] uppercase tracking-widest text-white/80"
            >
              {archetype.name}
            </motion.div>
          )}
        </motion.div>

        {/* Card Body */}
        <div className="p-5">
          <div className="mb-1 text-[12px] uppercase tracking-wide text-[var(--color-text-secondary)]">
            Domain
          </div>
          <motion.div
            className="mb-4 text-[13px] text-[var(--color-text-primary)]"
            animate={{ opacity: data.domain ? 1 : 0.4 }}
          >
            {data.domain ?? "Awaiting your input..."}
          </motion.div>

          <div className="mb-1 text-[12px] uppercase tracking-wide text-[var(--color-text-secondary)]">
            Personality
          </div>
          <motion.div
            className="text-[13px]"
            animate={{
              opacity: data.personalitySummary ? 1 : 0.4,
              color: data.personalitySummary
                ? "var(--color-text-primary)"
                : "var(--color-text-secondary)",
            }}
            style={{ fontStyle: data.personalitySummary ? "normal" : "italic" }}
          >
            {data.personalitySummary ?? "Awaiting your input..."}
          </motion.div>
        </div>

        {/* Card Footer */}
        <div className="flex items-center justify-between border-t border-[var(--color-border-subtle)] px-5 py-3">
          <div className="text-[11px] text-[var(--color-text-secondary)]">
            Lvl 1
          </div>
          <div className="text-[11px] text-[var(--color-text-secondary)]">
            New
          </div>
        </div>
      </motion.div>

      {/* Phase Progress Dots */}
      <div className="mt-6 flex items-center gap-2">
        {phases.map((p, i) => (
          <motion.div
            key={p}
            className="h-2 w-2 rounded-full"
            animate={{
              backgroundColor:
                i <= currentPhaseIndex ? color : "var(--color-border-subtle)",
            }}
            transition={{ duration: 0.3 }}
          />
        ))}
      </div>
      <div className="mt-2 text-[11px] text-[var(--color-text-secondary)]">
        {phase === "purpose" && "Tell me what you need..."}
        {phase === "identity" && "Choosing identity..."}
        {phase === "personality" && "Defining personality..."}
        {phase === "confirm" && "Review & confirm"}
        {phase === "deep" && "Fine-tuning..."}
        {phase === "finalizing" && "Creating your teammate..."}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/interview/LiveCardPreview.tsx
git commit -m "feat: LiveCardPreview component — progressive card fill with Framer Motion"
```

---

## Task 14: InterviewChat Component

**Files:**
- Create: `src/components/interview/InterviewChat.tsx`

- [ ] **Step 1: Create the interview chat panel**

Create `src/components/interview/InterviewChat.tsx`:

```tsx
"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import type { InterviewEvent, CardUpdateData } from "@/lib/agent-management/types";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
}

interface InterviewChatProps {
  sessionId: string;
  anonymousId: string;
  teamLeadName: string;
  onCardUpdate: (data: Partial<CardUpdateData>) => void;
  onPhaseChange: (phase: string) => void;
  onFinalized: () => void;
  onShowArchetypePicker: () => void;
}

export function InterviewChat({
  sessionId,
  anonymousId,
  teamLeadName,
  onCardUpdate,
  onPhaseChange,
  onFinalized,
  onShowArchetypePicker,
}: InterviewChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  // Send initial greeting when session starts
  useEffect(() => {
    if (!hasStarted && sessionId) {
      setHasStarted(true);
      sendMessage("Hello, I'd like to create a new teammate.");
    }
  }, [sessionId, hasStarted]);

  async function sendMessage(text: string) {
    const userMsg: Message = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
    };

    // Don't show the automatic greeting in the UI
    if (text !== "Hello, I'd like to create a new teammate.") {
      setMessages((prev) => [...prev, userMsg]);
    }

    setIsLoading(true);
    setInput("");

    try {
      const response = await fetch("/api/interview/message", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Anonymous-Id": anonymousId,
        },
        body: JSON.stringify({ sessionId, message: text }),
      });

      if (!response.ok || !response.body) {
        throw new Error("Failed to send interview message");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      // Create assistant message placeholder
      const assistantId = `assistant-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        { id: assistantId, role: "assistant", content: "" },
      ]);

      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const jsonStr = line.slice(6).trim();
          if (!jsonStr) continue;

          let event: InterviewEvent;
          try {
            event = JSON.parse(jsonStr) as InterviewEvent;
          } catch {
            continue;
          }

          switch (event.type) {
            case "text":
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: m.content + event.content }
                    : m,
                ),
              );
              break;

            case "card_update":
              onCardUpdate(event.data);
              break;

            case "phase_change":
              onPhaseChange(event.phase);
              break;

            case "extraction":
              if (event.field === "archetype") {
                onShowArchetypePicker();
              }
              break;

            case "finalized":
              onFinalized();
              break;

            case "error":
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: `Error: ${event.content}` }
                    : m,
                ),
              );
              break;
          }
        }
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : "Something went wrong";
      setMessages((prev) => [
        ...prev,
        { id: `error-${Date.now()}`, role: "assistant", content: `Error: ${errMsg}` },
      ]);
    } finally {
      setIsLoading(false);
    }
  }

  function handleSubmit() {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    sendMessage(trimmed);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-6">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`mb-5 flex ${msg.role === "user" ? "justify-end" : "gap-3"}`}
          >
            {msg.role === "assistant" && (
              <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-primary)] text-sm text-white">
                🌿
              </div>
            )}
            <div>
              {msg.role === "assistant" && (
                <div className="mb-1 text-xs font-semibold text-[var(--color-text-secondary)]">
                  {teamLeadName}
                </div>
              )}
              <div
                className={`max-w-[420px] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-[var(--color-accent-primary)] text-[var(--color-bg-primary)]"
                    : "bg-[var(--color-bg-surface)] text-[var(--color-text-primary)]"
                }`}
                dangerouslySetInnerHTML={{
                  __html: msg.content.replace(/\n/g, "<br>"),
                }}
              />
            </div>
          </div>
        ))}
        {isLoading && messages[messages.length - 1]?.role !== "assistant" && (
          <div className="mb-5 flex gap-3">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-primary)] text-sm text-white">
              🌿
            </div>
            <div className="rounded-xl bg-[var(--color-bg-surface)] px-4 py-3 text-sm text-[var(--color-text-secondary)]">
              <span className="animate-pulse">Thinking...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="border-t border-[var(--color-border-subtle)] px-6 py-4">
        <div className="flex gap-2">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type your answer..."
            disabled={isLoading}
            rows={1}
            className="flex-1 resize-none rounded-xl border border-[var(--color-border-subtle)] bg-white px-4 py-3 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-accent-primary)] focus:outline-none disabled:opacity-50"
            style={{ maxHeight: "120px" }}
            onInput={(e) => {
              const target = e.target as HTMLTextAreaElement;
              target.style.height = "auto";
              target.style.height = `${Math.min(target.scrollHeight, 120)}px`;
            }}
          />
          <button
            onClick={handleSubmit}
            disabled={isLoading || !input.trim()}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-accent-primary)] text-white transition-opacity disabled:opacity-50"
          >
            →
          </button>
        </div>
        <div className="mt-2 text-[11px] text-[var(--color-text-secondary)]">
          Press Enter to send · Shift+Enter for new line
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/interview/InterviewChat.tsx
git commit -m "feat: InterviewChat component — SSE streaming, extraction events, card updates"
```

---

## Task 15: Interview Page

**Files:**
- Create: `src/app/interview/page.tsx`

- [ ] **Step 1: Create the interview page**

Create `src/app/interview/page.tsx`:

```tsx
"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAnonymousId } from "@/hooks/useAnonymousId";
import { InterviewChat } from "@/components/interview/InterviewChat";
import { LiveCardPreview } from "@/components/interview/LiveCardPreview";
import { ArchetypePicker } from "@/components/interview/ArchetypePicker";
import type { CardUpdateData } from "@/lib/agent-management/types";

export default function InterviewPage() {
  const anonymousId = useAnonymousId();
  const router = useRouter();

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [cardData, setCardData] = useState<Partial<CardUpdateData>>({});
  const [phase, setPhase] = useState("purpose");
  const [showArchetypePicker, setShowArchetypePicker] = useState(false);
  const [finalized, setFinalized] = useState(false);

  // Start interview session on mount
  const startSession = useCallback(async () => {
    if (isStarting || sessionId || !anonymousId) return;
    setIsStarting(true);
    try {
      const res = await fetch("/api/interview/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Anonymous-Id": anonymousId,
        },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data.sessionId) {
        setSessionId(data.sessionId);
      }
    } catch (error) {
      console.error("Failed to start interview:", error);
    } finally {
      setIsStarting(false);
    }
  }, [anonymousId, isStarting, sessionId]);

  // Auto-start on mount
  useState(() => {
    if (anonymousId && !sessionId && !isStarting) {
      startSession();
    }
  });

  const handleCardUpdate = useCallback((data: Partial<CardUpdateData>) => {
    setCardData((prev) => ({ ...prev, ...data }));
  }, []);

  const handlePhaseChange = useCallback((newPhase: string) => {
    setPhase(newPhase);
  }, []);

  const handleArchetypeSelect = useCallback((archetypeId: string) => {
    setCardData((prev) => ({ ...prev, archetype: archetypeId }));
    setShowArchetypePicker(false);
  }, []);

  const handleFinalized = useCallback(async () => {
    if (!sessionId) return;
    setFinalized(true);

    try {
      await fetch(`/api/interview/${sessionId}/finalize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Anonymous-Id": anonymousId,
        },
      });
    } catch (error) {
      console.error("Failed to finalize:", error);
    }

    // Navigate back to chat after a brief delay to show the card animation
    setTimeout(() => {
      router.push("/chat");
    }, 2000);
  }, [sessionId, anonymousId, router]);

  if (!anonymousId) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--color-bg-primary)]">
        <div className="text-[var(--color-text-secondary)]">Loading...</div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-[var(--color-bg-primary)]">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-[var(--color-border-subtle)] bg-[var(--color-accent-primary)] px-6 py-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push("/chat")}
            className="text-sm text-white/70 transition-opacity hover:text-white"
          >
            ← Back to Team
          </button>
          <span className="font-[family-name:var(--font-display)] text-lg font-bold text-white">
            Add Teammate
          </span>
        </div>
      </header>

      {/* Split Panel */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Interview Chat (60%) */}
        <div className="flex w-[60%] flex-col border-r border-[var(--color-border-subtle)]">
          {sessionId ? (
            <InterviewChat
              sessionId={sessionId}
              anonymousId={anonymousId}
              teamLeadName="Trellis"
              onCardUpdate={handleCardUpdate}
              onPhaseChange={handlePhaseChange}
              onFinalized={handleFinalized}
              onShowArchetypePicker={() => setShowArchetypePicker(true)}
            />
          ) : (
            <div className="flex flex-1 items-center justify-center">
              <div className="text-[var(--color-text-secondary)]">
                {isStarting ? "Starting interview..." : "Preparing..."}
              </div>
            </div>
          )}
        </div>

        {/* Right: Live Card Preview (40%) */}
        <div className="flex w-[40%] flex-col bg-[var(--color-bg-elevated)]">
          <LiveCardPreview
            data={cardData}
            phase={phase}
            finalized={finalized}
          />
        </div>
      </div>

      {/* Archetype Picker Overlay */}
      <div className="border-t border-[var(--color-border-subtle)] bg-[var(--color-bg-primary)]">
        <ArchetypePicker
          selectedArchetype={cardData.archetype ?? null}
          onSelect={handleArchetypeSelect}
          visible={showArchetypePicker}
        />
        {!showArchetypePicker && sessionId && (
          <div className="px-6 pb-2 text-center">
            <button
              onClick={() => setShowArchetypePicker(true)}
              className="text-[11px] text-[var(--color-text-secondary)] underline decoration-dotted transition-colors hover:text-[var(--color-accent-primary)]"
            >
              See all archetype options
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/app/interview/page.tsx
git commit -m "feat: interview page — split panel layout with chat, card preview, archetype picker"
```

---

## Task 16: Add Teammate Button to Chat Page

**Files:**
- Modify: `src/app/chat/page.tsx`

- [ ] **Step 1: Add "Add Teammate" button to chat header**

In `src/app/chat/page.tsx`, add a Link import and the button in the header area, next to the ConversationSwitcher. Add this import at the top:

```typescript
import Link from "next/link";
```

Add the button in the header, after the ConversationSwitcher component:

```tsx
<Link
  href="/interview"
  className="rounded-lg bg-[var(--color-accent-primary)] px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
>
  + Add Teammate
</Link>
```

- [ ] **Step 2: Verify the dev server runs**

Run:
```bash
npm run dev
```

Open http://localhost:3000/chat and verify the "Add Teammate" button appears in the header. Click it and verify it navigates to /interview.

- [ ] **Step 3: Commit**

```bash
git add src/app/chat/page.tsx
git commit -m "feat: add 'Add Teammate' button to chat header, links to /interview"
```

---

## Task 17: Integration Test — Interview Flow

**Files:**
- Create: `src/lib/agent-management/__tests__/interview.test.ts`

- [ ] **Step 1: Write interview flow tests**

Create `src/lib/agent-management/__tests__/interview.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { ARCHETYPES, ARCHETYPE_IDS, getArchetype } from "../archetypes";

describe("archetypes", () => {
  it("has exactly 6 archetypes", () => {
    expect(ARCHETYPE_IDS).toHaveLength(6);
  });

  it("each archetype has required fields", () => {
    for (const id of ARCHETYPE_IDS) {
      const arch = ARCHETYPES[id];
      expect(arch.id).toBe(id);
      expect(arch.name).toBeTruthy();
      expect(arch.description).toBeTruthy();
      expect(arch.workPattern).toBeTruthy();
      expect(arch.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(arch.emoji).toBeTruthy();
    }
  });

  it("getArchetype returns correct archetype", () => {
    const analyst = getArchetype("analyst");
    expect(analyst?.name).toBe("Analyst");
    expect(analyst?.color).toBe("#7C5CBF");
  });

  it("getArchetype returns undefined for unknown id", () => {
    expect(getArchetype("nonexistent")).toBeUndefined();
  });
});

describe("interview meta-prompt", () => {
  it("builds prompt with team context", async () => {
    const { buildInterviewSystemPrompt } = await import("../interview-prompt");

    const prompt = buildInterviewSystemPrompt({
      teamLeadName: "Riley",
      existingAgents: [
        { name: "Riley", role: "Researcher", archetype: "researcher" },
        { name: "Morgan", role: "Writer", archetype: "writer" },
      ],
      userContext: { industry: "consulting" },
    });

    expect(prompt).toContain("You are Riley");
    expect(prompt).toContain("Riley (Researcher, researcher)");
    expect(prompt).toContain("Morgan (Writer, writer)");
    expect(prompt).toContain("industry: consulting");
    expect(prompt).toContain("Researcher");
    expect(prompt).toContain("Writer");
    expect(prompt).toContain("Analyst");
    expect(prompt).toContain("Strategist");
    expect(prompt).toContain("Engineer");
    expect(prompt).toContain("Reviewer");
    expect(prompt).toContain("[EXTRACT:");
  });

  it("builds prompt without existing team", async () => {
    const { buildInterviewSystemPrompt } = await import("../interview-prompt");

    const prompt = buildInterviewSystemPrompt({
      teamLeadName: "Trellis",
      existingAgents: [],
      userContext: {},
    });

    expect(prompt).toContain("No agents yet");
    expect(prompt).not.toContain("You already know this about the user");
  });
});
```

- [ ] **Step 2: Run all tests**

Run:
```bash
npx vitest run
```
Expected: All tests pass — the existing 31 tests plus the new extraction tests (5), archetype tests (4), and meta-prompt tests (2). Total should be ~42 tests.

- [ ] **Step 3: Commit**

```bash
git add src/lib/agent-management/__tests__/interview.test.ts
git commit -m "test: interview flow tests — archetypes, meta-prompt generation"
```

---

## Task 18: End-to-End Smoke Test

This is a manual verification task — run the full flow to make sure everything works together.

- [ ] **Step 1: Start the dev server**

Run:
```bash
npm run dev
```

- [ ] **Step 2: Test the full interview flow**

1. Open http://localhost:3000/chat
2. Verify the "Add Teammate" button appears in the header
3. Click it — should navigate to /interview
4. The interview page should load with:
   - Split panel layout (chat left, card preview right)
   - The team lead should send an opening message asking what you need
5. Type a response like "I need someone to analyze my sales data and find trends"
6. The team lead should:
   - Suggest an archetype (probably Analyst)
   - Suggest a name
   - The card preview on the right should start filling in
7. Continue the conversation through identity and personality phases
8. When you confirm, the agent should be finalized
9. Navigate back to /chat and verify the new agent appears in team interactions

- [ ] **Step 3: Verify database state**

Check in Supabase dashboard:
- `interview_sessions` table should have a row with status "completed"
- `agents` table should have the new agent with archetype, emoji, personality_summary fields populated
- `users` table should have context populated if user context was extracted

- [ ] **Step 4: Run full test suite one final time**

Run:
```bash
npx vitest run
```
Expected: All tests pass.

- [ ] **Step 5: Final commit**

```bash
git add -A
git commit -m "feat: Phase 6 — interview engine complete with conversational agent creation"
```

---

## Summary

| Task | What it delivers | Tests |
|------|-----------------|-------|
| 1 | framer-motion dependency | — |
| 2 | Database schema extensions + backfill | SQL verification |
| 3 | Extended AgentTemplate + design tokens | Existing tests pass |
| 4 | Team module maps new columns | Existing tests pass |
| 5 | Archetype definitions | — |
| 6 | Extraction parser (TDD) | 5 unit tests |
| 7 | Agent management types | — |
| 8 | Interview meta-prompt | — |
| 9 | Agent management module | — |
| 10 | Composition root wiring | All tests pass |
| 11 | API routes (start, message, finalize) | — |
| 12 | ArchetypePicker component | — |
| 13 | LiveCardPreview component | — |
| 14 | InterviewChat component | — |
| 15 | Interview page (split panel) | — |
| 16 | "Add Teammate" button on chat | — |
| 17 | Integration tests | ~11 new tests |
| 18 | End-to-end smoke test | Manual verification |
