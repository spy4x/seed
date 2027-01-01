#!/usr/bin/env bash
# Runs every infra/scripts/*.test.sh, and fails when one fails or there is none: the `shell-tests`
# job of .github/workflows/browser.yml, and `bash infra/scripts/shell-tests.sh` on a machine.
# The tests of Seed's own merge scripts need git, jq and flock; the deploy's needs deno, git, rsync
# and flock.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

shopt -s nullglob
tests=(infra/scripts/*.test.sh)
[ ${#tests[@]} -gt 0 ] || { echo "no infra/scripts/*.test.sh found"; exit 1; }

failed=0
for test in "${tests[@]}"; do
  echo "== $test"
  bash "$test" || { echo "FAILED: $test"; failed=1; }
done
exit $failed
