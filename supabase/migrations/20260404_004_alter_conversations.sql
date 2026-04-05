-- Add session and project tracking to conversations
ALTER TABLE conversations ADD COLUMN session_id UUID REFERENCES sessions(id) ON DELETE SET NULL;
ALTER TABLE conversations ADD COLUMN project_id UUID REFERENCES projects(id) ON DELETE SET NULL;

CREATE INDEX idx_conversations_session ON conversations(session_id) WHERE session_id IS NOT NULL;
