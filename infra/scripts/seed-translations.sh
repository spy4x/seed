#!/usr/bin/env bash
# Daily check for pending translations: opens or updates one GitHub issue when any are pending.
set -euo pipefail
umask 077

if (( $# != 0 )); then
  echo "Usage: $0" >&2
  exit 2
fi

repo=${TRANSLATIONS_GITHUB_REPO-spy4x/seed}
repo_dir=${TRANSLATIONS_REPO_DIR-$HOME/sync/code/seed}
remote=${TRANSLATIONS_REMOTE-git@github.com:${repo}.git}
state_dir=${TRANSLATIONS_STATE_DIR-$HOME/.local/state/seed-translations}
branch=${TRANSLATIONS_BRANCH-main}

if [[ ! $repo =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ || $repo == *..* ]]; then
  echo "Invalid TRANSLATIONS_GITHUB_REPO: expected owner/repo without '..'" >&2
  exit 2
fi
if [[ $repo_dir != /* || $state_dir != /* ]]; then
  echo "Invalid TRANSLATIONS_REPO_DIR or TRANSLATIONS_STATE_DIR: must be absolute paths" >&2
  exit 2
fi
if [[ -z $remote || $remote == -* || $remote =~ [[:space:][:cntrl:]] ]]; then
  echo "Invalid TRANSLATIONS_REMOTE: must be non-empty, not start with '-', without whitespace or control chars" >&2
  exit 2
fi
if [[ ! $branch =~ ^[A-Za-z0-9._/-]+$ || $branch == *..* || $branch == /* || $branch == */ ]]; then
  echo "Invalid TRANSLATIONS_BRANCH: invalid git branch name" >&2
  exit 2
fi

mkdir -p "$state_dir"
exec 9< "$state_dir"
flock -n 9 || { echo "Another translation check is running." >&2; exit 1; }

export GIT_NO_REPLACE_OBJECTS=1
git -C "$repo_dir" fetch --prune --no-tags -- "$remote" \
  "+refs/heads/$branch:refs/seed-translations/$branch"
sha=$(git -C "$repo_dir" rev-parse "refs/seed-translations/$branch^{commit}")

work=$(mktemp -d "$state_dir/run.XXXXXXXX")
cleanup() {
  if [[ -n ${work:-} && -e $work ]]; then
    if [[ -f $work/.git ]]; then
      git -C "$repo_dir" worktree remove --force "$work"
    else
      find "${work:?}" -delete
    fi
  fi
}
trap cleanup EXIT
git -C "$repo_dir" worktree add --detach "$work" "$sha"

output=$(cd "$work" && deno task i18n:pending 9>&-)
if [[ $output == "No pending translations." ]]; then
  echo "No pending translations on $branch ($sha)."
  exit 0
fi

counts=
total=0
matched=0
lang=
expected=0
seen=0
while IFS= read -r line; do
  if [[ $line =~ ^([A-Za-z0-9-]+)\ \(([1-9][0-9]*)\):$ ]]; then
    if [[ -n $lang ]] && (( seen != expected )); then
      echo "Unexpected output from 'deno task i18n:pending'; failing closed." >&2
      exit 1
    fi
    lang=${BASH_REMATCH[1]}
    expected=${BASH_REMATCH[2]}
    seen=0
    counts+="- $lang: $expected"$'\n'
    total=$((total + expected))
    matched=$((matched + 1))
  elif [[ -n $lang && $line =~ ^\ \ -\ .+$ ]]; then
    seen=$((seen + 1))
  else
    echo "Unexpected output from 'deno task i18n:pending'; failing closed." >&2
    exit 1
  fi
done <<< "$output"
if (( matched == 0 || seen != expected )); then
  echo "Unexpected output from 'deno task i18n:pending'; failing closed." >&2
  exit 1
fi
counts=${counts%$'\n'}

owner=${repo%%/*}
issues_json=$(gh api --paginate --slurp "repos/$repo/issues?creator=$owner&state=open&per_page=100")
# A malformed list cannot establish that the issue is absent.
match=$(printf '%s' "$issues_json" | jq -ser --arg owner "$owner" '
  select(length==1) | .[0] |
  select(type=="array" and all(type=="array")) |
  add // [] |
  select(all((.title|type=="string") and (.number|type=="number" and .>0 and floor==.))) |
  map(select((has("pull_request")|not) and
    .user.login==$owner and
    ((.body // "") | gsub("\r\n"; "\n") | test("^<!-- agent -->\\n<!-- issue-origin [^\\n]+ -->\\n<!-- seed-translations -->(\\n|$)")))) |
  sort_by(.number) |
  .[0] // {number: 0, body: ""}') || {
  echo "Invalid open issues list for $repo; failing closed." >&2
  exit 1
}

issue=$(jq -r '.number' <<< "$match")
current_body=$(jq -r '(.body // "") | gsub("\r\n"; "\n")' <<< "$match")

body=$(cat <<EOF
<!-- agent -->
<!-- issue-origin {"v":1,"provider":"unknown","model":"unknown","effort":"unknown","actor":"issuemill","trigger":"other","why":"The daily translation timer found pending translations on $branch."} -->
<!-- seed-translations -->

## In short

There are $total pending translation(s) across $matched language(s) on \`$branch\` (\`$sha\`). Releases block on \`deno task i18n:pending --strict\` until every language is current.

## Why it matters

Pull requests change English catalogs only, so releases stall whenever pending translations are not picked up in a daily batch.

## What I suggest

Translate all pending messages on \`$branch\` in one pull request:

1. One pull request, translations only: one agent per language edits that language's catalogs and \`.lock\` files, never \`en.ts\`.
2. Read where each key is used in code; follow the glossary and voice in \`i18n/TRANSLATING.md\`.
3. Run \`deno task i18n:stamp <language>\` **before** merging \`origin/$branch\` in, never after.
4. Have a separate reader translate each new message back to English and compare meaning with the source.
5. Run \`deno task i18n:pending --strict\` and \`deno task test i18n/i18n.test.ts\`.
6. Merge shortly before an hourly check (or run \`seed-hourly.sh\`) so the merge commit is tested before new English arrives.

## Done when

- [ ] \`deno task i18n:pending --strict\` exits 0 on \`$branch\`.
- [ ] \`deno task test i18n/i18n.test.ts\` passes.
- [ ] Each new or edited message has been checked by a separate back-translation reader.

<details><summary>Evidence</summary>

Commit: \`$sha\` (\`$branch\`)
Total pending: $total

$counts
</details>
EOF
)

if (( issue == 0 )); then
  printf '%s\n' "$body" | gh issue create \
    --repo "$repo" \
    --label p1-tooling \
    --label effort-medium \
    --label origin-agent \
    --title "Translate pending messages on $branch" \
    --body-file -
elif [[ $current_body == "$body" ]]; then
  echo "Issue #$issue already reflects pending translations on $branch ($sha)."
else
  printf '%s\n' "$body" | gh issue edit "$issue" \
    --repo "$repo" \
    --body-file -
fi
