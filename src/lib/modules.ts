import { createAgentExecutionModule } from "./agent-execution";
import { createOrchestrator } from "./orchestrator";
import { contentTeam } from "./templates/content-team";

const agentExecution = createAgentExecutionModule();

const orchestrator = createOrchestrator({
  agentExecution,
  team: contentTeam,
});

export { orchestrator, agentExecution };
