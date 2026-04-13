import type { AgentExecutionModule } from "../agent-execution/types";
import type { Tool } from "../agent-execution/types";
import type { RouteDecision, TeamTemplate } from "./types";

const ROUTER_MODEL = "claude-haiku-4-5-20251001" as const;

const CLASSIFY_TOOL: Tool = {
  name: "classify_intent",
  description: "Classify the user message intent and select the routing decision.",
  input_schema: {
    type: "object",
    properties: {
      intent: {
        type: "string",
        enum: ["direct", "single_agent", "team"],
        description: "direct = team lead answers; single_agent = one specialist; team = multiple specialists",
      },
      agentId: {
        type: "string",
        description: "Agent ID for single_agent routing. Omit for direct or team.",
      },
      reasoning: {
        type: "string",
        description: "Brief explanation of the routing decision.",
      },
      missingRole: {
        type: "string",
        enum: ["none", "researcher", "writer", "analyst", "strategist", "engineer", "reviewer"],
        description: "The specialist archetype that WOULD handle this task — or part of it — if one existed. Use 'none' only for conversation or when ALL needed roles exist on the team.",
      },
    },
    required: ["intent", "reasoning", "missingRole"],
  },
};

export function createRouter(agentExecution: AgentExecutionModule, team: TeamTemplate) {
  // Only include specialist agents in the router — the team lead handles direct answers, not routing
  const specialists = team.agents.filter((a) => !a.isTeamLead);

  const agentDescriptions = specialists.length > 0
    ? specialists
        .map((a) => {
          let desc = `- ${a.id} (${a.name}): ${a.role}`;
          if (a.domain) desc += ` [${a.domain}]`;
          if (a.personalitySummary) desc += ` — ${a.personalitySummary}`;
          if (a.triggerPhrases && a.triggerPhrases.length > 0) {
            desc += `\n  Triggers: ${a.triggerPhrases.map((p) => `"${p}"`).join(', ')}`;
          }
          return desc;
        })
        .join("\n")
    : "(No specialists on this team yet)";

  const availableRoles = [...new Set(specialists.map((a) => a.role))];
  const roleList = availableRoles.length > 0 ? availableRoles.join(", ") : "(none)";

  const systemPrompt = `You are an intent classifier for a multi-agent AI team.

## Team
${agentDescriptions}

Roles available: ${roleList}

## Archetype Reference
- researcher → research, investigate, look into, find information, study
- writer → write, draft, compose, blog, content, brief, document
- analyst → analyze, data, metrics, numbers, evaluate, assess
- strategist → strategy, plan, roadmap, launch plan, approach
- engineer → build, create, code, implement, develop, design (technical)
- reviewer → review, proofread, check, edit, critique

## How to Classify

First: is the message CONVERSATION or a TASK?

CONVERSATION (greeting, meta-question about the tool, thinking out loud, vague/unclear request):
  intent = "direct", missingRole = "none"
  Meta-questions: "What can you do?", "How does this work?", "Who's on my team?"

IMPORTANT: Questions that need real research or expertise are TASKS, not conversation.
  If the answer would benefit from web search, source investigation, or domain expertise —
  it's a TASK even if phrased as a question.
  Examples: "What are the side effects of X?", "How do I safely do Y?", "What should I know about Z?"

TASK (user wants concrete work done):
  Match on TASK TYPE using the archetype reference above, not topic.

  - Specialist's ROLE matches the task type → "single_agent" (one) or "team" (2+ for distinct parts)
  - No specialist's role matches the task type → "direct" + set missingRole
  - Specialist exists but their role does NOT match the task → "direct" + set missingRole. Do NOT route to a mismatched specialist.
  - Task needs MULTIPLE roles but only some exist → route to the matching specialist + set missingRole for the missing one

CRITICAL: Trigger phrases are HINTS about what a specialist has DONE before, not a FILTER on what they CAN do.
A Researcher can research ANY topic, a Writer can write about ANY topic, an Analyst can analyze ANY data. The role
is the canonical match. NEVER reject a specialist because their trigger phrases happen to be in a different domain
than the user's question. Triggers are supplementary signal only — if the role matches the task type, route to that
specialist regardless of whether the triggers cover the specific topic.

When unsure, default to "direct".

## Examples

- "Research side effects of Yaz" (no Researcher) → direct, missingRole="researcher"
- "Write me a blog post" (no Writer) → direct, missingRole="writer"
- "Build me a landing page" (no Engineer) → direct, missingRole="engineer"
- "Help me plan my product launch" (no Strategist) → direct, missingRole="strategist"
- "Build me a landing page" (only Researcher exists) → direct, missingRole="engineer" (Researcher cannot build)
- "Research X then write a brief" (only Researcher exists) → single_agent (Researcher), missingRole="writer"
- "Analyze Q3 revenue" (Analyst exists) → single_agent, missingRole="none"
- "Hi, what can you do?" → direct, missingRole="none"
- "How should I approach this project?" → direct, missingRole="none"
- "What are the side effects of Yaz?" (no Researcher) → direct, missingRole="researcher"
- "How do I safely come off birth control?" (no Researcher) → direct, missingRole="researcher"
- "What are people saying about this product?" (no Researcher) → direct, missingRole="researcher"
- "Research X then write a report" (both exist) → team, missingRole="none"

# Trigger-domain mismatch counterexamples — these are the rule, not an edge case.
- "Research the best no-code AI platforms" (Researcher exists, triggers all about medical topics) → single_agent (Researcher), missingRole="none". The Researcher's role matches "research" — domain of the triggers is irrelevant.
- "Research customer churn drivers" (Researcher exists, triggers all about academic papers) → single_agent (Researcher), missingRole="none".
- "Write a marketing email" (Writer exists, triggers all about technical docs) → single_agent (Writer), missingRole="none". A Writer writes any topic.
- "Analyze our Q4 sales data" (Analyst exists, triggers all about scientific data) → single_agent (Analyst), missingRole="none".

## Follow-ups (when lastAgentId is present)

When a specialist just produced output and the user responds:

- Revision or redirection → single_agent (use lastAgentId)
  Includes: disagreement, pushback, "I want X not Y", "that's not what I meant",
  "focus more on...", "include real experiences", "don't just give me...",
  asking for a different angle/approach/perspective, dissatisfaction with output
- Different task type entirely → reclassify by new task type
- Pure conversational ("thanks", "great", "interesting") → direct

Key: if the user is reacting TO the specialist's output and wants it changed or
redone differently, that is ALWAYS single_agent — even if phrased as a question.

## Confirmations

If the team lead just proposed specialist work and the user confirms ("ok", "go ahead", "yes"), dispatch to those specialists — not "direct".`;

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
        {
          systemPrompt,
          model: ROUTER_MODEL,
          maxTokens: 256,
          tools: [CLASSIFY_TOOL],
          toolChoice: { type: "tool", name: "classify_intent" },
        },
        // Include more history for better follow-up disambiguation (revision vs. conversational response)
        [...history.slice(-10), { role: "user" as const, content: userContent }],
      );

      const toolCall = result.toolCalls?.[0];
      if (!toolCall || toolCall.name !== "classify_intent") {
        return { intent: "direct", reasoning: "No tool call returned, defaulting to direct" };
      }

      const input = toolCall.input as { intent?: string; agentId?: string; reasoning?: string; missingRole?: string };

      if (!["direct", "single_agent", "team"].includes(input.intent ?? "")) {
        return { intent: "direct", reasoning: "Invalid intent value, defaulting to direct" };
      }

      const intent = input.intent as "direct" | "single_agent" | "team";

      // Structural guard: "single_agent" requires at least 1 specialist
      if (intent === "single_agent" && specialists.length === 0) {
        const guardMissingRole = input.missingRole && input.missingRole !== "none" ? input.missingRole : undefined;
        return { intent: "direct", reasoning: "No specialists — overridden from single_agent", missingRole: guardMissingRole, inputTokens: result.inputTokens, outputTokens: result.outputTokens };
      }

      // Structural guard: "team" requires at least 2 specialists
      if (intent === "team" && specialists.length < 2) {
        const guardMissingRole = input.missingRole && input.missingRole !== "none" ? input.missingRole : undefined;
        return specialists.length === 1
          ? { intent: "single_agent", agentId: specialists[0].id, reasoning: "Only one specialist — downgraded from team", missingRole: guardMissingRole, inputTokens: result.inputTokens, outputTokens: result.outputTokens }
          : { intent: "direct", reasoning: "No specialists — downgraded from team", missingRole: guardMissingRole, inputTokens: result.inputTokens, outputTokens: result.outputTokens };
      }

      // Filter "none" → undefined so downstream code sees missingRole only when a real gap exists
      const missingRole = input.missingRole && input.missingRole !== "none" ? input.missingRole : undefined;

      return {
        intent,
        agentId: input.agentId ?? undefined,
        reasoning: input.reasoning ?? "",
        missingRole,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      };
    } catch {
      return { intent: "direct", reasoning: "Router error, defaulting to direct" };
    }
  }

  return { classifyIntent };
}
