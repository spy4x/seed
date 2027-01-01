#!/usr/bin/env bash
# Allow a release tag to skip pending translations only with one valid skip-translations line.
set -euo pipefail

tag=${CI_COMMIT_TAG:?}
sha=${CI_COMMIT_SHA:?}

git fetch --no-tags origin "refs/tags/$tag"
[[ $(git rev-parse 'FETCH_HEAD^{commit}') == "$sha" ]]

skip_reason=
skip_count=0
if [[ $(git cat-file -t FETCH_HEAD) == tag ]]; then
  body=$(git cat-file tag FETCH_HEAD | sed '1,/^$/d')
  while IFS= read -r line || [[ -n $line ]]; do
    if [[ $line =~ ^skip-translations: ]]; then
      skip_count=$((skip_count + 1))
      if (( skip_count > 1 )); then
        echo "Multiple skip-translations lines found in tag $tag." >&2
        exit 1
      fi
      if [[ ! $line =~ ^skip-translations:\ (.*)$ ]]; then
        echo "Invalid skip-translations line in tag $tag; expected 'skip-translations: <reason>'." >&2
        exit 1
      fi
      reason=${BASH_REMATCH[1]}
      if [[ -z ${reason//[[:space:]]/} || $reason =~ [[:cntrl:]] ]]; then
        echo "Invalid skip-translations reason in tag $tag; provide a single-line reason." >&2
        exit 1
      fi
      skip_reason=$reason
    fi
  done <<< "$body"
fi

if [[ -n $skip_reason ]]; then
  echo "Skipping pending translation gate for $tag: $skip_reason"
  deno task i18n:pending
  exit 0
fi

deno task i18n:pending --strict
