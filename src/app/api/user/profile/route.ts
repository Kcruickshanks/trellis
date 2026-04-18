import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/supabase/get-user";
import { userModule, contextProfileModule } from "@/lib/modules";

/**
 * GET /api/user/profile
 * Returns the user's profile fields that are editable from the Settings page:
 *   - displayName (users.display_name)
 *   - about (context_sections.identity, the user-facing "who are you" prose)
 *
 * Both fields are null when unset. The voice block + PCP injection use them
 * across every user-facing agent surface, so keeping them fresh here is the
 * single simplest lever the user has over how their team feels to talk to.
 */
export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const [displayName, identitySection] = await Promise.all([
    userModule.getDisplayName(user.id).catch(() => null),
    contextProfileModule.getSection(user.id, "identity").catch(() => null),
  ]);

  return NextResponse.json({
    displayName,
    about: identitySection?.content ?? null,
  });
}

const PatchSchema = z.object({
  displayName: z.string().trim().max(120).nullable().optional(),
  about: z.string().trim().max(4000).nullable().optional(),
});

/**
 * PATCH /api/user/profile
 * Accepts partial updates to { displayName, about }.
 *
 * - displayName → `users.display_name` via userModule.setDisplayName.
 *   Empty string / null clears the field.
 * - about → `context_sections.identity` via contextProfile.updateSection with
 *   source='user'. Empty string / null clears the section content (writes "").
 *
 * User-initiated updates (source='user') are the one path that auto-applies
 * without pending_review — same pattern Sprint M's PCP proposal flow
 * preserves for user vs agent-initiated updates.
 */
export async function PATCH(req: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const parsed = PatchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { displayName, about } = parsed.data;

  // Each field's update is independent — run in parallel, collect failures, keep going.
  const results = await Promise.allSettled([
    displayName !== undefined
      ? userModule.setDisplayName(user.id, displayName ?? "")
      : Promise.resolve(),
    about !== undefined
      ? contextProfileModule.updateSection(user.id, "identity", about ?? "", "user", "high")
      : Promise.resolve(),
  ]);

  const errors = results
    .map((r, i) => (r.status === "rejected" ? { field: i === 0 ? "displayName" : "about", reason: (r.reason as Error)?.message ?? String(r.reason) } : null))
    .filter(Boolean);

  if (errors.length > 0) {
    console.warn("[profile PATCH] partial failure:", errors);
    return NextResponse.json(
      { error: "Partial update failed", details: errors },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
