import { NextRequest, NextResponse } from "next/server";
import { teamModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

/**
 * GET /api/team/has-team-lead
 * Returns { hasTeamLead: boolean } — used for first-login detection.
 * Checks if any agent on the user's team has is_team_lead = true.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const team = await teamModule.ensureDefaultTeam(user.id);

    const hasTeamLead = team.agents.some((a) => a.isTeamLead === true);

    return NextResponse.json({ hasTeamLead });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
