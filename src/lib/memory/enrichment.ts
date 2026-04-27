// src/lib/memory/enrichment.ts
//
// Sprint M Piece 1: A-MEM Write-Time Enrichment.
//
// When a memory is about to be saved, ask Haiku to add three labels:
//   - `category`  — closed-vocab enum (6 values; drift-prevented via tool schema)
//   - `keywords`  — 3-8 free-form descriptive labels (search-side keyword fuel)
//   - `contextDescription` — 1-2 sentence summary surfaced in the Memory tab
//
// Result is consumed by `memory/index.ts:saveMemory` which fires this in
// parallel with the Voyage embedding call (Promise.allSettled). On failure
// (Haiku transient error / malformed JSON / timeout) the function returns
// null and the memory still saves with empty enrichment fields. Memory
// retrieval continues to work via embedding + raw-content keyword; only
// the keywords/category/context_description boost is missing for that row.
//
// This module's single Layer 2 dependency is `agent-execution` (passed via
// the factory) — it does NOT import any other Layer 2 module. The cost
// telemetry RPC is fired by the calling memory module (which owns the db),
// preserving Layer 2 isolation.

import type {
  AgentExecutionModule,
  CustomTool,
  ToolCall,
} from "../agent-execution/types";

/**
 * Closed-vocab category enum. Drift-prevented at write time via the Haiku
 * tool schema (Anthropic enforces enum values at the API level). Adding a
 * 7th category is a deliberate migration decision, not silent drift — see
 * master plan §6.1.
 */
export const MEMORY_CATEGORIES = [
  "voice_and_style",
  "domain_context",
  "factual_preference",
  "process",
  "decision",
  "feedback_pattern",
] as const;

export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export interface EnrichmentResult {
  category: MemoryCategory;
  keywords: string[];
  contextDescription: string;
}

/** Includes token usage so the caller can fire cost telemetry. */
export interface EnrichmentOutput {
  result: EnrichmentResult;
  inputTokens: number;
  outputTokens: number;
}

export interface Enricher {
  /**
   * Run Haiku enrichment on a memory's content. Returns null on any failure
   * (graceful degrade — caller saves the memory with empty enrichment fields).
   */
  enrich(content: string, signal?: AbortSignal): Promise<EnrichmentOutput | null>;
}

export interface EnricherDeps {
  agentExecution: AgentExecutionModule;
  /** Override the Haiku model. Default: env `TRELLIS_MEMORY_ENRICHER_MODEL` or `claude-haiku-4-5-20251001`. */
  model?: string;
}

const DEFAULT_ENRICHER_MODEL = "claude-haiku-4-5-20251001";

/**
 * Forced tool. Schema enforces the closed-vocab category + keyword item
 * count + presence of context description. Anthropic rejects responses that
 * don't match the schema, so Haiku CANNOT free-form a 7th category or omit
 * a required field.
 */
export const SUBMIT_ENRICHMENT_TOOL: CustomTool = {
  name: "submit_enrichment",
  description:
    "Submit the enrichment metadata for the given memory content. The system uses these fields for keyword search, category-based grouping (Piece 4 consolidation), and Memory tab display.",
  input_schema: {
    type: "object",
    properties: {
      category: {
        type: "string",
        enum: [...MEMORY_CATEGORIES],
        description:
          "Pick the SINGLE category that best describes this memory's subject. Categories: " +
          "voice_and_style (tone, format, prose vs bullets, length, AI-ish-ness, em-dash use, voice corrections); " +
          "domain_context (user's industry, role, tools, professional environment, working scope); " +
          "factual_preference (terminology, naming conventions, version specifics, what numbers/labels to use); " +
          "process (methodology, working style, deadlines, source preferences, how-to guidance); " +
          "decision (past architectural calls the user made — Postgres over Mongo, OAuth flow choice, etc.); " +
          "feedback_pattern (meta-observations about how the user gives feedback — revises in batches, asks before approving). " +
          "If the content fits multiple categories, pick the most central. Don't pick 'feedback_pattern' for content corrections — those go in voice_and_style.",
      },
      keywords: {
        type: "array",
        items: { type: "string" },
        minItems: 3,
        maxItems: 8,
        description:
          "3-8 short, descriptive labels that someone could use to find this memory by keyword search. Include the subject (e.g., 'tone', 'voice', 'jargon'), the context (e.g., 'writing', 'Casey', 'blog post'), and any specific terms in the content. Lowercase. Single words or 2-word phrases. No punctuation.",
      },
      contextDescription: {
        type: "string",
        description:
          "1-2 sentence neutral summary of what this memory captures and when/where it applies. Surfaced in the Memory tab notebook. Example: 'User correcting Casey's tone toward casual/jargon-free.' Don't restate the content verbatim; describe the situation.",
      },
    },
    required: ["category", "keywords", "contextDescription"],
  },
};

const ENRICHMENT_PROMPT = `You enrich a single memory record. The memory's content is provided. Use the submit_enrichment tool to return:
- category: pick the closed-vocab enum that best describes the SUBJECT of the memory.
- keywords: 3-8 short descriptive labels that maximize keyword-search recall for this memory later.
- contextDescription: a 1-2 sentence summary of when/where this memory applies, neutral tone.

Be precise. Use the user's actual terminology when present. Don't invent context the memory doesn't carry. If the memory is about how the user wants written output to read, that's voice_and_style. If it's about their industry / role / tools, that's domain_context. If it's about a one-off naming or version preference, that's factual_preference.`;

/**
 * Type guard for the Haiku tool result. Returns true when input is a
 * structurally-valid `EnrichmentResult` (correct types, category in the
 * closed enum, keywords array of strings within the 3-8 bound). Failing
 * this check means Haiku returned something the schema should have
 * prevented — log + return null so the memory still saves.
 */
function parseEnrichmentToolInput(
  input: Record<string, unknown>,
): EnrichmentResult | null {
  const category = input.category;
  const keywords = input.keywords;
  const contextDescription = input.contextDescription;

  if (
    typeof category !== "string" ||
    !MEMORY_CATEGORIES.includes(category as MemoryCategory)
  ) {
    return null;
  }
  if (!Array.isArray(keywords) || keywords.length < 3 || keywords.length > 8) {
    return null;
  }
  for (const k of keywords) {
    if (typeof k !== "string" || k.length === 0) return null;
  }
  if (typeof contextDescription !== "string" || contextDescription.length === 0) {
    return null;
  }
  return {
    category: category as MemoryCategory,
    keywords: keywords as string[],
    contextDescription,
  };
}

export function createEnricher(deps: EnricherDeps): Enricher {
  const { agentExecution } = deps;
  const model =
    deps.model ?? process.env.TRELLIS_MEMORY_ENRICHER_MODEL ?? DEFAULT_ENRICHER_MODEL;

  async function enrich(
    content: string,
    signal?: AbortSignal,
  ): Promise<EnrichmentOutput | null> {
    if (!content || content.trim().length === 0) {
      // Empty content can't be enriched. Don't burn a Haiku call.
      return null;
    }

    try {
      // Wrap as cache-aware systemBlocks per Chunk 0.5 contract. The static
      // prefix is byte-stable across all enrichment calls (cache-friendly);
      // variableSuffix is empty so the system content array reduces to a
      // single cached block. Tools auto-cache via prepareSdkTools (last tool
      // entry gets cache_control: ephemeral).
      const result = await agentExecution.executeAgent(
        {
          systemBlocks: { staticPrefix: ENRICHMENT_PROMPT, variableSuffix: "" },
          model,
          tools: [SUBMIT_ENRICHMENT_TOOL],
          toolChoice: { type: "tool", name: "submit_enrichment" },
          maxTokens: 512,
          signal,
        },
        [{ role: "user", content }],
      );

      const toolCall: ToolCall | undefined = result.toolCalls?.find(
        (t) => t.name === "submit_enrichment",
      );
      if (!toolCall) {
        console.warn("[memory.enricher] no submit_enrichment tool call returned");
        return null;
      }

      const parsed = parseEnrichmentToolInput(toolCall.input);
      if (!parsed) {
        console.warn(
          "[memory.enricher] submit_enrichment input failed schema validation",
        );
        return null;
      }

      return {
        result: parsed,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      };
    } catch (err) {
      // Transient Haiku error / cancellation / network failure / timeout.
      // Don't escalate — the memory still saves with empty enrichment fields.
      console.warn(
        "[memory.enricher] enrich failed:",
        err instanceof Error ? err.message : err,
      );
      return null;
    }
  }

  return { enrich };
}
