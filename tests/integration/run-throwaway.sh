#!/usr/bin/env bash
# run-throwaway.sh <command> [arguments…]: runs the command against a Postgres and a Valkey of its
# own, from the images the CI `integration` step uses (.woodpecker/ci.yml), with its durability
# settings, on spare loopback ports, with throw-away passwords that are never printed. The command
# gets them as `DB_*` and `KV_*`, and its exit code is the script's.
# `deno task test:integration:throwaway` and `deno task e2e:mpa` run through it.
#
# Both containers are named `seed-it-<run>-…` and started with `--rm`, so stopping them on exit,
# failure or Ctrl-C also removes them. A killed run stops nothing: the next run of this or of another
# script that sources e2e-local-reclaim.sh removes what it left. Their data stays in memory, never
# on the disk. Uses Podman or Docker automatically (prefers Podman when both are installed;
# CONTAINER_PROVIDER overrides it).
set -euo pipefail

[ $# -gt 0 ] || { echo "usage: run-throwaway.sh <command> [arguments...]" >&2; exit 2; }

cd "$(dirname "$0")/../.."
source infra/scripts/close-fds.sh
source infra/scripts/container-provider.sh
source infra/scripts/e2e-local-reclaim.sh
ENGINE=$(resolve_container_provider)
PG_IMAGE=$(sed -n 's/^ *image: \(postgres:[^ ]*-alpine\(@sha256:[0-9a-f]*\)\{0,1\}\)$/\1/p' .woodpecker/ci.yml | head -n 1)
KV_IMAGE=$(sed -n 's/^ *image: \(valkey\/valkey:[^ ]*\)$/\1/p' .woodpecker/ci.yml | head -n 1)
[ -n "$PG_IMAGE" ] && [ -n "$KV_IMAGE" ] ||
  { echo "FAILED: .woodpecker/ci.yml names no Postgres or Valkey image"; exit 1; }

RUN_ID="$$-$RANDOM"
LABELS=(--label "$E2E_RUN_LABEL=$RUN_ID" --label "$E2E_OWNER_LABEL=$E2E_OWNER")
# What killed runs left.
e2e_local_reclaim "$ENGINE" "$PWD/e2e/results" ||
  echo "$ENGINE did not answer, so what finished runs left there stays; going on" >&2

RUN="seed-it-$(date +%s)-$$"
PG_NAME="$RUN-pg"
KV_NAME="$RUN-kv"
trap 'timeout 60 "$ENGINE" stop --time 2 "$PG_NAME" "$KV_NAME" >/dev/null 2>&1 || true' EXIT
trap 'exit 130' INT TERM

DB_PASS=$(openssl rand -hex 24)
KV_PASSWORD=$(openssl rand -hex 24)
# The files in a tmpfs count against --memory. The whole suite, four files at a time, peaked at
# 269 MB of data; the WAL limit keeps the log from filling the rest.
without_inherited_fds timeout 300 "$ENGINE" run --detach --rm --name "$PG_NAME" \
  "${LABELS[@]}" --pids-limit=500 --memory=3g \
  --tmpfs /var/lib/postgresql:size=2g \
  -e POSTGRES_USER=tester -e POSTGRES_PASSWORD="$DB_PASS" -e POSTGRES_DB=template_test \
  -p 127.0.0.1::5432 "docker.io/library/$PG_IMAGE" \
  -c fsync=off -c synchronous_commit=off -c full_page_writes=off \
  -c max_wal_size=256MB >/dev/null
# REDISCLI_AUTH lets the `valkey-cli ping` below authenticate.
without_inherited_fds timeout 300 "$ENGINE" run --detach --rm --name "$KV_NAME" \
  "${LABELS[@]}" --pids-limit=500 --memory=1g \
  -e REDISCLI_AUTH="$KV_PASSWORD" -p 127.0.0.1::6379 \
  --tmpfs /data:size=256m "docker.io/$KV_IMAGE" \
  valkey-server --requirepass "$KV_PASSWORD" --save "" >/dev/null
DB_PORT=$("$ENGINE" port "$PG_NAME" 5432/tcp | head -n 1 | sed 's/.*://')
KV_PORT=$("$ENGINE" port "$KV_NAME" 6379/tcp | head -n 1 | sed 's/.*://')

# Over TCP, not the unix socket: the image answers on the socket while it still initialises
# (docs/handoff.md, "Traps in this codebase").
timeout 90 "$ENGINE" exec "$PG_NAME" sh -c \
  'until pg_isready -h 127.0.0.1 -U tester -d template_test -q; do sleep 0.5; done' ||
  { echo "FAILED: Postgres was not ready within 90 s"; exit 1; }
timeout 60 "$ENGINE" exec "$KV_NAME" sh -c \
  'until valkey-cli ping 2>/dev/null | grep -q PONG; do sleep 0.5; done' ||
  { echo "FAILED: Valkey was not ready within 60 s"; exit 1; }

export DB_HOST=127.0.0.1 DB_PORT DB_USER=tester DB_PASS DB_NAME=template_test
export KV_HOSTNAME=127.0.0.1 KV_PORT KV_PASSWORD
without_inherited_fds env "$E2E_RUN_MARK=$RUN_ID" "$@"
