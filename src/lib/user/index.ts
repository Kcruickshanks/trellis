import type { Database } from "../db";
import type { UserModule } from "./types";

export function createUserModule(db: Database): UserModule {
  async function ensureUser(anonymousId: string): Promise<{ id: string }> {
    // Try to find existing user
    const { data: existing } = await db
      .from("users")
      .select("id")
      .eq("anonymous_id", anonymousId)
      .maybeSingle();

    if (existing) return { id: existing.id };

    // Create new user
    const { data: created, error } = await db
      .from("users")
      .insert({ anonymous_id: anonymousId })
      .select("id")
      .single();

    if (error) throw new Error(`Failed to create user: ${error.message}`);
    return { id: created.id };
  }

  return { ensureUser };
}
