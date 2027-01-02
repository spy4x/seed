# Handoff: Seed

> For whoever works on this repository next, human or AI. It describes how `main` is laid out,
> the decisions already made and why, and the traps this codebase has. Read
> [ADR 001](decisions/001-deno-platform-template.md),
> [ADR 002](decisions/002-realtime-transport-and-sync.md) and
> [ADR 003](decisions/003-swappable-transport-and-local-data.md) first - they are authoritative
> and this file is not. What is still to build is in the
> [open issues](https://github.com/spy4x/seed/issues), not here.

## What this repository is

Seed, a SaaS starter. It ships the public website (seedsaas.com), the product and its admin
panel, and every new product starts as a copy of it ([products.md](products.md)). What only
Seed's own site and demo need is listed in `AGENTS.seed.md`; anything specific to one product
does not belong here. Code any project could reuse lives in the JSR packages of
`spy4x/ts-libs` and `spy4x/preact-components`.

## Ground rules

- **Deno, Node and Bun.** Seed's servers run on all three (#623). New code
  uses web standards, with runtime-specific calls behind `@spy4x/platform`
  adapters; Deno stays the toolchain (`deno task`). See the
  [runtime policy](runtime-policy.md).
- Enums start at 1, never 0.
- Money is integers.
- `BIGINT` crosses JSON as a decimal string (`::text` in SQL), because
  `Number.MAX_SAFE_INTEGER` is smaller than a Postgres bigint.
- Tenancy has exactly one boundary: the **group** (there is no
  "personal" kind: sign-up makes an ordinary group named "Personal", in the person's language).
  Roles are `VIEWER = 1`, `EDITOR = 2`, `ADMIN = 3`, `OWNER = 4`.
- Postgres is authoritative. The browser's local store is a disposable projection
  and never resolves a conflict.

## Map of the repository

What each folder holds; `deno.jsonc` lists the workspace members. Run `deno task check` for the
state of the tests: this page keeps no count.

```
apps/api      REST, the /api/ws socket, the call route, auth, CQRS dispatch, the operator API.
apps/spa      Preact + Vite PWA: the product. Commands go over the socket (over HTTP with the
              realtime module off), reads over REST; an IndexedDB copy and a queue of writes keep
              it working offline.
apps/mpa      Preact SSR (`@spy4x/preact-server`). The public website: server-rendered,
              works without JavaScript, no session. Calls the API over HTTP (API_URL) for
              the newsletter, blog, catalog and contact links; in compose under the `mpa`
              profile.
apps/admin    Preact + Vite. The operator area on its own host (ADMIN_DOMAIN), one module per
              area (apps/admin/src/modules). In compose under the `admin` profile.
apps/worker   Drains outbox_events and announces group changes (pg_notify); sweeps
              expired idempotency keys; runs delayed and repeating jobs (below). Runs in compose
              as `worker`, from the API's image.
apps/android  Capacitor 8 wrapper that opens the hosted SPA (docs/android.md). Its own
              package.json and lockfile, outside the Deno workspace; not in compose.
apps/ios      The same wrapper for iOS (docs/ios.md), built on macOS with Xcode only.

libs/platform  what the SPA and the admin app share: automatic-locale.ts (the region format
               when none is pinned, which the mails use too), error-reporting.ts (starts the
               error reporter), i18n.ts (the interface language and its catalogs), leave.ts (asks
               before unsaved changes are dropped), owed-sign-out.ts (stores, settles, and retries
               an owed sign-out on `online`), palette-recent.ts (the search palette's recent picks)
               and shortcuts.ts (keyboard shortcuts). Every other primitive comes from
               spy4x/ts-libs on JSR (@spy4x/platform, @spy4x/server, @spy4x/realtime and the rest).
libs/domain    one member per aggregate (enums, policy, commands and queries): api-tokens,
               attachments, billing, blog, catalog, contact-links, feedback, groups, imports,
               notes, notifications, search-insights, subscribers, tags. Plus identity (people,
               sign-in and the admin area's account views), operator-tokens and errors (the
               API's one error body). May depend on platform only.
libs/server    db (migrations and schema.sql), auth (accounts: sign-in flows, passkeys, data
               export, admin views of people), files (the S3 file store), jobs, mail, push
               (web push), telegram, signals (the scrubbed daily bundle of
               docs/self-improving.md), and one Postgres member per aggregate: api-tokens
               (operator tokens too), attachments, billing, blog (docs/blog.md), catalog,
               contact-links, feedback, groups, imports, notes, notifications,
               search-insights, subscribers, tags.
               Database access, outbox, key-value store, config, request logging and the sign-in
               core come from @spy4x/server/*.
libs/ui        The product screens (alias @ui/) of the SPA and the admin app; the MPA renders
               only the newsletter's. See AGENTS.md.
```

## What is decided (and must not be quietly re-litigated)

ADR 002 reverses part of ADR 001. In short:

- `apps/spa` sends calls (mutations and queries) over HTTP `POST /api/call/<name>`, which is always
  present, and over a **WebSocket** when one is open, which is optional and falls back to HTTP
  ([ADR 003](decisions/003-swappable-transport-and-local-data.md)). Changes reach it through timers
  and page events, and socket hints when a socket is open. It uses REST for bootstrap and the auth
  endpoints that must exist before a socket can open.
- `apps/mpa` is the public website, not a second client of the product: home
  page, pricing (from the `PLANS` catalog), privacy, terms, `robots.txt`, `sitemap.xml`, `llms.txt`,
  `llms-full.txt` and the newsletter. It speaks REST only, for the newsletter, the blog, the catalog
  and the contact links, and has no session; its sign-in and sign-up links open the SPA at `DOMAIN`.
- **`apps/mpa` no longer runs on Fresh** (spy4x/seed#623, 2026-11-04). It runs on
  `@spy4x/preact-server` (spy4x/preact-components), a small layer with Fresh 2's API shape on web
  standards, built by Vite into `apps/mpa/dist/` ([website-server.md](website-server.md)). The
  goals: run on Node and Bun as well as Deno, own which scripts load and what is preloaded, and
  stop reaching into Fresh's private symbols. The layer is new and may not be final: when it
  falls short, fix and improve it in the library instead of working around it here.
- Every transport is a thin adapter over **one set of CQRS handlers**. A transport parses,
  authenticates and dispatches; it holds no business rule.
- **Session strength is checked on the buses, not in a transport.** Every
  command and query carries an `Actor` (`libs/domain/identity`), which a
  transport builds from its session (`apps/api/cqrs/actor.ts`). The session gate
  (`apps/api/cqrs/session-gate.ts`) is attached to both bus singletons where they
  are built (`apps/api/services/commandBus.ts` and `queryBus.ts`), and refuses a
  message whose session still owes a second factor. It denies by default: a
  message without an actor is refused unless it is listed as anonymous in
  `apps/api/services/session-gate.ts`, the gate the buses use. A new transport gets the check by
  dispatching through the buses; it must not add its own. An `Actor` is a snapshot of the
  session: a long-lived transport such as the WebSocket must re-validate the
  session instead of trusting an actor it built at upgrade.
- **Push with sequence, pull as the authority.** A pushed change carries the
  sequence it was committed at. The client applies it only if that sequence is
  contiguous with its cursor; on any gap it discards the payload and pulls.
- The governing test: **delete every line of WebSocket code and the app must
  still converge to correct state.**
- Bootstrap is REST.
- Idempotency key on every command, expected version on updates, keys kept 7 days.
- `Origin` is validated at the WebSocket upgrade. Handshakes are not governed by
  CORS, and `SameSite=Lax` still admits a same-site subdomain.
- Live sockets are re-evaluated on sign-out, session expiry and
  `authorization_revision` change. A session that may no longer act loses its sockets; a person
  who loses a group keeps the socket and stops getting that group's hints
  ([how-calls-travel.md](how-calls-travel.md#access-changes-on-open-sockets)).

## Which documents to trust

Documentation drifts here, so check status before believing anything.

| Document                                                   | Status                                                                                 |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `docs/decisions/001-deno-platform-template.md`             | Authoritative, except transport and sync rules, which ADR 002 replaced                 |
| `docs/decisions/002-realtime-transport-and-sync.md`        | Authoritative, except "Transport per app", which ADR 003 amended                       |
| `docs/decisions/003-swappable-transport-and-local-data.md` | Authoritative. Most recent decision                                                    |
| `docs/archive/`                                            | Superseded designs. Each says on its first line what replaced it and what still stands |
| `docs/stack.md`                                            | Current. What is actually running and deployed                                         |
| `docs/principles.md`                                       | Current, general                                                                       |
| `docs/woodpecker-ci-setup.md`                              | Current. The one list of CI's steps                                                    |

A new ADR supersedes rather than rewrites: ADR 001 keeps its text and carries a
pointer. Do not edit accepted decisions in place.

## Traps in this codebase

These cost real time to find. Do not rediscover them.

### 1. Deno workspace test discovery

`deno test <dir>` only collects from
workspace _members_ once the directory contains any. Moving tests under
`libs/platform` silently dropped 10 of 20 tests, with the step count unchanged
so it looked fine. The same hid `libs/server/jobs`'s tests from `deno task check`
until it, `libs/server/auth` and `libs/server/mail` were made workspace members. Every lib
holding tests is registered in the `workspace` array in `deno.jsonc`; add new ones there or their
tests will not run.

### 2. `deno fmt` from the repo root, always

Running it inside a member
directory picks up that member's `deno.json`, which has no `fmt` block, so it
formats with defaults and adds semicolons that root `fmt --check` then rejects.

### 3. Postgres readiness must be checked over TCP

The postgres image runs a
temporary unix-socket-only server during initdb. `pg_isready` without `-h`
reports ready against that one, tests connect, the temporary server shuts
down, and everything fails with `ConnectionReset` at random. See the recipe
below.

### 4. A checkout in a folder synced between machines

A folder synced by Syncthing or a similar tool carries `.git` with it. Absolute
paths in worktree pointers do not survive the hop between machines, so a
worktree can look missing or `prunable` when nothing is wrong - run
`git worktree repair` rather than assuming lost work. Concurrent git operations
on two machines can corrupt objects; prefer the remote as the sync channel.

### 5. `DbService.group` is constructed per access on purpose

`begin()` derives
the transactional service with `Object.create(this)` and rebinds `sql`, so
caching the repository would silently escape the transaction.

### 8. Accounts sign in with an e-mail address; older accounts keep their username

An account made before sign-in moved to e-mail addresses signs in with its username: its password
key's `subject` is the username and its `email` is `NULL`. Code must not assume every account has an
address; such an account cannot ask for a reset code until it adds one. The rest of sign-in
(password reset, sign-in codes, proving and changing an address, Google and GitHub, passkeys,
wrong-password counts) is described at the top of each sign-in service in `apps/api/services/` and
in the auth routes (`apps/api/routes/auth*.ts`). After a reset, the account keeps its other ways in
and the SPA asks the person to keep or remove them all: `libs/server/auth/sign-in-review.ts` says
which count. How mail is sent, or not, without SMTP:
`libs/server/mail/mail.ts`.

### 9. A full-stack e2e spec loads pages through the stack fixture

A full-stack e2e spec imports `test` from `e2e/fixtures/stack.ts` and loads pages through `gotoApp`
or `signIn`. That fixture warms Vite's page bundles once per
worker, and `gotoApp` loads the page again when a network change
leaves it blank. A spec on Playwright's own `test`, or one calling `page.goto` or
`page.reload` while online, gets none of this and brings the cold-start flakes back. Older specs
still call `page.reload()` directly; `grep -n "page.reload" e2e/*.e2e.ts` lists them.

### 10. A rollback past the `api_tokens.revoked_at` migration revives revoked tokens

A revoked token keeps its row and hash for 30 days, and only code from that
change on reads `revoked_at`: older code finds the row and lets the token act. So every token
revoked in the last 30 days works again after such a rollback, among them the ones a password
change ended after a break-in. Before rolling back, delete those rows:
`DELETE FROM api_tokens WHERE revoked_at IS NOT NULL;`. Their audit rows stay and still name
them. Going forward is safe: old code runs against the new column, and compose runs the
migration before the new API starts.

### 11. A rollback past the cache's key prefix needs Valkey flushed first

Since the prefix was added every key the API writes to Valkey starts with `api:`
(`apps/api/services/cache.ts`); older code reads and writes the same values without it. Rolled back
past that change, the old code finds the unprefixed keys it left behind, up to a month old, and
serves them as current. Before such a rollback, delete every key without the prefix:

```sh
deno task compose exec -T kv sh -c "valkey-cli --scan | grep -v '^api:' | xargs -r valkey-cli del"
```

Going forward is safe: the new code ignores the old keys.

### 12. The operator area answers on the admin host only

`/api/admin/*` is 404 on every host but
`ADMIN_DOMAIN`, and everywhere when it is unset. On the admin host only `/api/admin/*` and six auth
calls (`/api/auth/me`, `/api/auth/email`, `/api/auth/password/check`, `/api/auth/totp/check`,
`/api/auth/sign-out`, and `/api/auth/demo`, which gives the public demo's sign-in page its admin
account) answer (`apps/api/middlewares/admin-host.ts`). The gate reads the decoded path
the router matches (`c.req.path`), never the raw URL: `/api/%61dmin` is the operator area too. The
host is compared with its port, so a test against `admin.localhost:<port>` sets `ADMIN_DOMAIN` with
that port, as `e2e:local` does.

### 13. The database must know the old zone names browsers report

Some browsers still report a zone by its old name: `Asia/Saigon`, `Asia/Calcutta`, `Europe/Kiev`.
The stock Debian `postgres` image refuses those in `AT TIME ZONE`, because Debian 13 moved them to
`tzdata-legacy`, so every per-day count failed for those people. The `db` service is built from
`infra/postgres/Dockerfile`, which copies the names Debian lacks from the Alpine image of the same
release, so no build needs a Debian mirror. CI and `e2e:local` run the Alpine image, which has the
old names, so they never showed the failure.

### 14. A rollback past the two-step image jobs strands `files.image-widths` originals

Since PR spy4x/seed#515, image processing runs in two jobs: `files.image-process` makes the
narrowest width and queues `files.image-widths`, which makes the wider ones and deletes the
original (which may carry location metadata). Older code registers no handler for
`files.image-widths`, so any pending run left in `outbox_events` fails and its original stays in
the file store. Before rolling back past #515, wait until
this query returns `0`:

```sql
SELECT count(*) FROM outbox_events
WHERE event_kind = 'files.image-widths' AND processed_at IS NULL;
```

Or rename those rows back to the single-step job:

```sql
UPDATE outbox_events SET event_kind = 'files.image-process'
WHERE event_kind = 'files.image-widths' AND processed_at IS NULL;
```

The older worker then finishes them and deletes their originals. Going forward is safe.

### 15. A rollback past encrypted authenticator secrets refuses every authenticator code

Since PR spy4x/seed#4066, `user_totp.secret` is encrypted (`sealed:…`) with a key derived from
`AUTH_PEPPER`, and the API encrypts the older rows when it starts
(`apps/api/services/totp-secret.ts`). Older code takes the encrypted value for the secret itself, so
after a rollback no code works for anyone who had set two-factor up, and a new set-up stores a
readable secret again. Nothing is lost: the codes work again once the newer version runs, which also
encrypts what the older one stored. Until then people sign in with a recovery code, and an operator
cannot pass the admin app's sign-in with two-factor on. Before a rollback, prefer a fix that goes
forward; if you must roll back, tell people to have their recovery codes ready.

## Running it

```sh
deno task check            # fmt, lint, types, unit tests
deno task spa:build
deno task mpa:check
deno task dev              # compose up
deno task e2e:local        # browser tests on a stack of its own (docs/browser-tests.md)
```

Integration tests need a throwaway Postgres and Valkey (Valkey requires a password, as in
production). One task starts both from CI's images on spare ports with throw-away passwords, runs
the tests and removes both containers when it ends, fails or is stopped. Their data stays in memory
(up to 2 GB for Postgres):

```bash
deno task test:integration:throwaway                                          # every file
deno task test:integration:throwaway tests/integration/notes.integration.test.ts  # one file
```

It uses Podman or Docker automatically, preferring Podman when both are installed;
`CONTAINER_PROVIDER` overrides it (`tests/integration/run-throwaway.sh`).
Against a Postgres and Valkey of your own, set `DB_*` and `KV_*`, then run
`deno task test:integration`.

Before switching files or stopping the old release, `deno task deploy` checks staged migrations
against the live database without applying pending SQL. Only a first install skips this check.
Missing recorded files stop the deploy by name. To target an older revision, restore its app
and migration files on a branch with the current deployment tools. Review traps 10, 11, 14 and 15
and each schema change before using `--allow-missing-migrations` for that deploy
([Roll back](deploy-updates.md#roll-back)). Edits and renames still fail.

When files are pending, the same check first saves a backup, and a failed one stops the deploy.
With `backup` off it stops too, unless you pass `--allow-no-backup` for that deploy: check first
that your own tool's last copy is recent
([Pending migrations](deploy-updates.md#pending-migrations-need-a-backup)). Other deploys to the
same directory wait meanwhile, up to 30 minutes. To find that copy and go back to it, which loses
every write made since, see
[Restore the copy](deploy-updates.md#restore-the-copy-from-before-the-migrations).

Compose checks again under the migration lock and applies migrations itself. The one-shot
`migrate` service runs `deno task db:migrate` on every `up`. The new API and worker start only
after it exits with 0.
There is no manual migration step in production. A failed migration fails `compose up` and leaves
the new API and worker created but not started; fix the migration and deploy again. A deploy
(`compose up -d` after `compose build`, in `infra/scripts/deploy.ts`) stops and removes the old API
and worker before `migrate` runs, and starts the new ones only after it exits with 0, so the API is
down for as long as the migration runs. Old code never runs against the migrated database. A server
that still holds an older Postgres major's data refuses to start until `deno task db:upgrade` has
moved it: [postgres-upgrade.md](postgres-upgrade.md).

To run the API for real outside compose you also need Valkey (`valkey-server --requirepass
<KV_PASSWORD>`; the API refuses to start without `KV_PASSWORD` and sends it with `AUTH`),
migrations applied (`deno task db:migrate`), and `infra/configs/vapid.json` present
(`deno task vapid-key:create`) copied to `./vapid.json`, since the API and the worker read it
from the working directory while compose bind-mounts it, or named by `VAPID_KEYS_PATH`. Compose
fails the start when the file is missing; `deno task deploy` generates it on the server.

Live updates between tabs need the worker too: without it a group created in one tab shows in
another only after a reconnect or a reload, and the e2e test "a group created in one tab appears in
the other tab without a reload or reconnect" fails. Compose runs it as `worker`. Outside Compose,
export the API's `DB_*`, `ENV`, `DOMAIN` and `DEV_EMAIL` values and use the same web push keys
as above. From the repository root, with the keys in `./vapid.json`, run:

```sh
deno run --allow-sys --allow-env --allow-net \
  --allow-read=/tmp/images,libs/server/blog/seed-posts,vapid.json \
  --allow-write=/tmp/images --allow-run=vips,vipsheader apps/worker/+main.ts
```

If you set `VAPID_KEYS_PATH`, replace `vapid.json` in `--allow-read` with that path.
Image jobs need `vips` and `vipsheader` on `PATH`. The worker also sends password reset mail.

## Where to find a pattern

- **Add an aggregate:** [aggregates.md](aggregates.md).
- **Add a field to an aggregate:**
  [aggregates.md](aggregates.md#add-a-field-to-an-existing-aggregate).
- **Follow a write from the SPA to Postgres and back:** [how-calls-travel.md](how-calls-travel.md).
- **Confirm before a delete:** `ConfirmDialog` from `@spy4x/preact-ui/confirm-dialog` with
  `tone="danger"`; example: the delete in `libs/ui/notes/note-editor-screen.tsx`.
- **Rate-limit an endpoint:** every socket or call operation already spends the caller's budget
  (`apps/api/middlewares/operation-rate-limits.ts`). An operation with a tighter limit of its own:
  `apps/api/features/notes/search-rate-limit.ts`. A REST route: the middlewares in
  `apps/api/middlewares/*rate-limit*.ts`, wired in `apps/api/index.ts`.
- **Add an i18n key:** [i18n/TRANSLATING.md](../i18n/TRANSLATING.md), "The loop".
- **Add a background job:** [jobs.md](jobs.md).
- **Add an admin module:** [admin-modules.md](admin-modules.md).

## Working agreements

- Small, focused PRs.
- Verify before claiming. Run the gates, and run the app when the change touches
  runtime behaviour.
- State facts from the code, not from memory.
