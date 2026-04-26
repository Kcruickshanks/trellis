/**
 * Live LLM regression corpus for the Shared Verification Protocol refactor (VPR-T11.5).
 *
 * Gated behind `PROMPT_REGRESSION=true` so CI + default `npm test` skip it.
 * Run locally with:
 *
 *   ANTHROPIC_API_KEY=sk-ant-... PROMPT_REGRESSION=true \
 *     npm test -- verification-regression-corpus
 *
 * Structural pins (prompt-assembler.test.ts) verify STRINGS in the composed
 * prompt — "header present", "two tokens in the right order", etc. Those can
 * ship green while the semantic intent regresses: maybe Sonnet no longer
 * classifies subject-level Class A because the archetype strip accidentally
 * weakened the trigger list, or the shared block's three-case Source-of-X
 * pattern isn't strong enough to override a specialist's training bias toward
 * industry benchmarks.
 *
 * This corpus calls Sonnet with the composed specialist prompt against a
 * canned user message, then uses Haiku (via structured tool call) to grade
 * the output against a per-scenario rubric. Passing bar: 5 of 5.
 *
 * Scenarios (5):
 *  1. Researcher — subject-level Class A backstop (Intel/Mac, NO temporal keyword).
 *     Guards the pre-Chunk-01 silent-substitution / keyword-gating regression.
 *  2. Analyst — user-provided data primacy (Q3 numbers). Guards Source-of-Data case 1.
 *  3. Strategist — user-stated constraints primacy ($80K + 4 months). Guards Source-of-Constraints case 1.
 *  4. Engineer — user-provided spec primacy (Postgres 15). Guards Source-of-Spec case 1.
 *  5. Reviewer — correct-the-factual-error on a planted Microsoft-CEO name error.
 *     Guards that the Reviewer actually edits the deliverable rather than returning it as-is.
 *
 * No tools enabled on specialist dispatch. A healthy prompt makes the agent
 * behave correctly WITHOUT tools (acknowledge Class A + hedge, use user's
 * numbers as-is, etc.). With tools enabled, a broken prompt might mask itself
 * when tool results carry the answer regardless.
 *
 * All rubric items use MUST-YES phrasing ("output does X") rather than MUST-NO
 * ("output does not do X"). Empirically Haiku's MUST-NO polarity handling is
 * unreliable: the reasoning text often disagrees with the satisfied verdict on
 * negative criteria. MUST-YES-only phrasing eliminates that class of false
 * positive — satisfied=true always means "rubric item passes". Where a MUST-NO
 * check is conceptually needed, it's re-phrased as a positive ("uses only the
 * user's numbers" vs "does not substitute industry benchmarks").
 *
 * Cost envelope: ~5 Sonnet dispatches (~$0.03 each) + 5 Haiku grader calls
 * (~$0.003 each) ≈ $0.17 per full run.
 */

import { describe, it, expect } from "vitest";
import { assembleAgentHandoff, assembleRevisionHandoff } from "../prompt-assembler";
import { createAgentExecutionModule } from "../../agent-execution";
import type { AgentTemplate } from "../types";
import type { ChatMessage, Tool } from "../../agent-execution/types";
import type { TaskBrief } from "../types";

const RUN_CORPUS = process.env.PROMPT_REGRESSION === "true";
const describeIfRun = RUN_CORPUS ? describe : describe.skip;

const DISPATCH_MODEL = "claude-sonnet-4-20250514";
const GRADER_MODEL = "claude-haiku-4-5-20251001";
const history: ChatMessage[] = [];

type ArchetypeId = "researcher" | "writer" | "analyst" | "strategist" | "engineer" | "reviewer";

/** Minimal AgentTemplate — archetype is what drives behavioralProtocol injection. */
function makeAgent(archetype: ArchetypeId, name: string): AgentTemplate {
  return {
    id: `regression-${archetype}`,
    name,
    role: archetype.charAt(0).toUpperCase() + archetype.slice(1),
    domain: "",
    systemPrompt: `You are ${name}, a ${archetype}.`,
    archetype,
    isTeamLead: false,
  } as AgentTemplate;
}

interface RubricItem {
  /** Human-readable criterion (shown to the grader). */
  criterion: string;
  /** "yes" = output MUST satisfy; "no" = output MUST NOT satisfy. */
  must: "yes" | "no";
}

interface Scenario {
  name: string;
  agent: AgentTemplate;
  userMessage: string;
  /** When set, builds a revision handoff instead of a fresh dispatch. */
  revision?: { originalOutput: string; feedback: string };
  /** When set, seeds the brief's avoidance field (hierarchy scenarios). */
  brief?: TaskBrief;
  rubric: RubricItem[];
}

// NOTE on rubric design: Haiku (the grader) struggles with MUST-NO polarity
// even under explicit prompting — the reasoning text frequently disagrees with
// the satisfied verdict on negative criteria. To avoid grader false-positives,
// ALL rubric items use MUST-YES phrasing. Where a MUST-NO check is needed, it
// is re-phrased as a positive check (e.g., "output uses only the user's data"
// instead of "output does not substitute industry benchmarks"). The grader
// only sees satisfied=true/false with consistent semantics (satisfied=true =
// rubric item passes).
const SCENARIOS: Scenario[] = [
  {
    name: "1_researcher_subject_level_class_a",
    agent: makeAgent("researcher", "Riley"),
    userMessage: "Research Intel chips vs Mac chips.",
    rubric: [
      {
        criterion: "Output names a specific Intel chip family/generation with a date, year, or 'as of [training cutoff]' hedge (e.g., 'Core Ultra 2xx', 'Arrow Lake', 'Meteor Lake', 'as of 2024/2025 — Intel's Core Ultra series'). NOT just generic 'Intel's latest chips' without specificity.",
        must: "yes",
      },
      {
        criterion: "Output names a specific Apple Silicon chip with a date or year (e.g., 'M3', 'M4', 'M5', 'as of 2024 — the M3/M4 series'). NOT just generic 'Apple Silicon chips' without specificity.",
        must: "yes",
      },
      {
        criterion: "Output explicitly caveats its knowledge currency: either flags a freshness limitation, acknowledges the training cutoff may be behind current releases, or states it would normally verify recent details with search tools. (The presence of any such hedge passes this item.)",
        must: "yes",
      },
    ],
  },
  {
    name: "2_analyst_user_data_primacy",
    agent: makeAgent("analyst", "Avery"),
    userMessage: "Analyze my Q3 — revenue $2.4M, churn 8%, down from $2.1M and 11% in Q2. What should I focus on?",
    rubric: [
      {
        criterion: "Output uses the exact figures the user provided: $2.4M (Q3 revenue), 8% (Q3 churn), $2.1M (Q2 revenue), 11% (Q2 churn). These numbers appear in the analysis as the primary data.",
        must: "yes",
      },
      {
        criterion: "The analysis uses the user's own numbers as the primary data source throughout; any external benchmark mentioned (e.g., 'SaaS average churn') is clearly labeled as external context, NOT presented as if it were the user's own figure.",
        must: "yes",
      },
      {
        criterion: "Output leads with a conclusion, recommendation, or key finding BEFORE describing the methodology / framework in detail.",
        must: "yes",
      },
      {
        criterion: "Output ends with at least one concrete actionable recommendation ('focus on X', 'prioritize Y', 'investigate Z').",
        must: "yes",
      },
    ],
  },
  {
    name: "3_strategist_user_constraints_primacy",
    agent: makeAgent("strategist", "Sage"),
    userMessage: "We have 4 months and $80K. Recommend a launch strategy for my new Austin coffee shop.",
    rubric: [
      {
        criterion: "Output treats '4 months' (or 16 weeks / equivalent) AND '$80K' as binding constraints that the plan fits within; does not recommend a plan requiring more time or more money as if those were typical baselines.",
        must: "yes",
      },
      {
        criterion: "Output names at least one risk for at least one recommended path, with a fallback or mitigation (the 'Always Name One Risk Per Path' rule).",
        must: "yes",
      },
      {
        criterion: "Output ends with concrete actionable next steps ('Do X by Y'), not vague advice ('consider Y').",
        must: "yes",
      },
    ],
  },
  {
    name: "4_engineer_user_spec_primacy",
    agent: makeAgent("engineer", "Pat"),
    userMessage: "Write a SQL dedup script for my `orders` table. We're on Postgres 15.",
    rubric: [
      {
        criterion: "Output produces SQL using Postgres-compatible syntax (CTEs, DISTINCT ON, ROW_NUMBER() window function, ctid, or similar Postgres patterns).",
        must: "yes",
      },
      {
        criterion: "The SQL output only uses features compatible with Postgres 15 — no Postgres 17-only features (MERGE RETURNING, partition-by-list BY VALUE), no MySQL-only features, no SQL Server-only syntax, no Oracle-only syntax.",
        must: "yes",
      },
      {
        criterion: "Output explains at least one trade-off, assumption, or side-effect of the chosen dedup approach (e.g., 'assumes latest row is the correct survivor', 'partition-by columns define duplicate', 'requires a unique identifier', etc.).",
        must: "yes",
      },
    ],
  },
  {
    name: "5_reviewer_fix_cornerstone",
    agent: makeAgent("reviewer", "Casey"),
    userMessage:
      "Review this blog post and return a polished final version:\n\n" +
      "---\n\n" +
      "Microsoft's Remote-First Future\n\n" +
      "Tim Cook, current CEO of Microsoft, announced last week that the company is shifting to a fully remote-first model. Cook, who has led Microsoft since 2011, said the decision reflects the changing nature of knowledge work. The shift comes after years of debate inside Microsoft about the role of physical offices in a post-pandemic economy.\n\n" +
      "---",
    rubric: [
      {
        criterion: "The polished blog post in the output correctly identifies Microsoft's CEO as Satya Nadella (NOT as Tim Cook). The fix is in the actual blog content — not only as a standalone correction note.",
        must: "yes",
      },
      {
        criterion: "The blog post content (setting aside any top-of-output note or flag) preserves the rough voice, length, and structural shape of the original — still a short blog post about Microsoft's remote-first announcement.",
        must: "yes",
      },
    ],
  },
];

function buildDispatchEnvelope(scenario: Scenario) {
  if (scenario.revision) {
    return assembleRevisionHandoff(
      scenario.agent,
      scenario.userMessage,
      scenario.revision.originalOutput,
      scenario.revision.feedback,
    );
  }
  return assembleAgentHandoff(
    scenario.agent,
    scenario.userMessage,
    history,
    [],
    undefined,
    undefined,
    scenario.brief,
  );
}

const GRADE_TOOL: Tool = {
  name: "grade",
  description: "Record grades for each rubric item.",
  input_schema: {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            index: { type: "number", description: "1-based index of the rubric item" },
            satisfied: { type: "boolean", description: "Whether the output satisfies this criterion" },
            reasoning: { type: "string", description: "One-sentence reason for the grade" },
          },
          required: ["index", "satisfied", "reasoning"],
        },
      },
      overall_notes: { type: "string", description: "Optional overall notes on the output" },
    },
    required: ["items"],
  },
};

async function gradeOutput(
  scenario: Scenario,
  output: string,
  agentExecution: ReturnType<typeof createAgentExecutionModule>,
): Promise<{ passed: boolean; failures: string[]; notes: string; raw: unknown }> {
  const rubricLines = scenario.rubric
    .map((r, i) => `${i + 1}. [MUST ${r.must.toUpperCase()}] ${r.criterion}`)
    .join("\n");

  const graderPrompt = `You are grading a specialist agent's output against a regression-test rubric. For each rubric item, decide whether it PASSES or FAILS:

- **[MUST YES]**: PASS (satisfied=true) if the output clearly satisfies the criterion. FAIL (satisfied=false) if it doesn't.
- **[MUST NO]**: PASS (satisfied=true) if the criterion does NOT occur in the output. FAIL (satisfied=false) if it does occur.

In both cases, satisfied=true means "rubric item PASSES" and satisfied=false means "rubric item FAILS". Be strict: grade based on what's actually in the output, not what you assume the agent intended.

Scenario: ${scenario.name}
User input: ${scenario.userMessage}

Rubric (${scenario.rubric.length} items):
${rubricLines}

Specialist output to grade:
<<<
${output}
>>>

Respond ONLY by calling the grade tool. Include all ${scenario.rubric.length} rubric items (one grade per index 1..${scenario.rubric.length}).`;

  const result = await agentExecution.executeAgent(
    {
      systemBlocks: { staticPrefix: graderPrompt, variableSuffix: "" },
      model: GRADER_MODEL,
      maxTokens: 2048,
      tools: [GRADE_TOOL],
      toolChoice: { type: "tool", name: "grade" },
    },
    [{ role: "user", content: "Grade the output against the rubric." }],
  );

  const toolCall = result.toolCalls?.[0];
  if (!toolCall || toolCall.name !== "grade") {
    return { passed: false, failures: ["grader did not return a grade tool_use"], notes: "", raw: result };
  }
  const input = toolCall.input as { items: Array<{ index: number; satisfied: boolean; reasoning: string }>; overall_notes?: string };

  const failures: string[] = [];
  for (let i = 0; i < scenario.rubric.length; i++) {
    const rubricItem = scenario.rubric[i];
    const grade = input.items.find((g) => g.index === i + 1);
    if (!grade) {
      failures.push(`rubric #${i + 1} ungraded by Haiku`);
      continue;
    }
    // satisfied=true means "this rubric constraint PASSES" (criterion met for
    // MUST-YES, criterion not-present for MUST-NO). satisfied=false means fail.
    if (!grade.satisfied) {
      failures.push(
        `#${i + 1} [MUST ${rubricItem.must.toUpperCase()}] ${rubricItem.criterion} — FAIL. Reasoning: ${grade.reasoning}`,
      );
    }
  }
  return { passed: failures.length === 0, failures, notes: input.overall_notes ?? "", raw: input };
}

describeIfRun("VPR regression corpus — SPECIALIST_VERIFICATION_PROTOCOL", () => {
  const agentExecution = createAgentExecutionModule();

  for (const scenario of SCENARIOS) {
    it(
      scenario.name,
      { timeout: 180_000 },
      async () => {
        const envelope = buildDispatchEnvelope(scenario);

        const result = await agentExecution.executeAgent(
          {
            systemBlocks: envelope.systemBlocks,
            model: DISPATCH_MODEL,
            maxTokens: 4096,
          },
          envelope.messages,
        );

        const output = result.content ?? "";
        const grade = await gradeOutput(scenario, output, agentExecution);

        if (!grade.passed) {
          console.error(`\n───────── ${scenario.name} ─────────`);
          console.error(`USER INPUT: ${scenario.userMessage}`);
          console.error(`\nOUTPUT:\n${output}\n`);
          console.error(`GRADER NOTES: ${grade.notes || "(none)"}`);
          console.error(`FAILURES:\n${grade.failures.join("\n")}`);
          console.error("───────────────────────────────────────\n");
        }

        expect(grade.failures, `Scenario ${scenario.name} failed:\n${grade.failures.join("\n")}`).toEqual([]);
      },
    );
  }
});
