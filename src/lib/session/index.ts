import type { Database } from "../db";
import type { Session, SessionModule } from "./types";

const SESSION_TIMEOUT_MS = 2 * 60 * 60 * 1000; // 2 hours

interface SessionRow {
  id: string;
  user_id: string;
  project_id: string | null;
  status: string;
  token_input: number;
  token_output: number;
  summary: string | null;
  started_at: string;
  last_activity_at: string;
  ended_at: string | null;
  precheck_confirmed?: number;
  precheck_overridden?: number;
}

function rowToSession(row: SessionRow): Session {
  return {
    id: row.id,
    userId: row.user_id,
    projectId: row.project_id,
    status: row.status as 'active' | 'completed',
    tokenInput: row.token_input,
    tokenOutput: row.token_output,
    summary: row.summary,
    startedAt: new Date(row.started_at),
    lastActivityAt: new Date(row.last_activity_at),
    endedAt: row.ended_at ? new Date(row.ended_at) : null,
    precheckConfirmed: row.precheck_confirmed ?? 0,
    precheckOverridden: row.precheck_overridden ?? 0,
  };
}

export function createSessionModule(db: Database): SessionModule {
  async function getOrCreateSession(userId: string): Promise<Session> {
    // Look for an existing active session for this user
    const { data: existing } = await db
      .from('sessions')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('last_activity_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing) {
      const session = rowToSession(existing as SessionRow);
      const idleMs = Date.now() - session.lastActivityAt.getTime();

      // If still within timeout window, return existing session
      if (idleMs < SESSION_TIMEOUT_MS) {
        return session;
      }

      // Expired — mark it completed
      await db
        .from('sessions')
        .update({ status: 'completed', ended_at: new Date().toISOString() })
        .eq('id', session.id);
    }

    // Create a new session
    const { data: created, error } = await db
      .from('sessions')
      .insert({ user_id: userId })
      .select('*')
      .single();

    if (error || !created) {
      throw new Error(`Failed to create session: ${error?.message}`);
    }

    return rowToSession(created as SessionRow);
  }

  async function touchSession(sessionId: string): Promise<void> {
    await db
      .from('sessions')
      .update({ last_activity_at: new Date().toISOString() })
      .eq('id', sessionId);
  }

  async function logTokens(sessionId: string, input: number, output: number): Promise<void> {
    await db.rpc('increment_session_tokens', {
      p_session_id: sessionId,
      p_input: input,
      p_output: output,
    });
  }

  async function logPrecheckDecision(sessionId: string, confirmed: boolean): Promise<void> {
    await db.rpc('increment_precheck_counter', {
      p_session_id: sessionId,
      p_confirmed: confirmed,
    });
  }

  async function endSession(sessionId: string, summary?: string): Promise<void> {
    const updates: Record<string, unknown> = {
      status: 'completed',
      ended_at: new Date().toISOString(),
    };
    if (summary !== undefined) {
      updates.summary = summary;
    }
    await db.from('sessions').update(updates).eq('id', sessionId);
  }

  async function getExpiredSessions(timeoutMs = SESSION_TIMEOUT_MS): Promise<Session[]> {
    const cutoff = new Date(Date.now() - timeoutMs).toISOString();
    const { data } = await db
      .from('sessions')
      .select('*')
      .eq('status', 'active')
      .lt('last_activity_at', cutoff);

    return (data ?? []).map((row) => rowToSession(row as SessionRow));
  }

  async function getSession(sessionId: string): Promise<Session | null> {
    const { data } = await db
      .from('sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle();

    return data ? rowToSession(data as SessionRow) : null;
  }

  return {
    getOrCreateSession,
    touchSession,
    logTokens,
    endSession,
    getExpiredSessions,
    getSession,
    logPrecheckDecision,
  };
}
