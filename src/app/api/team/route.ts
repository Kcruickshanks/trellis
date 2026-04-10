import { NextRequest, NextResponse } from "next/server";
import { teamModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const team = await teamModule.ensureDefaultTeam(user.id);

    return NextResponse.json({ team });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
