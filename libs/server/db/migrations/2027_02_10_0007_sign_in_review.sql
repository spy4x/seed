-- #2718: when the person last reset their password and has not yet reviewed the passkeys and linked
-- accounts added up to then (`libs/server/auth/sign-in-review.ts`). `NULL` when there is nothing to
-- review.
--
-- Safe on a table with rows: a nullable column without a default changes the catalogue only.
ALTER TABLE users ADD COLUMN IF NOT EXISTS sign_in_review_since TIMESTAMPTZ;
