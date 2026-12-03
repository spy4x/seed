-- #1296: an import kind's read may stop to ask the person for something instead of failing
-- (docs/imports.md, "Ask the person"). Status 7 is that wait: the file is kept until new options
-- read it again or the nightly cleanup drops the unsaved import. `input_reason` is the kind's short
-- code for the question and `input_payload` the data its form draws; both are set exactly while the
-- import waits. Running it again changes nothing.
ALTER TABLE imports
    ADD COLUMN IF NOT EXISTS input_reason VARCHAR(64),
    ADD COLUMN IF NOT EXISTS input_payload JSONB;

ALTER TABLE imports DROP CONSTRAINT IF EXISTS imports_status_check;
ALTER TABLE imports ADD CONSTRAINT imports_status_check CHECK (status BETWEEN 1 AND 7);

ALTER TABLE imports DROP CONSTRAINT IF EXISTS imports_input_check;
ALTER TABLE imports
    ADD CONSTRAINT imports_input_check CHECK ((input_reason IS NOT NULL) = (status = 7));
