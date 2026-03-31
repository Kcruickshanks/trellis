import { describe, it, expect } from "vitest";
import { ARCHETYPES, ARCHETYPE_IDS, getArchetype } from "../archetypes";

describe("archetypes", () => {
  it("has exactly 6 archetypes", () => {
    expect(ARCHETYPE_IDS).toHaveLength(6);
  });

  it("each archetype has required fields", () => {
    for (const id of ARCHETYPE_IDS) {
      const arch = ARCHETYPES[id];
      expect(arch.id).toBe(id);
      expect(arch.name).toBeTruthy();
      expect(arch.description).toBeTruthy();
      expect(arch.workPattern).toBeTruthy();
      expect(arch.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(arch.emoji).toBeTruthy();
    }
  });

  it("getArchetype returns correct archetype", () => {
    const analyst = getArchetype("analyst");
    expect(analyst?.name).toBe("Analyst");
    expect(analyst?.color).toBe("#7C5CBF");
  });

  it("getArchetype returns undefined for unknown id", () => {
    expect(getArchetype("nonexistent")).toBeUndefined();
  });
});

describe("interview meta-prompt", () => {
  it("builds prompt with team context", async () => {
    const { buildInterviewSystemPrompt } = await import("../interview-prompt");

    const prompt = buildInterviewSystemPrompt({
      teamLeadName: "Riley",
      existingAgents: [
        { name: "Riley", role: "Researcher", archetype: "researcher" },
        { name: "Morgan", role: "Writer", archetype: "writer" },
      ],
      userContext: { industry: "consulting" },
    });

    expect(prompt).toContain("You are Riley");
    expect(prompt).toContain("Riley (Researcher, researcher)");
    expect(prompt).toContain("Morgan (Writer, writer)");
    expect(prompt).toContain("industry: consulting");
    expect(prompt).toContain("Researcher");
    expect(prompt).toContain("Writer");
    expect(prompt).toContain("Analyst");
    expect(prompt).toContain("Strategist");
    expect(prompt).toContain("Engineer");
    expect(prompt).toContain("Reviewer");
    expect(prompt).toContain("[EXTRACT:");
  });

  it("builds prompt without existing team", async () => {
    const { buildInterviewSystemPrompt } = await import("../interview-prompt");

    const prompt = buildInterviewSystemPrompt({
      teamLeadName: "Trellis",
      existingAgents: [],
      userContext: {},
    });

    expect(prompt).toContain("No agents yet");
    expect(prompt).not.toContain("You already know this about the user");
  });
});
