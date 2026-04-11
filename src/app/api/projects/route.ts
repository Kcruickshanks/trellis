import { NextRequest, NextResponse } from "next/server";
import { projectModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

/** GET /api/projects — list projects for the current user (ensures default exists) */
export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    // Guarantee the "General" project exists before listing
    await projectModule.getOrCreateDefaultProject(user.id);
    const projects = await projectModule.getProjects(user.id);

    return NextResponse.json({ projects });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** POST /api/projects — create a new project */
export async function POST(req: NextRequest) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json({ error: "Project name is required" }, { status: 400 });
    }

    const project = await projectModule.createProject(
      user.id,
      name,
      typeof body.description === "string" ? body.description : undefined,
    );

    return NextResponse.json({ project }, { status: 201 });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
