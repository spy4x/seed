#!/usr/bin/env bash
# Shared helper for local test scripts that need Podman or Docker.
# Source this file, then call `resolve_container_provider`.

# Prints the container tool to run: `$CONTAINER_PROVIDER` when set, otherwise `podman` if on
# PATH, otherwise `docker` if on PATH. Fails with a message on stderr when none is found.
resolve_container_provider() {
  if [ -n "${CONTAINER_PROVIDER:-}" ]; then
    if ! command -v "$CONTAINER_PROVIDER" >/dev/null 2>&1; then
      echo "CONTAINER_PROVIDER=\"$CONTAINER_PROVIDER\" was not found on PATH or is not executable" >&2
      return 1
    fi
    printf '%s\n' "$CONTAINER_PROVIDER"
    return 0
  fi
  if command -v podman >/dev/null 2>&1; then
    printf 'podman\n'
    return 0
  fi
  if command -v docker >/dev/null 2>&1; then
    printf 'docker\n'
    return 0
  fi
  echo "need podman or docker on PATH, or set CONTAINER_PROVIDER" >&2
  return 1
}
