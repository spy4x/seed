#!/bin/sh
# Exercise the real retry loop without downloading packages or waiting.
set -eu
scratch=$(mktemp -d)
trap 'find "${scratch:?}" -delete' EXIT
export log="$scratch/log"
cat > "$scratch/deno" <<'FAKE'
#!/bin/sh
for action do
  case $action in --allow-net=*) net=$action ;; esac
done
host=codeload.github.com
[ "$action" != merge ] || host=api.github.com
[ "$net" = "--allow-net=$host" ] || { echo "$action got $net" >&2; exit 99; }
echo "$action" >> "$log"
attempt=$(grep -cx "$action" "$log")
[ "$attempt" != "${invalid:-}" ] || exit 65
[ -z "${timed_out:-}" ] || exit 124
[ "$attempt" = "$succeed" ] || exit "$((40 + attempt))"
FAKE
cat > "$scratch/sleep" <<'FAKE'
#!/bin/sh
echo "$1" >> "$log"
FAKE
chmod +x "$scratch/deno" "$scratch/sleep"
export PATH="$scratch:$PATH"

# Check both the order of calls and which attempt supplied the exit status.
check() {
  export succeed="$1"
  expected=$2
  calls=$3
  shift 3
  : > "$log"
  code=0
  "$@" || code=$?
  actual=$(paste -sd, "$log")
  if [ "$code" != "$expected" ] || [ "$actual" != "$calls" ]; then
    echo "$* returned $code ($actual), expected $expected ($calls)" >&2
    exit 1
  fi
}

for action in fetch install; do
  attempts="$action,10,$action,30,$action"
  check 3 0 "$attempts" sh infra/scripts/linked.sh "$action"
  check 0 43 "$attempts" sh infra/scripts/linked.sh "$action"
  check 2 0 "$action,10,$action" sh infra/scripts/linked.sh "$action"
  check 1 0 "$action" sh infra/scripts/linked.sh "$action"
  timed_out=1 check 0 124 "$attempts" sh infra/scripts/linked.sh "$action"
  invalid=1 check 0 65 "$action" sh infra/scripts/linked.sh "$action"
  invalid=2 check 0 65 "$action,10,$action" sh infra/scripts/linked.sh "$action"
done
for action in release merge link unlink; do
  check 0 41 "$action" sh infra/scripts/linked.sh "$action"
done

# The runtime job copies the checkout and must not retry the three attempts again.
mkdir -p "$scratch/repo/infra/scripts"
cp infra/scripts/linked.sh "$scratch/repo/infra/scripts/"
smoke=$PWD/tests/runtimes/smoke.sh
cd "$scratch/repo"
git init -q
touch linked.txt
check 0 43 install,10,install,30,install bash "$smoke"
