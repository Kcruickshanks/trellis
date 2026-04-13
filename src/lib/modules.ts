import { createAgentExecutionModule } from "./agent-execution";
import { createDb } from "./db";
import { createUserModule } from "./user";
import { createTeamModule } from "./team";
import { createConversationModule } from "./conversation";
import { createAgentManagementModule } from "./agent-management";
import { createContextProfileModule } from "./context-profile";
import { createEmbeddingModule } from "./embedding";
import { createSessionModule } from "./session";
import { createMemoryModule } from "./memory";
import { createToolsModule } from "./tools";
import { createProjectModule } from "./project";
import { createWorkflowModule } from "./workflow";
import { createOrchestrator } from "./orchestrator";
import { buildDirectAnswerPrompt } from "./templates/content-team";
import type { TeamTemplate } from "./shared-types/team";
import type { ConversationModule } from "./conversation/types";

const db = createDb();
const agentExecution = createAgentExecutionModule();
const userModule = createUserModule(db);
const teamModule = createTeamModule(db);
const conversationModule = createConversationModule(db);
const agentManagementModule = createAgentManagementModule(db, agentExecution);
const contextProfileModule = createContextProfileModule(db);
const embeddingModule = createEmbeddingModule();
const sessionModule = createSessionModule(db);
const memoryModule = createMemoryModule(db, embeddingModule);
const toolsModule = createToolsModule();
const projectModule = createProjectModule(db);
const workflowModule = createWorkflowModule(db);

/**
 * Create an orchestrator for a specific team.
 * Called per-request since teams differ per user.
 */
function createOrchestratorForTeam(team: TeamTemplate, conversation: ConversationModule) {
  const directAnswerPrompt = buildDirectAnswerPrompt(team);
  return createOrchestrator({
    agentExecution,
    team,
    directAnswerPrompt,
    conversation,
    contextProfile: contextProfileModule,
    session: sessionModule,
    memory: memoryModule,
    tools: toolsModule,
    workflow: workflowModule,
  });
}

export {
  agentExecution,
  userModule,
  teamModule,
  conversationModule,
  agentManagementModule,
  contextProfileModule,
  sessionModule,
  memoryModule,
  toolsModule,
  projectModule,
  workflowModule,
  createOrchestratorForTeam,
};
