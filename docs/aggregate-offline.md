# Make an aggregate work offline

This page makes an aggregate readable, or writable, with no network. It extends step 7 of
[the aggregate reference](aggregates.md#7-spa-wiring-appsspasrc).

You need:

- An aggregate with a working store ([Add your first feature](first-feature.md)).
- The level it needs. [ADR 003](decisions/003-swappable-transport-and-local-data.md), section 4,
  sets the levels, and [offline-data.md](offline-data.md#the-three-levels) lists where every list
  stands.

## Level 1: online only

Write the store and nothing else. With no network, its read fails and the screen shows the error.

## Level 2: offline-readable

The default for a list. The device keeps the last answer and shows it when the server cannot be
reached. `apps/spa/src/state/members.ts` is the example.

1. Add the list's key to `READ_KEYS` in `state/read-keys.ts`. The key names everything the answer
   depends on: the group, and the cursor when the list is paged.
2. Give the store's factory a `device: LocalReads = noLocalReads` parameter. Pass `localReads` from
   `modules.ts` where the page builds the store.
3. Read through the copy: `device.through(key, read, early)`.
4. Add the list to `CASES` in `state/device-copies.test.ts`.

`read` must throw for a refusal, so only an unreachable server is answered by the copy. Wrap a
result object's failure in `ReadRefused`. `early` paints the copy while the screen has nothing to
show. It returns `false` when it painted nothing, and takes the copy back when called with
`undefined`.

The one `CASES` entry tests five promises of a level 2 list:

- The copy answers an unreachable server.
- Every answer from the server replaces the copy.
- The copy never hides a refusal.
- Nothing is kept while the module is off.
- The copy shows before the server has answered.

**A list that can mislead when old**, such as one that lists access, also says it is a saved copy.
The store exposes `savedAt` (`fresh ? null : savedAt`). The screen renders `SavedCopyNotice` from
`@spy4x/preact-system` always, with a title that names the list. `libs/ui/tokens/api-tokens.tsx` is
the example.

## Level 3: offline-writable

Only for an aggregate a person must change with no network. It costs a conflict screen.

1. Write `offline/<kind>-collection.ts`. Call `aggregateCollection` from
   `offline/aggregate-collection.ts` with the aggregate's command prefix, the fields a create and an
   update send, its error codes (`classifyByCode`) or its own `classify`, the wording of its
   failures, the row a queued create shows as and how an edit applies. `dependencies` names the
   parent collections a row waits for. The helper sets everything else (the cache, the item id, the
   group scope, the calls).
2. Give it a cache: `AggregateCache<Item>` from `offline/aggregate-cache.ts`, with its own read in
   `device-copy.ts` and `createMemoryCache` for the tests. A kind that needs more extends the
   interface. The optional `readOne` answers one row without reading the group; leave it out when a
   row depends on the whole group, as a tag's count of notes does.
3. Add it to the `collections` list in `offline/index.ts`.
4. Wrap the store's dependencies with `aggregateOps`, as `offlineNotes` and `offlineTags` do: it
   submits a create, an update and a delete and answers with the row as the person sees it. The
   kind's own methods stay in its file.
5. Test it as `offline/tags-collection.test.ts` does.

The queue, the keys, the lock and the conflict rules come from `@spy4x/realtime/collections`; do
not write them again. The device copy is a view over the changes copy (`offline/device-copy.ts`).
Its `clear` ends the database, so a write in flight at sign-out cannot put the data back.

## Take part in the changes pull

A level 3 aggregate is read by the changes pull: a device asks only for what changed since its
cursor ([offline-data.md](offline-data.md#notes-and-tags-the-changes-pull)). Notes and tags take
part; copy them.

1. **Server.** Write a `ChangesAggregate` beside the repository, as
   `libs/server/notes/note-changes.ts` does. It has a `kind` and two queries. `sequences` reads the
   live rows' `change_sequence` after the cursor, as `sequence`, and the size of their long texts,
   as `bytes`, which ends a page at 1 MiB. Rows without long texts select `0 AS bytes`, as
   `tag-changes.ts` does. A product that wrote its `sequences` before `bytes` existed adds the
   column when it takes this change; without it every pull fails. `rows` reads the rows in
   `(after, through]`, in the list's shape. Add it to `CHANGES_AGGREGATES` in
   `apps/api/services/db-base.ts`. A write of many rows with long texts gives each
   `LARGE_ROWS_PER_SEQUENCE` of them the next sequence, then calls `passRowSequences`, as
   `insertNoteRows` does.
2. **Tombstones.** A write that makes a row leave the group, such as a delete or a move away, calls
   `recordTombstones` (`libs/server/groups/group-changes.ts`) in its own transaction. A write that
   moves every row at once calls `forgetChangesBefore` instead. A deleted row's content never
   reaches a device.
3. **SPA.** Add the kind to `ChangesRows` and `CHANGES_KINDS` in `offline/device-copy.ts`, with an
   arktype schema of its row and a view over the copy. The collection's list read calls
   `pullOrKeep`, then reads the view.
4. **Tests.** Add a case to `tests/integration/group-changes.integration.test.ts` for its rows and
   tombstones, and one to `offline/device-copies.test.ts` for the view.

## Next

- [Offline](offline.md): the whole local data layer, and how to remove it.
- [Link two aggregates](aggregate-relations.md)
