#!/usr/bin/env bash
set -euo pipefail

title="Hourly checks failed on main"
# Both fake clients accept only the endpoints used by this timer.
if [[ $0 == */gh || $0 == */woodpecker-api.sh || $0 == */curl || $0 == */apk ]]; then
  [[ -z ${FAKE_CLIENT:-} ]] || exit 2
  export FAKE_CLIENT=1
  if [[ $0 == */apk ]]; then exit 0; fi
  if [[ $0 == */curl ]]; then
    case ${!#} in
      https://ci.antonshubin.com/api/repos/15/pipelines/1) cat "$HOME/wood-1" ;;
      https://api.github.com/repos/spy4x/seed/actions/runs/1) cat "$HOME/git-1" ;;
      https://api.github.com/repos/spy4x/seed/actions/runs/1/jobs)
        cat "$HOME/jobs-1"
        [[ $fault != outage ]] ;;
      *) exit 2 ;;
    esac
    exit
  fi
  case "$*" in
    "api repos/spy4x/seed/issues?creator=spy4x&labels=p1-critical&state=open&per_page=100")
      flock -n "$HOME/.local/state/seed-merge" true || exit 2
      flock -n "$HOME/.local/state/seed-hourly" true && exit 2
      echo list >> "$HOME/issues"
      case $fault in
        lookup) echo '[]'; exit 1 ;;
        malformed) echo '[{"number":9}]' ;;
        truncated) jq -n '[range(1;101)|{number:.,title:"Unrelated"}]' ;;
        *) cat "$HOME/open" ;;
      esac ;;
    "issue create --repo spy4x/seed --label p1-critical --title $title --body-file -"|\
    "issue comment 42 --repo spy4x/seed --body-file -")
      echo "$2" >> "$HOME/issues"
      cat > "$HOME/body"
      [[ $fault != "$2" ]] || exit 1
      jq -n --arg title "$title" '[{number:9,title:"Unrelated"},{number:42,$title}]' > "$HOME/open" ;;
    "api repos/spy4x/seed/git/ref/heads/main")
      flock -n "$HOME/.local/state/seed-merge" true && exit 2
      jq -n --arg sha "$tip" '{ref:"refs/heads/main",object:{type:"commit",$sha}}' ;;
    repos/15/cron)
      jq -n --arg fault "$fault" '[{repo_id:15,name:"hourly",branch:"main",enabled:($fault=="enabled"),id:12}]' ;;
    "repos/15/cron/12 -X POST")
      echo "wood $tip" >> "$HOME/posts"
      if [[ $fault == crash ]]; then kill -KILL "$scheduler"; exit 1; fi
      jq '{number,id}' "$HOME/wood-$tip" ;;
    "api repos/spy4x/seed/actions/workflows/hourly.yml/dispatches -f ref=main -F return_run_details=true")
      echo "git $tip" >> "$HOME/posts"
      [[ $fault != ambiguous ]] || exit 1
      jq '{workflow_run_id:.id,html_url:("https://github.com/spy4x/seed/actions/runs/"+(.id|tostring))}' "$HOME/git-$tip" ;;
    repos/15/pipelines/*)
      echo "$1" >> "$HOME/reads"
      flock -n "$HOME/.local/state/seed-merge" true || exit 2
      cat "$HOME/wood-${1##*/}" ;;
    "api repos/spy4x/seed/actions/runs/"*/jobs)
      [[ $fault != outage ]] || exit 1
      id=${2%/jobs}
      cat "$HOME/jobs-${id##*/}" ;;
    "api repos/spy4x/seed/actions/runs/"*) cat "$HOME/git-${2##*/}" ;;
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
      (("1","2","3","4") as $n | workflow("e2e-shards";"clone postgres valkey e2e-full")+{environ:{SHARD:$n}}),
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
  CI_REPO=spy4x/product guard allow "product release"
  since=$(date +%s)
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
  'wood .workflows[2].state="failure"' 'wood .workflows[3].state="failure"' \
  'wood .workflows[4].environ.SHARD="1"' 'wood del(.workflows[6])' 'wood .id=3' 'wood .number=3' 'wood .created=1' \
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
echo "Seed hourly scheduler passed"
