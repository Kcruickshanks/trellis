-- PCP section expansion: 6 new active sections + activate tools_and_systems
-- initializeSections handles new users; this backfills existing users.
INSERT INTO context_sections (user_id, section_key, content, version, confidence, last_source)
SELECT u.id, key.key, '', 1, 'low', 'system'
FROM users u
CROSS JOIN (VALUES
  ('operating_rhythms'), ('dependencies'), ('friction_points'),
  ('quality_standards'), ('delegation_boundaries'), ('mental_models')
) AS key(key)
ON CONFLICT (user_id, section_key) DO NOTHING;
