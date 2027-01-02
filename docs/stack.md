# Stack, infrastructure and deployment

Boundaries and transport rules are decided in
[ADR 001](decisions/001-deno-platform-template.md) and
[ADR 002](decisions/002-realtime-transport-and-sync.md) and
[ADR 003](decisions/003-swappable-transport-and-local-data.md). This file only records
what is running and how it is deployed.

## Apps

| App           | Stack                                                                                   | Transport                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api`    | Deno, Node or Bun (`APP_RUNTIME`, [apps.md](apps.md#runtime)), Hono                     | REST, `POST /api/call/<name>` for group calls, plus the optional `/api/ws` socket on a port of its own, `API_WS_PORT` (ADR 003) |
| `apps/spa`    | Preact, Vite, PWA                                                                       | Group, note, profile and push calls over `POST /api/call/<name>` or the socket when open; REST for auth, bootstrap and the pull |
| `apps/mpa`    | Preact, `@spy4x/preact-server` built with Vite ([website-server.md](website-server.md)) | The public website; REST to the API for the newsletter, the blog, the catalog and the contact links                             |
| `apps/worker` | Deno, Node or Bun (`APP_RUNTIME`)                                                       | No inbound transport; drains `outbox_events`                                                                                    |

### Private release probes

`deno task staged start` starts a candidate of the release in `infra/envs/.env` beside the running
one and proves it ready. `start` sends the candidate no traffic; `switch` and `finish` move public
reads to it and back. [Ordinary deploys](deploy-updates.md) do this automatically when safe.

```sh
deno task staged start                  # build the release's images first
deno task staged start --article <slug> # also require this published article
deno task staged stop                   # remove the candidate and its routes
```

It needs Docker, `ENV=prod`, `APP_RUNTIME=deno` and the live release running.

- The candidate is a Compose project of its own, `<PROJECT>-candidate`: the API, the website with
  the `mpa` profile, and the SPA unless `SPA=false`. It is generated from the model Compose
  resolves for the live project and goes to Compose on stdin, so no secret reaches the disk or a
  command line.
- It has no Traefik label, published port or container name of the live release. It joins an
  internal network of its own; its API also joins the live project's network for the database and
  the file store. `switch` attaches its website and SPA, never its API, to the proxy's network.
- Its API runs `apps/api/staged.ts`: health and public blog reads only, two database connections in
  sessions that are read-only by default, and no sessions, socket, migrations or background jobs.
  It connects to Postgres directly, not through PgBouncer.
- Its API holds the live database and file store credentials: a statement can override the
  read-only default, and the file store keys can write. The staged API only reads.
- Ready means each container runs the built image on the planned networks, the API's health
  answers, the newest published article is served by the API and shown by the website, and the SPA's
  `/config.json` equals what the env file says.
- A failure or a timeout removes the candidate and nothing else. A ready candidate stays running
  until `deno task staged stop`, `finish` or the next `start`, which refuses while public reads go
  to it.
- Ctrl-C during `start` leaves the candidate. `deno task staged stop` or the next `start` removes
  it.

While it runs, the server holds a second API, website and SPA, with the live ones' memory limits.

#### Recreating the live containers without 404s

A recreated website or SPA container has no route for a few seconds, and caches keep the 404s.
Build the new images, then:

```sh
deno task staged start          # a candidate of the new images, proven ready
deno task staged switch         # public reads go to the candidate
deno task compose up -d         # recreate the live containers
deno task staged finish         # reads go back, the candidate is removed
```

- **What moves:** `GET` and `HEAD` to the website and the SPA, and the redirects to their hosts. The
  routes are Traefik labels on one container of a third project, `<PROJECT>-switch`, copied from the
  live routers one priority higher, so routes of their own for `/api`, `/ws`, files and OAuth still
  win.
- **What does not:** the API, every write, the sockets and the worker stay with the live release and
  are briefly down while it is recreated, as before. The newsletter's sign-up and token pages stay
  live too. Optional extras that need the API, such as the newsletter form and the founding offer,
  are hidden meanwhile.
- **Needs:** the proxy reachable as `traefik` on its network, and Traefik 3.4 or later, the first
  whose Docker labels take `server.url`
  ([changelog, #11374](https://github.com/traefik/traefik/pull/11374)). `CATALOG=true` is refused:
  the candidate's API serves no catalog, so its pages would answer 404.
- `switch` turns the routes on only after the candidate's website and SPA answer over the proxy's
  network, then checks that the proxy shows them, and otherwise removes the routes again.
- `finish` first checks that the website, the SPA and `/api/health` of the live release answer
  through the proxy, and otherwise changes nothing.

**Recovery.**

- `compose up` failed: the candidate keeps serving public reads. Fix the release, run
  `deno task compose up -d`, then `deno task staged finish`.
- To go back instead, deploy the previous commit, then `deno task staged finish`.
- The fix adds a migration: run `deno task deploy` again. The
  [maintenance response](#maintenance-during-an-incompatible-migration) takes over from the
  candidate, which is removed.
- `deno task staged stop` ends it at once, at the cost of the public routes to the candidate: reads
  then depend on the live containers.
- A host reboot does not restart the candidate or the switch. Start the live release, then
  `deno task staged finish` removes what is left.

`deno task staged:rehearse` runs all of this against real Docker, in a throwaway project with its
own Traefik, proxy network and storage, and removes what it created. It builds the images first.
`deno task staged:rehearse switch` rehearses only the switch.

#### Maintenance during an incompatible migration

[Deploy](deploy-updates.md) automatically covers pending migrations on Docker with the Deno
runtime, a public front and the proxy above. To perform the same operation manually on the server,
keep the project, hosts and enabled fronts unchanged. `cover` also takes over from a candidate
that is serving: once the temporary response answers, it removes the candidate and its switch.

1. Hold both server locks throughout the operation. From the live app directory, run
   `flock -n "$PWD.deploy.lock" flock -n "$PWD.step.lock" bash`. Continue in that shell only if
   it opened. Build the images and run `deno task compose check-migrations`, including the
   [backup check](deploy-updates.md#pending-migrations-need-a-backup).
2. While the website and app still answer, run `deno task staged cover`. Wait for success before
   stopping anything. On failure leave the live release running. Retry `cover` to confirm the
   response or run `deno task staged uncover` to return to the healthy release.
3. Run the upgrade with a single live stack. The separate `<PROJECT>-maintenance` project answers
   public HTTPS reads (`GET` and `HEAD`) with 503, `Retry-After: 60` and `Cache-Control: no-store`.
   It runs no worker or API and accepts no writes. It does not stop traffic to the live API or
   drain workers. Stop incompatible writers before applying the migration.
4. Run `deno task staged uncover`. It checks the enabled fronts and `/api/health` through the proxy
   using `X-Release-Live: 1`, then removes the temporary route and checks ordinary reads. The
   header bypasses maintenance, so never rely on it for access control. If readiness fails, the
   response stays in place. Repair the release, run `deno task compose up -d` and retry `uncover`.
   If the final public check fails, the temporary route is already gone. Check the proxy and
   repeat `uncover` to verify recovery. Exit the shell to release both locks.

`deno task staged:rehearse maintenance` runs the deploy's migration check and start in a throwaway
project. It starts with reads switched to a candidate, stops both fronts, checks the temporary
response through Traefik during a slow migration and verifies the articles, feeds, sitemap and
draft on recovery.

## Services in compose

Defined in `infra/compose/`:

- **Postgres** - authoritative store.
- **PgBouncer** - pools the API's and the worker's connections to Postgres in transaction mode;
  see "Database connections" below. No published port, on the project's own network only.
- **Valkey** - cache for display data (sessions and every authentication decision come from
  Postgres). The host needs `sysctl vm.overcommit_memory=1`. Postgres and Valkey are published on
  `127.0.0.1` only, through `DB_HOST_PORT` and `KV_HOST_PORT`, and Valkey requires `KV_PASSWORD`
  (`--requirepass`; the API sends it with `AUTH` on every connect and reconnect, and neither the API
  nor Valkey starts without it). The password reaches the container through its environment, so it
  is not in the command line; the healthcheck reads it from `REDISCLI_AUTH`.
- **Garage** - the file store, an S3 server, with the `files` profile: [files.md](files.md).
  Browsers reach its bucket at `https://<DOMAIN>/<bucket>/` with signed URLs; no port is published.
- **Migrate** - one-shot: runs `deno task db:migrate` in the API's image on every `compose up`,
  then exits. The API and the worker wait for it to exit with 0 (`service_completed_successfully`),
  so a deploy never serves traffic on the old schema, and a failed migration fails the deploy. With
  nothing pending it changes nothing; the runner in `@spy4x/server/db` locks and checksums.
  `tests/compose-migrate.test.ts` holds that order.
- **Worker** - `apps/worker` in the API's image (same Dockerfile and build context) with its own
  command. It drains `outbox_events`, announces committed group changes with `pg_notify` (the API
  turns each into a live hint for other tabs) and sweeps expired idempotency keys hourly. No
  published port. It queries through PgBouncer ("Database connections" below). `WORKER_CPU_LIMIT`
  and `WORKER_MEM_LIMIT` default to 0.5 CPU and 1G. The memory must cover the worker and one
  uploaded picture being decoded: [Memory](file-uploads.md#memory).
- **Traefik** - reverse proxy, in `infra/compose/compose.proxy.yml`, started by
  `deno task proxy:start` in production and by `deno task dev` locally, unless a container named
  `traefik` already runs (another project's, or a shared one).
- **vmagent, Vector, postgres-exporter** - collect this project's metrics and logs and send them
  on; see "Monitoring" below. Behind the `telemetry` and the `monitoring` compose profiles, either
  of which starts them, together with **socket-proxy**, through which Vector reads the Docker API
  ("The Docker socket" below).
- **VictoriaMetrics, VictoriaLogs, Grafana, vmalert, Alertmanager** - store, show and alert on
  them. Behind the `monitoring` compose profile.
- **node-exporter, cAdvisor** - watch the whole host (CPU, disk, network, every container's
  resources). Behind the `host-monitoring` compose profile, off by default so a shared server
  does not get a second copy of its own monitoring. vmagent keeps their scrape jobs and shows
  them as down while they are off. vmagent is not in this profile, so `host-monitoring` goes with
  `monitoring` or `telemetry`; alone it starts exporters nothing reads.
- Images are pinned to a version tag, and PgBouncer's to a digest too, since every query passes
  through it, as is GlitchTip's, which runs its own migrations on start; change a pin on purpose,
  not by a moving `latest`. The SPA and admin app pin the same nginx version and digest.
- Traefik router, service and middleware names all end in `-${PROJECT}`.

## Optional parts

Seed needs only Postgres, PgBouncer, Valkey, the migration, the API, the worker and the SPA, the
must-haves; production adds the one-shot `sourcemaps` upload, which does nothing until it is set
up ("Source maps" below). Every other part has up to three modes, picked in the env file alone:
**bundled** (this project runs it), **external** (the project uses an instance elsewhere, such as a
stack shared by several projects on the host) and **off** (nothing of it runs and nothing retries).

| Part                                    | Bundled                                                                                                                                                                                                           | External                                                                                                                                                                                                                                                                                 | Off                                  |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Monitoring ("Monitoring" below)         | `monitoring` in `COMPOSE_PROFILES`; `VM_REMOTE_WRITE_URL=` and `VLOGS_URL=` empty                                                                                                                                 | `telemetry` in `COMPOSE_PROFILES`, not `monitoring`; `VM_REMOTE_WRITE_URL=https://…/api/v1/write`, `VLOGS_URL=https://…` and their user names and passwords; for a stack on the same host, `MONITORING_NETWORK=…` and `VLOGS_SHIP=false` instead ("Shared stack on the same host" below) | neither `monitoring` nor `telemetry` |
| Host metrics (node-exporter, cAdvisor)  | `host-monitoring` next to `monitoring` or `telemetry`                                                                                                                                                             | leave `host-monitoring` out; the host's own exporters report it                                                                                                                                                                                                                          | leave `host-monitoring` out          |
| Error tracking ("Error tracking" below) | `errors` in `COMPOSE_PROFILES` and `ERRORS_DOMAIN=errors.example.com`, then `deno task errors:setup` once, which fills both DSNs; for readable SPA traces, the four `SOURCEMAPS_*` settings ("Source maps" below) | `ERROR_REPORT_DSN=https://…` and `SPA_ERROR_REPORT_DSN=https://…`, and the `SOURCEMAPS_*` settings                                                                                                                                                                                       | both DSNs and `SOURCEMAPS_URL` empty |
| Files ([files.md](files.md))            | `files` in `COMPOSE_PROFILES`; `S3_ENDPOINT=`, `S3_PUBLIC_ENDPOINT=`, `S3_BUCKET=` empty                                                                                                                          | leave `files` out; the six `S3_*` settings name the store                                                                                                                                                                                                                                | leave `files` out; `FILES=false`     |
| Backup ([backups.md](backups.md))       | `backup` in `COMPOSE_PROFILES`; `BACKUP_RESTIC_REPOSITORY=…`, `BACKUP_RESTIC_PASSWORD=…`                                                                                                                          | none                                                                                                                                                                                                                                                                                     | leave `backup` out                   |
| Traefik                                 | `deno task proxy:start` (`compose.proxy.yml`); `deno task dev` starts it too                                                                                                                                      | a Traefik already on the `proxy` network, named `traefik` or with that network alias ([Several projects](several-projects.md#the-proxy-network))                                                                                                                                         | none: the apps need a proxy          |
| Website ([apps.md](apps.md))            | `mpa` in `COMPOSE_PROFILES`; `MPA_DOMAIN=…`                                                                                                                                                                       | none                                                                                                                                                                                                                                                                                     | leave `mpa` out                      |
| Admin app ([apps.md](apps.md))          | `admin` in `COMPOSE_PROFILES`; `ADMIN_DOMAIN=…`                                                                                                                                                                   | none                                                                                                                                                                                                                                                                                     | leave `admin` out                    |

With only the must-haves the env file says `COMPOSE_PROFILES=` and `FILES=false`, and nothing else
changes; the lines of the parts left out may stay or go, since every one of them has a default.
`tests/compose-profiles.test.ts` holds each profile to the services it starts.

**Files off needs `FILES=false`, not only the missing profile.** Compose fills an empty
`S3_ENDPOINT` with the bundled Garage's address, so an empty setting cannot mean off. With
`FILES=false` the API and the worker read no `S3_*` setting, `/api/health` leaves the store out of
its checks, and every upload, download and data export answers 409 "Files are not set up on this
server." ([files.md](files.md#without-files)). Without the profile and without `FILES=false`, the
API's health check waits on a store nobody runs, the container turns unhealthy and Traefik stops
routing to it.

## Database connections

Postgres allows 30 connections (`max_connections=30` in `compose.shared.yml`). Each API process and
the worker keep a pool of up to 10 connections, so a second API replica or a second worker would
use them up. PgBouncer stands between: the apps connect to it, and it shares a fixed number of
connections to Postgres among them, lending one for each transaction.

| Client                     | Connects to | Pool                       | Why                                                         |
| -------------------------- | ----------- | -------------------------- | ----------------------------------------------------------- |
| API queries (`sql`)        | PgBouncer   | 10 per API process         | Ordinary queries and transactions                           |
| Worker                     | PgBouncer   | 10                         | Ordinary queries; its `pg_notify` runs inside a transaction |
| API `LISTEN` (`listenSql`) | Postgres    | 1 per API process          | A listener needs one session for as long as it runs         |
| `migrate`                  | Postgres    | 1, while it runs           | The runner's advisory lock belongs to one session           |
| postgres-exporter, backup  | Postgres    | 1 each                     | Monitoring and `pg_dump`, outside the apps                  |
| PgBouncer to Postgres      | Postgres    | `PGBOUNCER_POOL_SIZE` (20) | Shared by every API process and worker                      |

An API query or transaction that finds all 10 connections busy waits up to 10 seconds for one
(`queue_timeout` in `apps/api/services/db-pool.ts`). After that the driver rejects it with
`QUEUE_TIMEOUT` without sending it: the request answers 500 and the log holds the error.

The API and the staged API also give each query 30 seconds (`query_timeout`). The time covers the
wait for a connection and the run, including any wait for a lock. Inside a transaction the clock
starts when each query is sent, and `BEGIN`, `COMMIT` and savepoints are limited too. A query
queued behind another on the same connection gets a fresh 30 seconds when its turn comes. Nothing
limits a whole request, or a transaction sitting idle between statements. Cursors, streams and the
`LISTEN` connection have no query timeout, and neither do the worker, migrations and backups.

When the time is up, the driver asks Postgres to cancel the query, and the request answers 500.
The app says "Something went wrong on our side. Try again." and the log holds `QUERY_TIMEOUT`.
If its cause is `57014`, Postgres canceled the query, so it and its transaction wrote nothing and
the request is safe to repeat. If the server does not answer the cancel within 5 seconds
(`cancel_timeout`), the driver closes the connection and the cause is `CANCEL_UNANSWERED`. The
outcome of a write is then unknown, so check it before repeating. Check it too if the request had
already committed an earlier write.

Migration SQL can run as long as it needs, but each lock acquisition has a 2-second limit
(`lock_timeout`). On a lock timeout the runner retries a transactional migration twice, waiting
1 second between attempts. It never retries a `.no_transaction` migration because some changes
may already have taken effect. If the deploy fails, check whether the backup (`pg_dump`) holds
the lock. Wait for it to finish and check for partial changes before deploying again.

PgBouncer accepts up to `PGBOUNCER_MAX_CLIENT_CONN` (200) connections from the apps. 20 to
PgBouncer plus the direct ones leave a few of Postgres' 30 free for a `psql` session; raise
`max_connections` before raising `PGBOUNCER_POOL_SIZE`. PgBouncer restarts with `db`
(`depends_on.db.restart: true` in `compose.shared.yml`), so recreating the database container clears
PgBouncer's DNS cache before the API and worker connect. The API reads PgBouncer's address from
`DB_HOST` and Postgres' from `DB_DIRECT_HOST` and `DB_DIRECT_PORT`; with those unset, as in the
local browser run and CI, which have no PgBouncer, the listener uses `DB_HOST`.

Transaction mode means a session setting lasts one transaction only: use `SET LOCAL` inside
`sql.begin`, never `SET`, a session advisory lock or `LISTEN` on `sql`. postgres.js prepares every
query by name; PgBouncer tracks those names (`max_prepared_statements=200`, PgBouncer 1.21 and
later) and prepares a statement again on whichever server connection a transaction lands on.
Without it, queries fail with `prepared statement "…" does not exist`. The other way, `prepare:
false` on the client, is not an option `@spy4x/server/db` passes on, and it would plan every query
again on every call.

## Monitoring

The stack is VictoriaMetrics for metrics and VictoriaLogs for logs, the same as the owner's
servers run, with Grafana on top. The API and the worker write their log to standard output, and
Deno's built-in OpenTelemetry sends their runtime metrics to vmagent over OTLP (below). They know
no mode, only vmagent's address. The worker may also know the operators' ntfy topic (`ALERT_NTFY_*`,
[Alerts](#alerts)), for alerts it sends itself.

Two parts ship them, in the bundled and the external mode:

- **vmagent** scrapes the targets in `infra/configs/vmagent.yml` (itself, Vector, the Postgres
  exporter, and the bundled VictoriaMetrics, node-exporter and cAdvisor when they run) and pushes
  every sample on, with a `project` label.
- **Vector** reads the log of every container of this Compose project, and of no other container
  on the host, and sends each line on with `project`, `container_name` and `stream`
  (`infra/configs/vector.yml`, and `infra/configs/vector-logs.yml` for the sending, which
  `VLOGS_SHIP=false` leaves out). It picks them by the label Compose sets
  (`com.docker.compose.project`), which is exact: a project named `app` does not get the logs of
  a project named `app-staging`. It also counts the API's answers from its request log as
  `api_requests_total`, one series per HTTP status class (`status="2xx"` to `"5xx"`) and one
  for unexpected WebSocket request failures (`status="socket_error"`). Successful socket calls
  and expected errors such as edit conflicts do not increment the counter.
  `billing_webhook_failures_total` also counts billing webhook failures by status (400 or 500).
  `billing_unapplied_payments_total` counts payments that need attention by outcome alone.
  The website's answers are counted from its `website status=<code>` line as
  `website_requests_total`, one series per status class.
  `tests/monitoring-alerts.test.ts` holds the patterns to the lines the API's logger and the
  website write.
  If VictoriaLogs falls behind or goes offline, Vector retries delivery and queues up to 500
  log events in memory. While the queue is full, Vector drops new copies destined for VictoriaLogs
  so the counters keep updating. Those lines stay missing from VictoriaLogs after recovery.
  Restarting Vector also loses queued logs.

**Deno's metrics.** The API (`service_name="${PROJECT}-api"`) and the worker
(`service_name="${PROJECT}-worker"`) send Deno's runtime metrics to vmagent's OTLP address,
`http://${PROJECT}-vmagent:8429/opentelemetry/v1/metrics`, by container name because the API is
on the shared proxy network, where a plain `vmagent` may answer from another project. It is the
same in every mode: HTTP server request duration by method and status code
(`http_server_request_duration_seconds_*`), active requests, request and response body sizes, and
the JS heap and garbage collection. vmagent's `-opentelemetry.usePrometheusNaming` gives them
Prometheus names, and its `-remoteWrite.label=project=${PROJECT}` adds the `project` label. A
client chooses the HTTP method Deno records, so vmagent folds every non-standard method into
`_OTHER` (`infra/configs/vmagent-relabel.yml`) and a client cannot create series at will; Deno
itself keeps at most 2,000 label sets per metric per process, and after that new combinations go
to an `otel_metric_overflow` series until the process restarts. Traces are off
(`OTEL_TRACES_SAMPLER=always_off`) because Seed ships no trace store, and Deno's OTLP logs are off
(`OTEL_DENO_CONSOLE=ignore`) because Vector already ships standard output to VictoriaLogs.
`OTEL_DENO=false` turns all of it off. With `APP_RUNTIME` `node` or `bun` nothing is sent.

The env file alone picks one of three modes. The shippers are vmagent, Vector, Vector's socket
proxy and the Postgres exporter; each is in both the `telemetry` and the `monitoring` profile.

**Bundled** (the default of `infra/envs/.env.example`): `COMPOSE_PROFILES` contains `monitoring`,
and `VM_REMOTE_WRITE_URL` and `VLOGS_URL` are empty. Compose then runs the shippers and
VictoriaMetrics, VictoriaLogs, Grafana, vmalert and Alertmanager, and vmagent and Vector send to
them. Grafana is on
`127.0.0.1:3000` of the machine, with no public address (docs/operator-access.md, "Admin consoles";
user `admin`, password: the value of `GRAFANA_PASS` in the env file), with both data sources already
there (`infra/configs/grafana-datasources.yml`); it downloads the VictoriaLogs data source plugin,
at the version pinned in the Compose file, at its first start. Both databases keep 14 days, under
`.volumes/victoriametrics` and `.volumes/victorialogs`. They write new data to disk once a minute,
so an unclean kill loses up to about two minutes of it.

**External**: put `telemetry` in `COMPOSE_PROFILES` instead of `monitoring` and name the other
server:

```sh
COMPOSE_PROFILES=telemetry
VM_REMOTE_WRITE_URL=https://metrics.example.com/api/v1/write
VM_REMOTE_WRITE_USERNAME=...
VM_REMOTE_WRITE_PASSWORD=...
VLOGS_URL=https://logs.example.com
VLOGS_USERNAME=...
VLOGS_PASSWORD=...
```

The user names and passwords are HTTP basic auth; leave them empty for a server that asks for
none. A password may hold any character. Only the shippers start, none of the five bundled
containers. Deploying or running `deno task compose up -d` stops and removes running containers
whose profile was removed while keeping their data in `.volumes/victoriametrics`,
`.volumes/victorialogs` and `.volumes/grafana`. To stop them by hand:

```sh
deno task compose --profile '*' rm --stop --force victoriametrics victorialogs vmalert alertmanager grafana
```

What vmagent cannot send waits on disk (`.volumes/vmagent`, up to 1 GiB) and is sent when the server
is back. Grafana, the alert rules and the retention are then the other server's.

**Off**: leave both `monitoring` and `telemetry` out of `COMPOSE_PROFILES`. None of these
containers starts, nothing is collected and nothing retries. Deno's export finds no vmagent and
drops its metrics silently, so `OTEL_DENO=false` is optional here. The six addresses and passwords,
`MONITORING_NETWORK` and `VLOGS_SHIP` are not read. Deploying or running
`deno task compose up -d` stops and removes the running containers whose profile was removed while
keeping `.volumes/*`. To stop them by hand, run the command above and add `vmagent vector
socket-proxy postgres-prometheus-exporter` to the list.

A project with `telemetry` but without the two addresses still runs: vmagent and Vector keep
trying the bundled addresses, which do not exist, and nothing is stored.

**Upgrading from a Seed before the `telemetry` profile**: vmagent, Vector, the socket proxy and
the Postgres exporter used to start in every project. A deployment in the external mode adds
`telemetry` to `COMPOSE_PROFILES`, or they stop shipping; the bundled mode needs no change.

### Shared stack on the same host

A host that already runs a shared monitoring stack, such as rostok's `victoria-metrics` stack,
keeps its stores on internal Docker networks with no route from outside and no password. A
project there joins vmagent to that stack's metrics network and sends no logs itself:

```sh
COMPOSE_PROFILES=telemetry
MONITORING_NETWORK=victoria-metrics_metrics
VM_REMOTE_WRITE_URL=http://hl-victoria-metrics:8428/api/v1/write
VLOGS_SHIP=false
```

- **Metrics.** With `MONITORING_NETWORK` set, `deno task compose` adds
  `infra/compose/compose.monitoring-network.yml`, which puts vmagent on that network next to
  this project's own, and swaps its scrape list for `infra/configs/vmagent.shared-host.yml`. That
  list holds only what runs in this mode: vmagent itself, Vector and the Postgres exporter. On the
  host's network the names `vmagent` and `cadvisor` are the host's own containers too, and the
  bundled-only targets would stay down and fire the host's `TargetDown` rule. No other service
  joins the network.
- **Logs.** The host's own shipper (promtail in rostok's stack) already stores every container's
  log, labelled with `project`, the Compose project name. `VLOGS_SHIP=false` stops Vector from
  sending them a second time; it still reads them and makes the API and website counters and the
  backup's gauge for vmagent. Query them in the host's Grafana as `project:<project>`, with the
  lower-case `PROJECT`, because Compose lower-cases its project name. Any value of `VLOGS_SHIP`
  but empty, `true` or `false` stops Vector at its start.
- **Alerts.** Copy `infra/configs/alerts.yml` once per host into the stack's alert folder (rostok:
  `configs/victoria-metrics/alerts/` on the server), deploy it, and restart `hl-vmalert`. Both disk
  rules need metrics labelled with `project`. Keep `host-monitoring` off and check that the
  host's own disk alert covers the filesystem holding `.volumes` (see [Alerts](#alerts)).

Check each part (`app` is `PROJECT`):

```sh
# Metrics: the counter with "project":"app".
docker exec app-vmagent wget -qO- \
  'http://hl-victoria-metrics:8428/api/v1/query?query=api_requests_total'
# Alerts: this lists loaded rule groups. It does not confirm that they have data.
docker exec hl-vmalert wget -qO- http://127.0.0.1:8880/api/v1/rules
# Logs: one line of this project's log, from a throwaway container on the logs network.
docker run --rm --network victoria-metrics_logs alpine:3 wget -qO- \
  'http://hl-victoria-logs:9428/select/logsql/query?query=project:app&limit=1'
```

### Alerts

In the bundled mode this project's vmalert evaluates `infra/configs/alerts.yml` every minute; on a
shared host the host's vmalert does ("Shared stack on the same host" above):

- **VectorDown** - vmagent reports a failed scrape of a project's Vector metrics endpoint.
  Check the Vector container and whether vmagent can reach `vector:9598`. This rule needs an
  `up` sample. It cannot detect a stopped vmagent or lost log deliveries.
- **ApiDown** - Vector checks the project's internal `/api/health` every 30 seconds. A 200
  response counts even when degraded. A missing success or one older than two minutes starts
  a three-minute timer. If it expires while Vector is reachable, check the API and database.
  [Monitor public HTTPS separately](deploy.md#get-outage-alerts) to catch a host outage.
- **ApiErrors** - a project had at least 5 API failures in 5 minutes, counting HTTP 5xx
  responses and unexpected WebSocket request failures together.
- **WebsiteErrors** - a project's website answered at least 5 requests with HTTP 5xx in 5
  minutes. Check the website's log.
- **BillingWebhookFailures** - in 5 minutes, a project's `POST /api/webhooks/billing` returned
  HTTP 500 at least once (critical). Check payment deliveries and the API log.
- **BillingSignatureFailures** - two or more HTTP 400 responses in 5 minutes are a warning.
  Check the endpoint and signing secret if Stripe shows rejected deliveries.
- **BillingPaymentUnapplied** - one payment needing intervention in 5 minutes is critical,
  even though the webhook returned HTTP 200. Find the event in the API log and check Stripe.
  For `unknown_price`, check the price mapping and reconcile the plan. For `refused`, cancel
  the unhandled subscription and check whether a refund is due. For `bought_twice`, refund
  the duplicate payment. Check for an existing refund first.
  All three billing rules carry the last counter sample forward for up to a day at 30-second
  intervals. After a longer gap the next sample can count from zero. A reset that returns
  to the same value between scrapes is invisible.
- **QueueStalled** - the oldest due job has waited over five minutes. The Postgres exporter
  reads the queue even when the worker stops. Check the worker logs and the System page.
- **QueueUnreadable** - vmagent reports the Postgres target but the queue gauge has been
  missing for two minutes. Check the exporter logs and database access. On a shared host,
  update each project's exporter before installing these rules.
- **DataDiskSpaceLow** - the disk holding `.volumes` (Postgres' data too) has under 2 GiB free
  for 10 minutes. Bundled VictoriaMetrics reports free space on its own disk through
  `vm_free_disk_space_bytes`. No host exporter is needed. On a shared host, the project's vmagent
  skips VictoriaMetrics, so this rule gets no data.
- **HostDiskSpaceLow** - any disk of the host has under 10% free for 10 minutes. The bundled
  scrape list gets filesystem metrics from node-exporter with the `host-monitoring` profile.
  On a shared host, the project's vmagent skips node-exporter, so this rule gets no data.
- **BackupCheckFailed** - the latest [weekly readback](backups.md#weekly-readback) failed.
  Vector reports the check result separately from daily backups. The alert resolves when a
  scheduled check passes or the last result falls outside the 14 days of retained metrics.
- **BackupMissing** - no backup has completed for two days. Vector reads the backup service's
  "Backup done." line; a project without the `backup` profile has no such line and no alert. The
  rule reads the last 14 days, the bundled VictoriaMetrics' retention: 14 days after the last
  complete backup the alert resolves although backups are still stopped (BackupNeverSucceeded keeps
  firing while the runs keep failing), and so does it for a project that switches the profile off.
  `infra/configs/alerts.test.yml` tests the rule (CI step `alert-rules`).
- **BackupNeverSucceeded** - the backup service logged a failure ("BACKUP FAILED." or "Not set:";
  not the first wait for Garage) and no backup has completed within the last 14 days, which covers
  a project whose backup never succeeded. A failing service logs a failure every day, so the alert
  keeps firing as long as the runs keep failing. A project without the `backup` profile has no such
  line and no alert. Tested in the same file.

Alertmanager sends what fires, and what resolves, to ntfy: `ALERT_NTFY_URL` (the ntfy server),
`ALERT_NTFY_TOPIC` (default `alerts`) and `ALERT_NTFY_TOKEN` (an access token, empty for an open
topic). ntfy formats the message itself (`?template=alertmanager`, ntfy 2.14 or later), and each
message starts with the project's name, so several projects can share a topic. With
`ALERT_NTFY_URL` empty the alerts show in vmalert and Alertmanager and are sent nowhere. In the
external mode, give the same rules file to the other server's vmalert: every series carries the
`project` label. Each rule fires per project, and the two disk rules take only series with a
`project` label, so the file loads as is next to a host's own rules, which watch the host's own
disks.

With `SIGNALS_NOTIFY=ntfy`, the worker sends its
[chargeback alerts](billing-operator.md#chargebacks) to the same topic itself, in either mode.
They do not start with the project's name.

There is no alert for failing event listeners yet: the API counts them
(`event_listener_failures_total`) but exposes no endpoint to scrape.

### The Docker socket

The Docker socket (`/var/run/docker.sock`) is the whole Docker API. A `:ro` on its mount does not
limit anything: a read-only mount still accepts every call, such as starting a container that
mounts the host's disk. Whoever can call it freely controls the host.

Vector needs the API to find this project's containers and read their logs, in every deployment.
It does not mount the socket. A small proxy, `socket-proxy`
([wollomatic/socket-proxy](https://github.com/wollomatic/socket-proxy), one static binary), mounts
it instead and passes on only what Vector's `docker_logs` source calls. Vector reaches the proxy
at `tcp://socket-proxy:2375` (`docker_host` in `infra/configs/vector.yml`).

**What the proxy allows.** `GET`, on exactly these paths, with or without a version prefix such
as `/v1.44`:

| Path                    | What it gives                                    |
| ----------------------- | ------------------------------------------------ |
| `/_ping`, `/version`    | Whether Docker answers, and its version          |
| `/containers/json`      | The list of containers                           |
| `/containers/<id>/json` | One container's `docker inspect` output          |
| `/containers/<id>/logs` | One container's log                              |
| `/events`               | Containers starting and stopping, as they happen |

**What it refuses.** Everything else. Every other method (`POST`, `PUT`, `DELETE`, `HEAD`) gets
`405`: no container can be created, started, stopped, killed or removed, no command run in one
(`exec`), no image pulled. Every other `GET` gets `403`: among them `/containers/<id>/archive`
and `/containers/<id>/export`, which read files out of a container, and `/images`, `/volumes`,
`/networks`, `/info` and `/exec`. The whole path must match, so a doubled slash or a `..` after
an allowed path does not get around the list. One `..` does pass the pattern, in the place of an
id (`/containers/../json`); Docker answers it with a redirect to `/json`, which the list refuses.

**What someone who takes over Vector can still do.** Read the log of every container on the host,
not only this project's, and every container's `inspect` output, which includes its environment:
the passwords and keys of this project, and of any other project on the same server. That is
reading, and it is serious; it is no longer control of the host. Vector's own filter
(`include_labels`) is no barrier here, because it runs in the container that was taken over.

The proxy itself holds the whole socket, so it is given as little as possible to be taken over
through. It listens on a network of its own (`docker-socket`, `internal: true`) that only Vector
joins: it is not on the project's network or on `proxy`, has no Traefik label and publishes no
port. That network keeps other containers out, but not the server itself: the host, and so any
process on it, including one of a user outside the `docker` group and a container with host
networking, can connect to an address on a Docker network. So the proxy also checks who is
calling (`-allowfrom=vector`): on each call it looks up the name `vector` and answers that
address only; everyone else gets `403`. What is left is someone who can take Vector's address on
that network, which needs control of Docker or of the host's network already.

It has no Linux capability and cannot gain one (`cap_drop: [ALL]`, `no-new-privileges`), and
its file system is read-only. It runs as root, because the socket belongs to root and the number
of its group differs from host to host; without capabilities, root opens the socket as its owner
and can do little else. SELinux labelling is off for it (`label=disable`), as the socket has no
label a container may use. Vector keeps the same limits, and runs as root in production and as the
checkout's user (`DEV_USER`) in development, so it can read its config files.

Not behind the proxy: Traefik (`infra/compose/compose.proxy.yml`) mounts the socket itself to
read the containers' labels, and with the `host-monitoring` profile the two host exporters mount
the host's file system, where the socket is. `tests/compose-monitoring.test.ts` names these three
and goes red when any other service mounts the socket.

To repeat the refusal check, start the project, then call the proxy from the Vector container,
the only caller it answers (`app` is `PROJECT`):

```sh
call() { docker exec app-vector wget -q -O /dev/null "$@" 2>&1 || true; }
docker exec app-vector wget -qO- http://socket-proxy:2375/containers/json | head -c 80  # a list
call --post-data '{}' http://socket-proxy:2375/containers/create                # 405
call --post-data '' http://socket-proxy:2375/containers/app-vector/start        # 405
call --post-data '' http://socket-proxy:2375/containers/app-vector/stop         # 405
call --post-data '{}' http://socket-proxy:2375/containers/app-vector/exec       # 405
call 'http://socket-proxy:2375/containers/app-vector/archive?path=/etc'         # 403
```

And from the server itself, as a user outside the `docker` group, which must get `403`:

```sh
ip=$(docker inspect app-socket-proxy \
  --format '{{(index .NetworkSettings.Networks "app_docker-socket").IPAddress}}')
sudo -u nobody curl -s -o /dev/null -w '%{http_code}\n' "http://$ip:2375/containers/json"
```

The proxy writes each refused call to its log (`docker logs app-socket-proxy`), with the method
and the path. An empty log there means Vector asks for nothing outside the list.

### Trying the external mode

A second VictoriaMetrics and VictoriaLogs, each asking for a password, stand in for the other
server on the project's own network (`app` is `PROJECT`):

```sh
docker run -d --name other-vm --network app_default victoriametrics/victoria-metrics:v1.146.0 \
  -httpAuth.username=shipper -httpAuth.password=<password>
docker run -d --name other-vl --network app_default victoriametrics/victoria-logs:v1.51.0 \
  -httpAuth.username=shipper -httpAuth.password=<password>
```

Set `COMPOSE_PROFILES=telemetry`,
`VM_REMOTE_WRITE_URL=http://other-vm:8428/api/v1/write`, `VLOGS_URL=http://other-vl:9428` and the
user name and password in `infra/envs/.env`, run `deno task dev`, open any API address, and after a
minute ask the other server:

```sh
docker exec app-vmagent wget -qO- \
  'http://shipper:<password>@other-vm:8428/api/v1/query?query=api_requests_total'
docker exec app-vmagent wget -qO- \
  'http://shipper:<password>@other-vl:9428/select/logsql/query?query=container_name:app-api&limit=1'
```

Each prints a line of JSON: the counter with `"project":"app"`, and one line of the API's log.
`docker rm -f other-vm other-vl` removes the stand-ins.

## Error tracking

Unhandled errors in the browser and in the API reach an error tracker that groups them, shows the
stack trace and alerts. The tracker is [GlitchTip](https://glitchtip.com) (MIT licence, speaks
Sentry's protocol, runs on Postgres and Valkey). Any Sentry-compatible tracker works, because the
app only needs a DSN.

**In the app.** `createErrorReporter` from `@spy4x/platform` is a small reporter that posts Sentry's
envelope format, about 270 lines and no dependency, instead of the 30 KB `@sentry/browser`.

- The SPA reports `error` and `unhandledrejection` events and the errors its `ErrorBoundary`
  catches (`libs/platform/error-reporting.ts`). The MPA's client scripts (`apps/mpa/islands/` and
  `libs/ui/blog/islands/`) report no errors.
- The API's base middleware (`applyBaseMiddleware` from `@spy4x/server/request-log/base-middleware`)
  logs and reports every error answered with status 500 or more, with the request id, the method and
  the path. That includes an error a route's own `onError` answered; the answer is unchanged. It
  never sends a query string, a header or a body. An `HTTPException` below 500 is an answer, not a
  failure, and is not reported.
- A report never carries cookies, headers, form values, query strings or fragments. Free text (the
  message, the stack) has URLs cut to their path and values named like `password`, `token`,
  `cookie`, `api_key` or `Bearer …` masked; the rest of an `Authorization`, `Cookie` or
  `Set-Cookie` line, a relative path's query and a bare JWT are masked too. The SPA also masks
  `/invite/<token>`.
- Reporting is capped (20 reports per page load, 100 per hour in the API process) and fails open: a
  tracker that is down never changes what a person sees.
- **No DSN, no reporting:** with `ERROR_REPORT_DSN` (API) and `SPA_ERROR_REPORT_DSN` (browser,
  read at container start) empty, nothing is sent and no request is made. A browser DSN is
  public by design; give the SPA its own GlitchTip project so a leaked key can only add noise.

**Where GlitchTip runs.** Both layouts need only the two DSN variables.

| Layout                                                | Use when                                              | Cost                                                                                  |
| ----------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------- |
| External, one instance shared by several projects     | You run more than one project on a host. The default. | One more thing to keep up, shared by all                                              |
| Bundled, the `errors` Compose profile of this project | One project runs alone on its host                    | One more container, about 200 MB of memory, and a database in this project's Postgres |

**The bundled profile.** Put `errors` in `COMPOSE_PROFILES`, set `ERRORS_DOMAIN` to the host
GlitchTip answers on, start the stack, and once the `errors` container is healthy run
`deno task errors:setup`. `deno task init` generates the three passwords it needs
(`GLITCHTIP_DB_PASS`, `GLITCHTIP_SECRET_KEY`, `GLITCHTIP_ADMIN_PASSWORD`); on a server that already
has an env file, set them by hand. The profile runs:

- `errors-db`, a one-shot that creates the `glitchtip` user and database in this project's Postgres
  when they are missing and sets the user's password from `GLITCHTIP_DB_PASS` on every start
  (`infra/configs/glitchtip-db.sql`).
- `errors`, GlitchTip 7 pinned by digest: one process serves the site, takes the events and runs the
  background jobs. It runs its own migrations on start, keeps its queue in Valkey database 1 (the
  app uses 0), and opens at most 4 Postgres connections. Sign-up, new organizations and uptime
  checks are off. [Check uptime from another server](deploy.md#get-outage-alerts).

`deno task errors:setup` signs nothing in and opens no port: it runs
`infra/configs/glitchtip-setup.py` inside the `errors` container. That makes the superuser
(`DEV_EMAIL`, with `GLITCHTIP_ADMIN_PASSWORD` as its first password), an organization named after
`PROJECT`, and the projects `api` and `spa`, each only when missing. Then it writes
`ERROR_REPORT_DSN` and `SPA_ERROR_REPORT_DSN` into `infra/envs/.env` while they are empty, and keeps
a value someone set. A second run changes nothing. The API's DSN names the container
(`http://…@<PROJECT>-errors:8000/1`), so the API reports over the project's own network; the SPA's
names `ERRORS_DOMAIN`. Apply the DSNs with `deno task compose up -d`. On a server, run the task in
the deployed checkout, then copy the two lines into `infra/envs/.env.prod`: the next
`deno task deploy` replaces the server's env file with it.

GlitchTip sends no alert mail until you turn it on. Set `EMAIL_URL` to your mail server:
`smtp+tls://` for STARTTLS (usually port 587), `smtp+ssl://` for TLS (usually 465) or `smtp://`
for no encryption, followed by `<user>:<password>@<host>:<port>`, with special characters in the
user and password percent-encoded. The sender is `SMTP_FROM`. Apply it as you would the DSNs
above, then add an alert with an email recipient in the settings of each GlitchTip project:
`errors:setup` creates none.

GlitchTip's database is not in the backup, which covers the app's database only.

**Source maps.** A browser error shows source file names and lines, not the minified bundle's,
once the deploy uploads the SPA's source maps. How it works:

- The SPA build writes hidden source maps (`build.sourcemap: "hidden"` in
  `apps/spa/vite.config.ts`): no bundle names its map.
- `deno task deploy` passes the checkout's commit to the server as `APP_COMMIT`. The SPA image bakes
  it in as `VITE_RELEASE`, and the reporter sends it as each report's `release`. Without a commit
  (no git, no commit yet) the SPA sends no release and nothing is uploaded.
- `apps/spa/dockerfile.prod` copies the built files with their maps to its `sourcemaps` stage and
  deletes the maps from the served files in the same step, so no layer of the nginx image holds one.
- Production's one-shot `sourcemaps` service (`infra/compose/compose.prod.yml`) runs that stage on
  every deploy: `sentry-cli sourcemaps upload` for the release (`apps/spa/upload-sourcemaps.sh`).
  It reads the tracker's address and token at run time, so neither is in an image. GlitchTip pairs
  a frame with its map by the bundle's file name within the release.
- It never fails a deploy: with `SOURCEMAPS_URL` or `SOURCEMAPS_TOKEN` empty, or when the upload
  fails, it prints one line and exits 0. `SPA=false` keeps it off with the SPA.
- The release pipeline (`.woodpecker/release.yml`) skips the stage: a published image uploads
  nothing and reports no release.

To turn it on, set four variables in `infra/envs/.env.prod`:

| Variable             | Bundled profile                                                   | External GlitchTip                                |
| -------------------- | ----------------------------------------------------------------- | ------------------------------------------------- |
| `SOURCEMAPS_URL`     | `https://<ERRORS_DOMAIN>`                                         | its address, such as `https://errors.example.com` |
| `SOURCEMAPS_TOKEN`   | a token made as below                                             | the same, on that instance                        |
| `SOURCEMAPS_ORG`     | the slug of the organization `errors:setup` named after `PROJECT` | its organization's slug                           |
| `SOURCEMAPS_PROJECT` | empty, which means `spa`                                          | the SPA's project slug                            |

Make the token in GlitchTip: sign in, open your profile's Auth Tokens page, create a token with the
`project:releases` scope only, and copy it. The slugs are in the address of the organization's and
the project's pages. Use the public address even for the bundled profile: GlitchTip sends the
uploader its upload address built from `GLITCHTIP_DOMAIN`, so the container's own name fails.

## Runtime configuration

One built SPA image serves every environment. Settings that differ between environments are not
baked into the build; the container writes them to `/config.json` when it starts.

- **The allow list:** `apps/spa/public-env.allow` names the only container variables that reach the
  file, each under the name the file gives it. Anything else in the container's environment is
  ignored. The file goes to every visitor's browser, so list a public
  value only; `tests/spa-runtime-config.test.ts` fails if a name looks like a secret.
- **Start-up:** nginx's entrypoint runs `apps/spa/runtime-config.sh`, which writes
  `/tmp/config.json` (`/config.json` is a link to it, so the container can run as any user). A
  variable that is unset or empty is left out.
- **In the app:** `apps/spa/src/runtime-config.ts` fetches the file before the first render and
  checks it with an arktype schema. A missing or invalid file gives the defaults (no error tracker)
  and a console warning, never a blank page.
- **Offline:** the service worker stores `/config.json` with the app shell and answers from that
  copy when the network fails (`docs/offline-app-shell.md`).
- **The content security policy:** the same start-up runs `apps/spa/csp-connect.sh`, which lets the
  page post to the origin of `SPA_ERROR_REPORT_DSN` and to no other site, and lets it load
  Cloudflare's bot check while `SPA_TURNSTILE_SITE_KEY` is set
  ([security-headers.md](security-headers.md)).
- **Adding a setting:** add a line to the allow list, a key to the schema, and pass the variable to
  the `spa` service in `infra/compose/compose.shared.yml`. Changing a value needs a container
  restart, not a rebuild.
- **Development:** the Vite dev server serves the committed `apps/spa/public/config.json`; edit it
  locally (do not commit a DSN) to try a setting.

## Deployment

Docker Compose for both local development and single-node production. Scaling is
vertical, through per-service resource limits.

CI is Woodpecker: `.woodpecker/ci.yml` on every pull request, push to `main`, version tag and
nightly cron run on `main`, and the browser steps in `.woodpecker/ci-browser.yml`, at the same
time, on all of them but a push to `main`. Their steps are listed once, in
[woodpecker-ci-setup.md](woodpecker-ci-setup.md). A `v*` tag also publishes the images
(`.woodpecker/release.yml`), then GitHub Actions creates the GitHub release
(`.github/workflows/release.yml`). A product can deploy every push to `main`
(`.woodpecker/deploy.yml.example`). A weekly cron scans the images for CVEs
(`.woodpecker/image-scan.yml`). In Seed's own repository, a pull request's `browser` and
`e2e-smoke` run in GitHub Actions instead (`.github/workflows/browser.yml`), and so does the
`check` of a push to `main` (`.github/workflows/main.yml`).

## Conventions worth keeping

- Authentication at the transport, session strength and cross-cutting checks in
  the CQRS dispatch pipeline, group membership and role in the repository. See
  ADR 002.
- Validate every input server-side; the client is untrusted.
- HTTPS everywhere.
- Standard log fields: `requestId`, `userId`, `groupId`, `method`, `route`.
- Per-feature security checklist: authentication, authorization, input
  validation, rate limiting.
