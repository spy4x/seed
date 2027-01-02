# Background jobs

A job is work the server does outside a request: send an email, sync a count, clean up old rows.
Each run is a row in `outbox_events` with `aggregate_type = 'job'`, written in the same transaction
as the change that needs it, so a crash never loses one and a rollback never sends one. The worker
(`apps/worker`) claims rows whose time has come and runs their handler. Operators see every run in
the admin's Jobs module.

## Lanes

The worker runs four outbox processors side by side, and each runs one row at a time. Image
processing, about ten seconds a phone photo, has a lane of its own, and so has long work: a whole
mailing list, a person's whole data, an import file, a nightly sweep. That lane also takes jobs that
wait for other websites: the ones that publish a scheduled post, post about it elsewhere and ping
IndexNow. Web pushes have one too, since they wait for push services outside our control. Every
other job and every group change shares the main lane. So a batch of photos, weekly digests or a
slow push service never holds a sign-in code or a reset mail back. `SLOW_JOB_KINDS` and
`BULK_JOB_KINDS` (`libs/server/jobs/registry.ts`) list the kinds of the first two, and
`OUTBOX_LANES` (`libs/server/jobs/wiring.ts`) gives each kind to exactly one lane.

| Lane  | Kinds                                                                                                                                                                                                                                                                                                                                                      |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Image | `files.image-process`, `files.image-widths` (`SLOW_JOB_KINDS`)                                                                                                                                                                                                                                                                                             |
| Bulk  | the newsletter send, weekly digest mail, the data export build, the import read and commit, the blog share-results read and the one-off `blog.share-read`, the blog video send, the referral rewards, the subscription refresh, the outbox clean-up, `blog.publish`, the Dev.to cross-post, the automatic posts and every IndexNow ping (`BULK_JOB_KINDS`) |
| Push  | `push.notification`                                                                                                                                                                                                                                                                                                                                        |
| Main  | every other job, and every group change                                                                                                                                                                                                                                                                                                                    |

The bulk jobs run one at a time among themselves, so an import's read still comes before its
commit. The cost: while a long newsletter send runs, a scheduled post and its automatic posts can go
out a few minutes late. A new job that takes seconds belongs in `SLOW_JOB_KINDS` if it processes
images, and otherwise in `BULK_JOB_KINDS`.

A push job sends to all of the person's devices at the same time and ends after 5 seconds at most,
whether or not each push service answered. At most 3 pushes wait for one person, so everybody's
pushes get their turn ([more](aggregate-extras.md#tell-a-person-in-their-inbox)).

## Add a job

1. Write the handler in `libs/server/jobs/<name>.ts`. It gets the row's `aggregateId`, the id of
   the row it is about, and reads everything else from the database: a job row carries no payload.
   Export the kind as a constant, such as `INVOICE_MAIL_JOB = "billing.invoice-mail"`.
2. Add one `defineJob` to `JOBS` in `libs/server/jobs/registry.ts`:

   ```ts
   defineJob({
     kind: INVOICE_MAIL_JOB,
     label: `Invoice email`, // what the admin's Jobs module shows
     sendsMail: true, // the admin asks before running it again or now
     about: { userIn: `invoices` }, // optional: links the run to the person
     handler: (deps) => invoiceMailJob(deps),
   })
   ```

   `about` names a table whose `id` is the job's `aggregateId` and that has a `user_id` column, or
   `{ group: true }` when the `aggregateId` is a group's id, or `{ image: true }` when it is an
   `images` row's id, which links the run to the catalog item the photo belongs to. `cannotCancel`
   (why, and what to do instead) hides Cancel for a kind whose own page stops it. The worker
   refuses to start with two jobs of one kind or an invalid definition. A job that takes seconds
   also goes in `SLOW_JOB_KINDS` (images) or `BULK_JOB_KINDS` ([Lanes](#lanes)).
3. Queue it with `enqueueJob` where the change happens (below).
4. Test the handler next to it, and add the kind to `libs/server/jobs/registry.test.ts` if the test
   lists kinds.

## Queue a run

`enqueueJob(sql, kind, aboutId, when)` from `libs/server/jobs/jobs.ts` writes one row and returns
its id. Pass the transaction of the change:

```ts
await sql.begin(async (tx) => {
  await tx`INSERT INTO invoices (id, user_id) VALUES (${invoiceId}, ${userId})`
  await enqueueJob(tx, INVOICE_MAIL_JOB, invoiceId, { inMs: 0 }) // now
})
```

- **Now:** `{ inMs: 0 }`.
- **Later:** `{ inMs: 15 * 60_000 }`, or `{ at: new Date("2026-12-01T09:00:00Z") }` for a time.

Every job queued during an API request records that request's id in `outbox_events.request_id`,
whatever its kind: the API installs the source once (`traceJobsFrom`), and a job queued outside a
request (the worker, a cron tick) records none. The worker runs each job with a logger
(`deps.log`) whose lines carry `requestId`, `jobId` and `kind`, and writes a job's failed-attempt
lines through it, so one query on the request id from an error body finds them. A job's other
lines go through it too: those it writes to `mail.log` (plain text, whose `error:`, `warn:` or
`warning:` prefix, including a following space, sets the level and is dropped) and the nightly
cleanup's. The worker's own
`mail.log` outside a job run is still plain text
([#2285](https://github.com/spy4x/seed/issues/2285)).

A mail job queued by a request also takes the request's trace, `requestTrace()`
(`libs/server/http/request-trace.ts`), as a fifth argument. The row keeps the request's id and
the client's address, written with the row in one transaction, and every mail the run sends
carries both: the SMTP sender puts the id in an `X-Request-Id` header and logs one line per send.
So one entry in the mail server's log leads to the API's log line of the request that caused it.
The nightly cleanup removes processed rows after `OUTBOX_RETENTION_DAYS` (7); on a row it keeps,
such as a job still waiting, it clears the address after the same time and keeps the request
id. A job queued with no trace sends with a request id the sender makes. The API makes every request
id itself and ignores a client's `X-Request-Id` (`apps/api/app.ts`), so a caller cannot give many
sends one id.

## Repeat a job

Give the definition a `repeat`:

- `{ cron: "0 3 * * *" }` runs on a cron schedule in UTC: five fields (minute, hour, day of month,
  month, day of week) or an alias such as `@daily` (`@spy4x/time/cron`). `defineJob` refuses an
  expression it cannot read. The admin shows it in words, such as "Every day at 03:00 UTC".
- `{ everyMs: 60 * 60_000 }` runs every hour, the first run at once.

The worker writes the first run when it starts (`startRepeatingJobs`), once per kind: a cron job at
its next matching minute. After each run, whether it succeeded or was given up, it writes the next
one. So a repeating job has one waiting row at a time. The nightly cleanup (`outbox.cleanup`) runs
at `0 3 * * *`, the gift endings (`billing.gift-endings`,
[billing-operator.md](billing-operator.md#give-a-paid-plan-free)) at `30 3 * * *`, the subscription
refresh (`billing.subscription-refresh`,
[billing-operator.md](billing-operator.md#nightly-subscription-refresh)) at `15 4 * * *`, the blog's
sharing results read (`blog.share-results`, [blog.md](blog.md#sharing-results)) at `17 * * * *`, the
blog's due posts (`blog.publish-due`, [blog.md](blog.md#the-life-of-a-post)) at `29 * * * *`, the
referral rewards (`billing.referral-rewards`, [billing.md](billing.md#referrals)) at `41 * * * *`,
the weekly digest's queue (`notifications.weekly-digest-schedule`,
[weekly-digest.md](weekly-digest.md)) at `5 * * * *`, and the website's IndexNow check
(`site.indexnow`, [apps.md](apps.md#indexnow)) at `53 * * * *`.

## Failures

A failed attempt is retried after 1 s, 2 s, 4 s and so on, up to 15 minutes. After 20 attempts,
about two and a half hours, the worker gives up: the row is closed and keeps the error's class,
never its message (`JOB_RETRY` in `libs/server/jobs/job-failures.ts`). The worker logs every failed
attempt and the last one as `abandoned`, each with the row's `jobId`, `kind` and `requestId`. A run
whose worker died is taken again after its lease of 60 seconds.

A long newsletter send is split so it never outlives that lease. Each run of
`subscribers.send-issue` mails for up to 40 seconds. At the deadline it queues the next run
immediately if it recorded any new deliveries or permanent refusals. Otherwise the worker backs
off. Later runs skip both delivered and permanently refused addresses for this issue and try new
recipients before temporary refusals. After a full pass the worker retries any unresolved failures.
Each run reports deliveries, permanent refusals and failures separately.

The nightly cleanup removes finished rows after 7 days.

## In the admin

The Jobs module (`/jobs` on the admin host) lists every run with its state: Scheduled, Due now,
Running, Waiting to retry, Failed, Done or Cancelled. An operator can:

- **Run again** a failed run: its attempts start over. Refused when a newer run of the same job
  waits.
- **Run now** a run that waits: its time becomes now. On the Repeating tab, Run now on a repeating
  job moves its waiting run, or starts it again if it was cancelled; it never writes a second
  waiting run.
- **Cancel** a run that waits and is not running. A cancelled repeating job starts again the next
  time the worker starts. A kind with `cannotCancel` in the registry has no Cancel, and the API
  refuses it with that text: `blog.publish` is stopped by unscheduling the post on the Blog page.
  Run now on a `blog.publish` run before the post's time publishes nothing and queues the run
  for that time again ([blog.md](blog.md)).

Each action is guarded in SQL against a worker that takes the run at the same moment, and is
written to the audit log. Group changes (`note.created` and the like) are not jobs and are not
listed: replaying them out of order is unsafe.
