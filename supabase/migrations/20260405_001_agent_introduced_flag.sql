-- Add introduced flag to track whether a new agent has been introduced to the user
ALTER TABLE agents ADD COLUMN introduced BOOLEAN DEFAULT FALSE;

-- Existing agents are already known to the user, mark them as introduced
UPDATE agents SET introduced = TRUE;
