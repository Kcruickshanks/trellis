// src/lib/tools/registry.ts
import type { ServerTool, CustomTool, AgentToolConfig, ResolvedTools, ToolExecutor } from "./types";
import { EXA_TOOL_DEFINITION, createExaExecutor } from "./exa";

const WEB_SEARCH_TOOL: ServerTool = {
  type: "web_search_20260209",
  name: "web_search",
  max_uses: 10,
  allowed_callers: ["direct"],
};

const WEB_FETCH_TOOL: ServerTool = {
  type: "web_fetch_20260209",
  name: "web_fetch",
  max_uses: 8,
  max_content_tokens: 50000,
  allowed_callers: ["direct"],
};

/**
 * Check if a toolConfig has any meaningful properties set.
 * An empty object `{}` from the DB should fall through to defaults.
 */
function hasToolConfigProperties(config: AgentToolConfig): boolean {
  return config.webSearch !== undefined || config.webFetch !== undefined || config.exa !== undefined;
}

export function resolveTools(
  archetype: string | undefined,
  toolConfig?: AgentToolConfig,
): ResolvedTools {
  // Fall through to archetype defaults if toolConfig is missing or empty (e.g., `{}` from DB)
  const config = (toolConfig && hasToolConfigProperties(toolConfig))
    ? toolConfig
    : buildDefaultConfig(archetype);
  const tools: (ServerTool | CustomTool)[] = [];
  let executor: ToolExecutor | undefined;

  if (config.webSearch) {
    tools.push(WEB_SEARCH_TOOL);
  }
  if (config.webFetch) {
    tools.push(WEB_FETCH_TOOL);
  }
  if (config.exa) {
    tools.push(EXA_TOOL_DEFINITION);
    executor = createExaExecutor(config.exaConfig);
  }

  return { tools, executor };
}

export function buildDefaultConfig(archetype: string | undefined): AgentToolConfig {
  const base: AgentToolConfig = {
    webSearch: true,
    webFetch: true,
    exa: false,
    codeExecution: false,
  };

  if (archetype === "researcher") {
    return { ...base, exa: true, codeExecution: true, exaConfig: { searchType: "auto" } };
  }

  if (archetype === "analyst") {
    return { ...base, codeExecution: true };
  }

  return base;
}
