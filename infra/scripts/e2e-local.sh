#!/usr/bin/env bash
# Runs the browser tests of the SPA (`e2e/*.e2e.ts`) against a stack of its own, so they need
# neither `deno task dev`, Traefik, nor port 80 or 5432: `deno task e2e:local`.
#
# Usage: deno task e2e:local [arguments for `playwright test`]
#   deno task e2e:local                          every spec
#   deno task e2e:local e2e/sessions.e2e.ts      one spec; `e2e/notes.e2e.ts:42` runs one test
#   deno task e2e:local -g "signing another"     tests whose title matches
#   deno task e2e:local --smoke                  the smoke set: the specs CI runs on a pull request
#                                                (`SMOKE_SPECS` of `e2e-local-plan.ts`)
#   deno task e2e:local --smoke --changed        CI's command: also each `e2e/*.e2e.ts` named in
#                                                `CI_PIPELINE_FILES`, a JSON array of changed files
#
# What it starts, each on a spare loopback port, and removes again when it ends or is stopped:
#   - Postgres and Valkey containers named `template-e2e-…`, with Podman or Docker (prefers
#     Podman when both are installed; `CONTAINER_PROVIDER` overrides it), their data in memory;
#   - the API, the worker and the Vite dev server of this checkout (`E2E_SPA=built` puts the
#     built SPA there instead, see below);
#   - a file store in memory for the API (`e2e-local-files.ts`), so a spec can upload a file;
#   - a proxy that serves them at one origin, `http://app.localhost:<port>`, and sets the client
#     address headers itself, as Traefik does (`e2e-local-proxy.ts`);
#   - the admin app's Vite dev server, and a second proxy that serves it with the API at
#     `http://admin.localhost:<port>`, the admin host (`ADMIN_DOMAIN`) the operator area answers on;
#   - with `E2E_SITE=1` only, the public website: built (`deno task mpa:build`) and served at
#     `http://site.localhost:<port>` against this stack's API. `deno task screens --site` sets it;
#     without it nothing of the website is built or started.
#
# A run that is killed removes nothing. The next one first removes what finished runs left
# (`e2e-local-reclaim.sh`; docs/browser-tests.md says what and what not).
#
# The specs name `http://app.localhost`, `http://admin.localhost` and `http://site.localhost`
# without a port, so they run from a copy that names the ports, under `e2e/results/` (ignored by
# git). Line numbers in a report match the tracked specs.
#
# `E2E_SPA` says what serves the SPA:
#   - `dev`: the Vite dev server, which compiles each module when a page asks for it;
#   - `built`: the SPA as a deploy serves it. The script builds the image of
#     `apps/spa/dockerfile.prod` (the base image first) and runs it, so the page is the hashed
#     bundle behind nginx with `apps/spa/nginx.conf`. The builds keep no image of their steps,
#     and the two images they make carry a label that names this run and are removed by it at
#     the end. Every run therefore builds from the start, which takes a minute or two.
# Left unset, the specs that start the app with no network (`OFFLINE_SPECS` of
# `e2e-local-plan.ts`) get the built SPA and every other spec the dev server
# (docs/offline-app-shell.md says why). One Playwright pass has one server, so a run makes two
# passes when it needs both: the dev server first, then the built SPA in its place.
#   deno task e2e:local                                            two passes: every spec
#   deno task e2e:local e2e/notes.e2e.ts                           one pass, dev server
#   deno task e2e:local e2e/offline.e2e.ts e2e/local-data.e2e.ts   one pass, built SPA
#   deno task e2e:local e2e/notes.e2e.ts e2e/offline.e2e.ts        two passes, one spec each
# An argument that is not a spec path goes to both passes. The exit code is Playwright's: the
# first pass's that is not 0. One exception: of two passes, one in which Playwright found no test
# (a `-g` that matches tests of the other pass only) does not fail the run; it fails when neither
# pass found one. The last lines give the counts of each pass, when the reporter prints them. The
# report of the second of two passes is in `e2e/report/offline`. Each pass's test output is kept
# in `results/` of its report folder, whatever the reporter. It holds the traces of its failed
# tests, except with `CI` set, which records none.
# With `E2E_SPA` set, every spec asked for runs in one pass against that server.
#
# `NOTES=false SPA_NOTES=false` runs the stack with the notes example off (docs/start-a-product.md).
# The API, the worker and Playwright get the variables of this shell: the API mounts no note route,
# and the specs' warm-up (`e2e/fixtures/stack.ts`) writes no note and opens no notes screen.
# `SPA_NOTES` and the other variables of `apps/spa/public-env.allow` reach the SPA's `/config.json`
# whatever serves it: the image and nginx write it with `apps/spa/runtime-config.sh`, and for the
# dev server the proxy answers with what that script writes. `e2e/notes-off.e2e.ts` runs only
# then; other specs expect the notes on.
#   NOTES=false SPA_NOTES=false deno task e2e:local e2e/notes-off.e2e.ts
# `FILES=false` runs the API without a file store, and the SPA gets `SPA_FILES` from it
# (docs/files.md).
#
# `deno task e2e:switched` runs each spec that needs `NOTES`, `SPA_NOTES` or `E2E_SITE` with them.
#
# CI runs this script too (ci-browser.yml, e2e-shards.yml and e2e-switched.yml in .woodpecker/, and
# .github/workflows/browser.yml), in a container that is thrown away afterwards and has no
# container tool. Two variables stand in for the containers there:
#   - `E2E_SERVICES=environment`: Postgres and Valkey are already running and named by `DB_HOST`,
#     `DB_PORT`, `DB_USER`, `DB_PASS`, `DB_NAME`, `KV_HOSTNAME`, `KV_PORT` and `KV_PASSWORD`. The
#     script waits for both, connects to `DB_NAME`, creates its own database
#     `template_e2e_app_<id>` there, runs the stack against that and drops it at the end, also
#     when the run fails or is stopped. The default, `containers`, starts
#     the two containers described above.
#   - `E2E_BUILT=nginx`: the built SPA is served by the nginx installed on this machine instead
#     of the image, on port 8080, as `e2e/spa/run.sh` does with `SPA_SERVER=nginx`. It builds the
#     SPA here and copies it and nginx's configuration under /etc and /usr/share, so it needs root
#     and an installed nginx, and it does not prove the `COPY` lines of the Dockerfile. Every spec
#     then runs against it in one pass, unless `E2E_SPA` says otherwise: the dev server sends about
#     620 modules for each page, which costs CI minutes. The default, `container`, builds and runs
#     the image.
#
# Needs: Deno, a container tool, `curl`, `openssl`, and the Chromium of the pinned Playwright
# (`deno task e2e:browser`). `E2E_CHROMIUM` names another Chromium
# binary to use instead. `E2E_LOCAL_TIMEOUT` is the deadline in seconds of the first Playwright
# pass, or of the only one (1500 by default). `E2E_OFFLINE_TIMEOUT` is the deadline of the second
# of two passes, the offline one (300 by default).
#
# Under a process cap, allow 3000 tasks: the cap counts threads, and Chromium with several
# Playwright workers passes 500.
#   systemd-run --user --scope --quiet -p TasksMax=3000 -p MemoryMax=8G deno task e2e:local
#
# The API and the worker read their web push keys from this run's scratch folder
# (`VAPID_KEYS_PATH`), a copy of
# infra/configs/vapid.json or new keys, so nothing is written to the checkout's root or
# infra/configs/. It never prints a secret.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
cd "$ROOT"
source infra/scripts/close-fds.sh
source infra/scripts/container-provider.sh
source infra/scripts/e2e-local-reclaim.sh

CONTAINER=""
SERVICES=${E2E_SERVICES:-containers}
BUILT_SERVER=${E2E_BUILT:-container}
case "$SERVICES" in containers | environment) ;; *)
  echo "E2E_SERVICES is \"$SERVICES\"; it must be containers or environment"
  exit 1
  ;;
esac
case "$BUILT_SERVER" in container | nginx) ;; *)
  echo "E2E_BUILT is \"$BUILT_SERVER\"; it must be container or nginx"
  exit 1
  ;;
esac
[ "$BUILT_SERVER" = container ] || E2E_SPA=${E2E_SPA:-built}
command -v deno >/dev/null || { echo "e2e:local needs deno"; exit 1; }
# The passes of this run: what serves the SPA, which specs it may see, and its arguments.
PASS_SERVER=()
PASS_SPECS=()
PASS_ARGS=() # the arguments of a pass, one per line
if [ -f linked.txt ]; then sh infra/scripts/linked.sh fetch; fi
PLAN=$(deno run --allow-read --allow-env=CI_PIPELINE_FILES infra/scripts/e2e-local-plan.ts "${E2E_SPA:-}" "$@")
while IFS= read -r line; do
  case "$line" in
    "pass "*)
      read -r _ server specs <<<"$line"
      PASS_SERVER+=("$server")
      PASS_SPECS+=("$specs")
      PASS_ARGS+=("")
      ;;
    "arg "*) PASS_ARGS[-1]+="${line#arg }"$'\n' ;;
  esac
done <<<"$PLAN"
[ ${#PASS_SERVER[@]} -gt 0 ] || { echo "e2e-local-plan.ts gave no pass"; exit 1; }
RUN_ID="$$-$RANDOM"
PG_NAME="template-e2e-pg-$RUN_ID"
KV_NAME="template-e2e-kv-$RUN_ID"
SPA_NAME="template-e2e-spa-$RUN_ID"
# Named after this run, so two runs at once never share an image.
BASE_IMAGE="template-e2e-local-base:$RUN_ID"
SPA_IMAGE="template-e2e-local-spa:$RUN_ID"
# On every container and image of this run, so a later run can tell whose they are.
IMAGE_LABEL="$E2E_RUN_LABEL=$RUN_ID"
LABELS=(--label "$IMAGE_LABEL" --label "$E2E_OWNER_LABEL=$E2E_OWNER")
COPY_DIR="$ROOT/e2e/results/.local-$RUN_ID"

# The container tool runs Postgres and Valkey, and the image of the built SPA.
TOOLS=(deno curl openssl)
if [ "$SERVICES" = containers ]; then
  CONTAINER=$(resolve_container_provider)
  TOOLS+=("$CONTAINER")
elif [[ " ${PASS_SERVER[*]} " == *" built "* ]]; then
  if [ "$BUILT_SERVER" = nginx ]; then
    TOOLS+=(nginx)
  else
    CONTAINER=$(resolve_container_provider)
    TOOLS+=("$CONTAINER")
  fi
fi
for tool in "${TOOLS[@]}"; do
  command -v "$tool" >/dev/null || { echo "e2e:local needs $tool"; exit 1; }
done

# Chromium resolves *.localhost itself; Playwright's own requests ask the system resolver.
if ! getent hosts app.localhost >/dev/null 2>&1; then
  echo "e2e:local: app.localhost does not resolve; add this line to /etc/hosts:" >&2
  echo "127.0.0.1 app.localhost" >&2
  exit 1
fi

log() { echo "[e2e:local] $*"; }

# Before this run starts anything: what killed runs left. The engine only if this run uses it.
ENGINE=$CONTAINER
e2e_local_reclaim "$ENGINE" "$ROOT/e2e/results" ||
  log "$CONTAINER did not answer, so what finished runs left there stays; going on"

SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/template-e2e-local.XXXXXXXX")
e2e_local_own "$SCRATCH" "$RUN_ID"
PIDS=()
CONTAINERS=()
BUILT=0
# The database this run made on a Postgres that was already running, and the one it connected to.
STACK_DB=
ADMIN_DB_NAME=

# Stops a process this script started, with its children: each is started with `setsid`, so it
# leads a process group. A server may not exit on SIGTERM while it has open connections, so the
# group is killed when it is still there after 4 s.
stop_group() {
  kill -TERM -- "-$1" 2>/dev/null || return 0
  for _ in $(seq 1 20); do
    kill -0 -- "-$1" 2>/dev/null || return 0
    sleep 0.2
  done
  # The group may end between the last check and this line; that is not a failure.
  kill -KILL -- "-$1" 2>/dev/null || true
}

cleanup() {
  set +e
  trap - EXIT
  trap '' INT TERM
  log "cleaning up"
  # Last started, first stopped: Playwright, the website, the proxies and dev servers, the
  # worker, the API, the files server.
  for ((i = ${#PIDS[@]} - 1; i >= 0; i--)); do stop_group "${PIDS[i]}"; done
  for name in "${CONTAINERS[@]}"; do
    timeout 60 "$CONTAINER" rm --force --volumes "$name" >/dev/null 2>&1
  done
  # Only this run's images: the label names the run. Unused ones, and the container is gone.
  if [ "$BUILT" = 1 ]; then
    timeout 120 "$CONTAINER" image prune --all --force --filter "label=$IMAGE_LABEL" >/dev/null 2>&1
  fi
  find "$COPY_DIR" -delete 2>/dev/null
  if [ -n "$STACK_DB" ]; then
    DB_NAME=$ADMIN_DB_NAME timeout 60 deno run --allow-net --allow-env tests/stack-database.ts \
      drop "$STACK_DB" >/dev/null 2>&1
  fi
  find "$SCRATCH" -delete
}
trap cleanup EXIT
# `deno task` forwards a signal the script also gets from its process group, so it arrives twice.
# The first one switches both off: a second `exit` during cleanup would end the script with
# cleanup half done.
trap 'trap "" INT TERM; exit 130' INT
trap 'trap "" INT TERM; exit 143' TERM

# Starts "$@" in the background as the leader of its own process group, with its output in
# $SCRATCH/<name>.log, and records it for cleanup.
start() { # <name> <command…>
  local name=$1
  shift
  (
    close_inherited_fds
    exec env "$E2E_RUN_MARK=$RUN_ID" setsid "$@"
  ) >"$SCRATCH/$name.log" 2>&1 &
  PIDS+=($!)
}

# Waits until <check> succeeds, at most <seconds>, and fails early when the process is gone.
wait_for() { # <name> <pid> <seconds> <check…>
  local name=$1 pid=$2 seconds=$3
  shift 3
  for _ in $(seq 1 $((seconds * 2))); do
    "$@" >/dev/null 2>&1 && return 0
    kill -0 "$pid" 2>/dev/null || { log "$name stopped"; tail -n 40 "$SCRATCH/$name.log"; return 1; }
    sleep 0.5
  done
  log "$name was not ready within $seconds s"
  tail -n 40 "$SCRATCH/$name.log"
  return 1
}

answers() { curl -fsS --max-time 2 -o /dev/null "$1"; }

# Prints <count> distinct spare ports on one line. Every listener stays open until all are
# picked, so the system cannot hand one port out twice.
spare_ports() {
  deno run --allow-net=127.0.0.1 infra/scripts/e2e-local-ports.ts "$1"
}

# Fill node_modules before anything else starts, so the API, Vite and Playwright do not each take
# Deno's node_modules lock on their first run. Three attempts, as in CI, each killed after five
# minutes, so a dropped or stalled download is retried instead of failing the run.
log "installing dependencies"
if [ -f linked.txt ]; then
  sh infra/scripts/linked.sh install
else
  timeout 300 deno install --frozen || { sleep 10; timeout 300 deno install --frozen; } ||
    { sleep 30; timeout 300 deno install --frozen; }
fi

# Throw-away secrets, never printed.
AUTH_COOKIE_SECRET=$(openssl rand -hex 32)
AUTH_PEPPER=$(openssl rand -hex 32)

if [ "$SERVICES" = containers ]; then
  DB_PASS=$(openssl rand -hex 24)
  KV_PASSWORD=$(openssl rand -hex 24)
  log "starting $PG_NAME and $KV_NAME with $CONTAINER"
  # Both keep their data in memory, inside the `--memory` cap. Postgres' mount is the image's
  # volume, the parent of PGDATA (/var/lib/postgresql/19/docker). WAL is capped: at the default
  # 1 GB the log alone fills the mount and Postgres panics.
  CONTAINERS+=("$PG_NAME")
  without_inherited_fds timeout 300 "$CONTAINER" run --detach --name "$PG_NAME" \
    "${LABELS[@]}" --pids-limit=500 --memory=2g \
    -e POSTGRES_USER=tester -e POSTGRES_PASSWORD="$DB_PASS" -e POSTGRES_DB=template_e2e \
    --tmpfs /var/lib/postgresql:size=1g \
    -p 127.0.0.1::5432 docker.io/library/postgres:19.0-alpine \
    postgres -c max_wal_size=256MB >/dev/null
  CONTAINERS+=("$KV_NAME")
  # REDISCLI_AUTH lets the `valkey-cli ping` below authenticate.
  without_inherited_fds timeout 300 "$CONTAINER" run --detach --name "$KV_NAME" \
    "${LABELS[@]}" --pids-limit=500 --memory=1g \
    -e REDISCLI_AUTH="$KV_PASSWORD" -p 127.0.0.1::6379 \
    --tmpfs /data:size=256m docker.io/valkey/valkey:8.1 \
    valkey-server --requirepass "$KV_PASSWORD" >/dev/null
  DB_PORT=$("$CONTAINER" port "$PG_NAME" 5432/tcp | head -n 1 | cut -d: -f2)
  KV_PORT=$("$CONTAINER" port "$KV_NAME" 6379/tcp | head -n 1 | cut -d: -f2)

  # Over TCP, not the unix socket: the image answers on the socket while it still initialises
  # (docs/handoff.md, "Traps in this codebase").
  timeout 90 "$CONTAINER" exec "$PG_NAME" sh -c \
    'until pg_isready -h 127.0.0.1 -U tester -d template_e2e -q; do sleep 0.5; done' ||
    { log "postgres was not ready within 90 s"; exit 1; }
  timeout 60 "$CONTAINER" exec "$KV_NAME" sh -c \
    'until valkey-cli ping 2>/dev/null | grep -q PONG; do sleep 0.5; done' ||
    { log "valkey was not ready within 60 s"; exit 1; }
  export DB_HOST=127.0.0.1 DB_PORT DB_USER=tester DB_PASS DB_NAME=template_e2e
  export KV_HOSTNAME=127.0.0.1 KV_PORT KV_PASSWORD
else
  for name in DB_HOST DB_PORT DB_USER DB_PASS DB_NAME KV_HOSTNAME KV_PORT KV_PASSWORD; do
    [ -n "${!name:-}" ] || { log "E2E_SERVICES=environment needs $name"; exit 1; }
  done
  # Over TCP, for the same reason as above: a connection means the real server is up.
  log "waiting for Postgres at $DB_HOST:$DB_PORT and Valkey at $KV_HOSTNAME:$KV_PORT"
  for address in "$DB_HOST:$DB_PORT" "$KV_HOSTNAME:$KV_PORT"; do
    timeout 90 deno eval '
      const [hostname, port] = Deno.args[0].split(":")
      for (;;) {
        try {
          (await Deno.connect({ hostname, port: Number(port) })).close()
          break
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 500))
        }
      }
    ' "$address" || { log "$address did not accept connections within 90 s"; exit 1; }
  done
  # A fresh database of its own, named after this run and dropped by `cleanup`, so two runs on one
  # Postgres never meet. `DB_NAME` is only the database to connect to; it must exist.
  ADMIN_DB_NAME=$DB_NAME
  STACK_DB=$(timeout 120 deno run --allow-net --allow-env tests/stack-database.ts create template_e2e_app)
  export DB_NAME=$STACK_DB
fi

# After the containers start: an engine that listens on the ports it publishes holds them by now.
PORTS=$(spare_ports 8)
read -r API_PORT API_WS_PORT SPA_PORT FRONT_PORT ADMIN_PORT ADMIN_FRONT_PORT FILES_PORT SITE_PORT <<<"$PORTS"
# The installed nginx listens where apps/spa/nginx.conf says.
[ "$BUILT_SERVER" = nginx ] && SPA_PORT=8080

export ENV=dev
# The API's origin check compares the browser's Origin with http://$DOMAIN, port included.
export DOMAIN="app.localhost:$FRONT_PORT"
# The operator area answers only on this host, port included, as on DOMAIN.
export ADMIN_DOMAIN="admin.localhost:$ADMIN_FRONT_PORT"
export DEV_EMAIL=dev@example.com
export AUTH_COOKIE_SECRET AUTH_PEPPER
# The file store's settings (docs/files.md). The API talks to the store in memory; the browser
# reaches it through the proxy on the app's origin, as on a deploy. The worker gets a store that
# is not there (below), so it finishes no data export or photo and the specs see them in
# preparation (docs/browser-tests.md says how to see them finish).
export S3_ENDPOINT=http://127.0.0.1:$FILES_PORT S3_PUBLIC_ENDPOINT=http://app.localhost:$FRONT_PORT
export S3_REGION=garage S3_BUCKET=e2e-files S3_ACCESS_KEY_ID=GK000000000000000000000000
S3_SECRET_ACCESS_KEY=$(openssl rand -hex 32)
export S3_SECRET_ACCESS_KEY
# The SPA takes its files switch from the API's, as compose sets it: `FILES=false` alone hides the
# upload controls in whichever server below writes `/config.json`.
export SPA_FILES="${FILES:-}"
export SPA_SEARCH_INSIGHTS="${SEARCH_INSIGHTS:-}"
export RATE_LIMITER_WINDOW_MS=60000
export RATE_LIMITER_STRICT_LIMIT=1000
export RATE_LIMITER_LIMIT=5000
export RATE_LIMITER_OTP_WINDOW_MS=900000
export RATE_LIMITER_OTP_LIMIT=1000
# Every guest spec comes from one loopback address, so they would share one guest budget.
export GUEST_OPERATION_COMMANDS_PER_MINUTE=6000
export GUEST_OPERATION_QUERIES_PER_MINUTE=30000
# Referral links are off by default; e2e/referrals.e2e.ts needs them.
export BILLING_REFERRALS=true
# Large group files are off while billing is on; e2e/group-export-import.e2e.ts imports one.
export LARGE_IMPORTS=true
export SPA_REFERRALS="$BILLING_REFERRALS"
export SPA_BILLING_PROVIDER="${BILLING_PROVIDER:-}"

log "migrating the database"
timeout 300 deno task db:migrate

# Reuse existing web push keys without changing them, or make new ones, in the scratch folder
# that cleanup deletes.
export VAPID_KEYS_PATH="$SCRATCH/vapid.json"
if [ -f infra/configs/vapid.json ]; then
  cp infra/configs/vapid.json "$VAPID_KEYS_PATH"
else
  timeout 120 deno run -W="$VAPID_KEYS_PATH" infra/scripts/vapid-keys-create.ts \
    "$VAPID_KEYS_PATH" >/dev/null
fi

log "starting the file store on 127.0.0.1:$FILES_PORT"
start files env FILES_PORT="$FILES_PORT" deno run --allow-net=127.0.0.1 \
  --allow-env=FILES_PORT,S3_BUCKET infra/scripts/e2e-local-files.ts
wait_for files "${PIDS[-1]}" 30 answers "http://127.0.0.1:$FILES_PORT/$S3_BUCKET"

log "starting the API on 127.0.0.1:$API_PORT"
start api env API_HOST=127.0.0.1 API_PORT="$API_PORT" API_WS_PORT="$API_WS_PORT" \
  deno run --allow-all apps/api/+main.ts
wait_for api "${PIDS[-1]}" 60 answers "http://127.0.0.1:$API_PORT/api/health"

# The worker sends the mails the specs read back and announces changes to other tabs.
log "starting the worker"
start worker env S3_ENDPOINT=http://127.0.0.1:9 S3_PUBLIC_ENDPOINT=http://127.0.0.1:9 \
  deno run --allow-all apps/worker/+main.ts
wait_for worker "${PIDS[-1]}" 60 grep -q "Worker started" "$SCRATCH/worker.log"

# Builds an image with this run's label. In the foreground: a signal is acted on when the build
# ends, because a build that is killed leaves its working containers behind, which carry no name
# of the run to find them by.
build_image() { # <name> <arguments for `build`…>
  # On the host network Podman needs no pasta helper, which SELinux can keep alive after a build.
  local name=$1 options=(--network=host "${LABELS[@]}")
  shift
  # Podman keeps every step of a build as an untagged image and starts the next build from those.
  # Switched off: nothing untagged stays behind, and no build depends on a step image that
  # another run removes meanwhile (a build failed that way: "image not known"). Docker with
  # BuildKit keeps no such images and does not know the option.
  if "$CONTAINER" build --help 2>/dev/null | grep -q -- --layers; then
    options+=(--layers=false)
  fi
  BUILT=1
  setsid --wait timeout 900 "$CONTAINER" build --quiet "${options[@]}" "$@" \
    >"$SCRATCH/$name.log" 2>&1 ||
    { log "the $name did not build"; tail -n 40 "$SCRATCH/$name.log"; exit 1; }
}

# Puts <server> at $SPA_PORT, in place of the dev server when that is there. A run starts the dev
# server first, so the built SPA never has to make way.
SPA_SERVER=""
SPA_PID=""
# The SPA's `/config.json` while the dev server serves it, which the proxy answers with: the dev
# server has only the committed `apps/spa/public/config.json`. A built SPA writes its own.
SPA_CONFIG="$SCRATCH/spa-config.json"
start_spa() { # <dev|built>
  [ "$SPA_SERVER" = "$1" ] && return 0
  SPA_SERVER=$1
  if [ "$1" = built ]; then find "$SPA_CONFIG" -delete 2>/dev/null || true; fi
  if [ "$1" = built ] && [ "$BUILT_SERVER" = nginx ]; then
    # What apps/spa/dockerfile.prod does, by hand, as `e2e/spa/run.sh` does: keep the three in
    # step.
    # Into this run's scratch folder, so a build in the app's own folder never meets this one.
    log "building the SPA"
    VITE_ENV=prod timeout 600 deno task spa:build --outDir "$SCRATCH/spa/dist" --emptyOutDir \
      >"$SCRATCH/spa-build.log" 2>&1 ||
      { log "the SPA did not build"; tail -n 40 "$SCRATCH/spa-build.log"; exit 1; }
    local html=/usr/share/nginx/html
    cp -r "$SCRATCH/spa/dist/." "$html/"
    # The distribution's own site would answer too; this configuration is the only one.
    find /etc/nginx/sites-enabled/default -delete 2>/dev/null || true
    mkdir -p /etc/nginx/conf.d /etc/nginx/spa /etc/spa
    cp apps/spa/nginx.conf /etc/nginx/conf.d/default.conf
    cp "$SCRATCH/spa/security-headers.conf" /etc/nginx/spa/security-headers.conf
    cp apps/spa/public-env.allow /etc/spa/public-env.allow
    ln -sf /tmp/config.json "$html/config.json"
    # The two scripts nginx's entrypoint runs in the image before nginx starts.
    SPA_ENV=dev sh apps/spa/runtime-config.sh
    SPA_ENV=dev sh apps/spa/csp-connect.sh
    if [ -n "$SPA_PID" ]; then
      log "stopping the dev server"
      stop_group "$SPA_PID"
      SPA_PID=""
    fi
    log "starting the built SPA in nginx on 127.0.0.1:$SPA_PORT"
    start nginx nginx -g "daemon off;"
    wait_for nginx "${PIDS[-1]}" 60 answers "http://127.0.0.1:$SPA_PORT/"
  elif [ "$1" = built ]; then
    # The image exactly as a deploy builds it, as `e2e/spa/run.sh` does: keep the two in step.
    log "building the SPA image"
    build_image "base image" --tag "$BASE_IMAGE" --file Dockerfile.base .
    build_image "SPA image" --build-arg "BASE_IMAGE=$BASE_IMAGE" --tag "$SPA_IMAGE" \
      --file apps/spa/dockerfile.prod .
    # Only now, so the port is free for a moment and not for the whole build.
    if [ -n "$SPA_PID" ]; then
      log "stopping the dev server"
      stop_group "$SPA_PID"
      SPA_PID=""
    fi
    log "starting the built SPA on 127.0.0.1:$SPA_PORT"
    CONTAINERS+=("$SPA_NAME")
    # Every other variable of the allow list goes in as this shell has it (`SPA_NOTES` and the
    # rest), as the other two servers read them; a name without a value passes no unset one.
    local spa_env=() name rest
    while read -r name rest || [ -n "$name" ]; do
      case "$name" in '' | '#'* | SPA_ENV) continue ;; esac
      spa_env+=(--env "$name")
    done <apps/spa/public-env.allow
    without_inherited_fds timeout 300 "$CONTAINER" run --detach --name "$SPA_NAME" \
      "${LABELS[@]}" --pids-limit=500 --memory=1g \
      --env SPA_ENV=dev "${spa_env[@]}" -p "127.0.0.1:$SPA_PORT:8080" "$SPA_IMAGE" >/dev/null
    for _ in $(seq 1 120); do
      answers "http://127.0.0.1:$SPA_PORT/" 2>/dev/null && break
      sleep 0.5
    done
    answers "http://127.0.0.1:$SPA_PORT/" || {
      log "the built SPA did not answer within 60 s"
      "$CONTAINER" logs "$SPA_NAME" 2>&1 | tail -n 40
      exit 1
    }
  else
    # What the image's entrypoint writes, from the same allow list and variables.
    SPA_ENV=dev ALLOW_FILE=apps/spa/public-env.allow OUT_FILE="$SPA_CONFIG" \
      sh apps/spa/runtime-config.sh >/dev/null
    log "starting the dev server on 127.0.0.1:$SPA_PORT"
    start spa env VITE_ENV=dev deno task spa:dev --port "$SPA_PORT" --strictPort --host 127.0.0.1
    SPA_PID=${PIDS[-1]}
    wait_for spa "$SPA_PID" 120 answers "http://127.0.0.1:$SPA_PORT/"
  fi
}
start_spa "${PASS_SERVER[0]}"

log "starting the proxy on 127.0.0.1:$FRONT_PORT"
start proxy env FRONT_PORT="$FRONT_PORT" API_PORT="$API_PORT" API_WS_PORT="$API_WS_PORT" \
  SPA_PORT="$SPA_PORT" FILES_PORT="$FILES_PORT" CONFIG_FILE="$SPA_CONFIG" \
  deno run --allow-net=127.0.0.1 --allow-read="$SCRATCH" \
  --allow-env=FRONT_PORT,API_PORT,API_WS_PORT,SPA_PORT,FILES_PORT,S3_BUCKET,CONFIG_FILE \
  infra/scripts/e2e-local-proxy.ts
wait_for proxy "${PIDS[-1]}" 30 answers "http://127.0.0.1:$FRONT_PORT/api/health"

# The admin app is served by its dev server in every pass; only the SPA has a built variant here.
log "starting the admin app's dev server on 127.0.0.1:$ADMIN_PORT"
start admin env VITE_ENV=dev deno task admin:dev --port "$ADMIN_PORT" --strictPort --host 127.0.0.1
wait_for admin "${PIDS[-1]}" 120 answers "http://127.0.0.1:$ADMIN_PORT/"
log "starting the admin proxy on 127.0.0.1:$ADMIN_FRONT_PORT"
start admin-proxy env FRONT_PORT="$ADMIN_FRONT_PORT" API_PORT="$API_PORT" \
  API_WS_PORT="$API_WS_PORT" SPA_PORT="$ADMIN_PORT" \
  deno run --allow-net=127.0.0.1 \
  --allow-env=FRONT_PORT,API_PORT,API_WS_PORT,SPA_PORT,FILES_PORT,S3_BUCKET,CONFIG_FILE \
  infra/scripts/e2e-local-proxy.ts
wait_for admin-proxy "${PIDS[-1]}" 30 answers "http://127.0.0.1:$ADMIN_FRONT_PORT/"

if [ "${E2E_SITE:-}" = 1 ]; then
  log "building the website"
  timeout 600 deno task mpa:build
  log "starting the website on 127.0.0.1:$SITE_PORT"
  start site env API_URL="http://127.0.0.1:$API_PORT" MPA_DOMAIN="site.localhost:$SITE_PORT" \
    deno serve --allow-all --port "$SITE_PORT" --host 127.0.0.1 apps/mpa/dist/server.js
  wait_for site "${PIDS[-1]}" 60 answers "http://127.0.0.1:$SITE_PORT/health"
fi

# The copy of the fixtures, and a config that points at it. Each pass adds its specs, with the port
# named. It lives inside the checkout so `@playwright/test` resolves through this node_modules.
mkdir -p "$COPY_DIR"
e2e_local_own "$COPY_DIR" "$RUN_ID"
cp -r e2e/fixtures "$COPY_DIR/fixtures"
# The copy sits two folders deeper, so a fixture's import of a repository module follows.
sed -i -e 's#from "\.\./\.\./#from "../../../../#' "$COPY_DIR"/fixtures/*.ts*
LAUNCH=""
[ -n "${E2E_CHROMIUM:-}" ] && LAUNCH="launchOptions: { executablePath: \"$E2E_CHROMIUM\" },"
cat >"$COPY_DIR/playwright.config.ts" <<CONFIG
import { defineConfig, devices } from "@playwright/test"
import { playwrightBaseConfig } from "@jsr/spy4x__preact-system/playwright"
import { configureTraceStreams } from "./fixtures/trace-streams.ts"

configureTraceStreams()

export default defineConfig({
  ...playwrightBaseConfig({
    baseURL: "http://app.localhost:$FRONT_PORT",
    ci: !!Deno.env.get("CI"),
    chromium: devices["Desktop Chrome"],
    // No trace in CI: it slows every page load, and CI throws the file away with the container. A
    // local run keeps the base config's trace.
    use: {
      actionTimeout: 30_000,
      // The admin app's first load on a cold dev server is slow on a busy host.
      navigationTimeout: 90_000,
      $LAUNCH
      ...(Deno.env.get("CI") ? { trace: "off" } : {}),
    },
  }),
  // The base config retries twice in CI; a test that fails once must fail the run.
  retries: 0,
  testDir: "$COPY_DIR",
  outputDir: "$COPY_DIR/results",
  // The same limits as the root playwright.config.ts: a loaded machine fails healthy specs at the
  // base 30 s per test, 5 s per assertion and 10 s per action or navigation (raised in \`use\`
  // above).
  timeout: 120_000,
  expect: { timeout: 10_000 },
})
CONFIG

OFFLINE_SPECS=" $(deno eval 'import { OFFLINE_SPECS } from "./infra/scripts/e2e-local-plan.ts"; console.log(OFFLINE_SPECS.join(" "))') "

# Leaves in the copy the specs pass <specs> may see: `all`, `offline`, or `other` (the rest).
# The copy sits two folders below `e2e/`, so an import of a file outside `e2e/` (`from "../`)
# gets two more `../` to reach the same file.
copy_specs() { # <all|offline|other>
  local spec name kind
  find "$COPY_DIR" -maxdepth 1 -name '*.e2e.ts' -delete
  for spec in e2e/*.e2e.ts; do
    name=$(basename "$spec")
    kind=other
    [[ "$OFFLINE_SPECS" == *" $name "* ]] && kind=offline
    [ "$1" = all ] || [ "$1" = "$kind" ] || continue
    sed -e "s#http://app.localhost\"#http://app.localhost:$FRONT_PORT\"#g" \
      -e 's#from "\.\./#from "../../../#' \
      -e "s#http://admin.localhost\"#http://admin.localhost:$ADMIN_FRONT_PORT\"#g" \
      -e "s#http://site.localhost\"#http://site.localhost:$SITE_PORT\"#g" "$spec" \
      >"$COPY_DIR/$name"
  done
}

# What Playwright printed last in <log>: "12 passed (1.2m)", "1 failed", "2 flaky" and the like.
# Only for the summary: some reporters print no such line, and the exit code never reads it.
counts() { # <log>
  sed -e 's/\x1b\[[0-9;]*[A-Za-z]//g' "$1" | tr '\r' '\n' |
    grep -E '^ +[0-9]+ (passed|failed|flaky|skipped|interrupted|did not run)' |
    sed -e 's/^ *//' | paste -sd, - | sed -e 's/,/, /g'
}

PASSES=${#PASS_SERVER[@]}
STATUS=0
SUMMARY=()
EMPTY=0 # the passes in which Playwright found no test
for i in "${!PASS_SERVER[@]}"; do
  server=${PASS_SERVER[i]}
  start_spa "$server"
  copy_specs "${PASS_SPECS[i]}"
  ARGS=()
  [ -z "${PASS_ARGS[i]}" ] || mapfile -t ARGS <<<"${PASS_ARGS[i]%$'\n'}"
  REPORT="$ROOT/e2e/report"
  [ "$i" = 0 ] || REPORT="$ROOT/e2e/report/offline"
  DEADLINE=${E2E_LOCAL_TIMEOUT:-1500}
  [ "$i" = 0 ] || DEADLINE=${E2E_OFFLINE_TIMEOUT:-300}
  # In the background, so a signal reaches the traps above while Playwright runs.
  log "pass $((i + 1)) of $PASSES: running Playwright at http://app.localhost:$FRONT_PORT ($server)"
  (
    close_inherited_fds
    exec env "$E2E_RUN_MARK=$RUN_ID" PLAYWRIGHT_HTML_OUTPUT_DIR="$REPORT" setsid \
      timeout --kill-after=10 "$DEADLINE" \
      deno run -A --node-modules-dir npm:playwright@1.57.0 test \
      --config="$COPY_DIR/playwright.config.ts" "${ARGS[@]}"
  ) > >(
    close_inherited_fds
    exec tee "$SCRATCH/pass-$i.log"
  ) 2>&1 &
  PIDS+=($!)
  PASS_STATUS=0
  wait "${PIDS[-1]}" || PASS_STATUS=$?
  # `tee` may still be writing the last lines.
  sleep 1
  COUNTS=$(counts "$SCRATCH/pass-$i.log" || true)
  SHOWN=$PASS_STATUS
  if [ "$PASS_STATUS" = 124 ]; then
    COUNTS="did not finish within $DEADLINE s${COUNTS:+, $COUNTS}"
  elif [ "$PASS_STATUS" != 0 ] && grep -q "Error: No tests found" "$SCRATCH/pass-$i.log"; then
    # Playwright's own error and exit code, whatever the reporter.
    COUNTS="no test found"
    EMPTY=$((EMPTY + 1))
    # The other pass may hold every test the arguments ask for.
    [ "$PASSES" = 1 ] || PASS_STATUS=0
  fi
  SUMMARY+=("pass $((i + 1)), $server: ${COUNTS:+$COUNTS }(exit $SHOWN)")
  # The cleanup deletes the copy, and the next pass's Playwright empties its output folder, so the
  # output of this pass's tests is copied next to its report, in place of older output.
  find "$REPORT/results" -delete 2>/dev/null || true
  if [ -n "$(ls -A "$COPY_DIR/results" 2>/dev/null)" ]; then
    mkdir -p "$REPORT"
    cp -r "$COPY_DIR/results" "$REPORT/results"
    [ "$SHOWN" = 0 ] || log "pass $((i + 1)): the output of its failed tests is in ${REPORT#"$ROOT/"}/results"
  fi
  [ "$STATUS" != 0 ] || STATUS=$PASS_STATUS
done
# The API's log is deleted with the scratch folder, so a failed run prints the errors behind its
# 500s here: each starts with its request id, the one in the failed answer, and its stack follows.
# `sed` reads all its input, so a long log cannot end the script on a broken pipe.
if [ "$STATUS" != 0 ] && grep -qE '^[^ ]+ error: ' "$SCRATCH/api.log"; then
  log "the API's errors:"
  grep -A 12 -E '^[^ ]+ error: ' "$SCRATCH/api.log" | sed -n 1,200p
fi
# E2E_API_LOG=<path> keeps a copy of the API's log there, for a caller that reads it later (the
# agent benchmark's trace task, bench/tasks.ts).
[ -z "${E2E_API_LOG:-}" ] || cp "$SCRATCH/api.log" "$E2E_API_LOG"
for line in "${SUMMARY[@]}"; do log "$line"; done
if [ "$PASSES" -gt 1 ] && [ "$EMPTY" = "$PASSES" ]; then
  log "no test found in any pass"
  STATUS=1
fi
exit "$STATUS"
