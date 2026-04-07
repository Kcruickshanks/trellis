// src/lib/tools/index.ts
import type { ToolsModule, AgentToolConfig, ResolvedTools, TaskFamily } from "./types";
import { resolveTools, buildDefaultConfig } from "./registry";
import { getTaskFamiliesForArchetype, getTaskFamily } from "../agent-management/task-families";

export function createToolsModule(): ToolsModule {
  function resolveToolsForAgent(
    archetype: string | undefined,
    toolConfig?: AgentToolConfig,
  ): ResolvedTools {
    return resolveTools(archetype, toolConfig);
  }

  function getTaskFamilies(archetypeId: string): TaskFamily[] {
    return getTaskFamiliesForArchetype(archetypeId);
  }

  function buildDefaultToolConfig(archetypeId: string, taskFamilyId?: string): AgentToolConfig {
    const base = buildDefaultConfig(archetypeId);

    if (taskFamilyId) {
      const family = getTaskFamily(archetypeId, taskFamilyId);
      if (family?.defaultToolConfig && base.exa) {
        base.exaConfig = {
          ...base.exaConfig,
          ...family.defaultToolConfig,
        };
      }
    }

    return base;
  }

  return { resolveToolsForAgent, getTaskFamilies, buildDefaultToolConfig };
}

export type { ToolsModule, AgentToolConfig, ResolvedTools } from "./types";
