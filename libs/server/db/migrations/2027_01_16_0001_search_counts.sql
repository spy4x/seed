-- Daily counts of what people search for in the app's palette (spy4x/seed#343).
--
-- One row per day and folded query, with no person in it: no user id, group id, address or any
-- other text. The API adds to the day's row (`POST /api/search-events`); the worker's nightly
-- cleanup deletes rows older than 90 days (`SEARCH_COUNT_RETENTION_DAYS`).
CREATE TABLE search_counts (
    day DATE NOT NULL,
    query TEXT NOT NULL CHECK (char_length(query) BETWEEN 1 AND 64),
    -- Palette sessions that searched this query.
    sessions INT NOT NULL DEFAULT 0,
    -- Sessions that found nothing.
    empty INT NOT NULL DEFAULT 0,
    -- Sessions that picked a row, in all, and by the row's position.
    picked INT NOT NULL DEFAULT 0,
    picked_1 INT NOT NULL DEFAULT 0,
    picked_2 INT NOT NULL DEFAULT 0,
    picked_3 INT NOT NULL DEFAULT 0,
    picked_4_plus INT NOT NULL DEFAULT 0,
    PRIMARY KEY (day, query)
);
