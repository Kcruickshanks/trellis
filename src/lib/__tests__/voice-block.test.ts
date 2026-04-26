import { describe, expect, it } from "vitest";
import { buildVoiceBlock, buildSpecialistVoiceBlock } from "../voice-block";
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
    status: "active" as const,
    proposedContent: null,
    proposedByAgentId: null,
    proposedReasoning: null,
    proposedAt: null,
    proposedSourceMemoryId: null,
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

describe("buildSpecialistVoiceBlock", () => {
  it("returns separate staticRules and communicationStyleLine fields", () => {
    const result = buildSpecialistVoiceBlock();
    // Shape pin — Chunk 0.5 will land staticRules in the cached prefix and
    // communicationStyleLine in the variable suffix. Caller must be able to
    // address both halves independently.
    expect(typeof result.staticRules).toBe("string");
    expect(result.communicationStyleLine === null || typeof result.communicationStyleLine === "string").toBe(true);
  });

  it("staticRules includes the Voice & Tone header + 'How to sound human' introducer", () => {
    const { staticRules } = buildSpecialistVoiceBlock();
    expect(staticRules).toContain("## Voice & Tone");
    expect(staticRules).toContain("How to sound human, not AI-ish:");
  });

  it("staticRules includes all 8 anti-AI-ish bullet rules", () => {
    const { staticRules } = buildSpecialistVoiceBlock();
    // Each bullet's signature substring — drawn from the same constant
    // shared with buildVoiceBlock.
    expect(staticRules).toContain("I'd be happy to");
    expect(staticRules).toContain("Great question!");
    expect(staticRules).toContain("As an AI, I");
    expect(staticRules).toContain("meta-narration");
    expect(staticRules).toContain("fluffy hedging");
    expect(staticRules).toContain("Use \"I\" naturally");
    expect(staticRules).toContain("emoji unless the user uses them first");
    expect(staticRules).toContain("em-dash tic");
  });

  it("staticRules EXCLUDES the identity-question handling section (specialists don't field 'who am I?' questions)", () => {
    const { staticRules } = buildSpecialistVoiceBlock();
    expect(staticRules).not.toContain("who am I?");
    expect(staticRules).not.toContain("worked with them for months");
    expect(staticRules).not.toContain("profile-dump pattern");
  });

  it("staticRules EXCLUDES the warmth-from-substance section (specialists don't reference user profile)", () => {
    const { staticRules } = buildSpecialistVoiceBlock();
    expect(staticRules).not.toContain("Warmth comes from substance");
    expect(staticRules).not.toContain("I remember you");
    expect(staticRules).not.toContain("Being known should feel like");
  });

  it("staticRules EXCLUDES the name-greeting paragraph (specialists never address user directly)", () => {
    const { staticRules } = buildSpecialistVoiceBlock();
    expect(staticRules).not.toContain("The user's name is");
    expect(staticRules).not.toContain("Greet them by name");
  });

  it("staticRules EXCLUDES the default-tone fallback (no generic communication-style filler for specialists)", () => {
    const { staticRules } = buildSpecialistVoiceBlock();
    expect(staticRules).not.toContain("Default tone:");
    expect(staticRules).not.toContain("warm, direct, concise");
  });

  it("staticRules is identical regardless of contextSections (cache-stability invariant for Chunk 0.5)", () => {
    const a = buildSpecialistVoiceBlock();
    const b = buildSpecialistVoiceBlock([]);
    const c = buildSpecialistVoiceBlock([makeSection("communication_style", "Direct")]);
    const d = buildSpecialistVoiceBlock([makeSection("identity", "Marketing director")]);
    expect(a.staticRules).toBe(b.staticRules);
    expect(a.staticRules).toBe(c.staticRules);
    expect(a.staticRules).toBe(d.staticRules);
  });

  it("communicationStyleLine is null when no contextSections are provided", () => {
    expect(buildSpecialistVoiceBlock().communicationStyleLine).toBeNull();
    expect(buildSpecialistVoiceBlock([]).communicationStyleLine).toBeNull();
  });

  it("communicationStyleLine is null when contextSections lack a communication_style entry", () => {
    const sections = [
      makeSection("identity", "Marketing director at a SaaS company"),
      makeSection("goals_and_priorities", "Scaling content output"),
    ];
    expect(buildSpecialistVoiceBlock(sections).communicationStyleLine).toBeNull();
  });

  it("communicationStyleLine is null when communication_style is empty/whitespace", () => {
    expect(
      buildSpecialistVoiceBlock([makeSection("communication_style", "")]).communicationStyleLine,
    ).toBeNull();
    expect(
      buildSpecialistVoiceBlock([makeSection("communication_style", "   ")]).communicationStyleLine,
    ).toBeNull();
  });

  it("communicationStyleLine is populated when PCP has a non-empty communication_style", () => {
    const sections = [makeSection("communication_style", "Brief and direct, skip the caveats")];
    const { communicationStyleLine } = buildSpecialistVoiceBlock(sections);
    expect(communicationStyleLine).not.toBeNull();
    expect(communicationStyleLine).toContain("Brief and direct, skip the caveats");
    expect(communicationStyleLine).toContain("Match this user's preferred communication style");
  });

  it("staticRules starts with a leading double-newline (append-safe for splicing into composed prompts)", () => {
    const { staticRules } = buildSpecialistVoiceBlock();
    expect(staticRules.startsWith("\n\n")).toBe(true);
  });
});
