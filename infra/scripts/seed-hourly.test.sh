#!/usr/bin/env bash
set -euo pipefail

title="Hourly checks failed on main"
# Both fake clients accept only the endpoints used by this timer.
if [[ $0 == */gh || $0 == */woodpecker-api.sh || $0 == */curl || $0 == */apk ]]; then
  [[ -z ${FAKE_CLIENT:-} ]] || exit 2
  export FAKE_CLIENT=1
  if [[ $0 == */apk ]]; then exit 0; fi
  fake_repo=${FAKE_REPO:-spy4x/seed}
  fake_owner=${fake_repo%%/*}
  fake_repo_id=${FAKE_REPO_ID:-15}
  fake_wood_url=${FAKE_WOOD_URL:-https://ci.antonshubin.com}
  fake_state_dir=${FAKE_STATE_DIR:-$HOME/.local/state/seed-hourly}
  fake_merge_dir=${FAKE_MERGE_DIR:-$HOME/.local/state/seed-merge}
  if [[ $0 == */woodpecker-api.sh ]]; then
    [[ ${WOODPECKER_SERVER:-} == "$fake_wood_url" ]] || exit 2
  fi
  if [[ $0 == */curl ]]; then
    case ${!#} in
      "$fake_wood_url/api/repos/$fake_repo_id/pipelines/1") cat "$HOME/wood-1" ;;
      "https://api.github.com/repos/$fake_repo/actions/runs/1") cat "$HOME/git-1" ;;
      "https://api.github.com/repos/$fake_repo/actions/runs/1/jobs")
        cat "$HOME/jobs-1"
        [[ $fault != outage ]] ;;
      *) exit 2 ;;
    esac
    exit
  fi
  case "$*" in
    "api repos/$fake_repo/issues?creator=$fake_owner&labels=p1-critical&state=open&per_page=100")
      flock -n "$fake_merge_dir" true || exit 2
      flock -n "$fake_state_dir" true && exit 2
      echo list >> "$HOME/issues"
      case $fault in
        lookup) echo '[]'; exit 1 ;;
        malformed) echo '[{"number":9}]' ;;
        truncated) jq -n '[range(1;101)|{number:.,title:"Unrelated"}]' ;;
        *) cat "$HOME/open" ;;
      esac ;;
    "issue create --repo $fake_repo --label p1-critical --title $title --body-file -"|\
    "issue comment 42 --repo $fake_repo --body-file -")
      echo "$2" >> "$HOME/issues"
      cat > "$HOME/body"
      [[ $fault != "$2" ]] || exit 1
      jq -n --arg title "$title" '[{number:9,title:"Unrelated"},{number:42,$title}]' > "$HOME/open" ;;
    "api repos/$fake_repo/git/ref/heads/main")
      flock -n "$fake_merge_dir" true && exit 2
      jq -n --arg sha "$tip" '{ref:"refs/heads/main",object:{type:"commit",$sha}}' ;;
    "repos/$fake_repo_id/cron")
      jq -n --argjson repo_id "$fake_repo_id" --arg fault "$fault" \
        '[{repo_id:$repo_id,name:"hourly",branch:"main",enabled:($fault=="enabled"),id:12}]' ;;
    "repos/$fake_repo_id/cron/12 -X POST")
      echo "wood $tip" >> "$HOME/posts"
      if [[ $fault == crash ]]; then kill -KILL "$scheduler"; exit 1; fi
      jq '{number,id}' "$HOME/wood-$tip" ;;
    "api repos/$fake_repo/actions/workflows/hourly.yml/dispatches -f ref=main -F return_run_details=true")
      echo "git $tip" >> "$HOME/posts"
      [[ $fault != ambiguous ]] || exit 1
      jq --arg repo "$fake_repo" \
        '{workflow_run_id:.id,html_url:("https://github.com/"+$repo+"/actions/runs/"+(.id|tostring))}' "$HOME/git-$tip" ;;
    "repos/$fake_repo_id/pipelines/"*)
      echo "$1" >> "$HOME/reads"
      flock -n "$fake_merge_dir" true || exit 2
      cat "$HOME/wood-${1##*/}" ;;
    "api repos/$fake_repo/actions/runs/"*/jobs)
      [[ $fault != outage ]] || exit 1
      id=${2%/jobs}
      cat "$HOME/jobs-${id##*/}" ;;
    "api repos/$fake_repo/actions/runs/"*) cat "$HOME/git-${2##*/}" ;;
    *) exit 2 ;;
  esac
  exit
fi

HOME=$(mktemp -d)
export HOME
trap 'find "${HOME:?}" -delete' EXIT
mkdir -p "$HOME/sync/code/dotfiles/tools"
cp "$0" "$HOME/gh"
chmod +x "$HOME/gh"
ln -s "$HOME/gh" "$HOME/sync/code/dotfiles/tools/woodpecker-api.sh"
export PATH="$HOME:$PATH" fault='' tip=''
state=$HOME/.local/state/seed-hourly/runs.json
jq -n --arg title "$title" '[{number:9,title:"Unrelated"},{number:8,$title,pull_request:{}}]' > "$HOME/open"
: > "$HOME/issues"
issues() {
  [[ $(paste -sd ' ' "$HOME/issues") == "$*" ]] ||
    { echo "$scenario: expected '$*', got '$(paste -sd ' ' "$HOME/issues")'"; exit 1; }
  : > "$HOME/issues"
}
report() {
  local sha
  printf -v sha '%040d' "$1"
  if [[ $(head -1 "$HOME/body") != '<!-- agent -->' ]] ||
    ! grep -Fq "$sha" "$HOME/body" ||
    ! grep -Fq "https://ci.antonshubin.com/repos/15/pipeline/$1" "$HOME/body" ||
    ! grep -Fq "https://github.com/spy4x/seed/actions/runs/$1" "$HOME/body" ||
    grep -q 'provider-text' "$HOME/body"; then
    echo "$scenario: expected only the failed SHA and both links as evidence"
    exit 1
  fi
}
run() ( export scheduler=$BASHPID; exec bash infra/scripts/seed-hourly.sh >/dev/null )
expect() {
  jq -e --arg sha "$tip" --arg result "$1" '
    .main == $sha and .runs[$sha].result == $result' "$state" >/dev/null ||
    { echo "Expected $1 for $tip after $scenario"; exit 1; }
}
fixture() {
  printf -v tip '%040d' "$1"
  tip=${2:-$tip}
  jq -n --arg sha "$tip" --argjson id "$1" '
    def workflow($name;$steps): {$name,state:"success",children:($steps|split(" ")|map(
      {name:.,state:"success",finished:(now+15|floor),exit_code:0,pipeline_id:$id})),pipeline_id:$id};
    {number:$id,$id,created:(now+15|floor),finished:(now+15|floor),ref:"refs/heads/main",branch:"main",
     event:"cron",cron:"hourly",commit:$sha,status:"success",workflows:[
      workflow("ci";"clone postgres valkey fetch-linked install audit secrets check integration backup-restore alert-rules runtimes"),
      workflow("ci-browser";"clone postgres valkey valkey-smoke ready browser lighthouse"),
      workflow("e2e-full";"e2e-full"),
      (range(1;5)|workflow("e2e-shards";"clone postgres valkey e2e-shards")+{environ:{SHARD:"\(.)/4"}}),
      workflow("e2e-switched";"clone postgres valkey e2e-switched")]}' > "$HOME/wood-$1"
  jq -n --arg sha "$tip" --argjson id "$1" '
    {$id,head_sha:$sha,head_branch:"main",path:".github/workflows/hourly.yml",run_attempt:1,
     created_at:(now+15|todate),event:"workflow_dispatch",status:"completed",conclusion:"success"}' > "$HOME/git-$1"
  jq -n --arg sha "$tip" --argjson id "$1" '
    {total_count:2,jobs:(["file-store","shell-tests"]|map({name:.,run_id:$id,run_attempt:1,
     head_sha:$sha,head_branch:"main",status:"completed",conclusion:"success"}))}' > "$HOME/jobs-$1"
  ln -sf "wood-$1" "$HOME/wood-$tip"
  ln -sf "git-$1" "$HOME/git-$tip"
}

# Run the release guard as a shell step against local refs and public API fixtures.
(
  ln -s "$HOME/gh" "$HOME/curl"
  ln -s "$HOME/gh" "$HOME/apk"
  sed -n '/^  guard:$/,/^  changelog:$/p' .woodpecker/release.yml |
    sed -n -e 's/^      - git /git /p' -e 's/^          //p' |
    sed 's/\$\$/\$/g' > "$HOME/guard"
  export HOURLY_GITHUB_REPO HOURLY_WOODPECKER_REPO_ID HOURLY_WOODPECKER_URL HOURLY_WORKFLOW_SHARDS
  eval "$(sed -n '/^  - &hourly_gate_env$/,/^  - &/p' .woodpecker/release.yml |
    sed -n 's/^    \([A-Z_]*\): \(.*\)$/\1=\2/p')"
  mkdir -p "$HOME/repo/infra/scripts"
  cp infra/scripts/seed-hourly.sh "$HOME/repo/infra/scripts/"
  cd "$HOME/repo"
  git init -q -b main
  git remote add origin .
  export GIT_AUTHOR_NAME=Test GIT_AUTHOR_EMAIL=test@example.org
  export GIT_COMMITTER_NAME=Test GIT_COMMITTER_EMAIL=test@example.org
  git commit -qm main --allow-empty
  export CI_REPO=spy4x/seed CI_COMMIT_TAG=v1 CI_COMMIT_SHA
  CI_COMMIT_SHA=$(git rev-parse HEAD)
  fixture 1 "$CI_COMMIT_SHA"
  guard() {
    local actual=allow
    sh -e "$HOME/guard" > "$HOME/log" 2>&1 || actual=deny
    if [[ $actual != "$1" ]]; then
      cat "$HOME/log"
      echo "$2: expected $1, got $actual"
      exit 1
    fi
  }
  guard deny "Seed release without tag evidence"
  git tag v1
  guard deny "lightweight tag"
  CI_REPO=spy4x/product guard allow "ungated product release"
  HOURLY_GITHUB_REPO="" guard allow "explicitly disabled gate"
  since=$(date +%s)
  (
    export CI_REPO=spy4x/product FAKE_REPO=spy4x/product FAKE_REPO_ID=1
    export HOURLY_GITHUB_REPO=spy4x/product HOURLY_WOODPECKER_REPO_ID=1
    export HOURLY_WORKFLOW_SHARDS='{"e2e-full":["1/4","2/4"]}'
    git tag -f v1 >/dev/null
    guard deny "gated product release without proof"
    jq -n --arg sha "$CI_COMMIT_SHA" '
      def wf($name;$steps): {$name,state:"success",children:($steps|split(" ")|map(
        {name:.,state:"success",finished:(now+15|floor),exit_code:0,pipeline_id:1})),pipeline_id:1};
      def shard($s): wf("e2e-full";"clone postgres valkey e2e-full") + {environ:{SHARD:$s}};
      {number:1,id:1,created:(now+15|floor),finished:(now+15|floor),ref:"refs/heads/main",branch:"main",
       event:"cron",cron:"hourly",commit:$sha,status:"success",workflows:[
        wf("ci";"clone postgres valkey fetch-linked install audit secrets check integration backup-restore alert-rules runtimes"),
        wf("ci-browser";"clone postgres valkey valkey-smoke ready browser lighthouse"),
        shard("1/4"),shard("2/4"),
        wf("e2e-switched";"clone postgres valkey e2e-switched")]}' > "$HOME/wood-1"
    git tag -f -m "seed-hourly 1 1 1 $since" v1 >/dev/null
    guard allow "gated product release with all shards passing"
    jq '.workflows |= map(select(.environ.SHARD != "2/4"))' "$HOME/wood-1" > "$HOME/bad"
    mv "$HOME/bad" "$HOME/wood-1"
    guard deny "gated product release with missing shard"
  )
  fixture 1 "$CI_COMMIT_SHA"
  for proof in "1 1" "1 1 abc $since" "1 2 1 $since" "1 1 1 1" "1 1 1 $((since+100))"; do
    git tag -f -m "seed-hourly $proof" v1 >/dev/null
    guard deny "$proof"
  done
  git tag -f -m "seed-hourly 1 1 1 $since" v1 >/dev/null
  guard allow "fresh full pass"
  guard allow "retry"
  git tag -f -m $'seed-hourly 1 1 1 '"$since"$'\nskip-translations: fix #4080' v1 >/dev/null
  guard allow "fresh full pass with skip-translations"
  for bad_msg in \
    $'seed-hourly 1 1 1 '"$since"$'\nskip-translations: ' \
    $'seed-hourly 1 1 1 '"$since"$'\nskip-translations:   ' \
    $'seed-hourly 1 1 1 '"$since"$'\nskip-translations:fix #4080' \
    $'seed-hourly 1 1 1 '"$since"$'\n\nskip-translations: fix #4080' \
    $'seed-hourly 1 1 1 '"$since"$'\nskip-translations: fix #4080\nextra' \
    $'seed-hourly 1 1 1 '"$since"$'\nunknown: fix #4080' \
    $'seed-hourly 1 1 1 '"$since"$'\nskip-translations: a\tb'; do
    git tag -f -m "$bad_msg" v1 >/dev/null
    guard deny "invalid skip-translations tag: $bad_msg"
  done
  git tag -f -m "seed-hourly 1 1 1 $since" v1 >/dev/null
  fault=outage guard deny "transport failure after valid body"
  for failure in 'wood .commit="other"' 'wood .ref="refs/heads/other"' 'wood .event="push"' \
    'wood .workflows|=.[1:]' 'wood .status="failure"' 'wood .created=1' 'git .head_sha="other"' \
    'git .status="queued"' 'git .id=2' 'git .created_at=(now+600|todate)' 'jobs .jobs|=.[1:]' \
    'wood .commit="abcdef0123456789abcdef0123456789abcdef01"' \
    'git .head_sha="abcdef0123456789abcdef0123456789abcdef01"'; do
    fixture 1 "$CI_COMMIT_SHA"
    file=$HOME/${failure%% *}-1
    jq "${failure#* }" "$file" > "$HOME/bad"
    mv "$HOME/bad" "$file"
    guard deny "$failure"
  done
  git checkout -qb side
  git commit -qm side --allow-empty
  CI_COMMIT_SHA=$(git rev-parse HEAD)
  fixture 1 "$CI_COMMIT_SHA"
  git branch -f main HEAD
  guard deny "tag does not point at the build"
  git branch -f main HEAD^
  git tag -f -m "seed-hourly 1 1 1 $since" v1 >/dev/null
  guard deny "tag outside main"
)

# Exercise selectors before the timer creates state.
dir=${state%/*}
errors=0
query() {
  local want=$1 got='' status=0
  shift
  got=$(bash infra/scripts/seed-hourly.sh "$@" 2>"$HOME/query-error") || status=$?
  if [[ $got != "$want" || ( -z $want && $status == 0 ) || ( -n $want && $status != 0 ) ]]; then
    echo "$scenario: $* expected '$want', got '$got' (exit $status)"
    errors=$((errors + 1))
  fi
}
fixture 1
newest=$tip
fixture 2
older=$tip
fixture 3
scenario="missing state stays absent"
query '' --latest
[[ ! -e $dir ]] || { echo "$scenario: created directory"; errors=$((errors + 1)); }
mkdir -p "$dir" "$HOME/.local/state/seed-merge"
jq -n --arg a "$newest" --arg b "$older" --arg c "$tip" '
  def pass($id;$age): {$id,number:$id,run:$id,since:((now|floor)-$age),result:"pass"};
  {main:$c,runs:{($a):pass(1;60),($b):pass(2;120),($c):(pass(3;0)|.result="pending")}}' > "$HOME/base"
cp "$HOME/base" "$state"
scenario="invalid arguments never run the timer"
query '' --other
query '' --latest extra
query '' --verify
query '' --verify ''
query '' --verify "$newest" extra
query '' --verify short
scenario="newest pass wins despite newer pending and later entries"
query "$newest" --latest
query "$newest" --latest
scenario="verify selects only the requested pass"
query "$older" --verify "$older"
query '' --verify "$tip"
query '' --verify "f${tip:1}"
grep -q 'No fresh pass' "$HOME/query-error" || { echo "Missing guidance for an absent run"; exit 1; }
scenario="busy scheduler fails closed"
exec 7< "$dir"
flock 7
query '' --latest
exec 7<&-
scenario="reads preserve the state file"
cmp "$HOME/base" "$state" || { echo "$scenario"; errors=$((errors + 1)); }
for scenario in 'wood .commit="other"' 'wood .workflows|=.[1:]' 'git .head_sha="other"' \
  'git .status="queued"' 'jobs .jobs|=.[1:]' \
  'wood .commit="abcdef0123456789abcdef0123456789abcdef01"' \
  'git .head_sha="abcdef0123456789abcdef0123456789abcdef01"'; do
  fixture 1
  file=$HOME/${scenario%% *}-1
  jq "${scenario#* }" "$file" > "$HOME/bad"
  mv "$HOME/bad" "$file"
  query '' --latest
  query '' --verify "$newest"
done
scenario="refused queries preserve the state file"
cmp "$HOME/base" "$state" || { echo "$scenario"; errors=$((errors + 1)); }
fixture 1
scenario="provider outage"
fault=outage query '' --latest
: > "$HOME/reads"
for scenario in '.result="unknown"' '.result="error"' '.result="pending"' '.result="failed"' \
  '.since-=86400' '.since=(now+10|floor)' '.since=null' '.number=0' '.id=-1' '.run="1"'; do
  jq --arg a "$newest" ".runs={(\$a):.runs[\$a]} | .runs[\$a] |= ($scenario)" "$HOME/base" > "$state"
  query '' --latest
  query '' --verify "$newest"
done
for scenario in 'empty' '.,.' '.runs=[]' '.runs={bad:(.runs|first(.[]))}'; do
  jq "$scenario" "$HOME/base" > "$state"
  query '' --latest
done
[[ ! -e $HOME/posts && ! -s $HOME/issues ]] || { echo "Query performed a write"; exit 1; }
(( errors == 0 ))
[[ ! -s $HOME/reads ]] || { echo "Invalid state reached a provider"; exit 1; }
mv "$state" "$HOME/queried"

scenario="new main runs both once, records both links and survives restart"
fixture 1
run
run
expect pass
jq -e '.runs[.main] | .github == "https://github.com/spy4x/seed/actions/runs/1" and
 .woodpecker == "https://ci.antonshubin.com/repos/15/pipeline/1"' "$state" >/dev/null
[[ $(cat "$HOME/posts") == "$(printf 'wood %s\ngit %s' "$tip" "$tip")" ]] ||
  { echo "Expected one pair after restart"; exit 1; }

scenario="queued and running remain pending across a new tip"
first=$tip
jq '.status="queued" | .conclusion=null' "$HOME/git-1" > "$HOME/queue"
mv "$HOME/queue" "$HOME/git-1"
run
expect pending
fixture 1
jq '.status="running"' "$HOME/wood-1" > "$HOME/running"
mv "$HOME/running" "$HOME/wood-1"
run
expect pending
fixture 1
fixture 2
flock "$(dirname "$state")" bash infra/scripts/seed-hourly.sh || true
[[ $(wc -l < "$HOME/posts") == 2 ]] || { echo "Overlap dispatched work"; exit 1; }
fault=enabled run && exit 1
jq -e '.main==null' "$state" >/dev/null
[[ $(wc -l < "$HOME/posts") == 2 ]] || { echo "Enabled cron dispatched work"; exit 1; }
run
expect pass
jq -e --arg first "$first" '.runs[$first].result=="pass"' "$state" >/dev/null ||
  { echo "Earlier pending run was lost"; exit 1; }

issues
scenario="a transient read error sends no report"
fault=outage run && exit 1
expect error
issues
scenario="a failed run opens one critical issue"
jq '.conclusion="failure" | .message="provider-text"' "$HOME/git-2" > "$HOME/red"
mv "$HOME/red" "$HOME/git-2"
run && exit 1
expect failed
issues list create
report 2
grep -q '^<!-- issue-origin .*"actor":"issuemill"' "$HOME/body"
scenario="a repeat failure sends no report"
run && exit 1
issues

# Start from green for each corrupt response. No previous green can survive.
for scenario in 'wood .workflows|=.[1:]' 'wood .workflows+=.workflows' \
  'wood .workflows[0].children|=.[0:5]' 'wood .workflows[1].children[-1].state="skipped"' \
  'wood .workflows[2].state="failure"' 'wood .workflows[5].state="failure"' \
  'wood .workflows|=del(.[5])' 'wood .workflows[4].environ.SHARD="1/4"' 'wood .id=3' 'wood .number=3' 'wood .created=1' \
  'wood .commit="other"' 'wood .ref="refs/tags/main"' 'wood .event="push"' 'wood .cron="nightly"' \
  'wood .status="failure"' 'wood .finished=0' 'git .id=3' 'git .path="other"' 'git .head_sha="other"' \
  'git .head_branch="Main"' 'git .event="push"' 'git .created_at="2000-01-01T00:00:00Z"' \
  'git .conclusion="failure"' 'jobs .jobs[0].status="queued"' 'jobs .jobs[0].conclusion="skipped"' \
  'jobs .jobs[0].run_id=3' 'jobs .jobs[0]=.jobs[1]' 'jobs .jobs|=.[1:]' 'jobs empty' 'jobs .,.'; do
  fixture 2
  run
  expect pass
  file=$HOME/${scenario%% *}-2
  jq "${scenario#* }" "$file" > "$HOME/bad"
  mv "$HOME/bad" "$file"
  run || true
  expect failed
done
scenario="API outage clears green"
fixture 2
run
expect pass
fault=outage run || true
expect error
[[ $(wc -l < "$HOME/posts") == 4 ]]

scenario="ambiguous response and interrupted dispatch never repeat"
fixture 3
fault=ambiguous run || true
run || true
expect unknown
fixture 4
fault=crash run || true
run || true
expect unknown
[[ $(wc -l < "$HOME/posts") == 7 ]] || { cat "$HOME/posts"; exit 1; }
issues
scenario="an older pending run fails alongside a green tip"
fixture 5
jq '.status="running"' "$HOME/wood-5" > "$HOME/queued"
mv "$HOME/queued" "$HOME/wood-5"
run
expect pending
issues
jq '.status="failure"' "$HOME/wood-5" > "$HOME/red"
mv "$HOME/red" "$HOME/wood-5"
fixture 6
run
expect pass
issues list comment
report 5

scenario="a timeout after closure needs a new issue"
echo '[]' > "$HOME/open"
jq '.runs[.main].since=1' "$state" > "$HOME/old"
mv "$HOME/old" "$state"
fault=outage run && exit 1
expect failed
issues list create
report 6

i=10
for fault in lookup malformed truncated create comment; do
  scenario="$fault failure retries after main moves"
  if [[ $fault != comment ]]; then echo '[]' > "$HOME/open"; fi
  ((++i))
  fixture "$i"
  failed=$tip
  jq '.status="failure"' "$HOME/wood-$i" > "$HOME/red"
  mv "$HOME/red" "$HOME/wood-$i"
  flock "$(dirname "$state")" bash infra/scripts/seed-hourly.sh
  issues
  run && exit 1
  expect failed
  case $fault in
    lookup|malformed|truncated) issues list ;;
    *) issues list "$fault" ;;
  esac
  fixture "$((20 + i))"
  fault='' run
  expect pass
  jq -e --arg failed "$failed" '.runs[$failed].result=="failed"' "$state" >/dev/null
  if [[ $fault == comment ]]; then issues list comment; else issues list create; fi
  report "$i"
done

# A merge can land between reading main's tip and starting a provider's run.
fault=''
other=abcdef0123456789abcdef0123456789abcdef01
moved_wood=".commit=\"$other\""
moved_git=".head_sha=\"$other\""
fail() {
  echo "$scenario: $1"
  errors=$((errors + 1))
}
result() { jq -r --arg sha "$tip" '.runs[$sha].result' "$state"; }
reset() {
  echo '{"runs":{}}' > "$state"
  : > "$HOME/posts"
  : > "$HOME/issues"
  fixture "$1"
}
alter() {
  jq "$2" "$HOME/$1" > "$HOME/bad"
  mv "$HOME/bad" "$HOME/$1"
}
dropped() {
  bash infra/scripts/seed-hourly.sh > "$HOME/log" || fail "expected exit 0, got $?"
  jq -e --arg sha "$tip" '.runs|has($sha)|not' "$state" >/dev/null ||
    fail "expected no record, got $(result)"
  grep -q "^Dropped .*$tip" "$HOME/log" || fail "expected a line naming the dropped commit"
  [[ ! -s $HOME/issues ]] || fail "expected no issue call, got $(paste -sd ' ' "$HOME/issues")"
  : > "$HOME/issues"
}

scenario="GitHub ran another commit"
reset 41
alter git-41 "$moved_git"
dropped
scenario="Woodpecker ran another commit"
reset 42
alter wood-42 "$moved_wood"
dropped
scenario="both ran the same newer commit"
reset 43
alter wood-43 "$moved_wood"
alter git-43 "$moved_git"
dropped
scenario="a running run beside another commit is not pending"
reset 44
alter wood-44 '.status="running"'
alter git-44 "$moved_git"
dropped

scenario="an unchanged tip is dispatched again after a drop"
reset 45
alter git-45 "$moved_git"
dropped
: > "$HOME/posts"
fixture 45
run || fail "expected exit 0"
run || fail "expected exit 0"
[[ $(result) == pass ]] || fail "expected pass, got $(result)"
[[ $(cat "$HOME/posts") == "$(printf 'wood %s\ngit %s' "$tip" "$tip")" ]] ||
  fail "expected one new pair, got $(wc -l < "$HOME/posts") posts"

scenario="a new tip is checked after a drop"
reset 46
alter git-46 "$moved_git"
dropped
gone=$tip
fixture 47
run || fail "expected exit 0"
[[ $(result) == pass ]] || fail "expected pass, got $(result)"
jq -e --arg sha "$gone" '.runs|has($sha)|not' "$state" >/dev/null || fail "old record stayed"

scenario="an older pending run of another commit is dropped beside a green tip"
reset 48
alter wood-48 '.status="running"'
run || fail "expected exit 0"
[[ $(result) == pending ]] || fail "expected pending, got $(result)"
older=$tip
alter git-48 "$moved_git"
fixture 49
run || fail "expected exit 0"
[[ $(result) == pass ]] || fail "expected pass, got $(result)"
jq -e --arg sha "$older" '.runs|has($sha)|not' "$state" >/dev/null || fail "older record stayed"
[[ ! -s $HOME/issues ]] || fail "expected no issue call, got $(paste -sd ' ' "$HOME/issues")"

# Another commit excuses nothing else that is wrong.
for wrong in 'wood .number=3' 'wood .id=3' 'wood .created=1' 'wood .branch="other"' \
  'wood .ref="refs/heads/other"' 'wood .event="push"' 'wood .cron="nightly"' 'git .id=3' \
  'git .event="push"' 'git .path="other"' 'git .head_branch="other"' \
  'git .created_at="2000-01-01T00:00:00Z"' 'wood .commit="other"' "git .head_sha=\"${other}0\"" \
  "git .head_sha=\"${other^^}\""; do
  scenario="another commit with $wrong"
  reset 50
  run || fail "expected exit 0"
  # Put the other commit on the provider whose other fields stay right.
  if [[ $wrong == wood* ]]; then
    alter git-50 "$moved_git"
  else
    alter wood-50 "$moved_wood"
  fi
  alter "${wrong%% *}-50" "${wrong#* }"
  run && fail "expected a nonzero exit"
  [[ $(result) == failed ]] || fail "expected failed, got $(result)"
done
(( errors == 0 ))

# One pair of runs at a time.
tick() { bash infra/scripts/seed-hourly.sh > "$HOME/log" || fail "expected exit 0, got $?"; }
posts() {
  [[ $(wc -l < "$HOME/posts") == "$1" ]] ||
    fail "expected $1 posts, got $(wc -l < "$HOME/posts")"
}
age() {
  jq --arg sha "$1" --argjson by "$2" '.runs[$sha].since-=$by' "$state" > "$HOME/old"
  mv "$HOME/old" "$state"
}
# Dispatches a pair for fixture $1 that stays unfinished.
unfinished() {
  fixture "$1"
  alter "wood-$1" '.status="running"'
  tick
  [[ $(result) == pending ]] || fail "expected pending, got $(result)"
}

scenario="an unfinished earlier run stops a dispatch for a new commit"
echo '{"runs":{}}' > "$state"
: > "$HOME/posts"
unfinished 51
first=$tip
: > "$HOME/reads"
tick
[[ $(grep -c 'pipelines/51$' "$HOME/reads") == 1 ]] || fail "expected one poll of the tip's record"
fixture 52
tick
posts 2
[[ $(grep Waiting "$HOME/log") == "Waiting for the runs of $first before dispatching $tip." ]] ||
  fail "expected one line naming the awaited commit"
jq -e --arg sha "$tip" '.main==$sha and (.runs|has($sha)|not)' "$state" >/dev/null ||
  fail "expected the tip without a record"

scenario="a run that finished since the last tick does not stop a dispatch"
reset 53
alter wood-53 '.status="running"'
tick
first=$tip
fixture 53
fixture 54
: > "$HOME/reads"
tick
posts 4
[[ $(result) == pass ]] || fail "expected pass, got $(result)"
[[ $(jq -r --arg sha "$first" '.runs[$sha].result' "$state") == pass ]] ||
  fail "expected the earlier run to pass"
[[ $(grep -c 'pipelines/53$' "$HOME/reads") == 1 ]] || fail "expected one poll of the earlier run"

scenario="a pending record stops a dispatch for 3 hours only"
reset 55
alter wood-55 '.status="running"'
tick
first=$tip
age "$first" 10700
fixture 56
tick
posts 2
age "$first" 101
tick
posts 4
[[ $(result) == pass ]] || fail "expected pass, got $(result)"
[[ $(jq -r --arg sha "$first" '.runs[$sha].result' "$state") == pending ]] ||
  fail "expected the old record to stay pending"

scenario="a failure found while waiting is still reported"
reset 57
echo '[]' > "$HOME/open"
alter wood-57 '.status="running"'
tick
age "$tip" 10801
unfinished 58
: > "$HOME/issues"
alter wood-57 '.status="failure"'
fixture 59
tick
posts 4
grep -q '^Waiting ' "$HOME/log" || fail "expected to wait"
issues list create
report 57
(( errors == 0 ))

# Invalid HOURLY_* environment variables fail closed before creating state or calling APIs.
(
  bad_home=$(mktemp -d)
  trap 'find "${bad_home:?}" -delete' EXIT
  mkdir -p "$bad_home/sync/code/dotfiles/tools"
  ln -s "$HOME/gh" "$bad_home/gh"
  ln -s "$HOME/gh" "$bad_home/sync/code/dotfiles/tools/woodpecker-api.sh"
  invalid_env() {
    local label=$1 status=0
    shift
    env HOME="$bad_home" PATH="$bad_home:$PATH" "$@" \
      bash infra/scripts/seed-hourly.sh >/dev/null 2>"$bad_home/err" || status=$?
    if (( status == 0 )); then
      echo "invalid env ($label): expected non-zero exit"
      exit 1
    fi
    if [[ -e $bad_home/.local || -e $bad_home/posts || -e $bad_home/reads || -s $bad_home/issues ]]; then
      echo "invalid env ($label): touched state or called API"
      exit 1
    fi
  }
  invalid_env "repo bad slug" HOURLY_GITHUB_REPO=not-a-slug
  invalid_env "repo traversal" HOURLY_GITHUB_REPO="spy4x/..seed"
  invalid_env "repo spaces" HOURLY_GITHUB_REPO="spy4x/my repo"
  invalid_env "repo id 0" HOURLY_WOODPECKER_REPO_ID=0
  invalid_env "repo id negative" HOURLY_WOODPECKER_REPO_ID=-1
  invalid_env "repo id alpha" HOURLY_WOODPECKER_REPO_ID=abc
  invalid_env "wood url trailing slash" HOURLY_WOODPECKER_URL=https://ci.example.test/
  invalid_env "wood url http" HOURLY_WOODPECKER_URL=http://ci.example.test
  invalid_env "empty state dir" HOURLY_STATE_DIR=
  invalid_env "empty merge lock dir" HOURLY_MERGE_LOCK_DIR=
  invalid_env "relative state dir" HOURLY_STATE_DIR=%h/.local/state/prod-hourly
  invalid_env "relative merge lock dir" HOURLY_MERGE_LOCK_DIR=relative/dir
  invalid_env "shards empty string" HOURLY_WORKFLOW_SHARDS=
  invalid_env "shards bad json" HOURLY_WORKFLOW_SHARDS='{'
  invalid_env "shards non-object" HOURLY_WORKFLOW_SHARDS='[]'
  invalid_env "shards non-string element" HOURLY_WORKFLOW_SHARDS='{"e2e-full":[1]}'
  invalid_env "shards empty element" HOURLY_WORKFLOW_SHARDS='{"e2e-full":[""]}'
  invalid_env "shards unknown workflow" HOURLY_WORKFLOW_SHARDS='{"unknown":["1/2","2/2"]}'
  invalid_env "shards empty array" HOURLY_WORKFLOW_SHARDS='{"e2e-full":[]}'
  invalid_env "shards duplicate" HOURLY_WORKFLOW_SHARDS='{"e2e-full":["1/4","1/4"]}'
)

# Product configuration targets the product repo, URL, state/merge dirs, and matrix shards. This
# product runs the matrix in its own e2e-full.yml, without e2e-shards.yml.
(
  prod_home=$(mktemp -d)
  trap 'find "${prod_home:?}" -delete' EXIT
  mkdir -p "$prod_home/sync/code/dotfiles/tools"
  ln -s "$HOME/gh" "$prod_home/gh"
  ln -s "$HOME/gh" "$prod_home/curl"
  ln -s "$HOME/gh" "$prod_home/sync/code/dotfiles/tools/woodpecker-api.sh"
  prod_state_dir=$prod_home/.local/state/product-hourly
  prod_merge_dir=$prod_home/.local/state/product-merge
  prod_state=$prod_state_dir/runs.json
  export HOME="$prod_home" PATH="$prod_home:$PATH"
  export FAKE_REPO=acme/product FAKE_REPO_ID=1 FAKE_WOOD_URL=https://ci.example.test
  export FAKE_STATE_DIR="$prod_state_dir" FAKE_MERGE_DIR="$prod_merge_dir"
  export HOURLY_GITHUB_REPO=acme/product
  export HOURLY_WOODPECKER_REPO_ID=1
  export HOURLY_WOODPECKER_URL=https://ci.example.test
  export HOURLY_STATE_DIR="$prod_state_dir"
  export HOURLY_MERGE_LOCK_DIR="$prod_merge_dir"
  export HOURLY_WORKFLOW_SHARDS='{"e2e-full":["1/4","2/4","3/4","4/4"]}'
  echo '[]' > "$HOME/open"
  : > "$HOME/issues"
  : > "$HOME/posts"
  : > "$HOME/reads"
  sharded_fixture() {
    local id=$1 sha_override=${2:-}
    printf -v tip '%040d' "$id"
    tip=${sha_override:-$tip}
    jq -n --arg sha "$tip" --argjson id "$id" '
      def wf($name;$steps): {$name,state:"success",children:($steps|split(" ")|map(
        {name:.,state:"success",finished:(now+15|floor),exit_code:0,pipeline_id:$id})),pipeline_id:$id};
      def shard($s): wf("e2e-full";"clone postgres valkey e2e-full") + {environ:{SHARD:$s}};
      {number:$id,$id,created:(now+15|floor),finished:(now+15|floor),ref:"refs/heads/main",branch:"main",
       event:"cron",cron:"hourly",commit:$sha,status:"success",workflows:[
        wf("ci";"clone postgres valkey fetch-linked install audit secrets check integration backup-restore alert-rules runtimes"),
        wf("ci-browser";"clone postgres valkey valkey-smoke ready browser lighthouse"),
        shard("1/4"),shard("2/4"),shard("3/4"),shard("4/4"),
        wf("e2e-switched";"clone postgres valkey e2e-switched")]}' > "$HOME/wood-$id"
    jq -n --arg sha "$tip" --argjson id "$id" '
      {$id,head_sha:$sha,head_branch:"main",path:".github/workflows/hourly.yml",run_attempt:1,
       created_at:(now+15|todate),event:"workflow_dispatch",status:"completed",conclusion:"success"}' > "$HOME/git-$id"
    jq -n --arg sha "$tip" --argjson id "$id" '
      {total_count:2,jobs:(["file-store","shell-tests"]|map({name:.,run_id:$id,run_attempt:1,
       head_sha:$sha,head_branch:"main",status:"completed",conclusion:"success"}))}' > "$HOME/jobs-$id"
    ln -sf "wood-$id" "$HOME/wood-$tip"
    ln -sf "git-$id" "$HOME/git-$tip"
  }
  prod_run() ( export scheduler=$BASHPID; exec bash infra/scripts/seed-hourly.sh >/dev/null )
  prod_expect() {
    local label=$1 want=$2
    jq -e --arg sha "$tip" --arg result "$want" '.runs[$sha].result == $result' "$prod_state" >/dev/null || {
      echo "product ($label): expected $want for $tip"
      exit 1
    }
  }

  # All 4 shards green -> pass, Seed state/lock never created.
  sharded_fixture 1
  prod_run || { echo "product (sharded pass): expected exit 0"; exit 1; }
  prod_expect "sharded pass" pass
  jq -e '.runs[.main] | .github == "https://github.com/acme/product/actions/runs/1" and
    .woodpecker == "https://ci.example.test/repos/1/pipeline/1"' "$prod_state" >/dev/null || {
    echo "product: expected product links in state"
    exit 1
  }
  [[ ! -e $HOME/.local/state/seed-hourly && ! -e $HOME/.local/state/seed-merge ]] || {
    echo "product: touched Seed state or merge dir"
    exit 1
  }

  # --latest and --verify target product state and endpoints.
  [[ $(bash infra/scripts/seed-hourly.sh --latest) == "$tip" ]] || {
    echo "product (--latest): did not return passing SHA"
    exit 1
  }
  [[ $(bash infra/scripts/seed-hourly.sh --verify "$tip") == "$tip" ]] || {
    echo "product (--verify): did not return passing SHA"
    exit 1
  }

  # --release uses product Woodpecker URL, repo ID, and GitHub repo.
  (
    since=$(date +%s)
    mkdir -p "$HOME/repo/infra/scripts"
    cp infra/scripts/seed-hourly.sh "$HOME/repo/infra/scripts/"
    cd "$HOME/repo"
    git init -q -b main
    git remote add origin .
    export GIT_AUTHOR_NAME=Test GIT_AUTHOR_EMAIL=test@example.org
    export GIT_COMMITTER_NAME=Test GIT_COMMITTER_EMAIL=test@example.org
    git commit -qm main --allow-empty
    export CI_COMMIT_TAG=v1 CI_COMMIT_SHA
    CI_COMMIT_SHA=$(git rev-parse HEAD)
    sharded_fixture 1 "$CI_COMMIT_SHA"
    git tag -f -m "seed-hourly 1 1 1 $since" v1 >/dev/null
    bash infra/scripts/seed-hourly.sh --release >/dev/null || {
      echo "product (--release): expected pass for all 4 green shards"
      exit 1
    }
  )

  # Sharded failure cases: missing, duplicate, failed step, bad/null environ, duplicate unsharded.
  sharded_expect_failed() {
    local label=$1 filter=$2
    sharded_fixture 1
    jq "$filter" "$HOME/wood-1" > "$HOME/bad"
    mv "$HOME/bad" "$HOME/wood-1"
    prod_run && { echo "product ($label): expected non-zero exit"; exit 1; }
    prod_expect "$label" failed
  }
  sharded_expect_failed "missing shard (3 of 4)" '.workflows |= map(select(.environ.SHARD != "4/4"))'
  sharded_expect_failed "duplicate shard (1/4 twice)" '.workflows |= map(if .environ.SHARD == "2/4" then .environ.SHARD = "1/4" else . end)'
  sharded_expect_failed "failed shard step" '.workflows |= map(if .environ.SHARD == "3/4" then .children[-1].state = "failure" else . end)'
  sharded_expect_failed "null environ.SHARD" '.workflows |= map(if .environ.SHARD == "2/4" then .environ = {} else . end)'
  sharded_expect_failed "unexpected shard 5/4" '.workflows |= map(if .environ.SHARD == "4/4" then .environ.SHARD = "5/4" else . end)'
  sharded_expect_failed "duplicate unsharded ci" '.workflows += [.workflows[0]]'

  # `{}` is the layout before e2e-shards.yml: one e2e-full runs the whole suite.
  sharded_fixture 2
  jq '.workflows |= del(.[3:6])' "$HOME/wood-2" > "$HOME/one"
  mv "$HOME/one" "$HOME/wood-2"
  HOURLY_WORKFLOW_SHARDS='{}' prod_run || { echo "product (one e2e-full): expected exit 0"; exit 1; }
  prod_expect "one e2e-full" pass

  # Failure issue targets acme/product with product links.
  if [[ $(head -1 "$HOME/body") != '<!-- agent -->' ]] ||
    ! grep -Fq "https://ci.example.test/repos/1/pipeline/1" "$HOME/body" ||
    ! grep -Fq "https://github.com/acme/product/actions/runs/1" "$HOME/body"; then
    echo "product: expected failure issue body with product links"
    exit 1
  fi
  [[ $(paste -sd ' ' "$HOME/issues") == "list create" ]] || {
    echo "product: expected issue list and create calls on acme/product"
    exit 1
  }
)

echo "Seed hourly scheduler passed"
