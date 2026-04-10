export interface Session {
  id: string;
  userId: string;
  projectId: string | null;
  status: 'active' | 'completed';
  tokenInput: number;
  tokenOutput: number;
  summary: string | null;
  startedAt: Date;
  lastActivityAt: Date;
  endedAt: Date | null;
  precheckConfirmed: number;
  precheckOverridden: number;
}

export interface SessionModule {
  /** Get the active session for a user, or create a new one. Expires stale sessions (>2hrs). */
  getOrCreateSession(userId: string): Promise<Session>;
  /** Update last_activity_at to prevent session expiry. */
  touchSession(sessionId: string): Promise<void>;
  /** Atomically increment token usage (fire-and-forget safe). */
  logTokens(sessionId: string, input: number, output: number): Promise<void>;
  /** Mark session as completed with optional summary. Scoped to userId to prevent cross-user termination. */
  endSession(sessionId: string, userId: string, summary?: string): Promise<void>;
  /** Find active sessions that have been idle past the timeout. */
  getExpiredSessions(timeoutMs?: number): Promise<Session[]>;
  /** Get a session by ID. */
  getSession(sessionId: string): Promise<Session | null>;
  /** Increment pre-check telemetry counter (fire-and-forget safe). */
  logPrecheckDecision(sessionId: string, confirmed: boolean): Promise<void>;
}
