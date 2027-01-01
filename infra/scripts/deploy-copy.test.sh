#!/usr/bin/env bash
# Runs the real deploy.ts twice with real rsync and flock into a server folder on this machine. The
# second version's files have the size and the modification time of the first's (#2957).
# Needs deno, git, rsync and flock. `ssh` and `docker` are fakes, so no server and no image is
# touched.
set -euo pipefail
root=$PWD
dir=$(mktemp -d)
trap 'find "${dir:?}" -delete' EXIT
fail() {
  echo "deploy-copy: $1" >&2
  exit 1
}

for tool in deno git rsync flock; do
  command -v "$tool" >/dev/null || fail "install $tool to run this test"
done

repo=$dir/repo server=$dir/server
mkdir -p "$dir/bin" "$dir/home" "$repo/apps" "$repo/infra/deploy" "$repo/infra/envs" \
  "$server/app/infra/configs" "$server/app/.volumes"

# Drops everything up to the host (rsync passes the user as `-l deploy`), then runs the command in
# the server's home directory.
cat > "$dir/bin/ssh" <<'SSH'
#!/bin/sh
while [ "${1%home.example.net}" = "$1" ]; do shift; done
shift
cd "$FAKE_SERVER" && HOME=$PWD exec sh -c "$*"
SSH
printf '#!/bin/sh\n' > "$dir/bin/docker"
chmod +x "$dir/bin/ssh" "$dir/bin/docker"

cp infra/deploy/include.txt infra/deploy/exclude.txt "$repo/infra/deploy/"
echo '{}' > "$repo/deno.jsonc"
echo "infra/envs/.env.prod" > "$repo/.gitignore"
echo "ENV=dev" > "$repo/infra/envs/.env.example"
echo old > "$repo/apps/removed"
echo keys > "$server/app/infra/configs/vapid.json"
echo data > "$server/app/.volumes/data"
git -C "$repo" init -q

# The deploys run with a home of their own, so they are told where Deno's cache is.
deno_dir=$(deno info --json | sed -n 's/^ *"denoDir": "\(.*\)",$/\1/p')
[ -n "$deno_dir" ] || fail "deno info names no cache folder"

# `DENO_ON_SERVER=true` runs `true task compose …` in place of the container tasks.
deploy() {
  echo "$1" > "$repo/apps/version"
  chmod 755 "$repo/apps/version"
  cat > "$repo/infra/envs/.env.prod" <<ENV
ENV=prod
SSH_TO_SERVER=deploy@home.example.net
PATH_ON_SERVER=~/app
DENO_ON_SERVER=true
PROXY_HTTPS_HOST_PORT=443
PROXY_HTTP_HOST_PORT=80
SETTING=$1
ENV
  chmod 644 "$repo/infra/envs/.env.prod"
  # One modification time for both versions, on the server's settings too, so an rsync that compares
  # size and time sees no change.
  local file
  for file in "$repo/apps/version" "$repo/infra/envs/.env.prod" \
    "$server/app.next/infra/envs/.env" "$server/app/infra/envs/.env"; do
    [ ! -e "$file" ] || touch -d @1700000000 "$file"
  done
  git -C "$repo" add -A
  git -C "$repo" -c user.name=t -c user.email=t@example.com commit -qm "version $1"
  (cd "$repo" && PATH="$dir/bin:$PATH" HOME="$dir/home" DENO_DIR="$deno_dir" FAKE_SERVER="$server" \
    deno run --no-prompt --frozen --node-modules-dir=none -R -W="$dir/home" --allow-env=HOME --allow-run=git,rsync,ssh \
    --config="$root/deno.jsonc" "$root/infra/scripts/deploy.ts") > "$dir/log" 2>&1 || {
    cat "$dir/log" >&2
    fail "deploy $1 failed"
  }
}

deploy 1
git -C "$repo" rm -q apps/removed
deploy 2

for copy in app.next app; do
  got=$(cat "$server/$copy/apps/version")
  [ "$got" = 2 ] || fail "$copy/apps/version holds version $got after deploying version 2"
  grep -qx SETTING=2 "$server/$copy/infra/envs/.env" ||
    fail "$copy/infra/envs/.env holds the first deploy's settings after the second"
  mode=$(stat -c %a "$server/$copy/infra/envs/.env")
  [ "$mode" = 600 ] || fail "$copy/infra/envs/.env has mode $mode, not 600"
  mode=$(stat -c %a "$server/$copy/apps/version")
  [ "$mode" = 755 ] || fail "$copy/apps/version has mode $mode, not 755"
  [ ! -e "$server/$copy/apps/removed" ] || fail "$copy/apps/removed is still there"
done
[ "$(cat "$server/app/infra/configs/vapid.json" "$server/app/.volumes/data")" = $'keys\ndata' ] ||
  fail "the deploy changed the web push keys or .volumes"
echo "deploy-copy: ok"
