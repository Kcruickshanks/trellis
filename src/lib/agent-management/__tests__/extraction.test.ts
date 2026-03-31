import { describe, it, expect } from "vitest";
import { parseExtractions } from "../extraction";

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
});
