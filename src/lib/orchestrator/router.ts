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
        enum: ["researcher", "writer", "analyst", "strategist", "engineer", "reviewer"],
        description: "When routing 'direct' because no specialist matches the task type, set this to the archetype that WOULD handle this task. For example: user asks to write content but no Writer exists → missingRole='writer'. Omit for greetings, questions, casual conversation, or when a specialist IS handling the task.",
      },
    },
    required: ["intent", "reasoning"],
  },
};

export function createRouter(agentExecution: AgentExecutionModule, team: TeamTemplate) {
  // Only include specialist agents in the router — the team lead handles direct answers, not routing
  const specialists = team.agents.filter((a) => !a.isTeamLead);

  const agentDescriptions = specialists
    .map((a) => {
      let desc = `- ${a.id} (${a.name}): ${a.role}`;
      if (a.domain) desc += ` [${a.domain}]`;
      if (a.personalitySummary) desc += ` — ${a.personalitySummary}`;
      if (a.triggerPhrases && a.triggerPhrases.length > 0) {
        desc += `\n  Triggers: ${a.triggerPhrases.map((p) => `"${p}"`).join(', ')}`;
      }
      return desc;
    })
    .join("\n");

  const availableRoles = [...new Set(specialists.map((a) => a.role))];
  const roleList = availableRoles.join(", ");

  const systemPrompt = `You are an intent classifier for a multi-agent AI team. Classify the user's message using the classify_intent tool.

The team consists of these specialists:
${agentDescriptions}

Available roles on this team: ${roleList}

Classification rules:
- "direct": The team lead handles these. Use for ANY of:
  * Greetings, casual conversation, simple factual questions
  * Questions about the team, its capabilities, or how to use it ("how can you help me?", "what can you do?")
  * Planning or strategy discussions where the user is thinking out loud or asking for meta-advice ("how should I approach this?", "what would you suggest?") — but NOT when issuing a concrete task to a Planner/Strategist specialist
  * Open-ended or vague requests that need clarification before assigning to a specialist
  * Conversations about process, workflow, or next steps
  * Any message that is NOT a clear, specific task assignment for a specialist
  * Requests where no specialist's ROLE matches the TASK TYPE

- "single_agent": ONLY when the message is a clear, actionable task that maps to ONE specialist's specific skill. The user must be asking the specialist to DO something concrete (research X, write Y, analyze Z), not just discussing the topic.

- "team": Complex requests that benefit from MULTIPLE specialists collaborating. Only use when you can identify at least 2 specialists whose ROLES match different parts of the task.

DEFAULT RULE: When in doubt, use "direct". The team lead is the conversational partner — specialists are tools called for specific jobs. Most messages should be "direct".

CRITICAL — Match on task type, not topic. "Write content about X" routes to Writer, not Researcher, even if Researcher knows about X. If no specialist's role matches the task type, use "direct" — the team lead will handle it (including suggesting the user create a new specialist for the gap).

Follow-up handling: If lastAgentId is provided in the message prefix:
- Revision requests that match the agent's ROLE ("make the research more detailed", "add more sources") → route back to that agent as single_agent
- But if the follow-up is actually a DIFFERENT task type (e.g., "now write content based on this", "make this sound less AI-like", "can you draft a patient handout?"), that's a new task — classify it by task type, not by who last worked. If no specialist matches the new task type, use "direct".
- Conversational responses ("thanks", "ok great", "how should I use this?", "what else can you do?") → use "direct" (the user is talking to the team lead, not assigning a new task)

Task-plan approval: If the conversation history shows the team lead just described work for specialists to do (e.g., "Ruby should research X", "Crystal will write Y", "Let me get them working on that") and the user responds with a short approval or confirmation ("ok", "go ahead", "do it", "yes", "sounds good", "start"), treat this as a team or single_agent dispatch — not as "direct". The user is confirming they want the described work to actually happen. Use the conversation context to determine which specialists should be involved.`;

  async function classifyIntent(
    message: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
    lastAgentId?: string,
  ): Promise<RouteDecision> {
    // No specialists → always direct
    if (specialists.length === 0) {
      return { intent: "direct", reasoning: "No specialist agents available" };
    }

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

      // Structural guard: "team" requires at least 2 specialists
      if (intent === "team" && specialists.length < 2) {
        return specialists.length === 1
          ? { intent: "single_agent", agentId: specialists[0].id, reasoning: "Only one specialist — downgraded from team", inputTokens: result.inputTokens, outputTokens: result.outputTokens }
          : { intent: "direct", reasoning: "No specialists — downgraded from team", inputTokens: result.inputTokens, outputTokens: result.outputTokens };
      }

      return {
        intent,
        agentId: input.agentId ?? undefined,
        reasoning: input.reasoning ?? "",
        missingRole: input.missingRole ?? undefined,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      };
    } catch {
      return { intent: "direct", reasoning: "Router error, defaulting to direct" };
    }
  }

  return { classifyIntent };
}
