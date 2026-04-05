import { NextRequest, NextResponse } from "next/server";
import { userModule } from "@/lib/modules";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ agentId: string }> }
) {
  const anonymousId = req.headers.get("x-anonymous-id");
  if (!anonymousId) {
    return NextResponse.json({ error: "Missing user identity" }, { status: 401 });
  }

  const { agentId } = await params;

  // Verify the agent belongs to the authenticated user
  const user = await userModule.ensureUser(anonymousId);
  const db = createClient(supabaseUrl, supabaseServiceKey);

  // Check ownership via team membership
  const { data: agent } = await db
    .from("agents")
    .select("id, team_id, teams!inner(user_id)")
    .eq("id", agentId)
    .single();

  if (!agent) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const teams = agent.teams as { user_id: string } | { user_id: string }[];
  const teamUserId = Array.isArray(teams) ? teams[0]?.user_id : teams.user_id;
  if (teamUserId !== user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await db.from("agents").update({ introduced: true }).eq("id", agentId);
  return NextResponse.json({ ok: true });
}
