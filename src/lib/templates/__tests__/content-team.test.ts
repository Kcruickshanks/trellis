import { describe, it, expect } from "vitest";
import { contentTeam, directAnswerPrompt, buildDirectAnswerPrompt } from "../content-team";
import type { TeamTemplate } from "../../shared-types/team";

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

  it("agents have trigger phrases", () => {
    expect(contentTeam.agents[0].triggerPhrases).toContain("research");
    expect(contentTeam.agents[1].triggerPhrases).toContain("write");
    expect(contentTeam.agents[2].triggerPhrases).toContain("review");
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

describe("buildDirectAnswerPrompt", () => {
  it("uses the team lead name when a team lead agent exists", () => {
    const team: TeamTemplate = {
      id: "my-team",
      name: "My Team",
      description: "Test team",
      agents: [
        {
          id: "lead",
          name: "Alex",
          role: "Team Lead",
          systemPrompt: "You are Alex.",
          model: "claude-sonnet-4-20250514",
          isTeamLead: true,
        },
        {
          id: "researcher",
          name: "Riley",
          role: "Researcher",
          systemPrompt: "You are Riley.",
          model: "claude-sonnet-4-20250514",
        },
      ],
    };

    const prompt = buildDirectAnswerPrompt(team);
    expect(prompt).toContain("You are Alex");
    expect(prompt).not.toContain("You are Trellis");
  });

  it("falls back to Trellis when no team lead exists", () => {
    const prompt = buildDirectAnswerPrompt(contentTeam);
    expect(prompt).toContain("You are Trellis");
  });

  it("excludes the team lead from the roster listing", () => {
    const team: TeamTemplate = {
      id: "my-team",
      name: "My Team",
      description: "Test team",
      agents: [
        {
          id: "lead",
          name: "Alex",
          role: "Team Lead",
          systemPrompt: "You are Alex.",
          model: "claude-sonnet-4-20250514",
          isTeamLead: true,
        },
        {
          id: "researcher",
          name: "Riley",
          role: "Researcher",
          systemPrompt: "You are Riley.",
          model: "claude-sonnet-4-20250514",
        },
      ],
    };

    const prompt = buildDirectAnswerPrompt(team);
    // Riley should be in the roster
    expect(prompt).toContain("Riley");
    // Alex (the team lead) should not appear in the ## Your Team section
    // The name appears in the "You are Alex" line but NOT in the roster listing
    const teamSection = prompt.split("## Your Team")[1];
    expect(teamSection).toBeDefined();
    expect(teamSection).toContain("Riley");
    expect(teamSection).not.toContain("Alex");
  });

  it("returns base prompt without roster section when all agents are team leads", () => {
    const team: TeamTemplate = {
      id: "solo-team",
      name: "Solo Team",
      description: "Just the lead",
      agents: [
        {
          id: "lead",
          name: "Sam",
          role: "Team Lead",
          systemPrompt: "You are Sam.",
          model: "claude-sonnet-4-20250514",
          isTeamLead: true,
        },
      ],
    };

    const prompt = buildDirectAnswerPrompt(team);
    expect(prompt).toContain("You are Sam");
    // No specialists — prompt should inform team lead, gap detection is now code-level (not prompt-level)
    expect(prompt).toContain("don't have any specialist teammates yet");
    // [CREATE_AGENT] is no longer in the prompt — the orchestrator emits gap_suggestion events instead
    expect(prompt).not.toContain("IMPORTANT:");
  });
});
