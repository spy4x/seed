# Deploy an update

How every deploy after the first works, how to roll back, and the one-time steps for a server
deployed with an older Seed.

**You need** a server deployed once as [Deploy to a server](deploy.md) says.

To deploy every push to `main` from CI instead of by hand, see
[Deploy on every push to main](woodpecker-ci-setup.md#deploy-on-every-push-to-main).

## Deploy

1. Commit or stash your changes. The deploy stops when the working tree has uncommitted changes,
   untracked files included, and lists them.
2. Deploy from your machine:

   ```sh
   deno task deploy
   ```

To deploy another env file than `infra/envs/.env.prod`, name it; it must live under `infra/`:

```sh
deno task deploy infra/envs/.env.staging
```

For Seed's own demo (`DEMO_MODE=true` and `AGENTS.seed.md` in HEAD), or any environment that sets
`HOURLY_GATE=<instance>`, use the workstation with
[the hourly check](woodpecker-ci-setup.md#the-hourly-check-on-seed-main). Deploy a clean main
commit. When `HOURLY_GATE=<instance>` is set, the deploy reads only the `HOURLY_*` keys from
`~/.config/seed-hourly/<instance>.env`, clears ambient `HOURLY_*` shell variables, and checks that
exact commit before SSH and again after the server lock. If the scheduler is busy, the pass is
older than 24 hours or either provider cannot confirm it, wait for a fresh pass and retry. The copy
uses a temporary checkout (plus `apps/mpa/changelog.json` when present) and sends the env file
separately. Local edits and `--allow-dirty` cannot override this check. To roll back deploy gating,
remove `HOURLY_GATE` from the env file.

Every deploy sends a private copy of the env file it validated after taking the server lock.
Edits during the copy take effect on the next deploy. The deploy removes the temporary copy
on success or failure.

For other deployments, `--allow-dirty` sends uncommitted changes. The server then runs code
that matches no commit:

```sh
deno task deploy --allow-dirty
```

| Variable         | What it does                                                          | Default |
| ---------------- | --------------------------------------------------------------------- | ------- |
| `SSH_TO_SERVER`  | The SSH destination: `user@host`, or a `Host` alias from your config. | none    |
| `PATH_ON_SERVER` | The app's directory, absolute or relative to the SSH user's home.     | none    |
| `DENO_ON_SERVER` | The command that runs Deno on the server, after `~/.deno/bin`.        | `deno`  |

The deploy stops when one of the first two is empty.

## What a deploy does

- It waits for other deploys to the same directory, including those from CI. Check the
  [server lock requirements](deploy.md) before updating an older server.

- If the `.age` file is newer and you have no age key, the deploy warns and uses your local env
  file. With a key, it stops if it cannot compare the files or if values differ. It names the
  variables that differ. Save local edits before running `deno task env:decrypt`, which overwrites
  the plain files.
- It refuses an env file that does not set `ENV=prod`. It also refuses one where a secret is empty
  or equals the public value of `infra/envs/.env.example`, or is a service's built-in password
  (`GRAFANA_PASS=admin`), and names each. Keep the example file: the check reads it.
- It refuses `MPA_DOMAIN` without the `mpa` profile in `COMPOSE_PROFILES`, since the links the app
  mails would lead nowhere, and the profile without `MPA_DOMAIN`, since the website would not
  start.
- It refuses `admin` in `COMPOSE_PROFILES` without `ADMIN_DOMAIN`, since the admin app has no host
  to answer on, and warns when `ADMIN_DOMAIN` is set without `admin`.
- It copies your checkout to a staging directory beside the app's, `<PATH_ON_SERVER>.next`, and the
  env file to `infra/envs/.env` in it, readable by the deploy user only. The staging directory
  stays between deploys, so each copy sends only what changed; it costs one more copy of the source
  on the server's disk.
- It builds the images there and checks the staged migration files against the running database.
  The check runs no pending SQL and starts no dependencies. A first install with no database
  container or data directory skips it. If the database is stopped or unreachable, start it from
  the live release before retrying. When files are pending, it
  [backs up the database](#pending-migrations-need-a-backup) first. A failed build, check or backup
  leaves the live files and services alone.
- On Docker with the Deno runtime, a verified count of zero lets the deploy try a replacement
  for the website or SPA. It skips this on a first install, with no public front, with
  `CATALOG=true`, or if a Compose dry run cannot confirm that the database, Garage (when enabled)
  and network will stay up. These cases use the usual start below.
  Otherwise it starts and probes a candidate from the staging directory, then moves public
  reads to it. Sign-in, writes and the API stay live and may be briefly unavailable during the
  restart. If the candidate or switch fails, the deploy stops before copying the live files.
  See [proxy requirements and routes](stack.md#recreating-the-live-containers-without-404s).
- With pending migrations on Docker and Deno and a website or SPA, plan for downtime. Under
  the deploy locks, after the backup check, the deploy verifies a
  [temporary 503 response](stack.md#maintenance-during-an-incompatible-migration) before it
  stops the API and worker and copies files. It treats every pending file as incompatible.
  If an earlier deploy left a candidate serving, the response takes its place and the candidate is
  removed. A website or app that is already down does not stop the deploy, as long as the proxy
  answers. A host changed in this release is covered at its new address only, and the old one is
  not protected. Do not change the project name or turn a front off in the same release.
  Other runtimes and engines start directly without this protection.
- It switches the app's directory to the new files. Every server file that differs is replaced, one
  edited on the server included, and files your checkout no longer has are deleted. Env files, the
  web push keys and `.volumes` are never touched, and the env file is copied in.
- It creates the web push keys (`infra/configs/vapid.json`) on the server when they are missing. It
  never sends yours and never replaces existing ones.
- A changed settings file in `infra/configs/` recreates only the services that mount it, since each
  names the file's hash in a label. The first deploy with these labels recreates all of them once.
- It starts the product first: the database, PgBouncer, Valkey, the migrations, the API, the worker
  and the SPA (unless `SPA=false`), and the file store (Garage), the website and the admin app when
  their profiles are on. Everything else, such as monitoring, starts after. When a deploy recreates
  the database container, Compose stops PgBouncer first and starts it again once Postgres is
  healthy, so PgBouncer never keeps a cached failed DNS lookup for `db`. The migration service
  checks history again under the migration lock before applying pending files. A failure here
  stops the deploy after the switch and can leave the API down.
- Once the product is healthy and live traffic is restored, it stops and removes running containers
  whose profile was removed from `COMPOSE_PROFILES` while keeping `.volumes/*`.
- When the product does not start (say the API stops once while it boots), the deploy starts it
  again every 10 seconds for up to 2 minutes. It does not retry after a failed migration or build.
  After a failed migration, or when the 2 minutes are over, it starts the website, the SPA and the
  admin app on their own, so they are not left down, and the deploy still fails. The same happens in
  development with `deno task compose up -d`.
- If a copy, migration or start fails under maintenance, fix the cause and retry
  `deno task deploy` with the same env file.
  It verifies the existing response even with zero files pending. After a successful start it
  checks the live fronts and API through the proxy before removing maintenance. If the final public
  check fails, the route is already gone. Check the proxy and
  [verify recovery by hand](stack.md#maintenance-during-an-incompatible-migration).
- For a candidate, the deploy checks the live release through the proxy before moving
  reads back and removing the candidate. If the start or this check fails, the candidate keeps
  serving. Fix the failure and deploy again. The retry keeps the existing switch until the live
  start succeeds. To finish by hand once the app is healthy, run `deno task staged finish` in the
  live directory. If the final check after removing the routes fails, check the live app directly.
- Once the app is up, it removes the images older builds left untagged (`image prune --force`,
  with the engine `CONTAINER_PROVIDER` names), so they do not fill the disk. On Docker only images
  Compose built are removed, never one pulled by digest, such as those CI uses on the same host.
  Images of services whose profile is off stay. A failed prune prints a warning and the deploy
  still succeeds.

- After the start it waits, up to 7 minutes, until the product's health checks stop reporting
  `starting`. A product service that is then `unhealthy` or still `starting` fails the deploy
  (`Not up: api (unhealthy).`), and the containers stay running; `deno task compose logs <service>`
  shows why. Optional services, such as the backup, are never waited for. The same wait runs in
  development after `deno task compose up -d`.

When a monitoring container cannot start, the product already runs the new version. The deploy
still fails, and its last lines name the services that are not up. With `podman-compose`, see the
[Deploy reference](deploy-reference.md).

A deploy never restarts the proxy. To restart the existing container on the server, run
`docker restart traefik` or `podman restart traefik`.

## If “Starting the app” fails

The live directory already contains the new files. Some old containers may still be running.
An SSH failure alone does not tell you whether a migration failed. In the app directory on the
server, run `deno task compose ps --all` to see running and stopped services and
`deno task compose logs migrate` to check the migration result.

If a migration failed, the API and worker may be down even if the website, SPA or admin app
started separately. If maintenance was active, it keeps serving 503. Fix the cause and retry
`deno task deploy` from your checkout with the same env file. Use that file for a
[rollback](#roll-back) too. First check that the older code works with the current database.
A code rollback leaves applied migrations in place.

## Pending migrations need a backup

With `backup` in `COMPOSE_PROFILES`, the deploy runs one backup before it applies pending
migrations, and stops when that backup fails. With nothing pending it makes none.

With `backup` off, a deploy with pending migrations stops and says that there will be no new
backup. If you [use your own backup tool](backups.md#using-your-own-backup-tool), check that its
last copy is recent, or make one now, then allow this one deploy:

```sh
deno task deploy --allow-no-backup
```

The flag does not replace a bundled backup that is on, and `--allow-missing-migrations` never
implies it.

The deploy keeps its lock during the backup. Another deploy to the same directory waits up to 30
minutes, then stops without changing anything. After a longer backup, run that deploy again.

## Roll back

The commands below assume production. For another target, pass the original env file to every
`deno task deploy` command. Omitting it selects `infra/envs/.env.prod`.

Rolling back code never reverses migrations or Valkey changes. Read traps 10, 11, 14 and 15 in
[the handoff](handoff.md#traps-in-this-codebase) first. Check that the older code can use today's
schema and data, including revoked tokens and queued jobs.

Keep the current deploy and migration tools. An old checkout can predate the guard entirely.
Keep today's plain `infra/envs/.env.prod` and encrypted `infra/envs/.env.prod.age`. The commands
below leave both in place. If the plain settings need refreshing, decrypt the current encrypted
file before deploying. Never decrypt a previous revision's settings for a rollback.
From a clean, guarded revision, make a rollback branch and restore the older application and its
migration files. For example, replace `<commit>` with the target revision:

```sh
git switch -c rollback
git restore --source=<commit> --staged --worktree -- apps libs i18n
git restore --source=HEAD --staged --worktree -- 'apps/**/dockerfile*' libs/server/db/postgres-env.ts
git diff --cached --stat
deno task check
git commit -m "fix: restore the previous application"
```

For Seed's demo, merge the rollback through review and check out its tested main commit first.

Resolve compatibility problems before deploying. Keep the guarded `infra/`, manifest, lockfile
and image builds. If you are restoring a database copy, follow the steps below before deploying.
Otherwise run `deno task deploy`. If the check lists missing migrations, restore any
accidentally omitted files. Review each intentional omission against the live schema. Only when
the old code is safe with every change, run `deno task deploy --allow-missing-migrations` for
that deploy. The flag allows missing files only. Edited or renamed migrations still fail, and
pending files still run at startup. Prefer a forward fix if compatibility is uncertain.

### Restore the copy from before the migrations

When the older code cannot use today's schema, go back to the database as it was before the
migrations. **This loses every write made since that copy**, so prefer a forward fix.

1. Find the copy. In the failed or unwanted deploy's output, under "Checking migrations", it is the
   first `snapshot <id> saved` after `Dumping <db>.` Without that output, list the database
   snapshots on the server, in the app's directory:

   ```sh
   deno task compose run --build --rm backup restore
   ```

   Choose the last one from before the migrations ran. The newest can be wrong: the backup service
   also saves one whenever it starts, which can be right after the migrations.
2. Keep users out and pause other deploys. Follow [Restore](restore.md#restore) steps 1 to 5 with
   that id. For your own tool's copy, follow
   [its steps](restore.md#from-a-copy-made-by-another-tool) 1 to 3 instead. Then restart Valkey as
   step 6 of Restore says, but **skip its `migrate`**: the server still has the new files and would
   apply them again.

   The copy also brings back old access: people blocked, demoted or removed since then have it
   again. The first deploy starts the API, so compare access and block people again now, as
   [What a restore undoes](restore.md#what-a-restore-undoes) says. Files deleted since the copy stay
   missing until you put [the file store](restore.md#the-file-store) back too.
3. [Reconcile mail](restore.md#reconcile-mail). If you use Stripe, resolve stale billing jobs in
   `outbox_events` now. Keep every worker stopped until recovery is verified. Stop on any error.
4. Make the rollback branch above. Before deploying, add `profiles: [rollback-hold]` directly
   under `worker:` alongside `build:` in `infra/compose/compose.prod.yml`. Commit this change
   separately and save its commit id. Make sure neither `rollback-hold` nor `*` is in
   `COMPOSE_PROFILES` in your shell or production settings. Check the services locally:

   ```sh
   docker compose --env-file infra/envs/.env.prod \
     -f infra/compose/compose.shared.yml \
     -f infra/compose/compose.prod.yml config --services
   ```

   Proceed only if the list includes `migrate` and `api` and omits `worker`. Run `deno task deploy`.
   The restored database has no record of the removed migrations, so it needs no
   `--allow-missing-migrations`.
5. If you use Stripe, [recover payments](restore.md#recover-payments) on the rolled-back API.
   The worker can cancel or refund a subscription if it runs against stale records.
6. Once mail and payment checks pass, revert only the temporary profile commit on the rollback
   branch with `git revert <commit-id>`. Repeat the service check and confirm `worker` is back.
   Run `deno task deploy` again. Watch the first worker runs before letting users back in and
   resuming other deploys.

## A server deployed with an older Seed

Do these once, before or right after its next deploy.

1. A server that runs Podman: set `CONTAINER_PROVIDER=podman` in its env file. Without it the
   deploy runs Docker, fails at "Starting the app", and the old containers stay up.
2. To stop serving the dashboard at `proxy.<DOMAIN>`, recreate the proxy on the server.
   A restart keeps the old configuration. Run this only from the project root that started
   Traefik, after updating its proxy file. Another project uses a different certificate folder.

   ```sh
   deno task proxy:stop && deno task proxy:start
   ```

3. When the deploy stops at "Starting the app" naming a port, something else on the server holds
   it. Set the variable it names, such as `GRAFANA_HOST_PORT`, to a free `127.0.0.1:<port>` and
   deploy again. The new files are on the server, but no container was changed before the stop.
   Restart none of them until a deploy succeeds: they still mount the code from the app's
   directory, so a restart runs the new code on the old image. The containers that deploy creates
   run the code in their image, so a later stopped deploy leaves them on their old code.
4. A server that ran an older Postgres stops at "Starting the app" too, in the same state. Move the
   data with `deno task db:upgrade` on the server, as
   [the Postgres upgrade guide](postgres-upgrade.md) says.
5. An env file keeps its own `WORKER_MEM_LIMIT`, `256M` in an older one. The worker still starts,
   but a phone photo can need more than that, and it is refused after two runs. Set
   `WORKER_MEM_LIMIT=1G`, or `512M` on a small server, and deploy again:
   [Memory](file-uploads.md#memory) says what each value fits.

That first deploy also recreates the project's network, so it removes and recreates every container
of the project, the database included. Expect a short outage of everything, not the usual restart
of the app. Data is kept: it lives in `.volumes`.

The base image is now named `<PROJECT>/deno-base`. Remove the old one when you like:

```sh
docker image rm app/deno-base:<version>
```

## Next

- [HTTPS certificates](certificates.md)
- [Publish a release](releases.md)
- [Backups](backups.md)
