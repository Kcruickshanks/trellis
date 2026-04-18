import { describe, expect, it } from "vitest";
import { buildVoiceBlock } from "../voice-block";
import type { ContextSection } from "../context-profile/types";

function makeSection(
  sectionKey: ContextSection["sectionKey"],
  content: string,
): ContextSection {
  return {
    id: `section-${sectionKey}`,
    userId: "user-test",
    sectionKey,
    content,
    version: 1,
    confidence: "high",
    lastSource: "onboarding",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe("buildVoiceBlock", () => {
  it("includes a greeting rule when displayName is provided", () => {
    const block = buildVoiceBlock("Kyle");
    expect(block).toContain("The user's name is Kyle");
    expect(block).toContain("Greet them by name on the first turn");
    expect(block).toContain("Natural, not mechanical");
  });

  it("omits the greeting rule when displayName is null", () => {
    const block = buildVoiceBlock(null);
    expect(block).not.toContain("The user's name is");
    expect(block).not.toContain("Greet them by name");
  });

  it("omits the greeting rule when displayName is empty/whitespace", () => {
    expect(buildVoiceBlock("")).not.toContain("The user's name is");
    expect(buildVoiceBlock("   ")).not.toContain("The user's name is");
  });

  it("trims the displayName before rendering", () => {
    const block = buildVoiceBlock("  Kyle  ");
    expect(block).toContain("The user's name is Kyle.");
    expect(block).not.toContain("The user's name is   Kyle");
  });

  it("includes communication_style from PCP sections when present", () => {
    const sections = [makeSection("communication_style", "Brief and direct, skip the caveats")];
    const block = buildVoiceBlock("Kyle", sections);
    expect(block).toContain("Match this user's preferred communication style");
    expect(block).toContain("Brief and direct, skip the caveats");
  });

  it("falls back to default tone when communication_style is missing", () => {
    const block = buildVoiceBlock("Kyle", []);
    expect(block).toContain("Default tone: warm, direct, concise");
    expect(block).not.toContain("Match this user's preferred communication style");
  });

  it("falls back to default tone when communication_style is empty/whitespace", () => {
    const sections = [makeSection("communication_style", "   ")];
    const block = buildVoiceBlock("Kyle", sections);
    expect(block).toContain("Default tone: warm, direct, concise");
    expect(block).not.toContain("Match this user's preferred communication style");
  });

  it("ignores unrelated PCP sections", () => {
    const sections = [
      makeSection("identity", "Marketing director at a SaaS company"),
      makeSection("goals_and_priorities", "Scaling content output"),
    ];
    const block = buildVoiceBlock("Kyle", sections);
    expect(block).toContain("Default tone: warm, direct, concise");
    expect(block).not.toContain("Marketing director");
    expect(block).not.toContain("Scaling content output");
  });

  it("includes anti-AI-ish rules regardless of user data", () => {
    const withAll = buildVoiceBlock("Kyle", [makeSection("communication_style", "Direct")]);
    const withoutAny = buildVoiceBlock(null);

    for (const block of [withAll, withoutAny]) {
      expect(block).toContain("I'd be happy to");
      expect(block).toContain("Great question!");
      expect(block).toContain("As an AI, I");
      expect(block).toContain("meta-narration");
      expect(block).toContain("fluffy hedging");
      expect(block).toContain("Use \"I\" naturally");
      expect(block).toContain("emoji unless the user uses them first");
      expect(block).toContain("em-dash tic");
    }
  });

  it("includes identity-question guidance with explicit anti-enumeration rule", () => {
    const withAll = buildVoiceBlock("Kyle", [makeSection("communication_style", "Direct")]);
    const withoutAny = buildVoiceBlock(null);

    for (const block of [withAll, withoutAny]) {
      expect(block).toContain("who am I?");
      expect(block).toContain("worked with them for months");
      // Explicitly calls out the parallel-structure failure mode we observed
      expect(block).toContain("parallel structure");
      expect(block).toContain("profile-dump pattern");
      expect(block).toContain("Vary sentence length");
    }
  });

  it("includes warmth-from-substance guidance regardless of user data", () => {
    const withAll = buildVoiceBlock("Kyle", [makeSection("communication_style", "Direct")]);
    const withoutAny = buildVoiceBlock(null);

    for (const block of [withAll, withoutAny]) {
      expect(block).toContain("Warmth comes from substance");
      expect(block).toContain("I remember you");
      expect(block).toContain("reference them naturally");
      // New tighter guidance against "announcing" familiarity
      expect(block).toContain("Being known should feel like");
    }
  });

  it("always starts with a \"Voice & Tone\" header so assemblers can inject it as a distinct section", () => {
    expect(buildVoiceBlock("Kyle")).toContain("## Voice & Tone");
    expect(buildVoiceBlock(null)).toContain("## Voice & Tone");
    expect(buildVoiceBlock(null, [])).toContain("## Voice & Tone");
  });

  it("is always append-safe (starts with blank lines for clean concatenation)", () => {
    const block = buildVoiceBlock("Kyle");
    expect(block.startsWith("\n\n")).toBe(true);
  });
});
