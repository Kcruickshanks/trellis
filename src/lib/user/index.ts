import type { Database } from "../db";
import type { ExecutionPreference, UserModule } from "./types";

const EXECUTION_PREFERENCE_VALUES: readonly ExecutionPreference[] = ["auto", "interactive"];

function isExecutionPreference(value: unknown): value is ExecutionPreference {
  return typeof value === "string" && (EXECUTION_PREFERENCE_VALUES as readonly string[]).includes(value);
}

export function createUserModule(db: Database): UserModule {
  async function ensureUser(anonymousId: string): Promise<{ id: string }> {
    // Try to find existing user
    const { data: existing } = await db
      .from("users")
      .select("id")
      .eq("anonymous_id", anonymousId)
      .maybeSingle();

    if (existing) return { id: existing.id };

    // Create new user — if a concurrent request already created it,
    // re-check instead of throwing.
    const { data: created, error } = await db
      .from("users")
      .insert({ anonymous_id: anonymousId })
      .select("id")
      .single();

    if (error) {
      // Race condition: another request inserted this anonymous_id first
      const { data: raceWinner } = await db
        .from("users")
        .select("id")
        .eq("anonymous_id", anonymousId)
        .maybeSingle();
      if (raceWinner) return { id: raceWinner.id };
      throw new Error(`Failed to create user: ${error.message}`);
    }

    return { id: created.id };
  }

  async function ensureUserByAuthId(authId: string): Promise<{ id: string }> {
    const { data: existing } = await db
      .from("users")
      .select("id")
      .eq("auth_id", authId)
      .maybeSingle();

    if (existing) return { id: existing.id };

    // Create new user with auth_id. Generate a placeholder anonymous_id
    // for schema compatibility (anonymous_id is NOT NULL until migration cleanup).
    const placeholderId = `auth_${authId}`;
    const { data: created, error } = await db
      .from("users")
      .insert({ anonymous_id: placeholderId, auth_id: authId })
      .select("id")
      .single();

    if (error) {
      // Race condition: another request inserted this auth_id first
      const { data: raceWinner } = await db
        .from("users")
        .select("id")
        .eq("auth_id", authId)
        .maybeSingle();
      if (raceWinner) return { id: raceWinner.id };
      throw new Error(`Failed to create user: ${error.message}`);
    }

    return { id: created.id };
  }

  async function linkAuthToAnonymous(
    anonymousId: string,
    authId: string,
  ): Promise<{ id: string }> {
    const { data: existing } = await db
      .from("users")
      .select("id")
      .eq("anonymous_id", anonymousId)
      .maybeSingle();

    if (!existing) {
      throw new Error(`No user found with anonymous_id: ${anonymousId}`);
    }

    const { error } = await db
      .from("users")
      .update({ auth_id: authId })
      .eq("id", existing.id);

    if (error) {
      throw new Error(`Failed to link auth: ${error.message}`);
    }

    return { id: existing.id };
  }

  async function setDisplayName(userId: string, name: string): Promise<void> {
    const { error } = await db
      .from("users")
      .update({ display_name: name })
      .eq("id", userId);

    if (error) {
      throw new Error(`Failed to set display name: ${error.message}`);
    }
  }

  async function getDisplayName(userId: string): Promise<string | null> {
    const { data, error } = await db
      .from("users")
      .select("display_name")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to get display name: ${error.message}`);
    }
    return (data?.display_name as string) ?? null;
  }

  async function setExecutionPreference(userId: string, mode: ExecutionPreference): Promise<void> {
    if (!isExecutionPreference(mode)) {
      throw new Error(`Invalid execution preference: ${String(mode)}`);
    }
    const { error } = await db
      .from("users")
      .update({ execution_preference: mode })
      .eq("id", userId);

    if (error) {
      throw new Error(`Failed to set execution preference: ${error.message}`);
    }
  }

  async function getExecutionPreference(userId: string): Promise<ExecutionPreference | null> {
    const { data, error } = await db
      .from("users")
      .select("execution_preference")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to get execution preference: ${error.message}`);
    }
    const raw = data?.execution_preference;
    return isExecutionPreference(raw) ? raw : null;
  }

  return {
    ensureUser,
    ensureUserByAuthId,
    linkAuthToAnonymous,
    setDisplayName,
    getDisplayName,
    setExecutionPreference,
    getExecutionPreference,
  };
}
