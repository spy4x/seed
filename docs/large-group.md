# One large group

How one group behaves as it grows from a thousand notes to a million, and what breaks first. It
answers "how big can one group get before it hurts" for
[#440](https://github.com/spy4x/seed/issues/440).

**These are numbers from a developer laptop**, the machine of [Capacity](capacity.md#results).
[Run the load tests](load-tests.md#one-large-group) says how to reproduce them.

## The tiers

| Tier | Notes     | Tags | Members | Activity rows | Notifications | Spread over | Build time  |
| ---- | --------- | ---- | ------- | ------------- | ------------- | ----------- | ----------- |
| S    | 1,000     | 20   | 10      | 1,000         | 1,000         | 1 year      | under 1 s   |
| M    | 10,000    | 50   | 100     | 10,000        | 10,000        | 1 year      | 3 s         |
| L    | 100,000   | 100  | 1,000   | 100,000       | 100,000       | 2 years     | 19 s        |
| XL   | 1,000,000 | 100  | 1,000   | 100,000       | 100,000       | 4 years     | about 2 min |

A note has 10 to 99 words and 0 to 3 tags. One in five was edited, one in fifty of last month's
notes is deleted, and one in a thousand has the rare word `zeppelin` in its title. Tags stop at 100,
the cap every group has. The members are generated people without a sign-in key, so nobody can sign
in as one.

To build or remove a tier, see [Run the load tests](load-tests.md#one-large-group).

## Where the budgets break

| Measure                            | Budget | First tier over it                                                                                                                                   |
| ---------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Full read, one reader              | 10 s   | XL: 22 to 26 s (#595 cut L from 9.65 s to 1.3 to 2.2 s and XL from 14 minutes; both measured on the server's function, not through the API).         |
| Page of the list                   | 200 ms | None: 13.5 ms at XL.                                                                                                                                 |
| Search                             | 100 ms | None: 12.9 ms in Postgres at XL for a common word, 21.3 ms for a pair (#2189 ranks only the newest 2,000 matches; the API's 52.8 ms is from before). |
| Write                              | 200 ms | None: 88.6 ms at XL.                                                                                                                                 |
| Requests' p95, parallel full reads | 1 s    | L at 16 readers; XL at 2. S and M stay under it at 32.                                                                                               |

A whole full read passes 1 s sooner: at M with 8 readers, and at S with 32.

## What breaks first, and what to do

1. **Fixed (#595): the changes pull read every change after the cursor, for every page.** To find
   where a page of 500 ends, `libs/server/groups/group-changes.ts` sorted all changes after the
   cursor and skipped 500, so a full read cost the square of the group's size: 9.6 s at L, 14
   minutes at XL. Each branch of the union now stops at 501 rows (`ORDER BY sequence LIMIT 501`),
   and Postgres reads 501 index entries per branch. The boundary takes under 1.2 ms at every tier,
   and a full read of the server's function (`readGroupChanges`, page after page, no HTTP) takes
   1.3 to 2.2 s at L and 22 to 26 s at XL, measured on a loaded host. The rest of an XL read is the
   500 rows of each page, 2,001 pages. Since then a page also ends at about 1 MiB of text
   (`CHANGES_PAGE_BYTES`), so the same query adds up the size of each note's text and stops at the
   first sequence that passes either limit. These times are from before that: with 3,000 notes of
   about 8 KB it read 135 of them and took 1.7 ms.
2. **Fixed (#2189): search ranked every match.** At XL "budget" matches 309,000 notes, and ranking
   them took 580 ms; the index held every group's notes, so its cost grew with the whole database.
   The index now starts with the group (`btree_gin`'s `(group_id, search_vector)`), and the search
   ranks only the newest 2,000 matches (`SEARCH_CANDIDATES`): Postgres walks the group's notes
   newest first, as the list does, and stops at 2,000 matches, so "budget" takes 13 ms at XL. The
   trade-off: a note older than the newest 2,000 notes with a word is never found by that word
   alone, even when the word is in its title; a second or rarer word finds it. Since then the
   search ranks by its words joined with OR and cuts the snippets in the API; 2,000 notes of full
   length took 0.13 to 0.27 s on a loaded 16-core host. Postgres stops a search after 3 s
   (`SEARCH_TIMEOUT_MS`).
3. **Fixed (#2199): a million-note first read is 780 MB.** Even with item 1 fixed, a phone joining
   an XL group downloaded every note body. Devices now default to keeping the newest 10,000 notes
   (`SPA_OFFLINE_WINDOW=10000`, [offline data](offline-data.md#a-window-of-the-newest-notes)); set
   `SPA_OFFLINE_WINDOW=0` to keep every note. The online list pages past the window on scroll, and
   `/tags` shows whole-group counts online (local counts with a hint offline). Measured on
   `readGroupChanges` page after page against tier XL in Postgres 19 held to 2 CPUs and 2 GB on a
   loaded 16-thread host:

   - `window=10000` (default): 21 pages, 7.81 MB (7,813,706 bytes), 353 ms (`floor()` 5.8 ms)
   - `window=20000`: 41 pages, 15.6 MB (15,588,991 bytes), 792 ms
   - `window=50000`: 102 pages, 39.0 MB (38,953,023 bytes), 3.0 s (2,951 ms)
   - `window=100000`: 202 pages, 77.8 MB (77,847,379 bytes), 10.9 s (10,944 ms; `floor()` 48.4 ms
     per page)
4. **More CPU is not the answer yet.** At S and M the API's one core fills first, from 8 readers.
   From L on, Postgres's two cores fill with one or two readers. Item 1 (fixed) should move L and
   XL back to the S and M pattern; the parallel reads were not measured again.

## Results, 2026-10-31

Postgres 18.6 was held to 2 CPUs and 2 GB (`shared_buffers` 512 MB, `work_mem` 16 MB), the API to
1 CPU and 512 MB, with PgBouncer between them. Each tier was built alone, in a database holding no
other load group.

**One reader** (`deno task load group <tier>`): five iterations, one at XL. The full read is its
median, with its pages of 500 changes and its size. Every other column is the p95.

| Tier | Full read                           | Page of 100 | Search: common / pair / rare | Write   | Pull after the write | Members | API memory (max) |
| ---- | ----------------------------------- | ----------- | ---------------------------- | ------- | -------------------- | ------- | ---------------- |
| S    | 98 ms, 3 pages, 0.78 MB             | 72.8 ms     | 39.5 / 28.1 / 27.8 ms        | 36.6 ms | 28.5 ms              | 18.5 ms | 176 MiB          |
| M    | 436 ms, 21 pages, 7.8 MB            | 12.4 ms     | 41.8 / 25.8 / 21.4 ms        | 19.7 ms | 10.8 ms              | 13.6 ms | 179 MiB          |
| L    | 9.65 s, 201 pages, 78 MB            | 15.4 ms     | 163.9 / 94.5 / 17.6 ms       | 21.0 ms | 30.9 ms              | 15.0 ms | 186 MiB          |
| XL   | 854 s (14 min), 2,001 pages, 780 MB | 13.5 ms     | 2,446 / 1,518 / 52.8 ms      | 88.6 ms | 11.9 ms              | 22.4 ms | 198 MiB          |

The full reads above, and the readers table below, were measured before #595 (item 1).

S's page p95 is one slow sample of five; its median is 19.8 ms. L's slowest full read took 10.07 s.
XL's API searches come from an earlier run, on a database where earlier tiers had been built and
removed. On a fresh database Postgres needs 0.6 and 0.8 s for the common word and the pair (below).

**Parallel full reads** (`deno task load group-reads <tier>`): each reader reads the whole group
again as soon as its last read ends. The first number is the p95 of the requests, the second the
p95 of a whole full read ("none" when none finished within the 30-second step). CPU is the mean in
percent of one core. Only L's step of 32 readers had errors (0.23 %).

| Readers      | S                | M                | L                | XL               |
| ------------ | ---------------- | ---------------- | ---------------- | ---------------- |
| 1            | 36.9 ms / 117 ms | 26.6 ms / 485 ms | 83.4 ms / 10.7 s | 792 ms / none    |
| 2            | 51.6 ms / 137 ms | 35.0 ms / 562 ms | 170 ms / 16.3 s  | 1,864 ms / none  |
| 4            | 92.7 ms / 217 ms | 60.7 ms / 795 ms | 410 ms / none    | 3,707 ms / none  |
| 8            | 140 ms / 320 ms  | 94.9 ms / 1.3 s  | 972 ms / none    | 5,526 ms / none  |
| 16           | 218 ms / 532 ms  | 158 ms / 2.4 s   | 1,690 ms / none  | 12,710 ms / none |
| 32           | 391 ms / 1.0 s   | 287 ms / 4.9 s   | 3,006 ms / none  | 21,236 ms / none |
| Postgres CPU | 23–49 %          | 33–93 %          | 171–199 %        | 197–200 %        |
| API CPU      | 45–97 %          | 44–98 %          | 18–21 %          | 4–8 %            |

**Postgres's own time** (`--explain`), in milliseconds. XL's column is one run on a fresh database:
the times move with the cache, the plans do not. The two page-boundary rows were measured again
after #595 (each tier on a fresh Postgres 19 database, on a host with a load above its core count);
the three search rows were measured again after #2189 on 2026-12-20 (each tier built fresh on
Postgres 19.0 held to 2 CPUs and 2 GB, the second of two runs, on a 16-core host with a load average
of 40 to 64); the other rows are from the run above. Those three rows and the two search plans below
were taken while Postgres still cut the snippets and ranked by AND: today's plan reads the same
notes, without the outer `Subquery Scan on notes`.

| Query                                      | S   | M   | L   | XL   |
| ------------------------------------------ | --- | --- | --- | ---- |
| Changes pull: page boundary, first page    | 0.6 | 0.6 | 0.8 | 0.7  |
| Changes pull: page boundary, middle page   | 0.9 | 0.7 | 1.1 | 0.8  |
| Changes pull: the notes of one page        | 2.4 | 1.4 | 1.2 | 1.9  |
| Notes list, first page of 100              | 1.5 | 0.3 | 0.3 | 0.5  |
| Search "budget" (31 % of notes match)      | 2.7 | 19  | 9.3 | 12.9 |
| Search "budget invoice"                    | 1.6 | 12  | 91  | 21.3 |
| Search "zeppelin" (0.1 % match)            | 0.8 | 9.4 | 2.5 | 11.9 |
| Write: next change sequence, insert        | 1.0 | 0.7 | 0.7 | 1.9  |
| Activity, first page of 100                | 1.0 | 6.4 | 67  | 0.4  |
| Notifications, first page and unread count | 0.4 | 2.6 | 7.9 | 14   |

At XL the `notes` table holds 1.23 GB of rows and 361 MB of indexes. Removing the group and
vacuuming frees that space for new rows, but only `VACUUM FULL` gives it back to the disk.

On Postgres 19, which Seed runs, `REPACK (CONCURRENTLY) notes` gives it back while the app keeps
running. `VACUUM FULL` holds an `ACCESS EXCLUSIVE` lock on the table for the whole rewrite, so
nobody can read or write notes. `REPACK (CONCURRENTLY)` does the bulk of its work under a
`SHARE UPDATE EXCLUSIVE` lock, which reads and writes do not wait for, and takes the
`ACCESS EXCLUSIVE` lock only to swap in the new files. It needs free disk for a copy of the table
and its indexes (about 1.6 GB at XL), and it is not MVCC-safe: a transaction whose snapshot is older
than the repack sees the table empty after it commits. It fails on a table without a primary key,
an unlogged or partitioned table and a system catalog, may fail when other transactions run DDL on
the table meanwhile, and cannot run inside a transaction block
([every limit](https://www.postgresql.org/docs/19/sql-repack.html)). Run it from the server:

```sh
deno task compose exec db psql -d <db> -c 'REPACK (CONCURRENTLY, VERBOSE) notes'
```

<details>
<summary>The changes pull's page boundary at XL, middle page (0.8 ms)</summary>

```text
Limit  (actual time=0.738..0.740 rows=1.00 loops=1)
  ->  Merge Append  (actual time=0.289..0.733 rows=501.00 loops=1)
        Sort Key: notes.change_sequence
        ->  Limit  (actual time=0.041..0.471 rows=501.00 loops=1)
              ->  Index Scan using idx_notes_group_change_sequence on notes  (actual time=0.041..0.460 rows=501.00 loops=1)
                    Index Cond: ((group_id = '019a3a40-…-000000000004'::uuid) AND (change_sequence > '500050'::bigint))
        ->  Limit  (rows=0.00)
              ->  Index Only Scan using idx_tags_group_change_sequence on tags  (rows=0.00)
        ->  Limit  (rows=1.00)
              ->  Index Only Scan using idx_group_change_tombstones_group_sequence on group_change_tombstones  (rows=1.00)
Execution Time: 0.822 ms
```

Each part stops at 501 rows, so the index reads 501 notes to find the 501st, not 500,000. At L's
first page the plan is the same shape (0.8 ms); before, it read all 100,000 notes through the
search index (143 ms). Today's plan has one more step, a `WindowAgg` over the `Merge Append`, which
counts the changes and their text.

</details>

<details>
<summary>Search "budget" at L (9.3 ms)</summary>

```text
Subquery Scan on notes  (actual time=8.419..8.930 rows=20.00 loops=1)
  ->  Limit  (actual time=8.347..8.353 rows=20.00 loops=1)
        ->  Sort  (actual time=8.347..8.351 rows=20.00 loops=1)
              Sort Method: top-N heapsort  Memory: 70kB
              ->  Subquery Scan on candidates  (actual time=7.124..7.971 rows=2000.00 loops=1)
                    ->  Limit  (actual time=7.120..7.190 rows=2000.00 loops=1)
                          ->  Sort  (actual time=7.120..7.154 rows=2000.00 loops=1)
                                Sort Method: quicksort  Memory: 3584kB
                                ->  Nested Loop  (actual time=0.056..4.753 rows=2000.00 loops=1)
                                      ->  Limit  (actual time=0.016..4.290 rows=2000.00 loops=1)
                                            ->  Index Scan using idx_notes_group_updated_id_active on notes notes_1  (actual time=0.016..4.224 rows=2000.00 loops=1)
                                                  Rows Removed by Filter: 4379
Execution Time: 9.329 ms
```

The search walks the group's notes newest first and stops at the 2,000th match, after 6,379
notes; it ranks those 2,000 and keeps 20. "budget invoice" at L (91 ms) is the slowest search
left: its 10,986 matches are read by a sequential scan, then the newest 2,000 are kept.

</details>

<details>
<summary>Search "budget" at XL (12.9 ms)</summary>

```text
Subquery Scan on notes  (actual time=11.511..12.340 rows=20.00 loops=1)
  ->  Limit  (actual time=11.408..11.417 rows=20.00 loops=1)
        ->  Sort  (actual time=11.406..11.413 rows=20.00 loops=1)
              Sort Method: top-N heapsort  Memory: 80kB
              ->  Subquery Scan on candidates  (actual time=9.255..10.672 rows=2000.00 loops=1)
                    ->  Limit  (actual time=9.249..9.498 rows=2000.00 loops=1)
                          ->  Sort  (actual time=9.249..9.388 rows=2000.00 loops=1)
                                Sort Method: quicksort  Memory: 3631kB
                                ->  Nested Loop  (actual time=0.086..6.465 rows=2000.00 loops=1)
                                      ->  Limit  (actual time=0.025..6.221 rows=2000.00 loops=1)
                                            ->  Index Scan using idx_notes_group_updated_id_active on notes notes_1  (actual time=0.024..6.135 rows=2000.00 loops=1)
                                                  Rows Removed by Filter: 4486
Execution Time: 12.864 ms
```

The same plan as at L, and the same cost: the search reads 6,486 notes to find 2,000 of the
309,000 matches, whatever the size of the group. "budget invoice" does the same in 21.3 ms
(18,050 notes read).
"zeppelin" uses the new index (`idx_notes_group_search_vector_active`), finds its 1,000 notes in
11.9 ms and ranks all of them.

</details>

## On devices

Tier M (9,984 notes), 2026-10-31, production build. The PC is a 16-core developer machine in
headless Chromium 143. The low-end phone is the same Chromium at 390 × 844 with touch and the CPU
slowed 6 times.

| Measure (budget)              | PC         | Emulated low-end phone |
| ----------------------------- | ---------- | ---------------------- |
| Download (10 s on 4G)         | 0.64 s     | 1.48 s                 |
| Save to this device           | 3.1 s      | 2.9 s                  |
| Start offline (1 s)           | 0.35 s     | 0.69 s                 |
| First notes (1 s)             | **5.3 s**  | **41.5 s**             |
| Scroll (5% of frames dropped) | **95.1%**  | **99.8%**              |
| Search (100 ms)               | **138 ms** | **680 ms**             |
| Filter (100 ms)               | 1.3 ms     | 6.1 ms                 |
| Memory used by the page       | 679 MB     | 822 MB                 |
| Storage used on this device   | 17.9 MB    | 26.3 MB                |

Bold is over budget. These numbers predate the windowed list: the notes list then drew every note
at once, so the first notes, scrolling and search broke first on every device.

### Windowed list, 2026-12-27

The production build now draws only the rows in view. We ran the benchmark three times on the
same tier M group (9,984 notes) in headless Chromium 143. The two desktop runs used 1440 × 900.
The third run emulated a phone at 390 × 844 with touch and a 6× CPU slowdown.

| Measure (budget)            | Desktop 1 | Desktop 2 | Emulated phone |
| --------------------------- | --------- | --------- | -------------- |
| First notes (1 s)           | 81 ms     | 74 ms     | 595 ms         |
| Steady scroll (under 5%)    | **10.4%** | **19.3%** | **93.9%**      |
| Full sweep (stress test)    | 54.1%     | 65.8%     | 95.4%          |
| Search (100 ms)             | 5.2 ms    | 23.2 ms   | 42 ms          |
| Filter (100 ms)             | 1.7 ms    | 6.9 ms    | 29.9 ms        |
| Host load (one-minute mean) | 44.3      | 58.5      | 58.5           |

Both scroll rows show the percentage of frames dropped over two seconds. Steady scrolling moves
at up to 3,000 px/s: a shorter list takes the same two seconds. The full sweep crosses the entire
list in that time, so it gets faster as the list grows. Only the steady run counts toward the
scroll budget.

All three steady runs missed the budget on a busy host (16 logical CPUs). The runs below show that
on a desktop the host caused it, not the list. The emulated phone has not been repeated.

### Browser at CPU priority, 2026-12-30

We measured the same tier M group again on the production build, in headless Chromium 143 at
1440 × 900. The host was still busy, so in five of the seven runs the browser's processes had
real-time CPU priority (`chrt --rr 1`) and did not wait behind the other work. The other two runs
had normal priority, for comparison.

| Measure (budget)            | Priority, 5 runs | Normal, 2 runs     |
| --------------------------- | ---------------- | ------------------ |
| First notes (1 s)           | 56–73 ms         | 73 ms, 193 ms      |
| Steady scroll (under 5%)    | 0–0.8%           | **19%**, **54.1%** |
| Full sweep (stress test)    | 48.4–51.6%       | 58.9%, 72.5%       |
| Search (100 ms)             | 3.8–5.9 ms       | 4.7 ms, 7.4 ms     |
| Filter (100 ms)             | 2–5.8 ms         | 3 ms, 1.9 ms       |
| Host load (one-minute mean) | 29.7–84          | 34.8, 45.7         |

On a desktop, the first notes, steady scrolling and search meet their budgets at 9,984 notes when
the browser gets the CPU time it asks for. A computer busy with other work still drops frames. We
have yet to repeat the emulated phone this way, or to test real phones, tablets and laptops.

## Next

- [Run the load tests](load-tests.md)
- [Capacity](capacity.md)
