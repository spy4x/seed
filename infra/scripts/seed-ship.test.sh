#!/usr/bin/env bash
set -euo pipefail

# Install this fixture as each external client. Never contact a real service.
case $0 in
  */seed-hourly.sh|*/gh|*/deno|*/pre-receive)
    [[ -z ${FAKE_CLIENT:-} ]] || exit 2
    export FAKE_CLIENT=1
    case "$0 $*" in
      */seed-hourly.sh\ --latest)
        echo "$candidate"
        [[ $fault != selector ]] ;;
      */seed-hourly.sh\ --verify\ "$candidate")
        if [[ $fault == wrong ]]; then echo "$tip"; else echo "$candidate"; fi
        [[ $fault != stale ]] ;;
      */gh\ "run list --repo spy4x/seed --workflow release.yml --branch v0.0.1 --json headSha,headBranch,conclusion")
        jq -n --arg sha "$first" --arg status "$publication" \
          '[{headSha:$sha,headBranch:"v0.0.1",conclusion:$status}]' ;;
      */deno\ "run --allow-read --allow-write --allow-run=git $HOME/sync/code/dotfiles/tools/env-key-copy.ts")
        touch copied ;;
      */deno\ "task i18n:pending --strict")
        [[ $fault != translations ]] ;;
      */deno\ *" infra/scripts/linked.ts release")
        [[ ! -e linked.txt ]] ;;
      */deno\ "task env:decrypt")
        [[ -f copied ]]
        mkdir -p infra/envs
        echo "DEMO_MODE=true" > infra/envs/.env.prod
        if [[ $fault == product ]]; then echo "export DEMO_MODE=false" >> infra/envs/.env.prod; fi ;;
      */deno\ "task deploy")
        git rev-parse HEAD >> "$HOME/deploys"
        [[ $fault != deploy ]] ;;
      */pre-receive\ *)
        echo push >> "$HOME/pushes"
        [[ $fault != push ]] ;;
      *) exit 2 ;;
    esac
    exit
esac

root=$(git rev-parse --show-toplevel)
fixture=$(realpath "$0")
sandbox=$(mktemp -d)
trap 'find "${sandbox:?}" -delete' EXIT
export HOME=$sandbox PATH=$sandbox:$PATH GIT_ALLOW_PROTOCOL=file GIT_CONFIG_NOSYSTEM=1
export fault='' publication=success candidate=''
repo=$HOME/sync/code/seed
ship=$HOME/.local/lib/seed-ship.sh
hourly=$HOME/.local/state/seed-hourly
mkdir -p "$hourly" "$HOME/.local/lib"
for client in "$HOME/gh" "$HOME/deno" "$HOME/.local/lib/seed-hourly.sh"; do
  install -m700 "$fixture" "$client"
done
git config --global user.name Test
git config --global user.email test@example.org
git init -q --bare "$HOME/remote"
install -m700 "$fixture" "$HOME/remote/hooks/pre-receive"
git config --global "url.$HOME/remote.insteadOf" git@github.com:spy4x/seed.git
git init -q -b main "$repo"
cd "$repo"
touch AGENTS.seed.md
install -Dm700 "$root/infra/scripts/linked.sh" infra/scripts/linked.sh
git add AGENTS.seed.md infra
git commit -qm before
before=$(git rev-parse HEAD)
git commit -q --allow-empty -m guard
guard=$(git rev-parse HEAD)
git commit -q --allow-empty -m first
first=$(git rev-parse HEAD)
export first
git commit -q --allow-empty -m tip
tip=$(git rev-parse HEAD)
export tip
touch linked.txt
git add linked.txt
git commit -qm linked
linked=$(git rev-parse HEAD)
git push -q "$HOME/remote" main
git commit -q --allow-empty -m local
local_sha=$(git rev-parse HEAD)
git -C "$HOME/remote" tag v0.0.0-rc.1 "$guard"
git -C "$HOME/remote" tag v1-final "$guard"
: > "$HOME/pushes"
: > "$HOME/deploys"
sed "s/19b2fd77ac6c86a9f815f68deb084af37aa18f88/$guard/g" \
  "$root/infra/scripts/seed-ship.sh" > "$ship"
chmod 700 "$ship"

# Each attempt must leave the working checkout alone and remove the detached one.
attempt() {
  echo "Test: $1"
  export candidate=$2
  local status=0
  jq -n --arg sha "$candidate" --arg fault "$fault" \
    '{runs:{($sha):{result:"pass",number:1,id:2,run:(if $fault=="proof" then 0 else 3 end),since:now|floor}}}' \
    > "$hourly/runs.json"
  "$ship" "${@:6}" > "$HOME/log" 2>&1 || status=$?
  if [[ $status != "$3" || $(wc -l < "$HOME/pushes") != "$4" ||
        $(wc -l < "$HOME/deploys") != "$5" || $(git rev-parse HEAD) != "$local_sha" ||
        $(git worktree list | wc -l) != 1 ]] || compgen -G "$HOME/.local/state/seed-ship/run.*"; then
    cat "$HOME/log" >&2
    echo "Unexpected status $status, pushes, deploys or checkout for $1" >&2
    exit 1
  fi
}

attempt "reject arguments" "$first" 2 0 0 bad
attempt "reject missing skip reason" "$first" 2 0 0 --skip-translations
attempt "reject empty skip reason" "$first" 2 0 0 --skip-translations ""
attempt "reject whitespace skip reason" "$first" 2 0 0 --skip-translations "   "
attempt "reject newline skip reason" "$first" 2 0 0 --skip-translations $'a\nb'
attempt "reject tab skip reason" "$first" 2 0 0 --skip-translations $'a\tb'
attempt "reject extra arg after skip reason" "$first" 2 0 0 --skip-translations "fix #4080" extra
mkdir -p "$HOME/.local/state/seed-ship"
exec 7< "$HOME/.local/state/seed-ship"
flock -n 7
attempt "busy" "$first" 1 0 0
exec 7<&-
mv "$HOME/.local/lib/seed-hourly.sh" "$HOME/away"
attempt "missing selector" "$first" 127 0 0
mv "$HOME/away" "$HOME/.local/lib/seed-hourly.sh"
fault=selector attempt "failed selector with output" "$first" 1 0 0
attempt "malformed selection" "${first:0:12}" 1 0 0
attempt "before demo guard" "$before" 1 0 0
attempt "off main" "$local_sha" 1 0 0
fault=stale attempt "expired at recheck" "$first" 1 0 0
fault=wrong attempt "wrong recheck" "$first" 1 0 0
fault=proof attempt "invalid proof" "$first" 4 0 0
fault=product attempt "not a demo" "$first" 1 0 0
fault=translations attempt "pending translations" "$first" 1 0 0
grep -q 'deno task i18n:pending' "$HOME/log"
fault=translations attempt "skip pending translations" "$first" 0 1 1 --skip-translations "fix #4080"
grep -q 'fix #4080' "$HOME/log"
[[ $(git -C "$HOME/remote" tag -l --format='%(contents)' v0.0.1) == \
  "$(printf 'seed-hourly 1 2 3 %s\nskip-translations: fix #4080' "$(jq -r --arg sha "$first" '.runs[$sha].since' "$hourly/runs.json")")" ]]
git -C "$HOME/remote" tag -d v0.0.1 >/dev/null
find "${HOME:?}/.local/state/seed-ship/deployed" -delete
: > "$HOME/pushes"
: > "$HOME/deploys"
attempt "linked library" "$linked" 1 0 0
mv "$HOME/remote" "$HOME/offline"
attempt "fetch failed" "$first" 128 0 0
mv "$HOME/offline" "$HOME/remote"
fault=push attempt "push failed" "$first" 1 1 0
fault=deploy attempt "retry push, deploy failed" "$first" 1 2 1
fault=stale attempt "expired before deploy retry" "$first" 1 2 1
attempt "retry only deploy" "$first" 0 2 2
attempt "unchanged" "$first" 0 2 2
attempt "older" "$guard" 1 2 2
publication=pending attempt "pending publication" "$tip" 1 2 2
publication=failure attempt "failed publication" "$tip" 1 2 2
attempt "new descendant" "$tip" 0 3 3
[[ $(cat "$HOME/deploys") == "$(printf '%s\n' "$first" "$first" "$tip")" ]]
[[ $(git -C "$HOME/remote" rev-parse 'v0.0.1^{}') == "$first" ]]
[[ $(git -C "$HOME/remote" rev-parse 'v0.0.2^{}') == "$tip" ]]
[[ $(git -C "$HOME/remote" tag -l --format='%(contents)' v0.0.2) == \
  "seed-hourly 1 2 3 $(jq -r --arg sha "$tip" '.runs[$sha].since' "$hourly/runs.json")" ]]
diverged=$(git commit-tree -p "$first" -m diverged 'HEAD^{tree}')
git push -q "$HOME/remote" "$diverged:refs/heads/other"
git -C "$HOME/remote" tag v0.0.3 "$diverged"
attempt "divergent release" "$tip" 1 4 3

echo "Test: install, daily command and rollback"
grep -Fx 'ExecStart=%h/.local/lib/seed-ship.sh' "$root/infra/ci/seed-ship.service"
grep -Fx 'OnCalendar=*-*-* 00:30:00' "$root/infra/ci/seed-ship.timer"
grep -Fx "\$HOME/.local/lib/seed-ship.sh" "$root/docs/releases.md"
grep -Fx 'install -Dm700 infra/scripts/seed-ship.sh ~/.local/lib/seed-ship.sh' "$root/docs/releases.md"
grep -Fx 'systemctl --user enable --now seed-ship.timer' "$root/docs/releases.md"
grep -Fx 'systemctl --user disable --now seed-ship.timer' "$root/docs/releases.md"
echo "Seed shipping tests passed"
