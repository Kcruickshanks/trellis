import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import { userModule } from "@/lib/modules";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const displayName = await userModule.getDisplayName(user.id);
    return NextResponse.json({ displayName });
  } catch {
    return NextResponse.json({ displayName: null });
  }
}
