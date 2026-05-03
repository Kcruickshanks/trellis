/**
 * Sprint 3 — unit tests for the project component pure helpers.
 *
 * `composeDescription` runs at submit time inside the creation drawer to
 * fold the two prose fields into a single `projects.description` paragraph.
 * The downstream consumer is `buildProjectContextBlock` (Chunk 0.6) which
 * injects this string verbatim into every agent's system prompt — so the
 * shape (\n\n separator, no leading/trailing whitespace) is load-bearing.
 */

import { describe, it, expect } from "vitest";
import { composeDescription, formatTimeAgo } from "../utils";

describe("composeDescription", () => {
  it("joins about + extra with a blank-line paragraph break", () => {
    expect(composeDescription("Launch the new pricing tier.", "Avoid competitors.")).toBe(
      "Launch the new pricing tier.\n\nAvoid competitors.",
    );
  });

  it("returns just `about` when `extra` is empty", () => {
    expect(composeDescription("Launch the new pricing tier.", "")).toBe(
      "Launch the new pricing tier.",
    );
  });

  it("returns just `about` when `extra` is whitespace-only", () => {
    expect(composeDescription("Launch the new pricing tier.", "   \n\t ")).toBe(
      "Launch the new pricing tier.",
    );
  });

  it("falls back to `extra` when `about` is empty (callers should prevent this state, but degrade gracefully)", () => {
    expect(composeDescription("", "Something only the team should know.")).toBe(
      "Something only the team should know.",
    );
  });

  it("returns an empty string when both inputs are empty", () => {
    expect(composeDescription("", "")).toBe("");
    expect(composeDescription("   ", "  \n  ")).toBe("");
  });

  it("trims each part independently — leading/trailing whitespace is stripped before composing", () => {
    expect(
      composeDescription("  Launch the new pricing tier.  \n", "\n  Avoid competitors. "),
    ).toBe("Launch the new pricing tier.\n\nAvoid competitors.");
  });
});

describe("formatTimeAgo", () => {
  const now = new Date("2026-05-02T12:00:00Z");

  it("returns 'just now' under 45 seconds", () => {
    expect(formatTimeAgo("2026-05-02T11:59:30Z", now)).toBe("just now");
  });

  it("returns '<n>m ago' under an hour", () => {
    expect(formatTimeAgo("2026-05-02T11:55:00Z", now)).toBe("5m ago");
    expect(formatTimeAgo("2026-05-02T11:01:00Z", now)).toBe("59m ago"); // just under 60min
  });

  it("flips to '<n>h ago' at the 60-minute boundary", () => {
    // 60m elapsed → diffMin === 60 → falls into the hour bucket (diffMin < 60 is false).
    expect(formatTimeAgo("2026-05-02T11:00:00Z", now)).toBe("1h ago");
  });

  it("returns '<n>h ago' under a day", () => {
    expect(formatTimeAgo("2026-05-02T10:00:00Z", now)).toBe("2h ago");
    expect(formatTimeAgo("2026-05-02T00:00:00Z", now)).toBe("12h ago");
  });

  it("returns 'yesterday' for the prior calendar day", () => {
    // 1 day prior, well past 24h: still 'yesterday' if calendar day diff is 1.
    expect(formatTimeAgo("2026-05-01T12:00:00Z", now)).toBe("yesterday");
  });

  it("returns '<n>d ago' for day diffs 2-6", () => {
    expect(formatTimeAgo("2026-04-30T12:00:00Z", now)).toBe("2d ago");
    expect(formatTimeAgo("2026-04-26T12:00:00Z", now)).toBe("6d ago");
  });

  it("returns short month + day for older dates in the same year", () => {
    expect(formatTimeAgo("2026-03-15T12:00:00Z", now)).toBe("Mar 15");
  });

  it("includes year for older dates in a different year", () => {
    expect(formatTimeAgo("2025-12-25T12:00:00Z", now)).toBe("Dec 25, 2025");
  });

  it("returns empty string for invalid input", () => {
    expect(formatTimeAgo("not-a-date", now)).toBe("");
  });
});
