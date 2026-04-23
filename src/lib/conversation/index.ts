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
    const { data } = await db
      .from("messages")
      .select("id, conversation_id, agent_id, role, content, workflow_run_id, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });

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
    // WDK-era rows go through a partial UNIQUE index on
    // (conversation_id, workflow_run_id, COALESCE(agent_id,'00…'), role) —
    // see migration 202604220000001. A duplicate insert under step retry
    // would violate the constraint. We catch the 23505 (unique_violation)
    // and fetch the existing row's id so callers always get a valid id and
    // don't observe retry as a failure. Legacy rows (workflow_run_id NULL)
    // are unaffected — the partial index excludes them.
    const { data, error } = await db
      .from("messages")
      .insert({
        conversation_id: conversationId,
        agent_id: msg.agentId ?? null,
        role: msg.role,
        content: msg.content,
        workflow_run_id: msg.workflowRunId ?? null,
      })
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
      // Retry landed on the dedup index — fetch the existing row's id.
      const lookup = await db
        .from("messages")
        .select("id")
        .eq("conversation_id", conversationId)
        .eq("workflow_run_id", msg.workflowRunId ?? null)
        .eq("role", msg.role)
        // agent_id IS NULL for team-lead rows. Use `is` when null, else `eq`.
        // Postgres treats NULL != NULL, so .eq('agent_id', null) wouldn't match.
        .filter("agent_id", msg.agentId ? "eq" : "is", msg.agentId ?? null)
        .limit(1)
        .maybeSingle();
      if (!lookup.data) {
        // Very unlikely — dedup fired but row isn't findable. Re-throw.
        throw new Error(
          `Failed to add message and dedup row missing: ${error.message}`,
        );
      }
      insertedId = (lookup.data as { id: string }).id;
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
