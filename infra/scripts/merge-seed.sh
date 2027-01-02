#!/usr/bin/env bash
# Run from the reviewed Seed worktree. The lock spans the read of main and the merge. Only the pull
# request's own checks count: a red or pending run on main does not stop a merge.
set -euo pipefail
stop() { echo "Seed merge stopped. $*" >&2; exit 1; }
[[ $# == 2 && $1 =~ ^[1-9][0-9]*$ && $2 =~ ^--(squash|rebase)$ ]] ||
  stop "Usage: bash infra/scripts/merge-seed.sh PR --squash|--rebase"

repo=spy4x/seed
dir=$HOME/.local/state/seed-merge
mkdir -p "$dir"
exec 9< "$dir"
flock -n 9 || stop "Another agent is merging. Retry later."

git fetch --quiet origin +refs/heads/main:refs/remotes/origin/main ||
  stop "Could not fetch main. Retry."
main=$(git rev-parse refs/remotes/origin/main)

# The migration test below needs a main that includes the previous merge.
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
# Branch protection requires `browser` alone. A Woodpecker pull request check that reported on this
# exact commit has to pass too: a commit pushed before GitHub ran the secret scan has it only there.
checks=$(gh api "repos/$repo/commits/$head/status?per_page=100" &&
  gh api "repos/$repo/commits/$head/check-runs?check_name=browser&per_page=100") ||
  stop "Could not read the checks of $head. Retry."
missing=$(jq -rs '
  (.[0].statuses | map({(.context): .state}) | add // {}) +
  {browser: (.[1].check_runs | map(select(.app.slug == "github-actions")) | max_by(.id).conclusion)}
  | . as $results
  | [("ci/woodpecker/pr/ci", "ci/woodpecker/pr/ci-browser" | select(in($results))), "browser"]
  | map(select($results[.] != "success") | "\(.) is \($results[.] // "missing or running")")
  | join(", ")' <<< "$checks")
[[ -z $missing ]] || stop "On $head, $missing. Every required check must pass first."

# A wrapper rechecking the remote head must see only this attempt’s ownership record.
export PR_IS_MINE_STATE
PR_IS_MINE_STATE=$(mktemp -d)
trap 'find "$PR_IS_MINE_STATE" -delete' EXIT
"$HOME/sync/code/dotfiles/tools/pr-is-mine.sh" "$repo" "$1" "$PWD"
# A migration must be valid, not deleted/renamed, and ordered after its branch's fork point.
# The test reads the files on disk, while GitHub merges the commit. The flag overrides a git config
# that hides untracked files.
changed=$(git status --porcelain --untracked-files=all -- \
  libs/server/db/migrations tests/migration-names.test.ts infra/scripts/{early-guards,git-at}.ts)
[[ -z $changed ]] || stop "Commit or undo the changes to the migrations and their test, then push."
deno task test tests/migration-names.test.ts ||
  stop "Fix the migration naming problem the test reports, push and let CI run again."
# gh refuses these states itself and merges nothing, so stop before the attempt is recorded. GitHub
# computes the state in the background. It stays unknown for a merged pull request, whose retry goes on.
for try in 1 2 3 4 5; do
  [[ $try == 1 ]] || sleep 2
  pull=$(gh api "repos/$repo/pulls/$1") || stop "Could not read #$1. Retry."
  state=$(jq -r 'if .merged then "merged" elif .mergeable == false then "dirty"
    elif .mergeable == null then "unknown" else .mergeable_state end' <<< "$pull")
  [[ $state == unknown ]] || break
done
case $state in
  dirty) stop "#$1 conflicts with main. Merge main into its branch, push and let CI run again." ;;
  behind) stop "#$1 is behind main. Merge main into its branch, push and let CI run again." ;;
  blocked) stop "Branch protection blocks #$1. Meet the requirement its page names, then retry." ;;
  unknown) stop "GitHub has not computed whether #$1 can merge. Retry later." ;;
esac
# Even a failed command can mean GitHub merged but its response was lost.
echo "$1" > "$dir/attempt"
mv "$dir/attempt" "$dir/last"
gh pr merge "$1" --repo "$repo" "$2" --delete-branch --match-head-commit "$head"
