-- Ends of seven-day windows with at least one or two deleted actors. Earlier erasures
-- cannot be distinguished from system activity.
ALTER TABLE groups
    ADD COLUMN IF NOT EXISTS deleted_actor_active TSTZMULTIRANGE DEFAULT '{}' NOT NULL,
    ADD COLUMN IF NOT EXISTS deleted_actors_together TSTZMULTIRANGE DEFAULT '{}' NOT NULL;

CREATE INDEX IF NOT EXISTS idx_groups_deleted_actor_active ON groups (id)
    WHERE deleted_actor_active <> '{}';
