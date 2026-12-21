-- #1807: a notification on its way to the person's devices as a web push. The worker's job names
-- this row (a job names a UUID, a notification has a number), reads the notification when it runs,
-- and deletes the row once it is done: with no live device, no row is written. The row goes with
-- its notification and with its person.
CREATE TABLE push_messages (
    id UUID PRIMARY KEY,
    user_id INT4 NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    notification_id BIGINT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX idx_push_messages_user_id ON push_messages (user_id);
CREATE INDEX idx_push_messages_notification_id ON push_messages (notification_id);
