// src/lib/tools/types.ts

/**
 * A server-side tool executed by Anthropic's infrastructure.
 * Just include in tools array — no client-side execution needed.
 */
export interface ServerTool {
  type: string;   // e.g. "web_search_20260209"
  name: string;   // e.g. "web_search"
  max_uses?: number;
  allowed_callers?: string[];
  allowed_domains?: string[];
  blocked_domains?: string[];
  user_location?: {
    type: "approximate";
    city?: string;
    region?: string;
    country?: string;
    timezone?: string;
  };
  // Web fetch specific
  max_content_tokens?: number;
  citations?: { enabled: boolean };
}

/**
 * A custom tool executed by our code (e.g., Exa search).
 * Uses the standard Anthropic tool format.
 */
export interface CustomTool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

/** Union of all tool types the system can pass to the SDK */
export type AnyTool = ServerTool | CustomTool;

/**
 * Function that executes a custom tool and returns the result string.
 *
 * `signal` propagates from the orchestrator's per-step AbortController so a
 * cancel (user tab close, WDK step abandoned) races the tool's in-flight
 * work. exa-js doesn't yet plumb signal to its internal fetch, so the Exa
 * executor races the promise against the signal via Promise.race — the
 * caller unblocks even if Exa's HTTP call keeps running to completion.
 */
export type ToolExecutor = (
  toolName: string,
  input: Record<string, unknown>,
  signal?: AbortSignal,
) => Promise<string>;

/** Import shared types for local use */
import type { TaskFamily } from "../shared-types/task-family";
import type { AgentToolConfig } from "../shared-types/team";

/** Re-export shared types for backward compatibility */
export type { TaskFamily, AgentToolConfig };

/** Resolved tools ready to pass to agent-execution */
export interface ResolvedTools {
  /** Tools array to pass to the SDK */
  tools: AnyTool[];
  /** Executor for custom tools (Exa etc.) */
  executor: ToolExecutor | undefined;
}

/** The tools module interface */
export interface ToolsModule {
  /** Resolve the tools for a given agent based on archetype and config */
  resolveToolsForAgent(archetype: string | undefined, toolConfig?: AgentToolConfig): ResolvedTools;
  /** Get available task families for an archetype */
  getTaskFamilies(archetypeId: string): TaskFamily[];
  /** Build default tool config from archetype + task family */
  buildDefaultToolConfig(archetypeId: string, taskFamilyId?: string): AgentToolConfig;
}
