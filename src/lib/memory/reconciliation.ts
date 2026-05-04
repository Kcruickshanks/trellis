// src/lib/memory/reconciliation.ts
//
// Sprint M Piece 2: Mem0-style reconciliation on save.
//
// Before persisting a candidate memory, fetch the top-N most-similar
// existing memories and ask Sonnet whether this candidate is genuinely new
// (ADD), a refinement of an existing memory (UPDATE — supersede the old +
// merge content), already covered by an existing memory (NOOP — skip the
// save), or contradicts an existing memory (DELETE — v1 suppressed +
// audited). Like a manager reviewing a feedback note before filing it:
// "is this a new insight, or am I just re-stating something on file?"
//
// This module is the DECISION component. The CALLER (memory/index.ts:
// saveMemory) does the retrieval + branches by action. Audit row insertion
// also lives here — every Sonnet decision is logged for retroactive
// review, even when the action is NOOP.
//
// Per Layer 2 isolation: imports type-only from `../db` (Database type)
// and `../agent-execution/types` (AgentExecutionModule type). No
// implementation cross-imports.

import type { Database } from "../db";
import type {
  AgentExecutionModule,
  CustomTool,
  ToolCall,
} from "../agent-execution/types";
import type { ScoredMemory } from "./types";

/**
 * Sonnet's raw reconciliation actions. v1 suppresses DELETE — the caller
 * converts to a NOOP audit row when `TRELLIS_MEMORY_ALLOW_DELETE !== 'true'`.
 */
export type ReconcileAction = "ADD" | "UPDATE" | "NOOP" | "DELETE";

export interface ReconciliationDecision {
  action: ReconcileAction;
  /** Required for UPDATE / DELETE; optional context for NOOP. */
  targetMemoryId: string | null;
  /** Required for UPDATE — the merged content the new row should carry. */
  mergedContent: string | null;
  /** Always populated. Audited verbatim. */
  reasoning: string;
}

export interface ReconciliationCallOutput {
  decision: ReconciliationDecision;
  inputTokens: number;
  outputTokens: number;
}

export interface ReconcilerInput {
  /** Candidate memory's content. Sonnet decides what to do with it. */
  candidateContent: string;
  /**
   * Top-N already-persisted memories (post-hybrid_memory_search). Sonnet
   * sees their id + content + age — enough to judge "same preference?"
   * without overwhelming the prompt.
   */
  similar: ScoredMemory[];
  /** AbortSignal forwarded to executeAgent. */
  signal?: AbortSignal;
}

export type ReconciliationAuditDecision =
  | "ADD"
  | "UPDATE"
  | "NOOP"
  | "DELETE"
  | "DELETE_SUPPRESSED";

export interface AuditWriteInput {
  userId: string;
  sessionId?: string;
  decision: ReconciliationAuditDecision;
  targetMemoryId: string | null;
  resultingMemoryId: string | null;
  candidateContent: string;
  reasoning: string | null;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface Reconciler {
  /** The model id this reconciler uses. Exposed so the caller can write it to audit rows. */
  readonly model: string;
  /**
   * Run the Sonnet reconcile_memory tool against the candidate + similar
   * memories. Returns null on Haiku/Sonnet failure (graceful degrade — caller
   * defaults to ADD).
   */
  decide(input: ReconcilerInput): Promise<ReconciliationCallOutput | null>;
  /**
   * Write an audit row. Best-effort; logs warning on failure but never throws.
   * Called by saveMemory AFTER the resulting mutation succeeds, so a failed
   * mutation doesn't leave a misleading audit trail.
   */
  writeAudit(input: AuditWriteInput): Promise<void>;
}

export interface ReconcilerDeps {
  agentExecution: AgentExecutionModule;
  db: Database;
  /** Override the Sonnet model. Default: env `TRELLIS_MEMORY_RECONCILER_MODEL` or `claude-sonnet-4-20250514`. */
  model?: string;
}

const DEFAULT_RECONCILER_MODEL = "claude-sonnet-4-20250514";

/**
 * Forced tool. Sonnet returns ONE of ADD / UPDATE / NOOP / DELETE per call;
 * the schema enforces the action enum and the conditional-required fields
 * via the prompt. (JSON schema's conditional `if/then` isn't widely
 * supported by tool-using LLMs, so we validate the conditional requirements
 * in `parseReconcileToolInput` post-hoc and reject malformed responses.)
 */
export const RECONCILE_MEMORY_TOOL: CustomTool = {
  name: "reconcile_memory",
  description:
    "Decide what to do with a candidate memory given the most-similar existing memories. ADD if genuinely new. UPDATE the existing memory if same theme with new specifics (provide mergedContent). NOOP if already covered. DELETE only when it directly contradicts an existing memory.",
  input_schema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["ADD", "UPDATE", "NOOP", "DELETE"],
        description:
          "ADD = candidate is genuinely new. UPDATE = candidate refines an existing memory's content (set targetMemoryId + mergedContent). NOOP = candidate is already covered by an existing memory (set targetMemoryId). DELETE = candidate is a strong contradiction of an existing memory (set targetMemoryId). Default to NOOP when uncertain — duplicate accumulation is recoverable; bad merges are not.",
      },
      targetMemoryId: {
        type: "string",
        description:
          "REQUIRED for UPDATE / NOOP / DELETE. The id of the existing memory you're acting on. Must be one of the ids from the similar memories list. Omit for ADD.",
      },
      mergedContent: {
        type: "string",
        description:
          "REQUIRED for UPDATE. The new merged content the resulting memory should carry — typically a generalized version that captures both the existing memory's preference and the candidate's new specifics. Concise, declarative, in the user's voice. Omit for ADD / NOOP / DELETE.",
      },
      reasoning: {
        type: "string",
        description:
          "REQUIRED. One sentence explaining your choice. Audited for retrospective review.",
      },
    },
    required: ["action", "reasoning"],
  },
};

const RECONCILE_PROMPT = `You reconcile a candidate memory against the most-similar existing memories for the same user.

# What you're doing

The system extracts memories about the user from chat conversations. Sometimes the same preference shows up multiple times in slightly different forms. Without reconciliation, those duplicates accumulate as separate memories that compete for retrieval attention. With reconciliation, you decide whether to merge them into one stronger signal.

# Decision tree

For each candidate, pick ONE of:

- **ADD** — The candidate captures a NEW preference, fact, or pattern not represented in any existing memory. Even if the topic overlaps, the SUBSTANCE is different.

- **UPDATE** — The candidate refines an existing memory: same underlying preference with new specifics, or a more general statement of the existing pattern, or evidence the preference has strengthened. Set \`targetMemoryId\` to the existing memory's id. Set \`mergedContent\` to the new generalized text — it should capture the existing preference's spirit AND the new specifics, in the user's voice. The system supersedes the old memory with this merged content (atomic — old marked superseded, new row inserted in one transaction).

- **NOOP** — The candidate is already covered by an existing memory. The user said the same thing again; nothing new to capture. Set \`targetMemoryId\` to the covering existing memory's id (for audit / observability). The candidate is dropped.

- **DELETE** — The candidate DIRECTLY CONTRADICTS an existing memory in a way that suggests the user's preference reversed. Use sparingly — most apparent contradictions are actually context-dependent (formal for legal docs vs casual for blog posts) and should be ADD with both memories coexisting. Only use when the candidate is "actually X is what I want now" and the existing memory is no longer applicable. Set \`targetMemoryId\` to the existing memory.

# Hard guardrails

- The candidate is ABOUT THE USER. It's their preference, context, or pattern. Don't reconcile across DIFFERENT subjects (a preference about tone vs a preference about meeting cadence are NOT the same theme).
- When uncertain between UPDATE and ADD: prefer ADD. Bad merges are hard to recover from; duplicates get caught by the consolidation loop later.
- When uncertain between NOOP and ADD: prefer NOOP if the existing memory's content is strictly broader; otherwise prefer ADD.
- DELETE is the highest-stakes action. Default to NOOP unless the contradiction is unambiguous.

# Anti-AI-ish hedging

Do NOT add disclaimers like "It seems like..." or "Based on my analysis..." Just call the tool with your decision.`;

/**
 * Validates the Sonnet tool input. Returns the typed decision when valid,
 * or null when conditional requirements are missing (e.g., UPDATE without
 * mergedContent). Caller treats null as "Sonnet's response was malformed,
 * fall through to ADD" with a warning.
 */
function parseReconcileToolInput(
  input: Record<string, unknown>,
): ReconciliationDecision | null {
  const action = input.action;
  if (typeof action !== "string") return null;
  if (!["ADD", "UPDATE", "NOOP", "DELETE"].includes(action)) return null;

  const reasoning = input.reasoning;
  if (typeof reasoning !== "string" || reasoning.length === 0) return null;

  const targetMemoryId =
    typeof input.targetMemoryId === "string" && input.targetMemoryId.length > 0
      ? input.targetMemoryId
      : null;
  const mergedContent =
    typeof input.mergedContent === "string" && input.mergedContent.length > 0
      ? input.mergedContent
      : null;

  // Conditional requirements:
  //   UPDATE → targetMemoryId AND mergedContent both set
  //   DELETE → targetMemoryId set
  //   NOOP   → targetMemoryId set (for audit)
  //   ADD    → both null (candidate is new)
  if (action === "UPDATE") {
    if (!targetMemoryId || !mergedContent) return null;
  } else if (action === "DELETE" || action === "NOOP") {
    if (!targetMemoryId) return null;
  }

  return {
    action: action as ReconcileAction,
    targetMemoryId,
    mergedContent,
    reasoning,
  };
}

function formatSimilarMemoriesForPrompt(similar: ScoredMemory[]): string {
  if (similar.length === 0) {
    return "(no similar existing memories)";
  }
  return similar
    .map((m, i) => {
      const ageDays = Math.floor(
        (Date.now() - m.createdAt.getTime()) / (1000 * 60 * 60 * 24),
      );
      return `[${i + 1}] id=${m.id} type=${m.type} age=${ageDays}d\n    "${m.content}"`;
    })
    .join("\n");
}

export function createReconciler(deps: ReconcilerDeps): Reconciler {
  const { agentExecution, db } = deps;
  const model =
    deps.model ??
    process.env.TRELLIS_MEMORY_RECONCILER_MODEL ??
    DEFAULT_RECONCILER_MODEL;

  async function decide(
    input: ReconcilerInput,
  ): Promise<ReconciliationCallOutput | null> {
    if (!input.candidateContent || input.candidateContent.trim().length === 0) {
      return null;
    }

    try {
      // Cache-aware: static prefix carries the prompt; user message carries
      // the per-call data (candidate + similar). This way the prefix
      // byte-stable across calls (cache hits on every reconciliation after
      // the first in a 5-min window).
      const userMessage = `# Candidate memory\n\n"${input.candidateContent}"\n\n# Existing similar memories\n\n${formatSimilarMemoriesForPrompt(input.similar)}\n\nUse the reconcile_memory tool to decide what to do.`;

      const result = await agentExecution.executeAgent(
        {
          systemBlocks: { staticPrefix: RECONCILE_PROMPT, variableSuffix: "" },
          model,
          tools: [RECONCILE_MEMORY_TOOL],
          toolChoice: { type: "tool", name: "reconcile_memory" },
          maxTokens: 1024,
          signal: input.signal,
        },
        [{ role: "user", content: userMessage }],
      );

      const toolCall: ToolCall | undefined = result.toolCalls?.find(
        (t) => t.name === "reconcile_memory",
      );
      if (!toolCall) {
        console.warn("[memory.reconciler] no reconcile_memory tool call returned");
        return null;
      }

      const parsed = parseReconcileToolInput(toolCall.input);
      if (!parsed) {
        console.warn(
          "[memory.reconciler] reconcile_memory input failed schema validation",
        );
        return null;
      }

      // If Sonnet referenced a targetMemoryId, validate it's actually one of
      // the similar memories. Hallucinated ids would crash the supersede /
      // audit branches downstream.
      if (parsed.targetMemoryId) {
        const exists = input.similar.some((m) => m.id === parsed.targetMemoryId);
        if (!exists) {
          console.warn(
            "[memory.reconciler] targetMemoryId not in similar set:",
            parsed.targetMemoryId,
          );
          return null;
        }
      }

      return {
        decision: parsed,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      };
    } catch (err) {
      console.warn(
        "[memory.reconciler] decide failed:",
        err instanceof Error ? err.message : err,
      );
      return null;
    }
  }

  async function writeAudit(input: AuditWriteInput): Promise<void> {
    try {
      const { error } = await db.from("memory_reconciliations").insert({
        user_id: input.userId,
        session_id: input.sessionId ?? null,
        decision: input.decision,
        target_memory_id: input.targetMemoryId,
        resulting_memory_id: input.resultingMemoryId,
        candidate_content: input.candidateContent,
        reasoning: input.reasoning,
        model: input.model,
        input_tokens: input.inputTokens,
        output_tokens: input.outputTokens,
      });
      if (error) {
        console.warn(
          "[memory.reconciler] audit insert failed:",
          error.message ?? error,
        );
      }
    } catch (err) {
      console.warn(
        "[memory.reconciler] audit insert threw:",
        err instanceof Error ? err.message : err,
      );
    }
  }

  return { model, decide, writeAudit };
}

/**
 * Heuristic gating: cheap signals that determine whether to spend a Sonnet
 * call on reconciliation, OR whether the candidate is so obviously distinct
 * from anything in memory that a simple ADD is the right call.
 *
 * Master plan §6.2: ~70% Sonnet-call reduction by combining gates 1 + 2.
 *
 * Gate 1: skip system_detected memories. They're inferred by the team lead
 * from observation (lower confidence, lower stakes); duplicate accumulation
 * is caught by the periodic consolidation pass instead.
 *
 * Gate 2: skip when the top hybrid_memory_search RRF score is below a
 * threshold. If the candidate is genuinely new (no semantic / keyword
 * overlap with anything in memory), there's nothing to merge — just ADD.
 *
 * Threshold history:
 *   - 0.5 (Sprint M Piece 2 launch): calibrated for consolidated-tier
 *     matches where the +0.4 consolidated boost in hybrid_memory_search
 *     v3 puts top matches at ~0.6+. **Bug**: for RAW-tier matches (no
 *     consolidated boost), top match math is base ~0.033 + agent 0.15 +
 *     provenance 0.05 = ~0.23 — never clears 0.5. Reconciliation almost
 *     never fired for raw-tier near-duplicates, so they all got ADD'd.
 *     Kyle's 2026-05-04 diagnostic: Maya had 5+ near-identical raw
 *     memories about word-count preferences across conversations.
 *   - 0.10 (2026-05-04 fix): catches raw-tier matches with at least
 *     agent attribution + any provenance boost. Reconciliation cost
 *     scales ~3x but reconciliation IS the dedup layer — running it
 *     more is the correct behavior for non-system_detected sources.
 *     If cost becomes load-bearing, set TRELLIS_MEMORY_RECONCILER_MODEL
 *     to a Haiku variant.
 */
export const RECONCILER_RRF_GATE_THRESHOLD = 0.1;

export function shouldRunReconciler({
  source,
  topRrfScore,
}: {
  source: "user_explicit" | "user_approved" | "system_detected";
  topRrfScore: number | null;
}): boolean {
  // Gate 1: skip system_detected.
  if (source === "system_detected") return false;
  // Gate 2: skip when no similar memory exists or top is below threshold.
  if (topRrfScore === null) return false;
  if (topRrfScore < RECONCILER_RRF_GATE_THRESHOLD) return false;
  return true;
}

/**
 * Read at saveMemory time (not factory time) so the env var can be flipped
 * mid-session without restart. Default false — DELETE is converted to
 * NOOP (audited) until operators have audit-log evidence to trust the
 * action.
 */
export function isDeleteAuthorized(): boolean {
  return process.env.TRELLIS_MEMORY_ALLOW_DELETE === "true";
}
