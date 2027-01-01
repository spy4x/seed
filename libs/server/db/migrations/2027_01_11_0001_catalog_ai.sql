-- #484: "Write a post" asks a language model for an item's post text for one source.
--
-- A source gets a tone note the post follows, empty for none. The domain limit is the same 1000
-- characters (`CATALOG_SOURCE_TONE_MAX_LENGTH`).
--
-- `catalog_ai_quota` holds the counters of the token cap (`CATALOG_AI_MONTHLY_TOKENS`), in the
-- exact shape `@spy4x/server/quota/postgres` documents: `period` is the meter's window, `used` the
-- tokens spent in it. One principal, `catalog-ai`, spends for the whole site.
--
-- A second run changes nothing.
ALTER TABLE catalog_link_sources
    ADD COLUMN IF NOT EXISTS tone TEXT NOT NULL DEFAULT '';

ALTER TABLE catalog_link_sources
    DROP CONSTRAINT IF EXISTS catalog_link_sources_tone_check,
    ADD CONSTRAINT catalog_link_sources_tone_check CHECK (char_length(tone) <= 1000);

CREATE TABLE IF NOT EXISTS catalog_ai_quota (
    principal TEXT NOT NULL,
    period TEXT NOT NULL,
    used BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (principal, period)
);
