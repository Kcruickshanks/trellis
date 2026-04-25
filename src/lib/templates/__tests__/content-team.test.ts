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

describe("buildBaseDirectPrompt — Chunk 0.6 silent-substitution rule", () => {
  // The static `directAnswerPrompt` exported above IS the result of
  // `buildBaseDirectPrompt("Trellis")`, so it's the canonical fixture for
  // testing the silent-substitution section's presence + shape.

  it("includes the 'When you can't verify a user-named specific' section header", () => {
    expect(directAnswerPrompt).toContain("## When you can't verify a user-named specific");
  });

  it("warns against silent substitution with adjacent/older alternatives", () => {
    expect(directAnswerPrompt).toMatch(/DO NOT make confident claims about adjacent or older alternatives/);
    // The two illustrative fail patterns from master plan §4.6.2 / §6.11.
    expect(directAnswerPrompt).toContain("the latest is X");
    expect(directAnswerPrompt).toContain("their newer model Y");
  });

  it("references the Temporal Context block for the staleness rationale", () => {
    expect(directAnswerPrompt).toContain("Temporal Context");
  });

  it("offers the Researcher dispatch path when a Researcher is on the team", () => {
    expect(directAnswerPrompt).toMatch(/want me to have a Researcher look into it/);
  });

  it("names the missingRole / Researcher-gap path when no Researcher is on the team", () => {
    expect(directAnswerPrompt).toContain("missingRole");
    // The user-facing wording that flows when missingRole fires.
    expect(directAnswerPrompt).toMatch(/Researcher gap|invite the user to confirm or share a source/);
  });

  it("explicitly names the symmetric specialist rule for cross-surface contract visibility", () => {
    expect(directAnswerPrompt).toMatch(/applies symmetrically to your specialists/);
    expect(directAnswerPrompt).toMatch(/highest-severity failure class on EVERY surface/);
  });

  it("self-check footer covers the verification gap, not just delegation phrasing", () => {
    expect(directAnswerPrompt).toMatch(/replace that claim with the verification offer/);
  });

  it("preserves the existing direct-vs-dispatch + length-cap rules (regression)", () => {
    // Sanity: the silent-substitution section did NOT replace the existing
    // direct-mode rules. The base prompt still names the 1-3 paragraphs cap
    // and the no-delegation-language rule.
    expect(directAnswerPrompt).toContain("typically 1-3 paragraphs");
    expect(directAnswerPrompt).toMatch(/Do NOT write delegation language/);
  });

  it("uses the team-lead's name in the dynamic build, not 'Trellis'", () => {
    const team: TeamTemplate = {
      id: "named-team",
      name: "Named Team",
      description: "",
      agents: [
        {
          id: "lead", name: "Riker", role: "Team Lead",
          systemPrompt: "you are riker", model: "claude-sonnet-4-20250514", isTeamLead: true,
        },
      ],
    };
    const prompt = buildDirectAnswerPrompt(team);
    expect(prompt).toContain("You are Riker");
    // Silent-substitution section still injected on the named-lead path.
    expect(prompt).toContain("## When you can't verify a user-named specific");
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
