# Run the local stack

This page gets Seed running on your machine, with demo data, and shows how to reset it.

You need:

- [Deno](https://deno.com) 2.
- Docker, or Podman (see [Use Podman](#use-podman)).
- A clone of your product's repository.

## Start the stack

1. Prepare the clone. It asks for the project's name:

   ```sh
   deno task init
   ```

2. Start the stack:

   ```sh
   deno task dev
   ```

3. Open http://app.localhost and sign up. Until the SPA's container is healthy, which takes up to a
   minute after a build, Traefik has no route to it and the page answers 404. Wait, or watch
   `deno task compose ps` until `spa` says `healthy`.

`init` first checks that Docker, or Podman, is installed and running, and stops with what to
install or start when neither is. On a fresh clone it takes Podman when Docker does not answer and
Podman does. Then it copies `infra/envs/.env.example` to `infra/envs/.env` and replaces every
placeholder secret with a random one. It also creates the web push keys in
`infra/configs/vapid.json`, and records the Seed commit in `.seed/commit`
([Start a product](products.md#start-a-product)). It is safe to run again: a value you changed and
a file that exists stay as they are.

| Flag            | What it does                                     |
| --------------- | ------------------------------------------------ |
| `--name <name>` | Sets `PROJECT` without asking                    |
| `--yes`         | Takes the folder's name as `PROJECT`, no question |

Both flags apply only when `init` creates the env file.

`dev` creates the web push keys when `infra/configs/vapid.json` is missing, and starts Traefik,
unless a container named `traefik` already runs. Then it builds the
images, so none is left over from an older checkout, and starts Postgres, Valkey, the API, the
worker, the SPA and the services in `COMPOSE_PROFILES`. Every routed service joins a Docker network
named `proxy`, which `dev` creates when it is missing.

## Use Podman

1. In `infra/envs/.env`, set `CONTAINER_PROVIDER=podman` and `DEV_USER=0:0`. Rootless Podman
   maps the containers' root to your user, so files they write into the checkout stay yours. Under
   Docker, `DEV_USER` is your user and group ids. They are `id -u`:`id -g`, or `1000:1000` by
   default. `init` sets both when it finds only Podman.
2. Start the stack with `deno task dev`. It creates Traefik with Podman when none exists. To start
   Traefik on its own, run `deno task proxy:start`.

## Choose what runs

`COMPOSE_PROFILES` in `infra/envs/.env` lists the optional services, separated by commas. The
example file starts `monitoring,files`.

| Profile           | What it adds                                                                     |
| ----------------- | -------------------------------------------------------------------------------- |
| `monitoring`      | VictoriaMetrics, VictoriaLogs and Grafana, at http://localhost:3000              |
| `telemetry`       | Only the shippers, vmagent and Vector, which send to another monitoring server   |
| `files`           | Garage, the file store ([files](files.md))                                       |
| `host-monitoring` | node-exporter and cAdvisor. They watch the whole machine, so they are off        |
| `errors`          | GlitchTip, the error tracker ([error tracking](stack.md#error-tracking))         |
| `backup`          | A daily restic backup of the database and the files ([backups](backups.md))      |
| `admin`, `mpa`    | The admin app and the public website ([the three apps](apps.md))                 |

Use `telemetry` instead of `monitoring` to send metrics and logs to a monitoring server you
already have. Then set `VM_REMOTE_WRITE_URL` and `VLOGS_URL`; with neither, nothing is collected.
[The stack guide](stack.md#optional-parts) lists the three modes of every optional part.
Grafana's sign-in is in [Admin consoles](operator-access.md#admin-consoles).

## Migrations

Compose applies pending migrations on every start, in the one-shot `migrate` service. The API and
the worker wait for it, and a failed migration stops the start.

To apply them from your machine instead, for an API you run outside Compose, use the values from
`infra/envs/.env`:

```sh
DB_HOST=127.0.0.1 DB_PORT=5432 DB_USER=<user> DB_PASS=<password> DB_NAME=<name> \
  deno task db:migrate
```

## Demo data

`db:seed` fills a database with fake people, groups, tags, notes, invitations and newsletter
subscribers. It also adds `admin@example.com`, an administrator who signs in to the
[admin app](apps.md#the-admin-app) with no second factor.

```sh
ENV=dev DB_HOST=127.0.0.1 DB_PORT=5432 DB_USER=<user> DB_PASS=<password> DB_NAME=<name> \
  AUTH_PEPPER=<the API's pepper> SEED_PASSWORD=<8 to 50 characters> \
  deno task db:seed
```

`SEED_PASSWORD` is the administrator's password. For the product itself, sign up with your own
address. Running the seed again restores the administrator's role and proven address. When it
cannot create an account, it says so and exits with 1.

`db:seed` requires `ENV=dev` even with `DEMO_MODE=true`. The [public demo](demo.md) worker
creates a new population every night. Development always uses the same population.

If the first fake person's address already exists, `db:seed` skips the entire population, even
when an older seed left it incomplete. To rebuild it, save anything you need first.
[Run `db:reset`](#reset-the-database) only if you can lose **all data in the development database**.

## Reset the database

`db:reset` drops a development database, migrates it and seeds it. It takes the same values as
`db:seed` and asks before it drops anything:

```sh
ENV=dev DB_HOST=127.0.0.1 DB_PORT=5432 DB_USER=<user> DB_PASS=<password> DB_NAME=<name> \
  AUTH_PEPPER=<the API's pepper> SEED_PASSWORD=<8 to 50 characters> \
  deno task db:reset
```

| Flag              | What it does                                                    |
| ----------------- | --------------------------------------------------------------- |
| `--yes`           | Skips the question                                              |
| `--no-prod-check` | Skips the production-name check, on a machine without `.env.prod` |

It refuses, before it drops anything, unless all of these hold:

- `ENV` is `dev`.
- `DB_HOST` is `localhost` or `127.0.0.1`. It may also be `db`.
- `DB_NAME` differs from the one in `infra/envs/.env.prod`. A missing `.env.prod` refuses too.
- `DB_PORT`, `DB_USER` and `DB_PASS` are set.
- The seed accepts `AUTH_PEPPER` and `SEED_PASSWORD`.

After the seed it restarts the stack's `pgbouncer`, `api` and `worker`, whose
connections pointed at the dropped database. The command is
`deno task compose restart pgbouncer api worker`. PgBouncer caches the
failed login to the dropped database, so without its restart the API keeps crashing with
`server_login_retry`. When that fails, for example with no
stack running, it says so and still exits 0: the database is reset.

Run it from your machine, not inside the API container. There `DB_HOST` is
`<PROJECT>-pgbouncer`, because the API reaches Postgres through PgBouncer, and the reset refuses
that host.

The example file names the development database `app_dev`, so it differs from production's `app`.
Postgres creates `DB_NAME` only on an empty volume, so a volume made under another name has no
`app_dev`. To move over:

1. Set `DB_NAME=app_dev` in `infra/envs/.env`.
2. Run `deno task compose up -d --wait db`. It returns once Postgres answers.
3. Run `db:reset` as above. It creates `app_dev` with sample data.
4. Run `deno task dev`. Before step 3 its `migrate` service would fail: the database is missing.

The old `app` database stays in the volume, with its data.

## Stop

```sh
deno task compose down
deno task proxy:stop
```

## Next

- [Every task](development.md)
- [Run the browser tests](browser-tests.md)
- [Add your first feature](first-feature.md)
