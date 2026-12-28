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

3. List this project's database snapshots:

   ```sh
   deno task compose run --rm backup restore
   ```

4. Choose one by its date. The newest is not always right: a snapshot made after the damage holds
   the damage.
5. Restore it by its id. It names the snapshot and its time before it changes anything:

   ```sh
   deno task compose run --rm backup restore <snapshot id>
   ```

6. Restart Valkey, so the cache holds nothing newer than the database:

   ```sh
   deno task compose restart kv
   ```

   If you use Stripe, [recover payments](#recover-payments) before starting the full stack.
   Newer migrations are applied as on any start:

   ```sh
   deno task compose up -d
   ```

7. When the restored data has proven right, drop `<db>_before_restore` by hand.

### Recover payments

For a real database restore only. Never send live events to a rehearsal. Keep users out and the
worker stopped until the checks below pass. Nobody needs to pay again.

1. In the app's Stripe account and mode, list events from **before the database dump began**
   through now, including successful deliveries. The snapshot can predate a successful write.
   Include `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `checkout.session.completed`,
   `checkout.session.async_payment_succeeded` and `charge.refunded` for this app.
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
   With a founding rate, compare `billing_founding_places` with the subscriptions on the founding
   prices: a restored database can have lost places, and the count would then read too high.
   Inspect `outbox_events` and `billing_duplicate_subscriptions` for pending cancellations,
   refunds or other stale billing jobs. Resolve any mismatch before starting the worker or
   reopening the app.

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

2. List the file store's snapshots, and choose the one whose time matches the database's:

   ```sh
   deno task compose run --rm backup restic snapshots --host <project> --tag files
   ```

3. Restore it into a new directory:

   ```sh
   mkdir restored-files
   deno task compose run --rm -v "$PWD/restored-files:/restored:z" backup \
     restic restore <snapshot id> --target /restored
   ```

4. Put the blocks back, and the newest metadata copy in place of Garage's database, then start
   Garage:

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

   The backup runs on startup and can skip files until Garage writes its first hourly metadata
   snapshot. Only after the checks pass, delete the old directory with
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
3. Put the old web push keys back, so people's push subscriptions keep working. This assumes the SSH
   user is uid 1000, as the containers are:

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

3. Put the web push keys back, owned by uid 1000, as the containers are:

   ```sh
   sudo install -m 600 -o 1000 -g 1000 vapid.json infra/configs/vapid.json
   ```

4. Finish as [Restore](#restore) steps 6 and 7 say.
5. Put the file store back as [The file store](#the-file-store) steps 1, 4 and 5 say, with your
   copy in place of `restored-files/run/files`: the blocks go to `.volumes/garage/data`, and the
   newest `meta/snapshots/*/db.sqlite` to `.volumes/garage/meta/db.sqlite`. Leave out the
   `rm -r restored-files` there, and delete your copy once the files have proven right.

To rehearse, load the dump into a spare database instead, as
[Rehearse a restore](#rehearse-a-restore) says, with the `pg_restore` line above and
`-d <db>_restore_test`.

## Rehearse a restore

Restore into a spare database once, so you know the backup can be read before you need it.

1. Create the spare database:

   ```sh
   deno task compose exec db psql -d postgres -c 'CREATE DATABASE "<db>_restore_test"'
   ```

2. List the snapshots and restore one into it:

   ```sh
   deno task compose run --rm backup restore
   deno task compose run --rm -e PGDATABASE=<db>_restore_test backup restore <snapshot id>
   ```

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
