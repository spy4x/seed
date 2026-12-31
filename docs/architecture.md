# Architecture

This page shows how Seed's apps, libraries and services fit together, and what each one owns.

You need:

- Nothing installed. [ADR 001](decisions/001-deno-platform-template.md) and
  [ADR 002](decisions/002-realtime-transport-and-sync.md) hold the decisions; this page sums them
  up.

![Seed's apps, services and libraries](architecture.svg)

[Open the diagram at full size](architecture.svg).

## The apps

| App            | What it is                                                                         |
| -------------- | ---------------------------------------------------------------------------------- |
| `apps/spa`     | The product, a Preact and Vite PWA. It keeps an offline copy in IndexedDB          |
| `apps/admin`   | The operator area, on a host of its own ([Admin modules](admin-modules.md))        |
| `apps/mpa`     | The public website. It renders on the server and works without JavaScript          |
| `apps/api`     | Hono: REST, the call route, the WebSocket, auth and CQRS dispatch                  |
| `apps/worker`  | Runs the outbox jobs: mail, Telegram notices, data exports and the nightly cleanup |
| `apps/android` | The Android app: opens the hosted SPA ([The Android app](android.md))              |
| `apps/ios`     | The iOS app: opens the hosted SPA ([The iOS app](ios.md))                          |

The MPA has no session. It reads the API for the blog, contact links, the catalog and the
newsletter. [Seed's apps](apps.md) says which a product keeps.

## The data

Postgres 19 is the source of truth; the apps reach it through PgBouncer. A browser's data is a
local copy in IndexedDB, filled by a pull of what changed since its cursor
([offline.md](offline.md)).

A write runs as one command in one transaction. It records the change and any job in
`outbox_events`, so the worker and the other open sockets learn of it from the same row. Every
write is versioned and idempotent ([ADR 002](decisions/002-realtime-transport-and-sync.md)).

| Service  | What it holds                                                                        |
| -------- | ------------------------------------------------------------------------------------ |
| Postgres | Every record, the outbox and the change log                                          |
| Valkey   | Rate limits, passkey and sign-in-provider flows, the operation budget, the API cache |
| Garage   | Uploaded files, an S3 store, with the `files` profile                                |

A migration that drops a table or column ships only after the code that stopped reading it.
Deploy checks staged files against migration history while the old API serves. It names missing
files and stops before switching. A first install skips this check. After the switch the old API
and worker stop, then the migration service checks again under lock before applying pending SQL.
Rewriting rows must be idempotent. Rolling back code never restores dropped data.

To target older code, restore the application and its migration files on a branch that retains
the current deploy and migration tools. Review compatibility with the live schema before using
`--allow-missing-migrations` for one deploy. Edited and renamed migrations still fail.
Pending files need a new backup first. `--allow-no-backup` skips it for one deploy, when backups
are made outside the bundled service.
See `docs/deploy-updates.md`, “Roll back”.

## The libraries

| Library         | What it holds                                                           |
| --------------- | ----------------------------------------------------------------------- |
| `libs/domain`   | Business rules, commands, events and queries, one package per aggregate |
| `libs/server`   | Postgres repositories, jobs, mail and other server adapters             |
| `libs/ui`       | The product's screens: props in, callbacks out                          |
| `libs/platform` | The translation and keyboard shortcut helpers the apps share            |

Generic code comes from the `@spy4x/*` packages on JSR, pinned to an exact version. Generic UI is
`@spy4x/preact-*`.

Every group, including the one made at sign-up, uses one authorization and sync model.

## Mail subscriptions

Visitors join a mailing list through `@spy4x/server/subscribers`. Seed ships one list, `news`. A
product adds more in `SUBSCRIBER_LISTS` (`libs/domain/subscribers`), with no schema change.

The API writes a `subscription_requests` row and an outbox job. Only the worker signs links and
sends mail, as with a password reset.

| Job                        | Queued by                                                      | The worker                                          |
| -------------------------- | -------------------------------------------------------------- | --------------------------------------------------- |
| `subscribers.confirm-mail` | `POST /api/subscribers`, alike for any address                 | Signs the confirm token, sends, deletes the request |
| `subscribers.welcome-mail` | A confirm that adds the address                                | Sends the welcome, if the address is still listed   |
| `subscribers.send-issue`   | `subscribers:send` ([how](development.md#mailing-list-issues)) | Sends the issue; a retry mails only who missed it   |

The confirm adds the address and queues its welcome in one transaction, so neither is saved
without the other. A confirm or welcome mail is not sent when its request is older than the
address's last unsubscribe. A retried confirm mail signs the time of its request, so its link is
void after a later unsubscribe too. A refused mail keeps its request and is retried.

A confirm or welcome mail can arrive twice. When the relay takes a mail but the worker cannot tell
(the send fails or answers "unknown", or the worker dies before it records the job), the job is
retried. A mail that was sent is not sent again only because its request could not be deleted: the
worker logs that, the job completes, and the cleanup removes the request once it is a day old.

| Setting                        | What it does                                                           |
| ------------------------------ | ---------------------------------------------------------------------- |
| `SUBSCRIBERS_SECRET`           | Signs every link. At least 32 printable characters                     |
| `SUBSCRIBERS_PREVIOUS_SECRETS` | Comma-separated, optional. Still verifies links from before a rotation |

The secret, and every previous one, must differ from `AUTH_COOKIE_SECRET`. So rotating cookies
keeps every sent unsubscribe link working. Each list signs with its own key, derived from the
secret. Make one with `openssl rand -base64 48`.

Production refuses the public development secret. Without a secret there, the routes answer 503
and the worker drops subscriber jobs.

- **Pages.** `/subscribe`, `/subscribe/confirm` and `/unsubscribe` exist in the SPA and the MPA.
  Token pages answer `Cache-Control: no-store` and send no `Referer`. A finished step leaves the
  token out of the address.
- **One-click unsubscribe.** `POST /api/subscribers/unsubscribe` is the RFC 8058 target. A mail
  client's post passes, and a cross-site browser post gets 403. It accepts only the version 2
  tokens Seed signs.
- **Rate limits.** Per IP address on subscribing and on token links, three confirm mails an
  hour per e-mail address, three per form ticket, and 30 an hour for the whole site. An
  unsubscribe POST counts against its IP only when its link is refused, so a mail provider that
  posts for many people is not turned away. Over the e-mail address's or the site's limit the
  answer is the same 202, and nothing is sent; a ticket used three times is refused (below).
  Valkey keys the address budget by an HMAC and the ticket budget by a hash, so it holds no
  address and no ticket. The request that spends the site's last mail of the hour logs a warning,
  without the address.
- **Bots.** Every public form that mails an address nobody has confirmed yet (the newsletter,
  password sign-up, the sign-in code and forgot password) carries a honeypot field. A post with
  the field missing or filled gets the usual 400 and no mail. **A new form of that kind needs it
  too**: `honeypotSchema` (`@domain/identity`) in its route's schema, and `honeypotField()`
  (`@spy4x/preact-ui/honeypot`) in its form, read with `libs/ui/shell/honeypot.tsx` in the SPA.
- **Form tickets.** The newsletter forms also post a `ticket`: the MPA asks
  `GET /api/subscribers/ticket` for one on each HTML page view while subscriptions are on.
  The SPA asks when its form opens. If the MPA gets no ticket within 300 ms, it hides signup
  and pauses ticket requests for five seconds. A client that does not ask for `text/html` by name,
  such as a crawler, gets `/subscribe` with its text and no form. The MPA never caches or reuses a
  ticket response.
  The ticket is signed with a key derived from `SUBSCRIBERS_SECRET` and lasts a day. The API takes
  only a ticket at least two seconds old. A post without a usable one (missing, too young,
  expired, forged or used three times) gets a 400 with the reason `SUBSCRIBE_TICKET_REFUSED` and
  no mail, whatever the address. The SPA and the MPA with JavaScript hold a press until the
  ticket is old enough. After a refusal the MPA says nothing was sent and offers the form again
  with a fresh ticket, or a link to retry if the ticket service is unavailable.
- **Cleanup.** The nightly cleanup removes requests older than a day.

**Issues.** `subscribers:send` runs in the worker container and reads `{ id, subject, preheader?,
blocks }`. Each block is a `heading`, a `paragraph`, a `list`, a `button` or an `image`
(`{ src, alt, href }`: a picture linked to `href`; `src` is an `https:` or `http:` address in plain
ASCII, or the send stops with an error). Rerunning the same
`id` mails only who has not got it, and skips an address the mail server refused for good. Apply
the `subscriber_send_recipients` and `subscriber_send_failures` migrations before
starting the upgraded worker or API. The send log reads marks from those tables and from
`subscriber_sends.recipients` for issues already in progress.
In development the mail lands in `dev_mail`, without the
`List-Unsubscribe` header.

## Operation budget

Every operation spends one unit of its caller's budget before it runs
(`apps/api/middlewares/operation-rate-limits.ts`). That covers `POST /api/call/<name>`, the socket
and every signed-in REST request: a read spends a query, any other method a command. Without it,
anyone could fill the disk with notes in a loop, since plan caps are lifted when billing is off.

The REST requests left out are those under `/api/auth`, `/api/admin`, `/api/search-events` and
`/api/call`, which is already counted, and reads of pictures, since one screen may show many. Search
events have their own limit of 30 per person per minute. The budget lives in Valkey, so it holds
across API processes.

| Who                       | Counted by                     | Commands a minute | Queries a minute |
| ------------------------- | ------------------------------ | ----------------- | ---------------- |
| A signed-in person        | User id, every device together | 120               | 600              |
| Every guest on an address | Client address (IPv6: its /48) | 60                | 300              |

| Setting                               | Default |
| ------------------------------------- | ------- |
| `OPERATION_COMMANDS_PER_MINUTE`       | 120     |
| `OPERATION_QUERIES_PER_MINUTE`        | 600     |
| `GUEST_OPERATION_COMMANDS_PER_MINUTE` | 60      |
| `GUEST_OPERATION_QUERIES_PER_MINUTE`  | 300     |

- **Guests by address.** A guest account costs a click, so more guest accounts give no more
  writes. The address is read as the guest-start limit reads it (`signUpClient`).
- **The refusal.** A call past the budget gets `rate_limited` (429), "Too many requests. Wait a
  minute", and its handler does not run. REST and `/api/call` send `Retry-After` in whole seconds,
  rounded up from the remaining wait. The SPA's offline queue keeps the write and sends it again
  later.
- **Store outage.** When Valkey cannot be reached, calls pass and the failure is logged.

## Open large reads

An answer that can pass 1 MiB stays in the API's memory until the client has read it, so only a few
may be open at once (`apps/api/middlewares/open-reads.ts`). Past a limit the request gets
`rate_limited` (429) with `Retry-After: 1`, before anything is read from the database. The SPA asks
again quietly ([Offline data](offline-data.md#which-answers-count-as-unreachable)).

| Who                                       | Open at once |
| ----------------------------------------- | ------------ |
| A person, every device and token together | 4            |
| Every guest on an address                 | 8            |
| Every guest together                      | 12           |
| Everybody                                 | 24           |

- **What counts.** A group's changes, its notes list, its export, a move of notes, the preview of an
  import and its check, on `/api` and `/api/v1`; the same calls on `/api/call` and the socket; and
  the MCP tool `list_notes`. In the operator area: the three exports, feedback, the catalog, the
  blog's posts, comments and preview, and a post's videos. A new answer that can pass 1 MiB goes
  into `LARGE_ROUTES`, and into `LARGE_OPERATIONS` when it is an operation. An MCP tool sets
  `large`.
- **When the count ends.** When the last piece was handed to the client, when the client leaves, or
  after 60 seconds (10 minutes for an export). The API then drops the rest and breaks the answer
  off, so the client sees a failure and not a short answer.
- **On a socket** an answer counts until the socket has nothing left to send. It has no deadline.
- **One process.** The count lives in memory, because one process serves the API and the limit
  guards that process's memory.

## Next

- [Seed's apps](apps.md)
- [Offline](offline.md)
- [ADR 002: realtime transport and sync](decisions/002-realtime-transport-and-sync.md)
