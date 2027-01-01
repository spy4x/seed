#!/bin/sh
# Deno cannot load the workspace or its lockfile until the linked packages exist.
set -eu

host=codeload.github.com
run() {
  timeout 300 deno run --no-config --no-lock --no-prompt -R=. -W=vendor \
    --allow-net="$host" --allow-run=deno infra/scripts/linked.ts "$@"
}

case ${1:-} in
  merge) host=api.github.com ;;
  fetch|install)
    for delay in 10 30; do
      if run "$@"; then exit 0; else status=$?; fi
      # linked.ts reserves 65 for links, pins and archives it rejects.
      [ "$status" -ne 65 ] || exit "$status"
      sleep "$delay"
    done
    ;;
esac
run "$@"
