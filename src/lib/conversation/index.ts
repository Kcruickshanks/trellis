import type { Database } from "../db";
import type {
  ConversationModule,
  ConversationRecord,
  ConversationSummary,
  StoredMessage,
  NewMessage,
} from "./types";

export function createConversationModule(db: Database): ConversationModule {
  async function create(userId: string, teamId: string, projectId?: string): Promise<{ id: string }> {
    const { data, error } = await db
      .from("conversations")
      .insert({ user_id: userId, team_id: teamId, project_id: projectId ?? null })
      .select("id")
      .single();

    if (error) throw new Error(`Failed to create conversation: ${error.message}`);
    return { id: data.id };
  }

  async function get(conversationId: string): Promise<ConversationRecord | null> {
    const { data } = await db
      .from("conversations")
      .select("id, user_id, team_id, project_id, title, last_agent_id, created_at, updated_at")
      .eq("id", conversationId)
      .maybeSingle();

    if (!data) return null;

    return {
      id: data.id,
      userId: data.user_id,
      teamId: data.team_id,
      projectId: data.project_id,
      title: data.title,
      lastAgentId: data.last_agent_id,
      createdAt: new Date(data.created_at),
      updatedAt: new Date(data.updated_at),
    };
  }

  async function list(userId: string): Promise<ConversationSummary[]> {
    const { data } = await db
      .from("conversations")
      .select("id, title, project_id, created_at, updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false });

    return (data ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      projectId: row.project_id,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    }));
  }

  async function listByProject(userId: string, projectId: string, includeUnassigned = false): Promise<ConversationSummary[]> {
    let query = db
      .from("conversations")
      .select("id, title, project_id, created_at, updated_at")
      .eq("user_id", userId);

    // Only include null-project conversations for the default project (pre-9b conversations)
    if (includeUnassigned) {
      query = query.or(`project_id.eq.${projectId},project_id.is.null`);
    } else {
      query = query.eq("project_id", projectId);
    }

    const { data } = await query.order("updated_at", { ascending: false });

    return (data ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      projectId: row.project_id,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    }));
  }

  async function getMessages(conversationId: string): Promise<StoredMessage[]> {
    // CV-F2: secondary sort on `id` breaks ties when two messages share
    // identical microsecond-resolution `created_at`. Postgres `timestamp
    // with time zone` has microsecond resolution; under fast code paths
    // (WDK kickoff + first specialist insert in the same tick, or
    // Stage 3.5 parallel dispatch adding multiple specialist messages
    // concurrently) two rows CAN collide. Pre-fix, their order flipped
    // between page loads. UUID secondary sort isn't semantically
    // meaningful but IS stable across reads — total, deterministic
    // ordering is the contract the caller needs.
    const { data } = await db
      .from("messages")
      .select("id, conversation_id, agent_id, role, content, workflow_run_id, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });

    return (data ?? []).map((row) => ({
      id: row.id,
      conversationId: row.conversation_id,
      agentId: row.agent_id,
      role: row.role,
      content: row.content,
      workflowRunId: row.workflow_run_id ?? null,
      createdAt: new Date(row.created_at),
    }));
  }

  async function addMessage(
    conversationId: string,
    msg: NewMessage,
  ): Promise<{ id: string }> {
    // Deterministic-id path (preferred for WDK-era callers): pass `msg.id`
    // computed via `messageIdFor(kind, runId, ...)` from src/lib/uuid.ts.
    // The INSERT writes that value as `messages.id` (overriding the
    // column's `gen_random_uuid()` default). WDK step retries produce the
    // same UUID and collide on the PRIMARY KEY — we catch 23505, look up
    // the row by id, and return it. All WDK-era emit sites in
    // orchestrator/workflow-steps.ts use this path.
    //
    // Legacy path (no msg.id): Postgres generates a random UUID. The
    // pre-WDK orchestrator (src/lib/orchestrator/index.ts, retired in
    // Stage 4) + direct user-message inserts still use this shape. There
    // is no cross-call dedup in this path — which is correct, because
    // the legacy orchestrator doesn't do WDK step retries.
    const insertPayload: Record<string, unknown> = {
      conversation_id: conversationId,
      agent_id: msg.agentId ?? null,
      role: msg.role,
      content: msg.content,
      workflow_run_id: msg.workflowRunId ?? null,
    };
    if (msg.id !== undefined) insertPayload.id = msg.id;

    const { data, error } = await db
      .from("messages")
      .insert(insertPayload)
      .select("id")
      .single();

    let insertedId: string;
    if (error) {
      // Postgres unique_violation error code. PostgREST surfaces it as `23505`
      // in the error code field; the message also contains "duplicate key".
      const isDupe =
        (error as { code?: string }).code === "23505" ||
        /duplicate key|unique constraint/i.test(error.message);
      if (!isDupe) {
        throw new Error(`Failed to add message: ${error.message}`);
      }
      // PK-collision path (deterministic-id caller): resolve by id. Only
      // WDK-era callers that pass msg.id can reach this branch — legacy
      // pre-WDK callers without msg.id don't produce 23505 (no partial
      // UNIQUE index is present in prod since migration
      // 202604220000001_messages_wdk_dedup was deleted in plan §2.4; see
      // src/lib/uuid.ts `messageIdFor` for the keying scheme that makes
      // retries collide on the PK).
      if (msg.id === undefined) {
        // Defensive: a legacy caller hitting 23505 would mean some idx
        // was applied in this env that isn't known to the current code.
        // Surface with a clear error rather than silently fall through
        // to a risky lookup that might return a different logical row.
        throw new Error(
          `Failed to add message (23505 without deterministic id — unexpected index): ${error.message}`,
        );
      }
      const byId = await db
        .from("messages")
        .select("id")
        .eq("id", msg.id)
        .maybeSingle();
      if (!byId.data) {
        throw new Error(
          `Failed to add message and PK-dup row missing: ${error.message}`,
        );
      }
      insertedId = (byId.data as { id: string }).id;
    } else {
      insertedId = (data as { id: string }).id;
    }

    // Touch the conversation's updated_at
    await db
      .from("conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", conversationId);

    return { id: insertedId };
  }

  async function updateLastAgent(conversationId: string, agentId: string): Promise<void> {
    await db
      .from("conversations")
      .update({ last_agent_id: agentId, updated_at: new Date().toISOString() })
      .eq("id", conversationId);
  }

  async function updateTitle(
    conversationId: string,
    title: string,
    opts?: { onlyIfNull?: boolean },
  ): Promise<void> {
    // CV-F1 (Chunk 05): provisional title writes (truncated first user message
    // from loadRunContext + legacy orchestrator) pass onlyIfNull:true so a
    // delayed provisional call arriving after the Haiku-generated title can't
    // overwrite it. Haiku's title-write stays unconditional. Net: whichever
    // writer lands second, Haiku always wins.
    let query = db
      .from("conversations")
      .update({ title, updated_at: new Date().toISOString() })
      .eq("id", conversationId);
    if (opts?.onlyIfNull) {
      query = query.is("title", null);
    }
    const { error } = await query;
    if (error) console.warn("[conversation] updateTitle failed:", error.message);
  }

  async function updateProjectId(conversationId: string, projectId: string): Promise<void> {
    const { error } = await db
      .from("conversations")
      .update({ project_id: projectId, updated_at: new Date().toISOString() })
      .eq("id", conversationId);
    if (error) throw new Error(`Failed to update project: ${error.message}`);
  }

  async function deleteConversation(conversationId: string): Promise<void> {
    const { error: msgError } = await db
      .from("messages")
      .delete()
      .eq("conversation_id", conversationId);

    if (msgError) throw new Error(`Failed to delete messages: ${msgError.message}`);

    const { error: convError } = await db
      .from("conversations")
      .delete()
      .eq("id", conversationId);

    if (convError) throw new Error(`Failed to delete conversation: ${convError.message}`);
  }

  return { create, get, list, listByProject, getMessages, addMessage, updateLastAgent, updateTitle, updateProjectId, deleteConversation };
}
