#!/usr/bin/env bash
# One trusted workstation dispatches both providers for each observed main commit.
set -euo pipefail
umask 077
unset WOODPECKER_SERVER
api=$HOME/sync/code/dotfiles/tools/woodpecker-api.sh
repo=${HOURLY_GITHUB_REPO-spy4x/seed}
repo_id=${HOURLY_WOODPECKER_REPO_ID-15}
wood_url=${HOURLY_WOODPECKER_URL-https://ci.antonshubin.com}
dir=${HOURLY_STATE_DIR-$HOME/.local/state/seed-hourly}
merge=${HOURLY_MERGE_LOCK_DIR-$HOME/.local/state/seed-merge}
if [[ -z ${HOURLY_WORKFLOW_SHARDS+x} ]]; then
  # The matrix of .woodpecker/e2e-shards.yml.
  shards='{"e2e-shards":["1/4","2/4","3/4","4/4"]}'
else
  shards=$HOURLY_WORKFLOW_SHARDS
fi
if [[ ! $repo =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ || $repo == *..* ]]; then
  echo "Invalid HOURLY_GITHUB_REPO: expected owner/repo without '..'" >&2
  exit 2
fi
if [[ ! $repo_id =~ ^[1-9][0-9]{0,14}$ ]]; then
  echo "Invalid HOURLY_WOODPECKER_REPO_ID: expected a positive integer" >&2
  exit 2
fi
if [[ ! $wood_url =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]?#]*)?$ || $wood_url == */ ]]; then
  echo "Invalid HOURLY_WOODPECKER_URL: expected an https:// URL without a trailing slash" >&2
  exit 2
fi
if [[ $dir != /* || $merge != /* ]]; then
  echo "Invalid HOURLY_STATE_DIR or HOURLY_MERGE_LOCK_DIR: must be absolute paths" >&2
  exit 2
fi
shards=$(printf '%s' "$shards" | jq -cse '
  ["ci","ci-browser","e2e-full","e2e-shards","e2e-switched"] as $known |
  select(length==1) | .[0] |
  select(type=="object" and
    (to_entries | all(
      (.key | IN($known[])) and
      (.value | type=="array" and length>0 and
        all(type=="string" and length>0) and
        (unique|length)==length)
    )))') || {
  echo "Invalid HOURLY_WORKFLOW_SHARDS: expected a JSON object of known workflows to unique non-empty shard strings" >&2
  exit 2
}
owner=${repo%%/*}
state=$dir/runs.json

# The release step has no workstation state or API credentials.
read_run() {
  if [[ $mode == --release ]]; then
    curl -fsS --max-time 30 "$1/$2"
  elif [[ $1 == https://api.github.com ]]; then
    gh api "$2"
  else
    WOODPECKER_SERVER="$wood_url" "$api" "$2"
  fi | jq -cs 'if length==1 then .[0] else null end'
}

# Read only the two returned IDs. A newer main cannot displace outstanding runs.
mode=${1:-}
poll() {
  local wood git jobs
  wood=$(read_run "$wood_url/api" "repos/$repo_id/pipelines/$number") || return 1
  git=$(read_run https://api.github.com "repos/$repo/actions/runs/$run") || return 1
  jobs=$(read_run https://api.github.com "repos/$repo/actions/runs/$run/jobs") || return 1
  printf '%s\n' "$wood" "$git" "$jobs" | jq -ser --arg sha "$sha" --argjson record "$record" --argjson shards "$shards" '
    def fresh: type=="number" and . >= $record.since and . <= now+60;
    def complete: .status=="completed" and .conclusion=="success";
    def steps:
      {"ci":["clone","postgres","valkey","fetch-linked","install","audit","secrets","check",
             "integration","backup-restore","alert-rules","runtimes"],
       "ci-browser":["clone","postgres","valkey","valkey-smoke","ready","browser","lighthouse"],
       "e2e-full":["e2e-full"],
       "e2e-shards":["clone","postgres","valkey","e2e-shards"],
       "e2e-switched":["clone","postgres","valkey","e2e-switched"]};
    # Without e2e-shards.yml, as in a product that has not taken it yet, e2e-full.yml runs the suite.
    def expected:
      if $shards|has("e2e-shards") then steps
      else steps | .["e2e-full"]=.["e2e-shards"][:-1]+["e2e-full"] | del(.["e2e-shards"]) end;
    def workflow:
      .name as $name | .state=="success" and .pipeline_id==$record.id and
      (.children|type=="array" and (map(.name)|sort)==(expected[$name]|sort) and
        all(.pipeline_id==$record.id and .state=="success" and .exit_code==0 and (.finished|fresh)));
    def workflows_ok:
      . as $ws |
      type=="array" and (map(.name)|unique|sort)==(expected|keys|sort) and all(workflow) and
      (expected|keys|all(. as $name |
        ($ws|map(select(.name==$name))) as $group |
        if ($shards|has($name)) then
          ($group|length)==($shards[$name]|length) and
          ($group|map(.environ.SHARD//null)|sort)==($shards[$name]|sort)
        else
          ($group|length)==1
        end));
    def commit: type=="string" and test("^[0-9a-f]{40}\\z");
    def wood:
      .number==$record.number and .id==$record.id and (.commit|commit) and (.created|fresh) and
      .branch=="main" and .ref=="refs/heads/main" and .event=="cron" and .cron=="hourly";
    def github:
      .id==$record.run and .event=="workflow_dispatch" and .path==".github/workflows/hourly.yml" and
      (.head_sha|commit) and .head_branch=="main" and (.created_at|fromdateiso8601|fresh);
    def jobs($attempt):
      .total_count==2 and (.jobs|type=="array" and (map(.name)|sort)==["file-store","shell-tests"]
      and all(.run_id==$record.run and .head_sha==$sha and .head_branch=="main" and
        .run_attempt==$attempt and complete));
    try (
      . as [$w,$g,$j] |
      if length!=3 or ($w|wood|not) or ($g|github|not) then "failed"
      elif $w.commit!=$sha or $g.head_sha!=$sha then "moved"
      elif ($w.status=="pending" or $w.status=="running" or $w.status=="blocked" or
            $g.status=="queued" or $g.status=="in_progress" or $g.status=="waiting") then "pending"
      elif ($w|.status=="success" and (.finished|fresh) and (.workflows|workflows_ok))
        and ($g|complete and (.run_attempt|type=="number" and .>0))
        and ($j|jobs($g.run_attempt)) then "pass"
      else "failed" end
    ) catch "failed"'
}

if [[ $# == 1 && $mode == --release ]]; then
  sha=${CI_COMMIT_SHA:?}
  git fetch --no-tags origin "refs/tags/${CI_COMMIT_TAG:?}"
  [[ $(git rev-parse 'FETCH_HEAD^{commit}') == "$sha" ]]
  body=$(git cat-file tag FETCH_HEAD | sed '1,/^$/d')
  mapfile -t lines <<< "$body"
  (( ${#lines[@]} == 1 || ${#lines[@]} == 2 ))
  positive='([1-9][0-9]{0,14})'
  [[ ${lines[0]} =~ ^seed-hourly\ $positive\ $positive\ $positive\ $positive$ ]]
  number=${BASH_REMATCH[1]}
  id=${BASH_REMATCH[2]}
  run=${BASH_REMATCH[3]}
  since=${BASH_REMATCH[4]}
  if (( ${#lines[@]} == 2 )); then
    [[ ${lines[1]} =~ ^skip-translations:\ (.*)$ ]]
    reason=${BASH_REMATCH[1]}
    [[ -n ${reason//[[:space:]]/} && ! $reason =~ [[:cntrl:]] ]]
  fi
  record=$(jq -ne --argjson number "$number" --argjson id "$id" \
    --argjson run "$run" --argjson since "$since" \
    'select($since<=now and now-$since<=86400) | {$number,$id,$run,$since}')
  result=$(poll)
  [[ $result == pass ]]
  exit 0
fi

if (( $# )); then
  if [[ $# == 1 && $1 == --latest ]]; then
    requested=''
  elif [[ $# == 2 && $1 == --verify && $2 =~ ^[0-9a-f]{40}$ ]]; then
    requested=$2
  else
    echo "Usage: $0 [--latest | --verify SHA]" >&2
    exit 2
  fi

  # Keep the snapshot stable through both live reads. Never dispatch or report.
  exec 8< "$dir"
  flock -sn 8
  record=$(jq -cse --arg requested "$requested" '
    def positive: type=="number" and .>0 and floor==.;
    select(length==1) | .[0].runs | select(type=="object") | to_entries |
    map(select(.value.result=="pass" and ($requested=="" or .key==$requested))) |
    max_by(.value.since) | select(.!=null) | select(.key|test("^[0-9a-f]{40}\\z")) |
    .value + {sha:.key} |
    select([.number,.id,.run,.since]|all(positive)) |
    select(.since<=now and now-.since<=86400)' "$state") || {
      echo "No fresh pass found. Check the hourly scheduler and retry after a successful run." >&2
      exit 1
    }
  sha=$(jq -er .sha <<< "$record")
  number=$(jq -er .number <<< "$record")
  run=$(jq -er .run <<< "$record")
  result=$(poll)
  [[ $result == pass ]]
  echo "$sha"
  exit 0
fi

mkdir -p "$dir" "$merge"
exec 8< "$dir"
flock -n 8 || exit 0

# Commit the claim before either POST. Never replay an uncertain write.
save() {
  jq -ce "$@" "$state" > "$state.tmp"
  sync "$state.tmp"
  mv "$state.tmp" "$state"
  sync "$dir"
}
if [[ ! -e $state ]]; then
  echo '{"runs":{}}' > "$state.tmp"
  mv "$state.tmp" "$state"
fi
save 'select(.runs|type=="object") | .main=null'

# Read both providers for one record and save the verdict.
check() {
  local sha=$1
  record=$(jq -c --arg sha "$sha" '.runs[$sha]' "$state")
  number=$(jq -er .number <<< "$record")
  run=$(jq -er .run <<< "$record")
  result=$(poll) || result=error
  if [[ $result == moved ]]; then
    echo "Dropped $sha: a provider ran another commit, so these runs cannot confirm it."
    save --arg sha "$sha" 'del(.runs[$sha])'
    return
  fi
  save --arg sha "$sha" --arg result "$result" '.runs[$sha] |= (
    if ($result=="pending" or $result=="error") and now-.since>86400
    then .result="failed" else .result=$result end |
    if .result=="failed" and .report==null then .report="pending" else . end)'
  jq -c --arg sha "$sha" '{$sha}+.runs[$sha]' "$state"
}

# Ask about unfinished records before deciding, so a finished pair never costs a tick.
polled=$(jq -r '.runs|to_entries[]|
  select(.value.result=="pending" or .value.result=="error")|.key' "$state")
while read -r sha; do
  [[ -z $sha ]] || check "$sha"
done <<< "$polled"

exec 9< "$merge"
flock -w 60 9
main=$(gh api "repos/$repo/git/ref/heads/main" | jq -ser '
  select(length==1) | .[0] | select(.ref=="refs/heads/main" and .object.type=="commit") |
  .object.sha | select(test("^[0-9a-f]{40}\\z"))')
if jq -e --arg sha "$main" '.runs|has($sha)' "$state" >/dev/null; then
  # A recheck that stops halfway must not leave an old pass behind.
  save --arg sha "$main" --arg polled "$polled" '.main=$sha | .runs[$sha] |=
    if .result=="unknown" or ($polled|contains($sha)) then . else .result="error" end'
# One pair at a time. After 3 hours a pending pair no longer holds the next one back.
elif waiting=$(jq -er 'first(.runs|to_entries[]|
  select(.value.result=="pending" and now-.value.since<=10800)|.key)' "$state"); then
  save --arg sha "$main" '.main=$sha'
  echo "Waiting for the runs of $waiting before dispatching $main."
else
  cron=$(WOODPECKER_SERVER="$wood_url" "$api" "repos/$repo_id/cron" | jq -ser --argjson repo_id "$repo_id" '
    select(length==1) | .[0] | map(select(.name=="hourly")) | select(length==1) | .[0] |
    select(.repo_id==$repo_id and .branch=="main" and .enabled==false) |
    .id | select(type=="number" and .>0 and floor==.)')
  save --arg sha "$main" '.main=$sha | .runs[$sha]={since:(now|floor),result:"unknown"}'
  if wood=$(WOODPECKER_SERVER="$wood_url" "$api" "repos/$repo_id/cron/$cron" -X POST | jq -cse --arg url "$wood_url/repos/$repo_id/pipeline/" '
    select(length==1) | .[0] | select([.number,.id]|all(type=="number" and .>0 and floor==.)) |
    {number,id,woodpecker:($url+(.number|tostring))}'); then
    save --argjson wood "$wood" '.runs[.main]+=$wood'
  fi
  if git=$(gh api "repos/$repo/actions/workflows/hourly.yml/dispatches" \
    -f ref=main -F return_run_details=true | jq -cse --arg url "https://github.com/$repo/actions/runs/" '
    select(length==1) | .[0] | select(.workflow_run_id|type=="number" and .>0 and floor==.) |
    select(.html_url==($url+(.workflow_run_id|tostring))) |
    {run:.workflow_run_id,github:.html_url}'); then
    save --argjson git "$git" '.runs[.main]+=$git'
  fi
  save '.runs[.main] |= if .run and .number then .result="pending" else . end'
fi
exec 9<&-

# The tip's record, unless it was asked about above or has no run IDs.
if [[ $polled != *"$main"* ]] &&
  jq -e --arg sha "$main" '.runs[$sha].result | . != null and . != "unknown"' "$state" >/dev/null; then
  check "$main"
fi

# Batch outstanding failures under the scheduler lock, even after main moves.
failures=$(jq -r '.runs | to_entries[] | select(.value.report=="pending") |
  "- \(.key) · [Woodpecker](\(.value.woodpecker)) · [GitHub Actions](\(.value.github))"' "$state")
if [[ -n $failures ]]; then
  title="Hourly checks failed on main"
  # A truncated or malformed list cannot establish that the issue is absent.
  issue=$(gh api "repos/$repo/issues?creator=$owner&labels=p1-critical&state=open&per_page=100" |
    jq -ser --arg title "$title" '
      select(length==1) | .[0] | select(type=="array" and length<100 and
        all((.title|type=="string") and (.number|type=="number" and .>0 and floor==.))) |
      map(select(.title==$title and (has("pull_request")|not))) | .[0].number // 0')
  if [[ $issue == 0 ]]; then
    {
      echo '<!-- agent -->'
      echo '<!-- issue-origin {"v":1,"provider":"unknown","model":"unknown","effort":"unknown","actor":"issuemill","trigger":"other","why":"The hourly scheduler recorded a failed check on main."} -->'
      printf '\nHourly checks failed or timed out on main. The full suite has not confirmed these commits.\n\n'
      printf 'Inspect both runs and fix the failing checks. Close this issue when both providers pass on main.\n\n%s\n' "$failures"
    } | gh issue create --repo "$repo" --label p1-critical --title "$title" --body-file -
  else
    printf '<!-- agent -->\n\n%s\n' "$failures" |
      gh issue comment "$issue" --repo "$repo" --body-file -
  fi
  save '(.runs[] | select(.report=="pending")).report="sent"'
fi
# A record dropped above has no result left, which is not a failure.
jq -e '.runs[.main].result | .==null or .=="pass" or .=="pending"' "$state" >/dev/null
