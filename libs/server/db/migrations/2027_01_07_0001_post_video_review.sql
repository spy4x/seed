-- #1195: the operator reviews a cut in the admin panel, so the server keeps what `video:cut` knows
-- about it: the transcript's words, the ranges kept and removed with the reason for each, the
-- chapters, the Short and the title options, as one JSON document the upload token's
-- `PUT …/videos/:kind/review` writes (docs/blog.md, "Videos"). The API checks its shape and size.
-- Only the long video has one; a new cut clears it in the statement that clears the approval, so
-- a review never describes another cut than the file beside it.
--
-- Safe on a table with rows: a nullable column without a default changes the catalogue only.
ALTER TABLE post_videos ADD COLUMN IF NOT EXISTS review JSONB;
ALTER TABLE post_videos DROP CONSTRAINT IF EXISTS post_videos_review_check;
ALTER TABLE post_videos
  ADD CONSTRAINT post_videos_review_check CHECK (review IS NULL OR kind = 1);
