#!/bin/sh
# Match withServerLock in deploy-lock.ts, including a step left by a lost SSH session.
# Exec keeps both locks in the upgrade process through signal handling and recovery.
set -eu
app=$(pwd -P)
exec 9>>"$app.deploy.lock"
exec 8>>"$app.step.lock"
if ! flock -n 9 || ! flock -n 8; then
  echo "Cannot lock this app. Wait for deployments and upgrades to finish, check flock and retry." >&2
  exit 1
fi
if ! [ . -ef "$app" ]; then
  echo "The app directory changed. Return to PATH_ON_SERVER and retry." >&2
  exit 1
fi
exec "$@"
