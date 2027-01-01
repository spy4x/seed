-- #1811: an operator who sees a wrong cut asks for another one, so the server keeps the edit list
-- they want: the cuts, the chapters, the Short and the title options, as one JSON document in the
-- shape of `video:cut`'s `edit-list.json` (docs/blog.md, "Approval"). The API checks it with the
-- rules `video:cut` applies. Only a draft of the long video holds one: while it does, neither the
-- video nor its Short can be approved, and a new cut of either clears it.
--
-- Safe on a table with rows: a nullable column without a default changes the catalogue only.
ALTER TABLE post_videos ADD COLUMN IF NOT EXISTS changes_requested JSONB;
ALTER TABLE post_videos DROP CONSTRAINT IF EXISTS post_videos_changes_requested_check;
ALTER TABLE post_videos
  ADD CONSTRAINT post_videos_changes_requested_check
  CHECK (changes_requested IS NULL OR (kind = 1 AND status = 1));
