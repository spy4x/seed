#!/usr/bin/env bash
set -euo pipefail

if [[ $0 == */deno ]]; then
  [[ -z ${FAKE_CLIENT:-} ]] || exit 2
  export FAKE_CLIENT=1
  case "$*" in
    "cache --frozen i18n/pending.ts")
      exit 0 ;;
    "task i18n:pending --strict")
      echo "deno i18n:pending --strict" >> "$HOME/deno-calls"
      if [[ $pending == yes ]]; then
        echo "fr: 1 missing"
        exit 1
      fi
      echo "No pending translations."
      exit 0 ;;
    "task i18n:pending")
      echo "deno i18n:pending" >> "$HOME/deno-calls"
      if [[ $deno_fail == yes ]]; then
        echo "pending check failed" >&2
        exit 1
      fi
      echo "fr: 1 missing"
      exit 0 ;;
    *)
      exit 2 ;;
  esac
fi

root=$(git rev-parse --show-toplevel)
fixture=$(realpath "$0")
HOME=$(mktemp -d)
export HOME
trap 'find "${HOME:?}" -delete' EXIT
install -m700 "$fixture" "$HOME/deno"
export PATH="$HOME:$PATH" pending=yes deno_fail=no
export GIT_AUTHOR_NAME=Test GIT_AUTHOR_EMAIL=test@example.org
export GIT_COMMITTER_NAME=Test GIT_COMMITTER_EMAIL=test@example.org

# Extract the translations step commands from .woodpecker/ci.yml like seed-hourly.test.sh.
sed -n '/^  translations:$/,/^services:$/p' "$root/.woodpecker/ci.yml" |
  sed -n '/^    commands:$/,$s/^      - //p' > "$HOME/step"
[[ -s $HOME/step ]] || { echo "Failed to extract translations commands from .woodpecker/ci.yml" >&2; exit 1; }

mkdir -p "$HOME/repo/infra/scripts"
if [[ -f $root/infra/scripts/release-translations.sh ]]; then
  cp "$root/infra/scripts/release-translations.sh" "$HOME/repo/infra/scripts/"
fi
cd "$HOME/repo"
git init -q -b main
git remote add origin .
git commit -qm main --allow-empty
export CI_COMMIT_TAG=v1.0.0 CI_COMMIT_SHA
CI_COMMIT_SHA=$(git rev-parse HEAD)
other_sha=$(git commit-tree -m other 'HEAD^{tree}')

run_case() {
  local name=$1 want=$2
  shift 2
  : > "$HOME/deno-calls"
  local actual=pass
  sh -e "$HOME/step" > "$HOME/log" 2>&1 || actual=fail
  if [[ $actual != "$want" ]]; then
    cat "$HOME/log" >&2
    echo "$name: expected $want, got $actual" >&2
    exit 1
  fi
  echo "PASS: $name"
}

echo "Test: lightweight tag with pending translations fails"
git tag -f v1.0.0 "$CI_COMMIT_SHA" >/dev/null
pending=yes run_case "lightweight tag + pending translations" fail
grep -Fxq 'deno i18n:pending --strict' "$HOME/deno-calls"

echo "Test: lightweight tag with complete translations passes"
pending=no run_case "lightweight tag + complete translations" pass
grep -Fxq 'deno i18n:pending --strict' "$HOME/deno-calls"

echo "Test: annotated tag without skip-translations fails when pending"
git tag -f -a v1.0.0 -m "seed-hourly 1 2 3 4" "$CI_COMMIT_SHA" >/dev/null
pending=yes run_case "annotated tag without skip + pending" fail
grep -Fxq 'deno i18n:pending --strict' "$HOME/deno-calls"

echo "Test: Seed 2-line tag with skip-translations passes and prints reason + pending"
git tag -f -a v1.0.0 -m $'seed-hourly 1 2 3 4\nskip-translations: fix #4080' "$CI_COMMIT_SHA" >/dev/null
pending=yes run_case "Seed 2-line skip tag" pass
grep -Fq 'fix #4080' "$HOME/log"
grep -Fq 'fr: 1 missing' "$HOME/log"
grep -Fxq 'deno i18n:pending' "$HOME/deno-calls"

echo "Test: product 1-line tag with skip-translations passes and prints reason + pending"
git tag -f -a v1.0.0 -m "skip-translations: fix #123" "$CI_COMMIT_SHA" >/dev/null
pending=yes run_case "product 1-line skip tag" pass
grep -Fq 'fix #123' "$HOME/log"
grep -Fq 'fr: 1 missing' "$HOME/log"
grep -Fxq 'deno i18n:pending' "$HOME/deno-calls"

echo "Test: empty/whitespace skip-translations fails"
git tag -f -a v1.0.0 -m "skip-translations:   " "$CI_COMMIT_SHA" >/dev/null
pending=yes run_case "whitespace skip reason" fail

echo "Test: duplicate skip-translations lines fail"
git tag -f -a v1.0.0 -m $'skip-translations: fix #1\nskip-translations: fix #2' "$CI_COMMIT_SHA" >/dev/null
pending=yes run_case "duplicate skip lines" fail

echo "Test: fetched tag pointing to different commit than CI_COMMIT_SHA fails"
git tag -f -a v1.0.0 -m "skip-translations: fix #123" "$other_sha" >/dev/null
pending=yes run_case "tag commit mismatch" fail

echo "Test: deno task i18n:pending error on skip tag fails"
git tag -f -a v1.0.0 -m "skip-translations: fix #123" "$CI_COMMIT_SHA" >/dev/null
pending=yes deno_fail=yes run_case "deno error on skip tag" fail

echo "Release translation gate tests passed"
