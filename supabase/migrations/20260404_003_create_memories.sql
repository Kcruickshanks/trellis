-- Enable pgvector extension (run this via Supabase Dashboard if not already enabled)
-- CREATE EXTENSION IF NOT EXISTS vector;

-- Memories table: cross-conversation memory with 4 types
CREATE TABLE memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('lesson', 'knowledge', 'habit', 'decision')),
  content TEXT NOT NULL,
  context_qualifier TEXT,
  -- R1: source tagging — prevents memory poisoning
  source TEXT NOT NULL CHECK (source IN ('user_explicit', 'user_approved', 'system_detected')),
  source_message TEXT,
  confidence TEXT NOT NULL DEFAULT 'medium' CHECK (confidence IN ('high', 'medium')),
  status TEXT NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('confirmed', 'pending', 'dismissed', 'superseded')),
  superseded_by UUID REFERENCES memories(id) ON DELETE SET NULL,
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  access_count INTEGER NOT NULL DEFAULT 0,
  last_accessed_at TIMESTAMPTZ,
  -- Semantic search via pgvector (voyage-3-large = 1024 dims)
  embedding vector(1024),
  -- Keyword search via tsvector (auto-generated)
  search_text tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX idx_memories_user_status ON memories(user_id, status);
CREATE INDEX idx_memories_user_type ON memories(user_id, type);
CREATE INDEX idx_memories_agent ON memories(agent_id) WHERE agent_id IS NOT NULL;
CREATE INDEX idx_memories_session ON memories(session_id) WHERE session_id IS NOT NULL;
-- GIN index for fast full-text keyword search
CREATE INDEX idx_memories_search_text ON memories USING GIN (search_text);
-- ivfflat index for semantic similarity search
-- Note: needs data to be effective; falls back to sequential scan with few rows.
-- Switch to HNSW if retrieval latency becomes a problem at scale.
CREATE INDEX idx_memories_embedding ON memories USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
