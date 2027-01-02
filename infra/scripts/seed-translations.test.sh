#!/usr/bin/env bash
set -euo pipefail

# Install this fixture as each external client. Never contact a real service.
case $0 in
  */gh|*/deno)
    [[ -z ${FAKE_CLIENT:-} ]] || exit 2
    export FAKE_CLIENT=1
    case "$0" in
      */deno)
        [[ $1 == task && $2 == i18n:pending && $# == 2 ]] || exit 2
        case ${pending_mode:-} in
          fail)
            echo "deno error" >&2
            exit 1
            ;;
          malformed)
            echo "something unexpected"
            ;;
          partial_malformed)
            cat <<'OUT'
ar (1):
  - app: Missing key A
de (oops):
  - app: Missing key B
OUT
            ;;
          none)
            echo "No pending translations."
            ;;
          two)
            cat <<'OUT'
ar (2):
  - app: Missing key A
  - app: Missing key B
de (1):
  - admin: Stale key C
OUT
            ;;
          three)
            cat <<'OUT'
ar (3):
  - app: Missing key A
  - app: Missing key B
  - app: Missing key D
de (1):
  - admin: Stale key C
OUT
            ;;
          *) exit 2 ;;
        esac
        exit 0
        ;;
      */gh)
        printf '%s\n' "$*" >> "$HOME/gh_calls"
        case "$1 ${2:-}" in
          "api --paginate")
            [[ ${3:-} == --slurp && ${4:-} == repos/* ]] || exit 2
            if [[ -n ${gh_api_fail:-} ]]; then
              echo "gh api error" >&2
              exit 1
            fi
            cat "$HOME/issues.json"
            ;;
          "issue create")
            cat > "$HOME/created_body"
            printf '%s\n' "$*" >> "$HOME/created_args"
            echo create >> "$HOME/creates"
            echo "https://github.com/spy4x/seed/issues/99"
            ;;
          "issue edit")
            cat > "$HOME/edited_body"
            printf '%s\n' "$*" >> "$HOME/edited_args"
            echo edit >> "$HOME/edits"
            ;;
          *) exit 2 ;;
        esac
        exit 0
        ;;
    esac
    ;;
esac

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
fixture=$(realpath "$0")
sandbox=$(mktemp -d)
trap 'find "${sandbox:?}" -delete' EXIT
export HOME=$sandbox PATH=$sandbox:$PATH GIT_ALLOW_PROTOCOL=file GIT_CONFIG_NOSYSTEM=1
export pending_mode=none

repo=$HOME/sync/code/seed
state=$HOME/.local/state/seed-translations
script=$HOME/.local/lib/seed-translations.sh
mkdir -p "$HOME/.local/lib" "$state"
for client in "$HOME/gh" "$HOME/deno"; do
  install -m700 "$fixture" "$client"
done
install -m700 "$root/infra/scripts/seed-translations.sh" "$script"

git config --global user.name Test
git config --global user.email test@example.org
git init -q --bare "$HOME/remote"
git config --global "url.$HOME/remote.insteadOf" git@github.com:spy4x/seed.git
git init -q -b main "$repo"
git -C "$repo" commit -q --allow-empty -m initial
first=$(git -C "$repo" rev-parse HEAD)
git -C "$repo" push -q "$HOME/remote" main
git -C "$repo" commit -q --allow-empty -m local
local_sha=$(git -C "$repo" rev-parse HEAD)

reset_logs() {
  : > "$HOME/gh_calls"
  : > "$HOME/creates"
  : > "$HOME/edits"
  : > "$HOME/created_args"
  : > "$HOME/edited_args"
  : > "$HOME/created_body"
  : > "$HOME/edited_body"
  echo '[[]]' > "$HOME/issues.json"
}

check_clean_checkout() {
  local label=$1
  local target=${2:-$repo}
  local expected_sha=${3:-$local_sha}
  local expected_state=${4:-$state}
  if [[ $(git -C "$target" rev-parse HEAD) != "$expected_sha" ||
        $(git -C "$target" worktree list | wc -l) != 1 ||
        -n $(git -C "$target" status --porcelain) ]] ||
        compgen -G "$expected_state/run.*" >/dev/null; then
    echo "Dirty checkout or leftover worktree after: $label" >&2
    exit 1
  fi
}

attempt() {
  local label=$1 expected_status=$2
  shift 2
  echo "Test: $label"
  local status=0
  "$script" "$@" > "$HOME/log" 2>&1 || status=$?
  if [[ $status != "$expected_status" ]]; then
    cat "$HOME/log" >&2
    echo "Expected exit $expected_status, got $status for: $label" >&2
    exit 1
  fi
}

count_lines() {
  wc -l < "$1" | tr -d ' '
}

reset_logs
attempt "reject arguments" 2 unexpected
[[ $(count_lines "$HOME/gh_calls") == 0 ]]
grep -q '^Usage:' "$HOME/log"

for bad_repo in "seed" "spy4x/../seed" "spy4x/my seed"; do
  reset_logs
  TRANSLATIONS_GITHUB_REPO="$bad_repo" attempt "reject invalid repo ($bad_repo)" 2
  [[ $(count_lines "$HOME/gh_calls") == 0 ]]
done

reset_logs
TRANSLATIONS_REPO_DIR="relative/repo" attempt "reject relative repo path" 2
[[ $(count_lines "$HOME/gh_calls") == 0 ]]
TRANSLATIONS_STATE_DIR="relative/state" attempt "reject relative state path" 2
[[ $(count_lines "$HOME/gh_calls") == 0 ]]

for bad_branch in "a..b" "/main" "main branch" "main/"; do
  reset_logs
  TRANSLATIONS_BRANCH="$bad_branch" attempt "reject invalid branch ($bad_branch)" 2
  [[ $(count_lines "$HOME/gh_calls") == 0 ]]
done

for bad_remote in "" "git remote" $'git\nremote' "-oProxyCommand=bad"; do
  reset_logs
  TRANSLATIONS_REMOTE="$bad_remote" attempt "reject invalid remote" 2
  [[ $(count_lines "$HOME/gh_calls") == 0 ]]
done

reset_logs
exec 7< "$state"
flock -n 7
attempt "busy lock" 1
exec 7<&-
[[ $(count_lines "$HOME/gh_calls") == 0 ]]
grep -q 'Another translation check is running.' "$HOME/log"
check_clean_checkout "busy lock"

reset_logs
mv "$HOME/remote" "$HOME/offline"
attempt "fetch failed" 128
mv "$HOME/offline" "$HOME/remote"
[[ $(count_lines "$HOME/gh_calls") == 0 ]]
check_clean_checkout "fetch failed"

reset_logs
pending_mode=fail attempt "pending command failed" 1
[[ $(count_lines "$HOME/gh_calls") == 0 ]]
check_clean_checkout "pending command failed"

reset_logs
pending_mode=malformed attempt "malformed pending output" 1
[[ $(count_lines "$HOME/gh_calls") == 0 ]]
check_clean_checkout "malformed pending output"

reset_logs
pending_mode=partial_malformed attempt "partial malformed pending output" 1
[[ $(count_lines "$HOME/gh_calls") == 0 ]]
check_clean_checkout "partial malformed pending output"

reset_logs
pending_mode=none attempt "nothing pending opens no issue" 0
[[ $(count_lines "$HOME/gh_calls") == 0 ]]
[[ $(count_lines "$HOME/creates") == 0 ]]
[[ $(count_lines "$HOME/edits") == 0 ]]
check_clean_checkout "nothing pending opens no issue"

reset_logs
pending_mode=two attempt "pending opens one issue" 0
[[ $(count_lines "$HOME/creates") == 1 ]]
[[ $(count_lines "$HOME/edits") == 0 ]]
grep -q -- '--label p1-tooling' "$HOME/created_args"
grep -q -- '--label effort-medium' "$HOME/created_args"
grep -q -- '--label origin-agent' "$HOME/created_args"
grep -q -- '--title Translate pending messages on main' "$HOME/created_args"
grep -Fx '<!-- agent -->' "$HOME/created_body"
grep -q '^<!-- issue-origin ' "$HOME/created_body"
grep -Fx '<!-- seed-translations -->' "$HOME/created_body"
grep -Fx -- '- ar: 2' "$HOME/created_body"
grep -Fx -- '- de: 1' "$HOME/created_body"
grep -Fx 'Total pending: 3' "$HOME/created_body"
grep -q "$first" "$HOME/created_body"
grep -q 'deno task i18n:stamp <language>' "$HOME/created_body"
check_clean_checkout "pending opens one issue"

saved_body=$(cat "$HOME/created_body")
reset_logs
jq -n --arg body "$saved_body" \
  '[[{number:42,title:"Translate pending messages on main",user:{login:"spy4x"},body:$body}]]' \
  > "$HOME/issues.json"
pending_mode=two attempt "second run unchanged skips edit" 0
[[ $(count_lines "$HOME/creates") == 0 ]]
[[ $(count_lines "$HOME/edits") == 0 ]]
check_clean_checkout "second run unchanged skips edit"

reset_logs
jq -n --arg body "$saved_body" \
  '[[{number:42,title:"Translate pending messages on main",user:{login:"spy4x"},body:$body},
     {number:50,title:"Duplicate",user:{login:"spy4x"},body:$body}]]' \
  > "$HOME/issues.json"
pending_mode=three attempt "second run changed updates existing issue" 0
[[ $(count_lines "$HOME/creates") == 0 ]]
[[ $(count_lines "$HOME/edits") == 1 ]]
grep -q '^issue edit 42 ' "$HOME/edited_args"
! grep -q -- '--label' "$HOME/edited_args"
grep -Fx -- '- ar: 3' "$HOME/edited_body"
grep -Fx 'Total pending: 4' "$HOME/edited_body"
check_clean_checkout "second run changed updates existing issue"

reset_logs
jq -n --arg body "$saved_body" \
  '[[range(1;101) | {number:.,title:"Other",user:{login:"spy4x"},body:""}],
    [{number:142,title:"Translate pending messages on main",user:{login:"spy4x"},body:$body}]]' \
  > "$HOME/issues.json"
pending_mode=three attempt "multi-page issue list finds and updates issue" 0
[[ $(count_lines "$HOME/creates") == 0 ]]
[[ $(count_lines "$HOME/edits") == 1 ]]
grep -q '^issue edit 142 ' "$HOME/edited_args"
check_clean_checkout "multi-page issue list finds and updates issue"

reset_logs
gh_api_fail=1 pending_mode=two attempt "gh api failure fails closed" 1
[[ $(count_lines "$HOME/creates") == 0 ]]
[[ $(count_lines "$HOME/edits") == 0 ]]
check_clean_checkout "gh api failure fails closed"

reset_logs
echo '[{"number":1}]' > "$HOME/issues.json"
pending_mode=two attempt "non-array page JSON fails closed" 1
[[ $(count_lines "$HOME/creates") == 0 ]]
[[ $(count_lines "$HOME/edits") == 0 ]]
check_clean_checkout "non-array page JSON fails closed"

reset_logs
echo '[[{"number":1,"user":{"login":"spy4x"},"body":""}]]' > "$HOME/issues.json"
pending_mode=two attempt "missing title JSON fails closed" 1
[[ $(count_lines "$HOME/creates") == 0 ]]
[[ $(count_lines "$HOME/edits") == 0 ]]
check_clean_checkout "missing title JSON fails closed"

reset_logs
echo '[[{"title":"No number","user":{"login":"spy4x"},"body":""}]]' > "$HOME/issues.json"
pending_mode=two attempt "missing number JSON fails closed" 1
[[ $(count_lines "$HOME/creates") == 0 ]]
[[ $(count_lines "$HOME/edits") == 0 ]]
check_clean_checkout "missing number JSON fails closed"

reset_logs
jq -n \
  '[[{number:10,title:"PR with marker",user:{login:"spy4x"},body:$body,pull_request:{url:"https://example.org/pr/10"}}]]' \
  --arg body "$saved_body" \
  > "$HOME/issues.json"
pending_mode=two attempt "ignores pull requests with marker" 0
[[ $(count_lines "$HOME/creates") == 1 ]]
[[ $(count_lines "$HOME/edits") == 0 ]]
check_clean_checkout "ignores pull requests with marker"

reset_logs
jq -n --arg body "$saved_body" \
  '[[{number:11,title:"Other author",user:{login:"someone-else"},body:$body}]]' \
  > "$HOME/issues.json"
pending_mode=two attempt "ignores other author issue" 0
[[ $(count_lines "$HOME/creates") == 1 ]]
[[ $(count_lines "$HOME/edits") == 0 ]]
check_clean_checkout "ignores other author issue"

reset_logs
jq -n \
  '[[{number:12,title:"Mentions marker",user:{login:"spy4x"},body:"Prose mentioning `<!-- seed-translations -->` mid-body."}]]' \
  > "$HOME/issues.json"
pending_mode=two attempt "ignores unrelated issue mentioning marker mid-body" 0
[[ $(count_lines "$HOME/creates") == 1 ]]
[[ $(count_lines "$HOME/edits") == 0 ]]
check_clean_checkout "ignores unrelated issue mentioning marker mid-body"

reset_logs
prod_repo=$HOME/product
prod_remote=$HOME/product-remote
prod_state=$HOME/product-state
git init -q --bare "$prod_remote"
git init -q -b release "$prod_repo"
git -C "$prod_repo" commit -q --allow-empty -m prod-init
prod_sha=$(git -C "$prod_repo" rev-parse HEAD)
git -C "$prod_repo" push -q "$prod_remote" release
git -C "$prod_repo" commit -q --allow-empty -m prod-local
prod_local=$(git -C "$prod_repo" rev-parse HEAD)
TRANSLATIONS_GITHUB_REPO=acme/widget \
  TRANSLATIONS_BRANCH=release \
  TRANSLATIONS_REMOTE="$prod_remote" \
  TRANSLATIONS_REPO_DIR="$prod_repo" \
  TRANSLATIONS_STATE_DIR="$prod_state" \
  pending_mode=two \
  attempt "custom product env settings" 0
[[ $(count_lines "$HOME/creates") == 1 ]]
grep -q 'api --paginate --slurp repos/acme/widget/issues?creator=acme&state=open&per_page=100' "$HOME/gh_calls"
grep -q -- '--repo acme/widget' "$HOME/created_args"
grep -q -- '--title Translate pending messages on release' "$HOME/created_args"
grep -q "$prod_sha" "$HOME/created_body"
check_clean_checkout "custom product env settings" "$prod_repo" "$prod_local" "$prod_state"

echo "Test: install, timer and doc sync"
grep -Fx 'ExecStart=/usr/bin/bash %h/.local/lib/seed-translations.sh' "$root/infra/ci/seed-translations.service"
grep -Fx 'OnCalendar=*-*-* 18:00:00' "$root/infra/ci/seed-translations.timer"
grep -Fx 'EnvironmentFile=%h/.config/seed-translations/%i.env' "$root/infra/ci/seed-translations@.service"
grep -Fx 'ExecStart=/usr/bin/bash %h/.local/lib/seed-translations.sh' "$root/infra/ci/seed-translations@.service"
grep -Fx 'OnCalendar=*-*-* 18:00:00' "$root/infra/ci/seed-translations@.timer"
grep -Fx 'install -Dm700 infra/scripts/seed-translations.sh ~/.local/lib/seed-translations.sh' "$root/docs/releases.md"
grep -Fx 'install -Dm644 -t ~/.config/systemd/user infra/ci/seed-translations.service infra/ci/seed-translations.timer' "$root/docs/releases.md"
grep -Fx 'systemctl --user enable --now seed-translations.timer' "$root/docs/releases.md"
grep -Fx '$HOME/.local/lib/seed-translations.sh' "$root/docs/releases.md"
grep -Fx 'systemctl --user disable --now seed-translations.timer' "$root/docs/releases.md"
grep -q 'seed-translations.timer' "$root/i18n/TRANSLATING.md"
grep -q 'deno task i18n:stamp' "$root/i18n/TRANSLATING.md"
grep -q 'seed-translations@.timer' "$root/docs/products.md"
echo "Seed translations tests passed"
