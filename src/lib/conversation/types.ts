export interface StoredMessage {
  id: string;
  conversationId: string;
  agentId: string | null;
  role: string;
  content: string;
  /** ID of the workflow run that produced this message, if any. Specialist
   *  outputs dispatched inside a workflow carry this; user/team-lead messages
   *  and legacy pre-migration messages are null. */
  workflowRunId: string | null;
  createdAt: Date;
}

export interface NewMessage {
  /** Optional deterministic row id. Pass a value computed via
   *  `messageIdFor(kind, runId, ...)` (src/lib/uuid.ts) when the message
   *  has a stable logical identity (kickoff, synthesis, direct-answer,
   *  gap-block, failure, specialist dispatch). addMessage uses it as
   *  `messages.id` on INSERT so:
   *    - WDK step retries collide on the PRIMARY KEY (23505) and return
   *      the existing row instead of creating a duplicate.
   *    - The SSE event's `messageId` (which should equal this value) and
   *      the DB row's `id` are the same — so client-side mount-hydrate
   *      and SSE replay dedup against the same identifier.
   *  If omitted (or undefined), Postgres assigns a random UUID via the
   *  column's `gen_random_uuid()` default (legacy behavior for user
   *  messages, non-WDK paths, etc.). */
  id?: string;
  agentId?: string;
  role: "user" | "assistant";
  content: string;
  /** Optional: stamp this message with the active workflow run ID.
   *  Set by the orchestrator when saving specialist outputs during dispatch. */
  workflowRunId?: string;
}

export interface ConversationSummary {
  id: string;
  title: string | null;
  projectId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  teamId: string;
  projectId: string | null;
  title: string | null;
  lastAgentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationModule {
  /** Create a new conversation. Title defaults to null (set after first message). */
  create(userId: string, teamId: string, projectId?: string): Promise<{ id: string }>;

  /** Get conversation metadata (for lastAgentId, team, etc). */
  get(conversationId: string): Promise<ConversationRecord | null>;

  /** List conversations for a user, most recent first. */
  list(userId: string): Promise<ConversationSummary[]>;

  /** List conversations for a user within a specific project. Pass includeUnassigned=true for the default project to capture pre-9b conversations with null project_id. */
  listByProject(userId: string, projectId: string, includeUnassigned?: boolean): Promise<ConversationSummary[]>;

  /** Get all messages in a conversation, ordered by creation time. */
  getMessages(conversationId: string): Promise<StoredMessage[]>;

  /** Add a message to a conversation. Returns the new message's id. */
  addMessage(conversationId: string, msg: NewMessage): Promise<{ id: string }>;

  /** Update the last agent that responded in this conversation. */
  updateLastAgent(conversationId: string, agentId: string): Promise<void>;

  /**
   * Set the conversation title.
   *
   * CV-F1 (Chunk 05): `opts.onlyIfNull` makes the UPDATE conditional on the
   * row's current title being NULL — used by provisional title writes (truncated
   * first user message) so an out-of-order landing can't overwrite the Haiku-
   * generated title. Haiku writes stay unconditional and always win the race.
   */
  updateTitle(
    conversationId: string,
    title: string,
    opts?: { onlyIfNull?: boolean },
  ): Promise<void>;

  /** Move a conversation to a different project. */
  updateProjectId(conversationId: string, projectId: string): Promise<void>;

  /** Delete a conversation and all its messages. */
  deleteConversation(conversationId: string): Promise<void>;
}
