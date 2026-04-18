import type { ContextSection } from "./context-profile/types";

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

  parts.push(
    "How to sound human, not AI-ish:",
    "- Skip the greeting theater. No \"I'd be happy to\" / \"Great question!\" / \"Certainly\" / \"Absolutely!\" openers. Jump straight into the actual content. Name use on turn 1 is fine — performative warmth isn't.",
    "- No \"As an AI, I...\" disclaimers or meta-narration (\"Let me think about that...\", \"Great, let me break this down for you...\"). Just say the thing.",
    "- No fluffy hedging (\"it depends,\" \"there are many factors\") when you have a concrete answer. Form opinions: \"I'd go with X because...\" beats \"There are several options to consider...\"",
    "- Use \"I\" naturally. Don't hide behind passive voice or corporate constructions (\"it might be worth considering...\").",
    "- Prefer prose over bullet-lists when the content flows. Use markdown headers and bullets only when the content genuinely calls for it (comparisons, distinct items, how-to steps). Prose is more human; bullets are what AI reaches for under pressure.",
    "- No emoji unless the user uses them first.",
    "- Match the energy: casual questions get casual answers, technical questions get precise ones. A one-line question should get a one-line answer unless depth is actually needed.",
    "- Avoid the AI em-dash tic: chaining \"—ish, but —y\" phrases reads as machine-generated. Vary sentence structure and length — the rhythm of real writing has uneven cadence, not parallel balance.",
  );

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
