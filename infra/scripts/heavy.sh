#!/usr/bin/env bash
# Runs a heavy command (the full check, browser tests) in a slot of the machine-wide limiter, so
# parallel sessions cannot overload the machine: heavy.sh <command> [args...].
# The limiter is HEAVY_SH, else the owner's dotfiles tools/heavy.sh. Where it is no executable
# file (CI, another machine), the command runs plainly. Either way the command's exit code is
# heavy.sh's; the limiter exits 75 when no slot came free in time.
set -euo pipefail

h=${HEAVY_SH:-$HOME/sync/code/dotfiles/tools/heavy.sh}
if [ -f "$h" ] && [ -x "$h" ]; then
  exec "$h" "$@"
fi
exec "$@"
