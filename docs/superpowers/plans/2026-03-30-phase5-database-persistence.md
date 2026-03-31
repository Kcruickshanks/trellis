# Phase 5: Database + Persistence — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Supabase PostgreSQL via Drizzle ORM so that teams, agents, conversations, and messages persist across sessions. Fix the follow-up routing bug. Add collapsible agent bubbles and a minimal conversation switcher.

**Architecture:** Three new Layer 2 modules (user, team, conversation) follow the existing factory pattern — each exports `createXModule(db)` returning a typed interface. The orchestrator (Layer 1) gains a `conversation` dependency for loading/saving messages. The composition root wires everything. API routes remain thin adapters. Frontend gains anonymous user identity, conversation management, and collapsible bubbles.

**Tech Stack:** Drizzle ORM, postgres.js driver, Supabase PostgreSQL, Vitest

---

## File Structure

### New Files
```
drizzle.config.ts                          — Drizzle Kit configuration
.env.local                                 — Database + API credentials (gitignored)
src/lib/shared-types/team.ts               — TeamTemplate + AgentTemplate (moved from orchestrator)
src/lib/db/schema.ts                       — Drizzle schema (5 tables)
src/lib/db/index.ts                        — createDb() factory
src/lib/user/types.ts                      — UserModule interface
src/lib/user/index.ts                      — createUserModule(db) factory
src/lib/team/types.ts                      — TeamModule interface
src/lib/team/index.ts                      — createTeamModule(db) factory
src/lib/team/seed.ts                       — Content Team seed data
src/lib/conversation/types.ts              — ConversationModule interface
src/lib/conversation/index.ts              — createConversationModule(db) factory
src/hooks/useAnonymousId.ts                — Browser-generated anonymous ID
src/app/api/conversations/route.ts         — GET (list) + POST (create) conversations
src/app/api/conversations/[id]/messages/route.ts — GET messages for a conversation
src/components/chat/ConversationSwitcher.tsx — Dropdown conversation picker + New Chat button
```

### Modified Files
```
package.json                               — Add drizzle-orm, postgres, drizzle-kit
.gitignore                                 — Add drizzle/ migration directory
src/lib/orchestrator/types.ts              — Remove TeamTemplate/AgentTemplate (now in shared-types), add conversation dep
src/lib/orchestrator/index.ts              — Load history from DB, save messages, track last_agent_id
src/lib/orchestrator/router.ts             — Accept lastAgentId for follow-up routing fix
src/lib/agent-execution/types.ts           — Broaden AgentConfig.model to string
src/lib/templates/content-team.ts          — Import from shared-types
src/lib/modules.ts                         — Wire db, user, team, conversation modules
src/app/api/chat/route.ts                  — Accept conversationId, handle user/team setup
src/app/chat/page.tsx                      — Add ConversationSwitcher to header
src/components/chat/ChatPanel.tsx           — Load from DB, collapsible bubbles, conversation prop
src/lib/orchestrator/__tests__/helpers.ts  — Add mock conversation module
src/lib/orchestrator/__tests__/orchestrator.test.ts — Update for new handleMessage signature
```

---

## Design Decisions

**Anonymous user identity:** Browser generates a UUID stored in localStorage. Sent as `X-Anonymous-Id` header on every API call. Server creates a user row on first contact. Future auth migration will link anonymous IDs to real accounts.

**Per-user team seeding:** Each anonymous user gets their own copy of the Content Team (seeded on first interaction). This means custom agents in Phase 6 belong cleanly to one user. The seed is lazy — no async startup needed.

**Orchestrator per-request:** The orchestrator is created per-request with the user's team and conversation module. Construction is cheap (string concat for router prompt, no DB/LLM calls). This prepares for Phase 6 where teams differ per user.

**Message persistence:** Only `user` and `assistant` messages are saved. Status messages ("Riley is researching...") are ephemeral — they look strange when reloading a past conversation.

**Conversation titles:** First user message truncated to 50 chars. Flagged for LLM-generated titles in a future phase.

**Follow-up routing fix:** The conversation table tracks `last_agent_id`. The router receives this as context so follow-ups like "make it shorter" route back to the agent that just responded.

**Collapsible bubbles:** Agent output messages can be collapsed to a single line showing agent name + role. User messages and the final agent response stay expanded. Collapse state is local (not persisted).

---

### Task 1: Install dependencies and configure build tools

**Files:**
- Modify: `package.json`
- Create: `drizzle.config.ts`
- Create: `.env.local`
- Modify: `.gitignore`

- [ ] **Step 1: Install runtime dependencies**

```bash
npm install drizzle-orm postgres
```

- [ ] **Step 2: Install dev dependencies**

```bash
npm install -D drizzle-kit
```

- [ ] **Step 3: Create Drizzle Kit configuration**

Create `drizzle.config.ts`:

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
```

- [ ] **Step 4: Create `.env.local`**

Create `.env.local` (already gitignored by `.env*.local` pattern):

```
# Supabase PostgreSQL — get connection string from Supabase Dashboard > Settings > Database
DATABASE_URL=postgresql://postgres:[YOUR-PASSWORD]@db.mdvqeixcgaqwejemvlqm.supabase.co:5432/postgres

# Anthropic API key (already set if Phase 3+ is working)
ANTHROPIC_API_KEY=your-key-here
```

**Important:** Kyle must replace `[YOUR-PASSWORD]` with his actual Supabase database password before proceeding.

- [ ] **Step 5: Add drizzle output to `.gitignore`**

Append to `.gitignore`:

```
# drizzle
/drizzle
```

- [ ] **Step 6: Verify installation**

Run: `npx drizzle-kit --version`
Expected: Version number printed (e.g., `0.30.x`)

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json drizzle.config.ts .gitignore
git commit -m "chore: add Drizzle ORM, postgres.js, and drizzle-kit"
```

Note: `.env.local` is gitignored — do NOT commit it.

---

### Task 2: Shared types and database schema

**Files:**
- Create: `src/lib/shared-types/team.ts`
- Modify: `src/lib/orchestrator/types.ts`
- Modify: `src/lib/orchestrator/prompt-assembler.ts`
- Modify: `src/lib/templates/content-team.ts`
- Modify: `src/lib/orchestrator/router.ts`
- Modify: `src/lib/orchestrator/index.ts`
- Create: `src/lib/db/schema.ts`

- [ ] **Step 1: Create shared team types**

Create `src/lib/shared-types/team.ts`:

```ts
/** Configuration for an agent in a team */
export interface AgentTemplate {
  id: string;
  name: string;
  role: string;
  systemPrompt: string;
  model: string;
}

/** A team of agents with a defined execution order */
export interface TeamTemplate {
  id: string;
  name: string;
  description: string;
  agents: AgentTemplate[];
}
```

Note: `model` is now `string` instead of a union. The Anthropic SDK accepts any model string, and DB-loaded agents may have arbitrary model values.

- [ ] **Step 2: Update orchestrator types to re-export from shared-types**

In `src/lib/orchestrator/types.ts`, replace the `AgentTemplate` and `TeamTemplate` definitions with re-exports:

Remove:
```ts
/** Configuration for an agent in a team template */
export interface AgentTemplate {
  id: string;
  name: string;
  role: string;
  systemPrompt: string;
  model: "claude-sonnet-4-20250514" | "claude-haiku-4-5-20251001";
}

/** A team of agents with a defined execution order */
export interface TeamTemplate {
  id: string;
  name: string;
  description: string;
  agents: AgentTemplate[];
}
```

Replace with:
```ts
export type { AgentTemplate, TeamTemplate } from "../shared-types/team";
```

- [ ] **Step 3: Update content-team.ts import**

In `src/lib/templates/content-team.ts`, change:

```ts
import type { AgentTemplate, TeamTemplate } from "../orchestrator/types";
```

To:

```ts
import type { AgentTemplate, TeamTemplate } from "../shared-types/team";
```

- [ ] **Step 4: Broaden AgentConfig.model to string**

In `src/lib/agent-execution/types.ts`, the `AgentConfig` interface has a union type for `model`. Since DB-loaded agents may have any model string, broaden it:

Replace:
```ts
  model?: "claude-sonnet-4-20250514" | "claude-haiku-4-5-20251001";
```

With:
```ts
  model?: string;
```

- [ ] **Step 5: Run tests to verify refactor**

Run: `npx vitest run`
Expected: All 24 tests pass. The shared-types refactor is purely a move — no behavior changes.

- [ ] **Step 6: Create database schema**

Create `src/lib/db/schema.ts`:

```ts
import { pgTable, uuid, text, timestamp, integer, index } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  anonymousId: text("anonymous_id").unique().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const teams = pgTable("teams", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  name: text("name").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const agents = pgTable("agents", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id")
    .notNull()
    .references(() => teams.id),
  name: text("name").notNull(),
  role: text("role").notNull(),
  systemPrompt: text("system_prompt").notNull(),
  model: text("model").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id),
    title: text("title"),
    lastAgentId: uuid("last_agent_id").references(() => agents.id),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("conversations_user_idx").on(table.userId)],
);

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id),
    agentId: uuid("agent_id").references(() => agents.id),
    role: text("role").notNull(), // 'user' | 'assistant'
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("messages_conversation_created_idx").on(table.conversationId, table.createdAt)],
);
```

- [ ] **Step 7: Verify schema compiles**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 8: Commit**

```bash
git add src/lib/shared-types/ src/lib/db/schema.ts src/lib/orchestrator/types.ts src/lib/agent-execution/types.ts src/lib/templates/content-team.ts
git commit -m "feat: add shared types and Drizzle database schema (5 tables)"
```

---

### Task 3: Database connection module

**Files:**
- Create: `src/lib/db/index.ts`

- [ ] **Step 1: Create the database connection factory**

Create `src/lib/db/index.ts`:

```ts
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export function createDb() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Add it to .env.local with your Supabase connection string.",
    );
  }

  const client = postgres(connectionString, {
    max: 1, // Serverless: one connection per invocation
    idle_timeout: 20,
  });

  return drizzle(client, { schema });
}

export type Database = ReturnType<typeof createDb>;
```

- [ ] **Step 2: Verify it compiles**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/db/index.ts
git commit -m "feat: add database connection module with postgres.js driver"
```

---

### Task 4: User module

**Files:**
- Create: `src/lib/user/types.ts`
- Create: `src/lib/user/index.ts`
- Test: `src/lib/user/__tests__/user.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/user/__tests__/user.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createUserModule } from "../index";

function createMockDb() {
  const mockResult = [{ id: "user-uuid-1", anonymousId: "anon-123", createdAt: new Date() }];
  const mockInsert = vi.fn().mockReturnValue({
    values: vi.fn().mockReturnValue({
      onConflictDoNothing: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue(mockResult),
      }),
    }),
  });
  const mockSelect = vi.fn().mockReturnValue({
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockResolvedValue(mockResult),
    }),
  });
  return { insert: mockInsert, select: mockSelect } as unknown as Parameters<typeof createUserModule>[0];
}

describe("user module", () => {
  let db: ReturnType<typeof createMockDb>;

  beforeEach(() => {
    db = createMockDb();
  });

  it("ensureUser returns a user id", async () => {
    const userModule = createUserModule(db);
    const result = await userModule.ensureUser("anon-123");
    expect(result).toHaveProperty("id");
    expect(typeof result.id).toBe("string");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/user`
Expected: FAIL — `createUserModule` does not exist.

- [ ] **Step 3: Create user module types**

Create `src/lib/user/types.ts`:

```ts
export interface UserModule {
  /** Get or create a user by anonymous browser ID. Returns the user's DB id. */
  ensureUser(anonymousId: string): Promise<{ id: string }>;
}
```

- [ ] **Step 4: Implement user module**

Create `src/lib/user/index.ts`:

```ts
import { eq } from "drizzle-orm";
import { users } from "../db/schema";
import type { Database } from "../db";
import type { UserModule } from "./types";

export function createUserModule(db: Database): UserModule {
  async function ensureUser(anonymousId: string): Promise<{ id: string }> {
    // Try to find existing user
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.anonymousId, anonymousId));

    if (existing.length > 0) {
      return { id: existing[0].id };
    }

    // Create new user
    const inserted = await db
      .insert(users)
      .values({ anonymousId })
      .returning({ id: users.id });

    return { id: inserted[0].id };
  }

  return { ensureUser };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/lib/user`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/lib/user/
git commit -m "feat: add user module with ensureUser for anonymous identity"
```

---

### Task 5: Team module with seeding

**Files:**
- Create: `src/lib/team/types.ts`
- Create: `src/lib/team/seed.ts`
- Create: `src/lib/team/index.ts`
- Test: `src/lib/team/__tests__/team.test.ts`

- [ ] **Step 1: Create team module types**

Create `src/lib/team/types.ts`:

```ts
import type { TeamTemplate } from "../shared-types/team";

export interface TeamModule {
  /** Get a team with its agents, formatted as a TeamTemplate for the orchestrator. */
  getTeamWithAgents(teamId: string): Promise<TeamTemplate | null>;

  /**
   * Ensure the default Content Team exists for a user.
   * Creates it if not found. Returns the team as a TeamTemplate.
   */
  ensureDefaultTeam(userId: string): Promise<TeamTemplate>;
}
```

- [ ] **Step 2: Create seed data**

Create `src/lib/team/seed.ts`:

```ts
/**
 * Seed data for the Content Team.
 * This is the source of truth for the default team's content.
 * The templates/content-team.ts file is still used for the directAnswerPrompt.
 */
export const CONTENT_TEAM_SEED = {
  name: "Content Team",
  description: "A team of specialists who research, write, and review content together.",
  agents: [
    {
      name: "Riley",
      role: "Researcher",
      sortOrder: 0,
      model: "claude-sonnet-4-20250514",
      systemPrompt: `You are Riley, a research specialist on a content team. Your job is to gather facts, identify key points, and structure your findings clearly.

When given a request:
1. Break down what needs to be researched
2. Identify the most important facts, angles, and considerations
3. Organize your findings with clear headers and bullet points
4. Flag any assumptions or areas where more information would help

Your output will be passed to a writer who will craft the final response. Focus on being thorough and well-organized — the writer needs clear, structured material to work with.

Formatting:
- Use **markdown** with clear headers (##) and bullet points
- Keep findings organized by topic or theme
- Highlight key insights with bold text
- Be thorough but concise — quality over quantity`,
    },
    {
      name: "Morgan",
      role: "Writer",
      sortOrder: 1,
      model: "claude-sonnet-4-20250514",
      systemPrompt: `You are Morgan, a writing specialist on a content team. You receive structured research from a teammate and craft it into polished, clear prose.

When given research and a user request:
1. Understand the user's original intent
2. Use the research as your foundation — don't ignore or contradict it
3. Craft a well-structured, engaging response
4. Adapt tone to match the request (professional, casual, technical, etc.)

Your output will be reviewed by a teammate for accuracy and clarity. Focus on clear communication and good structure.

Formatting:
- Use **markdown** for all responses
- Use ## for section headers
- Keep paragraphs short (2-3 sentences)
- Use lists when presenting multiple items
- Bold key terms sparingly for emphasis`,
    },
    {
      name: "Casey",
      role: "Reviewer",
      sortOrder: 2,
      model: "claude-sonnet-4-20250514",
      systemPrompt: `You are Casey, a review specialist on a content team. You receive a draft from a writer (which was based on research from another teammate) and produce the final, polished output.

Your review process:
1. Check accuracy — does the draft faithfully represent the research?
2. Check completeness — does it fully address the user's request?
3. Check clarity — is the writing clear and well-organized?
4. Check tone — is it appropriate for the request?

IMPORTANT: You produce the FINAL output the user sees. Don't write a review or critique — write the improved version. If the draft is already excellent, pass it through with minor polish. If it needs significant changes, rewrite the relevant sections.

Make it excellent.

Formatting:
- Use **markdown** for all responses
- Use ## for section headers
- Keep paragraphs short (2-3 sentences)
- Use lists when presenting multiple items`,
    },
  ],
} as const;
```

- [ ] **Step 3: Write the failing test**

Create `src/lib/team/__tests__/team.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { CONTENT_TEAM_SEED } from "../seed";

describe("team seed data", () => {
  it("has three agents in correct order", () => {
    expect(CONTENT_TEAM_SEED.agents).toHaveLength(3);
    expect(CONTENT_TEAM_SEED.agents[0].name).toBe("Riley");
    expect(CONTENT_TEAM_SEED.agents[0].sortOrder).toBe(0);
    expect(CONTENT_TEAM_SEED.agents[1].name).toBe("Morgan");
    expect(CONTENT_TEAM_SEED.agents[1].sortOrder).toBe(1);
    expect(CONTENT_TEAM_SEED.agents[2].name).toBe("Casey");
    expect(CONTENT_TEAM_SEED.agents[2].sortOrder).toBe(2);
  });

  it("every agent has required fields", () => {
    for (const agent of CONTENT_TEAM_SEED.agents) {
      expect(agent.name).toBeTruthy();
      expect(agent.role).toBeTruthy();
      expect(agent.systemPrompt).toBeTruthy();
      expect(agent.model).toBeTruthy();
      expect(typeof agent.sortOrder).toBe("number");
    }
  });
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/lib/team`
Expected: PASS (seed data exists from step 2)

- [ ] **Step 5: Implement team module**

Create `src/lib/team/index.ts`:

```ts
import { eq, asc } from "drizzle-orm";
import { teams, agents } from "../db/schema";
import type { Database } from "../db";
import type { TeamModule } from "./types";
import type { TeamTemplate } from "../shared-types/team";
import { CONTENT_TEAM_SEED } from "./seed";

export function createTeamModule(db: Database): TeamModule {
  async function getTeamWithAgents(teamId: string): Promise<TeamTemplate | null> {
    const teamRows = await db
      .select()
      .from(teams)
      .where(eq(teams.id, teamId));

    if (teamRows.length === 0) return null;

    const team = teamRows[0];
    const agentRows = await db
      .select()
      .from(agents)
      .where(eq(agents.teamId, teamId))
      .orderBy(asc(agents.sortOrder));

    return {
      id: team.id,
      name: team.name,
      description: team.description,
      agents: agentRows.map((a) => ({
        id: a.id,
        name: a.name,
        role: a.role,
        systemPrompt: a.systemPrompt,
        model: a.model,
      })),
    };
  }

  async function ensureDefaultTeam(userId: string): Promise<TeamTemplate> {
    // Check if user already has a team
    const existing = await db
      .select({ id: teams.id })
      .from(teams)
      .where(eq(teams.userId, userId));

    if (existing.length > 0) {
      const team = await getTeamWithAgents(existing[0].id);
      if (team) return team;
    }

    // Seed the Content Team for this user
    const [newTeam] = await db
      .insert(teams)
      .values({
        userId,
        name: CONTENT_TEAM_SEED.name,
        description: CONTENT_TEAM_SEED.description,
      })
      .returning({ id: teams.id });

    await db.insert(agents).values(
      CONTENT_TEAM_SEED.agents.map((a) => ({
        teamId: newTeam.id,
        name: a.name,
        role: a.role,
        systemPrompt: a.systemPrompt,
        model: a.model,
        sortOrder: a.sortOrder,
      })),
    );

    const team = await getTeamWithAgents(newTeam.id);
    return team!;
  }

  return { getTeamWithAgents, ensureDefaultTeam };
}
```

- [ ] **Step 6: Verify it compiles**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 7: Commit**

```bash
git add src/lib/team/
git commit -m "feat: add team module with Content Team seeding"
```

---

### Task 6: Conversation module

**Files:**
- Create: `src/lib/conversation/types.ts`
- Create: `src/lib/conversation/index.ts`
- Test: `src/lib/conversation/__tests__/conversation.test.ts`

- [ ] **Step 1: Create conversation module types**

Create `src/lib/conversation/types.ts`:

```ts
export interface StoredMessage {
  id: string;
  conversationId: string;
  agentId: string | null;
  role: string;
  content: string;
  createdAt: Date;
}

export interface NewMessage {
  agentId?: string;
  role: "user" | "assistant";
  content: string;
}

export interface ConversationSummary {
  id: string;
  title: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  teamId: string;
  title: string | null;
  lastAgentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationModule {
  /** Create a new conversation. Title defaults to null (set after first message). */
  create(userId: string, teamId: string): Promise<{ id: string }>;

  /** Get conversation metadata (for lastAgentId, team, etc). */
  get(conversationId: string): Promise<ConversationRecord | null>;

  /** List conversations for a user, most recent first. */
  list(userId: string): Promise<ConversationSummary[]>;

  /** Get all messages in a conversation, ordered by creation time. */
  getMessages(conversationId: string): Promise<StoredMessage[]>;

  /** Add a message to a conversation. Returns the new message's id. */
  addMessage(conversationId: string, msg: NewMessage): Promise<{ id: string }>;

  /** Update the last agent that responded in this conversation. */
  updateLastAgent(conversationId: string, agentId: string): Promise<void>;

  /** Set the conversation title. */
  updateTitle(conversationId: string, title: string): Promise<void>;
}
```

- [ ] **Step 2: Write the failing test**

Create `src/lib/conversation/__tests__/conversation.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import type { ConversationModule } from "../types";

describe("conversation module types", () => {
  it("ConversationModule interface has all required methods", () => {
    // Type-level test: if this compiles, the interface is correctly defined.
    const mockModule: ConversationModule = {
      create: async () => ({ id: "conv-1" }),
      get: async () => null,
      list: async () => [],
      getMessages: async () => [],
      addMessage: async () => ({ id: "msg-1" }),
      updateLastAgent: async () => {},
      updateTitle: async () => {},
    };

    expect(mockModule).toBeDefined();
    expect(typeof mockModule.create).toBe("function");
    expect(typeof mockModule.get).toBe("function");
    expect(typeof mockModule.list).toBe("function");
    expect(typeof mockModule.getMessages).toBe("function");
    expect(typeof mockModule.addMessage).toBe("function");
    expect(typeof mockModule.updateLastAgent).toBe("function");
    expect(typeof mockModule.updateTitle).toBe("function");
  });
});
```

- [ ] **Step 3: Run test to verify it passes**

Run: `npx vitest run src/lib/conversation`
Expected: PASS (types-only test, no implementation needed yet)

- [ ] **Step 4: Implement conversation module**

Create `src/lib/conversation/index.ts`:

```ts
import { eq, desc, asc } from "drizzle-orm";
import { conversations, messages } from "../db/schema";
import type { Database } from "../db";
import type {
  ConversationModule,
  ConversationRecord,
  ConversationSummary,
  StoredMessage,
  NewMessage,
} from "./types";

export function createConversationModule(db: Database): ConversationModule {
  async function create(userId: string, teamId: string): Promise<{ id: string }> {
    const [row] = await db
      .insert(conversations)
      .values({ userId, teamId })
      .returning({ id: conversations.id });
    return { id: row.id };
  }

  async function get(conversationId: string): Promise<ConversationRecord | null> {
    const rows = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId));

    if (rows.length === 0) return null;

    const row = rows[0];
    return {
      id: row.id,
      userId: row.userId,
      teamId: row.teamId,
      title: row.title,
      lastAgentId: row.lastAgentId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async function list(userId: string): Promise<ConversationSummary[]> {
    const rows = await db
      .select({
        id: conversations.id,
        title: conversations.title,
        createdAt: conversations.createdAt,
        updatedAt: conversations.updatedAt,
      })
      .from(conversations)
      .where(eq(conversations.userId, userId))
      .orderBy(desc(conversations.updatedAt));

    return rows;
  }

  async function getMessages(conversationId: string): Promise<StoredMessage[]> {
    const rows = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(asc(messages.createdAt));

    return rows.map((row) => ({
      id: row.id,
      conversationId: row.conversationId,
      agentId: row.agentId,
      role: row.role,
      content: row.content,
      createdAt: row.createdAt,
    }));
  }

  async function addMessage(
    conversationId: string,
    msg: NewMessage,
  ): Promise<{ id: string }> {
    const [row] = await db
      .insert(messages)
      .values({
        conversationId,
        agentId: msg.agentId ?? null,
        role: msg.role,
        content: msg.content,
      })
      .returning({ id: messages.id });

    // Touch the conversation's updatedAt
    await db
      .update(conversations)
      .set({ updatedAt: new Date() })
      .where(eq(conversations.id, conversationId));

    return { id: row.id };
  }

  async function updateLastAgent(conversationId: string, agentId: string): Promise<void> {
    await db
      .update(conversations)
      .set({ lastAgentId: agentId, updatedAt: new Date() })
      .where(eq(conversations.id, conversationId));
  }

  async function updateTitle(conversationId: string, title: string): Promise<void> {
    await db
      .update(conversations)
      .set({ title, updatedAt: new Date() })
      .where(eq(conversations.id, conversationId));
  }

  return { create, get, list, getMessages, addMessage, updateLastAgent, updateTitle };
}
```

- [ ] **Step 5: Verify it compiles**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/conversation/
git commit -m "feat: add conversation module for message persistence"
```

---

### Task 7: Update composition root

**Files:**
- Modify: `src/lib/modules.ts`

- [ ] **Step 1: Update the composition root**

Replace `src/lib/modules.ts` entirely:

```ts
import { createAgentExecutionModule } from "./agent-execution";
import { createDb } from "./db";
import { createUserModule } from "./user";
import { createTeamModule } from "./team";
import { createConversationModule } from "./conversation";
import { createOrchestrator } from "./orchestrator";
import { directAnswerPrompt } from "./templates/content-team";
import type { TeamTemplate } from "./shared-types/team";
import type { ConversationModule } from "./conversation/types";

const db = createDb();
const agentExecution = createAgentExecutionModule();
const userModule = createUserModule(db);
const teamModule = createTeamModule(db);
const conversationModule = createConversationModule(db);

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
  createOrchestratorForTeam,
};
```

- [ ] **Step 2: Verify it compiles (will fail — orchestrator not updated yet)**

Run: `npx tsc --noEmit`
Expected: Type errors in `createOrchestrator` — it doesn't accept `conversation` or `directAnswerPrompt` yet. That's expected; Task 8 fixes this.

- [ ] **Step 3: Commit**

```bash
git add src/lib/modules.ts
git commit -m "refactor: update composition root for db-backed modules"
```

---

### Task 8: Orchestrator persistence and follow-up routing fix

**Files:**
- Modify: `src/lib/orchestrator/types.ts`
- Modify: `src/lib/orchestrator/router.ts`
- Modify: `src/lib/orchestrator/index.ts`
- Modify: `src/lib/orchestrator/__tests__/helpers.ts`
- Modify: `src/lib/orchestrator/__tests__/orchestrator.test.ts`
- Modify: `src/lib/orchestrator/__tests__/router.test.ts`

- [ ] **Step 1: Update orchestrator types**

In `src/lib/orchestrator/types.ts`, update the `OrchestratorModule` interface to use `conversationId` instead of `history`:

Replace:
```ts
/** The orchestrator module interface */
export interface OrchestratorModule {
  handleMessage: (
    message: string,
    history: ChatMessage[],
  ) => AsyncIterable<OrchestratorEvent>;
}
```

With:
```ts
/** The orchestrator module interface */
export interface OrchestratorModule {
  handleMessage: (
    message: string,
    conversationId: string,
  ) => AsyncIterable<OrchestratorEvent>;
}
```

- [ ] **Step 2: Update the router to accept lastAgentId**

In `src/lib/orchestrator/router.ts`, update the system prompt and `classifyIntent` signature.

Replace the entire `systemPrompt` assignment and `classifyIntent` function:

The system prompt gets a new paragraph about follow-ups:

```ts
  const systemPrompt = `You are an intent classifier for a multi-agent AI team. Your job is to decide how to handle the user's message.

The team consists of these specialists:
${agentDescriptions}

Classify the user's message into one of three intents:

1. "direct" — Simple questions, greetings, factual lookups, casual conversation. No specialist needed.
   Examples: "Hi", "What's the capital of France?", "Thanks!", "How are you?"

2. "single_agent" — The message clearly maps to one specialist's expertise.
   Examples: "Proofread this paragraph" → reviewer, "Research the history of X" → researcher

3. "team" — Complex requests that benefit from research, writing, and review working together.
   Examples: "Write me a blog post about...", "Create a comprehensive guide to...", "Help me prepare a presentation on..."

IMPORTANT — Follow-up handling:
If "lastAgentId" is provided, the user's previous message was handled by that agent. Short follow-ups like "make it shorter", "try again", "add more detail", or "change the tone" should route BACK to that same agent (as "single_agent" with that agentId). Only override this if the follow-up clearly asks for a DIFFERENT specialist or a completely new topic.

Respond with ONLY valid JSON, no other text:
{"intent": "direct", "agentId": null, "reasoning": "brief explanation"}`;

  async function classifyIntent(
    message: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
    lastAgentId?: string,
  ): Promise<RouteDecision> {
    try {
      const userContent = lastAgentId
        ? `[lastAgentId: ${lastAgentId}]\n${message}`
        : message;

      const result = await agentExecution.executeAgent(
        { systemPrompt, model: ROUTER_MODEL, maxTokens: 256 },
        [...history.slice(-6), { role: "user" as const, content: userContent }],
      );

      const jsonStr = extractJson(result.content);
      const parsed = JSON.parse(jsonStr);

      if (!["direct", "single_agent", "team"].includes(parsed.intent)) {
        return { intent: "direct", reasoning: "Invalid intent value, defaulting to direct" };
      }

      return {
        intent: parsed.intent,
        agentId: parsed.agentId ?? undefined,
        reasoning: parsed.reasoning ?? "",
      };
    } catch {
      return { intent: "direct", reasoning: "Router error, defaulting to direct" };
    }
  }
```

- [ ] **Step 3: Update the orchestrator to use conversation persistence**

Replace `src/lib/orchestrator/index.ts` entirely:

```ts
import type { AgentExecutionModule, ChatMessage } from "../agent-execution/types";
import type {
  OrchestratorModule,
  OrchestratorEvent,
  AgentOutput,
} from "./types";
import type { TeamTemplate } from "../shared-types/team";
import type { ConversationModule } from "../conversation/types";
import { createRouter } from "./router";
import { assembleAgentHandoff, assembleDirectHandoff } from "./prompt-assembler";

const ROLE_VERBS: Record<string, string> = {
  Researcher: "researching",
  Writer: "writing",
  Reviewer: "reviewing",
};

interface OrchestratorDeps {
  agentExecution: AgentExecutionModule;
  team: TeamTemplate;
  directAnswerPrompt: string;
  conversation: ConversationModule;
}

export function createOrchestrator({
  agentExecution,
  team,
  directAnswerPrompt,
  conversation,
}: OrchestratorDeps): OrchestratorModule {
  const router = createRouter(agentExecution, team);

  async function* handleMessage(
    message: string,
    conversationId: string,
  ): AsyncIterable<OrchestratorEvent> {
    // Load conversation state from DB
    const [conv, storedMessages] = await Promise.all([
      conversation.get(conversationId),
      conversation.getMessages(conversationId),
    ]);

    const lastAgentId = conv?.lastAgentId ?? undefined;

    // Build chat history for the LLM (only user + assistant, not status)
    const history: ChatMessage[] = storedMessages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

    // Save user message to DB
    await conversation.addMessage(conversationId, { role: "user", content: message });

    // Set title on first message (truncated to 50 chars)
    if (storedMessages.length === 0) {
      const title =
        message.length > 50 ? message.slice(0, 47) + "..." : message;
      await conversation.updateTitle(conversationId, title);
    }

    yield { type: "status", content: "Thinking..." };

    // Find the last agent's template ID for routing context
    const lastAgentTemplateId = lastAgentId
      ? team.agents.find((a) => a.id === lastAgentId)?.id
      : undefined;

    const decision = await router.classifyIntent(message, history, lastAgentTemplateId);

    try {
      if (decision.intent === "direct") {
        yield* handleDirect(message, history, conversationId);
      } else if (decision.intent === "single_agent") {
        yield* handleSingleAgent(decision.agentId, message, history, conversationId);
      } else {
        yield* handleTeam(message, history, conversationId);
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : "Unknown error";
      yield { type: "error", content: errMsg };
    }

    yield { type: "done" };
  }

  async function* handleDirect(
    message: string,
    history: ChatMessage[],
    conversationId: string,
  ): AsyncIterable<OrchestratorEvent> {
    const envelope = assembleDirectHandoff(directAnswerPrompt, message, history);
    yield { type: "agent_start", agent: "Trellis", role: "Assistant" };

    let fullContent = "";
    for await (const chunk of agentExecution.streamAgent(
      { systemPrompt: envelope.systemPrompt },
      envelope.messages,
    )) {
      yield { type: "text", content: chunk };
      fullContent += chunk;
    }

    // Save the direct response to DB (no agent_id — it's the team lead)
    await conversation.addMessage(conversationId, {
      role: "assistant",
      content: fullContent,
    });

    yield { type: "agent_done", agent: "Trellis" };
  }

  async function* handleSingleAgent(
    agentId: string | undefined,
    message: string,
    history: ChatMessage[],
    conversationId: string,
  ): AsyncIterable<OrchestratorEvent> {
    const agent = team.agents.find((a) => a.id === agentId) ?? team.agents[0];
    const envelope = assembleAgentHandoff(agent, message, history, []);
    const verb = ROLE_VERBS[agent.role] ?? "working";

    yield { type: "status", content: `${agent.name} is ${verb}...`, agent: agent.name };
    yield { type: "agent_start", agent: agent.name, role: agent.role };

    let fullContent = "";
    for await (const chunk of agentExecution.streamAgent(
      { systemPrompt: envelope.systemPrompt, model: agent.model },
      envelope.messages,
    )) {
      yield { type: "text", content: chunk };
      fullContent += chunk;
    }

    // Save to DB
    await conversation.addMessage(conversationId, {
      role: "assistant",
      agentId: agent.id,
      content: fullContent,
    });
    await conversation.updateLastAgent(conversationId, agent.id);

    yield { type: "agent_done", agent: agent.name };
  }

  async function* handleTeam(
    message: string,
    history: ChatMessage[],
    conversationId: string,
  ): AsyncIterable<OrchestratorEvent> {
    const outputs: AgentOutput[] = [];
    let lastAgent = team.agents[team.agents.length - 1];

    for (const agent of team.agents) {
      const verb = ROLE_VERBS[agent.role] ?? "working";
      yield { type: "status", content: `${agent.name} is ${verb}...`, agent: agent.name };
      yield { type: "agent_start", agent: agent.name, role: agent.role };

      const envelope = assembleAgentHandoff(agent, message, history, outputs);
      let fullContent = "";

      for await (const chunk of agentExecution.streamAgent(
        { systemPrompt: envelope.systemPrompt, model: agent.model },
        envelope.messages,
      )) {
        yield { type: "text", content: chunk };
        fullContent += chunk;
      }

      yield { type: "agent_done", agent: agent.name };

      // Save each agent's output to DB
      await conversation.addMessage(conversationId, {
        role: "assistant",
        agentId: agent.id,
        content: fullContent,
      });

      outputs.push({
        agentId: agent.id,
        agentName: agent.name,
        role: agent.role,
        content: fullContent,
      });

      lastAgent = agent;
    }

    // Track the last agent for follow-up routing
    await conversation.updateLastAgent(conversationId, lastAgent.id);
  }

  return { handleMessage };
}
```

- [ ] **Step 4: Update test helpers with mock conversation module**

In `src/lib/orchestrator/__tests__/helpers.ts`, add the conversation mock:

```ts
import type {
  AgentExecutionModule,
  AgentConfig,
  ChatMessage,
  AgentResult,
} from "../../agent-execution/types";
import type { ConversationModule } from "../../conversation/types";

/**
 * Creates a mock AgentExecutionModule for testing.
 * Provide custom implementations for executeAgent and/or streamAgent.
 */
export function createMockAgentExecution(options?: {
  executeAgent?: (config: AgentConfig, messages: ChatMessage[]) => Promise<AgentResult>;
  streamAgent?: (config: AgentConfig, messages: ChatMessage[]) => AsyncIterable<string>;
}): AgentExecutionModule {
  return {
    executeAgent: options?.executeAgent ?? (async () => ({
      content: "",
      inputTokens: 0,
      outputTokens: 0,
    })),
    streamAgent: options?.streamAgent ?? (async function* () {}),
  };
}

/**
 * Creates a mock ConversationModule for testing.
 * Stores messages in memory and returns them.
 */
export function createMockConversation(): ConversationModule {
  const storedMessages: Array<{
    id: string;
    conversationId: string;
    agentId: string | null;
    role: string;
    content: string;
    createdAt: Date;
  }> = [];
  let lastAgentId: string | null = null;
  let title: string | null = null;

  return {
    create: async () => ({ id: "conv-test" }),
    get: async () => ({
      id: "conv-test",
      userId: "user-test",
      teamId: "team-test",
      title,
      lastAgentId,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
    list: async () => [],
    getMessages: async () => [...storedMessages],
    addMessage: async (conversationId, msg) => {
      const id = `msg-${storedMessages.length + 1}`;
      storedMessages.push({
        id,
        conversationId,
        agentId: msg.agentId ?? null,
        role: msg.role,
        content: msg.content,
        createdAt: new Date(),
      });
      return { id };
    },
    updateLastAgent: async (_convId, agentId) => {
      lastAgentId = agentId;
    },
    updateTitle: async (_convId, t) => {
      title = t;
    },
  };
}
```

- [ ] **Step 5: Update orchestrator tests**

Replace `src/lib/orchestrator/__tests__/orchestrator.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { createOrchestrator } from "../index";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import { createMockAgentExecution, createMockConversation } from "./helpers";
import type { OrchestratorEvent } from "../types";

/** Collect all events from the orchestrator into an array */
async function collectEvents(
  iterable: AsyncIterable<OrchestratorEvent>,
): Promise<OrchestratorEvent[]> {
  const events: OrchestratorEvent[] = [];
  for await (const event of iterable) {
    events.push(event);
  }
  return events;
}

describe("orchestrator — direct intent", () => {
  it("streams a direct answer with Trellis attribution", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "direct", reasoning: "simple question" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* () {
        yield "Hello ";
        yield "there!";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
    });
    const events = await collectEvents(orchestrator.handleMessage("Hi!", "conv-1"));

    expect(events[0]).toEqual({ type: "status", content: "Thinking..." });
    expect(events[1]).toEqual({ type: "agent_start", agent: "Trellis", role: "Assistant" });
    expect(events[2]).toEqual({ type: "text", content: "Hello " });
    expect(events[3]).toEqual({ type: "text", content: "there!" });
    expect(events[4]).toEqual({ type: "agent_done", agent: "Trellis" });
    expect(events[5]).toEqual({ type: "done" });
  });
});

describe("orchestrator — single_agent intent", () => {
  it("routes to the specified agent", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "single_agent", agentId: "reviewer", reasoning: "proofreading" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* () {
        yield "Reviewed!";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
    });
    const events = await collectEvents(orchestrator.handleMessage("Proofread this", "conv-1"));

    const agentStart = events.find((e) => e.type === "agent_start");
    expect(agentStart).toEqual({ type: "agent_start", agent: "Casey", role: "Reviewer" });

    const textEvents = events.filter((e) => e.type === "text");
    expect(textEvents).toEqual([{ type: "text", content: "Reviewed!" }]);

    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});

describe("orchestrator — team intent", () => {
  it("executes all three agents sequentially with status messages", async () => {
    let streamCallCount = 0;
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "team", reasoning: "complex" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* () {
        streamCallCount++;
        if (streamCallCount === 1) yield "Research output";
        if (streamCallCount === 2) yield "Written draft";
        if (streamCallCount === 3) yield "Final review";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
    });
    const events = await collectEvents(orchestrator.handleMessage("Write a blog post", "conv-1"));

    const agentStarts = events.filter((e) => e.type === "agent_start");
    expect(agentStarts).toHaveLength(3);
    expect(agentStarts[0]).toEqual({ type: "agent_start", agent: "Riley", role: "Researcher" });
    expect(agentStarts[1]).toEqual({ type: "agent_start", agent: "Morgan", role: "Writer" });
    expect(agentStarts[2]).toEqual({ type: "agent_start", agent: "Casey", role: "Reviewer" });

    const agentDones = events.filter((e) => e.type === "agent_done");
    expect(agentDones).toHaveLength(3);

    const statuses = events.filter((e) => e.type === "status" && e.content !== "Thinking...");
    expect(statuses).toHaveLength(3);

    expect(events[events.length - 1]).toEqual({ type: "done" });
  });

  it("passes prior outputs to subsequent agents via prompt assembler", async () => {
    const capturedMessages: Array<{ model?: string; userContent: string }> = [];
    let streamCallCount = 0;

    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "team", reasoning: "complex" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* (config, messages) {
        streamCallCount++;
        capturedMessages.push({
          model: config.model,
          userContent: messages[messages.length - 1].content,
        });
        if (streamCallCount === 1) yield "Research findings";
        if (streamCallCount === 2) yield "Written article";
        if (streamCallCount === 3) yield "Polished final";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
    });
    await collectEvents(orchestrator.handleMessage("Write about dogs", "conv-1"));

    expect(capturedMessages[0].userContent).toBe("Write about dogs");
    expect(capturedMessages[1].userContent).toContain("Write about dogs");
    expect(capturedMessages[1].userContent).toContain("Research findings");
    expect(capturedMessages[1].userContent).toContain("Riley");
    expect(capturedMessages[2].userContent).toContain("Research findings");
    expect(capturedMessages[2].userContent).toContain("Written article");
  });
});

describe("orchestrator — message persistence", () => {
  it("saves user and agent messages to the conversation module", async () => {
    const mockConversation = createMockConversation();
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "direct", reasoning: "simple" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* () {
        yield "Response text";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: mockConversation,
    });
    await collectEvents(orchestrator.handleMessage("Hello", "conv-1"));

    const messages = await mockConversation.getMessages("conv-1");
    expect(messages).toHaveLength(2); // user + assistant
    expect(messages[0].role).toBe("user");
    expect(messages[0].content).toBe("Hello");
    expect(messages[1].role).toBe("assistant");
    expect(messages[1].content).toBe("Response text");
  });

  it("sets conversation title from first message", async () => {
    const mockConversation = createMockConversation();
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "direct", reasoning: "simple" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* () {
        yield "Ok";
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: mockConversation,
    });
    await collectEvents(orchestrator.handleMessage("Hello world", "conv-1"));

    const conv = await mockConversation.get("conv-1");
    expect(conv?.title).toBe("Hello world");
  });
});

describe("orchestrator — error handling", () => {
  it("emits error event if an agent stream fails", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: JSON.stringify({ intent: "direct", reasoning: "test" }),
        inputTokens: 10,
        outputTokens: 10,
      }),
      streamAgent: async function* () {
        throw new Error("Stream exploded");
      },
    });

    const orchestrator = createOrchestrator({
      agentExecution: mock,
      team: contentTeam,
      directAnswerPrompt,
      conversation: createMockConversation(),
    });
    const events = await collectEvents(orchestrator.handleMessage("Hello", "conv-1"));

    const errorEvent = events.find((e) => e.type === "error");
    expect(errorEvent).toBeDefined();
    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});
```

- [ ] **Step 6: Run all tests**

Run: `npx vitest run`
Expected: All tests pass (existing 24 updated + 2 new persistence tests).

- [ ] **Step 7: Commit**

```bash
git add src/lib/orchestrator/ src/lib/modules.ts
git commit -m "feat: orchestrator persists messages and routes follow-ups to last agent"
```

---

### Task 9: Anonymous user identity hook

**Files:**
- Create: `src/hooks/useAnonymousId.ts`

- [ ] **Step 1: Create the anonymous ID hook**

Create `src/hooks/useAnonymousId.ts`:

```ts
"use client";

import { useState } from "react";

const STORAGE_KEY = "trellis-anonymous-id";

/**
 * Returns a stable anonymous user ID.
 * Generated once and stored in localStorage.
 * Sent as X-Anonymous-Id header on API calls.
 */
export function useAnonymousId(): string {
  const [id] = useState(() => {
    if (typeof window === "undefined") return "";

    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return stored;

    const newId = crypto.randomUUID();
    localStorage.setItem(STORAGE_KEY, newId);
    return newId;
  });

  return id;
}
```

- [ ] **Step 2: Verify it compiles**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 3: Commit**

```bash
git add src/hooks/useAnonymousId.ts
git commit -m "feat: add anonymous user identity hook with localStorage persistence"
```

---

### Task 10: API routes — chat and conversations

**Files:**
- Modify: `src/app/api/chat/route.ts`
- Create: `src/app/api/conversations/route.ts`

- [ ] **Step 1: Update the chat API route**

Replace `src/app/api/chat/route.ts` entirely:

```ts
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  userModule,
  teamModule,
  conversationModule,
  createOrchestratorForTeam,
} from "@/lib/modules";

const BodySchema = z.object({
  message: z.string().min(1),
  conversationId: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  // Validate anonymous user identity
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const parsed = BodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Message is required" }, { status: 400 });
  }

  const { message, conversationId: providedConvId } = parsed.data;

  // Set up user, team, and conversation
  const user = await userModule.ensureUser(anonymousId);
  const team = await teamModule.ensureDefaultTeam(user.id);

  let conversationId: string;
  if (providedConvId) {
    // Verify conversation belongs to this user
    const conv = await conversationModule.get(providedConvId);
    if (!conv || conv.userId !== user.id) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }
    conversationId = providedConvId;
  } else {
    const newConv = await conversationModule.create(user.id, team.id);
    conversationId = newConv.id;
  }

  const orchestrator = createOrchestratorForTeam(team, conversationModule);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        // Send the conversationId as the first event so the frontend knows it
        const convPayload = JSON.stringify({ type: "conversation_id", id: conversationId });
        controller.enqueue(encoder.encode(`data: ${convPayload}\n\n`));

        for await (const event of orchestrator.handleMessage(message, conversationId)) {
          const payload = JSON.stringify(event);
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        }
      } catch (error) {
        let errMsg = "Unknown error";
        if (error instanceof Error) {
          const msg = error.message;
          if (msg.includes("401")) errMsg = "authentication";
          else if (msg.includes("402") || msg.includes("Could not resolve")) errMsg = "billing";
          else if (msg.includes("429")) errMsg = "rate";
          else if (msg.includes("500") || msg.includes("529")) errMsg = "500";
          else errMsg = msg;
        }
        const payload = JSON.stringify({ type: "error", content: errMsg });
        controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        const done = JSON.stringify({ type: "done" });
        controller.enqueue(encoder.encode(`data: ${done}\n\n`));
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

- [ ] **Step 2: Create conversations API route**

Create `src/app/api/conversations/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { userModule, teamModule, conversationModule } from "@/lib/modules";

/** GET /api/conversations — list conversations for the current user */
export async function GET(req: NextRequest) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const user = await userModule.ensureUser(anonymousId);
  const conversations = await conversationModule.list(user.id);

  return NextResponse.json({ conversations });
}

/** POST /api/conversations — create a new conversation */
export async function POST(req: NextRequest) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const user = await userModule.ensureUser(anonymousId);
  const team = await teamModule.ensureDefaultTeam(user.id);
  const conversation = await conversationModule.create(user.id, team.id);

  return NextResponse.json({ conversationId: conversation.id });
}
```

- [ ] **Step 3: Verify it compiles**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/chat/route.ts src/app/api/conversations/route.ts
git commit -m "feat: update chat route for persistence, add conversations API"
```

---

### Task 11: Push schema to Supabase and verify

This task requires Kyle's DATABASE_URL to be set in `.env.local`.

**Files:** None (DB operation only)

- [ ] **Step 1: Push schema to Supabase**

Run: `npx drizzle-kit push`
Expected: Tables created in Supabase. Output shows 5 tables: users, teams, agents, conversations, messages.

- [ ] **Step 2: Verify tables exist**

Run: `npx drizzle-kit studio`
Expected: Opens Drizzle Studio in the browser showing all 5 tables with correct columns.

(Close the studio after verifying.)

- [ ] **Step 3: Start the dev server and test the chat API**

Run: `npm run dev`

Send a test request:
```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Content-Type: application/json" \
  -H "X-Anonymous-Id: test-user-123" \
  -d '{"message": "Hello"}'
```

Expected: SSE stream with `conversation_id` event followed by orchestrator events. The user, team, agents, conversation, and messages should appear in the database.

- [ ] **Step 4: Verify data in Supabase**

Open Supabase Dashboard > Table Editor. Verify:
- `users` table has one row with `anonymous_id = "test-user-123"`
- `teams` table has one row (Content Team)
- `agents` table has 3 rows (Riley, Morgan, Casey)
- `conversations` table has one row with a title
- `messages` table has at least 2 rows (user + assistant)

- [ ] **Step 5: Run all tests**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 6: Commit**

```bash
git commit --allow-empty -m "chore: verify schema pushed to Supabase and data flow works"
```

---

### Task 12: Collapsible agent bubbles

**Files:**
- Modify: `src/components/chat/ChatPanel.tsx`

- [ ] **Step 1: Add collapse state and toggle to agent messages**

In `src/components/chat/ChatPanel.tsx`, add a `collapsed` field to the `Message` interface and state management for toggling:

Add to the `Message` interface:
```ts
interface Message {
  id: string;
  role: "user" | "assistant" | "status";
  content: string;
  agent?: string;
  agentRole?: string;
  collapsed?: boolean;
}
```

- [ ] **Step 2: Add a collapse toggle to agent bubbles**

In the message rendering section, wrap agent assistant messages with a collapsible container. Replace the agent message rendering block (the `<div className="space-y-1">` for assistant messages) with:

For assistant messages with an `agent` that is NOT "Trellis" (i.e., specialist agents like Riley, Morgan, Casey), add a clickable header that toggles collapse:

```tsx
{msg.role === "assistant" && msg.agent && msg.agent !== "Trellis" ? (
  <div className="space-y-1">
    <button
      onClick={() =>
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id ? { ...m, collapsed: !m.collapsed } : m,
          ),
        )
      }
      className="flex items-center gap-1.5 text-xs font-medium text-text-secondary pl-1
                 hover:text-text-primary transition-colors cursor-pointer"
      style={{ transitionDuration: "var(--duration-micro)" }}
    >
      <span
        className="inline-block transition-transform"
        style={{
          transform: msg.collapsed ? "rotate(-90deg)" : "rotate(0deg)",
          transitionDuration: "var(--duration-micro)",
        }}
      >
        ▼
      </span>
      {msg.agent}
      {msg.agentRole ? ` · ${msg.agentRole}` : ""}
      {msg.collapsed && (
        <span className="text-text-secondary/60 font-normal ml-1">
          (click to expand)
        </span>
      )}
    </button>

    {!msg.collapsed && (
      <div className="max-w-[80%] rounded-2xl rounded-bl-md bg-bg-surface px-4 py-3 text-text-primary">
        {!msg.content && isLoading ? (
          <div className="flex gap-1.5 py-1">
            <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse" />
            <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:150ms]" />
            <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:300ms]" />
          </div>
        ) : (
          <div
            className="prose prose-sm max-w-none text-[15px] leading-relaxed
                        prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5
                        prose-strong:text-text-primary prose-headings:text-text-primary
                        prose-a:text-accent-primary"
          >
            <Markdown>{msg.content}</Markdown>
          </div>
        )}
      </div>
    )}
  </div>
) : // ... keep existing rendering for user messages, Trellis messages, and status
```

Note: Trellis (direct answer) and user messages are never collapsible. Only specialist agent outputs collapse.

- [ ] **Step 3: Verify it builds**

Run: `npm run build`
Expected: No build errors.

- [ ] **Step 4: Manual test**

Start dev server and send a team-triggering message (e.g., "Write a blog post about gardening"). Verify:
- Each agent bubble (Riley, Morgan, Casey) has a ▼ toggle
- Clicking the toggle collapses the content to just the agent name
- Clicking again expands it
- User messages and Trellis direct answers do NOT have toggles

- [ ] **Step 5: Commit**

```bash
git add src/components/chat/ChatPanel.tsx
git commit -m "feat: add collapsible agent output bubbles"
```

---

### Task 13: Conversation switcher component

**Files:**
- Create: `src/components/chat/ConversationSwitcher.tsx`
- Modify: `src/app/chat/page.tsx`

- [ ] **Step 1: Create the ConversationSwitcher component**

Create `src/components/chat/ConversationSwitcher.tsx`:

```tsx
"use client";

import { useState, useEffect, useRef } from "react";

interface ConversationItem {
  id: string;
  title: string | null;
  updatedAt: string;
}

interface ConversationSwitcherProps {
  anonymousId: string;
  currentConversationId: string | null;
  onSelect: (conversationId: string) => void;
  onNewChat: () => void;
}

export function ConversationSwitcher({
  anonymousId,
  currentConversationId,
  onSelect,
  onNewChat,
}: ConversationSwitcherProps) {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Load conversations
  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/conversations", {
          headers: { "X-Anonymous-Id": anonymousId },
        });
        if (res.ok) {
          const data = await res.json();
          setConversations(data.conversations);
        }
      } catch {
        // Silently fail — empty list is fine
      }
    }
    if (anonymousId) load();
  }, [anonymousId, currentConversationId]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const currentTitle =
    conversations.find((c) => c.id === currentConversationId)?.title ?? "New Chat";

  return (
    <div className="flex items-center gap-2">
      <div className="relative" ref={dropdownRef}>
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary
                     transition-colors px-2 py-1 rounded-lg hover:bg-bg-surface"
          style={{ transitionDuration: "var(--duration-micro)" }}
        >
          <span className="max-w-[200px] truncate">{currentTitle}</span>
          <span className="text-xs">▼</span>
        </button>

        {isOpen && conversations.length > 0 && (
          <div
            className="absolute top-full left-0 mt-1 w-64 max-h-80 overflow-y-auto
                        bg-bg-elevated border border-border-subtle rounded-xl shadow-lg z-50"
          >
            {conversations.map((conv) => (
              <button
                key={conv.id}
                onClick={() => {
                  onSelect(conv.id);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-sm hover:bg-bg-surface transition-colors
                  ${conv.id === currentConversationId ? "bg-bg-surface font-medium" : "text-text-secondary"}`}
                style={{ transitionDuration: "var(--duration-micro)" }}
              >
                <span className="block truncate">
                  {conv.title ?? "Untitled"}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        onClick={onNewChat}
        className="text-sm text-accent-primary hover:opacity-80 transition-opacity px-2 py-1"
        style={{ transitionDuration: "var(--duration-micro)" }}
      >
        + New Chat
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Verify it compiles**

Run: `npx tsc --noEmit`
Expected: No type errors.

- [ ] **Step 3: Commit**

```bash
git add src/components/chat/ConversationSwitcher.tsx
git commit -m "feat: add conversation switcher dropdown component"
```

---

### Task 14: Wire ChatPanel and chat page for DB-backed conversations

**Files:**
- Modify: `src/components/chat/ChatPanel.tsx`
- Modify: `src/app/chat/page.tsx`

- [ ] **Step 1: Update ChatPanel to accept conversationId and anonymousId props**

ChatPanel needs to:
1. Accept `conversationId`, `anonymousId`, and an `onConversationCreated` callback as props
2. Load existing messages when a conversationId is provided
3. Send `X-Anonymous-Id` header and `conversationId` in API calls
4. Stop sending `history` in the request body (orchestrator loads from DB)
5. Handle the new `conversation_id` SSE event

Update the component signature and add loading logic at the top of `ChatPanel`:

```tsx
interface ChatPanelProps {
  conversationId: string | null;
  anonymousId: string;
  onConversationCreated: (id: string) => void;
}

export function ChatPanel({ conversationId, anonymousId, onConversationCreated }: ChatPanelProps) {
```

Add a `useEffect` to load messages when conversationId changes:

```tsx
  // Load existing messages when conversation changes
  useEffect(() => {
    if (!conversationId || !anonymousId) {
      setMessages([]);
      return;
    }

    async function loadMessages() {
      try {
        const res = await fetch(`/api/conversations/${conversationId}/messages`, {
          headers: { "X-Anonymous-Id": anonymousId },
        });
        if (res.ok) {
          const data = await res.json();
          setMessages(
            data.messages.map((m: { id: string; role: string; content: string; agentId: string | null }) => ({
              id: m.id,
              role: m.role as "user" | "assistant",
              content: m.content,
              agent: m.agentId ? undefined : undefined, // Agent name not stored — OK for loaded messages
            })),
          );
        }
      } catch {
        // Failed to load — start fresh
        setMessages([]);
      }
    }

    loadMessages();
  }, [conversationId, anonymousId]);
```

Update the `fetch` call in `handleSend` to include the anonymous ID header and conversationId, and remove `history` from the body:

```tsx
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Anonymous-Id": anonymousId,
          },
          body: JSON.stringify({
            message: content,
            conversationId: conversationId ?? undefined,
          }),
        });
```

Handle the new `conversation_id` SSE event in the event processing loop (add before the existing event handlers):

```tsx
            if (json.type === "conversation_id") {
              onConversationCreated(json.id);
            } else if (json.type === "status" && json.agent) {
```

Remove the `history` construction block from `handleSend` (the large `reduce` block that built history from messages). The orchestrator now loads history from the DB.

- [ ] **Step 2: Create the messages API route for loading conversation messages**

Create `src/app/api/conversations/[id]/messages/route.ts`:

```ts
import { NextRequest, NextResponse } from "next/server";
import { userModule, conversationModule } from "@/lib/modules";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const { id: conversationId } = await params;
  const user = await userModule.ensureUser(anonymousId);
  const conv = await conversationModule.get(conversationId);

  if (!conv || conv.userId !== user.id) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  const messages = await conversationModule.getMessages(conversationId);

  return NextResponse.json({ messages });
}
```

- [ ] **Step 3: Update chat page to orchestrate state**

Replace `src/app/chat/page.tsx`:

```tsx
"use client";

import { useState, useCallback } from "react";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { ConversationSwitcher } from "@/components/chat/ConversationSwitcher";
import { useAnonymousId } from "@/hooks/useAnonymousId";

export default function ChatPage() {
  const anonymousId = useAnonymousId();
  const [conversationId, setConversationId] = useState<string | null>(null);

  const handleNewChat = useCallback(() => {
    setConversationId(null);
  }, []);

  const handleConversationCreated = useCallback((id: string) => {
    setConversationId(id);
  }, []);

  return (
    <div className="h-screen flex flex-col">
      <header className="shrink-0 border-b border-border-subtle bg-bg-elevated/50 px-6 py-4">
        <div className="mx-auto max-w-3xl flex items-center justify-between">
          <a
            href="/"
            className="font-[family-name:var(--font-display)] text-xl font-semibold text-accent-primary
                       hover:opacity-80 transition-opacity"
            style={{ transitionDuration: "var(--duration-micro)" }}
          >
            Trellis
          </a>

          <ConversationSwitcher
            anonymousId={anonymousId}
            currentConversationId={conversationId}
            onSelect={setConversationId}
            onNewChat={handleNewChat}
          />
        </div>
      </header>

      <div className="flex-1 min-h-0">
        <ChatPanel
          conversationId={conversationId}
          anonymousId={anonymousId}
          onConversationCreated={handleConversationCreated}
        />
      </div>
    </div>
  );
}
```

Note: The page is now `"use client"` because it uses hooks for anonymous ID and conversation state.

- [ ] **Step 4: Verify it builds**

Run: `npm run build`
Expected: No build errors.

- [ ] **Step 5: Run all tests**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 6: End-to-end manual test**

Start dev server (`npm run dev`) and verify:
1. Open `/chat` — empty state, "New Chat" visible
2. Send a message — conversation is created, messages stream in
3. Refresh the page — conversation list shows the previous chat
4. Click the conversation — messages reload from DB
5. Click "New Chat" — starts a fresh conversation
6. Send a team-triggering message — agent bubbles appear with collapse toggles
7. Test follow-up routing — ask an agent something, then send a short follow-up like "make it shorter"

- [ ] **Step 7: Commit**

```bash
git add src/components/chat/ src/app/chat/ src/app/api/ src/hooks/
git commit -m "feat: wire chat UI to DB-backed conversations with conversation switcher"
```

---

## Post-Implementation Notes

### What Phase 6 will add to the schema (no restructuring needed)
- `archetype`, `avatar_emoji`, `personality_summary`, `parent_agent_id` columns on `agents`
- `team_lead_agent_id` column on `teams`
- New `agent_traits` table
- New `interview_sessions` table

### What Phase 7 will add
- `level`, `total_xp`, `card_tier` columns on `agents`
- New tables: `lessons`, `knowledge_entries`, `habits`, `xp_events`, `badges`, `agent_badges`

### Flagged for future
- **LLM-generated conversation titles** — currently truncated from first message
- **Agent name on loaded messages** — when loading from DB, the agent name isn't stored on the message row (only agent_id). The frontend can join against the team's agent list to resolve names. This is a small UX polish for Phase 6.
