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
import { createEnricher } from "./memory/enrichment";
import { createReconciler } from "./memory/reconciliation";
import { createConsolidator } from "./memory/consolidation";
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
// Sprint M Piece 1: A-MEM enrichment. Memory module owns the enrichment
// logic (memory/enrichment.ts) but takes the agentExecution dependency from
// the composition root — preserves Layer 2 isolation (memory module's
// implementation never imports from agent-execution).
const memoryEnricher = createEnricher({ agentExecution });
// Sprint M Piece 2: Mem0-style reconciliation on save. Same wiring pattern
// as the enricher — memory/reconciliation.ts owns the Sonnet decision +
// audit logic; modules.ts hands it agentExecution + db.
const memoryReconciler = createReconciler({ agentExecution, db });
// Sprint M Piece 4: reflection / consolidation. Generalizes accumulated
// raw memories into higher-tier consolidated rules. Triggers fire from
// reviewOutputsStep (active-topic + volume) AND the cron route
// (24h backstop).
const memoryConsolidator = createConsolidator({ agentExecution });
const memoryModule = createMemoryModule(
  db,
  embeddingModule,
  memoryEnricher,
  memoryReconciler,
  memoryConsolidator,
);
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
