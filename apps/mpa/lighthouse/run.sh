#!/usr/bin/env bash
# The Lighthouse check of the public website (`deno task lighthouse`): every page in
# lighthouserc.json must score, in Lighthouse mobile, at least 95 for performance and 100 for
# accessibility, best practices and SEO, the median of three runs ("Design gate" in the global
# agent rules). `LIGHTHOUSE_PAGES=quick`, which pull requests set (.woodpecker/ci-browser.yml), measures
# only the pages in quick.ts, one run each, against the same scores; `all`, the default, measures
# every page. Lab performance falls on a busy CPU, so each run waits for the host's 1-minute
# load to fall below its thread count (quiet.ts), up to 8 minutes for a full run and 3 for a
# quick run. It measures either way and prints the load at the end and at its highest, so a red
# run's log says whether the host was busy. A run that fails only on performance, as a quick run or
# on a busy host, waits again and measures the failed pages once more, three runs each. If that
# second measurement fails only on performance and the host stayed busy, it logs an inconclusive
# warning instead of failing; any other failure is final (measure.ts). Starts the blog API stand-in
# (blog-api.ts), the built MPA (`deno task
# mpa:build` first), nginx with gzip in front of it (nginx.conf; production gets that from
# Traefik's compress middleware), and Lighthouse CI. Each server gets a free port from the OS, so
# two runs on one machine never answer each other. The 48411 in lighthouserc.json is only the
# template origin, rewritten to the run's nginx origin in a scratch copy. Reports land in
# .lighthouseci/.
# CI runs this script (.woodpecker/ci-browser.yml); run it the same way on a machine, from the repository
# root. Needs nginx, and a Chromium: `CHROME_PATH`, or the newest one Playwright installed.
set -euo pipefail

HERE=apps/mpa/lighthouse
PAGES=${LIGHTHOUSE_PAGES:-all}
case "$PAGES" in
  all | quick) ;;
  *) echo "LIGHTHOUSE_PAGES must be all or quick, not $PAGES"; exit 1 ;;
esac
[ -f apps/mpa/dist/server.js ] || { echo "no MPA build: run deno task mpa:build first"; exit 1; }

if [ -z "${CHROME_PATH:-}" ]; then
  CHROME_PATH=$(find "${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}" \
    -path '*/chromium-*/chrome-linux*/chrome' -type f 2>/dev/null | sort -V | tail -n 1)
  [ -n "$CHROME_PATH" ] || { echo "no Chromium found: set CHROME_PATH"; exit 1; }
fi
export CHROME_PATH

# Before the servers start, so the wait does not eat into their 4800-second lifetime. A pull
# request's quick run waits at most 3 minutes, since its author waits on it; one run per page
# makes it more sensitive to load.
QUIET_DEADLINE=480
[ "$PAGES" = quick ] && QUIET_DEADLINE=180
deno run --allow-sys=loadavg "$HERE/quiet.ts" "$QUIET_DEADLINE"

SCRATCH=$(mktemp -d)
PIDS=()
cleanup() {
  set +e
  # Each PID is a `timeout`, which passes TERM on to its server and, with `-k 5`, sends KILL five
  # seconds later: `deno serve` does not exit on TERM while it has open connections. Killing
  # `timeout` itself would leave the server running, so that is only the last resort.
  for pid in "${PIDS[@]}"; do
    kill -TERM "$pid" 2>/dev/null
    for _ in $(seq 1 50); do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
    kill -KILL "$pid" 2>/dev/null
  done
  find "$SCRATCH" -delete
}
trap cleanup EXIT INT TERM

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

# Three free ports from the OS, all held until all are known, so they differ. Another process can
# take one before its server binds it; then that server fails to start and wait_for says so.
read -r API_PORT MPA_PORT NGINX_PORT < <(deno eval --no-config \
  'const l = [0, 0, 0].map(() => Deno.listen({ hostname: "127.0.0.1", port: 0 }))
   console.log(l.map((x) => (x.addr as Deno.NetAddr).port).join(" ")); l.forEach((x) => x.close())')
[ -n "${NGINX_PORT:-}" ] || { echo "no free ports"; exit 1; }
echo "api on 127.0.0.1:$API_PORT, mpa on 127.0.0.1:$MPA_PORT, nginx on 127.0.0.1:$NGINX_PORT"

# The blog's pages read the API: blog-api.ts answers its public routes with the run's own fixture
# posts ($HERE/posts/), so /blog and a post are measured with content, and a product that deletes
# Seed's posts changes nothing here. It serves dummy tickets for signup forms. Every other API
# address answers 404, and the pages render without it.
# The servers outlive both measurements: 54 runs took over 20 minutes on a loaded CI host, and a
# second wait and measurement (measure.ts) can follow them.
timeout -k 5 4800 deno run --allow-net=127.0.0.1 --allow-read="$HERE/posts" "$HERE/blog-api.ts" "$API_PORT" >"$SCRATCH/api.log" 2>&1 &
PIDS+=($!)
wait_for api "${PIDS[-1]}" "http://127.0.0.1:$API_PORT/api/blog/posts"

# Production mode, with example hosts.
ENV=prod DOMAIN=app.example.com MPA_DOMAIN=www.example.com API_URL="http://127.0.0.1:$API_PORT" \
  timeout -k 5 4800 deno serve --allow-all --port "$MPA_PORT" --host 127.0.0.1 apps/mpa/dist/server.js \
  >"$SCRATCH/mpa.log" 2>&1 &
PIDS+=($!)
wait_for mpa "${PIDS[-1]}" "http://127.0.0.1:$MPA_PORT/health"

sed -e "s/@NGINX_PORT@/$NGINX_PORT/" -e "s/@MPA_PORT@/$MPA_PORT/" "$HERE/nginx.conf" \
  >"$SCRATCH/nginx.conf"
timeout -k 5 4800 nginx -p "$SCRATCH" -e stderr -c "$SCRATCH/nginx.conf" -g 'daemon off;' \
  >"$SCRATCH/nginx.log" 2>&1 &
PIDS+=($!)
wait_for nginx "${PIDS[-1]}" "http://127.0.0.1:$NGINX_PORT/health"

CONFIG="$SCRATCH/full.json"
sed "s#http://127.0.0.1:48411#http://127.0.0.1:$NGINX_PORT#g" "$HERE/lighthouserc.json" >"$CONFIG"
if [ "$PAGES" = quick ]; then
  deno run --allow-read="$CONFIG" --allow-write="$SCRATCH/lighthouserc.json" "$HERE/quick.ts" \
    "$CONFIG" "$SCRATCH/lighthouserc.json"
  CONFIG="$SCRATCH/lighthouserc.json"
fi

# Outside deno.lock: Lighthouse CI's own dependencies include the npm `uuid` package, which
# tests/no-uuid-v4.test.ts refuses in any tracked file. The version is pinned here.
# `--no-config` keeps deno.jsonc out: with it, Deno would resolve the project's own npm packages
# again on every run (`nodeModulesDir`), and the CI image's cache, made from this command with no
# config, would not cover them (infra/ci/playwright.dockerfile). So the repository's minimum
# dependency age does not hold here: what Lighthouse CI pulls in is resolved without it, in CI
# once, when the CI image is built.
# Lighthouse CI starts Lighthouse with Node, which finds Lighthouse's own packages only in a
# node_modules folder, never in Deno's cache. `--node-modules-dir=auto` makes one in the working
# directory, linked from that cache, so it runs in a scratch folder, away from the repository's
# own node_modules; the reports still land in .lighthouseci/reports, and a second measurement's in
# .lighthouseci/reports-again.
ROOT=$PWD
case "$CONFIG" in /*) ;; *) CONFIG="$ROOT/$CONFIG" ;; esac
mkdir "$SCRATCH/lhci"
# measure.ts runs the command after `--` in that folder, with the config and reports folder added.
deno run --allow-sys=loadavg --allow-run=deno --allow-read="$SCRATCH" --allow-write="$SCRATCH" \
  "$HERE/measure.ts" "$CONFIG" "$SCRATCH/lhci" "$ROOT/.lighthouseci" -- \
  deno run -A --no-config --no-lock --node-modules-dir=auto npm:@lhci/cli@0.15.1 autorun
