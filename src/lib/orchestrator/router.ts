import type { AgentExecutionModule } from "../agent-execution/types";
import type { RouteDecision, TeamTemplate } from "./types";
import { extractJson } from "./utils";

const ROUTER_MODEL = "claude-haiku-4-5-20251001" as const;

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

  // Build a role list for the prompt so Haiku knows exactly what roles are available
  const availableRoles = [...new Set(specialists.map((a) => a.role))];
  const roleList = availableRoles.join(", ");

  const systemPrompt = `You are an intent classifier for a multi-agent AI team. Your job is to decide how to handle the user's message.

The team consists of these specialists:
${agentDescriptions}

Available roles on this team: ${roleList}
If the user's task requires a role NOT in this list (e.g., they need writing but there is no Writer), route to "direct".

Classify the user's message into one of three intents:

1. "direct" — Simple questions, greetings, factual lookups, casual conversation, OR requests where no specialist's ROLE matches the TASK TYPE. The team lead handles these.
   Examples: "Hi", "What's the capital of France?", "Thanks!", "How are you?"

2. "single_agent" — The message clearly maps to one specialist's ROLE (not just their topic). A Researcher researches. A Writer writes. A Reviewer reviews. Match on what the user is ASKING TO DO, not just what the topic is about.
   Examples: "Proofread this paragraph" → reviewer, "Research the history of X" → researcher

3. "team" — Complex requests that benefit from MULTIPLE specialists collaborating. ONLY use this when you can identify at least 2 specialists from the list above whose ROLES match parts of the task. If the task needs roles that don't exist on the team (e.g., needs a Writer but there's no Writer), route to "direct" instead.
   Examples: "Write me a blog post about..." (only "team" if you have BOTH a researcher AND a writer)

CRITICAL — Task type vs topic matching:
Match on the user's TASK (what they want done), not just the TOPIC. If the user says "write content about X" and you have a Researcher who knows about X but no Writer, route to "direct" — the team lead needs to address the capability gap. Don't send a writing task to a researcher just because they know the topic.

IMPORTANT — Follow-up handling:
If "lastAgentId" is provided, the user's previous message was handled by that agent. Short follow-ups like "make it shorter", "try again", "add more detail", or "change the tone" should route BACK to that same agent (as "single_agent" with that agentId). Only override this if the follow-up clearly asks for a DIFFERENT specialist or a completely new topic.

Respond with ONLY valid JSON, no other text:
{"intent": "direct", "agentId": null, "reasoning": "brief explanation"}`;

  async function classifyIntent(
    message: string,
    history: Array<{ role: "user" | "assistant"; content: string }>,
    lastAgentId?: string,
  ): Promise<RouteDecision> {
    // No specialists → always direct (team lead answers everything)
    if (specialists.length === 0) {
      return { intent: "direct", reasoning: "No specialist agents available" };
    }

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

      const intent = parsed.intent as "direct" | "single_agent" | "team";

      // Structural guard: "team" requires at least 2 specialists
      if (intent === "team" && specialists.length < 2) {
        return specialists.length === 1
          ? { intent: "single_agent", agentId: specialists[0].id, reasoning: "Only one specialist — downgraded from team" }
          : { intent: "direct", reasoning: "No specialists — downgraded from team" };
      }

      return {
        intent,
        agentId: parsed.agentId ?? undefined,
        reasoning: parsed.reasoning ?? "",
      };
    } catch {
      return { intent: "direct", reasoning: "Router error, defaulting to direct" };
    }
  }

  return { classifyIntent };
}

