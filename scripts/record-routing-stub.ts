#!/usr/bin/env tsx
/**
 * Record a routing eval stub from a real Haiku call (Tier 0.6).
 *
 * Reads a fixture from `src/lib/orchestrator/__tests__/routing-corpus.json`,
 * issues a real Haiku call against the merged team_lead_decision prompt, and
 * writes the captured tool_call to
 * `src/lib/orchestrator/__tests__/routing-stubs/<id>.json`.
 *
 * Usage:
 *   ANTHROPIC_API_KEY=sk-ant-... npx tsx scripts/record-routing-stub.ts <fixture-id>
 *   ANTHROPIC_API_KEY=sk-ant-... npx tsx scripts/record-routing-stub.ts --all
 *
 * Examples:
 *   npx tsx scripts/record-routing-stub.ts 12-explicit-research-request
 *   npx tsx scripts/record-routing-stub.ts --all       # records every fixture missing a stub
 *
 * Cost: ~$0.0005 per fixture against Haiku 4.5. Trivial.
 *
 * When to use:
 *   - Adding a new fixture and you want a Haiku-shaped stub instead of
 *     hand-authoring one.
 *   - Re-recording after a significant prompt change to capture the new
 *     shape Haiku produces (note: this also resets the stub-mode regression
 *     baseline — only do it deliberately).
 *
 * Hand-authored stubs are usually preferable for v1 fixtures — they're
 * deterministic by definition, exercise the full schema surface, and double
 * as documentation. Use the recorder when you specifically want a real-Haiku
 * shape (e.g., to reproduce a bug observed in production).
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assembleTeamLeadDecision,
  parseTeamLeadDecision,
} from "../src/lib/orchestrator/prompt-assembler";
import {
  contentTeam,
  directAnswerPrompt,
} from "../src/lib/templates/content-team";
import { createAgentExecutionModule } from "../src/lib/agent-execution";
import type { ChatMessage } from "../src/lib/agent-execution/types";

interface CorpusEntry {
  id: string;
  message: string;
  history: ChatMessage[];
  activeRunId: string | null;
  expected: Record<string, unknown>;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CORPUS_PATH = path.resolve(
  __dirname,
  "../src/lib/orchestrator/__tests__/routing-corpus.json",
);
const STUBS_DIR = path.resolve(
  __dirname,
  "../src/lib/orchestrator/__tests__/routing-stubs",
);

function usage(): never {
  console.error(
    "Usage:\n" +
      "  npx tsx scripts/record-routing-stub.ts <fixture-id>\n" +
      "  npx tsx scripts/record-routing-stub.ts --all\n",
  );
  process.exit(1);
}

async function recordOne(
  entry: CorpusEntry,
  model: string,
): Promise<{ id: string; status: "wrote" | "skipped" | "failed"; reason?: string }> {
  const stubPath = path.join(STUBS_DIR, `${entry.id}.json`);
  const agentExecution = createAgentExecutionModule();

  const specialists = contentTeam.agents.filter((a) => !a.isTeamLead);
  const validIds = specialists.map((s) => s.id);

  const envelope = assembleTeamLeadDecision(
    directAnswerPrompt,
    entry.message,
    entry.history,
    specialists,
    "", // memoryBlock
    undefined, // contextSections
    entry.activeRunId
      ? `\n\n## Workspace Context (User Is Viewing This Run)\nThe user is viewing a prior run. Reference it when answering "this", "that", "the blog post" etc.`
      : null,
  );

  let result;
  try {
    result = await agentExecution.executeAgent(
      {
        systemBlocks: envelope.systemBlocks,
        model,
        maxTokens: 2048,
        tools: [envelope.tool],
        toolChoice: envelope.toolChoice,
        temperature: 0,
      },
      envelope.messages,
    );
  } catch (err) {
    return {
      id: entry.id,
      status: "failed",
      reason: err instanceof Error ? err.message : String(err),
    };
  }

  const toolCall = result.toolCalls?.find((t) => t.name === "team_lead_decision");
  if (!toolCall) {
    return { id: entry.id, status: "failed", reason: "no team_lead_decision tool call returned" };
  }

  // Sanity-check the recorded shape parses cleanly before writing.
  const parsed = parseTeamLeadDecision(toolCall, validIds);
  if (!parsed) {
    return { id: entry.id, status: "failed", reason: "recorded tool_call did not parse" };
  }

  const stub = {
    name: toolCall.name,
    input: toolCall.input,
    recordedAt: new Date().toISOString(),
    recordedAgainst: model,
  };

  fs.writeFileSync(stubPath, JSON.stringify(stub, null, 2) + "\n", "utf-8");
  return { id: entry.id, status: "wrote" };
}

async function main(): Promise<void> {
  const arg = process.argv[2];
  if (!arg) usage();
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY env var is required.");
    process.exit(1);
  }

  const corpus: CorpusEntry[] = JSON.parse(fs.readFileSync(CORPUS_PATH, "utf-8"));
  const model = process.env.TRELLIS_ROUTING_MODEL ?? "claude-haiku-4-5-20251001";

  let entries: CorpusEntry[];
  if (arg === "--all") {
    // Only record fixtures that don't have a stub yet — non-destructive.
    entries = corpus.filter(
      (e) => !fs.existsSync(path.join(STUBS_DIR, `${e.id}.json`)),
    );
    if (entries.length === 0) {
      console.log("All fixtures already have stubs. Nothing to record.");
      return;
    }
    console.log(`Recording ${entries.length} missing stubs against ${model}…`);
  } else {
    const found = corpus.find((e) => e.id === arg);
    if (!found) {
      console.error(`Fixture id "${arg}" not found in routing-corpus.json`);
      process.exit(1);
    }
    entries = [found];
  }

  for (const entry of entries) {
    const r = await recordOne(entry, model);
    if (r.status === "wrote") {
      console.log(`✓ wrote stub: ${r.id}`);
    } else {
      console.log(`✗ ${r.status}: ${r.id}${r.reason ? ` — ${r.reason}` : ""}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
