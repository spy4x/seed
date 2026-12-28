-- Older requests have no record of the language chosen for the first group.
ALTER TABLE starter_data_requests ADD COLUMN language TEXT;
