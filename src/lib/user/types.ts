export interface UserModule {
  /** Get or create a user by anonymous browser ID. Returns the user's DB id. */
  ensureUser(anonymousId: string): Promise<{ id: string }>;
}
