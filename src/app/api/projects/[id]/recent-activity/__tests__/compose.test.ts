/**
 * Sprint 3 — unit tests for the recent-activity feed's row-composition logic.
 *
 * The route (`/api/projects/[id]/recent-activity/route.ts`) is thin glue;
 * the substance is in `compose.ts`. These tests pin the composition contract
 * the homepage's RecentActivity component depends on:
 *   - one row per conversation, populated from its newest run
 *   - standalone runs (conversation_id null) get their own rows
 *   - rows sort by updatedAt DESC
 *   - sourceCount sums across ALL runs in the conversation, agents come from
 *     the newest only
 *   - the kicker falls back gracefully when title is empty / userMessage missing
 */

import { describe, it, expect } from "vitest";
import {
  composeActivityRows,
  countSources,
  uniqueAgentNames,
  truncate,
} from "../compose";
import type { ConversationSummary } from "@/lib/conversation/types";
import type { WorkflowRun } from "@/lib/workflow/types";

function makeConv(over: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    id: over.id ?? "conv-1",
    title: over.title ?? null,
    projectId: over.projectId ?? "proj-1",
    createdAt: over.createdAt ?? new Date("2026-05-01T10:00:00Z"),
    updatedAt: over.updatedAt ?? new Date("2026-05-01T10:00:00Z"),
  };
}

function makeRun(over: Partial<WorkflowRun> = {}): WorkflowRun {
  return {
    id: over.id ?? "run-1",
    userId: over.userId ?? "user-1",
    projectId: over.projectId ?? "proj-1",
    conversationId: over.conversationId === undefined ? "conv-1" : over.conversationId,
    sessionId: null,
    messageId: null,
    templateId: null,
    triggerSource: "chat",
    triggerMetadata: {},
    wdkRunId: null,
    retryOf: null,
    failureReason: null,
    userMessage: over.userMessage ?? "Research llamas",
    kickoffMessage: null,
    executionMode: "interactive",
    title: null,
    status: over.status ?? "done",
    briefs: [],
    taskStatuses: {},
    specialistOutputs: over.specialistOutputs ?? [],
    reviewVerdict: null,
    reviewFeedback: null,
    checkpoint: null,
    gapArchetype: null,
    startedAt: over.startedAt ?? new Date("2026-05-01T10:00:00Z"),
    updatedAt: over.updatedAt ?? new Date("2026-05-01T10:00:00Z"),
    endedAt: null,
  };
}

describe("countSources", () => {
  it("returns 0 when the run has no specialist outputs", () => {
    expect(countSources(makeRun())).toBe(0);
  });

  it("sums sourceUrls across all specialist outputs", () => {
    const run = makeRun({
      specialistOutputs: [
        {
          agentId: "a1",
          agentName: "Maya",
          role: "Researcher",
          type: "text",
          content: "",
          toolActivities: [],
          sourceUrls: [
            { url: "https://a.example" },
            { url: "https://b.example" },
          ],
          status: "done",
          startedAt: "2026-05-01T10:00:00Z",
        },
        {
          agentId: "a2",
          agentName: "Casey",
          role: "Writer",
          type: "text",
          content: "",
          toolActivities: [],
          sourceUrls: [{ url: "https://c.example" }],
          status: "done",
          startedAt: "2026-05-01T10:01:00Z",
        },
      ],
    });
    expect(countSources(run)).toBe(3);
  });
});

describe("uniqueAgentNames", () => {
  it("preserves first-seen order and dedupes repeats (e.g. Maya in 2 revisions)", () => {
    const run = makeRun({
      specialistOutputs: [
        {
          agentId: "a1",
          agentName: "Maya",
          role: "Researcher",
          type: "text",
          content: "",
          toolActivities: [],
          sourceUrls: [],
          status: "done",
          startedAt: "2026-05-01T10:00:00Z",
        },
        {
          agentId: "a2",
          agentName: "Casey",
          role: "Writer",
          type: "text",
          content: "",
          toolActivities: [],
          sourceUrls: [],
          status: "done",
          startedAt: "2026-05-01T10:01:00Z",
        },
        {
          agentId: "a1",
          agentName: "Maya",
          role: "Researcher",
          type: "text",
          content: "",
          toolActivities: [],
          sourceUrls: [],
          status: "done",
          startedAt: "2026-05-01T10:02:00Z",
        },
      ],
    });
    expect(uniqueAgentNames(run)).toEqual(["Maya", "Casey"]);
  });

  it("returns an empty array when there are no specialist outputs", () => {
    expect(uniqueAgentNames(makeRun())).toEqual([]);
  });
});

describe("truncate", () => {
  it("returns the input unchanged when it fits within the cap", () => {
    expect(truncate("short", 10)).toBe("short");
  });

  it("appends an ellipsis when over the cap", () => {
    expect(truncate("a".repeat(100), 10)).toBe("aaaaaaaaa…");
  });
});

describe("composeActivityRows", () => {
  it("returns an empty array when no conversations and no runs", () => {
    expect(
      composeActivityRows({ conversations: [], runs: [], limit: 10 }),
    ).toEqual([]);
  });

  it("emits one row per conversation with its newest run's agents and total source count", () => {
    const newest = makeRun({
      id: "newer",
      conversationId: "conv-1",
      startedAt: new Date("2026-05-01T12:00:00Z"),
      specialistOutputs: [
        {
          agentId: "a1",
          agentName: "Maya",
          role: "Researcher",
          type: "text",
          content: "",
          toolActivities: [],
          sourceUrls: [{ url: "https://a.example" }],
          status: "done",
          startedAt: "2026-05-01T12:00:00Z",
        },
      ],
    });
    const older = makeRun({
      id: "older",
      conversationId: "conv-1",
      startedAt: new Date("2026-05-01T09:00:00Z"),
      specialistOutputs: [
        {
          agentId: "a2",
          agentName: "Casey",
          role: "Writer",
          type: "text",
          content: "",
          toolActivities: [],
          sourceUrls: [{ url: "https://b.example" }, { url: "https://c.example" }],
          status: "done",
          startedAt: "2026-05-01T09:00:00Z",
        },
      ],
    });

    const rows = composeActivityRows({
      conversations: [
        makeConv({
          id: "conv-1",
          title: "Pricing comparison",
          updatedAt: new Date("2026-05-01T12:00:00Z"),
        }),
      ],
      // Pre-sorted started_at DESC by getRunsByProject
      runs: [newest, older],
      limit: 10,
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe("conversation:conv-1");
    expect(rows[0].type).toBe("conversation");
    expect(rows[0].kicker).toBe("Pricing comparison");
    expect(rows[0].conversationId).toBe("conv-1");
    expect(rows[0].runId).toBeNull();
    // Agents from NEWEST only
    expect(rows[0].agentNames).toEqual(["Maya"]);
    // Source count sums ACROSS runs (1 + 2)
    expect(rows[0].sourceCount).toBe(3);
  });

  it("falls back to 'New conversation' when title is null or whitespace", () => {
    const rows = composeActivityRows({
      conversations: [
        makeConv({ id: "c1", title: null }),
        makeConv({ id: "c2", title: "   " }),
      ],
      runs: [],
      limit: 10,
    });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.kicker === "New conversation")).toBe(true);
  });

  it("emits a separate run row for runs with conversationId=null (future scheduled / webhook runs)", () => {
    const standalone = makeRun({
      id: "standalone-run",
      conversationId: null,
      userMessage: "Daily summary",
      updatedAt: new Date("2026-05-01T08:00:00Z"),
      specialistOutputs: [
        {
          agentId: "a1",
          agentName: "Jordan",
          role: "Analyst",
          type: "text",
          content: "",
          toolActivities: [],
          sourceUrls: [{ url: "https://a.example" }],
          status: "done",
          startedAt: "2026-05-01T08:00:00Z",
        },
      ],
    });

    const rows = composeActivityRows({
      conversations: [],
      runs: [standalone],
      limit: 10,
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe("run:standalone-run");
    expect(rows[0].type).toBe("run");
    expect(rows[0].kicker).toBe("Daily summary");
    expect(rows[0].conversationId).toBeNull();
    expect(rows[0].runId).toBe("standalone-run");
    expect(rows[0].agentNames).toEqual(["Jordan"]);
    expect(rows[0].sourceCount).toBe(1);
  });

  it("sorts rows by updatedAt DESC across both row types", () => {
    const conv1 = makeConv({
      id: "c1",
      title: "Chat one",
      updatedAt: new Date("2026-05-01T10:00:00Z"),
    });
    const conv2 = makeConv({
      id: "c2",
      title: "Chat two",
      updatedAt: new Date("2026-05-01T14:00:00Z"),
    });
    const standaloneRun = makeRun({
      id: "standalone",
      conversationId: null,
      userMessage: "Standalone",
      updatedAt: new Date("2026-05-01T12:00:00Z"),
    });

    const rows = composeActivityRows({
      conversations: [conv1, conv2],
      runs: [standaloneRun],
      limit: 10,
    });

    // Newest first: c2 (14:00), standalone (12:00), c1 (10:00)
    expect(rows.map((r) => r.id)).toEqual([
      "conversation:c2",
      "run:standalone",
      "conversation:c1",
    ]);
  });

  it("respects the limit cap", () => {
    const conversations: ConversationSummary[] = Array.from({ length: 15 }, (_, i) =>
      makeConv({
        id: `c${i}`,
        updatedAt: new Date(`2026-05-${String(i + 1).padStart(2, "0")}T10:00:00Z`),
      }),
    );
    const rows = composeActivityRows({ conversations, runs: [], limit: 5 });
    expect(rows).toHaveLength(5);
    // Newest first (c14 has the latest updatedAt because i=14)
    expect(rows[0].id).toBe("conversation:c14");
  });
});
