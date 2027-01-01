# Restore from a backup

How to bring back the database, the file store and the web push keys from the backup, on the same
server or a new one, and how to rehearse it.

**You need** a backup: the bundled one set up as [Backups](backups.md) says, or a copy made by your
own tool ([From a copy made by another tool](#from-a-copy-made-by-another-tool)). Run every command
on the server, in the app's directory. `<db>` is `DB_NAME` and `<project>` is `PROJECT` from the
env file.

## Restore

A restore only goes into a database with no tables, so the current database is set aside first,
never overwritten.

1. Stop everything that uses the database:

   ```sh
   deno task compose stop api worker backup postgres-prometheus-exporter pgbouncer
   ```

2. Rename the current database and create an empty one:

   ```sh
   deno task compose exec db psql -d postgres \
     -c 'ALTER DATABASE "<db>" RENAME TO "<db>_before_restore"' -c 'CREATE DATABASE "<db>"'
   ```

3. List this project's database snapshots. Keep `--build` on each run so Compose builds from
   the current checkout. An older backup image can run an outdated restore script.

   ```sh
   deno task compose run --build --rm backup restore
   ```

4. Choose one by its date. The newest is not always right: a snapshot made after the damage holds
   the damage. A snapshot tagged `incomplete` comes from a run that did not finish, so its files
   may be missing. The snapshots of one run share a `run-…` tag, which pairs the database with the
   files.
5. Restore it by its id. It names the snapshot and its time before it changes anything. A guest
   who has no way to sign in cannot open their account again after a restore:

   ```sh
   deno task compose run --build --rm backup restore <snapshot id>
   ```

   Its last step signs everyone out and prints how many sessions, tokens and invitations it ended.
   If it says `RESTORE NOT FINISHED`, run the command it prints before you go on. If it was stopped
   before `Restore done.`, drop the half-restored `<db>`, create it empty again and repeat this
   step. Keep `<db>_before_restore`. Then read [What a restore undoes](#what-a-restore-undoes).

6. Restart Valkey, so the cache holds nothing newer than the database:

   ```sh
   deno task compose restart kv
   ```

   Keep users out, pause deploys and leave every worker stopped. Apply migrations directly
   against the restored database. Stop on any error.

   ```sh
   deno task compose run --rm migrate
   ```

   Backups from before migration `2026_12_11_0002` lack the column that tells devices to read
   each group again. For those backups, repeat the last restore step after migrating, before
   starting the app. It is safe to repeat if you are unsure how old the backup is.

   ```sh
   deno task compose exec -T db psql -X -d <db> < infra/backup/end-access.sql
   ```

7. [Reconcile mail](#reconcile-mail). If you use Stripe, [recover payments](#recover-payments)
   too. Verify both before reopening access. Start the worker last.

   ```sh
   deno task compose up -d api
   # Include only the services stopped in step 1 that were running before the restore.
   deno task compose start postgres-prometheus-exporter backup
   deno task compose up -d worker
   ```

   Only restart services enabled on this server. Watch the first worker runs and compare relay
   acceptances with the outstanding recipients. When the restored data has proven right, drop
   `<db>_before_restore` by hand.

### Reconcile mail

Use independent relay receipts and surviving records from before the rollback. Cover **before the
dump began through worker shutdown**, including pending retries from earlier. Neither a queued
newsletter nor a claimed digest window proves delivery. Missing logs cannot establish whether
mail went out. If coverage is incomplete, an outcome is unknown or addresses, consent, keys,
schedules or content disagree, **stop**. Recover
the missing history and reconcile those differences before continuing.

Open `deno task compose exec db psql -X -v ON_ERROR_STOP=1 -d <db>`. Run `BEGIN;` and both blocks
in the same session, loading evidence between them. On any mismatch run `ROLLBACK;`.

```sql
CREATE TEMP TABLE digest_proof (
  id uuid PRIMARY KEY, due timestamptz, through_at timestamptz NOT NULL
) ON COMMIT DROP;
CREATE TEMP TABLE issue_proof (
  list_id text, issue text, subject text NOT NULL, started_at timestamptz NOT NULL,
  audience text[] NOT NULL, reached text[] NOT NULL, PRIMARY KEY (list_id, issue),
  CHECK (cardinality(reached) > 0 AND array_position(audience,NULL) IS NULL)
) ON COMMIT DROP;
CREATE TEMP VIEW complete_issues AS
SELECT * FROM issue_proof p WHERE NOT EXISTS (
  SELECT unnest(p.audience) EXCEPT SELECT unnest(p.reached));
CREATE TEMP TABLE job_proof (id uuid PRIMARY KEY) ON COMMIT DROP;
CREATE TEMP TABLE mail_review (confirmed boolean NOT NULL CHECK (confirmed)) ON COMMIT DROP;

SELECT id, user_id, next_at, window_from, last_sent_at FROM weekly_digests;
SELECT id, status, newsletter_list, newsletter_sent_at FROM blog_posts
WHERE newsletter_list IS NOT NULL AND status IN ('published','scheduled');
SELECT o.id, o.event_kind, o.aggregate_id, o.available_at, o.claimed_at, c.list_id, c.issue_id
FROM outbox_events o LEFT JOIN subscriber_issue_content c ON c.id = o.aggregate_id
WHERE o.aggregate_type = 'job' AND o.processed_at IS NULL;
```

Load only confirmed deliveries with `\copy digest_proof FROM 'digests.csv' CSV` and likewise
for `issue_proof` and `job_proof` (private files inside the database container, columns in order,
UTC timestamps). Leave known unsent work out. Remove the private copies from the container
when finished, including after a rollback.

- For each digest id, use the restored due time only if that occurrence was covered. Use NULL
  for a queued send whose schedule already advanced. Supply the last confirmed window end from
  the sender, never the later receipt time. Check for gaps before combining windows. The next
  occurrence after that window can itself be overdue.
- For each list and issue (the post UUID as text for a blog newsletter), recover the original
  subject, start and frozen audience from `subscriber_sends`. Use the original audience marks
  for confirmed recipients, comparing both `recipients` and `subscriber_send_recipients.mark`
  with receipts. These are issue-specific marks, never email addresses or subscriber keys.
  Include all prior successes. For a partial issue verify each remaining recipient is unsent
  and has a path to delivery through a pending issue job or a post awaiting its newsletter.
  Restore missing jobs or resolve expired retries separately before restart.
  A blog newsletter still unsent over 7 days after its post went live is held, not sent
  ([blog.md](blog.md#the-newsletter-send)).
- Match each already delivered pending job by **outbox id**, including claimed jobs. Digest
  jobs reference the digest id, issue jobs the content row id. Include only completed sends,
  never a partial issue, a later occurrence or a publish job. Review other mail kinds separately.

Only after accounting for every outcome run `INSERT INTO mail_review VALUES (true);`.

```sql
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM mail_review) THEN
    RAISE EXCEPTION 'Review mail evidence before continuing';
  END IF;
END $$;

UPDATE weekly_digests d SET
  window_from = greatest(d.window_from, p.through_at),
  last_sent_at = greatest(d.last_sent_at, p.through_at),
  next_at = CASE WHEN d.next_at = p.due AND p.due <= p.through_at
    THEN weekly_digest_next_at(p.through_at, d.weekday, d.hour, d.time_zone)
    ELSE d.next_at END
FROM digest_proof p WHERE d.id = p.id
RETURNING d.id, d.next_at, d.window_from, d.last_sent_at;

INSERT INTO subscriber_sends (list_id, issue, subject, started_at, audience)
SELECT list_id, issue, subject, started_at, audience FROM issue_proof
ON CONFLICT (list_id, issue) DO NOTHING;
INSERT INTO subscriber_send_recipients (list_id, issue, mark)
SELECT list_id, issue, unnest(reached) FROM issue_proof ON CONFLICT DO NOTHING;

DO $$
BEGIN
  IF EXISTS (
    SELECT FROM issue_proof p JOIN subscriber_sends s USING (list_id, issue)
    WHERE s.subject <> p.subject OR s.started_at <> p.started_at
      OR s.audience IS DISTINCT FROM p.audience
      OR EXISTS (SELECT unnest(p.reached) EXCEPT SELECT unnest(p.audience))
      OR EXISTS (
        (SELECT unnest(s.recipients) UNION SELECT r.mark FROM subscriber_send_recipients r
          WHERE r.list_id = p.list_id AND r.issue = p.issue)
        EXCEPT SELECT unnest(p.reached))
  ) THEN
    RAISE EXCEPTION 'Check the original issue, audience and recipient marks';
  END IF;
END $$;

SELECT s.list_id, s.issue, s.audience, s.recipients
FROM issue_proof p JOIN subscriber_sends s USING (list_id, issue);
SELECT r.list_id, r.issue, r.mark
FROM issue_proof p JOIN subscriber_send_recipients r USING (list_id, issue);

UPDATE blog_posts b SET newsletter_sent_at = p.started_at,
  newsletter_recipients = cardinality(p.audience)
FROM complete_issues p WHERE b.id::text = p.issue AND b.newsletter_list = p.list_id
  AND b.status IN ('published','scheduled') AND b.newsletter_sent_at IS NULL
RETURNING b.id, b.status, b.newsletter_sent_at;

UPDATE outbox_events o SET processed_at = now(), claimed_at = NULL, last_error_code = NULL
FROM job_proof j WHERE o.id = j.id AND o.aggregate_type = 'job'
  AND o.processed_at IS NULL AND o.cancelled_at IS NULL AND (
    (o.event_kind = 'notifications.weekly-digest-mail'
      AND EXISTS (SELECT FROM digest_proof d WHERE d.id = o.aggregate_id))
    OR (o.event_kind = 'subscribers.send-issue' AND EXISTS (
      SELECT FROM subscriber_issue_content c JOIN complete_issues p
        ON p.list_id = c.list_id AND p.issue = c.issue_id
      WHERE c.id = o.aggregate_id)))
RETURNING o.id;
DROP VIEW complete_issues;
```

Repeat the three inspection queries. Check each returned id against the evidence. Confirm that
only covered windows moved, scheduled posts still have their publish jobs or remain scheduled,
and only unsent work remains pending. Compare each stored audience and both recipient records
with the proof, including existing rows. If anything differs, roll back and keep the worker off.
Otherwise run `COMMIT;`. Rehearse with synthetic records and a recording sender using
`deno task test:integration:throwaway tests/integration/restore-mail.integration.test.ts`.

### Recover payments

For a real database restore only. Never send live events to a rehearsal. Keep users out and the
worker stopped until the checks below pass. Nobody needs to pay again.

1. In the app's Stripe account and mode, list events from **before the database dump began**
   through now, including successful deliveries. The snapshot can predate a successful write.
   Include `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `checkout.session.completed`,
   `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created` and
   `charge.dispute.closed` for this app.
2. Match each subscription and purchase to its restored group or person and Stripe customer.
   Stop if a group or person is missing, ownership changed, multiple subscriptions compete
   for one plan or the gap exceeds Stripe's replay window. Reconcile those records with Stripe
   and any surviving data first.
   An ignored event can still be marked received, and the worker can
   [cancel and refund a second subscription](billing-lifecycle.md#checkout-and-webhooks).
3. Run `deno task compose up -d api`. Allow Stripe through to the restored server at
   `https://<DOMAIN>/api/webhooks/billing`. Have Stripe
   [resend the events](https://docs.stripe.com/webhooks#manual-retries) to that endpoint,
   oldest first. Use **Resend** in the Dashboard for events up to
   15 days old or the Stripe CLI for up to 30 days:
   `stripe events resend <event_id> --webhook-endpoint=<endpoint_id>` (add `--live` for live mode).
   Seed skips known event ids and reads each subscription's current state from Stripe.
4. Even after a 200, check the API logs and compare `subscriptions` and `user_subscriptions` with
   Stripe. Active subscriptions must grant the paid plan. An ended one should leave the group
   on Free unless it has another entitlement.
   Check that `billing_purchases` lists each paid one-time checkout exactly once by `checkout_id`
   for the right group, product and quantity. Check for new events during recovery too.
   Compare the outcomes and response deadlines in `billing_disputes` with Stripe.
   With a founding rate, compare `billing_founding_places` with the subscriptions on the founding
   prices: a restored database can have lost places, and the count would then read too high.
   Inspect `outbox_events` and `billing_duplicate_subscriptions` for pending cancellations,
   refunds or other stale billing jobs. A `billing.dispute-alert` row, restored or
   queued by a resent event, sends its chargeback alert when the worker starts, perhaps a second
   time. Resolve any mismatch before starting the worker or reopening the app.

### The file store

Restore the files from the same backup run as the database. Even then, a file uploaded in the hour
before the backup can be named by the database but missing from the store: the store comes back as
its newest hourly metadata copy.

Garage's directory belongs to root, and the deploy user from [Deploy](deploy.md) has no `sudo`. The
`docker` group lets it run a command as root in a throwaway container, so define `as_root` once in
the shell you restore from:

```sh
as_root() { docker run --rm -v "$PWD:/app:z" -w /app docker.io/library/alpine:3 "$@"; }
```

1. Stop Garage and the bundled backup before moving the directory. A running backup would keep
   reading the old directory through its mount at `/run/files`.

   ```sh
   deno task compose stop garage backup
   as_root mv .volumes/garage .volumes/garage-before-restore
   ```

2. List the file store's snapshots, and choose the one whose time matches the database's. Skip any
   snapshot tagged `incomplete`:

   ```sh
   deno task compose run --rm backup restic snapshots --host <project> --tag files
   ```

3. Restore it into a new directory:

   ```sh
   mkdir restored-files
   deno task compose run --rm -v "$PWD/restored-files:/restored:z" backup \
     restic restore <snapshot id> --target /restored
   ```

4. Put the blocks back, and the saved metadata copy in place of Garage's database, then start
   Garage. If an older backup holds more than one folder under `meta/snapshots`, check its
   `db.sqlite` with `sqlite3 ... "PRAGMA integrity_check"` and use the previous folder if the newest
   is damaged:

   ```sh
   as_root mkdir -p .volumes/garage/meta
   as_root mv restored-files/run/files/data .volumes/garage/data
   as_root cp "$(ls -d restored-files/run/files/meta/snapshots/* | tail -n 1)/db.sqlite" \
     .volumes/garage/meta/db.sqlite
   as_root chown -R root:root .volumes/garage && as_root rm -r restored-files
   deno task compose up -d garage
   ```

5. Open a restored attachment in the app. If `backup` is absent from `COMPOSE_PROFILES`, as
   when you use your own backup tool, leave it off and skip the restart and mount check. Otherwise,
   recreate the backup container so it mounts the restored directory.

   ```sh
   deno task compose up -d --no-deps --force-recreate backup
   ```

   Check that these commands print the same device and inode numbers for the restored blocks:

   ```sh
   as_root stat -c '%d:%i' .volumes/garage/data
   deno task compose exec backup stat -c '%d:%i' /run/files/data
   ```

   The backup runs on startup. Until Garage writes its first hourly metadata snapshot, the run
   fails and is retried every hour. Only after the checks pass, delete the old directory with
   `as_root rm -r .volumes/garage-before-restore`.

Nothing else of `meta` is needed: Garage starts a fresh layout and finds the blocks by their hash.

## On a new server

Keep the backup off until the restore is done. A new server's backup would save its empty database
into the same repository every day, and after seven runs the clean-up deletes the old server's
newest snapshot.

1. Deploy with `backup` taken out of `COMPOSE_PROFILES`. The deploy creates empty tables and new
   web push keys.
2. Restore the database as above, up to step 5. Choose the last snapshot from before the old server
   failed.
3. Put the old web push keys back, so browsers that were subscribed can subscribe again after they
   sign in. This assumes the SSH user is uid 1000, as the containers are:

   ```sh
   mkdir -m 700 restored-keys
   deno task compose run --rm -v "$PWD/restored-keys:/restored:z" backup \
     restic dump --host <project> --tag vapid --target /restored/vapid.json latest /vapid.json
   mv restored-keys/vapid.json infra/configs/vapid.json && chmod 600 infra/configs/vapid.json
   rmdir restored-keys
   ```

4. Finish the database restore from step 6.
5. Restore the file store as above through step 4, from the same night as the database.
   Open a restored attachment in the app.
6. Put `backup` back into `COMPOSE_PROFILES` and deploy again. The deploy starts the backup, so
   go straight to the mount check in [The file store](#the-file-store) step 5 before deleting
   the old directory.

## From a copy made by another tool

The steps above read restic snapshots. With a copy your own tool made, as
[Using your own backup tool](backups.md#using-your-own-backup-tool) says, first take `db.dump` and
`vapid.json` from your tool into the app's directory, then:

1. Set the database aside, as [Restore](#restore) steps 1 and 2 say.
2. Load the dump into the empty database:

   ```sh
   deno task compose cp ./db.dump db:/tmp/db.dump
   deno task compose exec -T db pg_restore --no-owner --exit-on-error --single-transaction \
     -d <db> /tmp/db.dump
   deno task compose exec -T db rm /tmp/db.dump
   ```

   Then end every session and token in it, as `backup restore` does by itself. The app must not
   start before this command succeeds. It is safe to run again:

   ```sh
   deno task compose exec -T db psql -X -d <db> < infra/backup/end-access.sql
   ```

3. Put the web push keys back, owned by uid 1000, as the containers are:

   ```sh
   sudo install -m 600 -o 1000 -g 1000 vapid.json infra/configs/vapid.json
   ```

4. Compare access and block people again, as [What a restore undoes](#what-a-restore-undoes) says,
   before the app starts.
5. Keep the worker stopped. Follow [Restore](#restore) steps 6 and 7, including migrations,
   mail reconciliation and payment recovery, before starting it last.
6. Put the file store back as [The file store](#the-file-store) steps 1, 4 and 5 say, with your
   copy in place of `restored-files/run/files`: the blocks go to `.volumes/garage/data`, and the
   newest `meta/snapshots/*/db.sqlite` to `.volumes/garage/meta/db.sqlite`. Leave out the
   `rm -r restored-files` there, and delete your copy once the files have proven right.

To rehearse, load the dump into a spare database instead, as
[Rehearse a restore](#rehearse-a-restore) says, with the `pg_restore` line above and
`-d <db>_restore_test`.

## What a restore undoes

The database goes back to the moment of the backup. The restore ends what could let someone in
from then: sessions, view-as sessions, every kind of token, connected apps, unfinished codes,
password resets, sign-ups and email changes, open invitations and push subscriptions
(`infra/backup/end-access.sql`). People sign in again, and make new tokens and
invitations. A guest who never added a way to sign in cannot come back to their account.

The same step advances each group's sync position. After sign-in, devices with an old copy
[read the group again](offline-data.md) and receive live updates without a page reload.

These changes made after the backup are lost, and nothing puts them back by itself:

- a person blocked, or given a lower role
- a person removed from a group, or given a lower role in it
- a changed password: the old one works again
- a passkey, a sign-in method or an authenticator app added or removed
- an app's credentials deleted
- an account or a group deleted
- a newsletter unsubscribe (the comparison below does not show it)

To find them, compare the restored database with `<db>_before_restore` before you start the app
(step 6) or at the latest before you drop it (step 7):

```sh
access() {
  deno task compose exec -T db psql -X -At -v ON_ERROR_STOP=1 -d "$1" -c "
    SELECT 'user ' || id || ' role=' || role || ' blocked=' || (blocked_at IS NOT NULL)
        || ' deleted=' || (deleted_at IS NOT NULL) FROM users
    UNION ALL SELECT 'group ' || id || ' deleted=' || (deleted_at IS NOT NULL) FROM groups
    UNION ALL SELECT 'member of ' || group_id || ' user=' || user_id || ' role=' || role
        FROM group_members
    UNION ALL SELECT 'sign-in of ' || user_id || ' ' || method || ' key=' || id || ' changed='
        || updated_at FROM auth_keys
    UNION ALL SELECT 'authenticator of ' || user_id || ' since=' || created_at FROM user_totp
    UNION ALL SELECT 'app of ' || user_id || ' ' || id FROM app_credentials
    ORDER BY 1" </dev/null
}
diff <(access "<db>_before_restore") <(access "<db>")
```

The first difference is the `Compose command` line the task prints, which is not a change. A line
with `<` is how it was before the restore, and one with `>` is how it is now. A backup from
an older version can lack a table or a column: leave its line out of the query for both. On a new
server there is no `<db>_before_restore`, so ask the people who run the product and its groups.

Then make the changes again:

1. Block people and take roles away before you start the app, so nobody gets in first:

   ```sh
   deno task compose exec db psql -d <db> \
     -c 'UPDATE users SET blocked_at = now() WHERE id IN (<user ids>)' \
     -c 'UPDATE users SET role = 1 WHERE id IN (<user ids>)'
   ```

2. Start the app. Remove group members, change group roles and delete accounts, groups and app
   credentials in the app and the admin app.
3. Ask everyone whose password or sign-in methods changed to change them again.

### After a break-in

1. Choose a snapshot from before the break-in, and never restore it with `--keep-sign-ins`.
2. Compare and block as above, before you start the app. Do not trust `<db>_before_restore` alone:
   the intruder could change it. Check every person whose role is above 1.
3. Put new values for `AUTH_COOKIE_SECRET` and `AUTH_PEPPER` in the env file, and replace every
   other key the intruder could have read. With a new `AUTH_PEPPER` no old password works, so
   everyone sets a new one with **Forgot your password?**. Check first that the server can send
   mail. No authenticator code works either: see
   [After a new AUTH_PEPPER](#after-a-new-auth_pepper).
4. Restart Valkey as in step 6, then [deploy](deploy.md) instead of `deno task compose up -d`, so
   the new values reach the server.
5. Ask people to check their passkeys and other ways to sign in, and to remove any they do not know.

### After a new AUTH_PEPPER

The stored authenticator secrets are encrypted with a key made from `AUTH_PEPPER`. After it is
replaced or lost, the API starts and logs an error that names `AUTH_PEPPER`, and refuses every code
from an authenticator app set up before. Each person with two-factor on:

1. Sets a new password with **Forgot your password?**, which leaves two-factor on.
2. Signs in with a recovery code in place of the authenticator code.
3. Turns two-factor off with the new password, then sets it up again.

Someone without a recovery code needs an operator with a higher role to turn their two-factor off in
the admin app. Operators need a recovery code of their own: the admin app's sign-in takes only
authenticator codes, so they do these steps in the main app first.

The error can come back at later starts while secrets encrypted with the old value remain. A start
that logs it encrypts nothing more: a secret stored by a version that did not encrypt them stays
readable in the database and keeps working.

Backups made before the version that encrypts these secrets still hold them readable. Keep them as
safe as the env file, and delete them when you no longer need them.

## Rehearse a restore

Restore into a spare database once, so you know the backup can be read before you need it.

1. Create the spare database:

   ```sh
   deno task compose exec db psql -d postgres -c 'CREATE DATABASE "<db>_restore_test"'
   ```

2. List the snapshots and restore one into it:

   ```sh
   deno task compose run --build --rm backup restore
   deno task compose run --build --rm -e PGDATABASE=<db>_restore_test backup restore <snapshot id>
   ```

   To check the sessions and tokens too, add `--keep-sign-ins` after the id. Never start the app on
   that database.

3. Compare its tables with the live database's. The list must match:

   ```sh
   deno task compose exec db psql -d <db>_restore_test -c '\dt'
   ```

4. Drop it:

   ```sh
   deno task compose exec db psql -d postgres -c 'DROP DATABASE "<db>_restore_test"'
   ```

`deno task test:backup` runs the same backup and restore against a throwaway Postgres, and CI runs
it on every pull request.

## Next

- [Backups](backups.md)
- [Deploy to a server](deploy.md)
