#!/usr/bin/env bash
# `deno task test:backup`: runs restore.test.sh inside the backup image, against a Postgres server
# of its own. It builds the image from this checkout, starts the server from the image the `backup`
# service is built on, and removes the containers, the network and the image when it ends or is
# stopped. Uses Podman or Docker automatically (prefers Podman when both are installed;
# CONTAINER_PROVIDER overrides it). Besides its own, it touches only
# what a killed run of a script that sources e2e-local-reclaim.sh left.
set -euo pipefail

cd "$(dirname "$0")/../.."
source infra/scripts/close-fds.sh
source infra/scripts/container-provider.sh
source infra/scripts/e2e-local-reclaim.sh
ENGINE=$(resolve_container_provider)
# The first match: the db and the backup services each name the image (the same one).
POSTGRES_IMAGE=$(sed -n '/^ *- POSTGRES_IMAGE=/{s///p;q;}' infra/compose/compose.shared.yml)
[ -n "$POSTGRES_IMAGE" ] || { echo "FAILED: compose.shared.yml names no POSTGRES_IMAGE"; exit 1; }

RUN_ID="$$-$RANDOM"
LABELS=(--label "$E2E_RUN_LABEL=$RUN_ID" --label "$E2E_OWNER_LABEL=$E2E_OWNER")
# What killed runs left.
e2e_local_reclaim "$ENGINE" "$PWD/e2e/results" ||
  echo "$ENGINE did not answer, so what finished runs left there stays; going on" >&2

NAME="backup-test-$(date +%s)-$$"
STAGE=$(mktemp -d)
cleanup() {
  "$ENGINE" rm --force --volumes "$NAME-run" "$NAME-db" >/dev/null 2>&1 || true
  "$ENGINE" network rm "$NAME" >/dev/null 2>&1 || true
  "$ENGINE" image rm "$NAME" >/dev/null 2>&1 || true
  find "$STAGE" -delete
}
trap cleanup EXIT

"$ENGINE" build --quiet "${LABELS[@]}" --tag "$NAME" \
  --build-arg "POSTGRES_IMAGE=$POSTGRES_IMAGE" infra/backup >/dev/null
"$ENGINE" network create "${LABELS[@]}" "$NAME" >/dev/null
# Not a secret: the server lives for this run and is reachable from its own network only.
without_inherited_fds "$ENGINE" run --detach --name "$NAME-db" --network "$NAME" "${LABELS[@]}" \
  --pids-limit=500 --memory=8g -e POSTGRES_PASSWORD=backup-test "$POSTGRES_IMAGE" >/dev/null
without_inherited_fds "$ENGINE" create --name "$NAME-run" --network "$NAME" "${LABELS[@]}" \
  --pids-limit=500 --memory=8g \
  -e PGHOST="$NAME-db" -e PGUSER=postgres -e PGPASSWORD=backup-test \
  -e BACKUP_CMD=backup -e SCHEMA_FILE=/tmp/schema.sql \
  --entrypoint bash "$NAME" /tmp/restore.test.sh >/dev/null
# The image runs as `postgres` and `cp` keeps the mode, so a umask-077 checkout is unreadable there.
install -m 644 infra/backup/restore.test.sh libs/server/db/schema.sql "$STAGE/"
"$ENGINE" cp "$STAGE/restore.test.sh" "$NAME-run:/tmp/restore.test.sh"
"$ENGINE" cp "$STAGE/schema.sql" "$NAME-run:/tmp/schema.sql"
# `start` starts the container's monitor, so it too gets no descriptor of this script's.
without_inherited_fds "$ENGINE" start --attach "$NAME-run"
