#!/usr/bin/env bash
set -euo pipefail

# Both fake clients accept only the dispatch and read endpoints used by this timer.
if [[ $0 == */gh || $0 == */woodpecker-api.sh ]]; then
  [[ -z ${FAKE_CLIENT:-} ]] || exit 2
  export FAKE_CLIENT=1
  case "$*" in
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
run() ( export scheduler=$BASHPID; exec bash infra/scripts/seed-hourly.sh >/dev/null )
expect() {
  jq -e --arg sha "$tip" --arg result "$1" '
    .main == $sha and .runs[$sha].result == $result' "$state" >/dev/null ||
    { echo "Expected $1 for $tip after $scenario"; exit 1; }
}
fixture() {
  printf -v tip '%040d' "$1"
  jq -n --arg sha "$tip" --argjson id "$1" '
    def workflow($name;$steps): {$name,state:"success",children:($steps|split(" ")|map(
      {name:.,state:"success",finished:(now+15|floor),exit_code:0,pipeline_id:$id})),pipeline_id:$id};
    {number:$id,$id,created:(now+15|floor),finished:(now+15|floor),ref:"refs/heads/main",branch:"main",
     event:"cron",cron:"hourly",commit:$sha,status:"success",workflows:[
      workflow("ci";"clone postgres valkey install audit secrets check integration backup-restore alert-rules runtimes"),
      workflow("ci-browser";"clone postgres valkey valkey-smoke ready browser lighthouse e2e-full"),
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

# Start from green for each corrupt response. No previous green can survive.
for scenario in 'wood .workflows|=.[1:]' 'wood .workflows+=.workflows' \
  'wood .workflows[0].children|=.[0:5]' 'wood .workflows[1].children[-1].state="skipped"' \
  'wood .workflows[2].state="failure"' 'wood .id=3' 'wood .number=3' 'wood .created=1' \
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
echo "Seed hourly scheduler passed"
