-- What a person who may be quoted agreed to have shown with the quote: `quote_name`, a name stored
-- trimmed, and `quote_picture_id`, their profile picture at the time they sent. NULL means do not
-- show it, as for feedback sent before this migration. The picture id is no foreign key: a picture
-- since replaced or removed is no longer agreed to, and readers compare it with `users.picture_id`.
-- Neither may be stored without `may_quote`.
ALTER TABLE feedback
    ADD COLUMN quote_name TEXT,
    ADD COLUMN quote_picture_id UUID,
    ADD CONSTRAINT feedback_quote_name_check CHECK (
        quote_name IS NULL
        OR (quote_name = btrim(quote_name) AND char_length(quote_name) BETWEEN 1 AND 101)
    ),
    ADD CONSTRAINT feedback_quote_consent_check CHECK (
        may_quote OR (quote_name IS NULL AND quote_picture_id IS NULL)
    );
