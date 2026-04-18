-- Add updated_at to projects table for sorting
ALTER TABLE projects ADD COLUMN updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL;

-- Index for efficient sorted listing by user
CREATE INDEX idx_projects_user_updated ON projects(user_id, updated_at DESC);
