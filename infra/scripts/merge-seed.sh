#!/usr/bin/env bash
# Run from the reviewed Seed worktree. The lock spans the status read and the merge.
set -euo pipefail
stop() { echo "Seed merge stopped. $*" >&2; exit 1; }
[[ $# -ge 2 && $# -le 3 && $1 =~ ^[1-9][0-9]*$ && $2 =~ ^--(squash|rebase)$ &&
  ($# == 2 || $3 == --fix-main) ]] ||
  stop "Usage: bash infra/scripts/merge-seed.sh PR --squash|--rebase [--fix-main]"

repo=spy4x/seed
dir=$HOME/.local/state/seed-merge
mkdir -p "$dir"
exec 9< "$dir"
flock -n 9 || stop "Another agent is merging. Retry later."

status=$(gh api "repos/$repo/commits/main/status")
main=$(jq -er '.sha | select(test("^[0-9a-f]{40}$"))' <<< "$status")
state=$(jq -r '[.statuses[] | select(.context == "ci/woodpecker/push/ci")][0].state' <<< "$status")
case "$state" in
  success) ;;
  failure|error) [[ ${3:-} == --fix-main ]] || stop "Inspect the failed push on $main." ;;
  *) stop "Push CI on $main is $state. Wait for a result." ;;
esac

# The status endpoint may still serve the last green commit after a merge.
if [[ -f $dir/last ]]; then
  read -r last < "$dir/last"
  [[ $last =~ ^[1-9][0-9]*$ ]] || stop "Check the PR number in $dir/last."
  previous=$(gh api "repos/$repo/pulls/$last")
  if jq -e '.merged == false' <<< "$previous" >/dev/null; then
    [[ $last == "$1" ]] || stop "Verify the outcome of #$last or retry that PR."
  else
    sha=$(jq -er 'select(.merged == true) | .merge_commit_sha |
      select(test("^[0-9a-f]{40}$"))' <<< "$previous")
    if [[ $sha != "$main" ]]; then
      gh api "repos/$repo/compare/$sha...$main" | jq -e '.status == "ahead"' >/dev/null ||
        stop "Wait until main includes #$last."
    fi
  fi
fi

head=$(git rev-parse HEAD)
# A wrapper rechecking the remote head must see only this attempt’s ownership record.
export PR_IS_MINE_STATE
PR_IS_MINE_STATE=$(mktemp -d)
trap 'find "$PR_IS_MINE_STATE" -delete' EXIT
"$HOME/sync/code/dotfiles/tools/pr-is-mine.sh" "$repo" "$1" "$PWD"
# A migration merged since this PR's CI run can sort after one of its own, with no git conflict.
git fetch --quiet origin +refs/heads/main:refs/remotes/origin/main ||
  stop "Could not fetch main. Retry."
# The test reads the files on disk, while GitHub merges the commit. The flag overrides a git config
# that hides untracked files.
changed=$(git status --porcelain --untracked-files=all -- \
  libs/server/db/migrations tests/migration-names.test.ts infra/scripts/{early-guards,git-at}.ts)
[[ -z $changed ]] || stop "Commit or undo the changes to the migrations and their test, then push."
deno task test tests/migration-names.test.ts ||
  stop "Rename the migration as the test says, push and let CI run again."
# Even a failed command can mean GitHub merged but its response was lost.
echo "$1" > "$dir/attempt"
mv "$dir/attempt" "$dir/last"
gh pr merge "$1" --repo "$repo" "$2" --delete-branch --match-head-commit "$head"
