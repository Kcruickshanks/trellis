import { createAuthClient } from "./server";
import { userModule } from "@/lib/modules";

/**
 * Extracts the authenticated user from Supabase Auth cookies.
 * Returns the app-level user.id (from the users table), not the Supabase Auth UUID.
 * Returns null if no valid session exists.
 *
 * Use this in API routes to replace the old X-Anonymous-Id header pattern.
 */
export async function getAuthenticatedUser(): Promise<{ id: string } | null> {
  const supabase = await createAuthClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  return userModule.ensureUserByAuthId(user.id);
}
