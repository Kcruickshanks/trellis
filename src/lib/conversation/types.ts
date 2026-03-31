export interface StoredMessage {
  id: string;
  conversationId: string;
  agentId: string | null;
  role: string;
  content: string;
  createdAt: Date;
}

export interface NewMessage {
  agentId?: string;
  role: "user" | "assistant";
  content: string;
}

export interface ConversationSummary {
  id: string;
  title: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationRecord {
  id: string;
  userId: string;
  teamId: string;
  title: string | null;
  lastAgentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationModule {
  /** Create a new conversation. Title defaults to null (set after first message). */
  create(userId: string, teamId: string): Promise<{ id: string }>;

  /** Get conversation metadata (for lastAgentId, team, etc). */
  get(conversationId: string): Promise<ConversationRecord | null>;

  /** List conversations for a user, most recent first. */
  list(userId: string): Promise<ConversationSummary[]>;

  /** Get all messages in a conversation, ordered by creation time. */
  getMessages(conversationId: string): Promise<StoredMessage[]>;

  /** Add a message to a conversation. Returns the new message's id. */
  addMessage(conversationId: string, msg: NewMessage): Promise<{ id: string }>;

  /** Update the last agent that responded in this conversation. */
  updateLastAgent(conversationId: string, agentId: string): Promise<void>;

  /** Set the conversation title. */
  updateTitle(conversationId: string, title: string): Promise<void>;

  /** Delete a conversation and all its messages. */
  deleteConversation(conversationId: string): Promise<void>;
}
