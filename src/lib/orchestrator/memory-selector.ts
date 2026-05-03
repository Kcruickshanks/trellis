import type { MemoryType, MemoryModule, ScoredMemory } from '../memory/types';

/**
 * Archetype-specific memory type priorities.
 * These priorities encode what types of memories are most relevant to each agent archetype.
 * The orchestrator uses this map to select only the most pertinent memory types for each specialist.
 */
const ARCHETYPE_MEMORY_PRIORITIES: Record<string, MemoryType[]> = {
  researcher: ['knowledge', 'lesson'],
  writer: ['lesson', 'habit'],
  analyst: ['knowledge', 'decision'],
  strategist: ['decision', 'knowledge', 'lesson'],
  engineer: ['knowledge', 'lesson', 'decision'],
  reviewer: ['lesson', 'habit'],
  team_lead: ['habit', 'decision', 'lesson'],
};

/**
 * Default priority order when archetype is unknown or undefined.
 * Broader spectrum ensures less specialized agents get well-rounded context.
 */
const DEFAULT_PRIORITY: MemoryType[] = ['lesson', 'knowledge', 'habit', 'decision'];

/**
 * Hard per-agent memory injection budget in tokens.
 * At ~100-150 tokens per formatted memory, this limits the memory block to ~5-6 memories per agent.
 * Prevents bloating the LLM context while ensuring key memories are available.
 */
export const MEMORY_TOKEN_BUDGET = 800;

/**
 * Selects the most relevant memories for a specific agent, filtering by archetype.
 *
 * The selection process:
 * 1. Look up the archetype's preferred memory types
 * 2. Call searchWithVector with the prioritized types
 * 3. Return results for injection into the agent's system prompt
 *
 * @param memory - The memory module instance
 * @param userId - The user ID for which to retrieve memories
 * @param queryVector - Pre-computed embedding vector of the current query/task
 * @param queryText - The original query text (used for keyword matching)
 * @param archetype - The agent's archetype (e.g., 'researcher', 'writer')
 * @param agentId - Optional agent ID to filter agent-specific memories
 * @returns Scored memories filtered and ranked for this archetype
 */
export async function selectMemoriesForAgent(
  memory: MemoryModule,
  userId: string,
  queryVector: number[],
  queryText: string,
  archetype: string | undefined,
  agentId?: string,
  projectId?: string,
  /**
   * 2026-05-03 auto-eval: when present, the underlying `memory.searchWithVector`
   * fire-and-forget INSERTs a `memory_retrieval_events` row used by the daily
   * memory-judge cron. Dispatch call sites pass `input.trellisRunId`; tests
   * and ad-hoc utility callers omit it.
   */
  workflowRunId?: string,
  /** 2026-05-03 auto-eval: forwarded to the captured event row's embedding_latency_ms. */
  embeddingLatencyMs?: number,
): Promise<ScoredMemory[]> {
  // Look up the priority order for this archetype, fall back to default
  const priorityTypes = ARCHETYPE_MEMORY_PRIORITIES[archetype ?? ''] ?? DEFAULT_PRIORITY;

  // Delegate to the memory module's vector search with the filtered types
  // Project ID enables soft scoping: current project's memories get a boost
  const memories = await memory.searchWithVector(userId, queryVector, queryText, {
    types: priorityTypes,
    agentId,
    projectId,
    limit: 8,
    workflowRunId,
    embeddingLatencyMs,
  });

  return memories;
}
