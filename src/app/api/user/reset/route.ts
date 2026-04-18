import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import { createDb } from "@/lib/db";

/**
 * POST /api/user/reset — Purge all user data and reset to fresh-account state.
 * Used for testing — lets a user re-run onboarding from scratch.
 *
 * Deletes in FK-safe order: nullify references → leaf tables → middle tables → structural → reset user row.
 */
export async function POST() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const userId = user.id;
  const db = createDb();

  try {
    // Step 1 — Get user's team and IDs
    let teamId: string | null = null;
    let convIds: string[] = [];

    try {
      const { data: teamRow } = await db
        .from("teams")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();
      teamId = teamRow?.id ?? null;

      const { data: convRows } = await db
        .from("conversations")
        .select("id")
        .eq("user_id", userId);
      convIds = (convRows ?? []).map((r: { id: string }) => r.id);
    } catch (err) {
      console.warn("[api/user/reset] Step 1 (gather IDs) error:", err instanceof Error ? err.message : err);
    }

    // Step 2 — Nullify FK references (parallel)
    try {
      const step2 = [];

      if (convIds.length > 0) {
        step2.push(
          db
            .from("messages")
            .update({ agent_id: null, workflow_run_id: null })
            .in("conversation_id", convIds)
        );
      }

      step2.push(
        db
          .from("conversations")
          .update({ last_agent_id: null })
          .eq("user_id", userId)
      );

      step2.push(
        db
          .from("interview_sessions")
          .update({ resulting_agent_id: null })
          .eq("user_id", userId)
      );

      await Promise.all(step2);
    } catch (err) {
      console.warn("[api/user/reset] Step 2 (nullify FKs) error:", err instanceof Error ? err.message : err);
    }

    // Step 3 — Delete leaf tables (parallel)
    try {
      const step3 = [];

      if (convIds.length > 0) {
        step3.push(
          db.from("messages").delete().in("conversation_id", convIds)
        );
      }

      step3.push(
        db.from("workflow_runs").delete().eq("user_id", userId)
      );

      step3.push(
        db.from("memories").delete().eq("user_id", userId)
      );

      await Promise.all(step3);
    } catch (err) {
      console.warn("[api/user/reset] Step 3 (delete leaf tables) error:", err instanceof Error ? err.message : err);
    }

    // Step 4 — Delete middle tables (parallel)
    try {
      await Promise.all([
        db.from("conversations").delete().eq("user_id", userId),
        db.from("interview_sessions").delete().eq("user_id", userId),
        db.from("context_sections").delete().eq("user_id", userId),
        db.from("sessions").delete().eq("user_id", userId),
      ]);
    } catch (err) {
      console.warn("[api/user/reset] Step 4 (delete middle tables) error:", err instanceof Error ? err.message : err);
    }

    // Step 5 — Delete structural (sequential)
    try {
      if (teamId) {
        await db.from("agents").delete().eq("team_id", teamId);
      }
      await db.from("projects").delete().eq("user_id", userId);
      await db.from("teams").delete().eq("user_id", userId);
    } catch (err) {
      console.warn("[api/user/reset] Step 5 (delete structural) error:", err instanceof Error ? err.message : err);
    }

    // Step 6 — Reset user row
    try {
      await db
        .from("users")
        .update({ context: {}, display_name: null })
        .eq("id", userId);
    } catch (err) {
      console.warn("[api/user/reset] Step 6 (reset user row) error:", err instanceof Error ? err.message : err);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.warn("[api/user/reset] Unexpected error:", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
