-- spy4x/pursekin#976: a save the group's plan has no room for no longer fails its import. The
-- import goes back to status 2 (ready) with its file and choices, and `refusal` keeps what refused
-- it: the plan limit, its cap and whether some rows would have fitted. No CHECK ties it to the
-- status: a server of the version before this one saves such an import without clearing it, so the
-- code reads it only while the import is ready. Running it again changes nothing.
ALTER TABLE imports ADD COLUMN IF NOT EXISTS refusal JSONB;
