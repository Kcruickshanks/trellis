import { createAgentExecutionModule } from "./agent-execution";
import { createDb } from "./db";
import { createUserModule } from "./user";
import { createTeamModule } from "./team";
import { createConversationModule } from "./conversation";
import { createAgentManagementModule } from "./agent-management";
import { createContextProfileModule } from "./context-profile";
import { createOrchestrator } from "./orchestrator";
import { buildDirectAnswerPrompt } from "./templates/content-team";
import type { TeamTemplate } from "./shared-types/team";
import type { ConversationModule } from "./conversation/types";

const db = createDb();
const agentExecution = createAgentExecutionModule();
const userModule = createUserModule(db);
const teamModule = createTeamModule(db);
const conversationModule = createConversationModule(db);
const agentManagementModule = createAgentManagementModule(db);
const contextProfileModule = createContextProfileModule(db);

/**
 * Create an orchestrator for a specific team.
 * Called per-request since teams differ per user (and will differ more in Phase 6).
 */
function createOrchestratorForTeam(team: TeamTemplate, conversation: ConversationModule) {
  const directAnswerPrompt = buildDirectAnswerPrompt(team);
  return createOrchestrator({ agentExecution, team, directAnswerPrompt, conversation, contextProfile: contextProfileModule });
}

export {
  agentExecution,
  userModule,
  teamModule,
  conversationModule,
  agentManagementModule,
  contextProfileModule,
  createOrchestratorForTeam,
};
