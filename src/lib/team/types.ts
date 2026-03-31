import type { TeamTemplate } from "../shared-types/team";

export interface TeamModule {
  /** Get a team with its agents, formatted as a TeamTemplate for the orchestrator. */
  getTeamWithAgents(teamId: string): Promise<TeamTemplate | null>;

  /**
   * Ensure the default Content Team exists for a user.
   * Creates it if not found. Returns the team as a TeamTemplate.
   */
  ensureDefaultTeam(userId: string): Promise<TeamTemplate>;
}
