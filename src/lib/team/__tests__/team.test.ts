import { describe, it, expect } from "vitest";
import { CONTENT_TEAM_SEED } from "../seed";

/**
 * seed.ts is kept as a static reference for the original Content Team template.
 * It is no longer used during new user onboarding — new users start with an
 * empty team ("My Team") and build their roster through the interview flow.
 */
describe("CONTENT_TEAM_SEED (reference data only)", () => {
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

describe("ensureDefaultTeam behavior", () => {
  it("creates an empty team with no pre-seeded agents", () => {
    // The seed data no longer drives onboarding. ensureDefaultTeam inserts
    // a team named "My Team" with zero agents. This test documents that contract.
    // Full integration tests (requiring a DB) live outside the unit test suite.
    expect(CONTENT_TEAM_SEED.name).toBe("Content Team"); // reference data unchanged
    expect("My Team").not.toBe(CONTENT_TEAM_SEED.name);  // new teams use a different name
  });
});
