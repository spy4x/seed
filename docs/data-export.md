# A person's data export

This page shows how a person downloads a copy of everything the product holds about them, and how
to add a new table to that copy.

A signed-in person asks for it on Profile → Account → Your data, or by searching "Download my
data". The file is built in the background and kept for a few days
([#229](https://github.com/spy4x/seed/issues/229)).

**You need:** the file store running, with its settings in the env file ([files.md](files.md)).
With files off (`FILES=false`, [files.md](files.md#without-files)), asking for an export or
downloading one answers 409 with the reason `FILES_OFF`; the newest export still reads. The SPA
then shows no export row and the palette no "Download your data".

## What happens

1. The person asks. The API records the request and queues a job for the worker.
2. The worker reads the person's data in one consistent snapshot and streams a ZIP to the file
   store (in multipart parts for large accounts).
3. The person gets an inbox notice, and a mail at their first proven address. A person without a
   proven address gets the inbox notice only.
4. The person downloads the ZIP from the app. The link works for five minutes and saves the file as
   an attachment.
5. After 7 days the file is deleted and the request reads as expired. Deleting an account for good
   moves its ready export files to be deleted right away instead of waiting out the 7 days.

One request per person per 24 hours: a second one answers 429 with `Retry-After`. A request still
not ready a day after it was made reads as failed, and the person may ask again. The routes and
their answers are in [Data export reference](data-export-reference.md).

| Setting                      | What it does                              | Value |
| ---------------------------- | ----------------------------------------- | ----- |
| `DATA_EXPORT_COOLDOWN_HOURS` | Hours between two requests of one person. | 24    |
| `DATA_EXPORT_KEEP_DAYS`      | Days a finished file is kept.             | 7     |

Both are constants in `libs/domain/identity/data-export.ts`, not env variables.

## What the ZIP holds

The ZIP has three kinds of file:

- `data.json`, with every section;
- one CSV per section, in UTF-8 with a byte order mark, so spreadsheets read accents;
- `README.txt`, which explains the files.

A group's owner downloads the group's own spreadsheets apart from this, from the group's "More
actions" menu: one CSV per aggregate, also in UTF-8 with a byte order mark, its headings in the
person's language ([Make it exportable](aggregate-lifecycle.md#make-it-exportable)).

It holds only what is about the person or made by them, never another person's data or a secret:

- their profile, with the id of their picture but never its bytes;
- their preferences, sign-in methods (without secrets) and sessions;
- their weekly digest setting, while it is on ([weekly-digest.md](weekly-digest.md));
- their account activity, without the address and browser of an action an operator or the command
  line took on them;
- their push devices by name ("Firefox on Windows"), without the push address and its keys;
- their linked Telegram account: its user id and when it was linked;
- the groups they belong to, by name and role, never the other members;
- the notes and tags they created in groups they still belong to, never the ones others wrote;
- the files they attached in those groups, of every attachment kind: name, type, size, the kind
  and the record's id, never the bytes, the stored key or the record's title;
- what they did in their groups, without the details that can name other people;
- invitations they sent (without the invited address) and accepted;
- their notifications, and their API tokens without the token or its hash;
- the OAuth clients they approved, listed with the API tokens under the client's id, without the
  client's own tokens;
- the subscriptions of groups they own;
- their own [personal plan](billing.md#personal-plans), without its Stripe ids;
- the plans an operator gave those groups free: the plan, when it was given, when it ends and when
  it ended, never the operator, the reason or the note;
- the one-time purchases of groups they own, including when a payment was refunded, never the
  Stripe or provider ids;
- their newsletter subscriptions, without the unsubscribe key;
- the imports they started in groups they still belong to, including the file's name and size,
  column mapping, options, per-row choices, rows marked to keep, how many rows were skipped and
  what the import saved, never the file or its rows;
- the feedback they sent from the app: the message, rating, consent to quote with the name and
  picture id agreed to be shown, page and when an operator marked it done, and every reply written
  to them, sent yet or not, with its times, never which operator;
- their blog posts, their blog comments (in every status, without the moderator) and their
  earlier exports.

Notes in a group they left stay out, because they can no longer read them in the app either.
Attached files stay in the file store and open from their record.

A product that turns the notes example off (`NOTES=false` in the worker's environment,
[Start a product](start-a-product.md#settings)) gets a file without the `notes` section, and a
`README.txt` that does not mention it. Its `attachments` section lists only the kinds the product
still serves, and is left out when none is. The `tags` section stays: tags stay on without the
notes. The group's own spreadsheets leave the notes out too.

## Add a table to the export

A new table that holds a person's data adds a section to the export.

1. Open `libs/server/jobs/data-export-sections.ts`.
2. Add an entry to `DATA_EXPORT_SECTIONS` with a name, its columns and the query of the person's
   rows.
3. Filter the query by the person. Leave out any column that names another person or holds a
   secret.
4. Add the new table's rows to `tests/integration/data-export.integration.test.ts` (or a sibling
   `data-export-*.integration.test.ts` file). That test checks that other people's rows and the
   known secrets stay out.
5. `tests/data-export-tables.test.ts` (run by `deno task guards`) fails when a table in
   `libs/server/db/schema.sql` referencing `users` or `auth_users` is neither read in
   `libs/server/jobs/data-export-sections.ts` nor listed in `EXCLUDED_FROM_DATA_EXPORT` with a
   reason.

## Safety

- Two requests at once still make one export: the API locks the person's row first.
- A retried job finds the export ready or superseded by a newer request and does nothing; one
  superseded or whose account was deleted while uploading drops the file it wrote.
- The download reads only the session's own export. There is no id in the address to change.
- Only the app's own page may start a download (`Sec-Fetch-Site: same-origin`).
- Deleting an account for good brings its ready exports' expiry jobs forward to run at once.
- The nightly clean-up deletes any export file a day past its 7 days, in case an expiry job was
  lost to a demo wipe or a restored backup.

## When it fails

The worker needs the file store's settings:

- `S3_ENDPOINT`, `S3_REGION` and `S3_BUCKET`;
- `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`.

With the bundled Garage, leave `S3_ENDPOINT` and
`S3_BUCKET` empty in the env file and keep `S3_REGION=garage`, as
[Files](files.md#use-the-bundled-garage) says. Compose fills the empty ones with Garage's address
and bucket, and `deno task init` writes the key and the secret. When one still
reaches the worker empty, and `FILES=false` is not set, it warns at start. The export job then
fails and is retried, so the request reads as failed after a day.

## In the admin panel

The person's page has a "Data exports" tab. It lists when each export was asked for, its state,
its size and when it expires. The operator cannot download the file, because it holds the person's
data.

## Next

- [The file store](files.md): where the ZIP is kept.
- [Adding an aggregate](aggregates.md): every file a new feature copies, the export section among
  them.
