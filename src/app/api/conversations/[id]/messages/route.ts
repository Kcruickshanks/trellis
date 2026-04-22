import { NextRequest, NextResponse } from "next/server";
import { conversationModule, teamModule, workflowModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";

/**
 * Defensive agent-id recovery on hydration.
 *
 * If a message has `workflow_run_id` set but `agent_id` is null, we assume a
 * specialist output leaked into the chat without its attribution column. This
 * breaks the MessageBubble specialist-pill path and causes the content to
 * render as a full-text team-lead bubble after hard refresh. When it happens,
 * we cross-reference the workflow_run's `workflow_specialist_outputs` rows and
 * recover the agent_id by matching content prefixes.
 *
 * Root cause lives somewhere in the legacy orchestrator (`src/lib/orchestrator/
 * index.ts`) — see `docs/design-decisions.md` under `[workflow]` for the
 * tracked observation. This enrichment fixes the symptom at the adapter
 * boundary until the orchestrator path is found and patched.
 */
const MATCH_PREFIX_LEN = 200;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { id: conversationId } = await params;
    const conv = await conversationModule.get(conversationId);

    if (!conv || conv.userId !== user.id) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    const team = await teamModule.getTeamWithAgents(conv.teamId);
    const agentLookup = new Map<string, { name: string; role: string }>();
    if (team) {
      for (const agent of team.agents) {
        agentLookup.set(agent.id, { name: agent.name, role: agent.role });
      }
    }

    const messages = await conversationModule.getMessages(conversationId);

    // Batch-fetch workflow runs for messages that have workflow_run_id set but
    // are missing agent_id. These are the orphan-attribution candidates.
    const orphanRunIds = new Set<string>();
    for (const m of messages) {
      if (!m.agentId && m.workflowRunId) orphanRunIds.add(m.workflowRunId);
    }
    const runOutputsMap = new Map<string, Array<{ agentId: string; agentName: string; role: string; content: string }>>();
    if (orphanRunIds.size > 0) {
      await Promise.all(
        Array.from(orphanRunIds).map(async (runId) => {
          try {
            const run = await workflowModule.getRunById({ userId: user.id, runId });
            if (run) {
              runOutputsMap.set(
                runId,
                run.specialistOutputs.map((o) => ({
                  agentId: o.agentId,
                  agentName: o.agentName,
                  role: o.role,
                  content: o.content,
                })),
              );
            }
          } catch (err) {
            console.warn(
              `[messages.enrich] getRunById failed run=${runId}:`,
              err instanceof Error ? err.message : err,
            );
          }
        }),
      );
    }

    const enrichedMessages = messages.map((m) => {
      let effectiveAgentId = m.agentId;
      let agentInfo = m.agentId ? agentLookup.get(m.agentId) : undefined;

      if (!effectiveAgentId && m.workflowRunId) {
        const outputs = runOutputsMap.get(m.workflowRunId);
        if (outputs && outputs.length > 0) {
          const snippet = m.content.slice(0, MATCH_PREFIX_LEN);
          const matched = outputs.find(
            (o) => o.content === m.content || o.content.startsWith(snippet),
          );
          if (matched) {
            console.warn(
              `[messages.enrich] recovered missing agent_id: message=${m.id} run=${m.workflowRunId} agent=${matched.agentName} (upstream orchestrator bug — see [workflow] in design-decisions.md)`,
            );
            effectiveAgentId = matched.agentId;
            agentInfo =
              agentLookup.get(matched.agentId) ??
              { name: matched.agentName, role: matched.role };
          }
        }
      }

      return {
        id: m.id,
        role: m.role,
        content: m.content,
        agentName: agentInfo?.name ?? null,
        agentRole: agentInfo?.role ?? null,
        workflowRunId: m.workflowRunId,
        createdAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : m.createdAt,
      };
    });
    return NextResponse.json({ messages: enrichedMessages });
  } catch (error) {
    console.warn('[api] route error:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
