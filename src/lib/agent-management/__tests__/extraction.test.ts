import { describe, it, expect } from "vitest";
import { validateAgentStructure } from "../extraction";

// Note: parseExtractions has been removed — extractions now use the extract_data
// Anthropic tool, which guarantees valid JSON. No regex parsing needed.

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
  });
});
