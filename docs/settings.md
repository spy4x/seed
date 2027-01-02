# Settings

Every variable of the env file, `infra/envs/.env.example`, in the file's own groups.

`deno task init` copies the example to `infra/envs/.env` for development and generates its secrets.
A server reads `infra/envs/.env.prod`, which the deploy copies there
([Deploy to a server](deploy.md#the-env-file)).
"Empty" means the line is there with no value. A value in the example column is a placeholder or a
default, never a value to keep for a secret.

## Change a setting after launch

- **`DOMAIN`**. Passkeys belong to the app's hostname. Before moving, ask anyone who uses
  only a passkey to add and test another sign-in method on the old host. On the new host,
  sign in that way and register a new passkey.
- **`DB_PASS`**. Postgres uses the env file's password only when it initializes the database.
  Changing it in the file alone locks clients out. Plan a maintenance window. First change the
  `DB_USER` role's password in Postgres with `ALTER ROLE` (use the `\password` prompt in
  `psql` to keep it out of shell history). Then set the same `DB_PASS` and redeploy PgBouncer
  and all database clients together.
- **`AUTH_PEPPER`**. Leave it alone unless it leaked. Changing it invalidates every password
  and personal token. Before rotating it, verify password reset mail and arrange another way
  in for accounts without mail. Afterward, have people reset their passwords and create
  replacement personal tokens for their integrations. It also encrypts the stored authenticator
  secrets, so after a change no authenticator code works: see
  [what people do then](restore.md#after-a-new-auth_pepper). Losing the value costs the same.

## Project and hosts

| Variable                    | What it does                                                                                                                                                                                      | Example            | Guide                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------- |
| `PROJECT`                   | Names the containers, the network, the base image and the Traefik routes. Lowercase letters, digits, dashes.                                                                                      | `app`              | [Several projects](several-projects.md)                  |
| `ENV`                       | `dev` or `prod`. A deploy refuses anything but `prod`.                                                                                                                                            | `dev`              | [Deploy](deploy.md)                                      |
| `CONTAINER_PROVIDER`        | The container engine: `docker` or `podman`. Empty means Docker; anything else is refused.                                                                                                         | `docker`           | [Deploy an update](deploy-updates.md)                    |
| `DEV_USER`                  | The user the development containers run as, so what they write into the checkout is yours. Empty: `1000:1000`; `0:0` under rootless Podman.                                                       | `1000:1000`        | [Local stack](local-stack.md#use-podman)                 |
| `DOMAIN`                    | The product's host: the SPA, the API and the bundled file store.                                                                                                                                  | `app.localhost`    | [Deploy](deploy.md#dns)                                  |
| `DEV_EMAIL`                 | The contact address sent with web push messages. The API and the worker refuse to start without it.                                                                                               | `dev@example.com`  |                                                          |
| `VAPID_KEYS_PATH`           | Where the API and the worker read their web push keys. Empty: `./vapid.json`, where compose mounts `infra/configs/vapid.json`; `deno task e2e:local` points it at a file of its own.              | empty              |                                                          |
| `DENO_LOG`                  | How much the API and the worker log: `info`, or `debug`, which logs every request.                                                                                                                | `info`             | [Load tests](load-tests.md)                              |
| `COMPOSE_BAKE`              | Docker Compose's own setting: build the images with Bake.                                                                                                                                         | `true`             |                                                          |
| `COMPOSE_PROFILES`          | The optional parts Compose starts, comma-separated; empty starts only the must-haves. Profiles below.                                                                                             | `monitoring,files` |                                                          |
| `MPA_DOMAIN`                | The website's host, with the `mpa` profile. The API and the worker link to it; empty without the website.                                                                                         | empty              | [The three apps](apps.md#deploy-the-website)             |
| `MPA_REDIRECT_RULE`         | Production only: a Traefik rule for hosts redirected to `MPA_DOMAIN`. Empty matches nothing.                                                                                                      | empty              | [Certificates](certificates.md)                          |
| `MPA_UMAMI_ORIGIN`          | The website's self-hosted Umami. Set both Umami values or neither.                                                                                                                                | empty              | [Analytics](analytics.md)                                |
| `MPA_UMAMI_WEBSITE_ID`      | The website's id in that Umami. It is public.                                                                                                                                                     | empty              | [Analytics](analytics.md)                                |
| `SPA_UMAMI_WEBSITE_ID`      | The app's id in the website's Umami, a second website there. The app sends its four events to `MPA_UMAMI_ORIGIN` under it, and the admin app's Stats page counts them. Empty: none. It is public. | empty              | [Analytics](analytics.md#the-apps-events)                |
| `INDEXNOW_KEY`              | The website's IndexNow key, 8 to 128 letters, digits and dashes. Public. Empty turns IndexNow off.                                                                                                | empty              | [All pages](apps.md#indexnow), [Posts](blog.md#indexnow) |
| `SECURITY_CONTACT`          | Where to report a security problem: an email address or an `https://` address. The website publishes it in `/.well-known/security.txt`. Empty: no such file.                                      | empty              | [The three apps](apps.md#reporting-a-security-problem)   |
| `SECURITY_PAGE`             | The path of the website's page on how data is protected, such as `/security`. Sign-up links to it and `security.txt` names it. Empty: no link.                                                    | empty              | [The three apps](apps.md#reporting-a-security-problem)   |
| `DEMO_ORIGIN`               | A demo on its own host, an `https://` origin. Every try link goes to its `/try`. Empty keeps them on the app.                                                                                     | empty              | [The public demo](demo.md#a-demo-on-its-own-host)        |
| `DEVTO_API_KEY`             | A Dev.to API key, read by the worker. Secret. Set, it copies each live post to Dev.to once. Empty turns it off.                                                                                   | empty              | [Blog](blog.md#the-devto-cross-post)                     |
| `BLOG_POST_FILES`           | `true` publishes the post files of `libs/server/blog/seed-posts/` at every worker start. Delete Seed's own first.                                                                                 | empty              | [Blog](blog.md#posts-kept-as-files)                      |
| `MASTODON_ACCESS_TOKEN`     | A Mastodon access token (`write:statuses`), read by the worker. Secret. Empty keeps Mastodon manual.                                                                                              | empty              | [Blog](blog.md#automatic-posts)                          |
| `MASTODON_INSTANCE_URL`     | The `https` address of the token's Mastodon server; the token is sent only there. Empty keeps Mastodon manual.                                                                                    | empty              | [Blog](blog.md#automatic-posts)                          |
| `BLUESKY_IDENTIFIER`        | The Bluesky handle the worker posts as. Set it with the app password.                                                                                                                             | empty              | [Blog](blog.md#automatic-posts)                          |
| `BLUESKY_APP_PASSWORD`      | A Bluesky app password, read by the worker. Secret. Empty keeps Bluesky manual.                                                                                                                   | empty              | [Blog](blog.md#automatic-posts)                          |
| `BLUESKY_SERVICE`           | Another Bluesky server than `https://bsky.social`.                                                                                                                                                | empty              | [Blog](blog.md#automatic-posts)                          |
| `HASHNODE_TOKEN`            | A Hashnode personal access token, read by the worker. Secret. Empty keeps Hashnode manual.                                                                                                        | empty              | [Blog](blog.md#automatic-posts)                          |
| `HASHNODE_PUBLICATION_ID`   | The Hashnode publication the worker publishes to.                                                                                                                                                 | empty              | [Blog](blog.md#automatic-posts)                          |
| `LINKEDIN_ACCESS_TOKEN`     | From `deno task linkedin:sign-in`, read by the worker. Secret. Empty keeps LinkedIn manual.                                                                                                       | empty              | [Blog](blog.md#linkedin)                                 |
| `LINKEDIN_MEMBER_ID`        | From `deno task linkedin:sign-in`: the profile the worker posts on.                                                                                                                               | empty              | [Blog](blog.md#linkedin)                                 |
| `LINKEDIN_TOKEN_EXPIRES_AT` | From `deno task linkedin:sign-in`: when the sign-in runs out (ISO 8601). The admin warns 14 days before.                                                                                          | empty              | [Blog](blog.md#linkedin)                                 |
| `YOUTUBE_CLIENT_ID`         | From `deno task youtube:sign-in`, read by the worker for approved long video uploads. Set all three YouTube settings together.                                                                    | empty              | [Blog](blog.md#youtube)                                  |
| `YOUTUBE_CLIENT_SECRET`     | From `deno task youtube:sign-in`, read by the worker. Secret.                                                                                                                                     | empty              | [Blog](blog.md#youtube)                                  |
| `YOUTUBE_REFRESH_TOKEN`     | From `deno task youtube:sign-in`, read by the worker. Secret. Empty leaves YouTube video sends failing with no sender.                                                                            | empty              | [Blog](blog.md#youtube)                                  |
| `ADMIN_DOMAIN`              | The admin app's host, with the `admin` profile. Empty turns the operator area off.                                                                                                                | `admin.localhost`  | [The three apps](apps.md#deploy-the-admin-app)           |
| `ERRORS_DOMAIN`             | GlitchTip's host, with the `errors` profile.                                                                                                                                                      | `errors.localhost` | [The stack](stack.md#error-tracking)                     |

| Profile           | What it starts                                                                                           | Guide                                   |
| ----------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `monitoring`      | This project's VictoriaMetrics, VictoriaLogs, Grafana, vmalert and Alertmanager.                         | [The stack](stack.md#monitoring)        |
| `telemetry`       | Only the senders (vmagent, Vector, the socket proxy, the Postgres exporter), for another server.         | [The stack](stack.md#monitoring)        |
| `host-monitoring` | node-exporter and cAdvisor, which watch the whole host. One project per server.                          | [Several projects](several-projects.md) |
| `mpa`             | The public website at `MPA_DOMAIN`.                                                                      | [The three apps](apps.md)               |
| `admin`           | The admin app at `ADMIN_DOMAIN`.                                                                         | [The three apps](apps.md)               |
| `backup`          | The daily backup. Needs the backup variables.                                                            | [Backups](backups.md)                   |
| `files`           | The bundled file store, Garage. Leave it out to use another S3 store.                                    | [Files](files.md)                       |
| `errors`          | This project's own error tracker, GlitchTip, at `ERRORS_DOMAIN`. Then run `deno task errors:setup` once. | [The stack](stack.md#error-tracking)    |

## Database

| Variable                                     | What it does                                                                              | Example      | Guide                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------ | ------------------------------------------ |
| `DB_CPU_LIMIT`, `DB_MEM_LIMIT`               | Postgres's CPU and memory limit.                                                          | `2`, `2048m` | [Capacity](capacity.md)                    |
| `DB_SHARED_BUFFERS`                          | Postgres's shared buffers. About a quarter of `DB_MEM_LIMIT`.                             | `512MB`      |                                            |
| `DB_WORK_MEM`                                | Memory per sort or hash, per connection.                                                  | `16MB`       |                                            |
| `DB_MAINTENANCE_WORK_MEM`                    | Memory for vacuum and index builds.                                                       | `128MB`      |                                            |
| `DB_EFFECTIVE_CACHE_SIZE`                    | What the planner assumes the cache holds. About three quarters of the limit.              | `1536MB`     |                                            |
| `DB_AUTOVACUUM_WORK_MEM`                     | Memory per autovacuum worker.                                                             | `128MB`      |                                            |
| `DB_HOST`, `DB_PORT`                         | Where tasks you run outside Compose reach Postgres. Compose sets its own inside.          | `db`, `5432` | [Development](development.md)              |
| `DB_NAME`                                    | The database's name. Production uses another one than development.                        | `app_dev`    | [Restore](restore.md)                      |
| `DB_USER`                                    | The database user. PgBouncer logs in with it too.                                         | `app`        |                                            |
| `DB_PASS`                                    | The database password. PgBouncer logs in with it too.                                     | secret       | [Deploy](deploy.md#the-env-file)           |
| `PGBOUNCER_POOL_SIZE`                        | How many connections PgBouncer keeps to Postgres. Keep it under 30 minus the direct ones. | `20`         | [The stack](stack.md#database-connections) |
| `PGBOUNCER_MAX_CLIENT_CONN`                  | How many connections PgBouncer accepts from the apps.                                     | `200`        | [The stack](stack.md#database-connections) |
| `PGBOUNCER_CPU_LIMIT`, `PGBOUNCER_MEM_LIMIT` | PgBouncer's CPU and memory limit.                                                         | `0.5`, `64M` |                                            |

The five memory settings are commented out in the example; the values shown are their defaults,
sized for `DB_MEM_LIMIT=2048m`. Raise them together with the limit.

## Proxy and certificates

| Variable                             | What it does                                                                           | Example         | Guide                                                             |
| ------------------------------------ | -------------------------------------------------------------------------------------- | --------------- | ----------------------------------------------------------------- |
| `PROXY_CPU_LIMIT`, `PROXY_MEM_LIMIT` | Traefik's CPU and memory limit.                                                        | `1`, `512m`     |                                                                   |
| `PROXY_LOG_LEVEL`                    | Traefik's log level. `debug` logs every request: use it on your own machine only.      | `info`          |                                                                   |
| `PROXY_HTTPS_HOST_PORT`              | Where the proxy listens for HTTPS. A server sets `443`.                                | `127.0.0.1:443` | [Deploy](deploy.md#the-env-file)                                  |
| `PROXY_HTTP_HOST_PORT`               | Where the proxy listens for HTTP. A server sets `80`.                                  | `127.0.0.1:80`  | [Deploy](deploy.md#the-env-file)                                  |
| `TRAEFIK_ACME_EMAIL`                 | Contact address for the Let's Encrypt account. It refuses `example.com`.               | empty           | [Certificates](certificates.md)                                   |
| `TRAEFIK_CERT_RESOLVER`              | The resolver the production routes use. Set your shared Traefik's name, if it has one. | `myresolver`    | [Several projects](several-projects.md#a-traefik-you-already-run) |

Keep the two proxy ports on `127.0.0.1` on your own machine: in development the proxy serves routes
that let anyone become an administrator.

## Valkey

| Variable                       | What it does                                                                   | Example          | Guide                                   |
| ------------------------------ | ------------------------------------------------------------------------------ | ---------------- | --------------------------------------- |
| `KV_CPU_LIMIT`, `KV_MEM_LIMIT` | Valkey's container CPU and memory limit.                                       | `1`, `512m`      |                                         |
| `KV_MEM_INNER_LIMIT`           | Valkey's own memory cap, under the container's.                                | `400mb`          |                                         |
| `KV_HOSTNAME`, `KV_PORT`       | Where tasks you run outside Compose reach Valkey. Compose sets its own inside. | `kv`, `6379`     |                                         |
| `KV_PASSWORD`                  | Valkey's password. Valkey and the API refuse to start without it.              | secret           | [Deploy](deploy.md#the-env-file)        |
| `KV_HOST_PORT`                 | Where Valkey is published on this machine. Keep `127.0.0.1`.                   | `127.0.0.1:6380` | [Several projects](several-projects.md) |

## File store

| Variable                               | What it does                                                                                                          | Example       | Guide                           |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------- |
| `FILES`                                | On unless `false`, which runs without a store, needs none of the `S3_*` settings and hides the apps' upload controls. | empty         | [Files](files.md#without-files) |
| `S3_ENDPOINT`                          | Where the API reaches the store. Empty: this project's Garage.                                                        | empty         | [Files](files.md)               |
| `S3_PUBLIC_ENDPOINT`                   | Where browsers reach it, in the links the API signs. Empty: `https://<DOMAIN>`.                                       | empty         | [Files](files.md)               |
| `S3_REGION`                            | The store's region.                                                                                                   | `garage`      | [Files](files.md)               |
| `S3_BUCKET`                            | The bucket. Empty: `<PROJECT>-files`.                                                                                 | empty         | [Files](files.md)               |
| `S3_ACCESS_KEY_ID`                     | The store's key id. Garage wants `GK` and 24 hex characters.                                                          | placeholder   | [Files](files.md)               |
| `S3_SECRET_ACCESS_KEY`                 | The key's secret, 64 hex characters for Garage. The API refuses to start without the key.                             | secret        | [Files](files.md)               |
| `GARAGE_RPC_SECRET`                    | Garage's internal secret, 64 hex characters.                                                                          | secret        | [Files](files.md)               |
| `GARAGE_CPU_LIMIT`, `GARAGE_MEM_LIMIT` | Garage's CPU and memory limit.                                                                                        | `0.5`, `256M` |                                 |

For another store, such as Hetzner Object Storage, take `files` out of `COMPOSE_PROFILES`, set the
endpoints, region, bucket and key, and allow `PUT` and `GET` from `https://<DOMAIN>` in its CORS
rules.

## Monitoring

| Variable                   | What it does                                                                                     | Example  | Guide                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------ | -------- | --------------------------------------------------- |
| `VM_REMOTE_WRITE_URL`      | Where metrics go, as a full remote-write address. Empty: this project's VictoriaMetrics.         | empty    | [The stack](stack.md#monitoring)                    |
| `VM_REMOTE_WRITE_USERNAME` | HTTP basic auth user for it. Empty when the server asks for none.                                | empty    | [The stack](stack.md#monitoring)                    |
| `VM_REMOTE_WRITE_PASSWORD` | Its password.                                                                                    | empty    | [The stack](stack.md#monitoring)                    |
| `VLOGS_URL`                | Where logs go, as a VictoriaLogs base address. Empty: this project's VictoriaLogs.               | empty    | [The stack](stack.md#monitoring)                    |
| `VLOGS_USERNAME`           | HTTP basic auth user for it.                                                                     | empty    | [The stack](stack.md#monitoring)                    |
| `VLOGS_PASSWORD`           | Its password.                                                                                    | empty    | [The stack](stack.md#monitoring)                    |
| `MONITORING_NETWORK`       | The Docker network of a monitoring stack on the same host, which vmagent joins.                  | empty    | [The stack](stack.md#shared-stack-on-the-same-host) |
| `VLOGS_SHIP`               | `false` keeps Vector's metrics but ships no logs. Empty or `true` ships them.                    | empty    | [The stack](stack.md#shared-stack-on-the-same-host) |
| `ALERT_NTFY_URL`           | The ntfy server for `monitoring` and chargeback alerts. Empty sends alerts nowhere.              | empty    | [The stack](stack.md#alerts)                        |
| `ALERT_NTFY_TOPIC`         | The ntfy topic.                                                                                  | `alerts` | [The stack](stack.md#alerts)                        |
| `ALERT_NTFY_TOKEN`         | An ntfy access token. Empty for a topic anyone may post to.                                      | empty    | [The stack](stack.md#alerts)                        |
| `OTEL_DENO`                | `false` stops the API and the worker sending Deno's runtime metrics. Empty or `true` sends them. | empty    | [The stack](stack.md#monitoring)                    |

To send to another server, put `telemetry` in `COMPOSE_PROFILES` instead of `monitoring` and set the
two addresses. Without either profile nothing is sent and none of the senders runs.

Every pair below is optional: the values shown are Compose's defaults.

| Containers (CPU, memory limit)                               | Value         |
| ------------------------------------------------------------ | ------------- |
| `VMAGENT_CPU_LIMIT`, `VMAGENT_MEM_LIMIT`                     | `0.2`, `128M` |
| `VECTOR_CPU_LIMIT`, `VECTOR_MEM_LIMIT`                       | `0.2`, `128M` |
| `VICTORIAMETRICS_CPU_LIMIT`, `VICTORIAMETRICS_MEM_LIMIT`     | `0.5`, `256M` |
| `VICTORIALOGS_CPU_LIMIT`, `VICTORIALOGS_MEM_LIMIT`           | `0.5`, `256M` |
| `VMALERT_CPU_LIMIT`, `VMALERT_MEM_LIMIT`                     | `0.2`, `128M` |
| `ALERTMANAGER_CPU_LIMIT`, `ALERTMANAGER_MEM_LIMIT`           | `0.1`, `64M`  |
| `POSTGRES_EXPORTER_CPU_LIMIT`, `POSTGRES_EXPORTER_MEM_LIMIT` | `1`, `512m`   |
| `GRAFANA_CPU_LIMIT`, `GRAFANA_MEM_LIMIT`                     | `1`, `512m`   |
| `NODEEXPORTER_CPU_LIMIT`, `NODEEXPORTER_MEM_LIMIT`           | `1`, `512m`   |
| `CADVISOR_CPU_LIMIT`, `CADVISOR_MEM_LIMIT`                   | `1`, `512m`   |

`GRAFANA_PASS` is Grafana's `admin` password, read on its first start only
([Admin consoles](operator-access.md#admin-consoles)). A deploy refuses `admin` as its value too,
since that is Grafana's built-in password.

## The app

| Variable                                 | What it does                                                                                                                                    | Example       | Guide                                          |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------- |
| `DENO_VERSION`                           | The Deno version every image is built on.                                                                                                       | `2.9.7`       |                                                |
| `APP_RUNTIME`                            | The runtime of the API, the worker, the migration and the website: `deno` (the default), `node` or `bun`.                                       | `deno`        | [The three apps](apps.md#runtime)              |
| `API_CPU_LIMIT`, `API_MEM_LIMIT`         | The API's CPU and memory limit.                                                                                                                 | `1`, `512M`   | [Capacity](capacity.md)                        |
| `API_PORT`                               | The port the API listens on inside its container.                                                                                               | `8000`        |                                                |
| `API_WS_PORT`                            | The port the API's WebSocket, `/api/ws`, listens on inside its container.                                                                       | `8001`        | [Products](products.md)                        |
| `WORKER_CPU_LIMIT`, `WORKER_MEM_LIMIT`   | The worker's CPU and memory limit. The memory must cover the worker and one picture being decoded.                                              | `0.5`, `1G`   | [Memory](file-uploads.md#memory)               |
| `MIGRATE_CPU_LIMIT`, `MIGRATE_MEM_LIMIT` | The one-shot migration's CPU and memory limit.                                                                                                  | `0.5`, `256M` |                                                |
| `MPA_CPU_LIMIT`, `MPA_MEM_LIMIT`         | The website's CPU and memory limit, with the `mpa` profile.                                                                                     | `1`, `512M`   |                                                |
| `ADMIN_CPU_LIMIT`, `ADMIN_MEM_LIMIT`     | The admin app's CPU and memory limit, with the `admin` profile.                                                                                 | `0.5`, `128M` |                                                |
| `AUTH_COOKIE_SECRET`                     | Signs the session cookie. At least 32 characters, or the API refuses to start.                                                                  | secret        | [Deploy](deploy.md#the-env-file)               |
| `AUTH_PEPPER`                            | Mixed into every password hash, and encrypts authenticator secrets. At least 32 characters.                                                     | secret        | [Deploy](deploy.md#the-env-file)               |
| `SEED_PASSWORD`                          | The development administrator's password for `db:seed` and `db:reset`, 8 to 50 characters.                                                      | secret        | [Development](development.md)                  |
| `DEMO_MODE`                              | `true` runs the public demo: a nightly wipe and sample data. Never with real users.                                                             | empty         | [The public demo](demo.md)                     |
| `DEMO_ADMIN_PASSWORD`                    | With `DEMO_MODE=true`, the password of `admin@example.com` after every reset. Unset: no operator.                                               | empty         | [The public demo](demo.md)                     |
| `DEMO_SIGN_UP_URL`                       | With `DEMO_MODE=true`, the real sign-up page the guest banner links to. Unset: no link.                                                         | empty         | [The public demo](demo.md)                     |
| `GUEST_MODE`                             | "Try it now" without signing up. On unless `false`.                                                                                             | empty         | [Guests](guests.md)                            |
| `SIGN_UP`                                | `open`: anyone may make an account. `invite`: only invited people; also turns guests off.                                                       | empty         | [Deploy](deploy.md#who-may-sign-up)            |
| `LARGE_IMPORTS`                          | `true` or `false`: import files of any size. Unset: on with billing and the demo off.                                                           | empty         | [Plans](billing-plans.md)                      |
| `SPA`                                    | The signed-in app. On unless `false`, which also closes sign-up.                                                                                | empty         | [The three apps](apps.md#without-the-spa)      |
| `SEARCH_INSIGHTS`                        | Counts what people search for in the palette. On unless `false`, which leaves the route out and stops the SPA from sending events.              | empty         | [Search insights](search-insights.md)          |
| `NOTES`                                  | Notes and attachments. On unless `false`, which turns their API, move, exports, welcome note and the website's API reference off; tags stay on. | empty         | [Start a product](start-a-product.md#settings) |
| `ATTACHMENT_UPLOAD_FILES_PER_HOUR`       | Files one person may upload per hour. Empty: 50.                                                                                                | empty         | [Files](files.md)                              |
| `ATTACHMENT_UPLOAD_BYTES_PER_HOUR`       | Bytes one person may upload per hour. Empty: 52428800 (50 MiB).                                                                                 | empty         | [Files](files.md)                              |
| `OPERATION_COMMANDS_PER_MINUTE`          | Writes one signed-in person may make per minute. Empty: 120.                                                                                    | empty         | [Architecture](architecture.md)                |
| `OPERATION_QUERIES_PER_MINUTE`           | Reads one signed-in person may make per minute. Empty: 600.                                                                                     | empty         | [Architecture](architecture.md)                |
| `GUEST_OPERATION_COMMANDS_PER_MINUTE`    | Writes all guests on one client address may make per minute. Empty: 60.                                                                         | empty         | [Guests](guests.md)                            |
| `GUEST_OPERATION_QUERIES_PER_MINUTE`     | Reads all guests on one client address may make per minute. Empty: 300.                                                                         | empty         | [Guests](guests.md)                            |
| `RATE_LIMITER_WINDOW_MS`                 | The rate limits' window, in milliseconds.                                                                                                       | `60000`       | [Load tests](load-tests.md)                    |
| `RATE_LIMITER_STRICT_LIMIT`              | Requests per window to the strict account routes, such as sign-in, per person or client address.                                                | `30`          | [Load tests](load-tests.md)                    |
| `RATE_LIMITER_LIMIT`                     | Requests per window to the other routes, per person or address; admin thumbnails get 10 times.                                                  | `100`         | [Load tests](load-tests.md)                    |
| `RATE_LIMITER_OTP_WINDOW_MS`             | The one-time-code window, in milliseconds.                                                                                                      | `900000`      |                                                |
| `RATE_LIMITER_OTP_LIMIT`                 | One-time-code checks per user per window.                                                                                                       | `5`           |                                                |

Operations are `/api/call/<name>`, the socket's calls and signed-in REST writes together.

## Mail

With `ENV=dev`, mail goes to the worker's log and the `dev_mail` table, and these are ignored. In
production all five must be set, or nothing is sent. The API and the worker still start, and log
one warning naming the missing ones.

| Variable    | What it does             | Example                  |
| ----------- | ------------------------ | ------------------------ |
| `SMTP_HOST` | The mail server.         | empty                    |
| `SMTP_PORT` | Its port.                | `587`                    |
| `SMTP_USER` | The user to sign in as.  | empty                    |
| `SMTP_PASS` | Its password.            | empty                    |
| `SMTP_FROM` | The sender, with a name. | `"App <hi@example.com>"` |

The worker sends the mail, such as sign-in and password reset codes. The API reads these settings
too: without them, a person who signs up with a password is told that codes can't be sent right now.

## Billing

| Variable                           | What it does                                                                                                                                 | Example | Guide                                    |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------- |
| `BILLING_PROVIDER`                 | `stripe`, or empty: off in production, the development provider with `ENV=dev`.                                                              | empty   | [Billing](billing.md)                    |
| `STRIPE_SECRET_KEY`                | Stripe's secret key. With `stripe`, the API refuses to start without all three Stripe values.                                                | empty   | [Billing](billing.md)                    |
| `STRIPE_WEBHOOK_SECRET`            | The webhook's signing secret.                                                                                                                | empty   | [Billing](billing.md)                    |
| `STRIPE_PRICE_PRO`                 | The Pro plan's price id.                                                                                                                     | empty   | [Billing](billing.md)                    |
| `STRIPE_PRICE_PRO_YEARLY`          | The Pro plan's yearly price id. Required when Pro has a yearly price, refused when it has none.                                              | empty   | [Billing](billing.md)                    |
| `STRIPE_PRICE_PRO_FOUNDING`        | Pro's founding monthly price id. Required when Pro has `founding`, refused when it has none.                                                 | empty   | [Billing](billing.md)                    |
| `STRIPE_PRICE_PRO_FOUNDING_YEARLY` | Pro's founding yearly price id. Required when `founding` has a yearly amount, else refused.                                                  | empty   | [Billing](billing.md)                    |
| `BILLING_GRACE_DAYS`               | Days a group whose payment failed keeps its plan, 0 to 90. Empty: 7.                                                                         | empty   | [Billing](billing.md)                    |
| `BILLING_TRIAL_REQUIRES_CARD`      | Whether a trial asks for a card. Empty: `true`. With `false`, a trial that ends without one goes back to Free.                               | empty   | [Billing](billing.md)                    |
| `BILLING_PROMOTION_CODES`          | Whether checkout takes a promotion code made in Stripe. Empty: `false`.                                                                      | empty   | [Billing](billing.md#promotion-codes)    |
| `BILLING_REFERRALS`                | `true` enables referral links and a month's credit for both groups on a qualifying referral. Requires billing. Unset or empty means `false`. | empty   | [Billing](billing.md#referrals)          |
| `BILLING_TAX`                      | Whether checkout collects EU and UK VAT with Stripe Tax. Empty: `false`.                                                                     | empty   | [Billing](billing.md#tax-eu-and-uk-vat)  |
| `STRIPE_PRICE_CREDITS`             | The one-time `credits` product's price id. Empty: it cannot be bought.                                                                       | empty   | [Billing](billing.md#one-time-purchases) |
| `BILLING_MANAGED_PAYMENTS`         | Whether Stripe sells as merchant of record. Empty: `false`. Replaces `BILLING_TAX`.                                                          | empty   | [Billing](billing.md#managed-payments)   |

Use Stripe's test-mode keys outside production.

## Catalog and statistics

| Variable                    | What it does                                                                                                             | Example | Guide                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------- | -------------------------------- |
| `CATALOG`                   | `true` turns the catalog on.                                                                                             | empty   | [Catalog](catalog.md)            |
| `CATALOG_CURRENCY`          | The ISO 4217 code of every price. Empty: `USD`.                                                                          | empty   | [Catalog](catalog.md)            |
| `CATALOG_LANGUAGES`         | The languages of its texts, comma-separated, the default first. Empty: `en`.                                             | empty   | [Catalog](catalog.md)            |
| `CATALOG_AI_API_KEY`        | The language model's key for post texts. A secret, never logged. Empty: post texts off.                                  | empty   | [Catalog](catalog.md#post-texts) |
| `CATALOG_AI_BASE_URL`       | The model's API root, such as `https://api.deepseek.com`. Needed with the key.                                           | empty   | [Catalog](catalog.md#post-texts) |
| `CATALOG_AI_MODEL`          | The model's name at that provider. Needed with the key.                                                                  | empty   | [Catalog](catalog.md#post-texts) |
| `CATALOG_AI_MONTHLY_TOKENS` | The tokens every post together may spend per 30 days. Empty: `1000000`.                                                  | empty   | [Catalog](catalog.md#post-texts) |
| `CATALOG_ITEM_PATH`         | The website's item address for tracking links and IndexNow, with `{category}` and `{slug}`. Empty: `/{category}/{slug}`. | empty   | [Catalog](catalog.md)            |
| `UMAMI_API_URL`             | Your self-hosted Umami's address, for click counts and the admin app's Stats page.                                       | empty   | [Analytics](analytics.md)        |
| `UMAMI_API_TOKEN`           | A token from that Umami's `POST /api/auth/login`. Set both or neither. Never logged.                                     | empty   | [Analytics](analytics.md)        |
| `UMAMI_PUBLIC_URL`          | The Umami address tracking links send visitors to, when the server reaches it elsewhere. Empty: `UMAMI_API_URL`.         | empty   | [Catalog](catalog.md)            |

Tracking links are on with the catalog once `MPA_DOMAIN` is set. Without the Umami values they go
straight to the item, still tagged with `utm_source`.

## Self-improving review

`deno task signals` also reads the three Umami values above and the `DB_*` values.

| Variable                 | What it does                                                                                    | Example     | Guide                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------ |
| `SIGNALS_GOAL_EVENT`     | The Umami event that counts as the goal. Empty: no goal.                                        | `try-demo`  | [Self-improving](self-improving.md)                    |
| `SIGNALS_MAIN_TABLE`     | The table, or `schema.table`, whose new rows count; needs `created_at`. Empty: none.            | `notes`     | [Self-improving](self-improving.md)                    |
| `SIGNALS_DATABASE_URL`   | A read-only Postgres URL for the review. A secret. Empty: the `DB_*` values.                    | empty       | [Self-improving](self-improving.md)                    |
| `SIGNALS_DIRECTION_FILE` | Absolute path of the owner's private direction file, outside the repository. Empty: none.       | empty       | [Self-improving](self-improving.md#the-direction-file) |
| `SIGNALS_GITHUB_REPO`    | The one repository the review agent reads and posts to, as `owner/name`. Empty: no review runs. | `owner/app` | [Self-improving](self-improving.md#reach-github)       |
| `SIGNALS_NOTIFY`         | Where `signals:notify` and chargeback alerts go: `ntfy`, by `ALERT_NTFY_*`. Empty: off.         | `ntfy`      | [Self-improving](self-improving.md#tell-the-owner)     |

Each [operations source](self-improving.md#operations) is optional. Use base URLs without
credentials or query strings. Tokens are secret read-only bearer tokens.

| Source          | Required                                                                                                                                      | Optional                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| VictoriaLogs    | `SIGNALS_VLOGS_URL`, `PROJECT`                                                                                                                | `SIGNALS_VLOGS_TOKEN`   |
| VictoriaMetrics | `SIGNALS_VM_URL`, `PROJECT`                                                                                                                   | `SIGNALS_VM_TOKEN`      |
| vmalert         | `SIGNALS_VMALERT_URL`, `PROJECT`                                                                                                              | `SIGNALS_VMALERT_TOKEN` |
| Gatus           | `SIGNALS_GATUS_URL`                                                                                                                           | `SIGNALS_GATUS_TOKEN`   |
| GlitchTip       | `SIGNALS_GLITCHTIP_URL`, `SIGNALS_GLITCHTIP_TOKEN`, organization and project slugs in `SIGNALS_GLITCHTIP_ORG` and `SIGNALS_GLITCHTIP_PROJECT` | —                       |
| Woodpecker      | `SIGNALS_WOODPECKER_URL`, `SIGNALS_WOODPECKER_TOKEN`, numeric `SIGNALS_WOODPECKER_REPO_ID`, default branch in `SIGNALS_WOODPECKER_BRANCH`     | —                       |

## Mail subscriptions

| Variable                       | What it does                                                                                                                  | Example | Guide                           |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------- |
| `SUBSCRIBERS_SECRET`           | Signs every confirm and unsubscribe link. At least 32 printable characters, not the cookie secret: `openssl rand -base64 48`. | empty   | [Architecture](architecture.md) |
| `SUBSCRIBERS_PREVIOUS_SECRETS` | After a rotation, the earlier secrets, comma-separated. They only check old links.                                            | empty   | [Architecture](architecture.md) |

Unset in production, the secret turns subscriptions off. With `ENV=dev`, unset signs with a public
development value.

## Bot check

Set both keys to enable the [bot check](bot-check.md). Leaving both unset or empty turns it off.
The API refuses to start with only one key.

| Variable               | What it does                                                       |
| ---------------------- | ------------------------------------------------------------------ |
| `TURNSTILE_SITE_KEY`   | Public key for the Turnstile widget on the website and in the app. |
| `TURNSTILE_SECRET_KEY` | Secret the API uses to verify the widget's response.               |

## Sign-in providers

A provider is on only when both of its values are set. Otherwise its button is hidden and its
routes answer 404. Register `https://<DOMAIN>/api/auth/google/callback`, or `/github/callback`.

| Variable               | What it does            | Guide                                     |
| ---------------------- | ----------------------- | ----------------------------------------- |
| `GOOGLE_CLIENT_ID`     | Google's client id.     | [Sign-in providers](sign-in-providers.md) |
| `GOOGLE_CLIENT_SECRET` | Google's client secret. | [Sign-in providers](sign-in-providers.md) |
| `GITHUB_CLIENT_ID`     | GitHub's client id.     | [Sign-in providers](sign-in-providers.md) |
| `GITHUB_CLIENT_SECRET` | GitHub's client secret. | [Sign-in providers](sign-in-providers.md) |

## Passkeys in the Android app

Set both or neither; one alone, or a malformed value, stops the API at start. Set, the site
publishes `/.well-known/assetlinks.json` for the app, so the app opens the provider sign-in's app
link, and the API accepts the app's passkeys.

| Variable                    | What it does                                                                              | Guide                                  |
| --------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------- |
| `ANDROID_APP_ID`            | The Android app's id, such as `com.example.app`.                                          | [The Android app](android.md#passkeys) |
| `ANDROID_CERT_FINGERPRINTS` | The SHA-256 fingerprints of the keys that sign the app, comma-separated, colons optional. | [The Android app](android.md#passkeys) |

## Telegram

| Variable                  | What it does                                                                                               | Guide                   |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------- |
| `TELEGRAM_BOT_TOKEN`      | The bot's token from @BotFather. Empty turns the bot off.                                                  | [Telegram](telegram.md) |
| `TELEGRAM_BOT_USERNAME`   | The bot's username, without `@`.                                                                           | [Telegram](telegram.md) |
| `TELEGRAM_WEBHOOK_SECRET` | Production: the secret Telegram sends to `https://<DOMAIN>/api/webhooks/telegram`. `openssl rand -hex 32`. | [Telegram](telegram.md) |
| `TELEGRAM_POLLING`        | `true` or `false` overrides the default: polling with `ENV=dev`, the webhook in production.                | [Telegram](telegram.md) |
| `TELEGRAM_API_URL`        | A local Bot API server. Empty: `https://api.telegram.org`.                                                 | [Telegram](telegram.md) |

## Error tracking and the SPA's modules

| Variable                                     | What it does                                                                                                                                                                                                 | Guide                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `ERROR_REPORT_DSN`                           | A GlitchTip or Sentry DSN for the API's unhandled errors. Empty: no reporting.                                                                                                                               | [The stack](stack.md#error-tracking)                         |
| `SPA_ERROR_REPORT_DSN`                       | The same for the browser. Public; the SPA container reads it on start, so a restart applies it.                                                                                                              | [The stack](stack.md#error-tracking)                         |
| `GLITCHTIP_DB_PASS`, `GLITCHTIP_SECRET_KEY`  | With the `errors` profile: the password of GlitchTip's database user, and its signing key. Secret; `deno task init` generates them.                                                                          | [The stack](stack.md#error-tracking)                         |
| `GLITCHTIP_ADMIN_PASSWORD`                   | With the `errors` profile: the first password of GlitchTip's superuser, `DEV_EMAIL`. Secret; `deno task init` generates it.                                                                                  | [The stack](stack.md#error-tracking)                         |
| `GLITCHTIP_CPU_LIMIT`, `GLITCHTIP_MEM_LIMIT` | GlitchTip's CPU and memory limit. Example: `1`, `1G`.                                                                                                                                                        |                                                              |
| `EMAIL_URL`                                  | With the `errors` profile: the SMTP server for GlitchTip's alert mail, sent from `SMTP_FROM`. Secret. Empty: no alert mail.                                                                                  | [The stack](stack.md#error-tracking)                         |
| `SOURCEMAPS_URL`, `SOURCEMAPS_TOKEN`         | Production: the tracker's public address and an API token with the `project:releases` scope, for the upload of the SPA's source maps on each deploy. The token is secret. Either empty: nothing is uploaded. | [The stack](stack.md#error-tracking)                         |
| `SOURCEMAPS_ORG`, `SOURCEMAPS_PROJECT`       | The organization's slug and the SPA's project slug (empty: `spa`) the maps go to.                                                                                                                            | [The stack](stack.md#error-tracking)                         |
| `SPA_REALTIME`                               | `false` or `0` turns the WebSocket off: the page uses HTTP and checks for changes every 30 seconds.                                                                                                          | [Offline](offline.md)                                        |
| `SPA_OFFLINE`                                | `false` or `0` turns the offline layer off: no device copy and no queue of writes.                                                                                                                           | [Offline](offline.md)                                        |
| `SPA_OFFLINE_WINDOW`                         | How many of each group's newest notes the device keeps. Default `10000`; `0` keeps every note; `1` to `100000` sets the window.                                                                              | [Offline data](offline-data.md#a-window-of-the-newest-notes) |
| `SPA_NOTES`                                  | `false` or `0` hides the notes example's screens, with the API's `NOTES=false`.                                                                                                                              | [Start a product](start-a-product.md#settings)               |
| `SPA_CPU_LIMIT`, `SPA_MEM_LIMIT`             | The SPA container's limits. Example: `4`, `4G`, which the development Vite server needs. On a server, `1` and `512M`: Docker refuses more CPUs than the server has.                                          |                                                              |
| `ADMIN_DEV_MEM_LIMIT`                        | The development admin container's memory limit, for its Vite server. `1G` when empty.                                                                                                                        |                                                              |

## Backups

| Variable                              | What it does                                                                         | Guide                 |
| ------------------------------------- | ------------------------------------------------------------------------------------ | --------------------- |
| `BACKUP_RESTIC_REPOSITORY`            | The restic repository, such as `s3:https://s3.example.com/app-backups`. Not `sftp:`. | [Backups](backups.md) |
| `BACKUP_RESTIC_PASSWORD`              | Encrypts the repository. Keep a copy away from the server.                           | [Backups](backups.md) |
| `S3_BUCKET_BACKUPS_ACCESS_KEY_ID`     | The backup bucket's key id.                                                          | [Backups](backups.md) |
| `S3_BUCKET_BACKUPS_SECRET_ACCESS_KEY` | The backup bucket's key secret.                                                      | [Backups](backups.md) |

## Published ports

Each is `127.0.0.1:<port>` on this machine; never `0.0.0.0`. Two projects on one machine need
different ports ([Several projects](several-projects.md)).

| Variable            | What it publishes | Example          |
| ------------------- | ----------------- | ---------------- |
| `DB_HOST_PORT`      | Postgres.         | `127.0.0.1:5432` |
| `GRAFANA_HOST_PORT` | Grafana.          | `127.0.0.1:3000` |

`KV_HOST_PORT`, under Valkey, publishes Valkey the same way.

## Deploy

Read by `deno task deploy` only. It stops when one of the first two is empty.

| Variable         | What it does                                                                    | Example | Guide                                 |
| ---------------- | ------------------------------------------------------------------------------- | ------- | ------------------------------------- |
| `SSH_TO_SERVER`  | The SSH destination: `user@host`, or a `Host` alias from `~/.ssh/config`.       | empty   | [Deploy an update](deploy-updates.md) |
| `PATH_ON_SERVER` | The app's directory on the server, absolute or relative to the SSH user's home. | empty   | [Deploy an update](deploy-updates.md) |
| `DENO_ON_SERVER` | The command that runs Deno there. `~/.deno/bin` is searched first.              | `deno`  | [Deploy an update](deploy-updates.md) |

## Next

- [Deploy to a server](deploy.md)
- [The three apps](apps.md)
