#!/usr/bin/env bash
# Keep Seed's push checks running when a later merge lands.
set -euo pipefail
unset WOODPECKER_SERVER
api="$HOME/sync/code/dotfiles/tools/woodpecker-api.sh"

policy() {
  "$api" repos/15 | jq -cse '
    if length == 1 and .[0].id == 15 and .[0].full_name == "spy4x/seed" and
       (.[0].cancel_previous_pipeline_events | type == "array" and all(.[]; type == "string"))
    then .[0] | {cancel_previous_pipeline_events}
    else error("Check Seed repository identity and cancellation events") end'
}

before=$(policy)
after=$(jq -c '.cancel_previous_pipeline_events -= ["push"]' <<< "$before")
if [[ $before != "$after" ]]; then
  "$api" repos/15 -X PATCH --json "$after" > /dev/null
  actual=$(policy)
  if [[ $actual != "$after" ]]; then
    echo "Check Seed cancellation events in Woodpecker. The saved policy differs." >&2
    exit 1
  fi
fi
