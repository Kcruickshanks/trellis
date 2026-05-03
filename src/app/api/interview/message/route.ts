import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { agentManagementModule, contextProfileModule, userModule, workflowModule } from "@/lib/modules";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import type { SectionKey } from "@/lib/context-profile/types";

const VALID_SECTION_KEYS = new Set<string>([
  "identity",
  "communication_style",
  "goals_and_priorities",
  "preferences_and_constraints",
  "current_projects",
  "domain_knowledge",
  "decision_log",
  "operating_rhythms",
  "dependencies",
  "friction_points",
  "quality_standards",
  "delegation_boundaries",
  "mental_models",
  "tools_and_systems",
]);

const BodySchema = z.object({
  sessionId: z.string().uuid(),
  message: z.string().min(1),
});

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const parsed = BodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { sessionId, message } = parsed.data;

  // Verify session ownership before streaming
  const interviewSession = await agentManagementModule.getInterviewSession(sessionId);
  if (!interviewSession || interviewSession.userId !== user.id) {
    return NextResponse.json({ error: "Session not found" }, { status: 403 });
  }

  // Fetch PCP sections for the specialist interview (adaptive questions based on user's domain)
  // AND the user's display name for the voice block. Both stay in the API route (adapter
  // layer) to preserve Layer 2 module isolation.
  let pcpSections: Array<{ sectionKey: string; content: string }> | undefined;
  if (interviewSession.sessionType !== "team_lead") {
    try {
      const sections = await contextProfileModule.getAllSections(user.id);
      pcpSections = sections
        .filter((s) => s.content.trim().length > 0)
        .map((s) => ({ sectionKey: s.sectionKey, content: s.content }));
    } catch (err) {
      console.warn("PCP sections fetch failed (non-fatal):", err instanceof Error ? err.message : err);
    }
  }

  const displayName = await userModule.getDisplayName(user.id).catch((err) => {
    console.warn("[interview] getDisplayName failed (non-fatal):", err?.message ?? err);
    return null;
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of agentManagementModule.sendInterviewMessage(sessionId, message, { pcpSections, displayName })) {
          if (event.type === "context_section_update") {
            // The agentManagement module cannot call contextProfile directly (Layer 2 isolation).
            // The API route handles the cross-module call here.
            if (VALID_SECTION_KEYS.has(event.section)) {
              const userId = user.id;
              // PCP update is a side effect — don't let it crash the interview stream
              try {
                await contextProfileModule.updateSection(
                  userId,
                  event.section as SectionKey,
                  event.content,
                  "onboarding",
                  "high",
                );
              } catch (err) {
                console.warn("PCP section update failed (non-fatal):", err instanceof Error ? err.message : err);
              }
            }
            // Still forward the event to the frontend (useful for live preview)
            const payload = JSON.stringify(event);
            controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          } else if (event.type === "user_preference_update" && event.key === "executionPreference") {
            // Sprint exec-mode-ux: agent-management can't import userModule
            // (Layer 2 isolation). Adapter writes the chosen execution mode
            // to users.execution_preference so the chat route's cascade picks
            // it up on the next dispatch even before the client hydrates from
            // the GET endpoint.
            try {
              await userModule.setExecutionPreference(user.id, event.value);
            } catch (err) {
              console.warn(
                "[interview] setExecutionPreference failed (non-fatal):",
                err instanceof Error ? err.message : err,
              );
            }
            const payload = JSON.stringify(event);
            controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          } else {
            const payload = JSON.stringify(event);
            controller.enqueue(encoder.encode(`data: ${payload}\n\n`));

            // Bug 7 auto-resume: when a new agent is finalized, check whether
            // any workflow run was blocked waiting for this archetype. If so,
            // emit an additional event the chat page will use to trigger the
            // ResumeBanner on return. Non-fatal: lookup failure just means no
            // auto-resume (user can still retrigger the task manually).
            if (event.type === "finalized" && event.agent?.archetype) {
              const rawArchetype = event.agent.archetype;
              // Normalize before lookup. findPendingGapRuns now normalizes
              // internally too, but we track the raw→normalized transform
              // in telemetry so a future mismatch is visible at this layer.
              const normalizedArchetype = rawArchetype.trim().toLowerCase();
              try {
                const pendingRuns = await workflowModule.findPendingGapRuns({
                  userId: user.id,
                  archetype: normalizedArchetype,
                });
                const resumeCandidate = pendingRuns.find((r) => r.conversationId !== null) ?? pendingRuns[0];
                if (resumeCandidate) {
                  const resumePayload = JSON.stringify({
                    type: "resume_available",
                    runId: resumeCandidate.id,
                    conversationId: resumeCandidate.conversationId,
                  });
                  controller.enqueue(encoder.encode(`data: ${resumePayload}\n\n`));
                }
                // Auto-resume chain telemetry. Grep Vercel logs for
                // "[interview] finalized:" to see if the chain works end-to-end.
                // If pendingRuns=0 when you expect one, the gap-block create
                // never persisted (check migration 202604160000008_workflow_runs_awaiting_gap) or the
                // archetype mismatched.
                console.log(`[interview] finalized: archetype=${rawArchetype}→${normalizedArchetype} pendingRuns=${pendingRuns.length} resumeEmitted=${!!resumeCandidate} runId=${resumeCandidate?.id ?? "none"}`);
              } catch (err) {
                console.warn('[interview] pending-gap lookup failed (non-critical):', err instanceof Error ? err.message : err);
              }
            }
          }
        }
      } catch (error) {
        console.warn('[api] interview stream error:', error instanceof Error ? error.message : error);
        const payload = JSON.stringify({ type: "error", content: "Our AI is a bit busy right now. Try sending your message again in a moment." });
        controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        const done = JSON.stringify({ type: "done" });
        controller.enqueue(encoder.encode(`data: ${done}\n\n`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
