-- The rolling invitation alert limit looks up one recipient's recent invitations.
CREATE INDEX IF NOT EXISTS idx_notifications_user_kind_created
    ON notifications (user_id, kind, created_at);
