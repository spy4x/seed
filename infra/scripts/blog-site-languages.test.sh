#!/usr/bin/env bash
# Exercise infra/scripts/blog-site-languages.sh with fake deno and sleep binaries.
set -euo pipefail

script=$PWD/infra/scripts/blog-site-languages.sh
linked_sh=$PWD/infra/scripts/linked.sh
scratch=$(mktemp -d)
trap 'find "${scratch:?}" -delete' EXIT

mkdir -p "$scratch/bin"
export LOG="$scratch/log"
export COPY_PATH_FILE="$scratch/copy-path"
export COPY_STATE_FILE="$scratch/copy-state"

cat > "$scratch/bin/deno" <<'FAKE'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$PWD" > "$COPY_PATH_FILE"
{
  [ -d node_modules ] && echo "node_modules=yes" || echo "node_modules=no"
  [ -d vendor ] && echo "vendor=yes" || echo "vendor=no"
} > "$COPY_STATE_FILE"

cmd="${1:-} ${2:-}"
case "$cmd" in
  "install --frozen")
    echo "install" >> "$LOG"
    attempt=$(grep -cx "install" "$LOG")
    [ "$attempt" = "${INSTALL_SUCCEED:-1}" ] || exit 41
    ;;
  "cache --frozen")
    echo "cache:$*" >> "$LOG"
    attempt=$(grep -c '^cache:' "$LOG")
    [ "$attempt" = "${CACHE_SUCCEED:-1}" ] || exit 42
    ;;
  "run --no-config")
    echo "linked-install" >> "$LOG"
    attempt=$(grep -cx "linked-install" "$LOG")
    [ "$attempt" = "${LINKED_SUCCEED:-1}" ] || exit 43
    ;;
  "task test")
    echo "unit:$*" >> "$LOG"
    ;;
  "task test:integration")
    echo "integration:$*" >> "$LOG"
    if [ -n "${TAP_OUTPUT:-}" ]; then
      printf '%s\n' "$TAP_OUTPUT"
    else
      printf 'ok 1 - blog: one\nok 2 - blog: two\nok 3 - blog: three\n'
    fi
    ;;
  *)
    echo "unexpected deno args: $*" >&2
    exit 99
    ;;
esac
FAKE

cat > "$scratch/bin/sleep" <<'FAKE'
#!/usr/bin/env bash
echo "sleep:$1" >> "$LOG"
FAKE

chmod +x "$scratch/bin/deno" "$scratch/bin/sleep"
export PATH="$scratch/bin:$PATH"

cache_args="cache:cache --frozen libs/domain/blog/+lib.test.ts tests/integration/blog.integration.test.ts"
unit_args="unit:task test libs/domain/blog/+lib.test.ts"
integration_args="integration:task test:integration tests/integration/blog.integration.test.ts --filter=/newer posts in|a post and its live translations/ --reporter=tap"

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

setup_repo() {
  local name=$1
  local prefs=${2:-'export const SITE_LANGUAGES: readonly Language[] = [DEFAULT_LANGUAGE, "de"]'}
  local repo="$scratch/$name"
  mkdir -p "$repo/libs/domain/identity" "$repo/infra/scripts"
  cp "$linked_sh" "$repo/infra/scripts/linked.sh"
  printf 'node_modules/\nvendor/\n' > "$repo/.gitignore"
  printf '%s\n' "$prefs" > "$repo/libs/domain/identity/preferences.ts"
  git -C "$repo" init -q
  git -C "$repo" add -A
  git -C "$repo" -c user.name=test -c user.email=test@example.invalid commit -q -m init
  echo "$repo"
}

run_case() {
  local repo=$1
  shift
  : > "$LOG"
  : > "$COPY_PATH_FILE"
  : > "$COPY_STATE_FILE"
  last_code=0
  (cd "$repo" && env "$@" bash "$script") > "$scratch/out" 2> "$scratch/err" || last_code=$?
  last_calls=$(paste -sd'|' "$LOG")
  last_copy=$(cat "$COPY_PATH_FILE")
  last_state=$(paste -sd',' "$COPY_STATE_FILE")
  last_err=$(cat "$scratch/err")
  if [ -n "$last_copy" ] && [ -e "$last_copy" ]; then
    fail "temporary copy $last_copy was not cleaned up"
  fi
}

assert_eq() {
  local label=$1 actual=$2 expected=$3
  if [ "$actual" != "$expected" ]; then
    fail "$label: got '$actual', expected '$expected'"
  fi
}

assert_contains() {
  local label=$1 haystack=$2 needle=$3
  case "$haystack" in
    *"$needle"*) ;;
    *) fail "$label: expected '$haystack' to contain '$needle'" ;;
  esac
}

# 1. node_modules exists, normal checkout: copies node_modules, skips install, caches, runs tests.
repo=$(setup_repo case1)
mkdir -p "$repo/node_modules/pkg"
echo "orig" > "$repo/node_modules/pkg/marker.txt"
run_case "$repo"
assert_eq "case1 exit" "$last_code" "0"
assert_eq "case1 state" "$last_state" "node_modules=yes,vendor=no"
assert_eq "case1 calls" "$last_calls" "$cache_args|$unit_args|$integration_args"
assert_eq "case1 source node_modules" "$(cat "$repo/node_modules/pkg/marker.txt")" "orig"
if [ "$last_copy" = "$repo" ]; then
  fail "case1 ran in source repo instead of a copy"
fi

# 2. node_modules absent, normal checkout: install succeeds on attempt 1, 2, 3.
for attempt in 1 2 3; do
  repo=$(setup_repo "case2-$attempt")
  run_case "$repo" INSTALL_SUCCEED="$attempt"
  case "$attempt" in
    1) expected_install="install" ;;
    2) expected_install="install|sleep:10|install" ;;
    3) expected_install="install|sleep:10|install|sleep:30|install" ;;
  esac
  assert_eq "case2-$attempt exit" "$last_code" "0"
  assert_eq "case2-$attempt state" "$last_state" "node_modules=no,vendor=no"
  assert_eq "case2-$attempt calls" "$last_calls" "$expected_install|$cache_args|$unit_args|$integration_args"
done

# 3. node_modules absent, normal checkout: install fails all 3 attempts.
repo=$(setup_repo case3)
run_case "$repo" INSTALL_SUCCEED=0
if [ "$last_code" = "0" ]; then
  fail "case3 expected non-zero exit"
fi
assert_eq "case3 calls" "$last_calls" "install|sleep:10|install|sleep:30|install"

# 4. linked.txt exists, node_modules exists: copies vendor and node_modules, skips install and cache.
repo=$(setup_repo case4)
touch "$repo/linked.txt"
git -C "$repo" add linked.txt
mkdir -p "$repo/vendor/pkg" "$repo/node_modules/pkg"
echo "v" > "$repo/vendor/pkg/marker.txt"
echo "n" > "$repo/node_modules/pkg/marker.txt"
run_case "$repo"
assert_eq "case4 exit" "$last_code" "0"
assert_eq "case4 state" "$last_state" "node_modules=yes,vendor=yes"
assert_eq "case4 calls" "$last_calls" "$unit_args|$integration_args"

# 5. linked.txt exists, node_modules absent: copies vendor, runs linked.sh install once (no extra retry loop).
repo=$(setup_repo case5)
touch "$repo/linked.txt"
git -C "$repo" add linked.txt
mkdir -p "$repo/vendor/pkg"
echo "v" > "$repo/vendor/pkg/marker.txt"
run_case "$repo" LINKED_SUCCEED=0
if [ "$last_code" = "0" ]; then
  fail "case5 expected non-zero exit"
fi
assert_eq "case5 state" "$last_state" "node_modules=no,vendor=yes"
assert_eq "case5 calls" "$last_calls" "linked-install|sleep:10|linked-install|sleep:30|linked-install"

# 6. deno cache --frozen retries with 10s and 30s delays, succeeds on attempt 2/3, fails after all 3.
for attempt in 2 3; do
  repo=$(setup_repo "case6-$attempt")
  mkdir -p "$repo/node_modules/pkg"
  run_case "$repo" CACHE_SUCCEED="$attempt"
  case "$attempt" in
    2) expected_cache="$cache_args|sleep:10|$cache_args" ;;
    3) expected_cache="$cache_args|sleep:10|$cache_args|sleep:30|$cache_args" ;;
  esac
  assert_eq "case6-$attempt exit" "$last_code" "0"
  assert_eq "case6-$attempt calls" "$last_calls" "$expected_cache|$unit_args|$integration_args"
done
repo=$(setup_repo case6-fail)
mkdir -p "$repo/node_modules/pkg"
run_case "$repo" CACHE_SUCCEED=0
if [ "$last_code" = "0" ]; then
  fail "case6-fail expected non-zero exit"
fi
assert_eq "case6-fail calls" "$last_calls" "$cache_args|sleep:10|$cache_args|sleep:30|$cache_args"

# 7. SITE_LANGUAGES line missing/changed in preferences.ts.
repo=$(setup_repo case7 'export const OTHER = 1')
mkdir -p "$repo/node_modules/pkg"
run_case "$repo"
if [ "$last_code" = "0" ]; then
  fail "case7 expected non-zero exit"
fi
assert_contains "case7 err" "$last_err" "Update the SITE_LANGUAGES replacement"

# 8. Integration TAP output has != 3 ok N - blog: lines.
repo=$(setup_repo case8)
mkdir -p "$repo/node_modules/pkg"
run_case "$repo" TAP_OUTPUT=$'ok 1 - blog: one\nok 2 - blog: two'
if [ "$last_code" = "0" ]; then
  fail "case8 expected non-zero exit"
fi
assert_contains "case8 err" "$last_err" "Expected three blog language tests to pass"

echo "ok: blog-site-languages.test.sh"
