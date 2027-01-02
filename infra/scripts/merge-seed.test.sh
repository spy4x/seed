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
cat > "$HOME/sleep" <<'EOF'
#!/usr/bin/env bash
echo "$*" >> "$HOME/slept"
EOF
chmod +x "$HOME/git" "$HOME/deno" "$HOME/sleep"
touch "$HOME/slept"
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
    # GitHub computes no mergeability for a merged pull request.
    jq -n --argjson merged "${merged:-true}" --arg sha "$next" '{merged: $merged, merge_commit_sha: $sha} +
      if $merged then {mergeable: null, mergeable_state: "unknown"}
      else {mergeable: true, mergeable_state: "clean"} end' ;;
  "api repos/spy4x/seed/pulls/$pr")
    # Not computed until the script has waited `uncomputed` times.
    if (($(wc -l < "$HOME/slept") < ${uncomputed:-0})); then mergeable=null state=unknown; fi
    echo "{\"merged\":false,\"mergeable\":${mergeable:-true},\"mergeable_state\":\"${state:-clean}\"}"
    [[ -z ${offline_pull:-} ]] ;;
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
# With an argument, the refusal must say it.
blocked() {
  if merge 2> "$HOME/error"; then echo "Unexpected merge of #$pr" >&2; exit 1; fi
  cat "$HOME/error" >&2
  [[ $(cat "$HOME/error") == *"${1:-}"* ]] || { echo "Expected the refusal to say: ${1:-}" >&2; exit 1; }
}
recorded() {
  [[ $(cat "$HOME/.local/state/seed-merge/last") == "$1" ]] ||
    { echo "Expected #$1 to be the recorded attempt" >&2; exit 1; }
}
unfetched=yes blocked
uncommitted=" D libs/server/db/migrations/a.sql" blocked
# Only a pass of every required check on this exact commit counts. A Woodpecker check that
# reported on it has to pass too.
for result in pending failure error; do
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
merged=false interrupted=yes blocked
recorded 1
pr=2 merged=false blocked "Verify the outcome of #1" # GitHub may have merged #1 without answering.
moved=yes merged=false blocked
[[ $(cat "$HOME/merged") == 1 ]]
merged=false merge
export pr=2 method=--rebase
blocked # GitHub still returns the previous green main.
merged=false blocked
main=$next
pr=1 method=--squash merge # A retry after a lost answer finds #1 merged and finishes its cleanup.
(
  flock -n 8
  blocked 8<&-
) 8< "$HOME/.local/state/seed-merge"
deny=yes blocked
[[ $(cat "$HOME/merged") == $'1\n1\n1' ]]
# A merge that gh would refuse by itself stops before the record, so it holds up nobody else.
export pr=3
mergeable=false state=dirty blocked "#3 conflicts with main"
# Woodpecker runs nothing on a pull request now, so its missing checks do not block: these reach
# the refusal of the merge state, which comes after the checks.
ci=missing ci_browser=missing mergeable=false state=dirty blocked "#3 conflicts with main"
ci=missing mergeable=false state=dirty blocked "#3 conflicts with main"
recorded 1
state=blocked blocked "Branch protection blocks #3"
recorded 1
state=behind blocked "#3 is behind main"
recorded 1
offline_pull=yes blocked "Could not read #3"
recorded 1
[[ ! -s $HOME/slept ]]
uncomputed=99 blocked "GitHub has not computed whether #3 can merge. Retry later."
recorded 1
[[ $(cat "$HOME/slept") == $'2\n2\n2\n2' ]]
: > "$HOME/slept"
export pr=2
main=cccccccccccccccccccccccccccccccccccccccc
uncomputed=2 relation=ahead merge
[[ $(cat "$HOME/merged") == $'1\n1\n1\n2' ]]
recorded 2
echo "Seed merges need the pull request's own checks, whatever main's runs say."
