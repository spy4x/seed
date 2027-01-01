#!/usr/bin/env bash
# Runs the MPA's browser tests (`e2e/mpa`) against a stack made here: migrates the database, starts
# the API and the worker, builds and starts the MPA on its own host, puts the API and a stand-in for
# the SPA behind the app's host (`e2e/mpa/proxy.ts`, `e2e/mpa/spa-shell.ts`) and runs Playwright.
# The two hosts differ, as in production, so a mailed link that names the wrong one fails a test.
# CI runs this script (.woodpecker/ci-browser.yml). On a machine, `deno task e2e:mpa` runs it
# against a Postgres and Valkey of its own.
#
# Needs from the environment: a Postgres and a Valkey that are already running, as `DB_HOST`,
# `DB_PORT`, `DB_USER`, `DB_PASS`, `DB_NAME`, `KV_HOSTNAME`, `KV_PORT` and `KV_PASSWORD`, and a
# browser Playwright can start (the e2e image has one). Run it from the repository root.
# The tests do not run in `DB_NAME`: the script connects there, creates its own database
# `template_e2e_<id>` (one per run), runs the stack against that and drops it at the end, so it
# never shares a database with another test run on the same Postgres (CI runs it beside the
# integration tests).
# `FRONT_PORT`, `API_PORT`, `MPA_PORT`, `SPA_PORT` and `API_WS_PORT` default to 8080, 8000, 8001,
# 8002 and 8005.
# A second MPA from the same build runs on `BOT_CHECK_MPA_PORT` (8003) with the bot check on, for
# `bot-check.mpa.ts`; the first one and the API keep the check off.
# A third runs on `NO_ANALYTICS_MPA_PORT` (8004) with analytics off for `security-headers.mpa.ts`.
# Arguments go to `playwright test` as they are: `e2e/mpa/run.sh mvp.mpa.ts`.
# A killed run removes nothing itself; the next one first removes what finished runs left
# (infra/scripts/e2e-local-reclaim.sh), not its database.
set -euo pipefail

FRONT_PORT=${FRONT_PORT:-8080}
API_PORT=${API_PORT:-8000}
API_WS_PORT=${API_WS_PORT:-8005}
MPA_PORT=${MPA_PORT:-8001}
SPA_PORT=${SPA_PORT:-8002}
BOT_CHECK_MPA_PORT=${BOT_CHECK_MPA_PORT:-8003}
NO_ANALYTICS_MPA_PORT=${NO_ANALYTICS_MPA_PORT:-8004}
# The proxy sends everything but /api to SITE_PORT: the SPA's stand-in.
SITE_PORT=$SPA_PORT
export FRONT_PORT API_PORT API_WS_PORT MPA_PORT SPA_PORT SITE_PORT

source infra/scripts/close-fds.sh
source infra/scripts/e2e-local-reclaim.sh
RUN_ID="$$-$RANDOM"
# What killed runs left; this run uses no container engine.
e2e_local_reclaim "" "$PWD/e2e/results"

# The API and the worker read vapid.json from their working directory. Reuse existing keys; never
# replace them, and
# never leave a file in infra/configs/ that was not there. Checked before the trap below, which
# deletes the root vapid.json: only one this script made.
if [ -e vapid.json ]; then
  echo "vapid.json exists in the repository root; move it away first"
  exit 1
fi

SCRATCH=$(mktemp -d)
PIDS=()
# The database made for this run, and the one the script connects to.
STACK_DB=
ADMIN_DB_NAME=$DB_NAME
cleanup() {
  set +e
  trap - EXIT
  trap '' INT TERM
  for pid in "${PIDS[@]}"; do
    # `deno serve` does not exit on SIGTERM when it has open connections: stop it for good.
    kill -TERM "$pid" 2>/dev/null
    for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
    kill -KILL "$pid" 2>/dev/null
  done
  if [ -n "$STACK_DB" ]; then
    DB_NAME=$ADMIN_DB_NAME timeout 60 deno run --allow-net --allow-env tests/stack-database.ts \
      drop "$STACK_DB" >/dev/null 2>&1
  fi
  find "$SCRATCH" -delete
  find vapid.json -delete 2>/dev/null
}
# `deno task` forwards a signal the script also gets from its process group, so it arrives twice:
# the first one switches both off, and `exit` runs `cleanup` once.
trap cleanup EXIT
trap 'trap "" INT TERM; exit 130' INT
trap 'trap "" INT TERM; exit 143' TERM

wait_for() { # <name> <pid> <url>
  for _ in $(seq 1 120); do
    curl -fsS --max-time 2 -o /dev/null "$3" 2>/dev/null && return 0
    kill -0 "$2" 2>/dev/null || { echo "$1 stopped"; tail -n 40 "$SCRATCH/$1.log"; return 1; }
    sleep 0.5
  done
  echo "$1 did not answer at $3 within 60 s"
  tail -n 40 "$SCRATCH/$1.log"
  return 1
}

# Throw-away secrets, never printed. The origin check compares the browser's Origin with
# http://$DOMAIN, port included. The address is `127.0.0.1`, not `app.localhost`: Chromium resolves
# the latter itself, but the Node side of Playwright (its `request` fixture) asks the system
# resolver, which in the CI container does not know it.
AUTH_COOKIE_SECRET=$(openssl rand -hex 32)
AUTH_PEPPER=$(openssl rand -hex 32)
export AUTH_COOKIE_SECRET AUTH_PEPPER
# The API refuses to start without the file store's settings (docs/files.md). No browser test
# uploads a file yet, so they name a store that is not there; the health route calls it degraded.
export S3_ENDPOINT=http://127.0.0.1:9 S3_PUBLIC_ENDPOINT=http://127.0.0.1:9 S3_REGION=garage
export S3_BUCKET=e2e-files S3_ACCESS_KEY_ID=GK000000000000000000000000
S3_SECRET_ACCESS_KEY=$(openssl rand -hex 32)
export S3_SECRET_ACCESS_KEY
export ENV=dev
export DOMAIN="127.0.0.1:$FRONT_PORT"
# The website has its own host, apart from the app's: the same address on another port is another
# origin, and needs no name the CI container's resolver would have to know.
export MPA_DOMAIN="127.0.0.1:$MPA_PORT"
export DEV_EMAIL=dev@example.com
export RATE_LIMITER_WINDOW_MS=60000
export RATE_LIMITER_STRICT_LIMIT=1000
export RATE_LIMITER_LIMIT=5000
export RATE_LIMITER_OTP_WINDOW_MS=900000
export RATE_LIMITER_OTP_LIMIT=1000
# Every guest spec comes from one loopback address, so they would share one guest budget.
export GUEST_OPERATION_COMMANDS_PER_MINUTE=6000
export GUEST_OPERATION_QUERIES_PER_MINUTE=30000
export API_URL="http://127.0.0.1:$API_PORT"
export MPA_BASE_URL="http://$MPA_DOMAIN"
# Analytics on, against the stand-in tracker `spa-shell.ts` serves: never a real Umami.
export MPA_UMAMI_ORIGIN="http://127.0.0.1:$SPA_PORT"
export MPA_UMAMI_WEBSITE_ID=0199f1a2-0000-7000-8000-00000000e2e0
export SPA_BASE_URL="http://$DOMAIN"

# A fresh database of its own, named after this run and dropped by `cleanup`, so two runs on one
# Postgres never meet. `DB_NAME` is only the database to connect to; it must exist.
STACK_DB=$(deno run --allow-net --allow-env tests/stack-database.ts create template_e2e)
export DB_NAME=$STACK_DB

deno task db:migrate

if [ -f infra/configs/vapid.json ]; then
  cp infra/configs/vapid.json vapid.json
else
  deno run -W=vapid.json infra/scripts/vapid-keys-create.ts vapid.json >/dev/null
fi

(
  close_inherited_fds
  exec env "$E2E_RUN_MARK=$RUN_ID" API_HOST=127.0.0.1 API_PORT="$API_PORT" \
    deno run --allow-all apps/api/+main.ts
) >"$SCRATCH/api.log" 2>&1 &
PIDS+=($!)
wait_for api "${PIDS[-1]}" "http://127.0.0.1:$API_PORT/api/health"

# The worker sends the newsletter mails the subscribe spec reads back through /api/test/last-mail.
(
  close_inherited_fds
  exec env "$E2E_RUN_MARK=$RUN_ID" deno run --allow-all apps/worker/+main.ts
) >"$SCRATCH/worker.log" 2>&1 &
PIDS+=($!)
for _ in $(seq 1 120); do
  grep -q "Worker started" "$SCRATCH/worker.log" && break
  kill -0 "${PIDS[-1]}" 2>/dev/null || { echo "worker stopped"; tail -n 40 "$SCRATCH/worker.log"; exit 1; }
  sleep 0.5
done
grep -q "Worker started" "$SCRATCH/worker.log" || { echo "worker did not start within 60 s"; exit 1; }

(
  close_inherited_fds
  exec env "$E2E_RUN_MARK=$RUN_ID" deno run --allow-net=127.0.0.1 --allow-env=SPA_PORT \
    e2e/mpa/spa-shell.ts
) >"$SCRATCH/spa-shell.log" 2>&1 &
PIDS+=($!)
wait_for spa-shell "${PIDS[-1]}" "http://127.0.0.1:$SPA_PORT/"

(
  close_inherited_fds
  exec env "$E2E_RUN_MARK=$RUN_ID" deno run --allow-net --allow-env e2e/mpa/proxy.ts
) >"$SCRATCH/proxy.log" 2>&1 &
PIDS+=($!)
wait_for proxy "${PIDS[-1]}" "$SPA_BASE_URL/api/health"

deno task mpa:build
# Flags go before the file: after it, `deno serve` passes them to the script and ignores them.
(
  close_inherited_fds
  exec env "$E2E_RUN_MARK=$RUN_ID" deno serve --allow-all --port "$MPA_PORT" --host 127.0.0.1 \
    apps/mpa/dist/server.js
) >"$SCRATCH/mpa.log" 2>&1 &
PIDS+=($!)
wait_for mpa "${PIDS[-1]}" "$MPA_BASE_URL/health"

# The same build with the bot check on, under Cloudflare's always-passing test site key. It has its
# own host, so its posts carry its own origin. It calls the API through the proxy, which refuses one
# token as the API would with its check on.
export BOT_CHECK_MPA_BASE_URL="http://127.0.0.1:$BOT_CHECK_MPA_PORT"
(
  close_inherited_fds
  exec env "$E2E_RUN_MARK=$RUN_ID" MPA_DOMAIN="127.0.0.1:$BOT_CHECK_MPA_PORT" \
    API_URL="$SPA_BASE_URL" TURNSTILE_SITE_KEY=1x00000000000000000000AA \
    deno serve --allow-all --port "$BOT_CHECK_MPA_PORT" --host 127.0.0.1 apps/mpa/dist/server.js
) >"$SCRATCH/mpa-bot-check.log" 2>&1 &
PIDS+=($!)
wait_for mpa-bot-check "${PIDS[-1]}" "$BOT_CHECK_MPA_BASE_URL/health"

export NO_ANALYTICS_MPA_BASE_URL="http://127.0.0.1:$NO_ANALYTICS_MPA_PORT"
(
  close_inherited_fds
  exec env "$E2E_RUN_MARK=$RUN_ID" MPA_DOMAIN="127.0.0.1:$NO_ANALYTICS_MPA_PORT" \
    MPA_UMAMI_ORIGIN= MPA_UMAMI_WEBSITE_ID= TURNSTILE_SITE_KEY= \
    deno serve --allow-all --port "$NO_ANALYTICS_MPA_PORT" --host 127.0.0.1 apps/mpa/dist/server.js
) >"$SCRATCH/mpa-no-analytics.log" 2>&1 &
PIDS+=($!)
wait_for mpa-no-analytics "${PIDS[-1]}" "$NO_ANALYTICS_MPA_BASE_URL/health"

without_inherited_fds env "$E2E_RUN_MARK=$RUN_ID" deno task --cwd apps/mpa e2e "$@"
