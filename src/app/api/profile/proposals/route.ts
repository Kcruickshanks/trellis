import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import { contextProfileModule } from "@/lib/modules";
import type { SectionKey } from "@/lib/context-profile/types";

/**
 * GET /api/profile/proposals
 *
 * Sprint M Piece 5: list pending PCP proposals for the authenticated user.
 *
 * Surfaced in the Memory tab (Piece 6) as a stack of pending updates with
 * accept/reject buttons. Returns each proposal's section, current vs
 * proposed content, the reasoning the team lead supplied, the agent who
 * proposed it, and the timestamp.
 */
export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  try {
    const proposals = await contextProfileModule.listPendingProposals(user.id);
    return NextResponse.json({
      proposals: proposals.map((p) => ({
        section: p.sectionKey,
        currentContent: p.currentContent,
        proposedContent: p.proposedContent,
        proposedByAgentId: p.proposedByAgentId,
        proposedReasoning: p.proposedReasoning,
        proposedAt: p.proposedAt.toISOString(),
        proposedSourceMemoryId: p.proposedSourceMemoryId,
      })),
    });
  } catch (err) {
    console.warn(
      "[profile proposals GET] failed:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: "Failed to list proposals" },
      { status: 500 },
    );
  }
}

const PostSchema = z.object({
  section: z.string(),
  action: z.enum(["accept", "reject"]),
});

/**
 * POST /api/profile/proposals
 *
 * Sprint M Piece 5: accept or reject a single pending proposal.
 *
 * Body: { section: SectionKey, action: 'accept' | 'reject' }
 *
 * - accept → proposed_content becomes content, version increments,
 *   pending fields cleared, status back to 'active'. PCP change reaches
 *   every future agent dispatch immediately.
 * - reject → pending fields cleared, status back to 'active', original
 *   content unchanged.
 *
 * Both surfaces return the updated section so the Memory tab can refresh
 * the proposal list without a follow-up GET.
 */
export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const parsed = PostSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { section, action } = parsed.data;
  const sectionKey = section as SectionKey;

  try {
    const result =
      action === "accept"
        ? await contextProfileModule.acceptProposal(user.id, sectionKey)
        : await contextProfileModule.rejectProposal(user.id, sectionKey);

    return NextResponse.json({
      ok: true,
      section: {
        sectionKey: result.sectionKey,
        content: result.content,
        version: result.version,
        status: result.status,
      },
    });
  } catch (err) {
    console.warn(
      `[profile proposals POST ${action}] failed:`,
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: `Failed to ${action} proposal`, message: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
