#!/usr/bin/env bash
# Proves a backup can be restored: backs a database up with backup.sh, restores it into an empty
# one and compares what is there. It also kills a run half-way and runs the next one, saves the web
# push keys, and keeps two projects that share one repository apart.
#
# It needs `psql`, `pg_dump`, `pg_restore` and `restic` on PATH and a Postgres server where PGUSER
# may create databases (PGHOST, PGUSER, PGPASSWORD). `deno task test:backup` gives it both: the
# backup image and a throwaway server (test-local.sh). CI runs it in the Postgres image against
# its `postgres` service (.woodpecker/ci.yml, `backup-restore`). The repository is a directory
# that is removed at the end, and so are the databases it creates.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
BACKUP=${BACKUP_CMD:-$here/backup.sh}
SCHEMA=${SCHEMA_FILE:-$here/../../libs/server/db/schema.sql}
# Beside the script, in the checkout as in the image.
END_ACCESS=$(dirname "$(command -v "$BACKUP")")/end-access.sql
: "${PGHOST:?PGHOST is not set}" "${PGUSER:?PGUSER is not set}" "${PGPASSWORD:?PGPASSWORD is not set}"
for tool in psql pg_dump pg_restore pg_isready restic; do
  command -v "$tool" >/dev/null || { echo "FAILED: $tool is not on PATH"; exit 1; }
done
[ -r "$SCHEMA" ] || { echo "FAILED: cannot read the schema at $SCHEMA"; exit 1; }

suffix="$(date +%s)_$$"
SOURCE="backup_test_source_$suffix"
RESTORED="backup_test_restored_$suffix"
OCCUPIED="backup_test_occupied_$suffix"
NEW_SERVER="backup_test_new_server_$suffix"
REPLACED="backup_test_replaced_$suffix"
BROKEN="backup_test_broken_$suffix"
OTHER="backup_test_other_$suffix"
SHARED="backup_test_shared_$suffix"
KEPT="backup_test_kept_$suffix"
OLDER="backup_test_older_$suffix"
LOCKER="backup_test_locker_$suffix"
work=$(mktemp -d)
cleanup() {
  # The session that holds a table lock for the kill case below, if it still runs.
  psql --no-psqlrc --quiet --dbname postgres --command "select pg_terminate_backend(pid)
    from pg_stat_activity where application_name = '$LOCKER'" >/dev/null 2>&1 || true
  for database in "$SOURCE" "$RESTORED" "$OCCUPIED" "$NEW_SERVER" "$REPLACED" "$BROKEN" "$OTHER" \
    "$SHARED" "$KEPT" "$OLDER"; do
    dropdb --if-exists --force --maintenance-db=postgres "$database" >/dev/null 2>&1 || true
  done
  find "$work" -delete
}
trap cleanup EXIT
# A directory here, not a real repository; the password protects nothing.
export RESTIC_REPOSITORY="$work/repository" RESTIC_PASSWORD=test-only
# This project's name, the health file and a stand-in for the web push keys: no real key.
export PROJECT=backup-test-a BACKUP_OK_FILE="$work/backup-ok" VAPID_FILE="$work/vapid.json"
printf '{"publicKey":"test-only","privateKey":"test-only"}\n' >"$VAPID_FILE"
# A stand-in for Garage's directory: one block, one metadata snapshot, and the live database.
export FILES_DIR="$work/files"
mkdir -p "$FILES_DIR/data/ab" "$FILES_DIR/meta/snapshots/2026-10-23T00:00:00Z"
printf 'block' >"$FILES_DIR/data/ab/block"
printf 'snapshot' >"$FILES_DIR/meta/snapshots/2026-10-23T00:00:00Z/db.sqlite"
touch -d '10 minutes ago' "$FILES_DIR/meta/snapshots/2026-10-23T00:00:00Z/db.sqlite"
printf 'live' >"$FILES_DIR/meta/db.sqlite"
OTHER_PROJECT=backup-test-b

sql() { psql --no-psqlrc --quiet --tuples-only --no-align --set ON_ERROR_STOP=1 --dbname "$1" --command "$2"; }
tables() { sql "$1" "select count(*) from pg_tables where schemaname = 'public'"; }
notes() { sql "$1" "select string_agg(id || '=' || note, ',' order by id) from backup_probe"; }
# The titles notes search finds for each query, in its order: the app's query
# (libs/server/notes/note-search.ts) for the one member, user 1, through the GIN index alone.
SEARCHES=("turtl:*" "żółw:*" "caf:* & brûlée:*" "hauptstraße:*" "missing:*")
search() {
  local query found=()
  for query in "${SEARCHES[@]}"; do
    found+=("$query=$(sql "$1" "set enable_seqscan = off;
      select coalesce(string_agg(title, '|' order by rank desc, updated_at desc, id), '')
      from (select notes.title, notes.updated_at, notes.id,
          ts_rank(notes.search_vector, search.query) as rank
        from to_tsquery('simple', '$query') as search(query)
        join group_members on group_members.user_id = 1
        join users on users.id = group_members.user_id and users.deleted_at is null
        join groups on groups.id = group_members.group_id and groups.deleted_at is null
        join notes on notes.group_id = group_members.group_id and notes.deleted_at is null
        where notes.search_vector @@ search.query) as matched")")
  done
  local IFS=';'
  echo "${found[*]}"
}
# How many rows of each kind still let someone in.
access() {
  sql "$1" "select concat_ws(' ',
    'sessions=' || (select count(*) from auth_sessions where status = 1),
    'view-as=' || (select count(*) from view_as_sessions),
    'api=' || (select count(*) from api_tokens where revoked_at is null),
    'upload=' || (select count(*) from blog_upload_tokens where revoked_at is null),
    'operator=' || (select count(*) from operator_tokens where revoked_at is null),
    'oauth=' || (select count(*) from mcp_oauth),
    'challenges=' || (select count(*) from auth_challenges),
    'resets=' || (select count(*) from password_reset_requests),
    'sign-in=' || (select count(*) from sign_in_code_requests),
    'email-changes=' || (select count(*) from email_changes),
    'email-codes=' || (select count(*) from email_code_requests),
    'sign-ups=' || (select count(*) from sign_up_requests),
    'sign-up-codes=' || (select count(*) from sign_up_code_requests),
    'switches=' || (select count(*) from guest_switches),
    'invitations=' || (select count(*) from group_invitations
      where revoked_at is null and declined_at is null),
    'push=' || (select count(*) from user_push_tokens where endpoint <> ''))"
}
# Access and audit marks a second run must leave alone.
marks() {
  sql "$1" "select concat_ws(' ', (select string_agg(id || ':' || status, ',' order by id) from auth_sessions),
    (select string_agg(id || ':' || revoked_at, ',' order by id) from api_tokens),
    (select string_agg(id || ':' || revoked_at, ',' order by id) from group_invitations),
    (select string_agg(id || ':' || deleted_at, ',' order by id) from user_push_tokens),
    (select count(*) from auth_audits))"
}
# The id and the time of this project's newest database snapshot.
newest() {
  restic snapshots --json --host "$PROJECT" --tag db latest | grep -o "\"$1\":\"[^\"]*" |
    head -n 1 | cut -d'"' -f4
}
# How many database snapshots a project has.
count() { restic snapshots --json --host "$1" --tag db | grep -o '"short_id"' | wc -l; }
check() {
  if [ "$2" = "$3" ]; then echo "ok: $1"; else
    echo "FAILED: $1"
    echo "  expected: $2"
    echo "  found:    $3"
    exit 1
  fi
}
# Runs `backup once` against a database and appends its output to $work/backup.log so the test can
# prove no run logged a `backup_status` error (#1607), while still printing the output.
run_backup() {
  local db=$1 project=${2:-$PROJECT} rc=0 out="$work/last-backup.log"
  PROJECT=$project PGDATABASE=$db "$BACKUP" once >"$out" 2>&1 || rc=$?
  cat "$out"
  cat "$out" >>"$work/backup.log"
  return "$rc"
}

# Over TCP: while a new server sets itself up it answers on its socket only (docs/handoff.md).
for attempt in $(seq 1 60); do
  pg_isready --quiet --dbname=postgres && break
  [ "$attempt" != 60 ] || { echo "FAILED: no Postgres at $PGHOST after 60 s"; exit 1; }
  sleep 1
done

# The product's own schema, and rows to find again: a quote and a letter outside ASCII included.
createdb --maintenance-db=postgres "$SOURCE"
psql --no-psqlrc --quiet --set ON_ERROR_STOP=1 --dbname "$SOURCE" --file "$SCHEMA" >/dev/null
sql "$SOURCE" "create table backup_probe (id integer primary key, note text not null);
  insert into backup_probe values (1, 'first'), (2, 'it''s'), (3, 'żółw')"
# Notes to search for, with the least the schema needs around them: one person in one group. The
# dump leaves the generated search_vector out, so the restore computes it again and rebuilds its
# index; a server version or locale that splits words differently would find other notes.
sql "$SOURCE" "insert into auth_users default values;
  insert into users (id) values (1);
  insert into groups (id, name, owner_user_id)
    values ('0190f000-0000-7000-8000-000000000001', 'Garden', 1);
  insert into group_members (group_id, user_id, role)
    values ('0190f000-0000-7000-8000-000000000001', 1, 1);
  insert into notes (id, group_id, title, body, change_sequence, updated_at) values
    ('0190f000-0000-7000-8000-000000000011', '0190f000-0000-7000-8000-000000000001',
      'Turtle', 'The turtle eats lettuce. żółw is Polish for turtle.', 1, '2026-01-01'),
    ('0190f000-0000-7000-8000-000000000012', '0190f000-0000-7000-8000-000000000001',
      'Turtles in the garden', 'A café on Hauptstraße serves crème brûlée.', 2, '2026-01-02'),
    ('0190f000-0000-7000-8000-000000000013', '0190f000-0000-7000-8000-000000000001',
      'Kawiarnia', 'café, crème brûlée, żółwie ciasteczka', 3, '2026-01-03'),
    ('0190f000-0000-7000-8000-000000000014', '0190f000-0000-7000-8000-000000000001',
      'Deleted turtle', 'turtle on hauptstraße', 4, '2026-01-04')"
sql "$SOURCE" "update notes set deleted_at = now() where title = 'Deleted turtle'"
sql "$SOURCE" "update groups set next_change_sequence = 451;
  insert into groups (id, name, owner_user_id, deleted_at, next_change_sequence) values
    (uuidv7(), 'Empty', 1, null, 1),
    (uuidv7(), 'Deleted', 1, now(), 8000000000000000)"
searched=$(search "$SOURCE")
# One live row of every kind of access end-access.sql ends, beside rows it must leave alone: a
# session that had expired, an invitation that was declined and a used refresh token's marker.
sql "$SOURCE" "insert into auth_users default values;
  insert into users (id) values (2);
  insert into auth_keys (user_id, method, subject) values (1, 'password', 'a'), (2, 'password', 'b');
  insert into auth_sessions (user_id, key_id, token_hash, status, second_factor, expires_at) values
    (1, 1, 'signed-in', 1, 1, now() + interval '30 days'),
    (1, 1, 'viewed', 1, 1, now() + interval '30 days'),
    (1, 1, 'expired', 2, 1, now() - interval '30 days');
  insert into view_as_sessions (session_id, user_id, operator_id) values (2, 1, 2);
  insert into api_tokens (id, user_id, group_id, name, token_hash, access) values (uuidv7(), 1,
    '0190f000-0000-7000-8000-000000000001', 'Script', repeat('a', 64), 2);
  insert into api_tokens (id, user_id, group_id, name, oauth_client_id, oauth_loopback, access,
    expires_at) values (uuidv7(), 1, '0190f000-0000-7000-8000-000000000001', 'Assistant',
    'client', false, 1, now() + interval '30 days');
  insert into blog_upload_tokens (id, name, token_hash, created_by, expires_at)
    values (uuidv7(), 'Upload', repeat('b', 64), 2, now() + interval '30 days');
  insert into operator_tokens (id, name, token_hash, created_by, role, access, expires_at)
    values (uuidv7(), 'Agent', repeat('c', 64), 2, 4, 2, now() + interval '30 days');
  insert into mcp_oauth (kind, key, payload, expires_at)
    select kind, 'k', '{}', 1 from unnest(array['pending', 'approval', 'code', 'access', 'refresh',
      'grant', 'revoked', 'attempt']) as kind;
  insert into auth_challenges (purpose, subject, secret_hash, expires_at)
    values ('app.sign-in-code', 's', 'h', now() + interval '1 hour');
  insert into password_reset_requests (id, email, expires_at)
    values (uuidv7(), 'a@example.com', now() + interval '1 hour');
  insert into sign_in_code_requests (id, email, expires_at)
    values (uuidv7(), 'a@example.com', now() + interval '1 hour');
  insert into email_changes (user_id, email) values (1, 'a@example.com');
  insert into email_code_requests (id, user_id, email) values (uuidv7(), 1, 'a@example.com');
  insert into sign_up_requests (id, email, secret, expires_at) values
    ('0190f000-0000-7000-8000-000000000021', 'a@example.com', 'h', now() + interval '1 hour');
  insert into sign_up_code_requests (id, sign_up_id)
    values (uuidv7(), '0190f000-0000-7000-8000-000000000021');
  insert into guest_switches (guest_user_id, target_user_id, target_key_id, method, needs_password,
    expires_at) values (2, 1, 1, 'password', false, now() + interval '1 hour');
  insert into group_invitations (id, group_id, token_hash, role, created_by_user_id, expires_at,
    declined_at) values
    (uuidv7(), '0190f000-0000-7000-8000-000000000001', repeat('d', 64), 3, 1,
      now() + interval '7 days', null),
    (uuidv7(), '0190f000-0000-7000-8000-000000000001', repeat('e', 64), 3, 1,
      now() + interval '7 days', now());
  insert into user_push_tokens (user_id, device_id, endpoint, auth, p256dh, session_id)
    values (1, 'd', 'https://push.example.com/1', 'a', 'p', 1)"
live_access="sessions=2 view-as=1 api=2 upload=1 operator=1 oauth=8 challenges=1 resets=1 sign-in=1 email-changes=1 email-codes=1 sign-ups=1 sign-up-codes=1 switches=1 invitations=1 push=1"
run_backup "$SOURCE"
check "a backup records its success in backup_status" \
  "1" "$(sql "$SOURCE" "select count(*) from backup_status where target = 'database'")"
first_snapshot=$(newest short_id)
first_time=$(newest time)

# A later backup holds a change the first one does not.
sql "$SOURCE" "insert into backup_probe values (4, 'later')"
run_backup "$SOURCE"

createdb --maintenance-db=postgres "$RESTORED"
PGDATABASE=$RESTORED "$BACKUP" restore latest >"$work/restore.log"
cat "$work/restore.log"
check "a restore into an empty database brings back every table" "$(tables "$SOURCE")" "$(tables "$RESTORED")"
check "a restore into an empty database brings back the rows of the latest backup" \
  "1=first,2=it's,3=żółw,4=later" "$(notes "$RESTORED")"
check "notes search finds the notes it should before the backup, and no deleted one" \
  "turtl:*=Turtle|Turtles in the garden;żółw:*=Kawiarnia|Turtle;caf:* & brûlée:*=Kawiarnia|Turtles in the garden;hauptstraße:*=Turtles in the garden;missing:*=" \
  "$searched"
check "after a restore, notes search finds the same notes in the same order" \
  "$searched" "$(search "$RESTORED")"
check "the backup holds one live row of every kind of access" "$live_access" "$(access "$SOURCE")"
check "after a restore, no session, token, code, request, invitation or push address of the backup works" \
  "sessions=0 view-as=0 api=0 upload=0 operator=0 oauth=2 challenges=0 resets=0 sign-in=0 email-changes=0 email-codes=0 sign-ups=0 sign-up-codes=0 switches=0 invitations=0 push=0" \
  "$(access "$RESTORED")"
check "what had ended before the backup is left as it was, and the view-as session's end is audited" \
  "1:3,2:3,3:2 1 declined, 1 view-as end" \
  "$(sql "$RESTORED" "select string_agg(id || ':' || status, ',' order by id) from auth_sessions") $(
    sql "$RESTORED" "select count(*) from group_invitations where declined_at is not null and revoked_at is null"
  ) declined, $(sql "$RESTORED" "select count(*) from auth_audits where event_type = 50") view-as end"
check "a restore prints how many of each kind it ended" \
  "View-as sessions=1 Sessions=1 API tokens and connected apps=2 Blog upload tokens=1 Operator tokens=1 Records of connected apps=6 Codes=1 Password resets=1 Sign-ins by code=1 Email changes=1 Email codes=1 Sign-up codes=1 Sign-ups=1 Guest switches=1 Open invitations=1 Push subscriptions=1" \
  "$(sed -n 's/^ *\([A-Z][^|]*[^ |]\) *| *\([0-9][0-9]*\)$/\1=\2/p' "$work/restore.log" | paste -sd' ')"
# https://github.com/spy4x/seed/issues/2650: a device saw 500 before the group went back to 450.
check "the next change reaches a device at 500 and no group goes backwards" 3 \
  "$(sql "$RESTORED" "select count(*) from groups where next_change_sequence between 502 and 9007199254740991
    and (name <> 'Deleted' or next_change_sequence > 8000000000000000)")"
check "every old cursor requires a full read, even after writes catch up" 3 \
  "$(sql "$RESTORED" "select count(*) from groups where changes_oldest_sequence = next_change_sequence - 1")"
position=$(sql "$RESTORED" "select changes_oldest_sequence from groups where name = 'Garden'")
marked=$(marks "$RESTORED")
psql --no-psqlrc --quiet --dbname "$RESTORED" --file "$END_ACCESS" >/dev/null
check "running the last step again leaves access and audits alone" "$marked" "$(marks "$RESTORED")"
check "a second run keeps the full read boundary and the next write ahead of old cursors" 3 \
  "$(sql "$RESTORED" "select count(*) from groups where changes_oldest_sequence >= $position
    and changes_oldest_sequence = next_change_sequence - 1")"

createdb --maintenance-db=postgres "$KEPT"
if PGDATABASE=$KEPT "$BACKUP" restore latest --keep-signins; then refused="not refused"; else refused=refused; fi
check "a restore with an option it does not know is refused and loads nothing" \
  "refused, 0 tables" "$refused, $(tables "$KEPT") tables"
PGDATABASE=$KEPT "$BACKUP" restore latest --keep-sign-ins
check "a restore with --keep-sign-ins keeps every kind of access" "$live_access" "$(access "$KEPT")"
check "inspection keeps the original sync position" "451|0" \
  "$(sql "$KEPT" "select next_change_sequence, changes_oldest_sequence from groups where name = 'Garden'")"
psql --no-psqlrc --quiet --dbname "$KEPT" --file "$END_ACCESS" >/dev/null
check "restoring the same snapshot again invalidates the first restore's cursor" t \
  "$(sql "$KEPT" "select changes_oldest_sequence > $position from groups where name = 'Garden'")"

# The schema of an older backup: some tables came later, and an API token had no revoked_at. The
# app's migrations bring it up to date when it starts, after the restore.
createdb --maintenance-db=postgres "$OLDER"
PGDATABASE=$OLDER "$BACKUP" restore latest --keep-sign-ins
sql "$OLDER" "drop table view_as_sessions, operator_tokens, mcp_oauth;
  drop function keep_view_as_expiry, end_view_as_of_session cascade;
  alter table api_tokens drop column revoked_at;
  alter table groups drop column changes_oldest_sequence"
run_backup "$OLDER" "$OLDER"
older_snapshot=$(PROJECT=$OLDER newest short_id)
dropdb --force --maintenance-db=postgres "$OLDER"
createdb --maintenance-db=postgres "$OLDER"
if PGDATABASE=$OLDER "$BACKUP" restore "$older_snapshot"; then restored=restored; else restored="not restored"; fi
check "a backup from before some tables and columns existed restores, and its access ends" \
  "restored, 0 sessions, 0 tokens" \
  "$restored, $(sql "$OLDER" "select count(*) from auth_sessions where status = 1") sessions, $(
    sql "$OLDER" "select count(*) from api_tokens") tokens"

sql "$OLDER" "alter table groups rename to former_groups"
psql --no-psqlrc --quiet --dbname "$OLDER" --file "$END_ACCESS" >/dev/null

# A database the last step cannot finish on: push subscriptions come last, so everything before
# them has to roll back.
sql "$OLDER" "update auth_sessions set status = 1 where id = 1;
  alter table former_groups rename to groups;
  alter table groups add column changes_oldest_sequence bigint default 0;
  alter table user_push_tokens drop column deleted_at cascade"
run_backup "$OLDER" "$OLDER"
older_snapshot=$(PROJECT=$OLDER newest short_id)
dropdb --force --maintenance-db=postgres "$OLDER"
createdb --maintenance-db=postgres "$OLDER"
if said=$(PGDATABASE=$OLDER "$BACKUP" restore "$older_snapshot"); then failed="not failed"; else failed=failed; fi
check "a restore whose last step fails says so, ends nothing half-way and names the command to run" \
  "failed, 1 session, psql -X -d \"$OLDER\" < infra/backup/end-access.sql, 0 done" \
  "$failed, $(sql "$OLDER" "select count(*) from auth_sessions where status = 1") session, $(
    grep -o 'psql -X .*end-access.sql' <<<"$said" || true), $(grep -c 'Restore done' <<<"$said" || true) done"

check "a failed restore rolls the sync position back too" "451|0" \
  "$(sql "$OLDER" "select next_change_sequence, changes_oldest_sequence from groups where name = 'Garden'")"

# One table the backup does not hold: nothing in the dump collides with it, so only the restore's
# own check can stop this one.
createdb --maintenance-db=postgres "$OCCUPIED"
sql "$OCCUPIED" "create table kept_data (id integer)"
if PGDATABASE=$OCCUPIED "$BACKUP" restore latest; then refused="not refused"; else refused=refused; fi
check "a restore into a database that holds a table is refused and adds nothing" \
  "refused, 1 table" "$refused, $(tables "$OCCUPIED") table"

# A replacement server: its first deploy creates the tables and the backup container saves them,
# empty, before anyone restores. The newest snapshot is now that one.
createdb --maintenance-db=postgres "$NEW_SERVER"
psql --no-psqlrc --quiet --set ON_ERROR_STOP=1 --dbname "$NEW_SERVER" --file "$SCHEMA" >/dev/null
run_backup "$NEW_SERVER"
createdb --maintenance-db=postgres "$REPLACED"
if PGDATABASE=$REPLACED "$BACKUP" restore; then refused="not refused"; else refused=refused; fi
check "a restore that names no snapshot is refused and loads nothing" \
  "refused, 0 tables" "$refused, $(tables "$REPLACED") tables"
# What docs/restore.md says to do there: choose a snapshot from before the failure and name it.
said=$(PGDATABASE=$REPLACED "$BACKUP" restore "$first_snapshot")
check "after later backups, one of an empty database among them, a restore by id brings back that snapshot's rows" \
  "1=first,2=it's,3=żółw" "$(notes "$REPLACED")"
check "a restore says which snapshot it loads, by id and time" \
  "snapshot $first_snapshot, saved at $first_time," \
  "$(grep -o "snapshot $first_snapshot, saved at [^ ]*" <<<"$said" || true)"

# A dump that breaks off in the middle of its rows. The rows are many, so that half of the file is
# past the list of tables at its start and the restore has created tables when it meets the end.
sql "$SOURCE" "create table backup_bulk as select n, repeat('x', 100) as filler from generate_series(1, 20000) n"
pg_dump --format=custom --compress=0 --no-password --dbname "$SOURCE" >"$work/whole.dump"
head -c $(($(stat -c %s "$work/whole.dump") / 2)) "$work/whole.dump" |
  restic backup --quiet --host "$PROJECT" --stdin --stdin-filename db.dump --tag db
createdb --maintenance-db=postgres "$BROKEN"
if PGDATABASE=$BROKEN "$BACKUP" restore "$(newest short_id)"; then failed="not failed"; else failed=failed; fi
check "a restore whose dump breaks off half-way fails and leaves the database empty" \
  "failed, 0 tables" "$failed, $(tables "$BROKEN") tables"

# The file store's blocks and metadata snapshots are saved; its live database is not.
files_dump() { restic dump --host "$PROJECT" --tag files latest "$FILES_DIR/$1" 2>/dev/null || echo missing; }
check "a backup saves the file store's blocks and metadata snapshots, not its live database" \
  "block snapshot missing" \
  "$(files_dump data/ab/block) $(files_dump meta/snapshots/2026-10-23T00:00:00Z/db.sqlite) $(files_dump meta/db.sqlite)"

# The web push keys are saved with the database, and come back as they were.
check "a backup saves the web push keys, and they come back unchanged" \
  "$(cat "$VAPID_FILE")" "$(restic dump --host "$PROJECT" --tag vapid latest /vapid.json)"

# A run killed half-way. Another session holds a lock on a table, so pg_dump waits inside
# `restic backup`, which holds its own lock on the repository; then the whole run is killed, the
# way a stop past its grace period, a reboot or the out-of-memory killer ends it.
PGAPPNAME=$LOCKER psql --no-psqlrc --quiet --dbname "$SOURCE" --command \
  "begin; lock table backup_probe in access exclusive mode; select pg_sleep(120)" >/dev/null 2>&1 &
for attempt in $(seq 1 30); do
  [ "$(sql "$SOURCE" "select count(*) from pg_locks l join pg_stat_activity a using (pid)
    where a.application_name = '$LOCKER' and l.mode = 'AccessExclusiveLock' and l.granted")" = 0 ] ||
    break
  [ "$attempt" != 30 ] || { echo "FAILED: the table lock was not taken in 30 s"; exit 1; }
  sleep 1
done
PGDATABASE=$SOURCE setsid "$BACKUP" once >"$work/killed.log" 2>&1 &
killed=$!
for attempt in $(seq 1 30); do
  [ -z "$(ls -A "$RESTIC_REPOSITORY/locks")" ] || break
  [ "$attempt" != 30 ] || { echo "FAILED: the run took no lock in 30 s"; cat "$work/killed.log"; exit 1; }
  sleep 1
done
kill -KILL -- "-$killed"
wait "$killed" || true
sql postgres "select pg_terminate_backend(pid) from pg_stat_activity where application_name = '$LOCKER'" >/dev/null
check "the killed run leaves its lock in the repository" "1" "$(ls -A "$RESTIC_REPOSITORY/locks" | wc -l)"
rm -f "$BACKUP_OK_FILE"
before=$(count "$PROJECT")
if run_backup "$SOURCE"; then completed=completed; else completed=failed; fi
check "after a run killed half-way, the next run completes and touches the health file" \
  "completed, health file touched, $((before + 1)) snapshots" \
  "$completed, health file $([ -e "$BACKUP_OK_FILE" ] && echo touched || echo "not touched"), $(count "$PROJECT") snapshots"

# Two projects in one repository by mistake. The other one has a daily snapshot from ten days long
# ago; one clean-up for both would thin those out with this project's.
for day in 01 02 03 04 05 06 07 08 09 10; do
  echo "old" | restic backup --quiet --host "$OTHER_PROJECT" --tag db --stdin \
    --stdin-filename db.dump --time "2025-01-$day 12:00:00"
done
run_backup "$SOURCE"
check "this project's clean-up leaves another project's snapshots in the same repository alone" \
  "10" "$(count "$OTHER_PROJECT")"
# The other project then saves the newest snapshot in the repository.
createdb --maintenance-db=postgres "$OTHER"
psql --no-psqlrc --quiet --set ON_ERROR_STOP=1 --dbname "$OTHER" --file "$SCHEMA" >/dev/null
sql "$OTHER" "create table backup_probe (id integer primary key, note text not null);
  insert into backup_probe values (1, 'other project')"
run_backup "$OTHER" "$OTHER_PROJECT"
check "no backup run logs a missing backup_status table (#1607)" \
  "0" "$(grep -Ec 'backup_status|Could not record' "$work/backup.log" || true)"
check "the other project's backup records its success in backup_status" \
  "1" "$(sql "$OTHER" "select count(*) from backup_status where target = 'database'")"
createdb --maintenance-db=postgres "$SHARED"
PGDATABASE=$SHARED "$BACKUP" restore latest
check "with another project's newer snapshot in the repository, restore latest loads this project's" \
  "$(notes "$SOURCE")" "$(notes "$SHARED")"

# The file store stays without a snapshot: each hourly try saves a database that is marked
# `incomplete`, and only marked snapshots are thinned. Ten older ones stand in for earlier days.
run_backup "$SOURCE"
run_tag=$(restic snapshots --json --host "$PROJECT" --tag db latest | grep -o 'run-[0-9]*' | head -n 1)
before=$(count "$PROJECT")
for day in 01 02 03 04 05 06 07 08 09 10; do
  echo "old" | restic backup --quiet --host "$PROJECT" --tag db --tag incomplete --stdin \
    --stdin-filename db.dump --time "2025-01-$day 12:00:00"
done
mv "$FILES_DIR/meta/snapshots" "$work/snapshots"
failed=0
for attempt in 1 2 3 4; do
  run_backup "$SOURCE" || failed=$((failed + 1))
done
added=$(($(count "$PROJECT") - before))
# 14 without the clean-up; 8 with it (7 daily, and the oldest), or 9 when the tries span midnight.
check "hourly tries with an incomplete store fail and keep the database snapshots bounded" \
  "4 failed, bounded" \
  "$failed failed, $([ "$added" -le 9 ] && echo bounded || echo "$added snapshots added")"
check "they keep the database, web push keys and files of the last complete backup" \
  "3" "$(restic snapshots --json --host "$PROJECT" --tag "$run_tag" | grep -o '"short_id"' | wc -l)"
mv "$work/snapshots" "$FILES_DIR/meta/snapshots"
if run_backup "$SOURCE"; then completed=completed; else completed=failed; fi
check "once the store has a snapshot again, the next run completes" completed "$completed"

# A newer snapshot still being written is left out; the settled one is saved.
mkdir -p "$FILES_DIR/meta/snapshots/2026-10-23T01:00:00Z"
printf 'half-written' >"$FILES_DIR/meta/snapshots/2026-10-23T01:00:00Z/db.sqlite"
if run_backup "$SOURCE"; then completed=completed; else completed=failed; fi
check "a fresh newer snapshot is skipped while the settled one is saved" \
  "completed snapshot missing" \
  "$completed $(files_dump meta/snapshots/2026-10-23T00:00:00Z/db.sqlite) $(files_dump meta/snapshots/2026-10-23T01:00:00Z/db.sqlite)"
rm -rf "$FILES_DIR/meta/snapshots/2026-10-23T01:00:00Z"

# Wrapper around the real restic binary for rotation-during-copy and modified-during-copy cases.
REAL_RESTIC=$(command -v restic)
export REAL_RESTIC
mkdir -p "$work/bin"
cat >"$work/bin/restic" <<'EOF'
#!/usr/bin/env bash
if [ "${RESTIC_WRAP_ACTIVE:-}" = 1 ]; then
  exec "$REAL_RESTIC" "$@"
fi
export RESTIC_WRAP_ACTIVE=1
if [[ "$*" == *"--tag files "* ]]; then
  if [ "${RESTIC_WRAP_ACTION:-}" = rotate ]; then
    mkdir -p "$FILES_DIR/meta/snapshots/2026-10-23T02:00:00Z"
    printf 'rotated' >"$FILES_DIR/meta/snapshots/2026-10-23T02:00:00Z/db.sqlite"
  elif [ "${RESTIC_WRAP_ACTION:-}" = modify ]; then
    printf 'changed' >>"$FILES_DIR/meta/snapshots/2026-10-23T00:00:00Z/db.sqlite"
  fi
fi
exec "$REAL_RESTIC" "$@"
EOF
chmod +x "$work/bin/restic"

# Rotation during the copy succeeds and saves only the settled snapshot, not the new folder.
if PATH="$work/bin:$PATH" RESTIC_WRAP_ACTION=rotate run_backup "$SOURCE"; then completed=completed; else completed=failed; fi
check "rotation during copy succeeds and excludes the newly created snapshot" \
  "completed snapshot missing" \
  "$completed $(files_dump meta/snapshots/2026-10-23T00:00:00Z/db.sqlite) $(files_dump meta/snapshots/2026-10-23T02:00:00Z/db.sqlite)"
rm -rf "$FILES_DIR/meta/snapshots/2026-10-23T02:00:00Z"

# Modification of the chosen snapshot during the copy fails and deletes the rejected files snapshot.
files_before=$(restic snapshots --json --host "$PROJECT" --tag files | grep -o '"short_id"' | wc -l)
if PATH="$work/bin:$PATH" RESTIC_WRAP_ACTION=modify run_backup "$SOURCE"; then completed=completed; else completed=failed; fi
files_after=$(restic snapshots --json --host "$PROJECT" --tag files | grep -o '"short_id"' | wc -l)
check "a copy whose chosen snapshot changed fails and removes its files snapshot" \
  "failed $files_before" \
  "$completed $files_after"

echo "Backup and restore: all checks passed."
