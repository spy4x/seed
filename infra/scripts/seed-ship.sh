#!/usr/bin/env bash
# Run on the hourly scheduler's workstation, from a reviewed installed copy.
set -euo pipefail
skip_reason=
if (( $# == 0 )); then
  :
elif (( $# == 2 )) && [[ $1 == --skip-translations && -n ${2//[[:space:]]/} && ! $2 =~ [[:cntrl:]] ]]; then
  skip_reason=$2
else
  echo "Usage: $0 [--skip-translations <reason>]" >&2
  exit 2
fi

state=$HOME/.local/state/seed-ship
hourly=$HOME/.local/state/seed-hourly
selector=$HOME/.local/lib/seed-hourly.sh
repo=$HOME/sync/code/seed
remote=git@github.com:spy4x/seed.git
guard=19b2fd77ac6c86a9f815f68deb084af37aa18f88
mkdir -p "$state"
exec 9< "$state"
flock -n 9 || { echo "Another Seed shipment is running." >&2; exit 1; }

export GIT_NO_REPLACE_OBJECTS=1
sha=$("$selector" --latest)
[[ $sha =~ ^[0-9a-f]{40}$ ]]
cd "$repo"
# Isolate the remote snapshot from local tags and normal main fetches.
git fetch --prune --no-tags "$remote" '+refs/heads/main:refs/seed-ship/main' \
  '+refs/tags/v*:refs/seed-ship/tags/v*'
git merge-base --is-ancestor "$guard" "$sha"
git merge-base --is-ancestor "$sha" refs/seed-ship/main

tags=$(git for-each-ref --sort=-version:refname --format='%(refname:strip=3)' refs/seed-ship/tags)
version=v0.0.1
previous=
while read -r tag; do
  [[ $tag =~ ^v([0-9]+\.[0-9]+)\.([0-9]+)$ ]] || continue
  version=v${BASH_REMATCH[1]}.$((10#${BASH_REMATCH[2]} + 1))
  previous=$(git rev-parse "refs/seed-ship/tags/$tag^{commit}")
  git merge-base --is-ancestor "$previous" "$sha"
  break
done <<< "$tags"

if [[ -e $state/deployed ]]; then
  read -r deployed < "$state/deployed"
  [[ $deployed =~ ^[0-9a-f]{40}$ && -n $previous ]]
  git merge-base --is-ancestor "$deployed" "$previous"
  if [[ $deployed == "$sha" ]]; then
    echo "Already shipped $sha."
    exit 0
  fi
fi

# The release workflow finishes only after the images and downloads are public.
if [[ -n $previous && $previous != "$sha" ]]; then
  gh run list --repo spy4x/seed --workflow release.yml --branch "$tag" \
    --json headSha,headBranch,conclusion |
    jq -e --arg sha "$previous" --arg tag "$tag" \
      '.[0] | .headSha==$sha and .headBranch==$tag and .conclusion=="success"' >/dev/null || {
        echo "Check the Release workflow for $tag and retry after it succeeds." >&2
        exit 1
      }
fi

work=$(mktemp -d "$state/run.XXXXXXXX")
cleanup() {
  cd "$repo"
  if [[ -f $work/.git ]]; then git worktree remove --force "$work"; else find "${work:?}" -delete; fi
}
trap cleanup EXIT
git worktree add --detach "$work" "$sha"
cd "$work"
sh infra/scripts/linked.sh release
[[ -f AGENTS.seed.md ]]
if [[ $previous != "$sha" ]]; then
  if [[ -n $skip_reason ]]; then
    echo "Skipping pending translation gate: $skip_reason"
  else
    deno task i18n:pending --strict || {
      echo "Pending translations block release; run 'deno task i18n:pending' to list them." >&2
      exit 1
    }
  fi
fi
deno run --allow-read --allow-write --allow-run=git "$HOME/sync/code/dotfiles/tools/env-key-copy.ts"
deno task env:decrypt
awk '/^[[:space:]]*(export[[:space:]]+)?DEMO_MODE[[:space:]]*=/ {
  count++; demo=($0=="DEMO_MODE=true")
} END {exit !(count==1 && demo)}' infra/envs/.env.prod || {
  echo "Expected one DEMO_MODE=true line in the demo env file." >&2
  exit 1
}

# Keep the same scheduler record from verification through proof extraction.
exec 8< "$hourly"
flock -sn 8
verified=$("$selector" --verify "$sha")
[[ $verified == "$sha" ]]
if [[ $previous != "$sha" ]]; then
  proof=$(jq -er --arg sha "$sha" '
    .runs[$sha] | select(.result=="pass") |
    select([.number,.id,.run,.since] | all(type=="number" and .>0 and .<1e15 and floor==.)) |
    select(.since<=now and now-.since<=86400) |
    "seed-hourly \(.number) \(.id) \(.run) \(.since)"' "$hourly/runs.json")
fi
exec 8<&-

if [[ $previous != "$sha" ]]; then
  # An unreferenced tag object leaves no local tag behind on a rejected push.
  tag_message=$proof
  if [[ -n $skip_reason ]]; then
    tag_message+=$'\n'"skip-translations: $skip_reason"
  fi
  tagger=$(git var GIT_COMMITTER_IDENT)
  object=$(printf 'object %s\ntype commit\ntag %s\ntagger %s\n\n%s\n' \
    "$sha" "$version" "$tagger" "$tag_message" | git mktag)
  git push --no-follow-tags "$remote" "$object:refs/tags/$version"
fi

# A remote tag survives a failed deploy or a lost push response. Resume here.
deno task deploy
echo "$sha" > "$state/deployed.tmp"
mv "$state/deployed.tmp" "$state/deployed"
