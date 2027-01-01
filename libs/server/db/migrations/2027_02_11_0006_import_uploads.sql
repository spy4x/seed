-- #3481: an import can take its file from an upload sent in parts. The claimed upload keeps its parts
-- until the import is saved, fails or is deleted. `column_count` is the widest row the read found in
-- such a file, so a save checks its mapping without reading the file again.
ALTER TABLE group_import_uploads
    ADD COLUMN import_id UUID UNIQUE REFERENCES imports(id) ON DELETE CASCADE;

ALTER TABLE imports
    ALTER COLUMN file_size TYPE BIGINT,
    ADD COLUMN column_count INT4;
