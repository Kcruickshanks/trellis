import { NextRequest, NextResponse } from "next/server";
import {
  conversationModule,
  projectModule,
  workflowModule,
} from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import { composeActivityRows } from "./compose";

export const dynamic = "force-dynamic";

/**
 * Sprint 3 — recent-activity feed for the project homepage.
 *
 * Returns up to N rows from the project's conversations + their workflow runs,
 * sorted by most-recent-touch. Each row carries enough data to render the
 * homepage feed (kicker, agents, source count, time-ago) without a follow-up
 * fetch. Click handlers on the client navigate to /chat?id=<conversationId>;
 * standalone-run rows additionally carry runId for future workspace-pin.
 *
 * Auth: validates the project belongs to the requesting user. listByProject
 * already filters by user_id; the project ownership check is the boundary.
 *
 * Composition logic lives in `./compose.ts` for unit testability — this route
 * is thin glue (auth → module fetches → compose → JSON).
 */

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;
const RUNS_FETCH_CAP = 50;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { id: projectId } = await params;
    const project = await projectModule.getProject(projectId);
    if (!project || project.userId !== user.id) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const limitParam = req.nextUrl.searchParams.get("limit");
    const requested = limitParam ? Number.parseInt(limitParam, 10) : DEFAULT_LIMIT;
    const limit = Number.isFinite(requested)
      ? Math.max(1, Math.min(requested, MAX_LIMIT))
      : DEFAULT_LIMIT;

    // Default project: also surface conversations with null project_id (legacy
    // pre-9b chats). Mirrors the conversations list endpoint behavior.
    const defaultProject = await projectModule.getOrCreateDefaultProject(user.id);
    const includeUnassigned = defaultProject.id === projectId;

    const [conversations, runs] = await Promise.all([
      conversationModule.listByProject(user.id, projectId, includeUnassigned),
      workflowModule.getRunsByProject({
        userId: user.id,
        projectId,
        limit: RUNS_FETCH_CAP,
      }),
    ]);

    const activity = composeActivityRows({ conversations, runs, limit });

    return NextResponse.json({ activity });
  } catch (error) {
    console.warn(
      "[api.projects.recent-activity] route error:",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
