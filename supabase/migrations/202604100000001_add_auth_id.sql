-- Add auth_id column to link Supabase Auth users to app users.
-- Nullable because existing rows won't have it yet.
-- The anonymous_id column stays for backward compatibility during migration.
ALTER TABLE users ADD COLUMN auth_id UUID UNIQUE;

CREATE INDEX idx_users_auth_id ON users(auth_id);
