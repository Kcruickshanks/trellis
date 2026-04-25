/**
 * Reliable knowledge cutoffs per model id, plus helpers to format the request
 * date and compute months elapsed since cutoff.
 *
 * These values feed Chunk 0.6's Temporal Context block in `compileSystemPrompt`
 * and `assembleDirectHandoff`. Anchoring every prompt to "today is [date]" +
 * "your knowledge has a cutoff of [cutoff], that's [N] months ago" closes the
 * silent-substitution failure class surfaced in Kyle's preview test (master
 * plan §6.11): the team lead confidently asserted "GPT-4o is OpenAI's latest
 * release" on 2026-04-25 because it had no anchor to "now."
 *
 * ## Why "reliable knowledge cutoff" rather than raw "training cutoff"
 *
 * Anthropic publishes two dates per model:
 *   - Training data cutoff: the broad date through which training data was
 *     ingested (e.g. Sonnet 4 = March 2025; Haiku 4.5 = July 2025).
 *   - Reliable knowledge cutoff: the date through which the model's knowledge
 *     is most extensive and reliable (e.g. Sonnet 4 = end of January 2025;
 *     Haiku 4.5 = February 2025). This is the date Anthropic itself uses in
 *     Claude's own injected system prompt.
 *
 * The "reliable" cutoff is the right anchor for our prompt — it's the date
 * past which the model should NOT be confident, which is exactly the rule
 * we want enforced. Using the broader training-data date understates the
 * staleness gap and defeats the point.
 *
 * The constant name keeps `MODEL_TRAINING_CUTOFFS` for parity with the chunk
 * plan's wording, but values are reliable knowledge cutoffs.
 *
 * Source: Anthropic published model metadata + the system prompt Anthropic
 * injects into Claude (verified 2026-04-25 against docs.anthropic.com).
 */

/**
 * Reliable knowledge cutoff per model id, formatted as "Month YYYY". Values
 * are the dates Anthropic uses in Claude's own system prompt — past these
 * dates the model should not be confident about state-of-the-world facts.
 */
export const MODEL_TRAINING_CUTOFFS: Record<string, string> = {
  "claude-sonnet-4-20250514": "January 2025",
  "claude-haiku-4-5-20251001": "February 2025",
};

/**
 * Default cutoff used when an unknown model id is passed. Chosen as the
 * earliest cutoff among Trellis's active models so prompts under-promise
 * rather than over-promise.
 */
export const DEFAULT_TRAINING_CUTOFF = "January 2025";

/** Look up a model's reliable knowledge cutoff label, falling back to the default. */
export function getTrainingCutoff(modelId: string): string {
  return MODEL_TRAINING_CUTOFFS[modelId] ?? DEFAULT_TRAINING_CUTOFF;
}

/**
 * Format a Date as "Friday, April 25, 2026" — readable, day-of-week prefixed,
 * no ISO. Day-of-week + month phrasing helps Sonnet handle "EOD Friday" /
 * "this quarter" intuitions in user requests.
 */
export function formatCurrentDate(date: Date): string {
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

const MONTH_INDEX: Record<string, number> = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
};

/**
 * Compute integer months elapsed from a "Month YYYY" cutoff label to a Date.
 * Returns 0 if the cutoff label is malformed (defensive — never throws into
 * a request hot path; logs a warn so operators can spot bad data).
 */
export function monthsSinceCutoff(currentDate: Date, cutoffLabel: string): number {
  const match = cutoffLabel.trim().match(/^(\w+)\s+(\d{4})$/);
  if (!match) {
    console.warn("[model-cutoffs] malformed cutoff label:", cutoffLabel);
    return 0;
  }
  const monthIndex = MONTH_INDEX[match[1].toLowerCase()];
  if (monthIndex === undefined) {
    console.warn("[model-cutoffs] unknown month in cutoff label:", cutoffLabel);
    return 0;
  }
  const cutoffYear = parseInt(match[2], 10);
  const elapsed =
    (currentDate.getFullYear() - cutoffYear) * 12 +
    (currentDate.getMonth() - monthIndex);
  return Math.max(0, elapsed);
}
