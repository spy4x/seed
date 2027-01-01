# Imports

A person brings records into a group from a file: notes from a CSV today, bank transactions in a
product tomorrow. They upload the file, a job reads it, they match its columns to the record's
fields and check every row, then save. The valid rows are saved as one batch, and one undo removes
the whole batch.

The flow is the same for every kind of file. A kind says only which files it takes, the fields a
row maps to, and how a row is read, checked, written and removed. A product adds a kind without
touching the flow's files.

## The screens

The SPA's two pages name no kind, so a product's kind reuses them:

- `/imports/new?kind=notes` picks the file, refusing a wrong type or a file past the kind's size
  before the upload, and lists the person's recent imports of that kind in the selected group.
- `/imports/:importId` follows the import through its steps. While it is ready, the person matches
  columns to fields; every change checks all the rows again 400 ms later. One check runs at a time:
  a change while one runs waits for its answer, drops it and checks again with the latest mapping.
  Problems show on the 20 preview rows, and the refused rows further down are listed by line,
  counted as a spreadsheet counts them (the header is line 1). The save button names the count of
  rows a save writes. A ready import, and one that asks the person for something, offers "Cancel
  import" behind a confirmation: it deletes the import with its file and returns to the kind's
  picker. A saved import offers the kind's list and an undo behind a confirmation. After a reload
  the page shows the mapping, choices and kept rows of the last save asked for, from the import's
  `preview`.

What both pages say when the group's plan has no room is under "Plan limits" below.

A kind's `ImportKindView` may add two parts. The notes kind adds neither, yet its server review
shows the "Check the rows" section below, with no choice fields:

- **`options`** draws the kind's own form above the picker, such as the account a statement
  belongs to: `initial`, `render({ value, onChange, disabled })` and `ready(value)`. A file chosen
  before `ready` holds is not uploaded: the picker shows "Fill in the fields above first." and
  focus moves to the form's first control. Once it holds, the upload sends the value as `options`.
  A link from `IMPORT_PATHS.new(kind, { accountId })` opens the picker with those values filled
  in: each key of `initial` the link names takes the link's text, and other keys are ignored
  (`withLinkedOptions`). An option cannot be named `kind`. The link only fills the form; the
  upload's `readOptions` still checks every value.
- **`review`** draws the choice fields. When a check answers `reviews`, a "Check the rows" section
  under the mapper says how many rows a save writes and skips, filters them (All, To import,
  Skipped, by the review's skip) and lists them 50 at a time; "Show 50 more" moves focus to the
  first row it adds. Each row shows its line, its mapped values, and "Will be imported" or the
  review's reason. An overridable skip has an "Import anyway" checkbox that adds the row to
  `keep`. Each row the save writes gets `review.choice(field, { row, value, suggestion, onChange,
  disabled, id, label })` per choice field, or the suggestion as text without one; a cell with
  neither, a skipped row's choice cell and an empty value say "Empty". The column mapper offers no
  choice field, since a choice is set per row here, not read from a column. The store sends
  only the choices that differ from the suggestion, with `keep`, and forgets both when another
  import opens. The save button counts the valid rows less the skipped ones plus the kept ones.
  Below `sm` each row is a card with its controls at full width. While the review shows, the
  page takes `AppFrame`'s wide column, and the table scrolls sideways when its columns still do not
  fit. From `sm`, a column whose shown values are short and have no space, such as a date, stays
  on one line, and a choice control is at most 12 rem wide.

The notes menu's "Import notes…" and the palette's "Import notes" open the picker, for an editor
or above with the notes on. The screens are `libs/ui/imports/import-screen.tsx`, their words per
kind are `libs/ui/imports/import-kinds.ts`, and the state is `apps/spa/src/state/imports.ts`.

The admin app's Imports module (`/imports`) lists every group's imports by status: the group, the
kind, the uploader's id, the counts, how long the read and the save took, and why one failed or
which plan limit refused its save. A file waiting after a plan refusal appears under "Not imported
yet" until the person tries again. It still has status `READY`, but the Ready count excludes it.
The list never shows the file, its name, its cells, or the options and choices a person gave.

## The steps

| Status        | What happened                                                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `READING`     | Uploaded. The read job has not finished.                                                                                                  |
| `READY`       | Read: the header, the first 20 rows, the row count and a guessed mapping. Also after a save the plan refused: `refusal` says which limit. |
| `NEEDS_INPUT` | The kind's read asked the person for something. `input` says what; the file stays.                                                        |
| `FAILED`      | The file could not be read, or a save was refused for a reason other than the plan. `failure` says why.                                   |
| `COMMITTING`  | The person saved it. The commit job is writing the records.                                                                               |
| `COMMITTED`   | The records are written, as one batch. Rows left out are counted.                                                                         |
| `UNDONE`      | The batch was removed the way its kind removes records (notes go to the trash).                                                           |

The file's bytes are kept in `imports.file` only while they are needed. They are dropped, with the
preview's first 20 rows (`imports.sample`), when the import is saved or fails. Nightly cleanup
deletes unsaved imports and their files more than a day after upload, including those waiting in
`NEEDS_INPUT`. Once a save is accepted, cleanup counts that day from the save request instead, so an
import the plan refused stays a day from its last save. `keptUntil` in the API's answer is that
time, or `null` for an import with no file left. A `READY` or `NEEDS_INPUT` import the person
cancels is deleted at once, with its file; no job waits on either status, so none is left behind.
Saved and undone imports stay until their group or their uploader goes.

## Staging files in parts

A file of any size goes up in parts where the installation takes large files (`LARGE_IMPORTS`,
[Plans](billing-plans.md); by default on only with billing and the demo off) and its kind has a
`readStream`. Anywhere else these requests answer 413 `FILE_TOO_LARGE`, and the upload in one
request keeps its limits everywhere. The app does not send parts yet
([#3482](https://github.com/spy4x/seed/issues/3482)).

1. `POST /uploads` with the query of an upload and `{ byteSize }` checks the role, the plan, the
   file's ending and whether options are allowed, and answers `{ id, partBytes }`. A person has one
   unfinished upload: starting another drops the first.
2. `PUT /uploads/:uploadId/parts/:part` takes each part as `application/octet-stream`, numbered
   from 0. Only the last may be shorter than `partBytes`. Sending a part again replaces it.
3. `POST /uploads/:uploadId/complete`, with the same query, checks everything again and makes the
   import. A missing part is refused with 409 `IMPORT_UPLOAD_INCOMPLETE` and starts nothing. The
   import's id is the upload's, so completing again answers the same import.

`DELETE /uploads/:uploadId` drops an unfinished upload, and nightly cleanup drops one idle for more
than a day. Once complete, the file belongs to the import (`group_import_uploads.import_id`): nobody
can change it, and it goes when the import is saved, fails, is cancelled or is deleted. It counts
towards the group's waiting imports, but not towards their bytes.

The jobs and a check read the file one part at a time and hold at most one batch of rows
(`libs/server/imports/import-stream.ts`). The read keeps the file's widest row in
`imports.column_count`, so asking for a save reads no file. A check answers the review of the first
5,000 valid rows, or fewer when their text passes 4 million characters. The save job reviews and
writes batch by batch in one transaction, so a fault in the last batch still saves nothing.
`PostgresJobUploads` in `libs/server/imports/postgres-import-parts.ts` keeps the parts, in the
tables group restores use, without either seeing the other's files.

## The API

Under `/api/groups/:groupId/imports`, over HTTP only, because a file is an upload:

| Request                                                    | Answer                                                                                                                          |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `POST /?kind=notes&name=notes.csv&options=…`, file         | 201 with the import. The body is the file, at most 5 MiB.                                                                       |
| `POST /uploads?kind=…&name=…&options=…`, `{ byteSize }`    | 201 with `{ id, partBytes }`. Starts a file sent in parts ("Staging files in parts" above).                                     |
| `PUT /uploads/:uploadId/parts/:part`, bytes                | 204.                                                                                                                            |
| `POST /uploads/:uploadId/complete?kind=…&name=…&options=…` | 201 with the import, the same one when asked again.                                                                             |
| `DELETE /uploads/:uploadId`                                | 204. Drops an unfinished upload.                                                                                                |
| `GET /`                                                    | The person's own imports in the group, newest first, up to 50.                                                                  |
| `GET /:importId`                                           | One import, with its preview.                                                                                                   |
| `POST /:importId/check`, `{ mapping }`                     | Every refused row (up to 100, 10 errors each). Saves nothing. 429 `IMPORT_BUSY` while another check of the import runs.         |
| `POST /:importId/commit`, `{ mapping, choices?, keep? }`   | 202 with the import, without its preview. The commit job saves it. 429 `IMPORT_BUSY` while another save of the import reads it. |
| `POST /:importId/options`, `{ options }`                   | 202 with the import, reading again. Only from `NEEDS_INPUT`.                                                                    |
| `POST /:importId/undo`                                     | The import, undone, in the same request, without its preview.                                                                   |
| `DELETE /:importId`                                        | 204. Cancels a `READY` or `NEEDS_INPUT` import: deletes it and its file.                                                        |

A mapping is the field's key to the zero-based column: `{ "title": 0, "body": 1 }`. A field the
kind lacks, a column past the file and an unmapped required field are refused with 400 before
anything is queued. `options`, `choices` and `keep` are optional, and a check of a kind with a
review also answers `reviews`: see "Options, review and choices" below.

For a file stored whole, a check and a save of a read import read it and hold all its rows in memory, so the
API caps those reads (`readLimit` in `apps/api/features/imports/handlers.ts`): one check and one
save read per import at a time, and at most `IMPORT_READS_MAX` (4) file reads per API process. A
request past either cap is refused at once with 429 `IMPORT_BUSY` and `Retry-After: 1`, before the
file is read. A check and a save of the same import may run together.

An upload asks whether the person may add the kind's records to the group, then whether the group's
plan has room for one more, before it reads the file, so a refusal costs no memory. The API then
takes one upload at a time from a person and four per API process, counted together with a group's
file and the admin panel's blog images and catalog photos (`apps/api/middlewares/open-uploads.ts`).
One more is refused at once with 429 `rate_limited` and `Retry-After: 1`. Each person's uploads may
stay open for at most 15 minutes per API process in a sliding one-hour window across those routes;
past that cap, the API refuses the next upload with 429 `rate_limited` and `Retry-After` in seconds
until budget frees up. A file has three minutes to arrive; its place is free again when the request
ends, however it ends.

A group may hold at most `IMPORT_PENDING_MAX` (5) imports that still keep their file, and
`IMPORT_PENDING_BYTES_MAX` (20 MiB) of those files. An upload past either is refused with 409
`UPLOADS_PENDING` before its file is stored; saving, failing or cancelling an import frees its room.

Every step records a change on the group's change log (`import.created`, `import.read`,
`import.needs-input`, `import.rereading`, `import.failed`, `import.committing`,
`import.refused`, `import.committed`, `import.undone`, `import.cancelled`). Each member's socket
gets the hint; the import's screen then reads the import again with `GET /:importId`. Imports are
not part of the changes pull, because it would show them to every member.

Errors keep the API's one shape (`docs/api-errors.md`) and reuse reasons the apps already have
words for: `GROUP_NOT_FOUND` and `ITEM_NOT_FOUND` (404), `INVALID_REQUEST` (400, also an unknown
kind), `IMPORT_REFUSED` (422, a file that cannot be read), `FILE_TOO_LARGE` (413),
`VERSION_CONFLICT` (409, a step the import's status does not allow), `UPLOADS_PENDING` (409, the
group's cap on waiting imports), `UPLOAD_NOT_FOUND` (404) and `IMPORT_UPLOAD_INCOMPLETE` (409, both for a
file sent in parts), `ROLE_INSUFFICIENT` (403) and `PLAN_LIMIT_REACHED` (402, an upload
to a group whose plan has no room).
The one reason of their own is `IMPORT_BUSY` (429, a check or save past the read cap above). The
message names the exact problem.

## Who may do what

- **Upload, check, save and undo**: a member whose role may create the kind's records. For notes,
  an editor or above. Answering what a read asked for (`/options`) and cancelling follow the same
  rule as a save: the uploader, or an admin whose role may create the kind's records.
- **See an import**: the person who started it, and the group's admins and owner. Anyone else, a
  member of another group included, gets the API's usual not-found answer.
- Every write checks the role again inside its own transaction, on the locked group. The commit
  job checks the uploader's role when it runs, so a person removed after the upload saves nothing.
- A guest account cannot upload (`docs/guests.md`). API tokens cannot import.

## A save is whole or nothing

The commit job reads the stored file again, checks every row under the saved mapping and writes
every valid row in one transaction. It also writes the batch to `import_records` and drops the file.
If the group's plan has no room, nothing is written and the import goes back to `READY` with its
file, mapping, choices and kept rows ("Plan limits" below). If the uploader lost their role or the
kind refuses the rows, nothing is written and the import is marked `FAILED` with the reason in
words. Any other fault rolls the transaction back and the job is tried again. Both jobs run only on
an import in the step they finish, so a rerun writes nothing twice.

Undo runs in the request, in one transaction. It hands the batch's ids to the kind's `undo`, which
removes them through the aggregate's own delete. An id already gone is skipped.

## Plan limits

A kind names the plan limits its records count against in `planLimits`, on its `ImportKindLimits`
(`docs/billing-plans.md`), and when each is checked:

```ts
planLimits: { maxNotes: "upload" } // the notes kind
planLimits: { maxOrders: "upload", maxCustomers: "save" } // a product's kind with two limits
```

- **`upload`**: every saved row adds a record of this limit, so a group with no room for one more is
  refused before the file is read. The upload's own transaction asks again.
- **`save`**: a row may add such a record or reuse one, so only the save can tell.

A kind without `planLimits` is never refused for the plan at the upload. The kind's `commit` still
checks every limit itself, from `context.allowances`: `planLimits` is what the screens and the
upload ask, never the guard of the save. Each limit named needs a count in `LIMIT_USAGE`
(`libs/server/billing/limit-usage.ts`); without one the API refuses to start. With
billing off nothing is checked and no notice shows.

**Before the upload.** `/imports/new` shows the plan's notice in place of the options and the
picker. The page asks the group's billing, which counts notes and members; a limit it has no count
for is noticed there only when the plan's cap is 0. The upload's 402 brings the same notice in every
other case. The notice leaves by itself once the plan or the count changes.

An owner who opens Billing here and buys a plan gets a link back to this picker with its linked
options once payment confirms. The return lasts for that visit in the same tab and requires the
same group to be selected. If the browser blocks session storage, the owner can still pay and
reopen the picker from the usual menu.

**At the save.** When `commit` throws a `PlanError`, the job rolls the rows back, stores the refusal
in `imports.refusal` and returns the import to `READY`. Everything the person did stays on the
server: the file, the mapping, the choices and the kept rows. The import answers
`refusal: { code, entitlement, limit, tooMany, cleared }`:

- `tooMany`: the group had room, but less than the file's rows need.
- `cleared`: the plan has room now, so the notice leaves. After `tooMany` only a larger cap clears
  it, since the server does not count the rows again.

The notice appears above the column mapper and preview, even after reopening the import.
The save button stays enabled. A press is a new save that sends the latest choices
and drops the stored refusal. Nothing is saved by itself after a payment. The Billing tab shows the
person "Your import is waiting", with a link, for their newest import whose refusal is cleared. The
import still counts towards the group's cap on waiting imports ("The API" above).

## Options, review and choices

Three optional parts of a kind, for files that land in one parent record or repeat what the group
has already, such as a bank statement: it belongs to one account, and a second import of it must
not save its rows twice. The notes kind uses options and review ("The notes kind" below).

- **Options at the upload.** `options` is a JSON object of text, at most 2048 bytes and 20 keys,
  each key a field key such as `accountId`. A kind with `readOptions` reads them inside the
  upload's transaction, after the role check, and its answer is stored in `imports.options` and
  returned as the import's `options`. It refuses with an `ImportError`; a record of another group
  is `ITEM_NOT_FOUND`, so a stranger's ids read as missing. It is called with `{}` when the upload
  has no options, so a kind may require them. A kind without `readOptions` refuses any options
  with `INVALID_REQUEST` before anything is written. Every later step gets the stored value:
  `check` as its third argument, `review`, `commit` and `undo` on their context.
- **A review with the database.** A kind with `review(tx, values, context)` answers, for every
  checked value in order, `{ skip, suggestions, overridable? }`: why a save leaves the row out
  (such as "Saved before") or `null`, values for its choice fields, such as a category guessed from
  the payee, and whether the person may save a skipped row anyway (`false` by default). A check
  runs it in a read-only transaction and answers `reviews`: `{ row, cells, skip, suggestions,
  overridable }` for each of the first 5,000 valid rows, in file order. The cells come from the
  person's own file and are shown only to those who may see the import. The commit job runs the
  review again in its own transaction, under the group's lock, and leaves out the skipped rows,
  counted in `skippedCount` (`null` for a kind without a review). So a second save of the same file
  saves nothing, even when both previews came before either save. A review that answers a
  different number of rows than it was given is a fault in the kind and throws.
- **Choices at the save.** A field marked `choice: true` may be set per row: `choices` maps a row
  number (1 is the first row, as a string) to `{ field: value }`, at most 20 fields of at most 200
  characters per row. A choice field need not be mapped to a column; a required field cannot be
  one. A field that is not a choice, a row number below 1 and a row past the file are refused with
  400 before anything is queued. The choices are stored in `imports.choices` for the commit job,
  which hands `commit` one entry per value on `context.choices`: the review's suggestions overlaid
  with the person's choices for that row. The kind checks them itself, as it checks any value from
  outside (a category of another group is refused). A choice for a row that was refused or
  skipped is ignored.
- **Keep at the save.** A review guesses, and a guess can be wrong: an expense that equals an
  unrelated transfer is not that transfer. A skip the review marks `overridable` can be undone by
  the person: `keep` lists the row numbers to save anyway, at most 5,000. A row number below 1 or
  past the file is refused with 400 before anything is queued. `keep` is stored in `imports.keep`,
  and the commit job saves a kept row like any other, with its suggestions and choices, and does
  not count it in `skippedCount`. `keep` of a row that is not skipped, or whose skip is not
  overridable, is ignored. The job reviews again, so a skip that became final since the preview
  (the same row saved by another import meanwhile) wins over `keep`.

## The read's context, and asking the person

A kind's `read(bytes, context)` gets the import it reads: `context.groupId`, `context.importId`,
`context.actorId` (the uploader), `context.options` (what `readOptions` answered, or `null`) and
`context.tx`, for a read that needs the group's data, such as matching a statement's account
number to an account. In the read job and the save job `tx` is the job's transaction; when a
person checks or saves a file, the read runs inside that request in a read-only transaction. So a
read only looks up data and never writes. The jobs build the context from the import's own row,
so a kind only ever sees its own import's group. The notes kind uses only `context.options`.

A read that cannot go on without the person answers `needsInput(reason, payload)` instead of a
`Result`. `reason` is a short code (`^[a-z][a-z0-9_-]{0,63}$`, such as `pick-account`) and
`payload` any JSON of at most 16 KiB, such as the accounts to choose from. The import moves to
`NEEDS_INPUT` with `input: { reason, payload }` and keeps its file; a bad code or a payload past
the cap is a fault in the kind: the import fails at once with `This file could not be read.` Only
the person's own screen and the admin list show it: the screen draws the kind's form for the
reason, the admin list only the code, never the payload.

The person answers with `POST /:importId/options`, `{ options }`: the same object and limits as an
upload's `options`, read again by the kind's `readOptions` in the request's transaction. The import
goes back to `READING`, its `input` is cleared and the read job runs again with the new options. A
second request while it reads answers the import as it is. A kind without `readOptions` refuses it
with `INVALID_REQUEST`, and any other step with `VERSION_CONFLICT`. A check or save of an import
whose read asks for input is refused in words.

On the screen, the kind's `ImportKindView.input` draws the answer: `describe(t, reason, payload)`
is the sentence above the form, `initial(reason, payload)` the form's first value,
`render({ reason, payload, value, onChange, disabled })` the form and `ready(value)` whether "Read
again" may send it. Without `input`, the screen says the file needs an answer and names the code,
with "Choose another file".

## The batch table

`import_records` holds one row per record a save made: the import's id and the record's id. It is a
join table, not a column on each aggregate, so a product adds a kind without changing its
aggregate's table. Its rows go when the import goes; the records stay.

## Add a kind

1. Write the kind with `importKind` from `libs/server/imports/import-kind.ts`. Use
   `libs/server/notes/note-import.ts` as the example. A kind has:
   - `id`: lower case words joined by `-`, never renamed once used;
   - `label`, the file endings it takes (`accept`) and its size cap (`maxBytes`, at most 5 MiB);
   - `fields`: `{ key, label, required?, choice? }`;
   - `canCreate(role)`: whether a role may create these records;
   - `read(bytes, context)`: the header or `null`, every row as text cells and a guessed mapping,
     or why the file cannot be read, in words, or `needsInput(reason, payload)` ("The read's
     context, and asking the person" above). Read CSV with `@spy4x/platform/universal/csv`
     (`decodeTextFile`, `sniffCsv`, `parseCsv` with limits), never by hand, and refuse text that
     `hasUnstorableTextCharacters` (`@spy4x/platform/universal/text`) finds, such as the NUL bytes
     of a binary file, which Postgres cannot store;
   - optionally `readStream(open, context)`, for a file sent in parts: the header, the mapping and the
     rows on demand, without holding the file in memory. `commit` and `review` then run once per
     batch, so a `review` leaves out the records this save wrote (`import_records`);
   - `check(row, mapping, options)`: the value to write, or each problem in words;
   - optionally `readOptions` and `review` ("Options, review and choices" above);
   - `commit(tx, values, context)`: writes every value in the flow's transaction, stamped with
     `context.changeSequence` (rows with long texts: each `LARGE_ROWS_PER_SEQUENCE` of them with the
     next one, as `insertNoteRows` does), checks the plan's cap from `context.allowances` and the
     values on `context.choices`, and answers the new ids;
   - `undo(tx, ids, context)`: removes them through the aggregate's own delete.
2. List it in `importKinds` (`libs/server/imports/registry.ts`).
3. Put its `id`, `accept`, `maxBytes`, `maxRows` and `planLimits` ("Plan limits" above) in
   `libs/domain` (`ImportKindLimits`, as `NOTE_IMPORT_KIND`), so the server kind and the SPA's
   picker read the same limits. Give each plan limit its "too many rows" words in `TOO_MANY_KEYS`
   (`libs/ui/billing/plan-refusal.tsx`); without them the notice says the limit is used up.
4. Add its case to `importKindView` (`libs/ui/imports/import-kinds.ts`), with its words as catalog
   keys, `href` (where "Go to" leads) and `removed`: the address that lists the records an undo
   removed, and an optional `show` step before going there (the notes turn on their deleted notes).
   Optionally add `options` and `review` ("The screens" above), and `input` for a read that asks the
   person.
5. A kind whose options or choices list the app's data (accounts, categories) reads it from
   `importKindView`'s second argument, `ImportKindApp`: add the kind's optional field to that
   interface, and fill it in `useImportKindApp` (`apps/spa/src/views/import-kind-app.ts`), which
   may read stores and call hooks. The same goes for a step only the app can take, such as
   `showDeletedNotes`. The import views (`apps/spa/src/views/ImportViews.tsx`) name no kind; leave
   them as they are.
6. Link to `IMPORT_PATHS.new(id)` where its records are listed, with the options that place knows,
   such as `IMPORT_PATHS.new(id, { accountId })` on an account's page.
7. Test its `read` with an awkward file (another encoding, a file past its limits, formula and
   HTML cells, which stay text), and its view's `removed` and options in
   `libs/ui/imports/imports.test.tsx`.

## The notes kind

Notes from a `.csv` or `.txt` file of at most 2 MiB, 5,000 rows and 50 columns. The file may be
UTF-8, UTF-16 with its byte-order mark, or a single-byte encoding. The reader guesses the delimiter
and header. It also treats a first row naming `title`, `name`, `subject` or `heading` as a header.

The upload accepts either or both settings, for example
`options={"header":"false","encoding":"windows-1251"}`. Omit a setting to keep its default.

- `header` set to `"false"` keeps the first row as data, even a note titled "Name". Set it to
  `"true"` to use the first row as column names.
- `encoding` chooses the fallback when the file has no byte-order mark and is not valid UTF-8.
  It accepts `windows-1252` (default), `windows-1251`, `windows-1250`, `iso-8859-2`, `koi8-r`
  or `ibm866`.

A file that is not text, such as a picture renamed `.csv`, fails with "The file is not a text file."
A row needs a title. Its body is optional. A file sent in parts has no size or row limit; the 50
columns and 10,000 characters per cell still hold. Undo moves the batch's notes to the trash.

Its review skips a row whose title a live note of the same group already has, as "A note with
this title exists". Two notes may share a title, so the skip is overridable: "Import anyway" saves
it. A note of another group or in the trash skips nothing, and the commit job reviews again under
the group's lock, so importing the same file twice adds nothing the second time. The reason is
English, like the kind's other row messages.

With `NOTES=false` (docs/start-a-product.md) the API and the worker leave this kind out: an upload
of `kind=notes` is refused, and a notes import made before the switch fails when its job runs.
