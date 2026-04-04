import { describe, it, expect } from "vitest";
import { parseExtractions, validateAgentStructure } from "../extraction";

describe("parseExtractions", () => {
  it("returns plain text unchanged when no markers present", () => {
    const result = parseExtractions("Hello, tell me about your needs.");
    expect(result.text).toBe("Hello, tell me about your needs.");
    expect(result.extractions).toEqual([]);
  });

  it("extracts a single marker and returns clean text", () => {
    const input = 'Sounds like a Researcher! [EXTRACT: {"field":"archetype","value":"researcher"}] What should we call them?';
    const result = parseExtractions(input);
    expect(result.text).toBe("Sounds like a Researcher!  What should we call them?");
    expect(result.extractions).toEqual([
      { field: "archetype", value: "researcher" },
    ]);
  });

  it("extracts multiple markers", () => {
    const input = 'Great name! [EXTRACT: {"field":"name","value":"Jordan"}] And the emoji [EXTRACT: {"field":"avatarEmoji","value":"📊"}]';
    const result = parseExtractions(input);
    expect(result.text).toBe("Great name!  And the emoji ");
    expect(result.extractions).toHaveLength(2);
    expect(result.extractions[0]).toEqual({ field: "name", value: "Jordan" });
    expect(result.extractions[1]).toEqual({ field: "avatarEmoji", value: "📊" });
  });

  it("handles malformed JSON gracefully", () => {
    const input = "Some text [EXTRACT: {bad json}] more text";
    const result = parseExtractions(input);
    expect(result.text).toBe("Some text  more text");
    expect(result.extractions).toEqual([]);
  });

  it("handles extraction with nested values", () => {
    const input = '[EXTRACT: {"field":"userContext","value":{"industry":"consulting","role":"owner"}}]';
    const result = parseExtractions(input);
    expect(result.text).toBe("");
    expect(result.extractions).toEqual([
      { field: "userContext", value: { industry: "consulting", role: "owner" } },
    ]);
  });

  it("handles multiline system prompt values", () => {
    const input = `[EXTRACT: {"field":"systemPrompt","value":"You are Sage.\n\nCapabilities:\n- Research\n- Analysis"}]`;
    const result = parseExtractions(input);
    expect(result.text).toBe("");
    expect(result.extractions).toHaveLength(1);
    expect(result.extractions[0].field).toBe("systemPrompt");
    expect((result.extractions[0].value as string)).toContain("You are Sage.");
    expect((result.extractions[0].value as string)).toContain("- Research");
  });
});

describe("validateAgentStructure", () => {
  it("returns all fields from a valid object", () => {
    const input = {
      triggerPhrases: ["competitive analysis", "market research"],
      steps: "1. Identify key players\n2. Analyze positioning",
      outputExample: "A comparison matrix with recommendations",
      inputExamples: ["Who are our competitors?"],
      gotchas: "Don't just list facts — analyze implications.",
      contextRequirements: ["pcp:domain_knowledge", "pcp:current_projects"],
    };
    const result = validateAgentStructure(input);
    expect(result).not.toBeNull();
    expect(result?.triggerPhrases).toEqual(["competitive analysis", "market research"]);
    expect(result?.steps).toBe("1. Identify key players\n2. Analyze positioning");
    expect(result?.outputExample).toBe("A comparison matrix with recommendations");
    expect(result?.inputExamples).toEqual(["Who are our competitors?"]);
    expect(result?.gotchas).toBe("Don't just list facts — analyze implications.");
    expect(result?.contextRequirements).toEqual(["pcp:domain_knowledge", "pcp:current_projects"]);
  });

  it("fills defaults when fields are missing", () => {
    const result = validateAgentStructure({});
    expect(result).not.toBeNull();
    expect(result?.triggerPhrases).toEqual([]);
    expect(result?.steps).toBe('');
    expect(result?.outputExample).toBe('');
    expect(result?.inputExamples).toEqual([]);
    expect(result?.gotchas).toBe('');
    expect(result?.contextRequirements).toEqual([]);
  });

  it("filters non-string values from array fields", () => {
    const input = {
      triggerPhrases: ["valid", 42, null, "also valid"],
      inputExamples: [true, "real example"],
      contextRequirements: [undefined, "pcp:identity"],
    };
    const result = validateAgentStructure(input);
    expect(result?.triggerPhrases).toEqual(["valid", "also valid"]);
    expect(result?.inputExamples).toEqual(["real example"]);
    expect(result?.contextRequirements).toEqual(["pcp:identity"]);
  });

  it("returns null for null input", () => {
    expect(validateAgentStructure(null)).toBeNull();
  });

  it("returns null for non-object input", () => {
    expect(validateAgentStructure("string")).toBeNull();
    expect(validateAgentStructure(42)).toBeNull();
    expect(validateAgentStructure(undefined)).toBeNull();
  });
});
