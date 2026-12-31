ALTER TABLE blog_channels ADD COLUMN IF NOT EXISTS copy_delay_days INTEGER DEFAULT 0 NOT NULL
    CONSTRAINT blog_channels_copy_delay_check CHECK (
        copy_delay_days BETWEEN 0 AND 365 AND (copy_delay_days = 0 OR kind IN ('devto', 'hashnode'))
    );
