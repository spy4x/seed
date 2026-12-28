#!/usr/bin/env bash
# `e2e/mpa/run.sh` on seven spare loopback ports, so it never meets another run's stack or the
# default ports. `deno task e2e:mpa` runs this inside tests/integration/run-throwaway.sh, from the
# repository root. Arguments go to `run.sh` as they are.
set -euo pipefail

# Assigned on its own line: inside `read <<<"$(…)"`, `set -e` would not see a failure.
PORTS=$(deno run --allow-net=127.0.0.1 infra/scripts/e2e-local-ports.ts 7)
read -r FRONT_PORT API_PORT API_WS_PORT MPA_PORT SPA_PORT BOT_CHECK_MPA_PORT NO_ANALYTICS_MPA_PORT <<<"$PORTS"
export FRONT_PORT API_PORT API_WS_PORT MPA_PORT SPA_PORT BOT_CHECK_MPA_PORT NO_ANALYTICS_MPA_PORT
exec bash e2e/mpa/run.sh "$@"
