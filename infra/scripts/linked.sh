#!/bin/sh
# Deno cannot load the workspace or its lockfile until the linked packages exist.
set -eu
timeout 300 deno run --no-config --no-lock --no-prompt -R=. -W=vendor \
  --allow-net=codeload.github.com --allow-run=deno infra/scripts/linked.ts "$@"
if [ "$1" = install ]; then
  deno eval --cached-only 'import { installPreloadRecovery } from "@spy4x/platform/browser/preload-recovery"; if (typeof installPreloadRecovery !== "function" || !Deno.readTextFileSync("vendor/ts-libs/.linked").startsWith("4a0e3ff7e5648ad6ee5df7fae6e697127316d911\n")) throw Error("missing link"); console.log("Verified ts-libs 4a0e3ff7e5648ad6ee5df7fae6e697127316d911", import.meta.resolve("@spy4x/platform/browser/preload-recovery"))'
fi
