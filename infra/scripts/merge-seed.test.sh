#!/usr/bin/env bash
# Run from the repository root. All GitHub calls use fixtures in a private home.
set -euo pipefail
export real_git
real_git=$(command -v git)
export HOME
HOME=$(mktemp -d)
trap 'find "$HOME" -delete' EXIT
mkdir -p "$HOME/sync/code/dotfiles/tools"
# The fetch of main and the migration names test are faked, so this runs offline.
cat > "$HOME/git" <<'EOF'
#!/usr/bin/env bash
set -eu
[[ -z ${fake_git:-} ]] || exit 2
export fake_git=1
if [[ "$*" == "status --porcelain --untracked-files=all -- libs/server/db/migrations tests/migration-names.test.ts infra/scripts/early-guards.ts infra/scripts/git-at.ts" ]]; then
  echo "${uncommitted:-}"
  exit
fi
if [[ "$*" == "rev-parse refs/remotes/origin/main" ]]; then
  echo "$main"
  exit
fi
[[ $1 == fetch ]] || exec "$real_git" "$@"
[[ "$*" == "fetch --quiet origin +refs/heads/main:refs/remotes/origin/main" && -z ${unfetched:-} ]]
touch "$HOME/fetched"
EOF
cat > "$HOME/deno" <<'EOF'
#!/usr/bin/env bash
[[ "$*" == "task test tests/migration-names.test.ts" && -e $HOME/fetched && -z ${stale:-} ]]
EOF
chmod +x "$HOME/git" "$HOME/deno"
export PATH="$HOME:$PATH"
export PR_IS_MINE_STATE="$HOME/old"
mkdir "$PR_IS_MINE_STATE"
touch "$PR_IS_MINE_STATE/stale"
export main=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa next=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
export head
head=$(git rev-parse HEAD)
cat > "$HOME/sync/code/dotfiles/tools/pr-is-mine.sh" <<'EOF'
#!/usr/bin/env bash
[[ "$*" == "spy4x/seed $pr $PWD" && -z ${deny:-} ]]
EOF
cat > "$HOME/gh" <<'EOF'
#!/usr/bin/env bash
set -eu
[[ -z ${fake_gh:-} ]] || exit 2
export fake_gh=1
case "$*" in
  "api repos/spy4x/seed/commits/$head/status?per_page=100")
    jq -n --arg ci "${ci:-success}" --arg browser "${ci_browser:-success}" '{statuses: [
      {context: "ci/woodpecker/push/ci", state: "failure"},
      {context: "ci/woodpecker/cron/ci", state: "pending"},
      {context: "ci/woodpecker/pr/ci", state: $ci},
      {context: "ci/woodpecker/pr/ci-browser", state: $browser}
    ] | map(select(.state != "missing"))}'
    [[ -z ${offline:-} ]] ;;
  "api repos/spy4x/seed/commits/$head/check-runs?check_name=browser&per_page=100")
    echo "{\"check_runs\":${runs-[$old,$passed]}}"
    [[ -z ${offline_runs:-} ]] ;;
  "api repos/spy4x/seed/pulls/1")
    echo "{\"merged\":${merged:-true},\"merge_commit_sha\":\"$next\"}" ;;
  "api repos/spy4x/seed/compare/$next...$main")
    echo "{\"status\":\"${relation:-behind}\"}" ;;
  "pr merge $pr --repo spy4x/seed $method --delete-branch --match-head-commit $head")
    # The workstation wrapper accepts a changed head if it finds an old ownership record.
    [[ -z ${moved:-} || -e $PR_IS_MINE_STATE/stale ]] || exit 1
    echo "$pr" >> "$HOME/merged"
    [[ -z ${interrupted:-} ]] ;;
  *) echo "Unexpected gh $*" >&2; exit 2 ;;
esac
EOF
chmod +x "$HOME/gh" "$HOME/sync/code/dotfiles/tools/pr-is-mine.sh"

# A newer run of `browser` replaces an older one.
export old='{"id":1,"conclusion":"failure","app":{"slug":"github-actions"}}'
export passed='{"id":2,"conclusion":"success","app":{"slug":"github-actions"}}'
export pr=1 method=--squash
merge() { bash infra/scripts/merge-seed.sh "$pr" "$method"; }
blocked() {
  if merge; then echo "Unexpected merge of #$pr" >&2; exit 1; fi
}
unfetched=yes blocked
uncommitted=" D libs/server/db/migrations/a.sql" blocked
# Only a pass of every required check on this exact commit counts.
for result in missing pending failure error; do
  ci=$result blocked
  ci_browser=$result blocked
done
runs='[]' blocked
runs="[$passed,{\"id\":3,\"conclusion\":null,\"app\":{\"slug\":\"github-actions\"}}]" blocked
runs="[$passed,{\"id\":3,\"conclusion\":\"skipped\",\"app\":{\"slug\":\"github-actions\"}}]" blocked
runs='[{"id":4,"conclusion":"success","app":{"slug":"other"}}]' blocked
offline=yes blocked
offline_runs=yes blocked
stale=yes blocked # A migration merged since CI now sorts after one of this pull request's.
[[ ! -e $HOME/merged && ! -e $HOME/.local/state/seed-merge/last ]]
interrupted=yes blocked
moved=yes merged=false blocked
[[ $(cat "$HOME/merged") == 1 ]]
merged=false merge
export pr=2 method=--rebase
blocked # GitHub still returns the previous green main.
merged=false blocked
main=$next
(
  flock -n 8
  blocked 8<&-
) 8< "$HOME/.local/state/seed-merge"
deny=yes blocked
[[ $(cat "$HOME/merged") == $'1\n1' ]]
main=cccccccccccccccccccccccccccccccccccccccc
relation=ahead merge
[[ $(cat "$HOME/merged") == $'1\n1\n2' ]]
echo "Seed merges need the pull request's own checks, whatever main's runs say."
