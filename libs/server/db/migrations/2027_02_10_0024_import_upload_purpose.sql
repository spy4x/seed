-- Existing uploads hold group previews and results. Jobs stage their own files.
ALTER TABLE group_import_uploads ADD COLUMN purpose TEXT DEFAULT 'group' NOT NULL;
