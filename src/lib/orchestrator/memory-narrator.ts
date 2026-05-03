/**
 * Memory narrator — turns the selected memory set for a specialist dispatch
 * into the warm prose surfaced on the workspace UI.
 *
 * Two outputs per call:
 *   - `briefLine`: one italic sentence (12-18 words) shown beneath each
 *     brief card's Focus row.
 *   - `passageText`: 2-3 short paragraphs (~60-120 words) shown at the top
 *     of the specialist tab body.
 *
 * Voice rules (see VOICE_RULES below): personify the agent, plain English,
 * no counts/types/relevance scores/token-budget vocabulary, soft conversational
 * provenance only ("from your conversation last week"). The agent's name carries
 * the personalization — "Maya knows…" / "Riley keeps in mind…".
 *
 * Backed by a single Haiku call via the agent-execution module. Cost is
 * negligible (~150 output tokens per dispatch); empty memory set short-circuits
 * before the call so we never burn tokens on a no-op.
 *
 * Layer 2 isolation: this file imports only the agent-execution module and
 * shared types — never another Layer 2 module directly.
 */

import type { AgentExecutionModule, Tool } from "../agent-execution/types";
import type { ScoredMemory } from "../memory/types";

const NARRATION_MODEL =
  process.env.TRELLIS_MEMORY_NARRATOR_MODEL ?? "claude-haiku-4-5-20251001";

const NARRATION_MAX_TOKENS = 300;

const VOICE_RULES = `You are writing in the warm, restrained voice of a teammate showing the user that they've been paying attention. The user is non-technical. They want to FEEL that the AI remembers them — not see a system audit log.

HARD RULES — never break these:
- NEVER mention counts ("4 memories", "3 things"). Say what's remembered, not how many.
- NEVER name memory types (lesson, knowledge, decision, habit). Those are internal.
- NEVER reference relevance scores, token budgets, "memories considered/applied", "selected", "prompt", or any system mechanics.
- NEVER use the words "memory", "memories", "remembered" in a self-referential meta way (e.g., "Based on the memories I have…"). The agent simply KNOWS.
- DO personify the agent by name — "Maya knows…", "Riley keeps in mind…", "Casey is holding to…"
- DO use soft conversational provenance when natural — "from your March planning conversation", "you mentioned this last week", "across a few back-and-forths". Never cite IDs or timestamps verbatim.
- DO use plain English. No jargon. No bullet points. No ALL CAPS. No emojis.

THE BRIEF LINE (12-18 words, single sentence):
- Lead with the agent's name. Personify.
- Distill 1-2 memories into ONE sentence the agent will act on.
- Should feel like the agent is showing they're prepared.

Examples:
  "Maya knows you prefer per-quarter data and skip the exec-summary preamble."
  "Casey remembers your deadline is Q4 — she's prioritizing actionable wins."
  "Riley keeps your tone in mind: short paragraphs, no fluff, plain English."

THE PASSAGE (30-60 words, 1-2 short paragraphs separated by blank lines):
- Same voice as the brief line, slightly expanded.
- Combine related memories into ONE paragraph. Only split into a second paragraph when the second theme is genuinely unrelated to the first.
- Lean toward ONE paragraph. Two paragraphs is the maximum, not the default.
- Conversational provenance is allowed when it adds context — but cut it if it pushes the passage over 60 words.
- End on a quiet, confident note — never "summary" or "in conclusion".

Example passage (one paragraph, three memories woven together):
  "Maya knows you prefer per-quarter data and keeps the exec-summary preamble out of the way — that surfaced in your March planning conversation. She's also holding to your decision to focus on biologics rather than biosimilars for now."

Output via the narrate_memories tool. Both fields are required.`;

const NARRATE_TOOL: Tool = {
  name: "narrate_memories",
  description:
    "Emit a one-line 'remembered' sentence and a 2-3 paragraph passage describing what the agent already knows about the user, in the system's warm voice.",
  input_schema: {
    type: "object",
    required: ["briefLine", "passageText"],
    properties: {
      briefLine: {
        type: "string",
        description:
          "Single sentence, 12-18 words, leading with the agent's name. Personifies what the agent remembers.",
      },
      passageText: {
        type: "string",
        description:
          "1-2 short paragraphs separated by blank lines, 30-60 words total. Same warm voice. Combine related memories into ONE paragraph; split only when themes are genuinely unrelated. Prefer one paragraph.",
      },
    },
  },
};

export interface NarratedMemory {
  briefLine: string;
  passageText: string;
  /** Memory ids that informed the narration — surfaced to the client so the forget action knows which rows to mark. */
  memoryIds: string[];
}

export interface NarrateInputs {
  agentName: string;
  archetype?: string;
  memories: ScoredMemory[];
  /** Optional user communication style from PCP — informs cadence ("casual" vs "professional"). */
  communicationStyle?: string;
  /** Forwarded for cancellation. Voyage / Anthropic abort propagation. */
  signal?: AbortSignal;
}

/**
 * Compose the user-side narrator prompt — a compact view of the memories
 * the agent has selected for this dispatch. We feed Haiku raw `content` plus
 * any `contextDescription` and a soft date cue. No relevance scores; no
 * memory types (those bias Haiku toward leaking taxonomy into the prose).
 */
function buildMemoryDigest(memories: ScoredMemory[]): string {
  const now = Date.now();
  const lines = memories.map((m, i) => {
    const ageDays = Math.max(
      0,
      Math.round((now - m.createdAt.getTime()) / (1000 * 60 * 60 * 24)),
    );
    const ageHint =
      ageDays < 1
        ? "earlier today"
        : ageDays < 7
          ? `${ageDays} day${ageDays === 1 ? "" : "s"} ago`
          : ageDays < 30
            ? "in the last few weeks"
            : "earlier this season";
    const ctx = m.contextDescription ? ` — context: ${m.contextDescription}` : "";
    return `${i + 1}. ${m.content}${ctx}\n   (saved ${ageHint})`;
  });
  return lines.join("\n");
}

/**
 * Produce the warm prose surfaces for a specialist dispatch.
 *
 * Returns `null` when the memory set is empty (callers must skip the SSE
 * emit and the UI surfaces in that case — graceful absence is the design).
 *
 * Returns a `NarratedMemory` shape on success. On Haiku failure (overload,
 * malformed tool call, etc.), returns `null` and warns. Memory was never
 * promised; degraded silence is correct.
 */
export async function narrateAppliedMemories(
  agentExecution: AgentExecutionModule,
  inputs: NarrateInputs,
): Promise<NarratedMemory | null> {
  const { memories, agentName, archetype, communicationStyle, signal } = inputs;

  if (!memories || memories.length === 0) return null;

  const archetypeLine = archetype
    ? `Agent archetype: ${archetype} (this is internal — do not reference it in the output).`
    : "";
  const styleLine = communicationStyle
    ? `User communication style preference: ${communicationStyle}. Match the cadence — but never name this preference in the output.`
    : "";

  const userMessage = `Agent name: ${agentName}
${archetypeLine}
${styleLine}

These are what ${agentName} already knows about the user, distilled from their past conversations:

${buildMemoryDigest(memories)}

Write the brief line and passage now. Use the narrate_memories tool.`;

  try {
    const result = await agentExecution.executeAgent(
      {
        systemBlocks: { staticPrefix: VOICE_RULES, variableSuffix: "" },
        model: NARRATION_MODEL,
        maxTokens: NARRATION_MAX_TOKENS,
        tools: [NARRATE_TOOL],
        toolChoice: { type: "tool", name: "narrate_memories" },
        signal,
      },
      [{ role: "user", content: userMessage }],
    );

    const toolCall = result.toolCalls?.find((c) => c.name === "narrate_memories");
    if (!toolCall) {
      console.warn("[memory-narrator] no narrate_memories tool call returned");
      return null;
    }

    const briefLineRaw = toolCall.input.briefLine;
    const passageTextRaw = toolCall.input.passageText;
    const briefLine = typeof briefLineRaw === "string" ? briefLineRaw.trim() : "";
    const passageText = typeof passageTextRaw === "string" ? passageTextRaw.trim() : "";

    if (!briefLine || !passageText) {
      console.warn("[memory-narrator] tool call missing required fields");
      return null;
    }

    return {
      briefLine,
      passageText,
      memoryIds: memories.map((m) => m.id),
    };
  } catch (err) {
    console.warn(
      "[memory-narrator] degraded:",
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}

/**
 * Lightweight word-count helper for tests and validation. Ignores empty tokens
 * so trailing punctuation doesn't inflate counts.
 */
export function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Returns the list of words/phrases that, if found in narration output,
 * indicate a voice violation (taxonomy leak, count leak, etc.). Used by
 * the unit tests to guard the voice contract.
 */
export const FORBIDDEN_VOICE_TOKENS = [
  // taxonomy leaks
  "lesson", "lessons",
  "knowledge memory", "knowledge memories",
  "habit memory", "habit memories",
  "decision memory", "decision memories",
  // count / mechanics
  "memories applied",
  "memories considered",
  "token budget",
  "relevance score",
  "selected memories",
  // self-referential meta
  "based on the memories",
  "from the memory store",
] as const;
