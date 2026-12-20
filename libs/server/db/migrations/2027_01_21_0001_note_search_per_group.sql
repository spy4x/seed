-- The search index of 2026_11_22_0001 holds every group's notes, so a search for a common word read
-- the matches of all groups before it kept the searcher's own: its cost grew with the whole
-- database, and one large group slowed search for everyone. This index starts with the group, so
-- Postgres reads only that group's matches. `btree_gin` lets a GIN index hold the plain `group_id`
-- column next to the `tsvector`; it is a trusted extension, so the app's own database user may
-- create it. It lives in `public`, once per database, whatever schema the migrations run in.
CREATE EXTENSION IF NOT EXISTS btree_gin SCHEMA public;

DROP INDEX idx_notes_search_vector_active;

-- The search reads live notes only, so deleted ones stay out of the index.
CREATE INDEX idx_notes_group_search_vector_active ON notes USING GIN (group_id, search_vector)
    WHERE deleted_at IS NULL;
