-- Feedback a signed-in person sends from the app ("Send feedback", the `f` key). `message`
-- is stored trimmed; `rating` (1 to 5) and the consent to quote it on the website are optional.
-- `page` is the app's path it was sent from, with no query or hash. An operator marks it done
-- (`done_at`, `done_by`) or new again in the admin app. Nothing here is shown publicly. The row
-- goes with the account; the operator column outlives the operator.
CREATE TABLE feedback (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    rating INT2,
    may_quote BOOLEAN NOT NULL DEFAULT false,
    page TEXT NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    done_at TIMESTAMPTZ(3),
    done_by INT4 REFERENCES users(id) ON DELETE SET NULL,
    seeded BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT feedback_message_check CHECK (
        message = btrim(message) AND char_length(message) BETWEEN 1 AND 2000
    ),
    CONSTRAINT feedback_rating_check CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
    CONSTRAINT feedback_page_check CHECK (page ~ '^/[^?#]*$' AND char_length(page) <= 300)
);

-- The admin list: new or done, newest first.
CREATE INDEX idx_feedback_status_created ON feedback ((done_at IS NULL), created_at DESC, id DESC);

-- A person's own feedback: the data export, and the cascade when the account goes.
CREATE INDEX idx_feedback_user ON feedback (user_id);

-- Clear the operator reference when an account is deleted.
CREATE INDEX idx_feedback_done_by ON feedback (done_by) WHERE done_by IS NOT NULL;
