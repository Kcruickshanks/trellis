export interface UserModule {
  /** Get or create a user by anonymous browser ID. Returns the user's DB id. */
  ensureUser(anonymousId: string): Promise<{ id: string }>;

  /** Get or create a user by Supabase Auth user ID. Returns the user's DB id. */
  ensureUserByAuthId(authId: string): Promise<{ id: string }>;

  /** Link an existing anonymous user to a Supabase Auth account. One-time migration helper. */
  linkAuthToAnonymous(anonymousId: string, authId: string): Promise<{ id: string }>;
}
