import type { AgentExecutionModule } from "../agent-execution/types";
import type { RouteDecision, TeamTemplate } from "./types";

const ROUTER_MODEL = "claude-haiku-4-5-20251001" as const;

export function createRouter(agentExecution: AgentExecutionModule, team: TeamTemplate) {
  const agentDescriptions = team.agents
    .map((a) => {
      let desc = `- ${a.id} (${a.name}): ${a.role}`;
      if (a.domain) desc += ` [${a.domain}]`;
      if (a.personalitySummary) desc += ` — ${a.personalitySummary}`;
      return desc;
    })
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

      // Haiku sometimes wraps JSON in markdown fences — extract it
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

  return { classifyIntent };
}

/** Extract JSON from a string that may be wrapped in markdown code fences */
function extractJson(text: string): string {
  // Try raw text first
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) return trimmed;

  // Extract from ```json ... ``` or ``` ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/);
  if (fenceMatch) return fenceMatch[1].trim();

  // Last resort: find first { to last }
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start !== -1 && end > start) return trimmed.slice(start, end + 1);

  return trimmed;
}
