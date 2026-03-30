# Phase 4: Hardcoded Team + Orchestrator — Design Spec

## Overview

Phase 4 transforms Trellis from a single-chatbot into a multi-agent platform. A hardcoded "Content Team" of three specialist agents works behind the scenes, coordinated by an orchestrator that routes user messages intelligently. Simple questions get fast direct answers; complex requests trigger the full team pipeline with visible agent attribution.

## Product Model

The user interacts with **one team lead** — their primary AI contact. The team lead either answers directly or delegates to specialist agents. The user never picks which agent to talk to. Specialists are the team lead's team, not the user's.

For Phase 4, the team lead is implicit (the orchestrator plays this role). In Phase 6, the user will create a named team lead via The Interview.

## 1. Hardcoded Content Team

**File:** `src/lib/templates/content-team.ts`

Three agents with pipeline-aware system prompts:

| Agent | Name | Role | What it does |
|-------|------|------|-------------|
| Researcher | Riley | Research & analysis | Gathers facts, identifies key points, structures findings |
| Writer | Morgan | Writing & synthesis | Takes research and crafts polished prose |
| Reviewer | Casey | Review & polish | Reviews draft for accuracy, clarity, completeness; produces final output |

**Execution order:** Riley → Morgan → Casey (always sequential for Phase 4).

Each agent config:
```typescript
interface AgentTemplate {
  id: string;           // e.g. "researcher"
  name: string;         // e.g. "Riley"
  role: string;         // e.g. "Researcher"
  systemPrompt: string; // Pipeline-aware prompt
  model: string;        // "claude-sonnet-4-20250514" for all
}

interface TeamTemplate {
  id: string;
  name: string;
  description: string;
  agents: AgentTemplate[];  // Ordered — defines execution sequence
}
```

**System prompt design:** Each prompt tells the agent what it's receiving and what it should produce. Not generic role descriptions — prompts that are aware of the pipeline position. Example: Morgan's prompt explicitly says "You will receive structured research from a teammate. Use it as the foundation for your writing."

**Direct-answer prompt:** A separate general-purpose prompt used when the orchestrator handles simple questions directly (no team activation).

## 2. Orchestrator Types

**File:** `src/lib/orchestrator/types.ts`

```typescript
/** What the intent router returns */
interface RouteDecision {
  intent: "direct" | "single_agent" | "team";
  agentId?: string;     // For single_agent: which one
  reasoning: string;    // For debugging, not shown to users
}

/** What the prompt assembler builds for each agent */
interface HandoffEnvelope {
  systemPrompt: string;
  userMessage: string;         // Constructed message with context
  priorOutputs: AgentOutput[]; // What came before
}

/** One agent's completed output */
interface AgentOutput {
  agentId: string;
  agentName: string;
  role: string;
  content: string;
}

/** What the orchestrator returns for streaming */
interface OrchestratorEvent {
  type: "status" | "agent_start" | "text" | "agent_done" | "done" | "error";
  content?: string;
  agent?: string;
  role?: string;
}

/** The orchestrator module interface */
interface OrchestratorModule {
  handleMessage: (
    message: string,
    history: ChatMessage[],
  ) => AsyncIterable<OrchestratorEvent>;
}
```

## 3. Intent Router

**File:** `src/lib/orchestrator/router.ts`

A single Haiku call that classifies the user's message.

**Three intents:**
- **`direct`** — Greetings, simple factual questions, casual conversation. No team needed.
- **`single_agent`** — Message clearly maps to one specialist (e.g., "proofread this" → Casey). Includes `agentId`.
- **`team`** — Complex, multi-step requests benefiting from research → writing → review.

**Implementation:** Send the user message + a classification prompt to Haiku. Parse structured JSON response. Fall back to `direct` if parsing fails.

**The Haiku prompt includes:**
- Description of each agent's specialty
- Examples of each intent type
- Instruction to return JSON: `{ "intent": "...", "agentId": "...", "reasoning": "..." }`

## 4. Prompt Assembler

**File:** `src/lib/orchestrator/prompt-assembler.ts`

Constructs a HandoffEnvelope for each agent call. This is what makes multi-agent output better than a single prompt.

**For the first agent (Riley):**
- System prompt: Riley's template prompt
- User message: The original user request (passed through directly)

**For subsequent agents (Morgan, Casey):**
- System prompt: Agent's template prompt
- User message: A constructed message containing:
  - The original user request
  - All prior agent outputs, clearly labeled and separated
  - A task-specific instruction for this agent's role in the pipeline

**For direct answers:**
- System prompt: General-purpose team lead prompt
- User message: The original request (no handoff context)

**For single-agent routing:**
- System prompt: That agent's template prompt
- User message: The original request (no prior outputs)

## 5. Orchestrator Module

**File:** `src/lib/orchestrator/index.ts`

Factory function: `createOrchestrator({ agentExecution, team })` → `OrchestratorModule`

**`handleMessage(message, history)` flow:**

1. Yield `status` event: "Thinking..."
2. Call router (Haiku) to classify intent
3. Based on intent:
   - **`direct`:** Yield `agent_start` with no specific agent name (or "Trellis"), stream Sonnet response, yield `agent_done`, yield `done`
   - **`single_agent`:** Yield `agent_start` for that agent, stream its response, yield `agent_done`, yield `done`
   - **`team`:** For each agent in sequence:
     - Yield `status` ("Riley is researching...")
     - Yield `agent_start` for agent
     - Build handoff envelope via prompt-assembler
     - Stream agent response via agent-execution, collecting full output
     - Yield `agent_done`
     - Add output to accumulated results for next agent's handoff
   - Yield `done`

**Key detail:** For team execution, each agent's response is streamed to the user in real time AND accumulated so the next agent's handoff envelope includes it.

## 6. Composition Root

**File:** `src/lib/modules.ts`

```typescript
const agentExecution = createAgentExecutionModule();
const team = contentTeam; // From templates
const orchestrator = createOrchestrator({ agentExecution, team });

export { orchestrator, agentExecution };
```

Single source of truth for module wiring. The API route imports from here.

## 7. SSE Protocol

**File:** `src/app/api/chat/route.ts` (updated)

The route becomes a thin adapter: receives the request, calls `orchestrator.handleMessage()`, and translates `OrchestratorEvent` objects into SSE frames.

**Event types sent to the client:**

| Event | Fields | Purpose |
|-------|--------|---------|
| `status` | `content`, `agent?` | Progress indicator (e.g., "Riley is researching...") |
| `agent_start` | `agent`, `role` | New agent bubble should be created |
| `text` | `content` | Text chunk for current agent's bubble |
| `agent_done` | `agent` | Current agent finished |
| `done` | — | Entire response complete |
| `error` | `content` | Error occurred |

For direct answers (no team), only `text` and `done` events are sent — identical to current behavior. No breaking change for simple responses.

## 8. ChatPanel Updates

**File:** `src/components/chat/ChatPanel.tsx` (updated)

**New SSE event handling:**

- **`agent_start`:** Create a new assistant message bubble attributed to that agent name/role
- **`text`:** Stream into the current (most recent) assistant bubble (same rAF batching as today)
- **`agent_done`:** Mark current bubble as complete
- **`status`:** Show as a subtle inline status element between bubbles (not a full message bubble — something lighter, like italic text with the agent's name)
- **`done`:** Set loading to false
- **No `agent_start` events (direct answer):** Behaves exactly like today — one "Trellis" bubble

**Status message styling:** Small, italic, secondary text color. Not a chat bubble. Something like:
```
Riley is researching...
```
Between agent bubbles, subdued so it doesn't compete with actual content.

## Non-Goals (Explicitly Out of Scope)

- No database persistence (Phase 5)
- No user-created agents or teams (Phase 6)
- No Execution Theater animations (Phase 7)
- No memory system (Phase 7)
- No parallel agent execution (sequential only)
- No retry/fallback logic for failed agent calls
- No conversation branching or agent-to-agent direct communication
