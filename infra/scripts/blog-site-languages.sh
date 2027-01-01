#!/usr/bin/env bash
# From the repo root: bash tests/integration/run-throwaway.sh bash infra/scripts/blog-site-languages.sh
set -euo pipefail

# Other CI jobs read the same checkout. Copy current sources so local edits are tested too.
copy=$(mktemp -d)
trap 'find "${copy:?}" -delete' EXIT
trap 'exit 130' INT TERM
git ls-files -z --cached --others --exclude-standard |
  tar --null -T - -cf - | tar -xf - -C "$copy"
if [ -f linked.txt ]; then cp -a vendor "$copy/"; fi
# Copy node_modules whole (not linked: other CI steps share the checkout's) so Deno does not
# download every npm package from scratch.
if [ -d node_modules ]; then cp -a node_modules "$copy/"; fi
cd "$copy"

preferences=libs/domain/identity/preferences.ts
declaration='export const SITE_LANGUAGES: readonly Language[] = [DEFAULT_LANGUAGE]'
sed -i "s/^export const SITE_LANGUAGES[: ].*/$declaration/" "$preferences"
grep -Fxq "$declaration" "$preferences" || {
  echo "Update the SITE_LANGUAGES replacement in infra/scripts/blog-site-languages.sh for $preferences" >&2
  exit 1
}

retry() {
  local delay
  for delay in 10 30; do
    if timeout 300 "$@"; then return 0; fi
    sleep "$delay"
  done
  timeout 300 "$@"
}

if [ ! -d node_modules ]; then
  if [ -f linked.txt ]; then
    # linked.sh already retries the install.
    sh infra/scripts/linked.sh install
  else
    retry deno install --frozen
  fi
fi
if [ ! -f linked.txt ]; then
  retry deno cache --frozen libs/domain/blog/+lib.test.ts tests/integration/blog.integration.test.ts
fi

deno task test libs/domain/blog/+lib.test.ts
# The German feed and live translations also check reads outside the default language.
deno task test:integration tests/integration/blog.integration.test.ts \
  --filter='/newer posts in|a post and its live translations/' --reporter=tap | tee results.tap
# A stale filter can match no tests and still exit successfully.
[ "$(grep -c '^ok [0-9] - blog:' results.tap)" = 3 ] || {
  echo "Expected three blog language tests to pass. Check the filter in infra/scripts/blog-site-languages.sh." >&2
  exit 1
}
