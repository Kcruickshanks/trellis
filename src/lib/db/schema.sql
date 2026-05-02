-- Trellis Database Schema Reference
-- ===================================
-- This is the source of truth for the database structure.
-- Tables are created and managed via Supabase migrations (not this file).
-- The actual migration was applied via Supabase MCP: phase5_initial_schema
-- Phase 6 migration applied 2026-03-31 via Supabase SQL editor.
-- Phase 6b migration applied 2026-04-03 via Supabase MCP: phase6b_pcp_and_structured_agents
--   - Added context_sections table (Personal Context Profile)
--   - Added structured agent fields (trigger_phrases, context_requirements, steps, output_example, input_examples, gotchas)
--   - Added is_team_lead flag to agents
--
-- To modify the schema: create a new Supabase migration, then update this file.

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  anonymous_id TEXT UNIQUE NOT NULL,
  context JSONB DEFAULT '{}'::jsonb,
  -- Sprint 9a: Supabase Auth ID (email/password sign-in)
  auth_id UUID UNIQUE,
  -- Phase 9b/Display Name fix: preferred name extracted from onboarding interview
  display_name TEXT,
  -- Sprint exec-mode-ux (2026-05-02): user's chosen execution mode for multi-step
  -- tasks. NULL = no preference set yet (chat route falls back to "interactive").
  -- CHECK enforces the closed enum at the DB layer; widen via migration when
  -- BM-Core renames to auto|brainstorm.
  execution_preference TEXT CHECK (execution_preference IS NULL OR execution_preference IN ('auto', 'interactive')),
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES teams(id),
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  system_prompt TEXT NOT NULL,
  model TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  archetype TEXT,
  avatar_emoji TEXT,
  personality_summary TEXT,
  domain TEXT,
  interview_origin TEXT DEFAULT 'template',
  parent_agent_id UUID REFERENCES agents(id),
  -- Phase 6b: structured agent fields (agent = skill)
  trigger_phrases TEXT[] DEFAULT '{}',       -- short signal phrases for Team Lead delegation
  context_requirements TEXT[] DEFAULT '{}',  -- PCP sections to load for this agent (e.g. "pcp:domain_knowledge")
  steps TEXT DEFAULT '',                     -- concrete recipe (verb-first, not strategy)
  output_example TEXT DEFAULT '',            -- what good output looks like
  input_examples TEXT[] DEFAULT '{}',        -- example user messages that trigger this agent
  gotchas TEXT DEFAULT '',                   -- anti-patterns; Memory Lessons feed into this over time
  -- Phase 6b: team lead flag
  is_team_lead BOOLEAN DEFAULT FALSE,        -- true for the user's designated Team Lead agent
  introduced BOOLEAN DEFAULT FALSE,          -- true once the team lead has introduced this agent to the user
  -- Phase 7b: task family and tool configuration
  task_family TEXT,                          -- task specialization from interview (e.g. competitor_research, blog_content)
  tool_config JSONB DEFAULT '{}',            -- tool configuration derived from archetype + task family
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  team_id UUID NOT NULL REFERENCES teams(id),
  title TEXT,
  last_agent_id UUID REFERENCES agents(id),
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS conversations_user_idx ON conversations(user_id);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id),
  agent_id UUID REFERENCES agents(id),
  role TEXT NOT NULL, -- 'user' | 'assistant'
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS messages_conversation_created_idx ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS interview_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  team_id UUID NOT NULL REFERENCES teams(id),
  status TEXT NOT NULL DEFAULT 'active',
  conversation_history JSONB DEFAULT '[]'::jsonb,
  extracted_data JSONB DEFAULT '{}'::jsonb,
  resulting_agent_id UUID REFERENCES agents(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS interview_sessions_user_idx ON interview_sessions(user_id);

-- Phase 6b: Personal Context Profile (PCP)
-- Structured 10-section context system. One row per user per section.
-- V1 active sections: identity, communication_style, goals_and_priorities,
--   preferences_and_constraints, current_projects, domain_knowledge, decision_log
-- V2 deferred sections: role_and_responsibilities, team_and_relationships, tools_and_systems
CREATE TABLE IF NOT EXISTS context_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  section_key TEXT NOT NULL,                 -- e.g. 'identity', 'communication_style'
  content TEXT NOT NULL DEFAULT '',          -- free-text content for this section
  version INTEGER NOT NULL DEFAULT 1,        -- incremented on each update
  confidence TEXT NOT NULL DEFAULT 'low',    -- 'low' | 'medium' | 'high'
  last_source TEXT NOT NULL DEFAULT 'system', -- 'onboarding' | 'interview' | 'memory' | 'user'
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  UNIQUE(user_id, section_key)
);

CREATE INDEX IF NOT EXISTS context_sections_user_idx ON context_sections(user_id);

-- Phase 7 will add to agents: level, total_xp, card_tier
-- Phase 7 will add tables: lessons, knowledge_entries, habits, xp_events, badges, agent_badges
-- Phase 7 will add tables: context_section_updates (pending PCP update proposals)
