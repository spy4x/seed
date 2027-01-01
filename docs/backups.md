# Backups

How to turn on the daily backup of the database, the web push keys and the file store, and what to
do when it fails. If you back up with a tool of your own instead, read
[Using your own backup tool](#using-your-own-backup-tool) for what it must save.

**You need:**

- A deployed server ([Deploy to a server](deploy.md)).
- A bucket at an S3-compatible provider, away from the server.

## What it saves

With `backup` in `COMPOSE_PROFILES`, a `backup` container saves into a
[restic](https://restic.net) repository when it starts and every 24 hours after:

- the database, as a full `pg_dump`;
- the web push keys, `infra/configs/vapid.json`, which exist on the server only;
- with `files` in `COMPOSE_PROFILES`, the bundled file store ([Files](files.md)), including
  Garage's data blocks and its newest settled hourly copy
  of its metadata.

restic encrypts each snapshot and stores only what changed since the last one. It keeps every
snapshot of the last two days, then one per day for a week, one per week for a month and one per
month for half a year.

Nothing else is saved. Valkey is a cache. The env file is not in the backup: keep your own copy,
since the file store's key is in it. A product on another S3 store relies on that store's own
backups.

The profile is off until you set it up, so a new product has no backup before these steps.

## Set it up

1. Create a bucket for the repository, at a provider that is not the server. Use one repository per
   project.
2. Create a key that may read, write and delete in that bucket only.
3. Turn on versioning or object lock for the bucket, if the provider has it. The key sits on the
   server, so whoever takes the server could otherwise delete the backups.
4. In `infra/envs/.env.prod`, add `backup` to `COMPOSE_PROFILES` and set:

   | Variable                              | What it is                                                                 |
   | ------------------------------------- | -------------------------------------------------------------------------- |
   | `BACKUP_RESTIC_REPOSITORY`            | The repository's address, such as `s3:https://s3.example.com/app-backups`. |
   | `BACKUP_RESTIC_PASSWORD`              | A long random password that encrypts the repository.                       |
   | `S3_BUCKET_BACKUPS_ACCESS_KEY_ID`     | The bucket key's id.                                                       |
   | `S3_BUCKET_BACKUPS_SECRET_ACCESS_KEY` | The bucket key's secret.                                                   |

5. Keep a copy of `BACKUP_RESTIC_PASSWORD` away from the server. Without it no snapshot can be
   read.
6. Deploy. The container creates the repository on its first run:

   ```sh
   deno task deploy
   ```

7. On the server, in the app's directory, check that a snapshot is there:

   ```sh
   deno task compose run --rm backup restic snapshots
   ```

8. Rehearse a restore once, as [Restore from a backup](restore.md#rehearse-a-restore) says.

An `sftp:` address does not work: the image has no SSH client, and Compose passes an S3 key only.
Each snapshot carries `PROJECT` as its host, and the clean-up, the list and the restore look at
that project's snapshots only.

## Weekly readback

After the first complete scheduled backup, the service runs `restic check --read-data-subset=1/20`.
It checks the repository structure and reads one group of packs. At the first complete scheduled
backup at least seven days later it reads the next group, cycling through all 20.
A group can be empty, especially in a small repository. The
`backup-state` volume keeps the time and group across deploys. Manual backups leave them alone.
The check can incur download charges and cannot replace a [restore rehearsal](restore.md#rehearse-a-restore).

If the check fails, `BackupCheckFailed` fires separately from daily backup health. Read
`deno task compose logs backup` for the restic error. Check access to the bucket and investigate
any damaged packs before relying on a restore. To read every pack, run
`deno task compose run --rm backup restic check --read-data`. The service retries the same group
the following week. Only a successful scheduled check clears the failure while the metric is retained.

## When the backup is unhealthy

`docker ps` shows the container as unhealthy when the last complete backup is more than two days
old. The `BackupMissing` alert ([stack.md](stack.md#alerts)) sends the same news to ntfy, and
`BackupNeverSucceeded` does for a backup that has never completed.

1. Read why the run failed:

   ```sh
   deno task compose logs backup
   ```

2. Find the message below and act on it.

| Message                                                   | What it means                                                                                                                    |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| "The repository is locked by another restic process."     | A run killed half-way left its lock. Every run removes stale locks first, so the retry after an hour succeeds without your help. |
| "No repository answers at the address yet; creating one." | Expected on the first run only. Later, check `BACKUP_RESTIC_REPOSITORY`.                                                         |
| "The repository could not be read"                        | A wrong password, a wrong key or a network failure. restic's own message is above it.                                            |
| "Waiting for Garage's first metadata snapshot."           | Expected once on a new install. The service tries again in an hour.                                                              |

With the `files` profile, a run counts as complete only when Garage's `data` directory exists, a
folder under `meta/snapshots` holds a nonempty `db.sqlite` that has not changed for two minutes, and
that file stays unchanged while restic copies it. Newer folders that are still being written, empty,
or created during the copy are excluded. Allow an hour for Garage's first snapshot. If it is
missing, check Garage's logs and permissions on `.volumes/garage`.
While `meta/snapshots` is empty, the service's first run after a start logs no failure, so it raises
no alert. A second miss an hour later does, and so does every other fault of the store at once.

The service retries after an hour if the store is incomplete, the chosen snapshot changed during the
copy or the repository was locked. Other failures are retried after 24 hours. A lock
is stale at once when its process is gone from the same container, and 30 minutes after its last
refresh when it comes from another container, such as the one before a deploy.

The snapshots a failed run did save are tagged `incomplete`. They are kept at one per day for a
week, one per week for a month and one per month for half a year, so hourly retries do not fill the
repository. A run that was killed, or could not tag them, leaves them untagged until the next
complete run thins them with the rest.

Remove stale locks by hand only when you know no other backup runs. This removes the same stale
locks and no others:

```sh
deno task compose run --rm backup restic unlock
```

The alert resolves by itself 14 days after the last complete backup, because the bundled
VictoriaMetrics keeps 14 days of data. A "resolved" with no new `Backup done.` line in the log
means the backup is still broken. A project that never turned the profile on gets no alert.

## Using your own backup tool

You can leave the `backup` profile off and save the server with a tool you already run, such as
borg, your host's snapshots or a restic job of your own. Run every command below on the server, in
the app's directory. `<db>` is `DB_NAME` from the env file. A deploy with pending migrations then
needs `--allow-no-backup`
([Pending migrations need a backup](deploy-updates.md#pending-migrations-need-a-backup)). Your tool
must save:

1. **The database**, as a `pg_dump` in Postgres's custom format, which `pg_restore` can load. Write
   it inside the `db` container, then copy it out, since `deno task compose` prints its own lines
   on the terminal and would corrupt a dump sent there:

   ```sh
   deno task compose exec -T db pg_dump --format=custom -d <db> -f /tmp/db.dump
   deno task compose cp db:/tmp/db.dump ./db.dump
   deno task compose exec -T db rm /tmp/db.dump
   chmod 600 db.dump
   ```

   Let your tool save `db.dump`. It holds every user's data, so only its owner may read it.
   Do not copy `.volumes/postgres19` while the database runs: the files change under the copy, and
   it may not start again.
2. **The web push keys**, `infra/configs/vapid.json`. They exist on the server only. Without them,
   every push subscription stops working.
3. **The bundled file store** ([Files](files.md)): `.volumes/garage/data`, which holds the files,
   and `.volumes/garage/meta/snapshots`, where Garage writes a copy of its metadata every hour.
   Leave out the rest of `.volumes/garage/meta`: that database changes under a copy. The folders
   belong to root, so your tool must read as root. A product on another S3 store relies on that
   store's own backups instead.
4. **The env file**. It holds the file store's key, and no backup on the server saves it. It stays
   on your machine as `infra/envs/.env.prod`, and every deploy copies it to `infra/envs/.env` on
   the server ([Deploy to a server](deploy.md#the-env-file)). Keep a copy of it away from the
   server.

Valkey (`kv`) is a cache: it need not be saved.

Rehearse a restore once, as
[Restore from a backup](restore.md#from-a-copy-made-by-another-tool) says, so you know your copy
can be read before you need it.

The backup alerts watch the bundled container only. Give your own tool an alert of its own,
or a failed backup goes unnoticed.

## Next

- [Restore from a backup](restore.md)
- [Files](files.md)
