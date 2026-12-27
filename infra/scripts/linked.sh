#!/bin/sh
# Deno cannot load the workspace or its lockfile until the linked packages exist.
set -eu
exec timeout 300 deno run --no-config --no-lock --no-prompt -R=. -W=vendor \
  --allow-net=codeload.github.com --allow-run=deno infra/scripts/linked.ts "$@"
