import { describe, it, expect } from "vitest";
import { CONTENT_TEAM_SEED } from "../seed";

describe("team seed data", () => {
  it("has three agents in correct order", () => {
    expect(CONTENT_TEAM_SEED.agents).toHaveLength(3);
    expect(CONTENT_TEAM_SEED.agents[0].name).toBe("Riley");
    expect(CONTENT_TEAM_SEED.agents[0].sortOrder).toBe(0);
    expect(CONTENT_TEAM_SEED.agents[1].name).toBe("Morgan");
    expect(CONTENT_TEAM_SEED.agents[1].sortOrder).toBe(1);
    expect(CONTENT_TEAM_SEED.agents[2].name).toBe("Casey");
    expect(CONTENT_TEAM_SEED.agents[2].sortOrder).toBe(2);
  });

  it("every agent has required fields", () => {
    for (const agent of CONTENT_TEAM_SEED.agents) {
      expect(agent.name).toBeTruthy();
      expect(agent.role).toBeTruthy();
      expect(agent.systemPrompt).toBeTruthy();
      expect(agent.model).toBeTruthy();
      expect(typeof agent.sortOrder).toBe("number");
    }
  });
});
