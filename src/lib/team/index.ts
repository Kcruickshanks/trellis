import type { Database } from "../db";
import type { TeamModule } from "./types";
import type { TeamTemplate } from "../shared-types/team";
import { CONTENT_TEAM_SEED } from "./seed";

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
      .select("id, name, role, system_prompt, model, sort_order, archetype, avatar_emoji, personality_summary, domain")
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

    // Seed the Content Team for this user.
    // Guard against race conditions: if a concurrent request already created
    // the team between our check and this insert, re-check and return it.
    const { data: newTeam, error: teamError } = await db
      .from("teams")
      .insert({
        user_id: userId,
        name: CONTENT_TEAM_SEED.name,
        description: CONTENT_TEAM_SEED.description,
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

    const agentInserts = CONTENT_TEAM_SEED.agents.map((a) => ({
      team_id: newTeam.id,
      name: a.name,
      role: a.role,
      system_prompt: a.systemPrompt,
      model: a.model,
      sort_order: a.sortOrder,
      archetype: a.archetype,
      avatar_emoji: a.avatarEmoji,
      personality_summary: a.personalitySummary,
      interview_origin: "template",
    }));

    const { error: agentsError } = await db.from("agents").insert(agentInserts);
    if (agentsError) throw new Error(`Failed to seed agents: ${agentsError.message}`);

    const team = await getTeamWithAgents(newTeam.id);
    return team!;
  }

  return { getTeamWithAgents, ensureDefaultTeam };
}
