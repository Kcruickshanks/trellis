/**
 * Unit tests for the standalone helpers in `workflow-steps.ts`.
 *
 * The "use step" functions themselves pull module singletons from
 * `modules.ts` (Anthropic SDK, Supabase DB) and can't be unit-tested in
 * isolation without a full Layer 2 mock graph. Those are validated via
 * preview deploy (matches how Stages 1 and 2 shipped). What we CAN unit-test
 * cheaply are the pure helpers — serialization converters, summary builders,
 * and phase labels. Those live here.
 *
 * Full @workflow/vitest integration tests land in Stage 3.5 once the step
 * shape is confirmed stable in preview.
 */

import { describe, it, expect, vi } from "vitest";

// Mock modules.ts so importing workflow-steps doesn't trigger createDb() +
// its Supabase env-var check. The step functions themselves aren't exercised
// here — only pure helpers that don't touch the module singletons.
vi.mock("../../modules", () => ({
  agentExecution: {},
  conversationModule: {},
  contextProfileModule: {},
  memoryModule: {},
  sessionModule: {},
  toolsModule: {},
  workflowModule: {},
}));

import { buildToolUsageSummary } from "../workflow-steps";
import type { SpecialistDispatchResult } from "../workflow-steps";

describe("buildToolUsageSummary", () => {
  it("returns empty string when no specialists used tools", () => {
    const outputs: SpecialistDispatchResult[] = [
      {
        agentId: "a1",
        agentName: "Riley",
        role: "Researcher",
        archetype: "researcher",
        fullContent: "",
        toolCounts: { web_search: 0, web_fetch: 0, exa_search: 0, other: 0 },
        wasTruncated: false,
      },
    ];
    expect(buildToolUsageSummary(outputs)).toBe("");
  });

  it("formats per-agent counts with non-zero totals", () => {
    const outputs: SpecialistDispatchResult[] = [
      {
        agentId: "a1",
        agentName: "Riley",
        role: "Researcher",
        archetype: "researcher",
        fullContent: "",
        toolCounts: { web_search: 3, web_fetch: 1, exa_search: 2, other: 0 },
        wasTruncated: false,
      },
      {
        agentId: "a2",
        agentName: "Morgan",
        role: "Writer",
        archetype: "writer",
        fullContent: "",
        toolCounts: { web_search: 0, web_fetch: 0, exa_search: 0, other: 1 },
        wasTruncated: false,
      },
    ];
    const result = buildToolUsageSummary(outputs);
    expect(result).toContain("Riley: web=3 fetch=1 exa=2 other=0");
    expect(result).toContain("Morgan: web=0 fetch=0 exa=0 other=1");
    expect(result).toContain(" | ");
  });

  it("skips specialists with zero total tool counts", () => {
    const outputs: SpecialistDispatchResult[] = [
      {
        agentId: "a1",
        agentName: "Riley",
        role: "Researcher",
        archetype: "researcher",
        fullContent: "",
        toolCounts: { web_search: 5, web_fetch: 0, exa_search: 0, other: 0 },
        wasTruncated: false,
      },
      {
        agentId: "a2",
        agentName: "Morgan",
        role: "Writer",
        archetype: "writer",
        fullContent: "",
        toolCounts: { web_search: 0, web_fetch: 0, exa_search: 0, other: 0 },
        wasTruncated: false,
      },
    ];
    const result = buildToolUsageSummary(outputs);
    expect(result).toContain("Riley");
    expect(result).not.toContain("Morgan");
  });
});
