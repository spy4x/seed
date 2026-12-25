-- Replies an operator sends by e-mail to feedback. `id` comes from the operator's browser, so a
-- request sent twice stores one reply. `message` is stored trimmed. `sent_at` is set by the mail job
-- once the mail went out; NULL while it has not. The row goes with the feedback, and so with the
-- account of the person who sent it; the operator column outlives the operator.
CREATE TABLE feedback_replies (
    id UUID PRIMARY KEY,
    feedback_id UUID NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    sent_by INT4 REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    sent_at TIMESTAMPTZ(3),
    CONSTRAINT feedback_replies_message_check CHECK (
        message = btrim(message) AND char_length(message) BETWEEN 1 AND 2000
    )
);

-- An item's replies, oldest first, and the cascade when the item goes.
CREATE INDEX idx_feedback_replies_feedback ON feedback_replies (feedback_id, created_at, id);

-- Clear the operator reference when an account is deleted.
CREATE INDEX idx_feedback_replies_sent_by ON feedback_replies (sent_by) WHERE sent_by IS NOT NULL;
