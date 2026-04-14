import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { workflowModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

const PatchBodySchema = z.object({
  title: z.string().min(1).max(120),
});

/**
 * GET /api/workflows/[id]
 *
 * Returns a single workflow run by ID, scoped to the authenticated user.
 * The frontend calls this when the user clicks a "View in workspace" pill
 * on an older message, to load that specific run into the panel without
 * re-fetching the whole conversation history.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { id: runId } = await params;
    const run = await workflowModule.getRunById({ userId: user.id, runId });

    if (!run) {
      return NextResponse.json({ error: "Workflow run not found" }, { status: 404 });
    }

    return NextResponse.json({ run });
  } catch (error) {
    console.warn("[api] workflows/[id] route error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * PATCH /api/workflows/[id]
 *
 * Update mutable fields on a workflow run. Currently supports `title` only
 * (used by the inline rename in the workspace panel's run-history strip).
 * The user must own the run — we verify via getRunById before writing.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { id: runId } = await params;

    // Ownership check first — getRunById is the cheapest way to verify the
    // run exists AND belongs to this user before mutating.
    const existing = await workflowModule.getRunById({ userId: user.id, runId });
    if (!existing) {
      return NextResponse.json({ error: "Workflow run not found" }, { status: 404 });
    }

    const parsed = PatchBodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    await workflowModule.setTitle({ runId, title: parsed.data.title });

    const updated = await workflowModule.getRunById({ userId: user.id, runId });
    return NextResponse.json({ run: updated });
  } catch (error) {
    console.warn("[api] workflows/[id] PATCH route error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
