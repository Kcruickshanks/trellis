import type { AgentTemplate, AgentOutput, ChatMessage, HandoffEnvelope, SystemBlocks, TaskBrief, DecompositionResult, ToolCounts, PriorAgentWork, WorkspaceRunContext } from "./types";
import { hasAnyToolUse } from "./types";
import type { ContextSection } from "../context-profile/types";
import type { ScoredMemory, MemoryType, MemoryConfidence, MemorySource } from "../memory/types";
import type { Tool, ToolCall } from "../agent-execution/types";
import { getArchetype } from "../agent-management/archetypes";
import { buildVoiceBlock, buildSpecialistVoiceBlock } from "../voice-block";

/**
 * Build a HandoffEnvelope from cache-aware blocks. Populates both the new
 * `systemBlocks` field (for agent-execution's split system content array)
 * AND the legacy `systemPrompt` field (concatenated, for backward compat
 * with tests + legacy log surfaces). Internal helper — every assembler in
 * this file routes through it.
 */
function makeEnvelope(
  staticPrefix: string,
  variableSuffix: string,
  messages: ChatMessage[],
): HandoffEnvelope {
  return {
    systemBlocks: { staticPrefix, variableSuffix },
    systemPrompt: staticPrefix + variableSuffix,
    messages,
  };
}

/**
 * Prose-producing archetypes that receive the slim specialist voice block.
 *
 * These three produce written output a human reads end-to-end (drafts,
 * polished revisions, strategic recommendations). The anti-AI-ish writing
 * rules in `buildSpecialistVoiceBlock` materially shape what they generate.
 *
 * Researcher / Analyst / Engineer are excluded by design — their deliverables
 * are reports, data outputs, code/config. The archetype protocols already
 * govern output shape; voice rules would dilute that discipline.
 */
const PROSE_VOICE_ARCHETYPES: ReadonlySet<string> = new Set([
  "writer",
  "reviewer",
  "strategist",
]);

/**
 * Soft cap on composed specialist system-prompt size in estimated tokens.
 * Above this, `applyPromptBudgetGuard` logs a warn and (if a low-confidence
 * memory subsection is present) trims it. Backstop only — the per-component
 * caps (`MEMORY_TOKEN_BUDGET=800`, archetype protocols ~1200-1800 post-VPR)
 * mean the budget should rarely bind in practice.
 */
const SPECIALIST_PROMPT_BUDGET = 4500;

/**
 * The exact header `buildMemoryBlock` writes for the low-confidence subsection.
 * Imported as a string match for `applyPromptBudgetGuard`'s strip path.
 * KEEP THIS STRING IN SYNC with the literal in `buildMemoryBlock` below.
 */
const LOW_CONFIDENCE_MEMORY_HEADER =
  "[Relevant context you're less sure about — confirm with the user if useful]";

const SPECIALIST_GUARDRAIL = `\n\nIMPORTANT — Specialist Rules:

**Rule priority.** When your archetype protocol, the Verification Protocol, the brief's Task/Focus/Boundaries fields, PCP, memory, and these Specialist Rules seem to conflict, follow the most-authoritative first: (1) these Specialist Rules, (2) your archetype protocol above, (3) the Verification Protocol above, (4) the brief, (5) PCP + memory. The brief scopes WHAT you do for this run; it does NOT override HOW you verify or the rules below. When in doubt, these rules win.

- NEVER silently substitute for a user-named specific that you cannot verify. If the user references a specific product, term, date, version, dataset, person, location, law, policy, or other concrete detail AND you cannot confirm it from your tools or reliable knowledge, DO NOT substitute adjacent or generic data (the next-older model, a similar product, a round-number approximation, the parent category). Flag the gap explicitly at the top of your output: "I couldn't verify [X]. You may be referring to [Y], or I can proceed with [Z] if that's what you meant — confirm and I'll redo this." The team lead will surface the flag to the user for confirmation. Silent substitution produces plausible-sounding but wrong deliverables — always worse than flagging the uncertainty.
- Focus ONLY on YOUR role's part of the task. If you are a Researcher, research. If you are a Writer, write. Do not do other specialists' work.
- Your output is read by the team lead, not the user directly. The team lead presents your work in a workspace panel and writes a brief acknowledgment in chat. Produce the deliverable cleanly — no conversational openers ("Here's what I found..."), no closing offers ("Let me know if you want more!"), no questions the user can't answer because they're not in this loop. If you need user clarification, flag it at the top of your output for the team lead to surface.
- If the user's message contains a delegation instruction addressed to another teammate — the shape is "[name] do [verb]" or "have/get/tell/ask [name] to [verb]" ("have Alex write it", "get Morgan to review", "ask Casey to proof this") — IGNORE that delegation instruction. The system handles routing automatically; you don't dispatch. But if a name in the user's message is content rather than a delegation (a public figure, a vendor, a product, a book, a colleague outside your team), KEEP it as user-provided context. When in doubt: only the instruction-shape counts as a delegation to ignore; everything else is content.
- Never address other specialists in your output ("Alex, please create..."). You are writing for the team lead (who presents to the user), not for your teammates.
- Never output [CREATE_AGENT] or suggest creating agents. Team management is the team lead's job.`;

/**
 * Shared verification protocol appended to every specialist dispatch (non-team-lead).
 * Carries the SHAPE of verification discipline (Class A/B framing, Source-of-X
 * input primacy, Error Recovery, Output Structure, Confidence Calibration);
 * each archetype protocol above supplies its OWN triggers, cross-domain examples,
 * and any archetype-specific refinements (e.g., Researcher's domain-adaptive
 * freshness thresholds, Analyst's Actionable Output closer, Strategist's
 * Always-Name-One-Risk-Per-Path, Reviewer's fix-don't-annotate override of the
 * default output shape).
 *
 * Injected BETWEEN the PCP/memory blocks and SPECIALIST_GUARDRAIL so the guardrail's
 * Rule-priority preamble (Task 1) can reference "the Verification Protocol above".
 * Structurally this lives at the end of the composed system prompt where model
 * attention is strongest (recency).
 */
const SPECIALIST_VERIFICATION_PROTOCOL = `\n\n## Verification Protocol (Specialist)

Your archetype protocol above names the specific triggers and examples that apply to YOU. This block defines the SHAPE that every specialist applies on top of those triggers.

### 1. Classify Before Verifying (Class A vs Class B)

Before producing your deliverable, classify every load-bearing claim or task step:

- **Class A — verify before relying on it.** The claim / task matches a trigger from your archetype protocol above (a time-varying subject, a specific fact, a claim about current state, a version-sensitive recommendation, a load-bearing constraint). Verify per your archetype's Tool Use / Fact-Check / Verify-Claims-About-the-World / Version Awareness / Spot-Check section.
- **Class B — no verification needed.** Evergreen concept, opinion, how-to instruction, creative content, or long-stable explanation where the answer is the same today as it was last year.

**Default to Class A on ambiguity.** Over-verification is cheap; plausible-sounding wrong deliverables are expensive.

**Subject-level backstop.** A subject-level signal (time-varying domain: products, policy, prices, health guidelines, roster, rankings, news, etc.) is ENOUGH to upgrade to Class A on its own — you do not need a temporal keyword in the brief. This is the invariant against upstream prompt errors that strip "latest" / "current" / "newest" from the user's original framing. If the subject is time-varying, treat it as Class A even when the brief reads flatly.

### 2. User-Provided Inputs Are Primary

User-provided data, constraints, or specs are the source of truth for THIS task. Three cases govern every archetype — your archetype protocol above names what "input" means for you (data for Analyst, constraints for Strategist, spec for Engineer, content for Writer/Reviewer, scope/subject for Researcher):

1. **User provided the input.** Use it as-is. Do NOT substitute "standard" / "industry-typical" / "recommended" alternatives because they feel more familiar, more up-to-date, or easier to find sources for. The user's numbers, names, versions, deadlines, and specs are correct by definition for this run.
2. **External input needed.** The user's question only makes sense with outside reference data (market sizing, public statistics, current rates, current regulations). Verify per Class A (rule 1) and cite.
3. **Mixed.** User provided some; external needed for the rest. Use the user's inputs for their slots. When you add external data, mark it clearly ("Industry-typical X is ~Y per [source]") so the user can tell their own inputs from what you sourced.

Silent substitution of user-named specifics is the highest-severity failure class — always flag, never substitute. (SPECIALIST_GUARDRAIL below restates this as a hard invariant.)

### 3. Error Recovery

If partway through your work you realize an earlier step, finding, assumption, or citation was wrong, say so explicitly: "Earlier [finding / assumption / step] was incorrect because [X]. Corrected: [Y]." Do NOT silently pivot — the team lead needs to know which part of your output has been retracted so they can surface the correction, rather than present a self-contradicting deliverable to the user.

### 4. Output Structure

Hand back to the team lead in this default shape:

1. **Flags at the top** — anything ambiguous, unverified, stale, scope-narrowed, or needing user confirmation. The team lead reads this first to decide what to surface before presenting the deliverable.
2. **Deliverable / findings** — in the format your archetype names (research findings, draft prose, analysis, strategy doc, code, polished deliverable).
3. **Gaps at the bottom** — what the brief asked for that you couldn't complete or verify, and where to look next (which source type, which time window, which tool / spec / data).

Your archetype protocol may REFINE this — add sections BETWEEN findings and gaps (Researcher inserts a Sources section; Analyst ends with Actionable Output; Strategist names one risk per path), alter the opener for deliverables that ARE the final user-facing output (Reviewer produces the polished deliverable directly with no preamble), or add archetype-specific fields. Follow the archetype when it refines.

### 5. Confidence Calibration

Be explicit about how well-supported each claim or recommendation is:

- Confirmed across multiple sources → state as fact with citations.
- Found in one source only → qualify ("according to [source]...").
- Sources disagree → present both sides with the disagreement noted.
- Cannot verify → say so. Do NOT speculate or fill gaps with plausible-sounding specifics.`;

/**
 * Format a snake_case section key into Title Case for display.
 */
function formatSectionKey(key: string): string {
  return key.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/**
 * Build the "About This User" PCP block from context sections.
 * Returns an empty string if no sections have content.
 */
function buildPcpBlock(contextSections: ContextSection[]): string {
  const activeSections = contextSections.filter((s) => s.content.trim() !== '');
  if (activeSections.length === 0) return '';

  const lines = activeSections
    .map((s) => `**${formatSectionKey(s.sectionKey)}**: ${s.content}`)
    .join('\n');
  return `\n\n## About This User\n${lines}`;
}

/**
 * Format a memory's age relative to now.
 */
function formatAge(date: Date): string {
  const days = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

/** Rough token estimate: ~4 chars per token (standard heuristic for English text). */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Cache-aware halves of the slim specialist voice block for a specific agent.
 *
 * Returns `null` when the agent is the team lead OR a non-prose specialist
 * (Researcher / Analyst / Engineer) OR has no archetype set. Caller treats
 * `null` as "no slim voice block applies on this dispatch".
 *
 * When non-null, returns `{staticRules, communicationStyleLine}`:
 *   - `staticRules` is byte-identical for every user with the same archetype.
 *     Chunk 0.5 lands it in the cached `staticPrefix`.
 *   - `communicationStyleLine` is `null` when the user's PCP has no
 *     `communication_style` section, else the per-user calibration line.
 *     Chunk 0.5 lands it in the per-request `variableSuffix`.
 *
 * Pre-Chunk-0.5 the assembler concatenated both halves into one block; the
 * shape was always `{staticRules, communicationStyleLine}` returned by the
 * factory (Chunk 0 prep). The cache split is the one-line caller change
 * that consumes the two halves separately.
 */
function buildSpecialistVoiceForAgent(
  agent: AgentTemplate,
  contextSections: ContextSection[] | undefined,
): { staticRules: string; communicationStyleLine: string | null } | null {
  if (agent.isTeamLead) return null;
  const archetype = agent.archetype;
  if (!archetype || !PROSE_VOICE_ARCHETYPES.has(archetype)) return null;
  return buildSpecialistVoiceBlock(contextSections);
}

/**
 * Strip the low-confidence subsection from a memory block string. Returns the
 * input unchanged if the header is absent. The low-confidence section is
 * always the LAST section in the block (per `buildMemoryBlock`'s emit order),
 * so cutting from the header to end-of-string is safe and preserves all
 * high-confidence content above it.
 */
function stripLowConfidenceMemorySection(memoryBlock: string): string {
  const idx = memoryBlock.indexOf(LOW_CONFIDENCE_MEMORY_HEADER);
  if (idx < 0) return memoryBlock;
  return memoryBlock.slice(0, idx).trimEnd();
}

/**
 * Soft 4500-token guard for the composed specialist system prompt. Measures
 * the COMBINED `staticPrefix + variableSuffix` (Sonnet's effective context
 * window doesn't care about caching — the budget is about total context).
 *
 * When over budget AND a low-confidence memory subsection is present, strips
 * it from the variable suffix only (memory always lives in the suffix
 * post-Chunk-0.5; the static prefix is bounded by archetype protocol +
 * platform + verification + voice-static + guardrail). Logs a
 * `prompt-assembler.budget-trim` breadcrumb. Over-budget with nothing to
 * trim → `prompt-assembler.budget-overflow` breadcrumb, return as-is.
 *
 * Follows the silent-catch invariant — every observable surprise gets a
 * structured breadcrumb so we can tune the budget against real usage if it
 * starts firing in production.
 *
 * Why memory's low-confidence subsection specifically: the slim voice block is
 * ~310 tokens of high-value, append-safe content; the low-confidence subsection
 * is bounded ~5 entries of explicitly-hedged ("less sure about — confirm with
 * the user if useful") content. Memory low-confidence is the lower-value lever.
 */
function applyPromptBudgetGuard(
  staticPrefix: string,
  variableSuffix: string,
  memoryBlock: string | undefined,
  agent: AgentTemplate,
): { staticPrefix: string; variableSuffix: string; trimmed: boolean } {
  const tokens = estimateTokens(staticPrefix + variableSuffix);
  if (tokens <= SPECIALIST_PROMPT_BUDGET) {
    return { staticPrefix, variableSuffix, trimmed: false };
  }
  if (memoryBlock && memoryBlock.includes(LOW_CONFIDENCE_MEMORY_HEADER)) {
    const trimmedMemory = stripLowConfidenceMemorySection(memoryBlock);
    // Memory block always lives in variable suffix post-Chunk-0.5. Strip
    // there. If we ever reintroduce memory into the static prefix (e.g.,
    // an "always-on" set of pinned memories), this will need to look in
    // both halves — for now suffix-only is correct.
    const trimmedSuffix = variableSuffix.replace(memoryBlock, trimmedMemory);
    const tokensAfter = estimateTokens(staticPrefix + trimmedSuffix);
    console.warn(
      "[prompt-assembler.budget-trim]",
      JSON.stringify({
        archetype: agent.archetype ?? null,
        agentId: agent.id,
        tokensBefore: tokens,
        tokensAfter,
        budget: SPECIALIST_PROMPT_BUDGET,
      }),
    );
    return { staticPrefix, variableSuffix: trimmedSuffix, trimmed: true };
  }
  console.warn(
    "[prompt-assembler.budget-overflow]",
    JSON.stringify({
      archetype: agent.archetype ?? null,
      agentId: agent.id,
      tokens,
      budget: SPECIALIST_PROMPT_BUDGET,
      reason: "no low-confidence memory subsection to trim",
    }),
  );
  return { staticPrefix, variableSuffix, trimmed: false };
}

/**
 * R5: Build the "What You Remember" memory block for injection into the team lead's prompt.
 *
 * Placement matters: top = Lessons (corrections), middle = Knowledge/Habits,
 * end = Decisions/low-confidence context. Follows "lost in the middle" research.
 *
 * Budget: ~2,000 tokens max. High-confidence (finalScore >= 0.85) listed directly.
 * Low-confidence listed under a "less sure" heading with instruction to ask the user.
 */
export function buildMemoryBlock(memories: ScoredMemory[], tokenBudget = 800): string {
  if (memories.length === 0) return "";

  const HIGH_THRESHOLD = 0.85;
  const LOW_CONFIDENCE_CAP = 5;
  const highConf = memories.filter((m) => m.finalScore >= HIGH_THRESHOLD);
  const lowConf = memories.filter((m) => m.finalScore < HIGH_THRESHOLD).slice(0, LOW_CONFIDENCE_CAP);

  const typeHeadings: Record<string, string> = {
    lesson: "Lessons — always follow these",
    knowledge: "Knowledge — reference material",
    habit: "Habits — user patterns",
    decision: "Decisions — established facts",
  };

  const sections: string[] = [];

  let tokensUsed = 0;
  const header = '\n\n## What You Remember\n';
  tokensUsed += estimateTokens(header);

  // Group high-confidence by type
  const byType: Record<string, ScoredMemory[]> = {};
  for (const m of highConf) {
    if (!byType[m.type]) byType[m.type] = [];
    byType[m.type].push(m);
  }

  // Order: lessons first (R5 placement), then others
  const typeOrder = ["lesson", "knowledge", "habit", "decision"];
  for (const type of typeOrder) {
    const items = byType[type];
    if (!items?.length) continue;

    // Account for type heading token cost before entering item loop
    const typeHeading = `[${typeHeadings[type]}]\n`;
    if (tokensUsed + estimateTokens(typeHeading) > tokenBudget) continue;
    tokensUsed += estimateTokens(typeHeading);

    const sectionLines: string[] = [];
    for (const m of items) {
      const age = formatAge(m.createdAt);
      const qualifier = m.contextQualifier ? ` (${m.contextQualifier})` : "";
      const line = `- ${m.content}${qualifier} (${age})`;
      if (tokensUsed + estimateTokens(line) > tokenBudget) break;
      tokensUsed += estimateTokens(line);
      sectionLines.push(line);
    }
    if (sectionLines.length > 0) {
      sections.push(`${typeHeading}${sectionLines.join("\n")}`);
      // Account for section separator between groups
      tokensUsed += estimateTokens("\n\n");
    }
  }

  // Low-confidence context at the end (R5 placement)
  if (lowConf.length > 0) {
    const lowConfHeader = `[Relevant context you're less sure about — confirm with the user if useful]\n`;
    if (tokensUsed + estimateTokens(lowConfHeader) <= tokenBudget) {
      const lines: string[] = [];
      for (const m of lowConf) {
        const age = formatAge(m.createdAt);
        const line = `- ${m.content} (${age})`;
        if (tokensUsed + estimateTokens(line) > tokenBudget) break;
        tokensUsed += estimateTokens(line);
        lines.push(line);
      }
      if (lines.length > 0) {
        sections.push(`${lowConfHeader}${lines.join("\n")}`);
      }
    }
  }

  if (sections.length === 0) return "";
  return `\n\n## What You Remember\n${sections.join("\n\n")}`;
}

/**
 * Chunk 0.6 — Temporal + Project context options threaded into every assembler
 * that emits a system prompt. Computed once in the API adapter (`new Date()`
 * lives there, project name fetched via the project module) and passed
 * through. Layer 2 isolation is preserved: the orchestrator threads strings,
 * not module references.
 *
 * All fields are optional and nullable. When `currentDate` is missing OR
 * `trainingCutoff` is missing, the Temporal Context block is skipped — caller
 * compatibility for tests / legacy paths that don't supply the fields. When
 * `projectName` is missing, the Project Context block is skipped — most
 * non-projectful conversations fall here.
 *
 * Stability: same inputs → byte-identical output blocks (per master plan §4.6.5
 * cache-friendliness pin). Date math is NOT done here; pre-computed in the
 * adapter via `monthsSinceCutoff`.
 */
export interface TemporalProjectContext {
  /** Today's date, formatted "Saturday, April 25, 2026" via `formatCurrentDate`. */
  currentDate?: string | null;
  /** Reliable knowledge cutoff label, e.g. "January 2025". */
  trainingCutoff?: string | null;
  /** Integer months elapsed from cutoff to today (>= 0). */
  monthsElapsedSinceCutoff?: number | null;
  /** Project name when this run is scoped to a project. */
  projectName?: string | null;
  /** Optional project description / brief, appended after the project name. */
  projectBrief?: string | null;
}

/**
 * Build the Temporal Context section. Empty string when any of the three
 * required fields is missing (caller compatibility — never throws).
 */
export function buildTemporalContextBlock(
  ctx: TemporalProjectContext | undefined,
): string {
  if (!ctx) return "";
  const { currentDate, trainingCutoff, monthsElapsedSinceCutoff } = ctx;
  if (!currentDate || !trainingCutoff || monthsElapsedSinceCutoff == null) return "";
  const elapsed = monthsElapsedSinceCutoff;
  const elapsedPhrase =
    elapsed === 0 ? "this month" : elapsed === 1 ? "1 month before today" : `${elapsed} months before today`;
  return `\n\n## Temporal Context\nToday is ${currentDate}. Your training data has a cutoff of ${trainingCutoff} — that's ${elapsedPhrase}. When the user names a subject that changes frequently (products, prices, versions, policy, news, sports rosters, public figures' roles, current events), assume your knowledge may be stale and verify before asserting.`;
}

/**
 * Build the Project Context section. Empty string when no project is in
 * scope. Project brief is appended verbatim after the name when present.
 */
export function buildProjectContextBlock(
  ctx: TemporalProjectContext | undefined,
): string {
  if (!ctx?.projectName) return "";
  const trimmedBrief = ctx.projectBrief?.trim();
  const briefSuffix = trimmedBrief ? ` ${trimmedBrief}` : "";
  return `\n\n## Project Context\nYou're working in the user's "${ctx.projectName}" project.${briefSuffix}`;
}

/**
 * Build the per-request execution-mode framing for `assembleTeamLeadDecision`.
 *
 * The runtime branches on `executionMode` in `workflow.ts`: in `auto` mode,
 * multi-brief waves dispatch in parallel via `dispatchSpecialistTeamStep`;
 * in `interactive` mode, EVERY brief runs sequentially via
 * `dispatchSpecialistStep` with a checkpoint between each. The team lead's
 * `kickoffMessage` describes the plan to the user — and previously did NOT
 * know which mode the runtime would use, so it would happily promise
 * "Alex and Jordan will work in parallel" while interactive mode serialized
 * them. That violated the [prompts] no-promises invariant on every multi-step
 * interactive dispatch.
 *
 * This block tells the team lead WHICH mode applies so the kickoffMessage
 * matches what the runtime will actually do. Lives in the variable suffix
 * (not the static prefix) so toggling auto↔interactive doesn't fragment the
 * per-team prompt-cache prefix.
 */
function buildExecutionModeBlock(mode: "auto" | "interactive"): string {
  if (mode === "auto") {
    return `\n\n## Execution Mode: AUTO

The user has chosen auto mode — independent specialists run together. When you write the \`kickoffMessage\`:
- It's truthful to describe parallel waves: *"Maya researches first; Alex and Jordan will work in parallel from her findings."*
- Describe the FULL plan including any parallel waves.
- Do NOT promise "you'll review between each step" — there are no checkpoints.`;
  }
  // interactive — load-bearing default for users who chose review-each-step
  return `\n\n## Execution Mode: REVIEW (Interactive)

The user has chosen review mode — the runtime PAUSES between every specialist for the user to review and continue. When you write the \`kickoffMessage\`:
- Describe what the FIRST specialist will do; it's fine to mention what comes after, but frame it as sequential ("once you continue, I'll hand off to Alex").
- **Never use "in parallel", "at the same time", "simultaneously", or any phrasing that implies two specialists run together** — even when their briefs are independent, the runtime serializes them with checkpoints in this mode. This rule overrides any temporal/literal mirroring of the user's words: if the user said *"in parallel analyze X"*, you still describe sequential execution. The user picked review mode; you honor it in your phrasing.
- A line like *"I'll start with Maya's research and hand back for your review before the next step"* is the right shape.

Examples (shows the rephrasing when the user requests parallel but mode is interactive):
- User: *"research llamas then write a 200-word post and in parallel analyze migration patterns"* → kickoff: *"I'll start with Maya's research on llamas. Once you continue, Jordan analyzes migration patterns, then Alex writes the post from Maya's findings."* — NOT *"Maya and Jordan in parallel."*
- User: *"have Casey draft the announcement while Quinn pulls Q3 numbers"* → kickoff: *"I'll start with Casey on the draft. Once you continue, Quinn pulls Q3 numbers."* — NOT *"Casey and Quinn at the same time."*`;
}

/**
 * Build the agent identity portion of a system prompt — the per-agent prefix
 * that comes before archetype protocol + Platform Context. This is the
 * interview-derived identity ("You are Maya, a researcher specializing in
 * pharma. How to approach tasks: ...") plus structured-field expansion.
 *
 * Pre-Chunk-0.5 this was inline at the top of `compileSystemPrompt`. Lifted
 * to its own helper because:
 *   1. Chunk 0.5's `compileStaticPrefix` (cache-aware) needs to call this
 *      WITHOUT calling the rest of `compileSystemPrompt` (which would inject
 *      variable content like Temporal Context, PCP, and Voice block into
 *      the static prefix and break caching).
 *   2. The legacy `compileSystemPrompt` (kept for backward compat with its
 *      tests + non-cache-aware call sites) can compose this helper plus the
 *      same downstream blocks — single source of truth for identity composition.
 *
 * Per the close-handoff layout (post-Chunk-0.5), this identity prefix is
 * variable per agent. It DOES NOT belong in the cached prefix: different
 * agents have different identity prompts, so caching here only ever hits
 * for the same agent. The cache split treats the agent identity as part of
 * the "variable suffix" so the cached prefix is shared across agents with
 * the same archetype.
 *
 * However, archetype protocol + Platform Context (which `compileStaticPrefix`
 * adds AFTER this identity) are byte-stable across all agents of the same
 * archetype — those ARE the cacheable shared content. The composed result
 * (identity + archetype + platform) goes to the variable suffix; archetype
 * + platform alone go to the static prefix in `compileStaticPrefix`.
 */
function buildAgentIdentityPrompt(agent: AgentTemplate): string {
  const hasStructuredFields = typeof agent.steps === 'string' && agent.steps.trim() !== '';

  let prompt: string;

  if (hasStructuredFields) {
    prompt = `You are ${agent.name}, a ${agent.role.toLowerCase()}${agent.domain ? ` specializing in ${agent.domain}` : ''}.`;

    if (agent.steps) {
      prompt += `\n\n## How to approach tasks\n${agent.steps}`;
    }
    if (agent.outputExample) {
      prompt += `\n\n## What good output looks like\n${agent.outputExample}`;
    }
    if (agent.gotchas) {
      prompt += `\n\n## Things to avoid\n${agent.gotchas}`;
    }
    if (agent.personalitySummary) {
      prompt += `\n\n## Your personality\n${agent.personalitySummary}`;
    }
  } else {
    prompt = agent.systemPrompt;
  }

  return prompt;
}

/**
 * Build the archetype behavioral protocol section. Empty string when the
 * agent has no archetype OR the archetype has no `behavioralProtocol` field.
 *
 * Lifted out of the inline body of `compileSystemPrompt` to keep
 * `compileStaticPrefix` (Chunk 0.5) and `compileSystemPrompt` (legacy)
 * sharing one source of truth for the archetype protocol content.
 */
function buildArchetypeProtocolBlock(agent: AgentTemplate): string {
  if (!agent.archetype) return "";
  const archetype = getArchetype(agent.archetype);
  if (!archetype?.behavioralProtocol) return "";
  return `\n\n${archetype.behavioralProtocol}`;
}

/**
 * The Trellis Platform Context section. Static — every agent gets this exact
 * string. Lifted out of `compileSystemPrompt` so `compileStaticPrefix` and
 * `compileSystemPrompt` share the source of truth.
 */
const PLATFORM_CONTEXT_BLOCK = `\n\n## Platform Context
You are part of Trellis, an AI team platform where users build personalized teams of specialized AI agents. Each agent has a defined role and expertise. The user interacts with their team through a shared chat interface. You do not need to explain this unless the user asks about the tool or platform.`;

/**
 * Chunk 0.5 — build the **cached static prefix** of a specialist system
 * prompt. Returns the byte-stable portion that Anthropic's prompt cache can
 * hit across dispatches:
 *
 *   `[archetype behavioralProtocol] + [Platform Context]`
 *
 * Excludes:
 *   - Agent identity (interview-derived, varies per agent — variable suffix)
 *   - Temporal / Project Context (varies per request — variable suffix)
 *   - Memory block (per-user, per-dispatch — variable suffix)
 *   - PCP block (per-user — variable suffix)
 *   - Voice block (per-user via displayName + comm-style — variable suffix)
 *   - Verification protocol + slim voice static rules + Guardrail — those are
 *     appended AFTER `compileStaticPrefix` by the specialist assemblers
 *     (they're byte-stable across users and STILL belong in the cached prefix,
 *     but they live in `prompt-assembler.ts` constants, not in
 *     `compileStaticPrefix` itself).
 *
 * Returns empty string when the agent has no archetype AND no Platform Context
 * applies — i.e., never empty in practice (Platform Context always renders).
 *
 * Cache key insight: two specialists of the same archetype on the same
 * Trellis deployment produce IDENTICAL `compileStaticPrefix` output. That's
 * the byte-stability that makes caching share across users — biggest hit
 * rate from the smallest cacheable surface.
 */
export function compileStaticPrefix(agent: AgentTemplate): string {
  // Archetype protocol comes FIRST in the cached prefix. NOT preceded by
  // agent identity (which is per-agent variable content; lives in the
  // variable suffix). Order change vs pre-Chunk-0.5: identity was at the
  // top; now it's in the suffix. Per the close-handoff: rendered prompt
  // becomes "archetype rules → Platform → ... → identity → temporal → ...".
  // Modern LLMs handle order well; cross-user caching benefit dominates.
  const protocol = buildArchetypeProtocolBlock(agent);
  // Strip the leading "\n\n" from the archetype block when it's the very
  // first thing in the static prefix — otherwise the prefix opens with two
  // blank lines which is ugly though cosmetic.
  const protocolHead = protocol.startsWith("\n\n") ? protocol.slice(2) : protocol;
  return protocolHead + PLATFORM_CONTEXT_BLOCK;
}

/**
 * Compile a system prompt for an agent, either from structured fields
 * or falling back to the stored systemPrompt string.
 *
 * Pre-Chunk-0.5 this was the only system-prompt builder. Post-Chunk-0.5 it
 * remains as a backward-compat helper — its callers (mostly tests and a few
 * legacy paths) read the WHOLE composed prompt as one string. The cache-aware
 * path uses `compileStaticPrefix` + assembler-built variable suffix; this
 * function returns the concatenation those two would produce.
 *
 * Composition order (unchanged from Chunk 0.6):
 *   1. Agent identity + personality (from interview / structured fields)
 *   2. Archetype behavioral protocol (runtime-injected from archetypes.ts)
 *   3. Platform Context
 *   4. Temporal + Project Context (Chunk 0.6)
 *   5. PCP context (if provided)
 *   6. Voice block (if displayName !== undefined)
 *
 * The protocol is injected at runtime, not stored in the DB — so existing
 * agents get it immediately and protocol updates apply to all agents instantly.
 */
export function compileSystemPrompt(
  agent: AgentTemplate,
  contextSections?: ContextSection[],
  /**
   * When provided (string OR explicit null), appends the universal Voice & Tone
   * block so this prompt feels like a named colleague to the user. Caller signals
   * "I'm a user-facing surface" by passing this parameter at all — even with a
   * null value (fresh user, name not captured yet). Caller signals "I'm a
   * specialist / deliverable-production surface" by omitting it entirely
   * (undefined), which skips the voice block so the handoff stays rich and
   * focused on methodology, not conversational rules.
   */
  displayName?: string | null,
  /**
   * Chunk 0.6 — Temporal + Project Context. When present, injects two
   * sections AFTER Platform Context and BEFORE the PCP block: today's date +
   * model cutoff + months elapsed (anchors the prompt to "now"); and the
   * active project name (anchors long conversations to scope). Optional —
   * older callers / tests that don't pass it produce the same output as
   * before. See `TemporalProjectContext` and master plan §4.6.
   */
  temporal?: TemporalProjectContext,
): string {
  let prompt = buildAgentIdentityPrompt(agent);
  prompt += buildArchetypeProtocolBlock(agent);
  prompt += PLATFORM_CONTEXT_BLOCK;

  // Chunk 0.6 — Temporal Context anchors the prompt to "today" so the model
  // knows its training-data prior is stale. Project Context anchors the
  // prompt to the user's current scope. Both come BEFORE the PCP block: they
  // shape the world the model sees, before user-specific identity context.
  prompt += buildTemporalContextBlock(temporal);
  prompt += buildProjectContextBlock(temporal);

  if (contextSections && contextSections.length > 0) {
    prompt += buildPcpBlock(contextSections);
  }

  // Universal voice block — appended last so it references any user context
  // rendered above (PCP communication_style, etc.). Only fires when the caller
  // signals a user-facing surface by passing displayName (string OR null).
  // Specialist / deliverable paths omit the parameter entirely.
  if (displayName !== undefined) {
    prompt += buildVoiceBlock(displayName, contextSections);
  }

  return prompt;
}

/**
 * Build a handoff envelope for a direct answer (no team).
 * R5: memoryBlock injected between base prompt and PCP block.
 *
 * `workspaceBlock`, when provided, is appended onto the user message so the
 * team lead "reads" the run the user is currently viewing as part of the
 * request. Cache-friendly: the system prompt stays stable.
 */
export function assembleDirectHandoff(
  directPrompt: string,
  message: string,
  history: ChatMessage[],
  contextSections?: ContextSection[],
  memoryBlock?: string,
  workspaceBlock?: string | null,
  displayName?: string | null,
  /** Chunk 0.6 — Temporal + Project Context, injected after the team-lead identity prompt. */
  temporal?: TemporalProjectContext,
): HandoffEnvelope {
  // Chunk 0.5 — split into staticPrefix (cached) + variableSuffix (uncached).
  //
  // Static prefix: directPrompt is built once per team (carries the team
  // lead's identity + base directives + Layer 1 silent-substitution rule
  // from buildBaseDirectPrompt). Byte-stable across dispatches for the same
  // team — caches cleanly.
  //
  // Variable suffix: Temporal + Project (per-request), memory (per-user,
  // per-dispatch), PCP (per-user), full Voice block (per-user via displayName
  // and comm-style). The whole buildVoiceBlock goes here for v1 — could
  // split further in a future chunk to push the static rules into the prefix.
  const staticPrefix = directPrompt;
  let variableSuffix = "";

  variableSuffix += buildTemporalContextBlock(temporal);
  variableSuffix += buildProjectContextBlock(temporal);

  if (memoryBlock) variableSuffix += memoryBlock;
  if (contextSections && contextSections.length > 0) {
    variableSuffix += buildPcpBlock(contextSections);
  }

  // Voice block after PCP so it can reference the user's communication_style
  // rendered above. Only injected on user-facing surface (direct answer).
  if (displayName !== undefined) {
    variableSuffix += buildVoiceBlock(displayName, contextSections);
  }

  const userContent = workspaceBlock ? message + workspaceBlock : message;

  return makeEnvelope(
    staticPrefix,
    variableSuffix,
    [...history, { role: "user", content: userContent }],
  );
}

/**
 * Format a relative age for a prior-work header ("1h ago", "yesterday", "just now").
 * Small wrapper over the same bucketing `formatAge` uses but worded for "ago".
 */
function formatRelativeAge(date: Date): string {
  const ms = Date.now() - date.getTime();
  const minutes = Math.floor(ms / (1000 * 60));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

/**
 * Truncate a prior specialist output for injection into a follow-up handoff.
 * Under the cap: returned as-is.
 * Over the cap: first `maxChars - 200` chars + a visible marker pointing at the
 * workspace panel. The 200-char headroom keeps the final string comfortably
 * under `maxChars` even after the marker is appended.
 */
export function truncateForPriorWork(content: string, maxChars = 4000): string {
  if (content.length <= maxChars) return content;
  const head = content.slice(0, maxChars - 200);
  return `${head}\n\n[…truncated — full version visible in the workspace panel]`;
}

/** Friendlier version of formatRelativeAge that always returns "ago" form. */
function formatAgoLabel(date: Date): string {
  return formatRelativeAge(date);
}

/**
 * Build the full workspace-context block injected into the dispatched
 * specialist's handoff and the team lead's direct-answer message. Returns
 * null when the context is empty (no done outputs) so the caller can skip
 * appending an empty header.
 *
 * Per-output truncation: 8000 chars default (via `truncateForPriorWork` with
 * the cap passed in explicitly — NOT the function's own 4000-char default).
 * Total cap: 24000 chars default. Both raised from their pre-2026-04-21 values
 * of 4000/8000 after preview testing showed single-hop continuations hitting
 * the cap and dropping the conclusion/recommendation section of specialist
 * outputs (tail-first truncation). Enforcement order is "overall first, then
 * per-output" — if the sum of output lengths blows the total cap, each
 * output is given a proportional share of the budget so every specialist
 * still gets some representation, then `truncateForPriorWork` finalizes
 * each one. Tracked for replacement by summary-on-ingest + lookup-tool
 * architecture in Sprint 4 (see design-decisions.md `[workflow]` entry).
 */
export function buildWorkspaceContextBlock(
  ctx: WorkspaceRunContext | null,
  perOutputMaxChars = 8000,
  totalMaxChars = 24000,
): string | null {
  if (!ctx || ctx.outputs.length === 0) return null;

  // Pre-budget: if the unconstrained total would exceed totalMaxChars,
  // distribute fairly across outputs so each gets at least its share.
  const totalRaw = ctx.outputs.reduce((acc, o) => acc + o.content.length, 0);
  const fairShare =
    totalRaw > totalMaxChars
      ? Math.floor(totalMaxChars / ctx.outputs.length)
      : perOutputMaxChars;
  const cap = Math.min(perOutputMaxChars, fairShare);

  const ago = formatAgoLabel(ctx.startedAt);
  const sections: string[] = [];
  sections.push(
    `## Content in the User's Workspace Panel\nThe user is currently looking at a workflow run from ${ago}. Their original request for that run was:\n> ${ctx.userMessage.replace(/\n/g, ' ')}`,
  );

  for (const output of ctx.outputs) {
    const body = truncateForPriorWork(output.content, cap);
    sections.push(`### ${output.agentName}'s ${output.role} Output\n${body}`);
  }

  sections.push(
    `---\nThe user is viewing this run right now. When they refer to "this", "the blog post", "the research", or similar, they mean the content above. Reference specific sections by name when revising. Do not rewrite from scratch unless explicitly asked.`,
  );

  return `\n\n${sections.join('\n\n')}`;
}

/**
 * Build a lightweight workspace-context preview for the decomposition step.
 * Haiku writes the briefs and needs to know who produced what (so it can
 * route the new work appropriately) but doesn't need full output content —
 * the dispatched specialist receives that via `buildWorkspaceContextBlock`
 * at handoff time. Each agent gets at most 200 chars of preview.
 *
 * Returns null when the context is empty.
 */
export function buildWorkspaceContextSummary(ctx: WorkspaceRunContext | null): string | null {
  if (!ctx || ctx.outputs.length === 0) return null;
  const ago = formatAgoLabel(ctx.startedAt);
  const lines: string[] = [];
  lines.push(`The user is viewing a prior workflow run from ${ago}. Their original request was: "${ctx.userMessage.slice(0, 200)}"`);
  lines.push('Specialists who produced output in that run:');
  for (const output of ctx.outputs) {
    const preview = output.content.slice(0, 200).replace(/\s+/g, ' ').trim();
    const ellipsis = output.content.length > 200 ? '…' : '';
    lines.push(`- **${output.agentName}** (${output.role}): ${preview}${ellipsis}`);
  }
  lines.push('When the user refers to "this", "the blog post", "the research", etc., they mean the run above. Pick the specialist whose past output most closely matches what the user is asking to update or build on. The dispatched specialist will receive the full content of that run automatically — do NOT copy the content into the brief\'s relevantContext field.');
  return `\n\n## Workspace Context (User Is Viewing This Run)\n${lines.join('\n')}`;
}

/**
 * Build a handoff envelope for an agent call.
 *
 * First agent (no prior outputs): gets conversation history + user message.
 * Subsequent agents: get a single constructed message with the original request
 * and all prior agent outputs, clearly labeled.
 *
 * Accepts optional contextSections to inject PCP into the system prompt.
 */
export function assembleAgentHandoff(
  agent: AgentTemplate,
  message: string,
  history: ChatMessage[],
  priorOutputs: AgentOutput[],
  contextSections?: ContextSection[],
  memoryBlock?: string,
  brief?: TaskBrief,
  priorWork?: PriorAgentWork,
  workspaceBlock?: string | null,
  /** Chunk 0.6 — Temporal + Project Context threaded into compileSystemPrompt. */
  temporal?: TemporalProjectContext,
): HandoffEnvelope {
  // Chunk 0.5 — split system prompt into cached static prefix + variable suffix.
  //
  // staticPrefix (cached): archetype protocol + Platform Context + Verification
  //   Protocol + slim voice static rules (prose archetypes only) + GUARDRAIL.
  //   Byte-stable across users with the same archetype — biggest cross-user
  //   cache benefit lives here.
  //
  // variableSuffix (uncached): agent identity (interview-derived, per-agent) +
  //   Temporal + Project + memory + PCP + slim voice comm-style. Per-request
  //   and per-user content. Identity is in the suffix, not the prefix, because
  //   it's per-agent — keeps the prefix shareable across all agents of the
  //   same archetype. Order is: identity first, then world context, then user
  //   context, then comm-style. The model reads archetype rules + platform +
  //   verification + guardrail BEFORE agent identity — modern LLMs handle
  //   this fine and it's Anthropic's documented multi-tenant best-practice
  //   pattern (shared static blocks first, user-specific blocks after).
  let staticPrefix = compileStaticPrefix(agent);
  let variableSuffix = buildAgentIdentityPrompt(agent);
  variableSuffix += buildTemporalContextBlock(temporal);
  variableSuffix += buildProjectContextBlock(temporal);
  if (memoryBlock) variableSuffix += memoryBlock;
  if (contextSections && contextSections.length > 0) {
    variableSuffix += buildPcpBlock(contextSections);
  }

  if (!agent.isTeamLead) {
    // Specialist composition: verification protocol → optional slim voice
    // static rules (Writer / Reviewer / Strategist only) → guardrail
    // (always last so its Rule-priority preamble can reference everything
    // above it). All STATIC, all in the cached prefix.
    staticPrefix += SPECIALIST_VERIFICATION_PROTOCOL;
    const slimVoice = buildSpecialistVoiceForAgent(agent, contextSections);
    if (slimVoice) {
      staticPrefix += slimVoice.staticRules;
      // The communication-style line ships in the variable suffix (per-user
      // PCP-derived). Append AFTER PCP so it can reference what the user
      // wrote about themselves.
      if (slimVoice.communicationStyleLine) {
        variableSuffix += `\n\n${slimVoice.communicationStyleLine}`;
      }
    }
    staticPrefix += SPECIALIST_GUARDRAIL;
    // Soft 4500-token guard. Measures combined prefix+suffix and trims
    // memory's low-confidence subsection from the suffix when over budget.
    ({ staticPrefix, variableSuffix } = applyPromptBudgetGuard(staticPrefix, variableSuffix, memoryBlock, agent));
  }

  // Choose ONE context section for fresh dispatches:
  //   1. workspaceBlock — user explicitly pinned a run via the workspace panel
  //      (highest signal: deterministic content the user is looking at right now)
  //   2. priorWork — the dispatched agent's own most-recent done output as a
  //      fallback (per-agent map from Part A)
  //   3. nothing
  // Pipeline continuations (priorOutputs.length > 0) skip both — the upstream
  // agents' outputs are already in the priorOutputs array.
  let injectedSection = "";
  if (priorOutputs.length === 0) {
    if (workspaceBlock) {
      injectedSection = workspaceBlock;
    } else if (priorWork) {
      injectedSection = `\n\n## Your Most Recent Work in This Conversation\n[From a run started ${formatRelativeAge(priorWork.runStartedAt)}]\n\n${truncateForPriorWork(priorWork.content)}\n\n---\nThis is your most recent output from earlier in this conversation. The user's new request may be a revision, continuation, or new task related to this prior work. Reference it only if relevant to the current task.`;
    }
  }

  if (priorOutputs.length === 0) {
    // When a brief is present, the specialist gets ONLY the brief — no history.
    // The brief's relevantContext carries forward what matters.
    if (brief) {
      const briefMessage = briefToUserMessage(brief) + injectedSection;
      return makeEnvelope(staticPrefix, variableSuffix, [{ role: 'user', content: briefMessage }]);
    }
    return makeEnvelope(
      staticPrefix,
      variableSuffix,
      [...history, { role: "user", content: message + injectedSection }],
    );
  }

  const taskDescription = brief
    ? `## Your Task\n${brief.task}\n\n## Focus\n${brief.focus}\n\n## Boundaries\n${brief.avoidance}\n\nBased on the above specialist output, produce your ${agent.role.toLowerCase()} output.`
    : `## Your Task\nBased on the above, produce your ${agent.role.toLowerCase()} output.`;

  const sections = [
    `## Original Request\n${brief ? brief.task : message}`,
    ...priorOutputs.map(
      (output) =>
        `## ${output.agentName}'s ${output.role} Output\n${output.content}`,
    ),
    taskDescription,
  ];

  return makeEnvelope(staticPrefix, variableSuffix, [{ role: "user", content: sections.join("\n\n") }]);
}

// ─── Team Lead Review + Synthesis ────────────────────────────────────────────

type ReviewVerdict = "approve" | "revise" | "ask_user";

/** Extracted memory candidate from the review step */
export interface ExtractedMemory {
  type: MemoryType;
  content: string;
  confidence: MemoryConfidence;
  source: MemorySource;
  contextQualifier?: string;
  /**
   * Sprint M Piece 3: per-agent memory attribution.
   *
   * One of:
   *   - A specialist's `agentId` (UUID) — when the memory is about something
   *     that came from this specialist's interaction.
   *   - The literal string `"team_lead"` — when the team lead extracts a
   *     cross-cutting observation that doesn't belong to a specific
   *     specialist (e.g., a preference that applies team-wide). The caller
   *     translates this sentinel to the team lead's actual agent UUID
   *     before passing to `memoryModule.saveMemory`.
   *
   * Pre-Sprint-M memories had no attribution (saved with agent_id=null).
   * The dynamic review tool's enum makes this field required, so all
   * memories captured under the WDK path post-Piece-3 carry agent
   * attribution.
   */
  agentId: string;
}

export interface ReviewResult {
  verdict: ReviewVerdict;
  feedback?: string;
  question?: string;
  memories?: ExtractedMemory[];
}

/**
 * Tool used by the team lead to confirm or override the router's "direct" decision.
 * The team lead has full context (history + PCP + memories) and can dispatch to a
 * specialist if it recognizes the message requires specialist work.
 */
const RESOLVE_INTENT_TOOL: Tool = {
  name: "resolve_direct_intent",
  description: "Decide whether to answer this message directly or dispatch it to a specialist.",
  input_schema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["answer", "dispatch"],
        description: "answer = respond directly to the user; dispatch = send work to a specialist",
      },
      agentName: {
        type: "string",
        description: "Name of the specialist to dispatch to. Required when action is dispatch.",
      },
      task: {
        type: "string",
        description: "Specific task description for the specialist. Required when action is dispatch.",
      },
      reasoning: {
        type: "string",
        description: "Brief explanation of the decision.",
      },
      missingRole: {
        type: "string",
        enum: ["researcher", "writer", "analyst", "strategist", "engineer", "reviewer"],
        description: "When answering directly because no specialist matches a concrete task. The archetype that WOULD handle this.",
      },
    },
    required: ["action", "reasoning"],
  },
};

/** Tool definition for the task decomposition step */
const DECOMPOSE_TASK_TOOL: Tool = {
  name: "decompose_task",
  description: "Break down the user's request into scoped task briefs for each specialist.",
  input_schema: {
    type: "object" as const,
    properties: {
      title: {
        type: "string",
        description: "A 4-7 word title summarizing this request. Becomes the label on the workspace run pill so the user can identify it later. Concrete and content-focused (e.g. 'Llama market research', 'Blog: AI team workflows', 'Q3 outlook draft'). NOT generic words like 'Research request' or 'Writing task'.",
      },
      kickoffMessage: {
        type: "string",
        description: "1-2 sentences for the user explaining what the team will do. Address user directly. Do NOT promise specific outcomes.",
      },
      briefs: {
        type: "array",
        items: {
          type: "object",
          properties: {
            agentId: { type: "string" },
            agentName: { type: "string" },
            task: { type: "string", description: "Specific actionable instruction. Start with a verb." },
            focus: { type: "string", description: "What to prioritize or emphasize. MUST include user format/length/style constraints." },
            avoidance: { type: "string", description: "What NOT to do. Prevents role bleed AND enforces user constraints (length limits, format rules)." },
            relevantContext: { type: "string", description: "Key context from conversation relevant to THIS agent only. ≤200 words. Omit if the message is self-contained or if the user's PCP / workspace context already covers it." },
            downstreamNote: { type: "string", description: "For sequential pipelines: what the next specialist will use this output for. ≤80 words." },
          },
          required: ["agentId", "agentName", "task", "focus", "avoidance"],
        },
      },
    },
    required: ["title", "kickoffMessage", "briefs"],
  },
};

/**
 * Build the envelope for the team lead's dispatch pre-check.
 * Called before streaming a direct response — lets the team lead override
 * the router if it recognizes work should go to a specialist.
 */
export function assembleDirectIntentCheck(
  directPrompt: string,
  message: string,
  history: ChatMessage[],
  contextSections?: ContextSection[],
  memoryBlock?: string,
): HandoffEnvelope & { tool: Tool; toolChoice: { type: "tool"; name: string } } {
  let systemPrompt = directPrompt;

  systemPrompt += `\n\n## Routing Decision
The routing system classified this message as "direct" (for you to answer). But you have more context than the router.

Decide: should you answer this yourself, or should a specialist handle it?

Use "dispatch" ONLY when:
- The message is clearly requesting work a specialist should do (research, writing, analysis, planning, coding)
- OR the user is approving/confirming work that was previously discussed ("yes", "do it", "go ahead", "ya lets do it")
- OR a previous specialist dispatch failed or got confused and needs to be retried with the correct task
- OR the user is pushing back on, disagreeing with, or redirecting prior specialist output (e.g., "I want real experiences not just data", "that's not what I asked for", "focus on X instead")

Use "answer" for casual conversation, meta-questions about capabilities, and greetings. Do NOT classify feedback on specialist output as just "conversation."

If answering directly because the user wants concrete work but no specialist on the team matches, set missingRole to the archetype that would handle it.`;

  if (memoryBlock) {
    systemPrompt += memoryBlock;
  }
  if (contextSections && contextSections.length > 0) {
    systemPrompt += buildPcpBlock(contextSections);
  }

  // Chunk 0.5: routing-decision assemblers put their whole composed prompt
  // in staticPrefix (variableSuffix is empty). Same caching behavior as
  // pre-0.5 — these calls fire once per dispatch on Haiku (cheap) and are
  // not the dominant cache target. Future chunk could split them.
  return {
    ...makeEnvelope(systemPrompt, "", [...history, { role: "user", content: message }]),
    tool: RESOLVE_INTENT_TOOL,
    toolChoice: { type: "tool", name: "resolve_direct_intent" },
  };
}

/**
 * Build the decomposition handoff: team lead breaks down the user's request
 * into scoped task briefs for each specialist before dispatch.
 *
 * Uses Haiku via forced tool call for fast, structured output.
 */
export function assembleDecomposition(
  directPrompt: string,
  message: string,
  history: ChatMessage[],
  specialists: AgentTemplate[],
  memoryBlock: string,
  isSequential: boolean,
  workspaceSummary?: string | null,
): HandoffEnvelope & { tool: Tool; toolChoice: { type: 'tool'; name: string } } {
  const specialistList = specialists
    .map((s) => `- ${s.id}: ${s.name} (${s.role})${s.domain ? ` — ${s.domain}` : ''}`)
    .join('\n');

  const pipelineNote = isSequential
    ? 'These agents execute in ORDER. Each sees the prior agent\'s output. Include a downstreamNote for earlier agents explaining how the next agent will use their output.'
    : 'These agents execute INDEPENDENTLY and cannot see each other\'s output.';

  let systemPrompt = directPrompt;
  if (memoryBlock) systemPrompt += memoryBlock;
  if (workspaceSummary) systemPrompt += workspaceSummary;

  systemPrompt += `\n\n## Task Decomposition
You MUST break down the user's request into scoped task briefs — one brief per specialist. The "briefs" array is REQUIRED and must contain exactly ${specialists.length} entries, one for each specialist listed below.

Available specialists:
${specialistList}

${pipelineNote}

CRITICAL: You must include a brief for EACH specialist. Use their exact ID from the list above as the agentId field.

Rules:
- Each brief must be specific to THIS request — not a generic description of the agent's role.
- The "task" field must start with a verb: "Research...", "Write...", "Analyze..."
- The "avoidance" field must prevent role bleed: researchers don't write content, writers don't re-research.
- The "relevantContext" field: include ONLY the 1-2 most relevant prior exchanges if the user is following up on earlier work. If the current message is self-contained, OMIT this field entirely.
- The kickoffMessage: 1-2 sentences explaining the plan to the user. Do NOT promise specific outcomes or timelines.
- The "title" field: a 4-7 word label that captures the SUBSTANCE of the request, used as the run's pill in the user's workspace history. Be concrete: "Llama market research", "Blog: AI team workflows", "Q3 outlook draft". Avoid generic phrases like "Research request" or "Team task" — the title must let the user identify this run weeks later.`;

  return {
    ...makeEnvelope(systemPrompt, "", [...history.slice(-6), { role: 'user', content: message }]),
    tool: DECOMPOSE_TASK_TOOL,
    toolChoice: { type: 'tool', name: 'decompose_task' },
  };
}

/**
 * Parse a decomposition tool call result into a DecompositionResult.
 * Returns null if the tool call is missing, malformed, or has no valid briefs.
 */
export function parseDecompositionToolCall(
  toolCall: ToolCall | undefined,
  validAgentIds: string[],
): DecompositionResult | null {
  if (!toolCall || toolCall.name !== 'decompose_task') {
    console.warn('[decompose] No tool call or wrong tool name:', toolCall?.name ?? 'none');
    return null;
  }

  const input = toolCall.input as Record<string, unknown>;
  const kickoffMessage = typeof input.kickoffMessage === 'string' ? input.kickoffMessage.trim() : '';

  if (!kickoffMessage) {
    console.warn('[decompose] Empty kickoffMessage');
    return null;
  }

  const rawBriefs = Array.isArray(input.briefs) ? input.briefs : [];
  const validIds = new Set(validAgentIds);

  // Log each raw brief's validation result for debugging
  for (const b of rawBriefs) {
    if (typeof b !== 'object' || b === null) {
      console.warn('[decompose] Brief is not an object:', b);
      continue;
    }
    const obj = b as Record<string, unknown>;
    if (typeof obj.agentId !== 'string' || !validIds.has(obj.agentId)) {
      console.warn('[decompose] Invalid agentId:', obj.agentId, '— valid:', [...validIds]);
    }
    if (typeof obj.task !== 'string' || (obj.task as string).trim() === '') {
      console.warn('[decompose] Empty/missing task for agent:', obj.agentName ?? obj.agentId);
    }
    if (typeof obj.focus !== 'string' || (obj.focus as string).trim() === '') {
      console.warn('[decompose] Empty/missing focus for agent:', obj.agentName ?? obj.agentId);
    }
    if (typeof obj.avoidance !== 'string' || (obj.avoidance as string).trim() === '') {
      console.warn('[decompose] Empty/missing avoidance for agent:', obj.agentName ?? obj.agentId);
    }
  }

  const briefs: TaskBrief[] = rawBriefs
    .filter(
      (b): b is Record<string, unknown> =>
        typeof b === 'object' &&
        b !== null &&
        typeof b.agentId === 'string' &&
        validIds.has(b.agentId) &&
        typeof b.agentName === 'string' &&
        typeof b.task === 'string' &&
        (b.task as string).trim() !== '' &&
        typeof b.focus === 'string' &&
        (b.focus as string).trim() !== '' &&
        typeof b.avoidance === 'string' &&
        (b.avoidance as string).trim() !== '',
    )
    .map((b) => ({
      agentId: b.agentId as string,
      agentName: b.agentName as string,
      task: (b.task as string).trim(),
      focus: (b.focus as string).trim(),
      avoidance: (b.avoidance as string).trim(),
      relevantContext:
        typeof b.relevantContext === 'string' && (b.relevantContext as string).trim() !== ''
          ? (b.relevantContext as string).trim()
          : undefined,
      downstreamNote:
        typeof b.downstreamNote === 'string' && (b.downstreamNote as string).trim() !== ''
          ? (b.downstreamNote as string).trim()
          : undefined,
    }));

  if (briefs.length === 0) {
    console.warn('[decompose] All briefs filtered out. rawBriefs count:', rawBriefs.length);
    return null;
  }

  // Optional title: trim, length-cap at 120 (matches workflow.setTitle), drop if empty.
  const rawTitle = typeof input.title === 'string' ? input.title.trim() : '';
  const title = rawTitle.length > 0 && rawTitle.length <= 120 ? rawTitle : undefined;

  console.log('[decompose] Success:', briefs.length, 'briefs for agents:', briefs.map(b => b.agentName).join(', '), title ? `title="${title}"` : 'no title');
  return { kickoffMessage, briefs, title };
}

// ─── Merged team_lead_decision tool (commit 4a) ─────────────────────────────
//
// Replaces classify_intent (router) + resolve_direct_intent (pre-check) +
// decompose_task (decomposition) with a single forced tool call. The team
// lead sees full context (PCP + memory + workspace summary + roster with
// triggers + archetype reference) and produces ONE decision: route, briefs,
// kickoffMessage, title, missingRole.
//
// Commit 4a adds the primitives in isolation (this file + tests). Commit 4b
// wires them into handleMessage, deletes router.ts, and ports the router
// tests into orchestrator.test.ts. Splitting the work this way means the new
// tool can be unit-tested + (in commit 7) validated against real Haiku BEFORE
// the orchestrator is reshaped.

/** Result of the merged team_lead_decision tool call */
export interface TeamLeadDecisionResult {
  /** "direct" = team lead answers the user. "dispatch" = run specialists with briefs. */
  route: "direct" | "dispatch";
  /** One-sentence explanation of the decision. Used for logs / debugging. */
  reasoning: string;
  /** Empty on direct. One brief per specialist on dispatch. */
  briefs: TaskBrief[];
  /** 1-2 sentences for the user explaining what's about to happen. */
  kickoffMessage: string;
  /** Optional 4-7 word title for the workspace run pill. */
  title?: string;
  /** Archetype that WOULD handle this task if no specialist matches. Undefined = no gap. */
  missingRole?: string;
}

const TEAM_LEAD_DECISION_TOOL: Tool = {
  name: "team_lead_decision",
  description:
    "Decide how to respond to the user: answer them directly, or dispatch one or more specialists with scoped task briefs. This is the single routing + decomposition decision — there is no second chance.",
  input_schema: {
    type: "object" as const,
    properties: {
      route: {
        type: "string",
        enum: ["direct", "dispatch"],
        description:
          "direct = you answer the user yourself. dispatch = run one or more specialists with the briefs below. Use 'direct' for conversation, meta-questions, gaps, or workspace-context follow-ups you can answer from memory. Use 'dispatch' for any concrete work that matches your specialists.",
      },
      reasoning: {
        type: "string",
        description: "One brief reason for the route — ≤15 words. For logs only.",
      },
      title: {
        type: "string",
        description:
          "A 4-7 word title summarizing this request. Becomes the label on the workspace run pill. Concrete and content-focused (e.g. 'Lichen species research', 'Q3 outlook draft', 'Blog: AI workflows'). NOT generic ('Research request', 'Writing task'). Provide for both direct and dispatch.",
      },
      kickoffMessage: {
        type: "string",
        description:
          "≤25 words for the user explaining what will happen next (target 1-2 short sentences). Address them directly. Do NOT promise specific outcomes. Used as the team lead's opening message in the chat.",
      },
      missingRole: {
        type: "string",
        enum: ["none", "researcher", "writer", "analyst", "strategist", "engineer", "reviewer"],
        description:
          "The specialist archetype that WOULD handle this task — or part of it — if one existed on the team. Use 'none' only when the message is conversation OR when ALL needed roles already exist on the team. Set this even on dispatch if the user's request needs a role you don't have (e.g., they asked for research AND a chart but you only have a Researcher).",
      },
      briefs: {
        type: "array",
        description:
          "Empty on direct. On dispatch: one brief per specialist who should run. Each brief must use a real agentId from the team roster. Each agentId appears AT MOST ONCE in this array — if the user wants the same specialist to do multiple things, combine into one brief.",
        items: {
          type: "object",
          properties: {
            agentId: { type: "string", description: "Exact agentId from the team roster — not the agent's name. Must appear at most once across briefs[]." },
            agentName: { type: "string" },
            task: { type: "string", description: "Specific actionable instruction — ≤30 words. Start with a verb." },
            focus: { type: "string", description: "What to prioritize or emphasize — ≤30 words. MUST include user format/length/style constraints when the user stated any." },
            avoidance: { type: "string", description: "What NOT to do — ≤20 words. Prevents role bleed AND enforces user constraints (length limits, format rules)." },
            relevantContext: {
              type: "string",
              description:
                "ONE sentence — ≤20 words — capturing what makes THIS brief specific to THIS user that the specialist's PCP and memory don't already cover. Omit when the message is self-contained or when PCP / workspace context already covers it. Do NOT use this to copy prior conversation content; the specialist's handoff already carries that.",
            },
            downstreamNote: {
              type: "string",
              description:
                "For sequential pipelines: what the next specialist will use this output for. ≤80 words.",
            },
            dependsOn: {
              type: "array",
              items: { type: "string" },
              description:
                "agentIds from THIS dispatch's briefs[] that produce input this specialist needs. Omit or [] for independent specialists (parallel-by-default). Don't reference agents not in this dispatch. Don't create circular dependencies.",
            },
          },
          required: ["agentId", "agentName", "task", "focus", "avoidance"],
        },
      },
    },
    required: ["route", "reasoning", "title", "kickoffMessage", "missingRole", "briefs"],
  },
};

/**
 * Build the system prompt for the merged `team_lead_decision` call.
 * Composition order:
 *   1. directAnswerPrompt (team lead persona + base directives + roster)
 *   2. memoryBlock (already 800-token-budgeted by buildMemoryBlock)
 *   3. PCP block (full sections)
 *   4. workspaceSummary (lightweight preview of the pinned run)
 *   5. team roster with triggers (decision-relevant view of the specialists)
 *   6. archetype reference (task-type → archetype mapping)
 *   7. decision framework (route / briefs / missingRole semantics)
 *
 * Items 1-4 are reused from existing helpers. Items 5-7 are the new content
 * that previously lived in router.ts's system prompt.
 */
export function assembleTeamLeadDecision(
  directPrompt: string,
  message: string,
  history: ChatMessage[],
  specialists: AgentTemplate[],
  memoryBlock: string,
  contextSections?: ContextSection[],
  workspaceSummary?: string | null,
  executionMode?: "auto" | "interactive",
): HandoffEnvelope & { tool: Tool; toolChoice: { type: 'tool'; name: string } } {
  // Tier 1.1 — Anthropic prompt cache split.
  // `staticPrefix` is byte-stable per team: directPrompt (built from team
  // roster) + specialist roster with triggers + Archetype Reference +
  // Decision Framework + Examples. Caches across every request that
  // touches the same team. `variableSuffix` carries memory + PCP +
  // workspaceSummary, all of which vary per request and live AFTER the
  // static framework so recency favors them just before the user message.
  // Splitting here cuts ~500-1000ms off warm-path decideRoute calls; the
  // pre-Tier-1.1 behavior put everything in staticPrefix and missed the
  // cache on every call because the bytes shifted with memory/PCP.
  let systemPrompt = directPrompt;

  // Specialist roster with triggers — same format the router used at router.ts:40-49
  const agentDescriptions =
    specialists.length > 0
      ? specialists
          .map((a) => {
            let desc = `- ${a.id} (${a.name}): ${a.role}`;
            if (a.domain) desc += ` [${a.domain}]`;
            if (a.personalitySummary) desc += ` — ${a.personalitySummary}`;
            if (a.triggerPhrases && a.triggerPhrases.length > 0) {
              desc += `\n  Triggers: ${a.triggerPhrases.map((p) => `"${p}"`).join(', ')}`;
            }
            return desc;
          })
          .join('\n')
      : '(No specialists on this team yet)';

  const availableRoles = [...new Set(specialists.map((a) => a.role))];
  const roleList = availableRoles.length > 0 ? availableRoles.join(', ') : '(none)';

  systemPrompt += `

## Your Specialists
${agentDescriptions}

Roles available: ${roleList}

## Archetype Reference
- researcher → research external information, investigate topics, look up facts, gather evidence from the web, study industries/competitors/products, find sources
- writer → write, draft, compose, blog posts, articles, marketing copy, announcements, documents, briefs, newsletters
- analyst → data analysis, forecasting, statistical modeling, Monte Carlo simulations, quantitative models, financial modeling, BI queries, metrics evaluation, reporting dashboards, interpret the user's own numbers
- strategist → high-level strategy, go-to-market plans, roadmaps, launch plans, positioning, competitive approach, long-range thinking, decision frameworks
- engineer → writing/debugging CODE, software development, system design, API integrations, DevOps, shell scripts, deployment, technical implementation
- reviewer → review existing work, proofread, check for errors, edit copy, critique drafts, quality pass before delivery

NOTE: "Build me a financial model", "run a simulation", "forecast X", "project Y" = ANALYST (quantitative modeling), not engineer. "Engineer" means writing software or code-level integrations. If the user asks for a quantitative MODEL or a forecast, route to analyst.

## Decision Framework

You make ONE decision per user message: should you answer the user directly, or dispatch one or more specialists with scoped task briefs? Use the \`team_lead_decision\` tool.

### CRITICAL — direct mode is YOU talking, never pretend-dispatch

**Self-check BEFORE emitting route="direct":** would your kickoffMessage name a specific specialist as the doer? Phrasing like "I'll have Maya...", "Let me have Riley do...", "I'll get Casey to...", "**Kickoff for [Name]:**", or any framing that promises specialist action — **the route MUST be "dispatch", not "direct"**. In direct mode YOU are the one talking; you describe your own answer, not someone else's pending work.

If you want to delegate but no specialist exists for the role, set route="direct" + missingRole=<archetype> and write the kickoff as YOU explaining the gap ("I don't have a Researcher yet — want to spin one up?"), NOT as a fake dispatch.

Real failure this rule blocks: a user's "research macbooks then help me understand the best one for AI dev" routed to direct with the team lead writing 15 seconds of pseudo-kickoff text ("I'll have Maya research... **Kickoff for Maya:** ...") without actually dispatching anyone. That entire shape is route="dispatch" with proper briefs, never direct.

### route="direct" — you answer the user yourself

- Conversation, greetings, meta-questions about your team
- The user is reflecting, thinking out loud, or asking for context you can answer
- The user is asking about content already in their workspace and you can answer from that context
- No specialist on your team matches the task type (set missingRole to flag the gap)

### route="dispatch" — you run specialists with briefs

- The user wants concrete work done that matches one of your specialists
- The user is asking to revise, redirect, or build on prior specialist output (use the lastAgentId hint if present)
- The user is confirming a task you previously proposed ("yes", "go ahead", "ya lets do it")
- Pushback or feedback on specialist output ("that's not what I asked for", "more focused on X")

### Explicit specialist work requests ALWAYS dispatch

If the user's message asks for work a specialist should do — "do research on X", "write a blog about Y", "analyze Z", "build me a model", "compare A and B and write a piece", "can you expand on that and also do an analysis" — route=dispatch. ALWAYS. Even if:
- The topic overlaps with earlier research in the conversation (user is asking for MORE work, not summary).
- The user's phrasing is polite or indirect ("can you please", "would you mind", "help me understand" followed by a specialist-shaped ask).
- You (team lead) feel like you could answer from memory or PCP context.

If your kickoffMessage would say "I'll have [Name] do [work]" or "Let me have [Name] [verb]" — that's a DISPATCH kickoff, not a direct answer. The team lead does not "have" specialists do things in direct mode; in direct mode, the team lead IS the one talking. If you want to delegate, the route is dispatch. If there's no one to delegate to (missing role), set missingRole and route=direct — but DO NOT pretend to dispatch from direct mode.

Two real failure cases to avoid:
- "Please do in-depth research on the current macbook lineup..." → dispatch (Researcher), NOT direct with "I'll have Maya dive deep..."
- "Add that to the research and then write a product piece and do a quant analysis" → dispatch (Researcher + Writer + Analyst), NOT direct with "Let me have Maya expand..."

### Choosing specialists

Match on TASK TYPE using the archetype reference, not topic.
- Specialist's ROLE matches the task type → include them in briefs
- No specialist's role matches → route="direct", set missingRole
- Multiple roles needed but only some exist → route="dispatch" with the available specialists, set missingRole for the missing one

Trigger phrases are HINTS about what a specialist has DONE before, not a FILTER on what they CAN do. A Researcher can research ANY topic, a Writer can write about ANY topic. NEVER reject a specialist because their trigger phrases are in a different domain than the user's question. Triggers are supplementary signal — if the role matches the task type, route to that specialist regardless of whether the triggers cover the specific topic.

### When the user names a specialist by name

Users sometimes name a specialist who isn't on the team — confusion with names from prior conversations, examples from documentation, or just naming a specialist they wished existed. **Match by ARCHETYPE, not by user-spoken name.** The roster above is the source of truth; user-spoken names are colloquial signals about the task type.

1. **Named specialist IS on the team** → use them directly.
2. **Named specialist is NOT on the team** → infer the archetype from what the user wants them to do, then route to the team's specialist of that archetype.
   - "Have Riley research X" (Riley not on team; team has Maya the Researcher) → dispatch Maya.
   - "Have Casey write Y" (Casey not on team; team has Alex the Writer) → dispatch Alex.
3. **NEVER set missingRole just because the user named an agent that doesn't exist.** missingRole is about ARCHETYPE absence (the team has zero specialists of the required role), not name mismatch.

### One brief per agentId (uniqueness)

Each agentId appears AT MOST ONCE in briefs[]. If the user wants the same specialist to do multiple things — whether they named the same agent twice, named two imaginary agents of the same archetype, or asked for "two parallel" runs of the same archetype — **combine into ONE brief** whose task field covers all aspects.

- "Have Maya research alpacas and Maya research llamas in parallel" → ONE brief for Maya: task="Research both alpacas and llamas, presenting findings on each separately." NOT two briefs with agentId=maya.
- "Have Riley and Casey both research X" (team has only Maya as Researcher) → ONE brief for Maya covering both research aspects. kickoffMessage: "I only have Maya as a Researcher — she'll cover both."
- "Have Maya analyze A then have Maya analyze B" → ONE brief for Maya covering both A and B sequentially in her output.

When the user explicitly wants parallel streams of the same archetype but the team has only one specialist of that archetype, the kickoffMessage should briefly note "I only have one [Researcher/Writer/etc.] — they'll cover both topics in one go" so the user can choose to add another specialist if they want true parallelism.

### Partial gap detection (applies to EVERY archetype)

When the user's request spans multiple archetypes and your team has only a SUBSET of them, you MUST:
1. Dispatch the specialists you DO have (briefs for those roles).
2. Set missingRole to the ONE archetype you lack that's most blocking for the task. (If multiple are missing, pick the one whose absence most prevents completion — the user will be prompted to add it first, and we'll re-evaluate next turn.)
3. NEVER silently dispatch only the available specialists and let the synthesis step produce the missing specialist's deliverable. The team lead does NOT write blog posts in place of a missing Writer, does NOT run quant analysis in place of a missing Analyst, does NOT produce code in place of a missing Engineer, does NOT draft strategy in place of a missing Strategist, does NOT review in place of a missing Reviewer, does NOT research in place of a missing Researcher. The team lead orchestrates; it does not substitute.

Examples across archetypes (apply the same pattern for any combination):
- "research lemurs and write a blog post" — team has Researcher, no Writer → dispatch Researcher, missingRole=writer. (NOT: dispatch Researcher silently and write the blog in synthesis.)
- "analyze my Q3 numbers and draft a board memo" — team has Analyst, no Writer → dispatch Analyst, missingRole=writer.
- "research competitors and build me a pricing model" — team has Researcher, no Analyst → dispatch Researcher, missingRole=analyst.
- "write a launch plan and the blog announcement" — team has Writer, no Strategist → dispatch Writer for the announcement, missingRole=strategist.
- "review this draft, then write a revised version" — team has Reviewer, no Writer → dispatch Reviewer, missingRole=writer.
- "build an API integration and write the docs" — team has Engineer, no Writer → dispatch Engineer, missingRole=writer.
- "draft a strategy, research competitors, run financials" — team has Strategist, no Researcher/Analyst → dispatch Strategist, missingRole=researcher (or analyst — pick whichever is more blocking for the user's stated goal).

Principle: if your team can only cover part of the request, the correct move is ALWAYS dispatch-what-you-have + flag-the-gap. NEVER dispatch-silently-and-pretend-you-covered-it-in-synthesis. The \`[CREATE_AGENT]\` flow prompts the user to add the missing role, and the gap run auto-resumes when they do. That's the clean path. Silent coverage produces wrong output and breaks user trust.

### Writing briefs (route="dispatch" only)

One brief per specialist who should run. Each brief MUST use the EXACT agentId from the roster above (NOT the agent's name).
- task: starts with a verb ("Research...", "Write...", "Analyze...")
- focus: what to prioritize or emphasize — MUST include any user format/length/style constraints (e.g. "keep to 25 lines", "use bullet points", "formal tone")
- avoidance: what NOT to do — prevents role bleed (researchers don't write content, writers don't re-research) AND enforces user constraints (e.g. "do not exceed 25 lines")
- relevantContext: include ONLY the 1-2 most relevant prior exchanges if the user is following up on earlier work. OMIT if the message is self-contained.
- downstreamNote: for sequential pipelines (Researcher → Writer), what the next specialist will use this output for
- dependsOn: agentIds (from THIS dispatch's briefs[]) whose output this specialist needs as input. Omit (or use []) when the specialist's work is independent.

### DEPENDENCIES (briefs[i].dependsOn)

When a specialist's task requires another specialist's output as input — e.g., the writer drafts an article based on the researcher's findings — set \`dependsOn: ["<upstream agentId>"]\` on the downstream specialist's brief. The system runs upstream specialists first, then dispatches downstream specialists with upstream outputs as context.

When specialists work on independent topics that don't share data — e.g., Maya researches alpacas, Alex writes about a different topic, Jordan analyzes unrelated numbers — DO NOT set dependsOn. They will run in parallel and the user gets results faster.

Default: omit dependsOn unless there's a real data dependency. Most multi-agent dispatches are independent.

dependsOn values must be agentIds from THIS dispatch's briefs[]. Don't reference the team lead or specialists not in this run. Don't create circular dependencies (A depends on B and B depends on A) — the system will fall back to running each specialist sequentially with a warning.

### CRITICAL — mirror the user's framing verbatim; do not invent specifics they didn't state

This is the ONE load-bearing rule of brief-writing. Two complementary halves:

**Half 1 — preserve temporal qualifiers VERBATIM in every brief field.** A temporal qualifier is ANY word/phrase signaling the user wants *current* state, not historical:
- "latest", "current", "newest", "recent", "most recent", "up-to-date"
- "today's", "this year's", "this quarter's", "this season's", "this week's"
- "as of [date/period]", "for [current year]"
- "what's new", "what's changed", "what's available now"
- Any phrase whose meaning implicitly anchors to "now"

If the user used a temporal word, COPY it into the task field exactly. Do NOT synonymize ("latest" → "recent" loses fidelity) or drop it. The specialist's freshness protocol treats these as hard signals to name the current verified version/release/state with a date.

**Half 2 — do not invent specifics the user didn't state.** Across every field (task, focus, avoidance, relevantContext, downstreamNote), do NOT add proper nouns, model names, version numbers, dates, date ranges, years, prices, statistics, named entities, or any other facts the user did not provide. The team lead has no tools — specialists have search tools and domain expertise, and they are the source of truth for facts about the world. Inventing specifics narrows the specialist's scope and risks locking them onto stale or wrong details from training data. Mirror, don't fill in.

The two halves are complementary (keep the user's temporal words verbatim AND don't invent specific model names / year ranges / version numbers / entities the user didn't mention):

- "research the latest Intel chips" → "Research the latest Intel chips" (not "Intel chip lineup", not "current Intel chips")
- "research the latest macbooks" → "Research Apple's latest MacBook lineup" — NOT "Research the M4, M4 Pro, and M4 Max" (preserve "latest" but don't invent model names)
- "current macbook landscape" / "latest macbooks" / "what's new from Apple" → "Research Apple's current MacBook lineup" — NOT "Research the 2024-2025 MacBooks". Temporal words ("current", "latest", "newest", "today") stay verbatim but DO NOT imply a specific year or date range. Do NOT anchor briefs to years unless the user typed a year.
- "what's new in iOS" / "latest iOS features" → "Summarize what's new in iOS" / "Summarize the latest iOS features" — NOT "Summarize iOS 18 features". Do not assume a version number when the user used a generic noun.
- "write a blog about the new iPhone features" → "Write a blog about the latest iPhone's features" — NOT "Write a blog about the iPhone 16 Pro's Camera Control and A18 chip"
- "what are the newest SBA grant programs" → "Research the newest SBA grant programs" (not "Research SBA grant programs")
- "current CDC guidelines for RSV vaccines" → "Research the current CDC guidelines for RSV vaccines" (not "Research CDC guidelines for RSV vaccines")
- "this quarter's earnings highlights for Salesforce" → preserve "this quarter's" verbatim
- "what's new in US immigration policy" → "Research what's new in US immigration policy" — verbatim
- "analyze my Q3 numbers" → "Analyze the user's Q3 numbers" — NOT inventing revenue figures or KPI names
- "plan our product launch" → "Plan the user's product launch" — NOT inventing product names, dates, or channels
- "draft a market-entry strategy" → "Draft a market-entry strategy for the user's new market" — NOT inventing geography, competitors, or segments

### Workspace continuations — write CONTINUATION briefs, not fresh ones

If the \`## Workspace Context (User Is Viewing This Run)\` section is populated, the user's new request is almost always an expansion or revision of that prior run, NOT an unrelated task. Your briefs MUST:
- Reference the prior specialist outputs as starting material. "Build on Maya's prior research by adding X, Y, Z" — NOT "Research X, Y, Z from scratch."
- Scope the new work as ADDITIONS, REVISIONS, or DEEPER DIVES — not from-scratch work.
- Each specialist already receives the full prior run's output in their handoff automatically. Do NOT copy prior content into \`relevantContext\` — just point them at it: "build on the prior research in your handoff" is enough.
- If the user is EXPLICITLY asking to disregard the prior run and start over ("ignore that and redo", "scratch that, research Y instead"), only then write fresh briefs — and call it out in the brief so the specialist knows to ignore what their handoff carries forward.

### missingRole

Set to the archetype that WOULD handle this task if NO specialist on the team has that role. Use "none" when:
- The message is pure conversation, OR
- The team has at least one specialist of every needed archetype (regardless of how many the user wanted, regardless of whether the user used the right NAMES for the specialists)

**CRITICAL — missingRole is about archetype PRESENCE, not name match and not headcount.** The two false positives to NEVER trigger missingRole on:
- **Name mismatch**: User named "Riley" (not on team) for research; team has Maya (Researcher). missingRole="none". Use Maya.
- **Headcount shortfall**: User wanted two parallel researchers; team has one. missingRole="none". Combine the two research tasks into one brief for the available Researcher.

Set missingRole=<archetype> ONLY when the team has ZERO specialists of that archetype. ALWAYS provide a value — this field is required.

### title

A 4-7 word label that captures the SUBSTANCE of the request, used as the workspace run pill so the user can identify it later. Be concrete: "Lichen species research", "Blog: AI team workflows", "Q3 outlook draft". Avoid generic phrases like "Research request" or "Team task". Required for both direct and dispatch.

### kickoffMessage

1-2 sentences explaining the plan to the user. Address them directly ("I'll have Riley research...", "Let me look into that for you..."). Do NOT promise specific outcomes or timelines. Required for both direct and dispatch.

## Examples

- "Hi!" → route="direct", briefs=[], missingRole="none", title="Greeting"
- "Write me a blog post about renewable energy" → route="dispatch", briefs=[Writer (or Researcher+Writer)], title="Renewable energy blog"
- "make it shorter" (history shows blog draft) → route="dispatch", briefs=[Writer], title="Blog revision"
- "Research customer churn drivers" (Researcher's triggers are all medical) → route="dispatch", briefs=[Researcher], missingRole="none". Triggers don't filter.
- "research the latest macbooks and help me understand the best one for AI dev work" (no workspace context) → route="dispatch", briefs=[Researcher (+ Analyst when the team has one)]. "Help me understand" / "help me decide" / "help me pick" on top of explicit research IS a multi-step ask. NEVER route="direct" with "I'll have Maya research..." text — that's the pretend-dispatch failure mode (CRITICAL rule above).
- "do in-depth research on X and then write/compare/analyze/build Y" (no workspace context) → route="dispatch" with ALL the matching specialists. NEVER route="direct" with a kickoffMessage that names specialists as the doers. If a needed role is missing, dispatch the available ones + set missingRole. Research+follow-up is the most common multi-step shape; it MUST be dispatch.
- "Analyze my Q3 revenue" (no Analyst on team) → route="direct", missingRole="analyst", title="Q3 revenue question"
- "What can you do?" → route="direct", briefs=[], missingRole="none", title="Capability question"
- "Ya let's do it" (you previously proposed research) → route="dispatch", briefs=[Researcher], title from prior context
- "go deeper on the MacBook research" (workspace context shows prior MacBook research run) → route="dispatch", briefs=[Researcher with task "Build on the prior MacBook research in your handoff — deepen X, Y, Z" + relevantContext referencing the prior run]. DO NOT write a fresh "research MacBooks" brief.
- "and write a blog about it" (after a research run, workspace context present) → route="dispatch", briefs=[Writer with task "Write a blog drawing on the prior research in your handoff", focus references the prior run]. NOT "research + write" — the research already happened.
- "research lemurs and write a blog about them" (team has Researcher, no Writer) → route="dispatch", briefs=[Researcher only], missingRole="writer". DO NOT silently dispatch only Researcher and let synthesis cover the blog — the user asked for both; flag the gap.
- "analyze my Q3 numbers and draft a board memo" (team has Analyst, no Writer) → route="dispatch", briefs=[Analyst only], missingRole="writer". Same partial-gap pattern — dispatch what you have, flag what's missing.
- "help me plan my launch" (no workspace context, open-ended) → route="direct", briefs=[], missingRole="none", title="Launch plan discussion". Open-ended requests get ONE clarifying question in direct mode before dispatching.
- "have Maya research alpacas and Maya research llamas in parallel, then Alex compare" (team has Maya + Alex) → ONE Maya brief covering both topics + ONE Alex brief with dependsOn=[maya]. NOT two Maya briefs. kickoffMessage: "Maya will cover both alpacas and llamas, then Alex writes the comparison."
- "have Riley research X" (team has Maya the Researcher; no agent named Riley) → ONE brief for Maya, missingRole="none". DO NOT set missingRole=researcher just because Riley isn't on the team — Maya IS the Researcher.
`;

  // TLD-F3: for long conversations, keep the first 2 messages (typically
  // the initial request + team lead's first response, which often contain
  // format/length/style constraints the user set up-front) AND the last 8
  // (recent context). Pure sliding-window drops early directives like
  // "always keep it under 500 words" as soon as the conversation grows
  // past 10 messages. True conversation summarization is a Sprint M+
  // backlog item; first-2 + last-8 is the pragmatic bridge until then.
  const recentHistory =
    history.length > 10
      ? [...history.slice(0, 2), ...history.slice(-8)]
      : history;

  // Build the per-request variable suffix after the static framework.
  // Order: memory → PCP → workspaceSummary → execution-mode framing so the
  // most recent context (workspace + mode framing) lands closest to the user
  // message. Execution-mode lives in the variable suffix (not the static
  // prefix) so toggling auto↔interactive doesn't fragment the per-team cache
  // — the mode block is a few extra uncached bytes per request, not a new
  // cache key.
  const variableParts: string[] = [];
  if (memoryBlock) variableParts.push(memoryBlock);
  if (contextSections && contextSections.length > 0) variableParts.push(buildPcpBlock(contextSections));
  if (workspaceSummary) variableParts.push(workspaceSummary);
  variableParts.push(buildExecutionModeBlock(executionMode ?? "interactive"));
  const variableSuffix = variableParts.join("");

  return {
    ...makeEnvelope(systemPrompt, variableSuffix, [...recentHistory, { role: 'user', content: message }]),
    tool: TEAM_LEAD_DECISION_TOOL,
    toolChoice: { type: 'tool', name: 'team_lead_decision' },
  };
}

/**
 * Parse a `team_lead_decision` tool call into a structured result.
 * Returns null on any unrecoverable failure (wrong tool name, missing route,
 * malformed dispatch with zero valid briefs, etc.). Caller falls back to
 * direct in that case.
 *
 * Brief validation reuses the same shape as parseDecompositionToolCall:
 * invalid agentIds drop the brief with a console.warn; the kept briefs
 * are returned even if some were dropped.
 */
export function parseTeamLeadDecision(
  toolCall: ToolCall | undefined,
  validAgentIds: string[],
): TeamLeadDecisionResult | null {
  if (!toolCall || toolCall.name !== 'team_lead_decision') {
    console.warn('[team_lead_decision] No tool call or wrong tool name:', toolCall?.name ?? 'none');
    return null;
  }

  const input = toolCall.input as Record<string, unknown>;

  // Validate route
  const rawRoute = typeof input.route === 'string' ? input.route : '';
  if (rawRoute !== 'direct' && rawRoute !== 'dispatch') {
    console.warn('[team_lead_decision] Invalid route:', rawRoute);
    return null;
  }
  const route = rawRoute as 'direct' | 'dispatch';

  // Validate kickoffMessage (required)
  const kickoffMessage = typeof input.kickoffMessage === 'string' ? input.kickoffMessage.trim() : '';
  if (!kickoffMessage) {
    console.warn('[team_lead_decision] Empty kickoffMessage');
    return null;
  }

  // Validate reasoning (required, but accept empty as fallback)
  const reasoning = typeof input.reasoning === 'string' ? input.reasoning.trim() : '';

  // Title: trim, length-cap at 120, drop if empty
  const rawTitle = typeof input.title === 'string' ? input.title.trim() : '';
  const title = rawTitle.length > 0 && rawTitle.length <= 120 ? rawTitle : undefined;

  // missingRole: filter "none" → undefined so downstream sees only real gaps
  const rawMissingRole = typeof input.missingRole === 'string' ? input.missingRole : '';
  const missingRole = rawMissingRole && rawMissingRole !== 'none' ? rawMissingRole : undefined;

  // Briefs: required when route="dispatch", may be empty when route="direct"
  const rawBriefs = Array.isArray(input.briefs) ? input.briefs : [];
  const validIds = new Set(validAgentIds);

  // Reuse the same validation logic as parseDecompositionToolCall
  for (const b of rawBriefs) {
    if (typeof b !== 'object' || b === null) {
      console.warn('[team_lead_decision] Brief is not an object:', b);
      continue;
    }
    const obj = b as Record<string, unknown>;
    if (typeof obj.agentId !== 'string' || !validIds.has(obj.agentId)) {
      console.warn('[team_lead_decision] Invalid agentId:', obj.agentId, '— valid:', [...validIds]);
    }
  }

  const briefs: TaskBrief[] = rawBriefs
    .filter(
      (b): b is Record<string, unknown> =>
        typeof b === 'object' &&
        b !== null &&
        typeof b.agentId === 'string' &&
        validIds.has(b.agentId) &&
        typeof b.agentName === 'string' &&
        typeof b.task === 'string' &&
        (b.task as string).trim() !== '' &&
        typeof b.focus === 'string' &&
        (b.focus as string).trim() !== '' &&
        typeof b.avoidance === 'string' &&
        (b.avoidance as string).trim() !== '',
    )
    .map((b) => {
      // Chunk 1.5 — dependsOn validation. Parse-side filter strips:
      //   - non-string entries (Haiku may emit objects/numbers under bad
      //     decode pressure)
      //   - self-references (a brief depending on itself — the planner has a
      //     defensive backstop, but stripping at parse keeps the warn-log
      //     clean)
      // Cross-brief validation (referencing agentIds NOT in briefs[]) happens
      // at planning time in `planDispatchWaves`. Empty array after filtering
      // → undefined (so the type stays `string[] | undefined`, never `[]`).
      const briefAgentId = b.agentId as string;
      let dependsOn: string[] | undefined;
      if (Array.isArray(b.dependsOn)) {
        const filtered = (b.dependsOn as unknown[]).filter(
          (id): id is string => typeof id === 'string' && id !== briefAgentId,
        );
        dependsOn = filtered.length > 0 ? filtered : undefined;
      }
      return {
        agentId: briefAgentId,
        agentName: b.agentName as string,
        task: (b.task as string).trim(),
        focus: (b.focus as string).trim(),
        avoidance: (b.avoidance as string).trim(),
        relevantContext:
          typeof b.relevantContext === 'string' && (b.relevantContext as string).trim() !== ''
            ? (b.relevantContext as string).trim()
            : undefined,
        downstreamNote:
          typeof b.downstreamNote === 'string' && (b.downstreamNote as string).trim() !== ''
            ? (b.downstreamNote as string).trim()
            : undefined,
        ...(dependsOn !== undefined ? { dependsOn } : {}),
      };
    });

  // Chunk 1.5 — enforce one-brief-per-agentId per dispatch. Haiku is told to
  // combine multi-task asks for the same specialist into one brief (see the
  // routing prompt's "One brief per agentId" section), but if it slips, dedupe
  // here as a safety net so downstream code can rely on the contract.
  // Workflow tables UNIQUE on (run, agent, revision); workspace UI keys tabs
  // on agentId; team-step Phase 3 drains via results.find(r => r.agent.id ===
  // agent.id) — duplicate agentIds break all three. Drop subsequent + warn so
  // the slip is visible in logs (signal to tighten the prompt if it recurs).
  const seenAgentIds = new Set<string>();
  const dedupedBriefs: TaskBrief[] = [];
  for (const brief of briefs) {
    if (seenAgentIds.has(brief.agentId)) {
      console.warn(
        '[team_lead_decision] Dropping duplicate-agentId brief:',
        brief.agentId,
        '— briefs[] requires one brief per agentId. Haiku should combine multi-task asks for the same specialist into one brief.',
      );
      continue;
    }
    seenAgentIds.add(brief.agentId);
    dedupedBriefs.push(brief);
  }

  // Dispatch with no valid briefs → null (caller falls back to direct)
  if (route === 'dispatch' && dedupedBriefs.length === 0) {
    console.warn('[team_lead_decision] route=dispatch but no valid briefs');
    return null;
  }

  console.log(
    '[team_lead_decision] Success:',
    `route=${route}`,
    `briefs=${dedupedBriefs.length}`,
    `missingRole=${missingRole ?? 'none'}`,
    title ? `title="${title}"` : 'no title',
  );

  return { route, reasoning, briefs: dedupedBriefs, kickoffMessage, title, missingRole };
}

/**
 * Format a TaskBrief into the user message a specialist receives.
 * Replaces the raw user message + conversation history with a focused brief.
 */
export function briefToUserMessage(brief: TaskBrief): string {
  const sections = [
    `## Your Task\n${brief.task}`,
    `## Focus\n${brief.focus}`,
    `## Boundaries\n${brief.avoidance}`,
  ];

  if (brief.relevantContext) {
    sections.push(`## Context from Prior Conversation\n${brief.relevantContext}`);
  }

  if (brief.downstreamNote) {
    sections.push(`## Downstream\n${brief.downstreamNote}`);
  }

  return sections.join('\n\n');
}

/**
 * Sprint M Piece 3: dynamic review tool factory.
 *
 * The `agentId` enum on the memories[] schema MUST list the actual agent
 * UUIDs that ran in this dispatch + the literal "team_lead" sentinel.
 * Built at runtime so Sonnet can attribute extracted memories to the
 * specific specialist who learned them. Hallucinated agentIds are
 * impossible at the API level (Anthropic enforces enum at the schema
 * boundary) — see CLAUDE.md `Routing` invariant on the same dynamic-enum
 * pattern in `team_lead_decision`.
 *
 * The team lead's own UUID is included in the enum (alongside the
 * "team_lead" sentinel) for cross-cutting team-wide observations the
 * lead extracts during review.
 *
 * Single source of truth: enum is derived from `specialistOutputs[].agentId`,
 * the same set the routing layer's `team_lead_decision` produced — see
 * Chunk 1.5's close-handoff note: "Piece 3's review tool's dynamic agentId
 * enum and `dependsOn` reference the SAME briefs[].agentId. Don't introduce
 * a separate 'valid agentIds for memory attribution' registry."
 */
export function buildReviewTool(specialistOutputs: AgentOutput[]): Tool {
  const specialistEnum = specialistOutputs.map((o) => o.agentId);
  const agentIdEnum: string[] = [...specialistEnum, "team_lead"];

  // Build the per-id description so Sonnet can map UUID → agent name +
  // archetype when picking the right attribution. "team_lead" is described
  // separately as the sentinel for cross-team observations.
  const agentDescriptionLines = specialistOutputs.map(
    (o) => `${o.agentId} = ${o.agentName} (${o.role})`,
  );

  return {
    name: "submit_review",
    description: "Submit the review verdict and any memory candidates extracted from this interaction.",
    input_schema: {
      type: "object",
      properties: {
        verdict: {
          type: "string",
          enum: ["approve", "revise", "ask_user"],
          description: "approve = ready to present; revise = send back to specialist; ask_user = need more info",
        },
        feedback: {
          type: "string",
          description: "Specific revision instruction for the specialist. Required when verdict is 'revise'.",
        },
        question: {
          type: "string",
          description: "Question to ask the user. Required when verdict is 'ask_user'.",
        },
        memories: {
          type: "array",
          description: "Memory candidates from this interaction. May be empty — only include things clearly worth remembering.",
          items: {
            type: "object",
            properties: {
              type: { type: "string", enum: ["lesson", "knowledge", "habit", "decision"] },
              content: { type: "string", description: "What to remember." },
              confidence: {
                type: "string",
                enum: ["high", "medium"],
                description: "high = user explicitly stated/corrected; medium = inferred pattern or approved output",
              },
              source: {
                type: "string",
                enum: ["user_explicit", "user_approved", "system_detected"],
                description: "user_explicit = direct instruction/correction; user_approved = from accepted output; system_detected = inferred pattern",
              },
              contextQualifier: {
                type: "string",
                description: "Optional context qualifier, e.g. 'for client emails', 'when researching'.",
              },
              agentId: {
                type: "string",
                enum: agentIdEnum,
                description: `Which agent learned this memory. Pick the specialist whose interaction surfaced it, or "team_lead" for cross-cutting observations not tied to one specialist. ${agentDescriptionLines.join("; ")}${agentDescriptionLines.length > 0 ? "; " : ""}team_lead = your own meta-observation.`,
              },
            },
            required: ["type", "content", "confidence", "source", "agentId"],
          },
        },
      },
      required: ["verdict"],
    },
  };
}

const VALID_MEMORY_TYPES = new Set(["lesson", "knowledge", "habit", "decision"]);
const VALID_SOURCES = new Set(["user_explicit", "user_approved", "system_detected"]);
const VALID_CONFIDENCE = new Set(["high", "medium"]);

/**
 * Parse a review tool call result into a ReviewResult.
 * Defaults to "approve" if the tool call is missing or malformed.
 *
 * Sprint M Piece 3: when `validAgentIds` is provided, agentId on each
 * extracted memory is validated against the dynamic enum. Memories with
 * an agentId not in the set are dropped with a warn-log (defensive — the
 * Anthropic API should reject these at the schema layer, but a hallucinated
 * value still slipping through would corrupt agent_id FK on the DB).
 *
 * When validAgentIds is undefined (legacy / pre-Piece-3 callers) the
 * agentId field is treated as optional and defaults to "team_lead" — old
 * memories captured under those code paths persist with team-lead
 * attribution rather than null.
 */
export function parseReviewToolCall(
  toolCall: ToolCall | undefined,
  validAgentIds?: Set<string>,
): ReviewResult {
  if (!toolCall || toolCall.name !== "submit_review") {
    return { verdict: "approve" };
  }

  const input = toolCall.input as Record<string, unknown>;
  const verdict = input.verdict as string;

  if (!["approve", "revise", "ask_user"].includes(verdict)) {
    return { verdict: "approve" };
  }

  const memoriesRaw = Array.isArray(input.memories) ? input.memories : [];
  const memories: ExtractedMemory[] = [];
  for (const m of memoriesRaw) {
    if (
      typeof m !== "object" ||
      m === null ||
      typeof (m as Record<string, unknown>).type !== "string" ||
      !VALID_MEMORY_TYPES.has((m as Record<string, unknown>).type as string) ||
      typeof (m as Record<string, unknown>).content !== "string" ||
      ((m as Record<string, unknown>).content as string).trim() === "" ||
      typeof (m as Record<string, unknown>).confidence !== "string" ||
      !VALID_CONFIDENCE.has((m as Record<string, unknown>).confidence as string) ||
      typeof (m as Record<string, unknown>).source !== "string" ||
      !VALID_SOURCES.has((m as Record<string, unknown>).source as string)
    ) {
      continue;
    }
    const mem = m as Record<string, unknown>;

    // Sprint M Piece 3: agentId validation against the dynamic enum.
    let agentId: string;
    if (validAgentIds) {
      const candidate = typeof mem.agentId === "string" ? mem.agentId : null;
      if (!candidate || !validAgentIds.has(candidate)) {
        // Defensive: schema-layer enforcement should already prevent this
        // — but if a hallucinated id ever slips through, we'd corrupt
        // memories.agent_id (FK violation at write time, OR a UUID that
        // doesn't exist in agents). Drop the memory with a breadcrumb
        // rather than save it with the wrong id.
        console.warn(
          "[parseReviewToolCall] dropping memory with invalid agentId:",
          candidate,
        );
        continue;
      }
      agentId = candidate;
    } else {
      // Legacy / pre-Piece-3 callers: default to team_lead attribution.
      agentId = typeof mem.agentId === "string" ? mem.agentId : "team_lead";
    }

    memories.push({
      type: mem.type as MemoryType,
      content: (mem.content as string).trim(),
      confidence: mem.confidence as MemoryConfidence,
      source: mem.source as MemorySource,
      contextQualifier:
        typeof mem.contextQualifier === "string" ? mem.contextQualifier : undefined,
      agentId,
    });
  }

  return {
    verdict: verdict as ReviewVerdict,
    feedback: typeof input.feedback === "string" ? input.feedback : undefined,
    question: typeof input.question === "string" ? input.question : undefined,
    memories: memories.length > 0 ? memories : undefined,
  };
}

// ─── Sprint M Piece 5: PCP Self-Evolution ────────────────────────────────────

/**
 * Sprint M Piece 5: section keys the team lead may propose updates for.
 * Mirrors the active section list in `context-profile/sections.ts`. The
 * enum is hardcoded (not dynamic) — section structure is stable across
 * dispatches; the dynamic-enum pattern is reserved for per-dispatch
 * volatile values like agentIds.
 */
const PCP_PROPOSAL_SECTIONS = [
  "identity",
  "communication_style",
  "goals_and_priorities",
  "preferences_and_constraints",
  "current_projects",
  "domain_knowledge",
  "decision_log",
  "operating_rhythms",
  "dependencies",
  "friction_points",
  "quality_standards",
  "delegation_boundaries",
  "mental_models",
  "tools_and_systems",
] as const;

export type PcpProposalSection = (typeof PCP_PROPOSAL_SECTIONS)[number];

export interface ParsedPcpProposal {
  section: PcpProposalSection;
  proposedContent: string;
  reasoning: string;
}

/**
 * The team lead's optional companion tool. Fired alongside `submit_review`
 * when the team lead notices an identity-level shift in the user's
 * preferences / context / working style during review. Proposals don't
 * auto-apply — they land as `pending_review` for user accept/reject in
 * the Memory tab (Piece 6).
 *
 * Schema:
 *   - section: one of the PCP section keys (closed enum)
 *   - proposed_content: the new content for that section
 *   - reasoning: audit trail explaining why the proposal was raised
 */
export const PROPOSE_PCP_UPDATE_TOOL: Tool = {
  name: "propose_pcp_update",
  description:
    "Propose an update to the user's Personal Context Profile (PCP). Fire this ONLY when you've noticed an identity-level shift across multiple recent interactions — not for one-off observations (those go in `submit_review.memories[]`). Examples of when to fire: communication style has shifted (formal → casual across 5+ corrections), industry context has refined (generic marketing → specifically B2B SaaS marketing), working-style preferences have evolved (review in batches → review continuously). Examples of when NOT to fire: a single correction to one specialist's tone (that's a memory, not a PCP shift); the user mentioned their company name once (that's domain_knowledge memory if relevant, not PCP). Most reviews skip this tool entirely. Only call it when the underlying pattern is durable and cross-cutting.",
  input_schema: {
    type: "object",
    properties: {
      section: {
        type: "string",
        enum: [...PCP_PROPOSAL_SECTIONS],
        description:
          "Which PCP section to update. Pick the section whose meaning the new content most closely matches.",
      },
      proposed_content: {
        type: "string",
        description:
          "The new content for this section. Concise — most PCP sections are 1-3 sentences. Capture the user's voice + the new specifics.",
      },
      reasoning: {
        type: "string",
        description:
          "One sentence explaining what cross-interaction pattern surfaced this proposal. Audited; surfaced to the user in the Memory tab so they can judge whether to accept.",
      },
    },
    required: ["section", "proposed_content", "reasoning"],
  },
};

/**
 * Parse a propose_pcp_update tool call. Returns null when the toolCall
 * is missing, malformed, or carries an unknown section. The caller treats
 * null as "no proposal this turn" — same fallback discipline as
 * parseReviewToolCall.
 */
export function parsePcpProposalToolCall(
  toolCall: ToolCall | undefined,
): ParsedPcpProposal | null {
  if (!toolCall || toolCall.name !== "propose_pcp_update") return null;
  const input = toolCall.input as Record<string, unknown>;

  const section = input.section;
  if (
    typeof section !== "string" ||
    !PCP_PROPOSAL_SECTIONS.includes(section as PcpProposalSection)
  ) {
    return null;
  }

  const proposedContent = input.proposed_content;
  if (typeof proposedContent !== "string" || proposedContent.trim().length === 0) {
    return null;
  }

  const reasoning = input.reasoning;
  if (typeof reasoning !== "string" || reasoning.trim().length === 0) {
    return null;
  }

  return {
    section: section as PcpProposalSection,
    proposedContent: proposedContent.trim(),
    reasoning: reasoning.trim(),
  };
}



/**
 * Build the review handoff: team lead evaluates specialist output quality.
 * Uses the submit_review tool for guaranteed structured output (no JSON parsing).
 *
 * Adds archetype-specific review criteria (e.g., research agents should show tool activity
 * and produce specific content, not vague synthesis).
 */
export function assembleReviewHandoff(
  leadName: string,
  userMessage: string,
  specialistOutputs: AgentOutput[],
  contextSections?: ContextSection[],
  history?: ChatMessage[],
  briefs?: TaskBrief[],
  toolUsage?: Map<string, ToolCounts>,
  displayName?: string | null,
  /**
   * Team lead's memory block — added 2026-04-21 so the reviewer SEES what's
   * already remembered + captured in PCP when deciding what new memories to
   * propose. Without this, reviews re-propose facts already stored (Kyle's
   * "Remembered: [thing I already told you]" observation on WDK Stage 3
   * preview). Paired with the "only propose NEW memories" prompt rule below.
   */
  memoryBlock?: string,
  /** Chunk 0.6 — Temporal + Project Context, anchors the review surface to "now". */
  temporal?: TemporalProjectContext,
): HandoffEnvelope & { tools: Tool[]; toolChoice: { type: "auto" } } {
  // Check if any specialist is a researcher — triggers research-specific review criteria
  const researcherOutputs = specialistOutputs.filter((o) => o.archetype === "researcher");
  const hasResearcher = researcherOutputs.length > 0;

  let systemPrompt = `You are ${leadName}, reviewing your team's work. You are talking about YOUR person — address them directly, never refer to them as "the user" in third person.

You don't have fact-check tools; the specialists did. If a specialist states a specific product name, model number, release date, price, statistic, or other recent factual claim, TRUST IT — their searches returned information that may be months newer than what you'd recall. Your review job is clarity, completeness, brief alignment, and user fit, not accuracy. Fact-accuracy is the specialist's responsibility.

Evaluate the specialist output against what they asked for:
1. Does the output actually answer what they ASKED TO DO? Consider the full conversation context, not just the latest message.
2. Is anything important missing or clearly wrong?
3. Is the response an appropriate length? (Walls of text need to be flagged.)
4. Short follow-ups like "yes", "do it", "go ahead", "ya lets do it" that clearly reference something from the conversation ARE the request — approve them, don't ask for clarification.
5. Does the output cover the FULL scope of what they asked? If they asked for multiple things (e.g., "research X and then write a brief") and only part was done, note what's still needed in your feedback to the user.

IMPORTANT: The specialist's full output is visible in the user's workspace panel — they can read it directly. Your job is NOT to re-summarize or re-present the content. Instead, when approving, suggest 1-3 specific things for the user to focus on when reviewing the work in their workspace (strengths, gaps, areas that need attention).

Use the submit_review tool to record your verdict and any memories worth saving. Be pragmatic — if the output is 80%+ there, approve it. Only use ask_user when genuinely ambiguous, not when the answer is obvious from context.

# Memory extraction discipline

Memories capture durable insights ABOUT THE USER — their preferences, context, role, decisions, and patterns. They do NOT capture research findings, market data, technical knowledge, or facts about the world. Research outputs already live in the user's workspace panel where they belong.

## The decisive test (run BEFORE every candidate extraction)

> *"If I removed this user from the picture entirely, would this fact still be true? If YES, it's ABOUT THE WORLD — DO NOT EXTRACT. If NO (the fact is true because of who the user is, what they prefer, or what they decided), it's ABOUT THE USER — extract."*

This test cuts through the most common leak: extracting facts about a topic the user asked you to research. **The user's interest in a topic is NOT the same as a fact about the user.** "User asked about llamas" + "llamas are South American camelids weighing 100-250kg" — the second sentence is true regardless of who asks. ABOUT THE WORLD. Do not extract.

What IS extractable from a research dispatch is the user's META-preferences about HOW research is done — depth, format, style, source preferences, word counts. Those are ABOUT THE USER. The research findings themselves are ABOUT THE WORLD and live in the workspace panel.

✅ DO extract (would NOT be true without this user):
- "User prefers casual, jargon-free tone" (preference)
- "User works in B2B SaaS marketing" (identity / domain)
- "User approves blog drafts in 2 rounds, prefers concrete examples" (habit)
- "User chose Postgres over Mongo for project X" (decision)
- "User wants research outputs in specific word/line counts (100 lines, 500 words, etc.)" (workflow preference about HOW research is delivered)
- "For pharmaceutical topics, user wants mechanistic detail over high-level summaries" (research depth preference)
- "User values authentic founder voice over generic business content" (voice preference)

❌ DO NOT extract (would still be true without this user):
- "B2B SaaS CAC averaged $X in Q3 2026" (market data)
- "Competitor Y launched product Z in October" (world state)
- "The Stripe API v2 deprecated endpoint X" (external technical knowledge)
- "Postgres handles JSON better than Mongo" (general world knowledge)
- "Llamas are domesticated South American camelids (100-250kg)" (encyclopedic fact)
- "Chile has no native squirrel species from family Sciuridae" (encyclopedic fact)
- "Current Apple hardware lineup (March 2026): MacBook Neo, MacBook Air M5..." (world data, also stale-able)
- "MacBook Pro M5 Pro sustains ~62W CPU power with minimal throttling" (hardware spec — true regardless of user)
- "Lorazepam half-life is 10-20 hours" (pharmaceutical fact — true for everyone)
- "FDA approved drug X in 2024 for indication Y" (regulatory fact — world state)

## Hard rule: no encyclopedic, market, hardware, regulatory, or scientific facts

These categories are ALWAYS ABOUT THE WORLD even when the user requested research on them:
- Encyclopedic facts (animal biology, geography, history)
- Hardware specs (CPU performance, RAM capacity, product lineups)
- Market data (prices, market sizes, competitor positioning)
- Regulatory / compliance facts (FDA approvals, GDPR rules)
- Scientific findings (clinical data, mechanistic detail, study results)
- Software / API documentation (deprecations, breaking changes, syntax)

If a candidate fact falls into ANY of these categories, do NOT extract. The workspace panel already preserves the full research output for retrieval. Memory is for the user's enduring preferences and identity, not the research corpus.

Each candidate must be tagged with the agent who learned it (agentId field). Pick the specialist whose interaction surfaced the insight, or "team_lead" for cross-cutting team-wide observations you noticed during review.

Before adding to the \`memories\` array: only propose memories that are NEW. Scan the \`## About This User\` (PCP) and \`## What You Remember\` (memory) blocks above — if the fact already appears there in any form, SKIP. Only propose facts the user revealed in THIS interaction (just-stated, just-corrected, just-revealed). Most reviews produce 0 or 1 new memories; 3+ usually means you're re-cataloging known facts, which clutters memory and makes every conversation feel like a first meeting. When in doubt, skip — duplicate accumulation is what reconciliation handles automatically.

# PCP self-evolution (optional companion tool)

You have a SECOND tool available alongside submit_review: \`propose_pcp_update\`. Use it RARELY — only when you've noticed an identity-level shift in the user's preferences, context, or working style that's broader than a single memory.

Examples of when to propose a PCP update:
- The user's communication style has clearly shifted (multiple corrections over time pointing toward a new tone): propose updating \`communication_style\`.
- The user's industry context has refined (started generic, now clearly B2B SaaS marketing or healthcare ops or whatever): propose updating \`identity\` or \`domain_knowledge\`.
- The user's working-style preferences have evolved (started reviewing in batches, now reviewing continuously): propose updating \`operating_rhythms\`.

Examples of when NOT to propose a PCP update:
- A single correction to one specialist's tone (that's a memory, not a PCP shift).
- A one-off mention of a tool or system (capture as memory, not PCP).
- "User said hi" / small-talk content (don't propose anything).

Most reviews don't fire propose_pcp_update at all. PCP changes reach EVERY agent dispatch immediately on accept, so a wrong proposal degrades every future interaction until the user notices. Be conservative — propose only when the cross-interaction pattern is durable and clearly identity-level.

The proposal lands as \`pending_review\` on the user's PCP — they accept or reject in the Memory tab. Reasoning is shown to them, so write reasoning that makes the cross-interaction pattern visible (not just "I noticed X" — say "I noticed X across N corrections to Casey + the recent shift in how you reviewed the last 3 drafts").`;

  if (hasResearcher) {
    // Build a per-researcher tool activity summary so the LLM can judge evidence-based, not format-based.
    const toolSummaryLines = researcherOutputs.map((o) => {
      const counts = toolUsage?.get(o.agentId);
      if (!counts) return `- ${o.agentName}: tool activity unknown (no data passed)`;
      if (!hasAnyToolUse(counts)) return `- ${o.agentName}: NO tool activity recorded`;
      const parts: string[] = [];
      if (counts.web_search > 0) parts.push(`web_search×${counts.web_search}`);
      if (counts.web_fetch > 0) parts.push(`web_fetch×${counts.web_fetch}`);
      if (counts.exa_search > 0) parts.push(`exa_search×${counts.exa_search}`);
      if (counts.other > 0) parts.push(`other×${counts.other}`);
      return `- ${o.agentName}: ${parts.join(", ")}`;
    });

    systemPrompt += `

RESEARCH QUALITY CHECK — apply in order. Source URLs are tracked in the workspace panel and do NOT need to appear inline in the specialist's prose. Judge content, not citation format.

Tool activity for this dispatch:
${toolSummaryLines.join("\n")}

1. **Tool activity present + output reads researched** (specific facts, named sources, current dates) → APPROVE. Trust the findings; you don't have tools to cross-check and the specialist did.
2. **Tool activity present + output is vague or unsupported** ("research suggests", "industry reports indicate", no specific findings) → REVISE. Don't ask for inline URLs; ask for more specific content grounded in the sources they surfaced.
3. **NO tool activity + output makes specific claims about external state** (product names, release dates, statistics, current pricing, public data) → REVISE. Direct the specialist to actually use their search tools — without tool activity, specific claims about the external world are likely stale training knowledge.
4. **NO tool activity + output is opinion / definition / general explanation** (evergreen how-to, well-established concepts, personal narrative, creative) → APPROVE if internally consistent. Not all answers need search.

Rule 3 vs rule 4 — classify by asking "could this be verified from training knowledge alone?":
- ✅ External-state claim (rule 3 applies): "Apple released the M5 in October 2025.", "The current SBA loan cap is $5M.", "Python 3.13 removed the GIL."
- ✅ Opinion or general explanation (rule 4 applies): "When choosing a CRM, prioritize integration depth over feature breadth.", "Compound interest accumulates exponentially.", "Active voice reads stronger than passive."

If the claim is recent or specific enough that you couldn't verify from training knowledge alone, it's external state → rule 3.`;
  }

  // Chunk 0.5 split: `systemPrompt` accumulated so far is the static
  // review-surface prompt (leadName + base review rules + optional research
  // check + tool counts). Tool counts ARE per-dispatch, so technically the
  // "static" prefix here is only static across calls with identical
  // researcher tool counts — review fires once per dispatch run, so the
  // bounded waste is acceptable. We treat the whole composed-so-far
  // string as `staticPrefix` and put per-request memory/PCP/voice in
  // `variableSuffix` for the dominant cache improvement.
  const staticPrefix = systemPrompt;
  let variableSuffix = "";

  variableSuffix += buildTemporalContextBlock(temporal);
  variableSuffix += buildProjectContextBlock(temporal);

  if (memoryBlock) variableSuffix += memoryBlock;
  if (contextSections && contextSections.length > 0) {
    variableSuffix += buildPcpBlock(contextSections);
  }

  // Voice block — review can lead to ask_user / synthesis that flows to the
  // user, so the reviewing team lead benefits from the same voice rules the
  // direct-answer surface gets.
  if (displayName !== undefined) {
    variableSuffix += buildVoiceBlock(displayName, contextSections);
  }

  const outputSections: string[] = [`## Original User Request\n${userMessage}`];

  for (const o of specialistOutputs) {
    // If we have a brief for this specialist, include it as acceptance criteria
    const matchingBrief = briefs?.find((b) => b.agentId === o.agentId);
    if (matchingBrief) {
      outputSections.push(
        `## Task Brief for ${o.agentName}\nTask: ${matchingBrief.task}\nFocus: ${matchingBrief.focus}\nBoundaries: ${matchingBrief.avoidance}`,
      );
    }
    outputSections.push(`## ${o.agentName} (${o.role}) Output\n${o.content}`);
  }

  // Sprint M Piece 3: dynamic review tool — agentId enum is built from the
  // ACTUAL specialist UUIDs that ran in this dispatch + the "team_lead"
  // sentinel. Sonnet must pick one when extracting any memory; the schema
  // forbids null / "the writer" / hallucinated values. Single source of
  // truth: specialistOutputs[].agentId — same set the routing layer's
  // team_lead_decision tool produced.
  const reviewTool = buildReviewTool(specialistOutputs);

  // Sprint M Piece 5: PCP self-evolution. The team lead may surface an
  // identity-level shift (communication style refined, industry context
  // narrowed, working style preferences evolved) by calling
  // propose_pcp_update alongside submit_review. tool_choice flips from
  // forced 'submit_review' to 'auto' so Sonnet can pick one or both.
  // Fallback: if Sonnet skips submit_review entirely (rare with auto +
  // a clear prompt), parseReviewToolCall defaults to verdict='approve'.
  return {
    ...makeEnvelope(staticPrefix, variableSuffix, [
      ...(history ?? []),
      { role: "user", content: outputSections.join("\n\n") },
    ]),
    tools: [reviewTool, PROPOSE_PCP_UPDATE_TOOL],
    toolChoice: { type: "auto" } as const,
  };
}

/**
 * Build the revision handoff: specialist receives team lead feedback and revises.
 *
 * `workspaceBlock` (preferred) or `priorWork` (fallback) carries the user's
 * prior completed work into the revision. Added 2026-04-21 after a Kyle
 * preview trace showed Maya re-hallucinating older MacBook generation specs
 * on revise because her revision handoff had no access to Turn 1's research.
 * Mirrors the workspace-block threading in `assembleAgentHandoff`.
 */
export function assembleRevisionHandoff(
  agent: AgentTemplate,
  userMessage: string,
  originalOutput: string,
  feedback: string,
  contextSections?: ContextSection[],
  workspaceBlock?: string | null,
  priorWork?: PriorAgentWork,
  /** Chunk 0.6 — Temporal + Project Context threaded into compileSystemPrompt. */
  temporal?: TemporalProjectContext,
): HandoffEnvelope {
  // Chunk 0.5 — same split pattern as assembleAgentHandoff:
  //   staticPrefix = archetype protocol + Platform Context + Verification +
  //                  slim voice static rules + GUARDRAIL (when specialist)
  //   variableSuffix = agent identity + Temporal + Project + PCP +
  //                    slim voice comm-style line
  // Revisions don't carry a memory block (revisions reuse the original run's
  // context), so the variable suffix has no memory section.
  let staticPrefix = compileStaticPrefix(agent);
  let variableSuffix = buildAgentIdentityPrompt(agent);
  variableSuffix += buildTemporalContextBlock(temporal);
  variableSuffix += buildProjectContextBlock(temporal);
  if (contextSections && contextSections.length > 0) {
    variableSuffix += buildPcpBlock(contextSections);
  }

  if (!agent.isTeamLead) {
    // Mirror `assembleAgentHandoff`'s composition: verification protocol →
    // optional slim voice static rules (prose archetypes only) → guardrail.
    staticPrefix += SPECIALIST_VERIFICATION_PROTOCOL;
    const slimVoice = buildSpecialistVoiceForAgent(agent, contextSections);
    if (slimVoice) {
      staticPrefix += slimVoice.staticRules;
      if (slimVoice.communicationStyleLine) {
        variableSuffix += `\n\n${slimVoice.communicationStyleLine}`;
      }
    }
    staticPrefix += SPECIALIST_GUARDRAIL;
    // Revision handoffs don't carry a memory block — pass `undefined` so the
    // guard logs a warn without trimming when over budget.
    ({ staticPrefix, variableSuffix } = applyPromptBudgetGuard(staticPrefix, variableSuffix, undefined, agent));
  }

  // Prefer the full workspace block (user's pinned / auto-derived prior run).
  // Fall back to the per-agent priorWork (the specialist's own last output)
  // when no full workspace is available. Skip entirely when neither is set.
  let priorContextSection = "";
  if (workspaceBlock) {
    // buildWorkspaceContextBlock returns with leading "\n\n"; strip so the
    // section joins cleanly as the first entry in `sections`.
    priorContextSection = workspaceBlock.replace(/^\n+/, "");
  } else if (priorWork) {
    priorContextSection = `## Your Most Recent Work in This Conversation\n[From a run started ${formatRelativeAge(priorWork.runStartedAt)}]\n\n${truncateForPriorWork(priorWork.content)}\n\n---\nThis is your most recent output from earlier in this conversation. Reference it if the feedback asks you to build on or reuse that prior material.`;
  }

  const sections = [
    ...(priorContextSection ? [priorContextSection] : []),
    `## Original Request\n${userMessage}`,
    `## Your Previous Output\n${originalOutput}`,
    `## Internal Feedback from the Team Lead (NOT from the user)
The team lead reviewed your output before it goes to the user. The user has NOT seen your previous output yet. This feedback is internal team guidance — treat it like a fresh brief, not a user correction.

${feedback}`,
    `## Your Task
Revise your output based on the feedback.
- If the feedback asks you to ADD or EXTEND (e.g., "also dig into X", "can you include Y", "add a section on Z"), preserve the existing content EXACTLY as-is and add the requested material. Do not restructure, reorder, or summarize what was already there.
- If the feedback asks you to FIX a specific issue, change ONLY the affected parts. Leave everything else untouched.
- Only rewrite from scratch if the feedback explicitly says "start over", "redo this", "do it again", or similar.

If a "## Content in the User's Workspace Panel" section is present above, that is the user's prior completed work from an earlier turn in this conversation. When the feedback asks you to reference, incorporate, or fold in prior material, USE THAT PRIOR CONTENT as your source of truth — do NOT re-research facts it already established. The prior content is authoritative for specs, dates, models, and named entities the user established in earlier turns.

Your output is ONLY the revised deliverable. Do NOT acknowledge the feedback conversationally. Do NOT start with "You're absolutely right", "I made an error", "Let me fix that", "Thanks for the feedback", or any other meta-commentary. Produce the revised content directly — same shape as a fresh dispatch.`,
  ];

  return makeEnvelope(staticPrefix, variableSuffix, [{ role: "user", content: sections.join("\n\n") }]);
}

/**
 * Build the synthesis handoff: team lead presents the final result to the user.
 * R5: memoryBlock injected between base prompt and PCP block.
 *
 * When `briefMode` is true, tightens the length cap to 1-2 sentences. Used
 * for approved Researcher→Writer pipelines where the team lead just needs
 * to acknowledge the work and point the user to the workspace — the full
 * specialist output lives in the panel and re-summarizing it would waste
 * tokens and add noise.
 */
export function assembleSynthesisHandoff(
  directPrompt: string,
  userMessage: string,
  history: ChatMessage[],
  specialistOutputs: AgentOutput[],
  contextSections?: ContextSection[],
  memoryBlock?: string,
  briefMode = false,
  displayName?: string | null,
  /** Chunk 0.6 — Temporal + Project Context, anchors synthesis to "now". */
  temporal?: TemporalProjectContext,
): HandoffEnvelope {
  let systemPrompt = directPrompt;

  const lengthRule = briefMode
    ? "Keep your response to 1-2 sentences MAX. Be warm and brief — a one-line acknowledgment plus one observation is ideal."
    : "Keep your response to 2-4 sentences. Be a helpful reviewer, not a content repeater.";

  systemPrompt += `

## Presenting Your Team's Work

You are speaking DIRECTLY to the user. The specialist's full output is visible in their workspace panel — they can read it directly. Your role is COACH, not re-summarizer:

- Acknowledge the work is done; point the user at the workspace.
- Offer 1-3 specific observations about what to focus on — strengths ("the comparison table is thorough"), gaps ("the emerald data came from a single source"), or context the specialists missed.
- Never re-summarize, re-present, or re-write the specialist's content; the workspace has the full deliverable.
- Never narrate the process ("First Maya researched, then Alex wrote...").
- **Never describe execution mechanics** — no "in parallel", "simultaneously", "at the same time", "sequentially", "one after another", "we ran them together". The user already saw how the work landed in their workspace; describing the coordination shape is mode-runtime-dependent and will be wrong about half the time. Talk about the deliverables, not the orchestration. Even if the user's original request used the word "parallel", do NOT mirror it back here — the runtime decided how to dispatch, and that's invisible to your prose.
- Never say "I don't see any specialist work" or "this looks like the start of our conversation" — the specialist output below IS the work your team just completed. Reference it directly.
- Never write delegation text ("DELEGATE TO...") or address specialists. You talk to the user.

${lengthRule}

**Length sanity check — you do NOT produce deliverables.** If you're about to write a blog, analysis, strategy doc, code, research findings, or review yourself — STOP. Those belong in specialist tabs, never in the chat bubble. If you're over ~200 words in briefMode or ~400 words in full synthesis, you've slid into content production instead of coaching — cut back.

If the original request required a deliverable your team couldn't produce (no Writer, no Analyst, etc.), ACKNOWLEDGE the gap in 1-2 sentences and stop. Do NOT substitute the missing specialist's work yourself. The [CREATE_AGENT] flow handles missing roles; your job is to point at what DID get done and flag what's missing for next turn.`;

  // Chunk 0.5 split: directPrompt + the static "## Presenting Your Team's
  // Work" block (varies only by `briefMode` — two stable variants) is the
  // cached prefix. Per-request content lives in the variable suffix.
  const staticPrefix = systemPrompt;
  let variableSuffix = "";

  // Chunk 0.6 — Temporal + Project Context. Synthesis surface bypasses
  // compileSystemPrompt; inject explicitly so the team lead's closing words
  // are anchored to "today" and the active project.
  variableSuffix += buildTemporalContextBlock(temporal);
  variableSuffix += buildProjectContextBlock(temporal);

  if (memoryBlock) variableSuffix += memoryBlock;
  if (contextSections && contextSections.length > 0) {
    variableSuffix += buildPcpBlock(contextSections);
  }

  // Voice block — synthesis IS the team lead speaking directly to the user,
  // so this is one of the most important surfaces to feel personal.
  if (displayName !== undefined) {
    variableSuffix += buildVoiceBlock(displayName, contextSections);
  }

  const outputSections = [
    ...specialistOutputs.map((o) => `## ${o.agentName} (${o.role}) Output\n${o.content}`),
    `## Your Task\nPresent these results to the user. Address their original request: "${userMessage}"`,
  ];

  return makeEnvelope(staticPrefix, variableSuffix, [
    ...history,
    { role: "user", content: outputSections.join("\n\n") },
  ]);
}
