# Phase 4: Hardcoded Team + Orchestrator — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform Trellis from a single chatbot into a multi-agent platform with visible agent collaboration.

**Architecture:** An orchestrator module (Layer 1) coordinates a hardcoded content team of three specialists via Haiku intent routing and rich prompt handoffs. Each agent's output streams to the user in its own attributed chat bubble.

**Tech Stack:** Next.js 15, TypeScript strict, Anthropic SDK (Sonnet for agents, Haiku for routing), SSE streaming, Vitest for testing

**Spec:** `docs/superpowers/specs/2026-03-30-phase4-orchestrator-design.md`

---

## File Map

| Action | File | Responsibility |
|--------|------|---------------|
| Create | `vitest.config.ts` | Test runner config with path aliases |
| Create | `src/lib/orchestrator/types.ts` | All orchestrator types (RouteDecision, HandoffEnvelope, OrchestratorEvent, etc.) |
| Create | `src/lib/templates/content-team.ts` | Hardcoded team config: Riley, Morgan, Casey + direct-answer prompt |
| Create | `src/lib/orchestrator/prompt-assembler.ts` | Builds handoff envelopes for each agent call |
| Create | `src/lib/orchestrator/router.ts` | Haiku intent classification |
| Create | `src/lib/orchestrator/index.ts` | createOrchestrator() factory — the Layer 1 brain |
| Create | `src/lib/modules.ts` | Composition root — wires all modules |
| Modify | `src/app/api/chat/route.ts` | Use orchestrator; emit new SSE event types |
| Modify | `src/components/chat/ChatPanel.tsx` | Handle agent_start/status/agent_done events, multi-bubble streaming |
| Create | `src/lib/templates/__tests__/content-team.test.ts` | Template structure validation |
| Create | `src/lib/orchestrator/__tests__/prompt-assembler.test.ts` | Handoff envelope tests |
| Create | `src/lib/orchestrator/__tests__/helpers.ts` | Mock AgentExecutionModule factory |
| Create | `src/lib/orchestrator/__tests__/router.test.ts` | Intent classification tests |
| Create | `src/lib/orchestrator/__tests__/orchestrator.test.ts` | Full orchestrator flow tests |

---

### Task 1: Set Up Vitest

**Files:**
- Create: `vitest.config.ts`
- Modify: `package.json` (add devDependency + test script)

- [ ] **Step 1: Install vitest**

Run:
```bash
npm install -D vitest
```

- [ ] **Step 2: Create vitest config**

Create `vitest.config.ts`:

```typescript
import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
```

- [ ] **Step 3: Add test script to package.json**

In `package.json`, add to `"scripts"`:
```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 4: Verify vitest runs**

Run:
```bash
npm test
```

Expected: "No test files found" (or similar). Vitest runs without errors.

- [ ] **Step 5: Commit**

```bash
git add vitest.config.ts package.json package-lock.json
git commit -m "chore: add vitest test runner"
```

---

### Task 2: Orchestrator Types

**Files:**
- Create: `src/lib/orchestrator/types.ts`

- [ ] **Step 1: Create the types file**

Create `src/lib/orchestrator/types.ts`:

```typescript
import type { ChatMessage } from "../agent-execution/types";

export type { ChatMessage };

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

/** What the intent router returns */
export interface RouteDecision {
  intent: "direct" | "single_agent" | "team";
  agentId?: string;
  reasoning: string;
}

/** What the prompt assembler builds for each agent call */
export interface HandoffEnvelope {
  systemPrompt: string;
  messages: ChatMessage[];
}

/** One agent's completed output */
export interface AgentOutput {
  agentId: string;
  agentName: string;
  role: string;
  content: string;
}

/** Events yielded by the orchestrator for streaming */
export type OrchestratorEvent =
  | { type: "status"; content: string; agent?: string }
  | { type: "agent_start"; agent: string; role: string }
  | { type: "text"; content: string }
  | { type: "agent_done"; agent: string }
  | { type: "done" }
  | { type: "error"; content: string };

/** The orchestrator module interface */
export interface OrchestratorModule {
  handleMessage: (
    message: string,
    history: ChatMessage[],
  ) => AsyncIterable<OrchestratorEvent>;
}
```

- [ ] **Step 2: Type-check**

Run:
```bash
npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/orchestrator/types.ts
git commit -m "feat: add orchestrator type definitions"
```

---

### Task 3: Content Team Template (TDD)

**Files:**
- Create: `src/lib/templates/__tests__/content-team.test.ts`
- Create: `src/lib/templates/content-team.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/templates/__tests__/content-team.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { contentTeam, directAnswerPrompt } from "../content-team";

describe("contentTeam", () => {
  it("has three agents in the correct pipeline order", () => {
    expect(contentTeam.agents).toHaveLength(3);
    expect(contentTeam.agents[0].id).toBe("researcher");
    expect(contentTeam.agents[1].id).toBe("writer");
    expect(contentTeam.agents[2].id).toBe("reviewer");
  });

  it("agents have names, roles, and non-empty system prompts", () => {
    for (const agent of contentTeam.agents) {
      expect(agent.name).toBeTruthy();
      expect(agent.role).toBeTruthy();
      expect(agent.systemPrompt.length).toBeGreaterThan(50);
      expect(agent.model).toBe("claude-sonnet-4-20250514");
    }
  });

  it("has human-friendly agent names", () => {
    expect(contentTeam.agents[0].name).toBe("Riley");
    expect(contentTeam.agents[1].name).toBe("Morgan");
    expect(contentTeam.agents[2].name).toBe("Casey");
  });

  it("team has an id, name, and description", () => {
    expect(contentTeam.id).toBe("content-team");
    expect(contentTeam.name).toBeTruthy();
    expect(contentTeam.description).toBeTruthy();
  });
});

describe("directAnswerPrompt", () => {
  it("is a non-empty string", () => {
    expect(directAnswerPrompt.length).toBeGreaterThan(50);
  });

  it("identifies as Trellis", () => {
    expect(directAnswerPrompt).toContain("Trellis");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:
```bash
npm test -- src/lib/templates
```

Expected: FAIL — module not found.

- [ ] **Step 3: Write the template**

Create `src/lib/templates/content-team.ts`:

```typescript
import type { AgentTemplate, TeamTemplate } from "../orchestrator/types";

const researcher: AgentTemplate = {
  id: "researcher",
  name: "Riley",
  role: "Researcher",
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
  model: "claude-sonnet-4-20250514",
};

const writer: AgentTemplate = {
  id: "writer",
  name: "Morgan",
  role: "Writer",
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
  model: "claude-sonnet-4-20250514",
};

const reviewer: AgentTemplate = {
  id: "reviewer",
  name: "Casey",
  role: "Reviewer",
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
  model: "claude-sonnet-4-20250514",
};

export const contentTeam: TeamTemplate = {
  id: "content-team",
  name: "Content Team",
  description: "A team of specialists who research, write, and review content together.",
  agents: [researcher, writer, reviewer],
};

export const directAnswerPrompt = `You are Trellis, a friendly and helpful AI assistant. You are the team lead for a group of AI specialists, but for simple questions you answer directly.

You speak in a warm, conversational tone. Keep responses concise but thorough.

Formatting rules:
- Use **markdown** for all responses
- Use ## for section headers
- Keep paragraphs short (2-3 sentences)
- Use lists when presenting multiple items
- Bold key terms sparingly for emphasis
- Do not use emoji unless the user does first.`;
```

- [ ] **Step 4: Run tests to verify they pass**

Run:
```bash
npm test -- src/lib/templates
```

Expected: All 5 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/templates/
git commit -m "feat: add hardcoded content team template (Riley, Morgan, Casey)"
```

---

### Task 4: Prompt Assembler (TDD)

**Files:**
- Create: `src/lib/orchestrator/__tests__/prompt-assembler.test.ts`
- Create: `src/lib/orchestrator/prompt-assembler.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/orchestrator/__tests__/prompt-assembler.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { assembleDirectHandoff, assembleAgentHandoff } from "../prompt-assembler";
import { contentTeam, directAnswerPrompt } from "../../templates/content-team";
import type { AgentOutput, ChatMessage } from "../types";

const history: ChatMessage[] = [
  { role: "user", content: "Earlier question" },
  { role: "assistant", content: "Earlier answer" },
];

describe("assembleDirectHandoff", () => {
  it("uses the direct-answer prompt as system prompt", () => {
    const envelope = assembleDirectHandoff(directAnswerPrompt, "Hello!", []);
    expect(envelope.systemPrompt).toBe(directAnswerPrompt);
  });

  it("includes history and the new user message", () => {
    const envelope = assembleDirectHandoff(directAnswerPrompt, "What is 2+2?", history);
    expect(envelope.messages).toHaveLength(3);
    expect(envelope.messages[0]).toEqual({ role: "user", content: "Earlier question" });
    expect(envelope.messages[1]).toEqual({ role: "assistant", content: "Earlier answer" });
    expect(envelope.messages[2]).toEqual({ role: "user", content: "What is 2+2?" });
  });
});

describe("assembleAgentHandoff", () => {
  const riley = contentTeam.agents[0];
  const morgan = contentTeam.agents[1];

  it("first agent gets history + user message directly", () => {
    const envelope = assembleAgentHandoff(riley, "Write a blog post about AI", history, []);
    expect(envelope.systemPrompt).toBe(riley.systemPrompt);
    expect(envelope.messages).toHaveLength(3);
    expect(envelope.messages[2]).toEqual({ role: "user", content: "Write a blog post about AI" });
  });

  it("subsequent agent gets a constructed handoff message with prior outputs", () => {
    const priorOutputs: AgentOutput[] = [
      {
        agentId: "researcher",
        agentName: "Riley",
        role: "Researcher",
        content: "Here are my research findings about AI...",
      },
    ];

    const envelope = assembleAgentHandoff(morgan, "Write a blog post about AI", history, priorOutputs);
    expect(envelope.systemPrompt).toBe(morgan.systemPrompt);
    // Subsequent agents get a single constructed message (no history)
    expect(envelope.messages).toHaveLength(1);
    expect(envelope.messages[0].role).toBe("user");
    // The constructed message includes the original request
    expect(envelope.messages[0].content).toContain("Write a blog post about AI");
    // And includes prior agent output with attribution
    expect(envelope.messages[0].content).toContain("Riley");
    expect(envelope.messages[0].content).toContain("Here are my research findings about AI...");
  });

  it("includes all prior outputs for the third agent", () => {
    const priorOutputs: AgentOutput[] = [
      { agentId: "researcher", agentName: "Riley", role: "Researcher", content: "Research output" },
      { agentId: "writer", agentName: "Morgan", role: "Writer", content: "Draft output" },
    ];

    const casey = contentTeam.agents[2];
    const envelope = assembleAgentHandoff(casey, "Write a blog post", history, priorOutputs);
    expect(envelope.messages[0].content).toContain("Research output");
    expect(envelope.messages[0].content).toContain("Draft output");
    expect(envelope.messages[0].content).toContain("Riley");
    expect(envelope.messages[0].content).toContain("Morgan");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run:
```bash
npm test -- src/lib/orchestrator/__tests__/prompt-assembler
```

Expected: FAIL — module not found.

- [ ] **Step 3: Write the prompt assembler**

Create `src/lib/orchestrator/prompt-assembler.ts`:

```typescript
import type { AgentTemplate, AgentOutput, ChatMessage, HandoffEnvelope } from "./types";

/**
 * Build a handoff envelope for a direct answer (no team).
 */
export function assembleDirectHandoff(
  directPrompt: string,
  message: string,
  history: ChatMessage[],
): HandoffEnvelope {
  return {
    systemPrompt: directPrompt,
    messages: [...history, { role: "user", content: message }],
  };
}

/**
 * Build a handoff envelope for an agent call.
 *
 * First agent (no prior outputs): gets conversation history + user message.
 * Subsequent agents: get a single constructed message with the original request
 * and all prior agent outputs, clearly labeled.
 */
export function assembleAgentHandoff(
  agent: AgentTemplate,
  message: string,
  history: ChatMessage[],
  priorOutputs: AgentOutput[],
): HandoffEnvelope {
  if (priorOutputs.length === 0) {
    return {
      systemPrompt: agent.systemPrompt,
      messages: [...history, { role: "user", content: message }],
    };
  }

  const sections = [
    `## Original Request\n${message}`,
    ...priorOutputs.map(
      (output) =>
        `## ${output.agentName}'s ${output.role} Output\n${output.content}`,
    ),
    `## Your Task\nBased on the above, produce your ${agent.role.toLowerCase()} output.`,
  ];

  return {
    systemPrompt: agent.systemPrompt,
    messages: [{ role: "user", content: sections.join("\n\n") }],
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run:
```bash
npm test -- src/lib/orchestrator/__tests__/prompt-assembler
```

Expected: All 5 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/orchestrator/prompt-assembler.ts src/lib/orchestrator/__tests__/prompt-assembler.test.ts
git commit -m "feat: add prompt assembler for agent handoff envelopes"
```

---

### Task 5: Intent Router (TDD)

**Files:**
- Create: `src/lib/orchestrator/__tests__/helpers.ts`
- Create: `src/lib/orchestrator/__tests__/router.test.ts`
- Create: `src/lib/orchestrator/router.ts`

- [ ] **Step 1: Create the mock helper**

Create `src/lib/orchestrator/__tests__/helpers.ts`:

```typescript
import type {
  AgentExecutionModule,
  AgentConfig,
  ChatMessage,
  AgentResult,
} from "../../agent-execution/types";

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
```

- [ ] **Step 2: Write the failing tests**

Create `src/lib/orchestrator/__tests__/router.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { createRouter } from "../router";
import { contentTeam } from "../../templates/content-team";
import { createMockAgentExecution } from "./helpers";

function mockRouterResponse(intent: string, agentId?: string) {
  return createMockAgentExecution({
    executeAgent: async () => ({
      content: JSON.stringify({ intent, agentId, reasoning: "test" }),
      inputTokens: 10,
      outputTokens: 10,
    }),
  });
}

describe("router", () => {
  it("classifies a simple greeting as direct", async () => {
    const router = createRouter(mockRouterResponse("direct"), contentTeam);
    const result = await router.classifyIntent("Hi there!", []);
    expect(result.intent).toBe("direct");
  });

  it("classifies a writing request as team", async () => {
    const router = createRouter(mockRouterResponse("team"), contentTeam);
    const result = await router.classifyIntent("Write a blog post about climate change", []);
    expect(result.intent).toBe("team");
  });

  it("classifies a proofreading request as single_agent with reviewer", async () => {
    const router = createRouter(mockRouterResponse("single_agent", "reviewer"), contentTeam);
    const result = await router.classifyIntent("Proofread this paragraph", []);
    expect(result.intent).toBe("single_agent");
    expect(result.agentId).toBe("reviewer");
  });

  it("falls back to direct on invalid JSON", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => ({
        content: "I cannot classify this properly",
        inputTokens: 10,
        outputTokens: 10,
      }),
    });
    const router = createRouter(mock, contentTeam);
    const result = await router.classifyIntent("anything", []);
    expect(result.intent).toBe("direct");
  });

  it("falls back to direct on thrown error", async () => {
    const mock = createMockAgentExecution({
      executeAgent: async () => { throw new Error("API error"); },
    });
    const router = createRouter(mock, contentTeam);
    const result = await router.classifyIntent("anything", []);
    expect(result.intent).toBe("direct");
  });

  it("uses Haiku model for classification", async () => {
    let capturedModel: string | undefined;
    const mock = createMockAgentExecution({
      executeAgent: async (config) => {
        capturedModel = config.model;
        return {
          content: JSON.stringify({ intent: "direct", reasoning: "test" }),
          inputTokens: 10,
          outputTokens: 10,
        };
      },
    });
    const router = createRouter(mock, contentTeam);
    await router.classifyIntent("Hello", []);
    expect(capturedModel).toBe("claude-haiku-4-5-20251001");
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run:
```bash
npm test -- src/lib/orchestrator/__tests__/router
```

Expected: FAIL — module not found.

- [ ] **Step 4: Write the router**

Create `src/lib/orchestrator/router.ts`:

```typescript
import type { AgentExecutionModule } from "../agent-execution/types";
import type { RouteDecision, TeamTemplate } from "./types";

const ROUTER_MODEL = "claude-haiku-4-5-20251001" as const;

export function createRouter(agentExecution: AgentExecutionModule, team: TeamTemplate) {
  const agentDescriptions = team.agents
    .map((a) => `- ${a.id} (${a.name}): ${a.role}`)
    .join("\n");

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

Respond with ONLY valid JSON, no other text:
{"intent": "direct", "agentId": null, "reasoning": "brief explanation"}`;

  async function classifyIntent(
    message: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
  ): Promise<RouteDecision> {
    try {
      const result = await agentExecution.executeAgent(
        { systemPrompt, model: ROUTER_MODEL, maxTokens: 256 },
        [...history.slice(-6), { role: "user" as const, content: message }],
      );

      const parsed = JSON.parse(result.content);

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

  return { classifyIntent };
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run:
```bash
npm test -- src/lib/orchestrator/__tests__/router
```

Expected: All 6 tests PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/orchestrator/router.ts src/lib/orchestrator/__tests__/router.test.ts src/lib/orchestrator/__tests__/helpers.ts
git commit -m "feat: add Haiku-powered intent router with fallback to direct"
```

---

### Task 6: Orchestrator Module (TDD)

**Files:**
- Create: `src/lib/orchestrator/__tests__/orchestrator.test.ts`
- Create: `src/lib/orchestrator/index.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/orchestrator/__tests__/orchestrator.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { createOrchestrator } from "../index";
import { contentTeam } from "../../templates/content-team";
import { createMockAgentExecution } from "./helpers";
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

    const orchestrator = createOrchestrator({ agentExecution: mock, team: contentTeam });
    const events = await collectEvents(orchestrator.handleMessage("Hi!", []));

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

    const orchestrator = createOrchestrator({ agentExecution: mock, team: contentTeam });
    const events = await collectEvents(orchestrator.handleMessage("Proofread this", []));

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

    const orchestrator = createOrchestrator({ agentExecution: mock, team: contentTeam });
    const events = await collectEvents(orchestrator.handleMessage("Write a blog post", []));

    // Should have 3 agent cycles
    const agentStarts = events.filter((e) => e.type === "agent_start");
    expect(agentStarts).toHaveLength(3);
    expect(agentStarts[0]).toEqual({ type: "agent_start", agent: "Riley", role: "Researcher" });
    expect(agentStarts[1]).toEqual({ type: "agent_start", agent: "Morgan", role: "Writer" });
    expect(agentStarts[2]).toEqual({ type: "agent_start", agent: "Casey", role: "Reviewer" });

    // Should have 3 agent_done events
    const agentDones = events.filter((e) => e.type === "agent_done");
    expect(agentDones).toHaveLength(3);

    // Should have status messages for each agent
    const statuses = events.filter((e) => e.type === "status" && e.content !== "Thinking...");
    expect(statuses).toHaveLength(3);

    // Final event is done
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

    const orchestrator = createOrchestrator({ agentExecution: mock, team: contentTeam });
    await collectEvents(orchestrator.handleMessage("Write about dogs", []));

    // First agent (Riley) gets the raw user message
    expect(capturedMessages[0].userContent).toBe("Write about dogs");

    // Second agent (Morgan) gets a constructed message with Riley's output
    expect(capturedMessages[1].userContent).toContain("Write about dogs");
    expect(capturedMessages[1].userContent).toContain("Research findings");
    expect(capturedMessages[1].userContent).toContain("Riley");

    // Third agent (Casey) gets both prior outputs
    expect(capturedMessages[2].userContent).toContain("Research findings");
    expect(capturedMessages[2].userContent).toContain("Written article");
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

    const orchestrator = createOrchestrator({ agentExecution: mock, team: contentTeam });
    const events = await collectEvents(orchestrator.handleMessage("Hello", []));

    const errorEvent = events.find((e) => e.type === "error");
    expect(errorEvent).toBeDefined();
    expect(events[events.length - 1]).toEqual({ type: "done" });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run:
```bash
npm test -- src/lib/orchestrator/__tests__/orchestrator
```

Expected: FAIL — module not found.

- [ ] **Step 3: Write the orchestrator**

Create `src/lib/orchestrator/index.ts`:

```typescript
import type { AgentExecutionModule, ChatMessage } from "../agent-execution/types";
import type {
  OrchestratorModule,
  OrchestratorEvent,
  TeamTemplate,
  AgentOutput,
} from "./types";
import { createRouter } from "./router";
import { assembleAgentHandoff, assembleDirectHandoff } from "./prompt-assembler";
import { directAnswerPrompt } from "../templates/content-team";

const ROLE_VERBS: Record<string, string> = {
  Researcher: "researching",
  Writer: "writing",
  Reviewer: "reviewing",
};

interface OrchestratorDeps {
  agentExecution: AgentExecutionModule;
  team: TeamTemplate;
}

export function createOrchestrator({
  agentExecution,
  team,
}: OrchestratorDeps): OrchestratorModule {
  const router = createRouter(agentExecution, team);

  async function* handleMessage(
    message: string,
    history: ChatMessage[],
  ): AsyncIterable<OrchestratorEvent> {
    yield { type: "status", content: "Thinking..." };

    const decision = await router.classifyIntent(message, history);

    try {
      if (decision.intent === "direct") {
        yield* handleDirect(message, history);
      } else if (decision.intent === "single_agent") {
        yield* handleSingleAgent(decision.agentId, message, history);
      } else {
        yield* handleTeam(message, history);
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
  ): AsyncIterable<OrchestratorEvent> {
    const envelope = assembleDirectHandoff(directAnswerPrompt, message, history);
    yield { type: "agent_start", agent: "Trellis", role: "Assistant" };

    for await (const chunk of agentExecution.streamAgent(
      { systemPrompt: envelope.systemPrompt },
      envelope.messages,
    )) {
      yield { type: "text", content: chunk };
    }

    yield { type: "agent_done", agent: "Trellis" };
  }

  async function* handleSingleAgent(
    agentId: string | undefined,
    message: string,
    history: ChatMessage[],
  ): AsyncIterable<OrchestratorEvent> {
    const agent = team.agents.find((a) => a.id === agentId) ?? team.agents[0];
    const envelope = assembleAgentHandoff(agent, message, history, []);
    const verb = ROLE_VERBS[agent.role] ?? "working";

    yield { type: "status", content: `${agent.name} is ${verb}...`, agent: agent.name };
    yield { type: "agent_start", agent: agent.name, role: agent.role };

    for await (const chunk of agentExecution.streamAgent(
      { systemPrompt: envelope.systemPrompt, model: agent.model },
      envelope.messages,
    )) {
      yield { type: "text", content: chunk };
    }

    yield { type: "agent_done", agent: agent.name };
  }

  async function* handleTeam(
    message: string,
    history: ChatMessage[],
  ): AsyncIterable<OrchestratorEvent> {
    const outputs: AgentOutput[] = [];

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

      outputs.push({
        agentId: agent.id,
        agentName: agent.name,
        role: agent.role,
        content: fullContent,
      });
    }
  }

  return { handleMessage };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run:
```bash
npm test -- src/lib/orchestrator/__tests__/orchestrator
```

Expected: All 5 tests PASS.

- [ ] **Step 5: Run full test suite**

Run:
```bash
npm test
```

Expected: All tests across all files PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/orchestrator/index.ts src/lib/orchestrator/__tests__/orchestrator.test.ts
git commit -m "feat: add orchestrator module with intent routing and team execution"
```

---

### Task 7: Composition Root

**Files:**
- Create: `src/lib/modules.ts`

- [ ] **Step 1: Create the composition root**

Create `src/lib/modules.ts`:

```typescript
import { createAgentExecutionModule } from "./agent-execution";
import { createOrchestrator } from "./orchestrator";
import { contentTeam } from "./templates/content-team";

const agentExecution = createAgentExecutionModule();

const orchestrator = createOrchestrator({
  agentExecution,
  team: contentTeam,
});

export { orchestrator, agentExecution };
```

- [ ] **Step 2: Type-check**

Run:
```bash
npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/modules.ts
git commit -m "feat: add composition root wiring orchestrator + agent-execution"
```

---

### Task 8: Update API Route

**Files:**
- Modify: `src/app/api/chat/route.ts`

- [ ] **Step 1: Rewrite the route to use the orchestrator**

Replace the full contents of `src/app/api/chat/route.ts` with:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { orchestrator } from "@/lib/modules";
import type { ChatMessage } from "@/lib/agent-execution/types";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { message: string; history?: ChatMessage[] };

  if (!body.message || typeof body.message !== "string") {
    return NextResponse.json(
      { error: "Message is required" },
      { status: 400 },
    );
  }

  const history: ChatMessage[] = body.history ?? [];

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of orchestrator.handleMessage(body.message, history)) {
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

- [ ] **Step 2: Type-check**

Run:
```bash
npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/chat/route.ts
git commit -m "feat: route chat through orchestrator instead of direct agent-execution"
```

---

### Task 9: Update ChatPanel for Multi-Agent Streaming

**Files:**
- Modify: `src/components/chat/ChatPanel.tsx`

This is the largest change. The ChatPanel needs to handle new SSE event types and create multiple message bubbles during team execution.

- [ ] **Step 1: Rewrite ChatPanel**

Replace the full contents of `src/components/chat/ChatPanel.tsx` with:

```tsx
"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Markdown from "react-markdown";
import { MessageInput } from "./MessageInput";

interface Message {
  id: string;
  role: "user" | "assistant" | "status";
  content: string;
  agent?: string;
  agentRole?: string;
}

/** Turn raw API/HTTP errors into friendly messages */
function friendlyError(error: unknown): string {
  if (error instanceof Error) {
    const msg = error.message;
    if (msg.includes("401") || msg.includes("authentication"))
      return "I couldn't connect — the API key may be invalid. Check your .env.local file and restart the server.";
    if (msg.includes("402") || msg.includes("billing") || msg.includes("credit"))
      return "It looks like the API account needs credits. Add billing at console.anthropic.com and try again.";
    if (msg.includes("429") || msg.includes("rate"))
      return "We're sending too many messages too fast. Wait a moment and try again.";
    if (msg.includes("500") || msg.includes("529"))
      return "Claude's servers are having a moment. Try again in a few seconds.";
    if (msg.includes("Failed to fetch") || msg.includes("NetworkError"))
      return "Couldn't reach the server. Make sure the dev server is running (npm run dev).";
  }
  return "Something went wrong. Try sending your message again.";
}

export function ChatPanel() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasStartedResponse, setHasStartedResponse] = useState(false);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 150;
    if (isNearBottom) {
      requestAnimationFrame(() => {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      });
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const handleSend = useCallback(
    async (content: string) => {
      const userMessage: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content,
      };

      setMessages((prev) => [...prev, userMessage]);
      setIsLoading(true);
      setHasStartedResponse(false);

      // Build conversation history — exclude status items, merge consecutive assistant messages
      const history = messages
        .filter((m) => m.role !== "status")
        .reduce<Array<{ role: "user" | "assistant"; content: string }>>((acc, m) => {
          if (m.role === "user") {
            acc.push({ role: "user", content: m.content });
          } else if (m.role === "assistant" && m.content) {
            const last = acc[acc.length - 1];
            if (last && last.role === "assistant") {
              last.content += `\n\n${m.content}`;
            } else {
              acc.push({ role: "assistant", content: m.content });
            }
          }
          return acc;
        }, []);

      // Track current agent message for streaming
      let currentAgentId: string | null = null;
      let accumulated = "";
      let rafId: number | null = null;
      let needsFlush = false;

      const flushToState = () => {
        rafId = null;
        if (!needsFlush || !currentAgentId) return;
        needsFlush = false;
        const snapshot = accumulated;
        const id = currentAgentId;
        setMessages((prev) =>
          prev.map((m) => (m.id === id ? { ...m, content: snapshot } : m)),
        );
      };

      const scheduleFlush = () => {
        needsFlush = true;
        if (rafId === null) {
          rafId = requestAnimationFrame(flushToState);
        }
      };

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: content, history }),
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const reader = res.body?.getReader();
        const decoder = new TextDecoder();
        if (!reader) throw new Error("No response stream");

        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";

          for (const event of events) {
            const line = event.trim();
            if (!line.startsWith("data: ")) continue;

            const json = JSON.parse(line.slice(6));

            if (json.type === "status" && json.agent) {
              setHasStartedResponse(true);
              setMessages((prev) => [
                ...prev,
                { id: crypto.randomUUID(), role: "status", content: json.content },
              ]);
            } else if (json.type === "agent_start") {
              setHasStartedResponse(true);
              const newId = crypto.randomUUID();
              currentAgentId = newId;
              accumulated = "";
              setMessages((prev) => [
                ...prev,
                {
                  id: newId,
                  role: "assistant",
                  content: "",
                  agent: json.agent,
                  agentRole: json.role,
                },
              ]);
            } else if (json.type === "text") {
              accumulated += json.content;
              scheduleFlush();
            } else if (json.type === "error") {
              const errorId = currentAgentId ?? crypto.randomUUID();
              if (!currentAgentId) {
                setMessages((prev) => [
                  ...prev,
                  {
                    id: errorId,
                    role: "assistant",
                    content: friendlyError(new Error(json.content)),
                    agent: "System",
                  },
                ]);
              } else {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === errorId
                      ? { ...m, content: m.content || friendlyError(new Error(json.content)), agent: m.content ? m.agent : "System" }
                      : m,
                  ),
                );
              }
            }
            // agent_done and done are handled by the finally block (isLoading = false)
          }
        }

        // Final flush
        if (rafId !== null) cancelAnimationFrame(rafId);
        flushToState();
      } catch (error) {
        if (!currentAgentId) {
          setMessages((prev) => [
            ...prev,
            {
              id: crypto.randomUUID(),
              role: "assistant",
              content: friendlyError(error),
              agent: "System",
            },
          ]);
        }
      } finally {
        setIsLoading(false);
        setHasStartedResponse(false);
      }
    },
    [messages],
  );

  return (
    <div className="flex flex-col h-full">
      <div ref={scrollAreaRef} className="flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.length === 0 && !isLoading && (
            <div className="flex flex-col items-center justify-center h-full min-h-[50vh] text-center space-y-3">
              <p className="font-[family-name:var(--font-display)] text-2xl font-semibold text-accent-primary">
                Trellis
              </p>
              <p className="text-text-secondary text-base">
                Send a message to get started.
              </p>
            </div>
          )}

          {messages.map((msg) => (
            <div key={msg.id}>
              {msg.role === "status" ? (
                <p className="text-sm italic text-text-secondary py-1 pl-1">
                  {msg.content}
                </p>
              ) : (
                <div className="space-y-1">
                  {msg.role === "assistant" && msg.agent && (
                    <p className="text-xs font-medium text-text-secondary pl-1">
                      {msg.agent}
                      {msg.agentRole && msg.agent !== "Trellis"
                        ? ` · ${msg.agentRole}`
                        : ""}
                    </p>
                  )}

                  <div
                    className={
                      msg.role === "user"
                        ? "ml-auto max-w-[80%] rounded-2xl rounded-br-md bg-accent-primary text-bg-primary px-4 py-3"
                        : "max-w-[80%] rounded-2xl rounded-bl-md bg-bg-surface px-4 py-3 text-text-primary"
                    }
                  >
                    {msg.role === "assistant" && !msg.content && isLoading ? (
                      <div className="flex gap-1.5 py-1">
                        <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse" />
                        <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:150ms]" />
                        <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:300ms]" />
                      </div>
                    ) : msg.role === "assistant" ? (
                      <div
                        className="prose prose-sm max-w-none text-[15px] leading-relaxed
                                    prose-p:my-2 prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5
                                    prose-strong:text-text-primary prose-headings:text-text-primary
                                    prose-a:text-accent-primary"
                      >
                        <Markdown>{msg.content}</Markdown>
                      </div>
                    ) : (
                      <p className="text-[15px] leading-relaxed whitespace-pre-wrap">
                        {msg.content}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}

          {/* Loading indicator before any agent has started */}
          {isLoading && !hasStartedResponse && (
            <div className="space-y-1">
              <div className="max-w-[80%] rounded-2xl rounded-bl-md bg-bg-surface px-4 py-3">
                <div className="flex gap-1.5 py-1">
                  <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse" />
                  <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:150ms]" />
                  <span className="w-2 h-2 rounded-full bg-text-secondary/40 animate-pulse [animation-delay:300ms]" />
                </div>
              </div>
            </div>
          )}

          <div className="h-1" />
        </div>
      </div>

      <MessageInput onSend={handleSend} disabled={isLoading} />
    </div>
  );
}
```

- [ ] **Step 2: Type-check**

Run:
```bash
npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/components/chat/ChatPanel.tsx
git commit -m "feat: ChatPanel handles multi-agent streaming with status messages and attribution"
```

---

### Task 10: End-to-End Verification

**Files:** None (manual testing)

- [ ] **Step 1: Run the full test suite**

Run:
```bash
npm test
```

Expected: All tests PASS.

- [ ] **Step 2: Start the dev server**

Run:
```bash
npm run dev
```

Expected: Server starts without errors on `http://localhost:3000`.

- [ ] **Step 3: Test a simple question (direct intent)**

Open `http://localhost:3000/chat` in a browser.

Send: "What's the capital of France?"

Expected:
- Loading dots appear briefly
- Response streams in a single bubble attributed to "Trellis"
- No status messages between agents
- Response is quick and direct

- [ ] **Step 4: Test a complex request (team intent)**

Send: "Write me a short blog post about why remote work is the future"

Expected:
- Loading dots appear briefly
- Status text appears: "Riley is researching..."
- Riley's research output streams in a bubble labeled "Riley · Researcher"
- Status text: "Morgan is writing..."
- Morgan's draft streams in a bubble labeled "Morgan · Writer"
- Status text: "Casey is reviewing..."
- Casey's final output streams in a bubble labeled "Casey · Reviewer"
- All three outputs are visible in the chat

- [ ] **Step 5: Test conversation continuity**

After the team response, send: "Can you make it shorter?"

Expected:
- The follow-up is handled (either by team or direct)
- Previous conversation context is maintained
- No errors from history handling

- [ ] **Step 6: Build check**

Run:
```bash
npm run build
```

Expected: Build succeeds with no errors.

- [ ] **Step 7: Final commit**

If any fixes were needed during verification, commit them:
```bash
git add -A
git commit -m "fix: address issues found during Phase 4 end-to-end testing"
```
