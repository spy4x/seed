# Run several projects on one server

How products made from Seed share one server and one Traefik, and what they share.

**You need** one project deployed on the server as [Deploy to a server](deploy.md) says.

## Several projects on one server

Each project lives in its own directory, so each has its own data under `.volumes/`. In the env
file of every project after the first, these values must differ:

| Variable            | Why it must differ                                                                                              |
| ------------------- | --------------------------------------------------------------------------------------------------------------- |
| `PROJECT`           | Names the containers, the network, the base image and the Traefik routes. Lowercase letters, digits and dashes. |
| `DOMAIN`            | Each project has its own host.                                                                                  |
| `MPA_DOMAIN`        | With the `mpa` profile, the same.                                                                               |
| `ADMIN_DOMAIN`      | With the `admin` profile, the same.                                                                             |
| `ERRORS_DOMAIN`     | With the `errors` profile, the same.                                                                            |
| `DB_HOST_PORT`      | Postgres's port on `127.0.0.1`.                                                                                 |
| `KV_HOST_PORT`      | Valkey's port on `127.0.0.1`.                                                                                   |
| `GRAFANA_HOST_PORT` | Grafana's port on `127.0.0.1`.                                                                                  |

A port another project holds stops `deno task compose up -d` before it changes anything, and names
the port and its variable.

## What to share and what each project keeps

A service that only collects, shows or sends things for several projects runs once, and each
project points at it from its env file. A service that holds a project's data runs once per
project, so one project's failure, upgrade or restore never reaches another. A profile is a word in
`COMPOSE_PROFILES` that starts a group of containers ([Settings](settings.md#project-and-hosts)).

| Service                                                                    | Share or keep                                 | In this project's env file                                                                                                                                                                                                                                                                                                                                                                                             | Why                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reverse proxy (Traefik)                                                    | Share: one per server                         | Nothing; do not start the proxy again. For a Traefik you run already, `TRAEFIK_CERT_RESOLVER` ("A Traefik you already run" below)                                                                                                                                                                                                                                                                                      | Every route name ends in `-<PROJECT>`, so projects never collide.                                                                                                                                                                                     |
| Metrics and logs (VictoriaMetrics, VictoriaLogs, Grafana)                  | Share                                         | `telemetry` in `COMPOSE_PROFILES`, not `monitoring`. A host-wide stack on this host (not another project's bundled `monitoring`, which has no log shipper for the host): `MONITORING_NETWORK`, `VM_REMOTE_WRITE_URL` and `VLOGS_SHIP=false`. A stack elsewhere: `VM_REMOTE_WRITE_*` and `VLOGS_*` ([Shared stack on the same host](stack.md#shared-stack-on-the-same-host), [Optional parts](stack.md#optional-parts)) | vmagent adds `project=<PROJECT>` to every series, and Vector (or, with `VLOGS_SHIP=false`, the host's own shipper) a `project` field to every log line, so one store tells the projects apart.                                                        |
| Shippers (vmagent, Vector, the Docker socket proxy, the Postgres exporter) | Keep: `telemetry` starts them in each project | Nothing more                                                                                                                                                                                                                                                                                                                                                                                                           | Each reads only its own project: Vector takes the containers with this project's Compose label, and the socket proxy answers only this project's Vector ([The Docker socket](stack.md#the-docker-socket)).                                            |
| Host metrics (node-exporter, cAdvisor)                                     | Share: one project runs them                  | `host-monitoring` in one project's `COMPOSE_PROFILES` only, or in none when the shared stack has its own exporters                                                                                                                                                                                                                                                                                                     | They watch the whole host; a second copy reports the same host twice.                                                                                                                                                                                 |
| Alerts (ntfy)                                                              | Share                                         | With a stack on this host: nothing; its vmalert reads `infra/configs/alerts.yml`, copied once per host, and sends for every project. With a stack on another server: that server's vmalert sends them. With each project's own `monitoring`: `ALERT_NTFY_URL`, `ALERT_NTFY_TOPIC`, `ALERT_NTFY_TOKEN` ([Alerts](stack.md#alerts))                                                                                      | Project alerts start with the project's name, so one topic can serve all. A topic per project lets you mute one. On a shared host, check disk alerts separately ([Alerts](stack.md#alerts)).                                                          |
| Error tracking (GlitchTip)                                                 | Share                                         | `ERROR_REPORT_DSN` and `SPA_ERROR_REPORT_DSN` from this project's own GlitchTip projects; leave `errors` out ([Error tracking](stack.md#error-tracking))                                                                                                                                                                                                                                                               | Each project's errors land in its own GlitchTip projects.                                                                                                                                                                                             |
| Web analytics (Umami)                                                      | Share                                         | `MPA_UMAMI_ORIGIN`, `MPA_UMAMI_WEBSITE_ID`, `UMAMI_API_URL`, `UMAMI_API_TOKEN` ([Analytics](analytics.md))                                                                                                                                                                                                                                                                                                             | One Umami, a website per project; give each project a token of an Umami user who may read only its website.                                                                                                                                           |
| Mail (SMTP server)                                                         | Share                                         | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` ([Mail](settings.md#mail))                                                                                                                                                                                                                                                                                                                             | One server, with a user and a sender domain per project.                                                                                                                                                                                              |
| Object storage (Garage or another S3 store)                                | Share                                         | Leave `files` out; the six `S3_*` settings ([File store](settings.md#file-store), [Use another S3 store](files.md#use-another-s3-store))                                                                                                                                                                                                                                                                               | One store, with a bucket and a key per project, the key allowed into its own bucket only.                                                                                                                                                             |
| Postgres and PgBouncer                                                     | Keep                                          | `DB_HOST_PORT` differs (above)                                                                                                                                                                                                                                                                                                                                                                                         | Each project's data stays its own: its migrations, upgrades and restores run alone, and one project's load or crash cannot stop another's queries.                                                                                                    |
| Valkey                                                                     | Keep                                          | `KV_HOST_PORT` differs (above)                                                                                                                                                                                                                                                                                                                                                                                         | It caches this project's data, under its own password; one project's load, memory limit or flush stays its own.                                                                                                                                       |
| Backups (restic repository and password)                                   | Keep                                          | `backup` in `COMPOSE_PROFILES`; `BACKUP_RESTIC_REPOSITORY`, `BACKUP_RESTIC_PASSWORD`, `S3_BUCKET_BACKUPS_*` ([Backups](settings.md#backups), [backups.md](backups.md))                                                                                                                                                                                                                                                 | A restore of one project must not touch another's data, and a leaked password opens one project's backups only.                                                                                                                                       |
| Uptime checks, CI, auto-updates                                            | Share, outside Seed                           | Nothing: Seed's compose runs no uptime checker, CI runner or Watchtower                                                                                                                                                                                                                                                                                                                                                | Run each once per server or account. One auto-updater per server is fine when it is scoped, by Watchtower's label or scope, to the containers it may restart. Seed's pipelines are in `.woodpecker/` ([Woodpecker CI setup](woodpecker-ci-setup.md)). |
| Single sign-on in front of the admin host (optional, such as Authelia)     | Share                                         | Nothing: Seed has no setting for it                                                                                                                                                                                                                                                                                                                                                                                    | One sign-on service can guard every project's `ADMIN_DOMAIN`. Seed's admin routes take no extra middleware from the env file: add the sign-on service's forward-auth middleware to their Traefik labels in `compose.shared.yml`.                      |

### Set up a second project to use the shared services

1. Put the project in its own directory and give it the values that must differ ("Several projects
   on one server" above).
2. Set `COMPOSE_PROFILES` to `telemetry` and `backup`, with `mpa` and `admin` if you use them.
   Leave out `monitoring`, `host-monitoring`, `errors` and `files`.
3. Point metrics and logs at the shared stack, and check them, as
   [Shared stack on the same host](stack.md#shared-stack-on-the-same-host) says.
4. In the shared GlitchTip, create the project's `api` and `spa` projects, and set
   `ERROR_REPORT_DSN` and `SPA_ERROR_REPORT_DSN` to their DSNs.
5. In the shared Umami, add the project's website, and set the four Umami settings
   ([Turn it on](analytics.md#turn-it-on),
   [Stats in the admin app](analytics.md#stats-in-the-admin-app)).
6. On the mail server, add the project's sender domain and user, and set the five `SMTP_*`
   settings.
7. In the object store, create the project's bucket, a key for it and its CORS rules, and set the
   six `S3_*` settings ([Use another S3 store](files.md#use-another-s3-store)).
8. Create the project's own backup bucket, key and password, and keep the password away from the
   server ([Backups](backups.md#set-it-up)).
9. Deploy as usual (`deno task deploy`), without starting the proxy again.

## The proxy network

Each project gets its own network with a free subnet. Its database, Valkey and monitoring are on
that network only. The API, the SPA and the website of every project also join the `proxy`
network, so the one Traefik can reach them. The API trusts forwarded client addresses only from
`traefik`, so Traefik must answer to that name on the `proxy` network: as its container name, or,
for a Traefik named otherwise, as a network alias (`docker network connect --alias traefik proxy
<container>`, or `aliases: [traefik]` under the `proxy` network in its compose file).

A container on the `proxy` network can call any project's API directly, past the proxy. The API
refuses such a request when it names a client address (`X-Real-IP` and the like). Only Traefik and
the project's own website may name one. So a neighbour cannot pose as many visitors to dodge the
sign-in limits, but it can still call the API as one.

Behind Cloudflare's proxy, the API counts and records each visitor by their own address. This
needs a Traefik whose `forwardedHeaders.trustedIPs` is empty on every entry point, as in Seed's
`compose.proxy.yml`.

Behind a tunnel or proxy that passes no client address on, every request reaches the API from the
same address, so the per-address limits are one budget for every visitor. The password sign-in
keeps the owner out of that budget, and out of the lock on their name that strangers' wrong
passwords set off: a right password leaves a signed device cookie for that login, and the browser's
later sign-ins to it spend a budget of their own, 10 attempts in 15 minutes per login, shared by
its devices so that minting more cookies buys no more attempts
([#1071](https://github.com/spy4x/seed/issues/1071), `apps/api/services/sign-in-device.ts`). The
cookie works only with the password it was earned with: a password reset or change ends every older
cookie of that login. Each device also has its own lock, with the policy of the lock per name, so a
stolen cookie gets no more guesses than a name does. A browser without a working cookie, after 180
days, after a new password or in a new browser, signs in as any visitor does. So do the sign-in
codes, passkeys and the public demo's admin account, which never get a device cookie.

Share a server only between projects you trust alike.

On that network, address your own services by container name (`<PROJECT>-api`, `<PROJECT>-db`).
A plain service name such as `api` is answered by any project.

## A Traefik you already run

Seed usually deploys behind a Traefik that several projects share. When you run one already, do
not start `infra/compose/compose.proxy.yml`:

- **It defines a certificate resolver:** set `TRAEFIK_CERT_RESOLVER` to that resolver's name.
- **It defines none:** copy the three `--certificatesresolvers.*` flags from `compose.proxy.yml`
  into its command. Set `TRAEFIK_ACME_EMAIL` and `TRAEFIK_CERT_RESOLVER` for Compose in
  the proxy project. Use the same resolver name in each app. Mount a persistent folder at
  `/letsencrypt` so recreating the proxy keeps its certificates.

Configure the `web` (HTTP, port 80) and `websecure` (HTTPS, port 443) entry points.
The copied flags use `web` for the HTTP challenge.

Leave `forwardedHeaders.trustedIPs` empty on its entry points, and `forwardedHeaders.insecure` off,
behind Cloudflare too. The API reads visitors' addresses on that condition.

Every route, service and middleware name carries `PROJECT`, so projects with different names never
collide in one Traefik.

## Next

- [HTTPS certificates](certificates.md)
- [Settings](settings.md)
