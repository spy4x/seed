#!/usr/bin/env bash
# Starts the API, the worker and the website on each runtime in turn (Deno, Node, Bun) and checks
# that they work: the API answers and opens a WebSocket for a guest, the worker starts, and
# the website renders its home page with its stylesheet and serves a video by byte range
# (tests/runtimes/check.ts). CI runs this script (.woodpecker/ci.yml, step `runtimes`); run it the
# same way on a machine, from the repository root.
#
# Needs `deno`, `node` and `bun` on the PATH, and a Postgres and a Valkey that are already running,
# as `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASS`, `DB_NAME`, `KV_HOSTNAME`, `KV_PORT` and
# `KV_PASSWORD`. Like e2e/mpa/run.sh it runs in a database of its own, `template_runtimes_<id>`,
# created for the run and dropped at the end. `RUNTIMES` picks the runtimes, by default
# `deno node bun`. `API_PORT`, `MPA_PORT` and `API_WS_PORT` default to 8000,
# 8001 and 8002.
#
# It runs in a copy of the checkout (the tracked and untracked files, not the ignored ones), made
# in a scratch folder: the builds and vapid.json it writes would otherwise clash with CI steps that
# share the checkout and run at the same time, such as `browser` (e2e/mpa/run.sh).
set -euo pipefail

if [ -z "${RUNTIMES_SMOKE_COPY:-}" ]; then
  COPY=$(mktemp -d)
  trap 'find "$COPY" -delete' EXIT
  trap 'trap "" INT TERM; exit 130' INT
  trap 'trap "" INT TERM; exit 143' TERM
  git ls-files -z --cached --others --exclude-standard |
    tar --null --ignore-failed-read -T - -cf - | tar -xf - -C "$COPY"
  # The checkout's node_modules go in whole (not hard-linked or linked: the builds may write inside
  # them, and other steps read the checkout's), so the install below extracts no npm package again.
  if [ -d node_modules ]; then cp -a node_modules "$COPY"/; fi
  cd "$COPY"
  if [ -f linked.txt ]; then
    # linked.sh already retries the install.
    sh infra/scripts/linked.sh install
  else
    for try in 1 2 3; do
      deno install --frozen && break
      [ "$try" = 3 ] && exit 1
      echo "deno install failed (try $try of 3); retrying in 10 s"
      sleep 10
    done
  fi
  RUNTIMES_SMOKE_COPY=1 bash tests/runtimes/smoke.sh
  exit
fi

RUNTIMES=${RUNTIMES:-deno node bun}
API_PORT=${API_PORT:-8000}
MPA_PORT=${MPA_PORT:-8001}
API_WS_PORT=${API_WS_PORT:-8002}

# The API and the worker read vapid.json from their working directory. Reuse existing keys; never
# replace them, and
# never leave a file in infra/configs/ that was not there.
if [ -e vapid.json ]; then
  echo "vapid.json exists in the repository root; move it away first"
  exit 1
fi

SCRATCH=$(mktemp -d)
PIDS=()
# The database made for this run, and the one the script connects to.
STACK_DB=
ADMIN_DB_NAME=$DB_NAME
stop_all() {
  for pid in "${PIDS[@]}"; do
    kill -TERM "$pid" 2>/dev/null || true
    for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
    kill -KILL "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  done
  PIDS=()
}
cleanup() {
  local status=$?
  set +e
  trap - EXIT
  trap '' INT TERM
  stop_all
  if [ -n "$STACK_DB" ]; then
    if ! DB_NAME=$ADMIN_DB_NAME timeout 60 deno run --allow-net --allow-env tests/stack-database.ts \
      drop "$STACK_DB" >/dev/null 2>&1; then
      echo "Failed to drop the runtime smoke database. Check for a leftover database." >&2
      if [ "$status" -eq 0 ]; then status=1; fi
    fi
  fi
  find "$SCRATCH" -delete
  find vapid.json -delete 2>/dev/null
  exit "$status"
}
# `deno task` forwards a signal the script also gets from its process group, so it arrives twice:
# the first one switches both off, and `exit` runs `cleanup` once.
trap cleanup EXIT
trap 'trap "" INT TERM; exit 130' INT
trap 'trap "" INT TERM; exit 143' TERM

wait_for() { # <name> <pid> <url>
  for _ in $(seq 1 120); do
    curl -fsS --max-time 2 -o /dev/null "$3" 2>/dev/null && return 0
    kill -0 "$2" 2>/dev/null || { echo "$1 stopped"; cat "$SCRATCH/$1.log"; return 1; }
    sleep 0.5
  done
  echo "$1 did not answer at $3 within 60 s"
  cat "$SCRATCH/$1.log"
  return 1
}

# Throw-away secrets, never printed. The settings are e2e/mpa/run.sh's, without its proxy: the
# checks call the API directly and send the app's origin themselves.
AUTH_COOKIE_SECRET=$(openssl rand -hex 32)
AUTH_PEPPER=$(openssl rand -hex 32)
S3_SECRET_ACCESS_KEY=$(openssl rand -hex 32)
export AUTH_COOKIE_SECRET AUTH_PEPPER S3_SECRET_ACCESS_KEY
export S3_ENDPOINT=http://127.0.0.1:9 S3_PUBLIC_ENDPOINT=http://127.0.0.1:9 S3_REGION=garage
export S3_BUCKET=runtimes-files S3_ACCESS_KEY_ID=GK000000000000000000000000
export ENV=dev
export DOMAIN="127.0.0.1:8080"
export MPA_DOMAIN="127.0.0.1:$MPA_PORT"
export DEV_EMAIL=dev@example.com
export RATE_LIMITER_WINDOW_MS=60000 RATE_LIMITER_STRICT_LIMIT=1000 RATE_LIMITER_LIMIT=5000
export RATE_LIMITER_OTP_WINDOW_MS=900000 RATE_LIMITER_OTP_LIMIT=1000
export API_URL="http://127.0.0.1:$API_PORT"
export API_HOST=127.0.0.1 API_PORT API_WS_PORT MPA_HOST=127.0.0.1 MPA_PORT

STACK_DB=$(deno run --allow-net --allow-env tests/stack-database.ts create template_runtimes)
export DB_NAME=$STACK_DB

deno task db:migrate
if [ -f infra/configs/vapid.json ]; then
  cp infra/configs/vapid.json vapid.json
else
  deno task vapid-key:create >/dev/null
  mv infra/configs/vapid.json vapid.json
fi

# Node and Bun run the bundles; Deno runs the sources, as in development.
deno task server:build
deno task mpa:build

for runtime in $RUNTIMES; do
  echo "== $runtime"
  case $runtime in
    deno)
      api=(deno run --allow-all apps/api/+main.ts)
      worker=(deno run --allow-all apps/worker/+main.ts)
      # Flags go before the file: after it, `deno serve` passes them to the script.
      website=(deno serve --allow-all --port "$MPA_PORT" --host 127.0.0.1 apps/mpa/dist/server.js)
      ;;
    node | bun)
      api=("$runtime" dist/server/api.js)
      worker=("$runtime" dist/server/worker.js)
      website=("$runtime" apps/mpa/dist/start.js)
      ;;
    *) echo "unknown runtime $runtime" && exit 1 ;;
  esac

  "${api[@]}" >"$SCRATCH/api.log" 2>&1 &
  PIDS+=($!)
  wait_for api "${PIDS[-1]}" "$API_URL/api/health"
  deno run --allow-net=127.0.0.1 tests/runtimes/check.ts api \
    "$API_URL" "ws://127.0.0.1:$API_WS_PORT" "http://$DOMAIN" ||
    { cat "$SCRATCH/api.log"; exit 1; }
  echo "API: health, guest and WebSocket"

  # Clear the previous marker before polling can race the background worker's redirection.
  : >"$SCRATCH/worker.log"
  "${worker[@]}" >"$SCRATCH/worker.log" 2>&1 &
  PIDS+=($!)
  for _ in $(seq 1 120); do
    grep -q "Worker started" "$SCRATCH/worker.log" && break
    kill -0 "${PIDS[-1]}" 2>/dev/null || { echo "worker stopped"; cat "$SCRATCH/worker.log"; exit 1; }
    sleep 0.5
  done
  grep -q "Worker started" "$SCRATCH/worker.log" ||
    { echo "worker did not start within 60 s"; cat "$SCRATCH/worker.log"; exit 1; }
  echo "worker: started"

  "${website[@]}" >"$SCRATCH/website.log" 2>&1 &
  PIDS+=($!)
  wait_for website "${PIDS[-1]}" "http://$MPA_DOMAIN/health"
  deno run --allow-net=127.0.0.1 tests/runtimes/check.ts website "http://$MPA_DOMAIN" ||
    { cat "$SCRATCH/website.log"; exit 1; }
  echo "website: home page, stylesheet and video"

  stop_all
done
