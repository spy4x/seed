# The aggregate reference

Every file a new aggregate needs, in the order to write them, with notes as the worked example.
Copy the notes files, rename them, and change the fields and rules. Do not invent a second shape.

You need:

- [Add your first feature](first-feature.md) read once. It walks the same steps, in short.

An **aggregate** is one kind of thing a product keeps: a note, an invoice, a task. A note belongs to
one group. Every member reads notes; an editor or above writes them.

## The rules every aggregate follows

- **It lives inside a group**, the only tenancy boundary. Every row carries a `group_id`.
- **Authorization is in the handlers.** The transports only parse and dispatch, so both answer
  alike.
- **Every write reads the role again** in its own transaction, with `lockActorRole`
  (`libs/server/groups/group-change-log.ts`). A write that races a removal is then refused.
- **Every write moves the group's change sequence** and writes an outbox row, in the same
  transaction. That row becomes a hint on every member's socket: live updates need nothing else.
  One exception: deleting an account, a guest's included, that empties authors moves the sequence
  with no outbox row.
- **Every command carries an idempotency key**, and every update and delete names the version it
  saw. A stale version gets a conflict with the current version.
- **Screens are pure: props in, callbacks out** ("Three layers of UI" in `AGENTS.md`).
- **Something new stored about a person updates the privacy page**
  (`apps/mpa/routes/[[lang]]/privacy.tsx`) in the same pull request.

## The files, in order

### 1. Domain: `libs/domain/notes/`

| File           | What it holds                                                                                                                                                                                                                                |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `+lib.ts`      | The `Note` shape, request schemas, commands, queries, event kinds, the authorization rule and the `NoteRepository` port                                                                                                                      |
| `errors.ts`    | `NoteError` and its codes. A module beside `+lib.ts` imports a value from the module that defines it, never from `+lib.ts`: the Vite dev server would load `+lib.ts` twice and `instanceof` would fail (`tests/no-lib-back-imports.test.ts`) |
| `+lib.test.ts` | Tests of the schemas and the authorization rule                                                                                                                                                                                              |

The request schemas are arktype. Their field names are also the form's field names and the socket
payloads'. The authorization rule is two functions, `assertCanReadNotes(role)` and
`assertCanWriteNotes(role)`. A person who is not a member gets `GROUP_NOT_FOUND`, never
"forbidden", so a stranger cannot learn that a group exists.

Its `deno.json` makes it a workspace member. Add it to `workspace` in the root `deno.jsonc`, with
an `@domain/notes` alias, or its tests never run. The file holds `exports` at most and no `tasks`:
tests and type checks run from the root (`deno task check`). Add it to the `COPY` lines of
`Dockerfile.base`.

### 2. Database: `libs/server/db/`

Copy `CREATE TABLE notes` and its indexes from `schema.sql` into a new file in `migrations/`.
Adapt them for the new aggregate and append the same table and indexes to `schema.sql`.

The table has `group_id`, the fields and `version`. It also has `change_sequence` (the group's
sequence at the row's last write), the author, the last editor and `deleted_at`. Compose applies
migrations on every start.

Keep `created_by_user_id` and `updated_by_user_id` nullable with `ON DELETE SET NULL`. When a
person deletes their account, rows in surviving groups keep their content and lose only the
references to that person.

**Add your table to the list** in `libs/server/auth/authored-tables.ts`. Without it, the nightly
clean-up deletes a week-old guest whose only rows are in your table, and neither a guest's move nor
a deleted account moves the table's sequences. A row of the list names:

- `table` and `authorColumns`, the columns naming a user. The rows name their group in `group_id`.
- `hasChangeSequence`: whether a change of author also moves `change_sequence` on.
- `keepsGuest`: `true` if a row keeps a guest from the early clean-up, `false` if it never does, or
  the SQL condition of the rows that do not count, such as starter content the product wrote in the
  guest's name.
- `deletedWithUser: true` when the author column is `ON DELETE CASCADE`: a deleted account then
  leaves the row to the foreign key, and a guest's move still gives it to the account.

`tests/integration/authored-tables.integration.test.ts` checks the migrated schema, even for empty
tables. Register every table with `group_id` and every user column on a table that references a
group. For a table without authored content, add its reason to `NOT_AUTHORED` in that test.
Separately, a foreign key to `users` or `auth_users` must allow account deletion, even outside a
group. Use nullable `ON DELETE SET NULL` or `ON DELETE CASCADE`. The test excepts only the specific
restrictive keys that `hardDeleteAccount` handles before deleting the user.

**Naming a migration.**

1. Take the newest file name in `libs/server/db/migrations/` on `main`. In a product, use the
   product's `main` and count both Seed and product migrations together.
2. Go one step past it: the same date with the next number, or the next date with `0001`. The date
   is a counter, not the calendar, so never use today's date.
3. Name the file `YYYY_MM_DD_NNNN_words_in_snake_case.sql`. A statement that cannot run in a
   transaction ends in `.no_transaction.sql`.

The runner sorts by full file name. If two migrations on `main` share a date and number but
have different descriptive suffixes, those suffixes determine their order. Each migration
has its own history row. Check that an empty database can apply both in that order and that
a database with either one already applied can run the other and reach the same result.

`tests/migration-names.test.ts` compares your files with `origin/main`, so run
`git fetch origin main` first. When another pull request merges a migration first, rename yours
past it with all the commands the test prints, in order. The same rule applies when
[taking Seed's changes](products.md#migrations). Never rename one on `main`: databases know it
by its name.

A development database that already ran the old name stops the next migration run with
`MigrationRenamedError`, as long as the file's body is unchanged. Either recreate the database
([`deno task db:reset`](local-stack.md#reset-the-database)), or give its history row the new name.
The table records names without `.sql` or `.no_transaction.sql`:

```sql
UPDATE migrations SET name = '<new>' WHERE name = '<old>';
```

The runner then skips the file: it matches a row by name and checksum, and checks no order. If you
also changed the body, the runner raises no rename error and runs the file as a new migration, so
recreate the database.

Two pull requests can still merge out of order, when the second one's CI ran before the first one
merged. The push check on `main` then fails and prints a rename: do not run it, because the file is
on `main` now. The check compares only the last commit, so the next commit on `main` passes. First
read both files. When neither uses what the other creates or changes, the order does no harm. When
the earlier name needs the later one, an empty database cannot be built, and that needs a repair
before anything else merges.

### 3. Repository: `libs/server/notes/`

| File                          | What it holds                                                                          |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `postgres-note-repository.ts` | Reads and writes. Each write calls `recordGroupChange`. It checks no role              |
| `note-list-cursor.ts`         | The signed paging cursor, built by `createListCursor`, bound to the user and the group |
| `deno.json`                   | Workspace member: register it and add an `@server/notes/` alias                        |

`recordGroupChange` (`libs/server/groups/group-change-log.ts`) moves the sequence and writes the
outbox row. The version check is the `WHERE version = ${expected}` of the `UPDATE`. A create retried
with the same id and content returns the first note. Expose the repository on `AppDbBase`
(`apps/api/services/db-base.ts`) as a getter built per access: a cached one escapes the transaction.

### 4. Handlers: `apps/api/features/notes/handlers.ts` and `apps/api/cqrs/`

| File                         | What it holds                                                                |
| ---------------------------- | ---------------------------------------------------------------------------- |
| `features/notes/handlers.ts` | One factory per command and query: read the role, check, call the repository |
| `cqrs/note-dependencies.ts`  | Wires the handlers to `db.note` and to the membership read                   |
| `cqrs/+init.ts`              | Registers every handler on its bus, calling its factory inline               |

The session gate and the idempotency middleware need nothing from you: a command with an
`idempotencyKey` runs once per user and key.

### 5. Transports: operations listed once, reached over the socket and the call route

| File                                    | What it holds                                                                                        |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `apps/api/features/notes/operations.ts` | Every operation by name: parse the payload, dispatch                                                 |
| `apps/api/features/notes/list.ts`       | One page of the list, with its cursor. Both transports call it                                       |
| `apps/api/features/notes/errors.ts`     | REST error codes and statuses ([API errors](api-errors.md))                                          |
| `apps/api/features/notes/routes.ts`     | The `FeatureRoute`: mount path, optional switch and Hono router                                      |
| `apps/api/routes/notes.ts`              | The REST reads under `/api/groups/:groupId/notes`                                                    |
| `apps/api/services/list-cursors.ts`     | The lists' paging cursors, keyed from the cookie secret; a new list adds its own here                |
| `apps/api/features/notes/switch.ts`     | The notes' operations behind the `NOTES` switch. Optional: only for a feature a product can turn off |
| `libs/server/notes/setup.ts`            | `readNotesSetup`: reads the `NOTES` switch. Needed only with a switch                                |
| `apps/api/features/notes/mcp-tools.ts`  | The notes' MCP tools for the token API. Only for an aggregate agents reach over MCP                  |
| `apps/api/features/notes/widgets.ts`    | The notes' overview widget operations. Only for an aggregate with overview widgets                   |

The notes operations are:

- Commands that write a note: `note.create`, `note.update` and `note.delete`.
- Commands that bring a note back or move it: `note.restore` and `note.move`.
- Queries that read: `note.list` and `note.get`.
- Queries that find: `note.locate` and `note.search`.

`note.locate` finds a note's group by the note's id alone, and answers only a member.

The socket (`/api/ws`) and `POST /api/call/<name>` serve the one list through one dispatcher. The
call route takes the payload as the JSON body and the key in the `Idempotency-Key` header. So a new
aggregate writes only a list route (`GET`). Every route under `/api` refuses a request whose page
names another user.

Wire it up:

1. Export a `FeatureRoute` from `apps/api/features/<name>/routes.ts`. Copy
   `apps/api/features/tags/routes.ts` for a plain list route, or `apps/api/features/notes/routes.ts`
   when it builds a cursor from `cursorSecret` or uses a switch. Add it to `FEATURE_ROUTES` in
   `apps/api/features/feature-routes.ts`. `apps/api/index.ts` mounts that list before `/groups`, so
   a new aggregate does not edit `apps/api/index.ts`.
2. In the aggregate's `operations.ts`, export a function that takes the buses, copying
   `tagOperationsOnBuses` in `apps/api/features/tags/operations.ts`. Spread its result into
   `operations` in `apps/api/services/realtimeHub.ts`. The hub holds no per-operation line, so a
   later command or query of the aggregate leaves the hub alone.
3. Map its domain error in `toRequestError` (`apps/api/services/realtime.ts`). The client then gets
   `forbidden`, `not_found` or `conflict`, with the domain code and the current version.

The worker needs no change: a note's outbox row names its group.

### 6. Screens: `libs/ui/`

| File                           | What it holds                                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `shell/progressive.tsx`        | `NOTE_PATHS`: `/notes`, `/notes/new` and `/notes/:id`                                                |
| `notes/notes-screen.tsx`       | The list page, `NotesScreen`. It only reads and links                                                |
| `notes/notes-list.tsx`         | `NotesList`: the list's rows, only those in view in the page                                         |
| `notes/note-editor-screen.tsx` | The editor page, `NoteEditorScreen`, for a new note and a saved one                                  |
| `notes/notes.test.tsx`         | Drives both screens in a browser DOM: typing, submitting, the dialogs                                |
| `shell/frame.tsx`              | The rail entry, with its label key in `i18n/app/shell/en.ts` ([Translating](../i18n/TRANSLATING.md)) |

An aggregate has a **list page** and an **editor page**. The list's "New note" and each title are
links; a viewer gets no "New note". Everything that writes is on the editor page, which shows Save
and Discard only while a field differs. A viewer sees the note as text. The paths carry no group id:
the SPA acts on the person's selected group.

"Delete" in the page's menu asks first, with `ConfirmDialog`. A record that is never edited, such as
an API token, gets a create-only page (`api-token-new-screen.tsx`). It shows the secret once, and
keeps it out of the address, the history and the device cache.

### 7. SPA wiring: `apps/spa/src/`

| File                          | What it holds                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| `state/notes.ts`              | The store: reads with `apiAsUser`, writes with `callCommand`, shows conflicts        |
| `state/note-edit.ts`          | What the store keeps of an open note: the typed text and its start                   |
| `state/notes.test.ts`         | The store against fake calls                                                         |
| `views/NotesView.tsx`         | Passes the store and the role to `NotesScreen`                                       |
| `views/NoteEditorView.tsx`    | Passes the store and the role to `NoteEditorScreen`                                  |
| `views/spa-paths.ts`          | The route table. Every row says whether a signed-out person may open it              |
| `app.tsx`                     | What each route draws (`PAGES`)                                                      |
| `app-session.ts`              | Which stores reset on a session change and read again on a hint                      |
| `modules.ts`                  | The only file that imports the socket module and the offline layer                   |
| `offline/notes-collection.ts` | Only for an offline-writable aggregate: its own parts over `aggregate-collection.ts` |

`callCommand` adds the idempotency key and picks the socket or the call route. The type check fails
for a route with no page. The store never moves the group's cursor on its own writes.
A store's `refresh()` rejects when its read failed, so the pull reads the list again.

#### Choosing the offline level

Decide the level before you write the store: 1 online only, 2 offline-readable (the default for a
list) or 3 offline-writable. [Make an aggregate work offline](aggregate-offline.md) has the steps.

### 8. Tests

| File                                                   | What it proves                                                                           |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `apps/api/features/notes/transports.test.ts`           | Every scenario through the socket and the call route                                     |
| `apps/api/features/notes/operations.test.ts`           | Parsing and dispatch of the operations                                                   |
| `apps/api/features/operation-buses.test.ts`            | Each operation reaches its own bus: add the aggregate's function and a row per operation |
| `apps/api/routes/notes.test.ts`, `routes/call.test.ts` | Parsing and dispatch of the REST reads and the call route                                |
| `tests/integration/notes.integration.test.ts`          | Postgres: one sequence step and outbox row per write, conflicts, paging                  |
| `e2e/notes.e2e.ts`                                     | Two members: one edits, the other's tab follows without a reload                         |

A second member is seeded, not invited: an e2e spec calls `POST /api/test/add-member`
(`apps/api/routes/dev.ts`). Teach `POST /api/test/cleanup-user` to delete the new table's rows.

### 9. The admin counterpart

Give the aggregate its operator view: one folder in `apps/admin/src/modules/` and one file in
`apps/api/routes/admin/`. [Admin modules](admin-modules.md) has the steps.

## Add a field to an existing aggregate

A new column on notes, such as a colour, touches these files, in this order. To list the files an
existing field touches, run `git grep -c -w tagIds`; the group time zone (#785) is a recent
example of a whole field change.

1. **Migration.** A new file in `libs/server/db/migrations/` ("Naming a migration" above), and the
   same column in `libs/server/db/schema.sql`.
2. **Domain.** The field on `Note` and in the two payload schemas, all in
   `libs/domain/notes/+lib.ts`. The schemas are `noteCreatePayloadSchema` and
   `noteUpdatePayloadSchema`.
3. **Repository.** The reads and writes in `libs/server/notes/postgres-note-repository.ts`, and
   the in-memory twin the API tests use, `apps/api/_testing/memory-notes.ts`.
4. **Handlers.** The command's fields in `apps/api/features/notes/handlers.ts`. The token API
   resource (`apps/api/features/notes/token-resource.ts`) only when it should show the field.
5. **Export, import and move.** `libs/server/notes/note-portable.ts`,
   `libs/domain/groups/export-import.ts` and the person's data export,
   `libs/server/jobs/data-export-sections.ts`.
6. **SPA.** The store (`apps/spa/src/state/notes.ts`) and the device's copy and queue.
   They are in `apps/spa/src/offline/notes-collection.ts`, `notes-cache.ts` and `device-copy.ts`,
   over the shared `aggregate-collection.ts` and `aggregate-cache.ts`.
   Register writable collections in `writableCollections` in `offline/index.ts`, parents first.
   Use a database name under `offline:user:<id>:`. Sign-out reads these definitions to protect
   discarded writes until the browser deletes their queues.
7. **Screens and words.** `libs/ui/notes/note-editor-screen.tsx` and
   `libs/ui/notes/notes-screen.tsx`; each new message in `i18n/app/<feature>/en.ts`
   ([i18n/TRANSLATING.md](../i18n/TRANSLATING.md), "The loop").
8. **Admin and demo.** The admin counterpart when the aggregate has one, and the demo's sample data
   (`apps/worker/demo/seed.ts`, `fake-data.ts`; [the demo](demo.md#when-the-database-changes)).
9. **Tests.** The tests next to each file above, `tests/integration/notes.integration.test.ts` for
   the column, and the privacy page when the field is something new about a person ("The rules
   every aggregate follows").

## More for an aggregate

| Section                                      | Page                                                                                |
| -------------------------------------------- | ----------------------------------------------------------------------------------- |
| Choosing the offline level, the changes pull | [Make an aggregate work offline](aggregate-offline.md)                              |
| Relations between aggregates                 | [Link two aggregates](aggregate-relations.md)                                       |
| Delete, restore and purge                    | [Delete, move and export](aggregate-lifecycle.md#delete-restore-and-purge)          |
| Making an aggregate movable, "move all data" | [Delete, move and export](aggregate-lifecycle.md#make-it-movable)                   |
| Making an aggregate exportable               | [Delete, move and export](aggregate-lifecycle.md#make-it-exportable)                |
| The person's data export                     | [Delete, move and export](aggregate-lifecycle.md#put-it-in-the-persons-data-export) |
| Settings, widgets, inbox, first run, demo    | [Connect a feature to the app](aggregate-extras.md)                                 |

## Next

- [Add your first feature](first-feature.md)
- [Make an aggregate work offline](aggregate-offline.md)
