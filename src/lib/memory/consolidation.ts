// src/lib/memory/consolidation.ts
//
// Sprint M Piece 4: Reflection / Consolidation Loops.
//
// Periodically reads an agent's accumulated raw memories and asks Sonnet to
// generalize them into one or more higher-tier consolidated rules. The 5
// raw "less formal", "drop jargon", "more conversational", "no AI-ish
// openers" memories become ONE consolidated rule like:
//
//   "Casey's drafts should sound like a casual colleague writing, not
//    corporate communication. Drop: 'I'd be delighted to', em-dash
//    chaining, parallel structure. Use: contractions, varied sentence
//    length, concrete language."
//
// Saved with tier='consolidated' + parent_memory_ids=[parents]. Hybrid
// memory search v3 excludes the parents from retrieval (they're history;
// the consolidation IS the current state) and applies a +0.4 boost to
// consolidated rows so they rank above same-recency raw memories.
//
// This module is the DECISION component (the Sonnet call). The CALLER —
// memory/index.ts:consolidateAgent — orchestrates: cooldown check, raw-
// memory fetch, Sonnet call, INSERT loop, cooldown mark. Splitting these
// keeps the module Layer-2 isolated (consolidation.ts only depends on
// agent-execution; doesn't import memory/index.ts).

import type {
  AgentExecutionModule,
  CustomTool,
  ToolCall,
} from "../agent-execution/types";
import { MEMORY_CATEGORIES, type MemoryCategory } from "./enrichment";
import type { Memory, MemoryType } from "./types";

const VALID_MEMORY_TYPES_SET = new Set<MemoryType>([
  "lesson",
  "knowledge",
  "habit",
  "decision",
]);

/** Sonnet's per-consolidation output. Pre-enriched (skips Haiku). */
export interface ConsolidatedMemory {
  content: string;
  type: MemoryType;
  parentMemoryIds: string[];
  keywords: string[];
  category: MemoryCategory;
  contextDescription: string;
  reasoning: string;
}

export interface ConsolidationOutput {
  consolidations: ConsolidatedMemory[];
  inputTokens: number;
  outputTokens: number;
}

export interface ConsolidatorInput {
  /**
   * The raw memories to generalize. Caller pre-fetches via the memory
   * module's `listMemories` (or a dedicated raw-fetch helper) — usually
   * the last 30 days, capped at 50, scoped to (userId, agentId,
   * tier='raw').
   */
  rawMemories: Memory[];
  signal?: AbortSignal;
}

export interface Consolidator {
  /** Exposed so the caller can write it to telemetry / audit. */
  readonly model: string;
  /**
   * Run Sonnet to generalize raw memories into consolidated rules.
   * Returns null on Sonnet failure / empty raw set / malformed schema —
   * caller treats null as "no consolidations this attempt; mark cooldown
   * with consolidations_created=0".
   */
  consolidate(input: ConsolidatorInput): Promise<ConsolidationOutput | null>;
}

export interface ConsolidatorDeps {
  agentExecution: AgentExecutionModule;
  /** Override the Sonnet model. Default: env `TRELLIS_MEMORY_CONSOLIDATOR_MODEL` or `claude-sonnet-4-20250514`. */
  model?: string;
}

const DEFAULT_CONSOLIDATOR_MODEL = "claude-sonnet-4-20250514";

/**
 * Sprint M Piece 4: cooldown between consolidation attempts per
 * (userId, agentId). Prevents thrash if multiple triggers fire in close
 * succession (e.g., user submits 5 corrections in 2 minutes).
 *
 * Tunable via Sprint M.5 telemetry analysis once real-world cadence is
 * observable.
 */
export const CONSOLIDATION_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Volume threshold for triggering consolidation. When the agent has
 * accumulated this many raw memories (across categories), the volume
 * trigger fires regardless of whether the active-topic signal hit.
 */
export const CONSOLIDATION_VOLUME_THRESHOLD = 10;

/**
 * Active-topic threshold. When ≥ this many raw memories share the same
 * category, that category is "actively accumulating" and consolidation
 * fires immediately on the next ADD (subject to cooldown).
 */
export const ACTIVE_TOPIC_THRESHOLD = 3;

/**
 * Minimum raw memory count to attempt consolidation at all. Below this,
 * skip — there's nothing meaningful to generalize.
 */
export const MIN_RAW_FOR_CONSOLIDATION = 3;

/**
 * Quality gate: average importance score floor. Computed from each raw
 * memory's source tier (user_explicit > user_approved > system_detected)
 * + access count + pinned status. Prevents consolidating 10 low-signal
 * system_detected memories that nobody's actually using.
 */
export const QUALITY_GATE_THRESHOLD = 0.3;

/**
 * Compute a per-memory importance score for the quality gate. Higher
 * scores represent stronger user-signal value. Mirrors the recency +
 * importance components of finalScore in `memory/index.ts:computeFinalScore`,
 * but anchored on source provenance (which finalScore uses indirectly via
 * the +0.05 / +0.025 / 0 SQL boosts).
 *
 * Pure function for unit-testability.
 */
export function memoryImportance(memory: Memory): number {
  const sourceWeight =
    memory.source === "user_explicit"
      ? 1.0
      : memory.source === "user_approved"
      ? 0.5
      : 0.1; // system_detected
  const pinnedBoost = memory.pinned ? 0.5 : 0;
  // Logarithmic access scaling so a heavily-used memory (50+ accesses)
  // doesn't dwarf one that's been used a few times.
  const accessScore =
    memory.accessCount > 0 ? Math.min(0.3, Math.log10(memory.accessCount + 1) * 0.15) : 0;
  return sourceWeight + pinnedBoost + accessScore;
}

/**
 * Check whether a set of raw memories meets the quality gate. Computed
 * average importance must clear the threshold.
 */
export function passesQualityGate(rawMemories: Memory[]): boolean {
  if (rawMemories.length === 0) return false;
  const avgImportance =
    rawMemories.reduce((sum, m) => sum + memoryImportance(m), 0) /
    rawMemories.length;
  return avgImportance >= QUALITY_GATE_THRESHOLD;
}

/**
 * Pure trigger evaluation. Returns the trigger reason that fired (or null
 * if none). Used by the caller to decide whether to attempt consolidation
 * after a saveMemory ADD.
 *
 * Active-topic takes precedence (highest signal): when a single category
 * has accumulated ≥ ACTIVE_TOPIC_THRESHOLD raw memories, consolidate
 * immediately. Volume is the secondary trigger: total raw count >=
 * VOLUME_THRESHOLD.
 *
 * Cron route doesn't use this directly — it iterates and runs
 * consolidateAgent unconditionally; cooldown gating in the consolidate
 * flow handles the cron's idempotence.
 */
export function evaluateTrigger(stats: {
  totalRawCount: number;
  sameCategoryCount: number;
}): "active-topic" | "volume" | null {
  if (stats.sameCategoryCount >= ACTIVE_TOPIC_THRESHOLD) return "active-topic";
  if (stats.totalRawCount >= CONSOLIDATION_VOLUME_THRESHOLD) return "volume";
  return null;
}

/** The forced Sonnet tool. Sonnet returns 1+ consolidations per call. */
export const SUBMIT_CONSOLIDATIONS_TOOL: CustomTool = {
  name: "submit_consolidations",
  description:
    "Generalize the supplied raw memories into one or more higher-tier consolidated rules. Each consolidation captures a coherent pattern across N raw parents; raw memories outside any pattern stay raw (omit them).",
  input_schema: {
    type: "object",
    properties: {
      consolidations: {
        type: "array",
        description:
          "1 or more consolidated rules. Each generalizes a subset of the supplied raw memories. NOT every raw memory needs to be consolidated — leave outliers / one-offs as raw.",
        items: {
          type: "object",
          properties: {
            content: {
              type: "string",
              description:
                "The generalized rule. Concise, declarative, in the user's voice. Captures the pattern across the parent memories without losing the specific examples that made the pattern visible.",
            },
            type: {
              type: "string",
              enum: ["lesson", "knowledge", "habit", "decision"],
            },
            parentMemoryIds: {
              type: "array",
              items: { type: "string" },
              minItems: 2,
              description:
                "The ids of the raw memories this consolidation generalizes. MUST be from the supplied raw memories list. At least 2 — a single-memory consolidation has no signal advantage over the raw memory itself.",
            },
            keywords: {
              type: "array",
              items: { type: "string" },
              minItems: 3,
              maxItems: 8,
              description:
                "3-8 short descriptive labels for keyword-search retrieval. Lowercase. Single words or 2-word phrases.",
            },
            category: {
              type: "string",
              enum: [...MEMORY_CATEGORIES],
              description:
                "Closed-vocab category enum, same 6 values as Piece 1's enrichment.",
            },
            contextDescription: {
              type: "string",
              description:
                "1-2 sentence context summary. Surfaced in the Memory tab notebook. Describes when/where this rule applies.",
            },
            reasoning: {
              type: "string",
              description:
                "One sentence explaining why these specific raw memories cluster into one rule. Audit trail for retrospective review.",
            },
          },
          required: [
            "content",
            "type",
            "parentMemoryIds",
            "keywords",
            "category",
            "contextDescription",
            "reasoning",
          ],
        },
      },
    },
    required: ["consolidations"],
  },
};

const CONSOLIDATION_PROMPT = `You generalize an agent's accumulated raw observations about the user into higher-tier rules.

# What you're doing

Each raw memory captures a specific moment of feedback or context (e.g., "less formal", "drop the jargon", "no AI-ish openers"). Individually each one ranks too weakly to surface during retrieval. Your job is to read the agent's accumulated raw memories and write 1 or more CONSOLIDATED rules that capture the underlying pattern across them. The consolidated rule will rank ABOVE the raw memories during retrieval (+0.4 boost) and the raw memories will be excluded from retrieval going forward (preserved as provenance, not as active signal).

# How to consolidate

For each coherent cluster of raw memories that share a theme:

1. Identify what's STRUCTURALLY THE SAME across the cluster. The user might say "less formal" once and "no corporate-speak" another time — same theme, different specifics.
2. Write a consolidated rule that captures the pattern WITHOUT losing the specifics that made it visible. Don't say "user wants casual writing" if the actual pattern is more nuanced — say "Casey's drafts should sound like a casual colleague writing, not corporate communication. Drop: 'I'd be delighted to', em-dash chaining, parallel structure. Use: contractions, varied sentence length, concrete language."
3. Set parentMemoryIds to the ids of the raw memories you generalized. At least 2 ids per consolidation — a single-memory consolidation has no signal advantage over the raw memory itself.
4. Pick the same closed-vocab category the parents share, or the closest one if they vary.
5. Write a 1-sentence reasoning that explains why these specific raw memories cluster into one rule.

Memories that don't fit any pattern (one-offs, outliers) — leave as raw. Don't force consolidation.

# Hard guardrails

- Don't invent rules the parents don't actually support. If 4 raw memories say "casual" and 1 says "actually formal for legal docs", DO NOT consolidate the formal one into a "casual" rule. Either keep them as separate consolidations or leave the formal as raw.
- The consolidated content should be more SPECIFIC than the raw memories combined, not less. Bad: "user has writing preferences." Good: the worked example above.
- Use the user's actual terminology when present. Don't synonymize their words.
- Don't add disclaimers like "based on these observations..." or "it appears that..." — just write the rule directly.

# Output

Use the submit_consolidations tool. May produce multiple consolidations from the input batch (different patterns may emerge in the same set). May produce zero if no clear pattern exists — in that case, return consolidations=[].`;

/**
 * Validate a single consolidation tool result. Returns the parsed
 * `ConsolidatedMemory` when valid, or null when malformed (caller drops
 * with warn-log).
 */
function parseConsolidationItem(
  input: Record<string, unknown>,
  validParentIds: Set<string>,
): ConsolidatedMemory | null {
  const content = input.content;
  if (typeof content !== "string" || content.trim().length === 0) return null;

  const type = input.type;
  if (typeof type !== "string" || !VALID_MEMORY_TYPES_SET.has(type as MemoryType)) {
    return null;
  }

  const parentMemoryIds = input.parentMemoryIds;
  if (!Array.isArray(parentMemoryIds) || parentMemoryIds.length < 2) return null;
  for (const id of parentMemoryIds) {
    if (typeof id !== "string" || !validParentIds.has(id)) return null;
  }

  const keywords = input.keywords;
  if (!Array.isArray(keywords) || keywords.length < 3 || keywords.length > 8) {
    return null;
  }
  for (const k of keywords) {
    if (typeof k !== "string" || k.length === 0) return null;
  }

  const category = input.category;
  if (
    typeof category !== "string" ||
    !MEMORY_CATEGORIES.includes(category as MemoryCategory)
  ) {
    return null;
  }

  const contextDescription = input.contextDescription;
  if (typeof contextDescription !== "string" || contextDescription.length === 0) {
    return null;
  }

  const reasoning = input.reasoning;
  if (typeof reasoning !== "string" || reasoning.length === 0) return null;

  return {
    content: content.trim(),
    type: type as MemoryType,
    parentMemoryIds: parentMemoryIds as string[],
    keywords: keywords as string[],
    category: category as MemoryCategory,
    contextDescription,
    reasoning,
  };
}

function formatRawMemoriesForPrompt(rawMemories: Memory[]): string {
  return rawMemories
    .map((m) => {
      const ageDays = Math.floor(
        (Date.now() - m.createdAt.getTime()) / (1000 * 60 * 60 * 24),
      );
      const cat = m.category ? ` category=${m.category}` : "";
      return `id=${m.id} type=${m.type}${cat} source=${m.source} age=${ageDays}d\n  "${m.content}"`;
    })
    .join("\n\n");
}

export function createConsolidator(deps: ConsolidatorDeps): Consolidator {
  const { agentExecution } = deps;
  const model =
    deps.model ??
    process.env.TRELLIS_MEMORY_CONSOLIDATOR_MODEL ??
    DEFAULT_CONSOLIDATOR_MODEL;

  async function consolidate(
    input: ConsolidatorInput,
  ): Promise<ConsolidationOutput | null> {
    const { rawMemories, signal } = input;
    if (rawMemories.length < MIN_RAW_FOR_CONSOLIDATION) {
      return null;
    }

    try {
      const validParentIds = new Set(rawMemories.map((m) => m.id));
      const userMessage = `# Agent's accumulated raw memories\n\n${formatRawMemoriesForPrompt(rawMemories)}\n\nUse the submit_consolidations tool to generalize coherent patterns into consolidated rules.`;

      const result = await agentExecution.executeAgent(
        {
          systemBlocks: { staticPrefix: CONSOLIDATION_PROMPT, variableSuffix: "" },
          model,
          tools: [SUBMIT_CONSOLIDATIONS_TOOL],
          toolChoice: { type: "tool", name: "submit_consolidations" },
          maxTokens: 4096,
          signal,
        },
        [{ role: "user", content: userMessage }],
      );

      const toolCall: ToolCall | undefined = result.toolCalls?.find(
        (t) => t.name === "submit_consolidations",
      );
      if (!toolCall) {
        console.warn(
          "[memory.consolidator] no submit_consolidations tool call returned",
        );
        return null;
      }

      const rawConsolidations = toolCall.input.consolidations;
      if (!Array.isArray(rawConsolidations)) {
        console.warn(
          "[memory.consolidator] consolidations is not an array",
        );
        return null;
      }

      const consolidations: ConsolidatedMemory[] = [];
      for (const item of rawConsolidations) {
        if (typeof item !== "object" || item === null) continue;
        const parsed = parseConsolidationItem(
          item as Record<string, unknown>,
          validParentIds,
        );
        if (parsed) {
          consolidations.push(parsed);
        } else {
          console.warn(
            "[memory.consolidator] dropping malformed consolidation item",
          );
        }
      }

      // Sonnet may legitimately decide no patterns warrant consolidation;
      // empty array is a valid response. Caller marks cooldown with
      // consolidations_created=0.
      return {
        consolidations,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      };
    } catch (err) {
      console.warn(
        "[memory.consolidator] consolidate failed:",
        err instanceof Error ? err.message : err,
      );
      return null;
    }
  }

  return { model, consolidate };
}
