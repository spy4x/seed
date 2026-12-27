-- The public demo's seed marker (spy4x/seed#254).
--
-- The worker's reset writes one row, for the demo's data seed of the day, as its last step. The
-- worker's restart check seeds again unless that row exists, so a reset that failed part-way is
-- finished instead of kept until the next midnight. The wipe empties the table with the others.
CREATE TABLE IF NOT EXISTS demo_seeds (
    data_seed INTEGER PRIMARY KEY,
    seeded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL
);
