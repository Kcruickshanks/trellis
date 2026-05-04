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
  /**
   * 2026-05-03 duplicate-prevention: when set, this consolidation
   * SUPERSEDES an existing consolidated memory (id from the supplied
   * `existingConsolidated` set). Caller dismisses the old row + saves the
   * new one with a UNIONED parent_memory_ids set so raw parents remain
   * excluded from retrieval. Use this when the new pattern is a refinement
   * of an existing rule, not a brand-new pattern.
   */
  supersedesConsolidatedId?: string | null;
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
   * the last 30 days, capped at 200, scoped to (userId, agentId,
   * tier='raw').
   */
  rawMemories: Memory[];
  /**
   * 2026-05-03 duplicate-prevention: existing tier='consolidated' memories
   * for this (userId, agentId). Sonnet sees these so it can choose between
   * SUPERSEDE (refining an existing rule) and ADD (genuinely new pattern)
   * instead of always creating new — which over time produces near-duplicate
   * consolidations covering the same theme. Empty array = no existing
   * consolidations for this agent yet (first consolidation pass).
   */
  existingConsolidated?: Memory[];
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
            supersedesConsolidatedId: {
              type: "string",
              description:
                "Optional. When this consolidation REFINES an existing consolidated rule (same theme, new evidence sharpens or extends it), set this to the existing rule's id from the supplied 'Existing consolidated rules' list. Leave unset for genuinely new patterns. The caller will dismiss the old rule and save the new one with merged provenance. Do NOT supersede when the new rule is just adjacent or related — only when it's a stronger version of the SAME pattern.",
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

# Existing consolidated rules — DO NOT DUPLICATE

You will be shown the existing consolidated rules for this agent (under "# Existing consolidated rules"). For each new pattern you identify in the raw memories, decide:

- **SUPERSEDE** — when the new pattern is THE SAME RULE as an existing one with different wording, more examples, or sharper specifics. Set \`supersedesConsolidatedId\` to the existing rule's id.
- **ADD (do not set supersedesConsolidatedId)** — when the new pattern is GENUINELY DIFFERENT from anything in the existing list — different artifact type, different concern, different domain.

## What counts as "the same rule" (treat these as SUPERSEDE)

The single most important test: **does the new rule and the existing rule apply to the SAME ARTIFACT TYPE or SAME ACTIVITY?** If yes, SUPERSEDE. The artifact / activity overrides surface differences in wording or examples.

Examples of SAME (SUPERSEDE):
- Existing: "LinkedIn posts should be 3-5 paragraphs, conversational tone, avoid AI hype"
  New: "LinkedIn posts should be 3-5 paragraphs, focus on practitioner experiences for thought leadership"
  → Both apply to LinkedIn posts. SAME RULE. SUPERSEDE — merge into one rule that includes the strongest specifics from both.
- Existing: "Social media posts should include concrete numbers and friction details, casual tone"
  New: "Social media posts should include concrete cost comparisons and timelines, '\$500→\$150 savings' style examples"
  → Both apply to social media posts. SAME RULE. SUPERSEDE.
- Existing: "Casey writes casual, not corporate."
  New: "Casey's drafts should drop em-dash chaining and AI-ish parallel structure."
  → Both about Casey's writing voice. SAME RULE. SUPERSEDE.
- Existing: "Maya prefers per-quarter data."
  New: "Maya prefers per-quarter data with exec summary skipped."
  → Same data preference. SAME RULE. SUPERSEDE.

Examples of DIFFERENT (ADD):
- Existing: "LinkedIn posts should be 3-5 paragraphs, conversational"
  New: "Twitter threads should be 6-8 tweets, hook-first"
  → LinkedIn ≠ Twitter. Different artifacts. ADD.
- Existing: "Casey writes casual, not corporate."
  New: "Casey's pieces should target 800-1000 words with H2 section breaks."
  → Voice ≠ structure. Different concerns. ADD.

## When in doubt, SUPERSEDE

Two rules covering the same artifact type is the exact failure mode we're trying to prevent — they both surface during retrieval and dilute the signal. **One sharpened rule beats two near-duplicates.** If you're 60% sure the new rule and an existing rule are the same theme, SUPERSEDE — your merged rule will be stronger than either alone.

## Within-batch dedup

If you produce multiple new consolidations in this single response that would all apply to the same artifact type (e.g., two different LinkedIn-post rules), MERGE them into ONE consolidation in your output instead of returning both. The pipeline can't dedupe within a single batch automatically — you must.

# Hard guardrails

- Don't invent rules the parents don't actually support. If 4 raw memories say "casual" and 1 says "actually formal for legal docs", DO NOT consolidate the formal one into a "casual" rule. Either keep them as separate consolidations or leave the formal as raw.
- The consolidated content should be more SPECIFIC than the raw memories combined, not less. Bad: "user has writing preferences." Good: the worked example above.
- Use the user's actual terminology when present. Don't synonymize their words.
- Don't add disclaimers like "based on these observations..." or "it appears that..." — just write the rule directly.
- When superseding, the merged rule MUST preserve all the specific examples and constraints from BOTH the existing rule and the new evidence. Don't summarize away the details.

# Output

Use the submit_consolidations tool. May produce multiple consolidations from the input batch (different patterns may emerge in the same set). May produce zero if no clear pattern exists — in that case, return consolidations=[].`;

/**
 * Validate a single consolidation tool result. Returns the parsed
 * `ConsolidatedMemory` when valid, or null when malformed (caller drops
 * with warn-log).
 *
 * `validSupersedeIds` is the set of existing-consolidated memory ids the
 * tool is allowed to supersede. When Sonnet returns a `supersedesConsolidatedId`
 * outside this set, we drop the field (treat as ADD) rather than rejecting
 * the whole consolidation — the rule itself may still be useful.
 */
function parseConsolidationItem(
  input: Record<string, unknown>,
  validParentIds: Set<string>,
  validSupersedeIds: Set<string>,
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

  // Optional supersedesConsolidatedId. Drop it silently if Sonnet returns an
  // id outside the valid existing-consolidated set — treat as ADD. Don't
  // reject the whole consolidation; the content is still useful.
  let supersedesConsolidatedId: string | null = null;
  const rawSupersede = input.supersedesConsolidatedId;
  if (typeof rawSupersede === "string" && rawSupersede.length > 0) {
    if (validSupersedeIds.has(rawSupersede)) {
      supersedesConsolidatedId = rawSupersede;
    } else {
      console.warn(
        `[memory.consolidator] supersedesConsolidatedId="${rawSupersede}" not in existingConsolidated set; treating as ADD`,
      );
    }
  }

  return {
    content: content.trim(),
    type: type as MemoryType,
    parentMemoryIds: parentMemoryIds as string[],
    keywords: keywords as string[],
    category: category as MemoryCategory,
    contextDescription,
    reasoning,
    supersedesConsolidatedId,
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

/**
 * 2026-05-03 duplicate-prevention: format existing consolidations Sonnet may
 * choose to supersede. Includes id (so Sonnet can reference in the
 * supersedesConsolidatedId field), category, content, parent count, and a
 * relative-age cue. parent_memory_ids are summarized as a count rather than
 * dumped verbatim — Sonnet doesn't need the ids, just the signal that this
 * rule has accumulated evidence.
 */
function formatExistingConsolidatedForPrompt(existing: Memory[]): string {
  if (existing.length === 0) {
    return "(none — this is the first consolidation pass for this agent.)";
  }
  return existing
    .map((m) => {
      const ageDays = Math.floor(
        (Date.now() - m.createdAt.getTime()) / (1000 * 60 * 60 * 24),
      );
      const cat = m.category ? ` category=${m.category}` : "";
      const parentCount = m.parentMemoryIds?.length ?? 0;
      return `id=${m.id} type=${m.type}${cat} parents=${parentCount} age=${ageDays}d\n  "${m.content}"`;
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
    const { rawMemories, existingConsolidated = [], signal } = input;
    if (rawMemories.length < MIN_RAW_FOR_CONSOLIDATION) {
      return null;
    }

    try {
      const validParentIds = new Set(rawMemories.map((m) => m.id));
      const validSupersedeIds = new Set(existingConsolidated.map((m) => m.id));
      const userMessage = `# Agent's accumulated raw memories\n\n${formatRawMemoriesForPrompt(rawMemories)}\n\n# Existing consolidated rules\n\n${formatExistingConsolidatedForPrompt(existingConsolidated)}\n\nUse the submit_consolidations tool. For each new pattern, decide SUPERSEDE (refining an existing rule — set supersedesConsolidatedId) vs ADD (genuinely new pattern — leave supersedesConsolidatedId unset). Prefer SUPERSEDE when in doubt; duplicates are the failure mode we're preventing.`;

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
      const seenSupersedes = new Set<string>();
      for (const item of rawConsolidations) {
        if (typeof item !== "object" || item === null) continue;
        const parsed = parseConsolidationItem(
          item as Record<string, unknown>,
          validParentIds,
          validSupersedeIds,
        );
        if (!parsed) {
          console.warn(
            "[memory.consolidator] dropping malformed consolidation item",
          );
          continue;
        }
        // Defensive dedupe: Sonnet should not propose superseding the SAME
        // existing memory in two separate consolidations within one batch
        // (would race the dismiss-then-save flow). When it happens, drop the
        // duplicate field on subsequent entries (treat as ADD).
        if (parsed.supersedesConsolidatedId) {
          if (seenSupersedes.has(parsed.supersedesConsolidatedId)) {
            console.warn(
              `[memory.consolidator] duplicate supersedesConsolidatedId=${parsed.supersedesConsolidatedId} in batch; treating as ADD`,
            );
            parsed.supersedesConsolidatedId = null;
          } else {
            seenSupersedes.add(parsed.supersedesConsolidatedId);
          }
        }
        consolidations.push(parsed);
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
