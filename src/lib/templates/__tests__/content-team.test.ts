import { describe, it, expect } from "vitest";
import { contentTeam, directAnswerPrompt } from "../content-team";

describe("contentTeam", () => {
  it("has three agents in the correct pipeline order", () => {
    expect(contentTeam.agents).toHaveLength(3);
    expect(contentTeam.agents[0].id).toBe("researcher");
    expect(contentTeam.agents[1].id).toBe("writer");
    expect(contentTeam.agents[2].id).toBe("reviewer");
  });

  it("agents have names, roles, and non-empty system prompts", () => {
    for (const agent of contentTeam.agents) {
      expect(agent.name).toBeTruthy();
      expect(agent.role).toBeTruthy();
      expect(agent.systemPrompt.length).toBeGreaterThan(50);
      expect(agent.model).toBe("claude-sonnet-4-20250514");
    }
  });

  it("has human-friendly agent names", () => {
    expect(contentTeam.agents[0].name).toBe("Riley");
    expect(contentTeam.agents[1].name).toBe("Morgan");
    expect(contentTeam.agents[2].name).toBe("Casey");
  });

  it("team has an id, name, and description", () => {
    expect(contentTeam.id).toBe("content-team");
    expect(contentTeam.name).toBeTruthy();
    expect(contentTeam.description).toBeTruthy();
  });
});

describe("directAnswerPrompt", () => {
  it("is a non-empty string", () => {
    expect(directAnswerPrompt.length).toBeGreaterThan(50);
  });

  it("identifies as Trellis", () => {
    expect(directAnswerPrompt).toContain("Trellis");
  });
});
