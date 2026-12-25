#!/usr/bin/env bash
# Exercise the repository policy without a network or credentials.
set -euo pipefail
export HOME
HOME=$(mktemp -d)
trap 'find "$HOME" -delete' EXIT
mkdir -p "$HOME/sync/code/dotfiles/tools"
api="$HOME/sync/code/dotfiles/tools/woodpecker-api.sh"
cat > "$api" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
echo "$*" >> "$HOME/calls"
[[ $1 == repos/15 ]]
if [[ $# == 1 ]]; then
  cat "$HOME/repo"
  exit "${read_status:-0}"
fi
[[ $# == 5 && $2 == -X && $3 == PATCH && $4 == --json ]]
[[ $5 == '{"cancel_previous_pipeline_events":["pull_request_metadata","pull_request","tag"]}' ]]
jq --argjson patch "$5" '. + $patch' "$HOME/repo" > "$HOME/result"
cat "$HOME/result"
[[ -n ${stale:-} ]] || mv "$HOME/result" "$HOME/repo"
EOF
chmod +x "$api"

apply() { bash infra/scripts/seed-push-checks.sh; }
seed='{"id":15,"full_name":"spy4x/seed","cancel_previous_pipeline_events":["pull_request_metadata","push","pull_request","tag"]}'
echo "$seed" > "$HOME/repo"
apply
[[ $(wc -l < "$HOME/calls") == 3 ]]
apply
[[ $(wc -l < "$HOME/calls") == 4 ]]

# Refuse a different repository, ambiguous responses and failed reads before writing.
for invalid in "${seed/15/16}" "${seed/seed/other}" "$seed $seed" "${seed/\"push\"/null}"; do
  echo "$invalid" > "$HOME/repo"
  if apply; then echo "Accepted invalid repository" >&2; exit 1; fi
done
echo "$seed" > "$HOME/repo"
if read_status=1 apply; then echo "Ignored read failure" >&2; exit 1; fi
[[ $(wc -l < "$HOME/calls") == 9 ]]
if stale=1 apply; then echo "Ignored stale policy after PATCH" >&2; exit 1; fi
echo 'Seed push policy tests passed'
