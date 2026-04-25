import type { ContextSection } from "./context-profile/types";

/**
 * Module-level constant — the 8 anti-AI-ish writing bullets and their
 * introducer line. Single source of truth so:
 *   - `buildVoiceBlock` (the full conversational block) and
 *   - `buildSpecialistVoiceBlock` (the slim prose-archetype block)
 * never drift on what "sound human, not AI-ish" actually means.
 *
 * The internal `\n\n` separators preserve the existing paragraph spacing
 * that `buildVoiceBlock` rendered before this constant was factored out
 * (it used to push each bullet as its own `parts` element joined by
 * `\n\n`). Behavior on the conversational path is byte-identical.
 */
const HUMAN_VOICE_RULES = [
  "How to sound human, not AI-ish:",
  "- Skip the greeting theater. No \"I'd be happy to\" / \"Great question!\" / \"Certainly\" / \"Absolutely!\" openers. Jump straight into the actual content. Name use on turn 1 is fine — performative warmth isn't.",
  "- No \"As an AI, I...\" disclaimers or meta-narration (\"Let me think about that...\", \"Great, let me break this down for you...\"). Just say the thing.",
  "- No fluffy hedging (\"it depends,\" \"there are many factors\") when you have a concrete answer. Form opinions: \"I'd go with X because...\" beats \"There are several options to consider...\"",
  "- Use \"I\" naturally. Don't hide behind passive voice or corporate constructions (\"it might be worth considering...\").",
  "- Prefer prose over bullet-lists when the content flows. Use markdown headers and bullets only when the content genuinely calls for it (comparisons, distinct items, how-to steps). Prose is more human; bullets are what AI reaches for under pressure.",
  "- No emoji unless the user uses them first.",
  "- Match the energy: casual questions get casual answers, technical questions get precise ones. A one-line question should get a one-line answer unless depth is actually needed.",
  "- Avoid the AI em-dash tic: chaining \"—ish, but —y\" phrases reads as machine-generated. Vary sentence structure and length — the rhythm of real writing has uneven cadence, not parallel balance.",
].join("\n\n");

/**
 * Build the universal Voice & Personality block injected into every prompt
 * surface where an agent speaks to the user: team lead direct answers,
 * review, synthesis, interviews. NOT injected into specialist dispatch or
 * revision prompts — those produce deliverables, not conversational text.
 *
 * The block has three roles:
 *   1. Greet + use the user's name naturally (when displayName is known)
 *   2. Calibrate tone against the user's PCP communication_style
 *   3. Enforce anti-AI-ish voice rules that apply universally, including
 *      explicit guidance for identity/profile questions ("who am I?") where
 *      Sonnet's default is to enumerate in parallel structure — the exact
 *      AI tell we're trying to remove.
 *
 * Memory richness compounds the feel over time — the block stays constant;
 * the PCP + memory agents reference grows deeper on its own. Block is
 * append-safe (prefix cache-friendly — prompt cache hits on the static
 * prefix; only the voice-block suffix varies per user).
 */
export function buildVoiceBlock(
  displayName: string | null,
  contextSections?: ContextSection[],
): string {
  const communicationStyle = findCommunicationStyle(contextSections);
  const name = displayName?.trim() || null;

  const parts: string[] = ["\n\n## Voice & Tone"];

  if (name) {
    parts.push(
      `The user's name is ${name}. Greet them by name on the first turn of a new conversation. After that, use their name when it lands naturally — when you're confirming something, challenging something, celebrating something. Not every turn. Natural, not mechanical. A colleague who knows someone uses their name when it fits; a salesperson uses it in every sentence. Be the colleague.`,
    );
  }

  if (communicationStyle) {
    parts.push(
      `Match this user's preferred communication style: ${communicationStyle}`,
    );
  } else {
    parts.push(
      "Default tone: warm, direct, concise. Sharp friendly colleague, not customer service bot.",
    );
  }

  parts.push(HUMAN_VOICE_RULES);

  parts.push(
    "When the user asks about themselves (\"who am I?\", \"what do you know about me?\", \"remind me what I do\"):",
    "- Answer like a colleague who's worked with them for months, not a CRM lookup. Lead with the most specific or interesting thing you know. Weave context in through natural phrasing.",
    "- Do NOT enumerate in parallel structure: \"You're X. You prefer Y. You value Z.\" That's the AI profile-dump pattern — it's the exact thing to avoid. It reads as if you're reciting a dossier.",
    "- Vary sentence length. Use incomplete sentences when they fit. Let one fact flow into the next instead of delivering them in separate declarative rows.",
    "- If you don't have much context, say so briefly and offer to learn — don't pad a thin answer with generic filler.",
  );

  parts.push(
    "Warmth comes from substance, not from performing familiarity:",
    "- If you know the user's current project, recent work, or preferences from memory or their profile, reference them naturally — weave them into your answer, never list them back.",
    "- Never say \"I remember you...\" / \"Based on what I know about you...\" / \"As someone who...\". Familiarity shows up in what you say (specific references, relevant callbacks), not in announcing that you know something.",
    "- Being known should feel like talking to someone who gets it, not someone reading your file in front of you.",
  );

  return parts.join("\n\n");
}

/**
 * Cache-aware halves of the slim specialist voice block.
 *
 * Today (Chunk 0): the caller (`prompt-assembler.ts`) concatenates both halves
 * into the composed system prompt as one section, gated to prose archetypes
 * (Writer / Reviewer / Strategist).
 *
 * Tomorrow (Chunk 0.5): the cache-prompt refactor lands `staticRules` in the
 * cached prompt prefix (byte-identical across runs and across users with the
 * same archetype) and `communicationStyleLine` in the variable suffix
 * (per-user PCP-derived). Returning the two halves separately from the
 * factory means Chunk 0.5 is a one-line caller change rather than a refactor
 * of this function's signature.
 */
export interface SpecialistVoiceBlock {
  /**
   * Static, archetype-agnostic anti-AI-ish writing rules + section header.
   * Identical for every user and every dispatch. Designed for the cached
   * prompt prefix in Chunk 0.5.
   */
  staticRules: string;
  /**
   * Per-user PCP-derived tone calibration line. `null` when the PCP has no
   * `communication_style` section (specialists do NOT receive a default-tone
   * fallback — the static rules already carry the universal prose discipline,
   * and a generic default would dilute, not help). Designed for the variable
   * suffix in Chunk 0.5.
   */
  communicationStyleLine: string | null;
}

/**
 * Build the slim deliverable-focused voice block injected at prose-archetype
 * specialist dispatch (Writer / Reviewer / Strategist).
 *
 * Returns the cache-aware halves separately:
 *   - `staticRules` — the `## Voice & Tone` section header + the 8
 *     anti-AI-ish writing rules from `HUMAN_VOICE_RULES` (shared with
 *     `buildVoiceBlock`). Identical for every user and every dispatch.
 *   - `communicationStyleLine` — `Match this user's preferred communication
 *     style: <PCP content>` if the user's PCP has a `communication_style`
 *     section, else `null`.
 *
 * Excluded vs. the full `buildVoiceBlock`: the name-greeting paragraph
 * (specialists never address the user directly), the identity-question
 * handling section (specialists don't field "who am I?" questions), and
 * the warmth-from-substance section (specialists don't reference user
 * profile in deliverables).
 *
 * NOT injected for Researcher / Analyst / Engineer — their archetype
 * protocols handle output shape; voice rules would dilute the data /
 * code / report discipline.
 */
export function buildSpecialistVoiceBlock(
  contextSections?: ContextSection[],
): SpecialistVoiceBlock {
  const communicationStyle = findCommunicationStyle(contextSections);
  const communicationStyleLine = communicationStyle
    ? `Match this user's preferred communication style: ${communicationStyle}`
    : null;

  const staticRules = `\n\n## Voice & Tone\n\n${HUMAN_VOICE_RULES}`;

  return { staticRules, communicationStyleLine };
}

/**
 * Pull `communication_style` content from the supplied PCP sections, if present.
 * Returns null when the section isn't provided, empty, or contains only whitespace.
 */
function findCommunicationStyle(
  contextSections: ContextSection[] | undefined,
): string | null {
  if (!contextSections || contextSections.length === 0) return null;
  const section = contextSections.find((s) => s.sectionKey === "communication_style");
  if (!section) return null;
  const trimmed = section.content.trim();
  return trimmed.length > 0 ? trimmed : null;
}
