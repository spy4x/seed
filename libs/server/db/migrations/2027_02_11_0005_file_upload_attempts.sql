-- Track HTTP PUT attempts per signed upload so Traefik forwardAuth can cap retries.
ALTER TABLE file_uploads
    ADD COLUMN put_attempts INT2 NOT NULL DEFAULT 0,
    ADD CONSTRAINT file_uploads_put_attempts_check CHECK (put_attempts >= 0);
