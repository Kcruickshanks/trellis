export interface UserModule {
  /** Get or create a user by anonymous browser ID. Returns the user's DB id. */
  ensureUser(anonymousId: string): Promise<{ id: string }>;

  /** Get or create a user by Supabase Auth user ID. Returns the user's DB id. */
  ensureUserByAuthId(authId: string): Promise<{ id: string }>;

  /** Link an existing anonymous user to a Supabase Auth account. One-time migration helper. */
  linkAuthToAnonymous(anonymousId: string, authId: string): Promise<{ id: string }>;

  /** Set a user's display name (e.g., extracted from onboarding interview). */
  setDisplayName(userId: string, name: string): Promise<void>;

  /** Get a user's display name. Returns null if not set. */
  getDisplayName(userId: string): Promise<string | null>;

  /**
   * Set a user's execution-mode preference (e.g., extracted from the
   * team-lead onboarding interview, or persisted from a UI toggle). Validated
   * by the DB CHECK constraint to "auto" | "interactive". The runtime falls
   * back to this value when the per-request HandleMessageOptions doesn't
   * supply an executionMode.
   */
  setExecutionPreference(userId: string, mode: ExecutionPreference): Promise<void>;

  /** Get a user's execution-mode preference. Returns null when not yet set. */
  getExecutionPreference(userId: string): Promise<ExecutionPreference | null>;
}

export type ExecutionPreference = "auto" | "interactive";
