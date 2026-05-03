import { NextRequest, NextResponse } from "next/server";
import { agentExecution as agentExecutionModule, workflowModule } from "@/lib/modules";
import type { ToolCall } from "@/lib/agent-execution/types";
import { createDb } from "@/lib/db";
import type { CustomTool } from "@/lib/agent-execution/types";

/**
 * GET /api/cron/memory-judge
 *
 * 2026-05-03 auto-eval: nightly LLM-as-judge over sampled retrieval events.
 *
 * Reads `memory_retrieval_events` rows from the last 24h flagged
 * `sampled_for_judgment=TRUE` that don't yet have a judgment row, asks Sonnet
 * to rate the retrieval (1-5 helpfulness, identify noise, describe gaps), and
 * inserts the result into `memory_retrieval_judgments`. The
 * `memory_eval_summary` view aggregates daily trend.
 *
 * Cost-bounded: at 10% sampling × ~10 retrievals/user/day × 5 beta users we
 * average ~5 judge calls/night = ~$0.05/day = ~$1.50/mo. Sequential iteration
 * (no parallelism) — Anthropic 429 protection mirrors memory-reflection.
 *
 * Protected by CRON_SECRET header (same pattern as the other crons).
 */

const JUDGE_MODEL = process.env.TRELLIS_MEMORY_JUDGE_MODEL ?? "claude-sonnet-4-20250514";
const MAX_EVENTS_PER_RUN = 100; // Hard cap so a backlog can't burst Sonnet calls.

const RATE_RETRIEVAL_TOOL: CustomTool = {
  name: "rate_retrieval",
  description:
    "Rate how helpful the retrieved memories were for this dispatch. Audit-grade evaluation, not user-facing.",
  input_schema: {
    type: "object",
    required: ["helpfulness_score", "irrelevant_memory_ids", "missing_memory_signals", "reasoning"],
    properties: {
      helpfulness_score: {
        type: "integer",
        minimum: 1,
        maximum: 5,
        description:
          "1 = retrieved memories were irrelevant; 3 = some helpful, some noise; 5 = retrieved memories clearly drove the response.",
      },
      irrelevant_memory_ids: {
        type: "array",
        items: { type: "string" },
        description:
          "Subset of returned memory ids that were retrieved but were obviously not useful for this query/output. Empty array if all were useful.",
      },
      missing_memory_signals: {
        type: "array",
        items: { type: "string" },
        description:
          "Free-text descriptions of memory patterns that SHOULD have surfaced but didn't (e.g., 'user mentioned biologics focus, no related memory in returned set'). Empty array if retrieval looks complete.",
      },
      reasoning: {
        type: "string",
        description: "One sentence explaining the score.",
      },
    },
  },
};

const JUDGE_SYSTEM_PROMPT = `You are an evaluator measuring whether retrieved memories actually helped an AI agent perform a task. You are NOT scoring the agent's output — you're scoring the RETRIEVAL.

Score 1 = the returned memories were irrelevant to the query and the output didn't use any of them.
Score 3 = some returned memories were helpful, others were noise.
Score 5 = the returned memories clearly shaped the output's content, voice, or decisions.

Be specific about noise (memories that obviously weren't useful) and gaps (patterns that should have surfaced but didn't). Use the rate_retrieval tool.`;

interface RetrievalEventRow {
  id: string;
  user_id: string;
  agent_id: string | null;
  project_id: string | null;
  workflow_run_id: string;
  query_text: string;
  returned_memory_ids: string[];
}

interface MemoryRowForJudge {
  id: string;
  content: string;
  tier: string;
  source: string;
  agent_id: string | null;
}

function formatMemoriesForJudge(rows: MemoryRowForJudge[]): string {
  return rows
    .map(
      (m, i) =>
        `${i + 1}. [${m.id}] tier=${m.tier} source=${m.source}${m.agent_id ? ` agent_id=${m.agent_id}` : ""}\n   "${m.content.replace(/\n/g, " ")}"`,
    )
    .join("\n\n");
}

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 500 });
  }
  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = createDb();

  // Find sampled events from last 24h that don't already have a judgment.
  // The partial index `idx_memory_retrieval_events_sampled` keeps this query
  // fast even as event volume grows.
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: events, error: eventsErr } = await db
    .from("memory_retrieval_events")
    .select("id, user_id, agent_id, project_id, workflow_run_id, query_text, returned_memory_ids")
    .eq("sampled_for_judgment", true)
    .gte("created_at", cutoff)
    .limit(MAX_EVENTS_PER_RUN);

  if (eventsErr) {
    console.warn("[cron.memory-judge] events query failed:", eventsErr.message);
    return NextResponse.json(
      { error: "Failed to query events", message: eventsErr.message },
      { status: 500 },
    );
  }

  if (!events || events.length === 0) {
    return NextResponse.json({ eventsScanned: 0, judgmentsCreated: 0, skipped: 0 });
  }

  // Filter out events that already have a judgment (cheap second query — single
  // IN check, the partial index keeps the input set small).
  const eventIds = (events as RetrievalEventRow[]).map((e) => e.id);
  const { data: existing } = await db
    .from("memory_retrieval_judgments")
    .select("retrieval_event_id")
    .in("retrieval_event_id", eventIds);
  const alreadyJudged = new Set(
    ((existing ?? []) as Array<{ retrieval_event_id: string }>).map((r) => r.retrieval_event_id),
  );

  const pending = (events as RetrievalEventRow[]).filter((e) => !alreadyJudged.has(e.id));

  let judgmentsCreated = 0;
  let skipped = 0;
  const failures: Array<{ eventId: string; reason: string }> = [];

  for (const event of pending) {
    try {
      // Fetch the actual memory rows the retrieval returned.
      const { data: memRows, error: memErr } = await db
        .from("memories")
        .select("id, content, tier, source, agent_id")
        .in("id", event.returned_memory_ids);
      if (memErr || !memRows || memRows.length === 0) {
        skipped++;
        continue;
      }

      // Fetch the dispatched specialist output for context. The run may have
      // been retried/cancelled; in that case we still judge against whatever
      // outputs landed (graceful degrade).
      const run = await workflowModule.getRunById({
        userId: event.user_id,
        runId: event.workflow_run_id,
      });
      const synthesizedOutput = run
        ? (run.specialistOutputs ?? [])
            .map((o) => `[${o.agentName}] ${o.content}`)
            .join("\n\n---\n\n")
        : "(no run output available)";

      const userMessage = `Query: ${event.query_text}

Memories returned (top ${memRows.length}):

${formatMemoriesForJudge(memRows as MemoryRowForJudge[])}

Agent's actual output:

${synthesizedOutput.slice(0, 4000)}

Use the rate_retrieval tool now.`;

      const result = await agentExecutionModule.executeAgent(
        {
          systemBlocks: { staticPrefix: JUDGE_SYSTEM_PROMPT, variableSuffix: "" },
          model: JUDGE_MODEL,
          maxTokens: 1024,
          tools: [RATE_RETRIEVAL_TOOL],
          toolChoice: { type: "tool", name: "rate_retrieval" },
        },
        [{ role: "user", content: userMessage }],
      );

      const toolCall = result.toolCalls?.find((c: ToolCall) => c.name === "rate_retrieval");
      if (!toolCall) {
        skipped++;
        failures.push({ eventId: event.id, reason: "no tool call returned" });
        continue;
      }

      const helpfulness = toolCall.input.helpfulness_score;
      const irrelevant = toolCall.input.irrelevant_memory_ids;
      const missing = toolCall.input.missing_memory_signals;
      const reasoning = toolCall.input.reasoning;

      // Defensive type checks — if Sonnet's output drifts from schema, skip
      // rather than insert garbage.
      if (
        typeof helpfulness !== "number" ||
        helpfulness < 1 ||
        helpfulness > 5 ||
        !Array.isArray(irrelevant) ||
        !Array.isArray(missing) ||
        typeof reasoning !== "string"
      ) {
        skipped++;
        failures.push({ eventId: event.id, reason: "malformed tool output" });
        continue;
      }

      const { error: insertErr } = await db.from("memory_retrieval_judgments").insert({
        retrieval_event_id: event.id,
        helpfulness_score: Math.round(helpfulness),
        irrelevant_memory_ids: irrelevant.filter((s: unknown) => typeof s === "string"),
        missing_memory_signals: missing.filter((s: unknown) => typeof s === "string"),
        reasoning,
        judge_model: JUDGE_MODEL,
        input_tokens: result.inputTokens,
        output_tokens: result.outputTokens,
      });

      if (insertErr) {
        skipped++;
        failures.push({ eventId: event.id, reason: insertErr.message });
        continue;
      }

      judgmentsCreated++;
    } catch (err) {
      skipped++;
      failures.push({
        eventId: event.id,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return NextResponse.json({
    eventsScanned: events.length,
    judgmentsCreated,
    skipped,
    alreadyJudged: alreadyJudged.size,
    failureSamples: failures.slice(0, 5),
  });
}
