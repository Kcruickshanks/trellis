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
