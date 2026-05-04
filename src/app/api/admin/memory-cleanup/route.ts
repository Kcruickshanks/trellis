import { NextRequest, NextResponse } from "next/server";
import { agentExecution as agentExecutionModule } from "@/lib/modules";
import { createDb } from "@/lib/db";
import type { CustomTool, ToolCall } from "@/lib/agent-execution/types";

/**
 * 2026-05-04 admin: one-shot memory cleanup.
 *
 * Two modes via ?mode= query param:
 *
 *   classify (default) — for each confirmed memory, ask Sonnet "is this
 *   ABOUT_USER (preferences, identity, decisions, patterns) or
 *   ABOUT_WORLD (research findings, encyclopedic facts, hardware specs,
 *   regulatory data)?" Recommends dismissal for WORLD-classified.
 *
 *   dedup — per-agent batch. For each agent, send Sonnet ALL their
 *   confirmed memories and ask: "which ones are near-duplicates of
 *   other ones (same theme, slight wording variations)? Pick the most
 *   specific to keep, recommend dismissing the rest."
 *
 * Default is dry-run (preview only — no DB writes). Pass ?apply=true
 * to actually dismiss the recommended memories.
 *
 * Auth: CRON_SECRET bearer token (same pattern as existing cron handlers).
 *
 * Bounded by ?limit=N (default 500, max 1000).
 *
 * Run from Studio:
 *   SELECT net.http_get(
 *     url := 'https://trellis-three.vercel.app/api/admin/memory-cleanup?mode=classify&apply=false',
 *     headers := jsonb_build_object('Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
 *     timeout_milliseconds := 600000
 *   );
 */

const DEFAULT_MODEL = process.env.TRELLIS_MEMORY_CLEANUP_MODEL ?? "claude-sonnet-4-20250514";
const MAX_LIMIT = 1000;

const CLASSIFY_TOOL: CustomTool = {
  name: "classify_memory",
  description: "Decide whether a memory is ABOUT_USER (durable insight about who they are, what they prefer, what they've decided) or ABOUT_WORLD (a fact that would still be true without this user — research findings, encyclopedic data, hardware specs, regulatory state, market data, scientific findings, technical knowledge).",
  input_schema: {
    type: "object",
    required: ["verdict", "reason"],
    properties: {
      verdict: {
        type: "string",
        enum: ["ABOUT_USER", "ABOUT_WORLD"],
        description:
          "ABOUT_USER means keep — this is the user's preference, identity, decision, or behavioral pattern. ABOUT_WORLD means dismiss — it's a fact about the world that would still be true regardless of who's asking.",
      },
      reason: {
        type: "string",
        description: "One sentence explaining the verdict. Cite the decisive test: would this still be true without this user?",
      },
      category: {
        type: "string",
        enum: [
          "user_preference",
          "user_identity",
          "user_decision",
          "user_pattern",
          "encyclopedic",
          "hardware_spec",
          "market_data",
          "regulatory",
          "scientific",
          "software_doc",
          "other_world",
        ],
        description: "Sub-category for telemetry / future tuning.",
      },
    },
  },
};

const CLASSIFY_SYSTEM_PROMPT = `You decide whether a stored "memory" belongs in a behavioral memory system that captures user-specific preferences and patterns.

The decisive test: **If this user were removed from the picture entirely, would this fact still be true?**

If YES (the fact is true regardless of who asks): ABOUT_WORLD. Dismiss.
If NO (the fact is true because of THIS user's identity, preferences, or decisions): ABOUT_USER. Keep.

ABOUT_USER (keep):
- Preferences: "User prefers casual tone over corporate"
- Identity: "User works in B2B SaaS marketing"
- Decisions: "User chose Postgres over Mongo for project X"
- Patterns: "User reviews drafts in 2 rounds, prefers concrete examples"
- Workflow preferences about HOW research is delivered: "User wants research outputs in specific word/line counts"
- Voice preferences: "User values authentic founder voice over generic business content"

ABOUT_WORLD (dismiss):
- Encyclopedic facts: "Llamas are South American camelids, 100-250kg" — true regardless of who asks
- Hardware specs: "MacBook Pro M5 Pro sustains ~62W CPU" — true regardless
- Market data: "B2B SaaS CAC averaged $X in Q3 2026"
- Regulatory: "FDA approved drug X in 2024"
- Scientific findings: "Lorazepam half-life is 10-20 hours"
- Software / API docs: "Stripe API v2 deprecated endpoint X"
- Geographic / biological facts: "Chile has no native squirrel species"

Borderline cases lean ABOUT_WORLD when the fact is general knowledge dressed as user context. "User is interested in animal biology" → keep. "Llamas are camelids" → dismiss, even if user requested research on them.

Use the classify_memory tool.`;

const DEDUP_TOOL: CustomTool = {
  name: "submit_dedup_decisions",
  description: "Identify near-duplicate memories within an agent's pool — same theme, slight wording variations. Pick the most specific to keep; dismiss the rest.",
  input_schema: {
    type: "object",
    required: ["clusters"],
    properties: {
      clusters: {
        type: "array",
        description: "Each cluster groups 2+ near-duplicate memories. Memories not in any cluster have no near-duplicates and stay.",
        items: {
          type: "object",
          required: ["keep_id", "dismiss_ids", "theme"],
          properties: {
            keep_id: {
              type: "string",
              description: "ID of the memory to keep — pick the one with the most specific examples, sharpest wording, or strongest evidence.",
            },
            dismiss_ids: {
              type: "array",
              items: { type: "string" },
              minItems: 1,
              description: "IDs of the near-duplicate memories to dismiss.",
            },
            theme: {
              type: "string",
              description: "Short label of what these memories all describe (e.g., 'word-count preference', 'casual writing tone').",
            },
          },
        },
      },
    },
  },
};

const DEDUP_SYSTEM_PROMPT = `You audit an agent's stored memories and identify near-duplicates — memories that describe the SAME RULE OR PATTERN with slightly different wording.

Examples of near-duplicates (cluster + keep one):
- "User requests research outputs in specific word counts and expects them honored"
  + "Kyle requests research outputs in specific word/line counts and expects them honored precisely"
  + "Kyle prefers research output that respects specified word limits"
  → Same rule. Keep the most specific (the one with concrete examples like "100 lines, 500 words"); dismiss the others.

- "Casey writes casual, not corporate"
  + "Casey's drafts should sound conversational"
  → Same theme. Keep the one that names specifics (em-dash chaining, parallel structure); dismiss the vaguer.

NOT near-duplicates (leave separate):
- "User prefers casual tone" + "User wants 800-1000 word blog posts" — voice ≠ length, different concerns.
- "LinkedIn posts should be 3-5 paragraphs" + "Twitter threads should be 6-8 tweets" — different artifacts.

For each cluster you identify:
- keep_id: the most specific memory (richest examples, sharpest wording)
- dismiss_ids: all the other near-duplicates in the cluster
- theme: short label

Memories that don't belong to any cluster are left as-is — don't include them anywhere in your response.

Use the submit_dedup_decisions tool. Empty clusters array = no near-duplicates found.`;

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 500 });
  }
  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") ?? "classify";
  const apply = url.searchParams.get("apply") === "true";
  const limit = Math.min(MAX_LIMIT, parseInt(url.searchParams.get("limit") ?? "500", 10));
  const userIdFilter = url.searchParams.get("userId");
  const agentIdFilter = url.searchParams.get("agentId");

  if (mode === "classify") {
    return runClassify({ apply, limit, userIdFilter, agentIdFilter });
  }
  if (mode === "dedup") {
    return runDedup({ apply, limit, userIdFilter, agentIdFilter });
  }
  return NextResponse.json({ error: "Unknown mode. Use 'classify' or 'dedup'." }, { status: 400 });
}

interface MemoryRow {
  id: string;
  user_id: string;
  agent_id: string | null;
  content: string;
  tier: string;
  source: string;
  created_at: string;
}

async function runClassify(args: {
  apply: boolean;
  limit: number;
  userIdFilter: string | null;
  agentIdFilter: string | null;
}): Promise<NextResponse> {
  const db = createDb();

  let query = db
    .from("memories")
    .select("id, user_id, agent_id, content, tier, source, created_at")
    .eq("status", "confirmed")
    .order("created_at", { ascending: false })
    .limit(args.limit);
  if (args.userIdFilter) query = query.eq("user_id", args.userIdFilter);
  if (args.agentIdFilter) query = query.eq("agent_id", args.agentIdFilter);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Query failed", message: error.message }, { status: 500 });
  }
  const memories = (data ?? []) as MemoryRow[];

  // Run Sonnet classifier per memory. Sequential to avoid burst rate-limits.
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  const results: Array<{
    id: string;
    tier: string;
    verdict: "ABOUT_USER" | "ABOUT_WORLD";
    category: string;
    reason: string;
    contentPreview: string;
  }> = [];
  const failures: Array<{ id: string; reason: string }> = [];

  for (const memory of memories) {
    try {
      const result = await agentExecutionModule.executeAgent(
        {
          systemBlocks: { staticPrefix: CLASSIFY_SYSTEM_PROMPT, variableSuffix: "" },
          model: DEFAULT_MODEL,
          maxTokens: 256,
          tools: [CLASSIFY_TOOL],
          toolChoice: { type: "tool", name: "classify_memory" },
        },
        [
          {
            role: "user",
            content: `Memory to classify:\n\n"${memory.content}"\n\nUse the classify_memory tool.`,
          },
        ],
      );
      totalInputTokens += result.inputTokens;
      totalOutputTokens += result.outputTokens;

      const toolCall = result.toolCalls?.find((c: ToolCall) => c.name === "classify_memory");
      if (!toolCall) {
        failures.push({ id: memory.id, reason: "no tool call returned" });
        continue;
      }
      const verdict = toolCall.input.verdict;
      const reason = toolCall.input.reason;
      const category = (toolCall.input.category as string | undefined) ?? "other";
      if (verdict !== "ABOUT_USER" && verdict !== "ABOUT_WORLD") {
        failures.push({ id: memory.id, reason: `malformed verdict: ${String(verdict)}` });
        continue;
      }

      results.push({
        id: memory.id,
        tier: memory.tier,
        verdict,
        category,
        reason: typeof reason === "string" ? reason : "(no reason)",
        contentPreview: memory.content.slice(0, 140),
      });
    } catch (err) {
      failures.push({
        id: memory.id,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const toDismiss = results.filter((r) => r.verdict === "ABOUT_WORLD").map((r) => r.id);

  // Apply dismissals if requested.
  let dismissedCount = 0;
  if (args.apply && toDismiss.length > 0) {
    const { data: updatedRows, error: updErr } = await db
      .from("memories")
      .update({ status: "dismissed", updated_at: new Date().toISOString() })
      .in("id", toDismiss)
      .select("id");
    if (updErr) {
      return NextResponse.json(
        {
          error: "Update failed; partial state",
          message: updErr.message,
          stats: {
            scanned: memories.length,
            classifications: results.length,
            wouldDismiss: toDismiss.length,
            failures: failures.length,
          },
        },
        { status: 500 },
      );
    }
    dismissedCount = updatedRows?.length ?? toDismiss.length;
  }

  const cost = estimateCost(totalInputTokens, totalOutputTokens, DEFAULT_MODEL);

  return NextResponse.json({
    mode: "classify",
    apply: args.apply,
    model: DEFAULT_MODEL,
    stats: {
      scanned: memories.length,
      classifications: results.length,
      keep: results.filter((r) => r.verdict === "ABOUT_USER").length,
      dismiss_recommended: toDismiss.length,
      dismissed: dismissedCount,
      failures: failures.length,
    },
    cost: {
      input_tokens: totalInputTokens,
      output_tokens: totalOutputTokens,
      estimate_usd: cost,
    },
    samples: {
      keep_examples: results.filter((r) => r.verdict === "ABOUT_USER").slice(0, 5),
      dismiss_examples: results.filter((r) => r.verdict === "ABOUT_WORLD").slice(0, 10),
      failures: failures.slice(0, 5),
    },
  });
}

async function runDedup(args: {
  apply: boolean;
  limit: number;
  userIdFilter: string | null;
  agentIdFilter: string | null;
}): Promise<NextResponse> {
  const db = createDb();

  // Fetch confirmed memories grouped by (user_id, agent_id). Skip NULL agent_id —
  // those are historical orphans and don't have a clean "agent's pool" to dedupe within.
  let query = db
    .from("memories")
    .select("id, user_id, agent_id, content, tier, source, created_at")
    .eq("status", "confirmed")
    .not("agent_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(args.limit);
  if (args.userIdFilter) query = query.eq("user_id", args.userIdFilter);
  if (args.agentIdFilter) query = query.eq("agent_id", args.agentIdFilter);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Query failed", message: error.message }, { status: 500 });
  }
  const memories = (data ?? []) as MemoryRow[];

  // Group by (user_id, agent_id).
  const groups = new Map<string, MemoryRow[]>();
  for (const m of memories) {
    const key = `${m.user_id}::${m.agent_id}`;
    const list = groups.get(key) ?? [];
    list.push(m);
    groups.set(key, list);
  }

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  const allClusters: Array<{
    user_id: string;
    agent_id: string;
    keep_id: string;
    dismiss_ids: string[];
    theme: string;
  }> = [];
  const failures: Array<{ key: string; reason: string }> = [];

  for (const [key, agentMemories] of groups) {
    if (agentMemories.length < 2) continue; // No dedup possible with <2 memories.
    const [user_id, agent_id] = key.split("::");

    try {
      const userMessage = `Agent's memories (id + content):\n\n${agentMemories
        .map((m) => `id=${m.id}\n  "${m.content}"`)
        .join("\n\n")}\n\nUse the submit_dedup_decisions tool.`;

      const result = await agentExecutionModule.executeAgent(
        {
          systemBlocks: { staticPrefix: DEDUP_SYSTEM_PROMPT, variableSuffix: "" },
          model: DEFAULT_MODEL,
          maxTokens: 2048,
          tools: [DEDUP_TOOL],
          toolChoice: { type: "tool", name: "submit_dedup_decisions" },
        },
        [{ role: "user", content: userMessage }],
      );
      totalInputTokens += result.inputTokens;
      totalOutputTokens += result.outputTokens;

      const toolCall = result.toolCalls?.find((c: ToolCall) => c.name === "submit_dedup_decisions");
      if (!toolCall) {
        failures.push({ key, reason: "no tool call returned" });
        continue;
      }
      const clusters = toolCall.input.clusters;
      if (!Array.isArray(clusters)) {
        failures.push({ key, reason: "clusters is not an array" });
        continue;
      }

      const validIds = new Set(agentMemories.map((m) => m.id));
      for (const cluster of clusters) {
        if (typeof cluster !== "object" || cluster === null) continue;
        const c = cluster as { keep_id?: unknown; dismiss_ids?: unknown; theme?: unknown };
        const keep_id = typeof c.keep_id === "string" ? c.keep_id : null;
        const dismiss_ids = Array.isArray(c.dismiss_ids)
          ? c.dismiss_ids.filter((s: unknown): s is string => typeof s === "string")
          : [];
        const theme = typeof c.theme === "string" ? c.theme : "(no theme)";
        if (!keep_id || dismiss_ids.length === 0) continue;
        if (!validIds.has(keep_id)) continue;
        const filteredDismiss = dismiss_ids.filter((id) => validIds.has(id) && id !== keep_id);
        if (filteredDismiss.length === 0) continue;
        allClusters.push({ user_id, agent_id, keep_id, dismiss_ids: filteredDismiss, theme });
      }
    } catch (err) {
      failures.push({
        key,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const toDismiss = allClusters.flatMap((c) => c.dismiss_ids);

  let dismissedCount = 0;
  if (args.apply && toDismiss.length > 0) {
    const { data: updatedRows, error: updErr } = await db
      .from("memories")
      .update({ status: "dismissed", updated_at: new Date().toISOString() })
      .in("id", toDismiss)
      .select("id");
    if (updErr) {
      return NextResponse.json(
        { error: "Update failed; partial state", message: updErr.message },
        { status: 500 },
      );
    }
    dismissedCount = updatedRows?.length ?? toDismiss.length;
  }

  const cost = estimateCost(totalInputTokens, totalOutputTokens, DEFAULT_MODEL);

  return NextResponse.json({
    mode: "dedup",
    apply: args.apply,
    model: DEFAULT_MODEL,
    stats: {
      scanned: memories.length,
      groups_processed: groups.size,
      clusters_found: allClusters.length,
      dismiss_recommended: toDismiss.length,
      dismissed: dismissedCount,
      failures: failures.length,
    },
    cost: {
      input_tokens: totalInputTokens,
      output_tokens: totalOutputTokens,
      estimate_usd: cost,
    },
    samples: {
      cluster_examples: allClusters.slice(0, 10),
      failures: failures.slice(0, 5),
    },
  });
}

function estimateCost(inputTokens: number, outputTokens: number, model: string): number {
  // Rough Anthropic price table. Update when prices change.
  const isHaiku = model.includes("haiku");
  const inputPerM = isHaiku ? 0.8 : 3.0;
  const outputPerM = isHaiku ? 4.0 : 15.0;
  const cost = (inputTokens / 1_000_000) * inputPerM + (outputTokens / 1_000_000) * outputPerM;
  return Math.round(cost * 10000) / 10000;
}
