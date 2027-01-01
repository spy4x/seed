#!/usr/bin/env bash
# Backs the database up into a restic repository, and restores it from there. docs/backups.md.
#
#   backup             a backup now, then one every 24 hours, or an hour after a run that met a
#                      lock or a file store that was not ready (what the `backup` service runs)
#   backup once        one backup, then old snapshots are thinned out
#   backup restore <snapshot> [--keep-sign-ins]
#                      loads the snapshot with that id (`latest` for the newest) into the database
#                      PGDATABASE names, which must hold no tables, then ends every session and
#                      token in it (end-access.sql) unless told to keep them for a test restore;
#                      without an id it lists the snapshots and loads nothing
#   backup <command>   anything else runs as it is, with the repository set: `backup restic snapshots`
#
# It reads the database from libpq's variables (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE) and
# the repository from restic's (RESTIC_REPOSITORY, RESTIC_PASSWORD, and the keys of the repository's
# backend, such as AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY). No secret is passed as an argument.
# PROJECT names the project: every snapshot carries it as its host, and the clean-up, the snapshot
# list and `restore latest` look at this project's snapshots only, so two projects that share a
# repository by mistake do not delete or load each other's. VAPID_FILE, when set, names the web
# push keys (infra/configs/vapid.json), saved with the database in every run. FILES_DIR, when set,
# names the bundled file store's directory (Garage's, .volumes/garage, docs/files.md): its data and
# its metadata snapshots are required. Compose mounts it unconditionally, so there the files
# profile decides whether to save it. A run that fails once the dump has begun has its snapshots
# tagged `incomplete` and thinned apart from those of complete runs.
set -euo pipefail

# The dump's name inside every snapshot.
DUMP_NAME=db.dump
VAPID_NAME=vapid.json
# The last step of a restore, beside this script in the image too.
END_ACCESS=$(dirname "${BASH_SOURCE[0]}")/end-access.sql
# Touched after every complete run; the service's health check reads its age.
OK_FILE=${BACKUP_OK_FILE:-/tmp/backup-ok}
CHECK_FILE=${BACKUP_CHECK_FILE:-/tmp/backup-check}
INTERVAL_SECONDS=86400
# restic's exit code when the repository is locked by another restic process.
LOCKED=11
# A run that met a lock tries again after an hour: restic takes a lock of another host for stale 30
# minutes after its last refresh, so the next try can remove it.
RETRY_SECONDS=3600
FILES_NOT_READY=75
# The file store has no metadata snapshot at all, as on a new install. Quiet on the service's first run.
FILES_STARTING=76
# Garage writes db.sqlite in place via SQLite VACUUM INTO and keeps two hourly snapshots. Wait
# until a snapshot has not changed for two minutes before saving it.
SNAPSHOT_SETTLE_SECONDS=120
# libpq waits forever for a database that takes the connection and never answers; psql and pg_dump
# give up after this many seconds instead, so a stuck database fails the run rather than hangs it.
export PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-10}"

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }

# Stops with the name of every variable that is missing, never a value.
require_env() {
  local name missing=()
  for name in RESTIC_REPOSITORY RESTIC_PASSWORD PROJECT PGHOST PGUSER PGPASSWORD PGDATABASE; do
    [ -n "${!name:-}" ] || missing+=("$name")
  done
  if [ "${#missing[@]}" -gt 0 ]; then
    log "Not set: ${missing[*]}. RESTIC_REPOSITORY and RESTIC_PASSWORD come from" \
      "BACKUP_RESTIC_REPOSITORY and BACKUP_RESTIC_PASSWORD in the env file (docs/backups.md)."
    exit 1
  fi
}

# Says what a lock means and how it goes away, and passes restic's exit code on.
explain_lock() {
  local code=$?
  if [ "$code" = "$LOCKED" ]; then
    log "The repository is locked by another restic process. restic unlock removes a lock once its" \
      "process is gone, or 30 minutes after a lock of another host was last refreshed; each run" \
      "does that first (docs/backups.md, \"When the backup is unhealthy\")."
  fi
  return "$code"
}

# Marks the snapshots of a run that did not finish and thins out all marked ones, so hourly tries do
# not fill the repository. It cannot remove a snapshot of a complete run, which is never marked. A
# failure here only logs, so the run keeps its own exit code.
thin_incomplete() {
  { restic tag --host "$PROJECT" --tag "$1" --add incomplete &&
    restic forget --host "$PROJECT" --tag incomplete --group-by host,paths --keep-daily 7 \
      --keep-weekly 4 --keep-monthly 6 --prune; } ||
    log "Could not thin out the snapshots of incomplete runs; see restic's message above."
}

# One backup. Every step returns its failure, with restic's exit code, itself: the callers run this
# and save_run inside `if` or `||`, where `set -e` is off.
backup_once() {
  local code=0
  # restic answers 10 when no repository is at the address, and 11 when an exclusive lock, such as
  # one left by a killed clean-up, stops it reading. Anything else is not a missing repository.
  restic cat config >/dev/null || code=$?
  case "$code" in
    0 | "$LOCKED") ;;
    10)
      log "No repository answers at the address yet; creating one."
      restic init || return
      ;;
    *)
      log "The repository could not be read (restic exit code ${code}); see restic's message above."
      return "$code"
      ;;
  esac
  # A run killed half-way (a stop during the dump, a reboot, the out-of-memory killer) leaves its
  # lock behind, and every later clean-up would fail on it. This removes stale locks only: those
  # of a process that is gone on this host, and those of another host that nobody refreshed for
  # 30 minutes.
  restic unlock || explain_lock || return
  local run
  run=run-$(date +%s%N)
  save_run "$run" || {
    code=$?
    thin_incomplete "$run"
    return "$code"
  }
  # Grouped by the project and the file, so this project's database, its keys and every other
  # host's snapshots are thinned apart. Every snapshot of the last two days stays (a restart makes
  # an extra one), then one per day.
  restic forget --host "$PROJECT" --group-by host,paths --keep-within 2d --keep-daily 7 \
    --keep-weekly 4 --keep-monthly 6 --prune || explain_lock || return
  log "Backup done."
  record_success
  touch "$OK_FILE"
}

# Saves the database, the web push keys and the files, each snapshot tagged with the run's tag $1.
save_run() {
  # restic runs pg_dump itself and saves nothing when pg_dump fails, so a half dump never becomes a
  # snapshot. The dump is not compressed: restic compresses, and finds what did not change since
  # the last snapshot only in plain data.
  log "Dumping ${PGDATABASE}."
  restic backup --host "$PROJECT" --tag db --tag "$1" --stdin-filename "$DUMP_NAME" \
    --stdin-from-command -- \
    pg_dump --format=custom --compress=0 --no-password || explain_lock || return
  # Without the web push keys every stored push subscription is dead after a restore.
  if [ -n "${VAPID_FILE:-}" ]; then
    restic backup --host "$PROJECT" --tag vapid --tag "$1" --stdin-filename "$VAPID_NAME" --stdin \
      <"$VAPID_FILE" || explain_lock || return
  fi
  # The files: Garage's blocks, and the newest settled snapshot of its metadata it writes every
  # hour. The live metadata database changes under a copy, so it is left out; a restore takes the
  # saved snapshot.
  if [[ ${COMPOSE_PROFILES:-} =~ (^|,)[[:space:]]*(files|\*)[[:space:]]*(,|$) ]] ||
    [[ ! -v COMPOSE_PROFILES && -n ${FILES_DIR:-} ]]; then
    local absent=$FILES_NOT_READY
    # Nothing under meta/snapshots yet, and Garage may not even have made its data directory.
    if [[ -n ${FILES_DIR:-} && ! -L $FILES_DIR/data && ! -L $FILES_DIR/meta/snapshots &&
      -z $(ls -A "$FILES_DIR/meta/snapshots" 2>/dev/null) ]]; then
      absent=$FILES_STARTING
    fi
    if [[ -z ${FILES_DIR:-} || ! -d $FILES_DIR/data || -L $FILES_DIR/data ]]; then
      log "Garage data directory missing. Check the file store mount and permissions."
      return "$absent"
    fi
    local files_dir=${FILES_DIR%/}
    [[ -n $files_dir ]] || files_dir=/
    if [[ -L $files_dir/meta/snapshots ]]; then
      log "Garage needs a nonempty settled db.sqlite in a metadata snapshot." \
        "Allow an hour for the first snapshot, then check Garage's logs and permissions."
      return "$absent"
    fi
    local snapshots=("$files_dir"/meta/snapshots/*) chosen= chosen_db= stat_before=
    local now i dir db st chosen_name bad_id
    now=$(date +%s)
    for ((i = ${#snapshots[@]} - 1; i >= 0; i--)); do
      dir=${snapshots[i]}
      [[ -d $dir && ! -L $dir ]] || continue
      db=$dir/db.sqlite
      [[ -f $db && -s $db && ! -L $db ]] || continue
      st=$(stat -c '%Y:%s' "$db" 2>/dev/null) || continue
      if ((now - ${st%%:*} >= SNAPSHOT_SETTLE_SECONDS)); then
        chosen=$dir
        chosen_db=$db
        stat_before=$st
        break
      fi
    done
    if [[ -z $chosen ]]; then
      log "Garage needs a nonempty settled db.sqlite in a metadata snapshot." \
        "Allow an hour for the first snapshot, then check Garage's logs and permissions."
      return "$absent"
    fi
    chosen_name=${chosen##*/}
    log "Saving the file store."
    restic backup --host "$PROJECT" --tag files --tag "$1" \
      --exclude "$files_dir/meta/snapshots/*" \
      --exclude "!$files_dir/meta/snapshots/$chosen_name" \
      -- "$files_dir/data" "$files_dir/meta/snapshots" || explain_lock || return
    # Reject the copy if the chosen db.sqlite disappeared, turned into a link, shrunk, or changed
    # while restic read it. New snapshot folders created during the copy were excluded above.
    if [[ ! -f $chosen_db || ! -s $chosen_db || -L $chosen_db ||
      $(stat -c '%Y:%s' "$chosen_db" 2>/dev/null || true) != "$stat_before" ]]; then
      bad_id=$(restic snapshots --json --host "$PROJECT" --tag "files,$1" 2>/dev/null |
        grep -o '"short_id":"[0-9a-f]*' | head -n 1 | cut -d'"' -f4 || true)
      if [[ -n $bad_id ]]; then
        restic forget "$bad_id" >/dev/null ||
          log "Could not delete the rejected Garage snapshot ${bad_id}; see restic's message above."
      fi
      log "Garage metadata snapshot changed during the backup. Retry after rotation."
      return "$FILES_NOT_READY"
    fi
  fi
}

# Tells the operator area's System page (#429) when the last backup finished. Never fails the
# backup: a database without the table yet (its migration not run) only logs a line.
record_success() {
  if ! psql --no-psqlrc --no-password --quiet --set ON_ERROR_STOP=1 --command \
    "insert into backup_status (target, succeeded_at) values ('database', now())
     on conflict (target) do update set succeeded_at = excluded.succeeded_at" >/dev/null; then
    log "Could not record the backup's time for the System page; the backup itself is saved."
  fi
}

# The file's age schedules the next attempt across deploys. Its contents select the next
# twentieth of the packs. Retry the same part after a failure.
weekly_check() {
  local part=1 result=failed
  if [[ -f $CHECK_FILE ]]; then
    if (($(date +%s) - $(stat -c %Y "$CHECK_FILE") < 7 * INTERVAL_SECONDS)); then
      return
    fi
    read -r part < "$CHECK_FILE" || part=1
    [[ $part =~ ^([1-9]|1[0-9]|20)$ ]] || part=1
  fi
  if restic check --read-data-subset="$part/20"; then
    result=passed
    part=$((part % 20 + 1))
  fi
  if ! echo "$part" > "$CHECK_FILE"; then
    log "Could not save the weekly check schedule. Check backup-state permissions."
    result=failed
  fi
  log "Backup check ${result}."
}

schedule() {
  # Without a handler the first process of a container ignores SIGTERM and a stop waits to kill it.
  trap 'exit 0' TERM INT
  local code wait_seconds first_run=yes
  while true; do
    code=0
    wait_seconds=$INTERVAL_SECONDS
    backup_once || code=$?
    if [ "$code" = "$FILES_STARTING" ] && [ -n "$first_run" ]; then
      wait_seconds=$RETRY_SECONDS
      log "Waiting for Garage's first metadata snapshot. The next try is in an hour."
    elif [[ $code == "$LOCKED" || $code == "$FILES_NOT_READY" || $code == "$FILES_STARTING" ]]; then
      wait_seconds=$RETRY_SECONDS
      log "BACKUP FAILED. The next try is in an hour."
    elif [ "$code" != 0 ]; then
      log "BACKUP FAILED. The next try is in $((INTERVAL_SECONDS / 3600)) hours."
    else
      weekly_check
    fi
    first_run=
    sleep "$wait_seconds" &
    wait $!
  done
}

restore() {
  local snapshot="${1:-}" keep="${2:-}" tables found id saved
  if [ "$#" -gt 2 ] || [[ -n $keep && $keep != --keep-sign-ins ]]; then
    log "Usage: backup restore <id> [--keep-sign-ins]. Nothing was changed."
    exit 1
  fi
  # No default: the newest snapshot is not always the one to take. A replacement server saves its
  # own empty database as soon as it starts, and a backup made after the damage holds the damage.
  if [ -z "$snapshot" ]; then
    restic snapshots --compact --host "$PROJECT" --tag db || true
    log "Name the snapshot to restore, by its id from the list above (or \"latest\" for the newest):" \
      "backup restore <id>. Nothing was changed."
    exit 1
  fi
  # A restore over existing tables would mix two states, so it only goes into an empty database.
  tables=$(psql --no-psqlrc --no-password --tuples-only --no-align --set ON_ERROR_STOP=1 --command \
    "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p') and n.nspname <> 'information_schema' and n.nspname !~ '^pg_'")
  if [ "$tables" != 0 ]; then
    log "Database ${PGDATABASE} holds ${tables} tables. A restore needs an empty database: nothing" \
      "was changed (docs/restore.md)."
    exit 1
  fi
  # Said before anything is loaded, so the person sees which backup they are getting.
  # `latest` is this project's newest database snapshot; restic ignores the filters for an id.
  found=$(restic snapshots --json --host "$PROJECT" --tag db "$snapshot")
  id=$(grep -o '"short_id":"[0-9a-f]*' <<<"$found" | head -n 1 | cut -d'"' -f4 || true)
  saved=$(grep -o '"time":"[^"]*' <<<"$found" | head -n 1 | cut -d'"' -f4 || true)
  if [ -z "$id" ]; then
    log "No snapshot ${snapshot} in the repository. Nothing was changed."
    exit 1
  fi
  log "Restoring snapshot ${id}, saved at ${saved}, into ${PGDATABASE}."
  # One transaction: a restore that fails half-way leaves the database empty, not half filled.
  restic dump "$id" "/$DUMP_NAME" |
    pg_restore --no-owner --no-password --exit-on-error --single-transaction --dbname "$PGDATABASE"
  if [ -n "$keep" ]; then
    log "Kept every session and token of the backup. Do not start the app on this database."
  elif ! psql --no-psqlrc --no-password --quiet --file "$END_ACCESS"; then
    log "RESTORE NOT FINISHED. The data is back, but the sessions and tokens of the backup still work." \
      "Do not start the app. Fix the error above, then run this in the app's directory until it" \
      "succeeds: deno task compose exec -T db psql -X -d \"${PGDATABASE}\" < infra/backup/end-access.sql"
    exit 1
  fi
  log "Restore done."
}

case "${1:-schedule}" in
  schedule)
    require_env
    schedule
    ;;
  once)
    require_env
    backup_once
    ;;
  restore)
    require_env
    shift
    restore "$@"
    ;;
  *) exec "$@" ;;
esac
