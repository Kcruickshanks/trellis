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

/** Function that executes a custom tool and returns the result string */
export type ToolExecutor = (
  toolName: string,
  input: Record<string, unknown>,
) => Promise<string>;

/** Task family within an archetype (e.g., Researcher -> "competitor_research") */
export interface TaskFamily {
  id: string;
  name: string;
  description: string;
  /** Questions specific to this task family (asked during interview) */
  interviewQuestions: string[];
  /** Default Exa/tool configuration for this task family */
  defaultToolConfig?: Record<string, unknown>;
}

/** Tool configuration stored on an agent record */
export interface AgentToolConfig {
  /** Whether this agent gets Anthropic web search */
  webSearch: boolean;
  /** Whether this agent gets Anthropic web fetch */
  webFetch: boolean;
  /** Whether this agent gets Exa search */
  exa: boolean;
  /** Whether this agent gets code execution (required for 20260209 web tool dynamic filtering) */
  codeExecution?: boolean;
  /** Exa-specific configuration from the interview */
  exaConfig?: {
    category?: string;       // "research_paper" | "news" | "company" | etc.
    includeDomains?: string[];
    excludeDomains?: string[];
    searchType?: string;     // "neural" | "auto" | "deep"
  };
}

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
