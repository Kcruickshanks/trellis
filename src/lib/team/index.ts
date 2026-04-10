import type { Database } from "../db";
import type { TeamModule } from "./types";
import type { TeamTemplate } from "../shared-types/team";
import type { AgentToolConfig } from "../shared-types/team";

export function createTeamModule(db: Database): TeamModule {
  async function getTeamWithAgents(teamId: string): Promise<TeamTemplate | null> {
    const { data: team } = await db
      .from("teams")
      .select("id, name, description")
      .eq("id", teamId)
      .single();

    if (!team) return null;

    const { data: agentRows } = await db
      .from("agents")
      .select("id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain, trigger_phrases, context_requirements, steps, output_example, input_examples, gotchas, is_team_lead, introduced, task_family, tool_config")
      .eq("team_id", teamId)
      .order("sort_order");

    return {
      id: team.id,
      name: team.name,
      description: team.description,
      agents: (agentRows ?? []).map((a) => ({
        id: a.id,
        name: a.name,
        role: a.role,
        systemPrompt: a.system_prompt,
        model: a.model,
        archetype: a.archetype ?? undefined,
        avatarEmoji: a.avatar_emoji ?? undefined,
        personalitySummary: a.personality_summary ?? undefined,
        domain: a.domain ?? undefined,
        triggerPhrases: a.trigger_phrases ?? undefined,
        contextRequirements: a.context_requirements ?? undefined,
        steps: a.steps ?? undefined,
        outputExample: a.output_example ?? undefined,
        inputExamples: a.input_examples ?? undefined,
        gotchas: a.gotchas ?? undefined,
        isTeamLead: a.is_team_lead ?? undefined,
        introduced: a.introduced ?? false,
        taskFamily: a.task_family ?? undefined,
        toolConfig: a.tool_config ? (a.tool_config as AgentToolConfig) : undefined,
      })),
    };
  }

  async function ensureDefaultTeam(userId: string): Promise<TeamTemplate> {
    // Check if user already has a team
    const { data: existing } = await db
      .from("teams")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();

    if (existing) {
      const team = await getTeamWithAgents(existing.id);
      if (team) return team;
    }

    // Create an empty team for this user. No pre-seeded agents.
    // Users build their team through the interview/onboarding flow.
    // Guard against race conditions: if a concurrent request already created
    // the team between our check and this insert, re-check and return it.
    const { data: newTeam, error: teamError } = await db
      .from("teams")
      .insert({
        user_id: userId,
        name: "My Team",
        description: "Your AI team",
      })
      .select("id")
      .single();

    if (teamError) {
      // Another request may have created the team — re-check
      const { data: raceWinner } = await db
        .from("teams")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();
      if (raceWinner) {
        const team = await getTeamWithAgents(raceWinner.id);
        if (team) return team;
      }
      throw new Error(`Failed to create team: ${teamError.message}`);
    }

    const team = await getTeamWithAgents(newTeam.id);
    return team!;
  }

  return { getTeamWithAgents, ensureDefaultTeam };
}
