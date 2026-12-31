#!/usr/bin/env bash
# Daily backup of the database and the event files. Runs in the container campus-circle-backup.
#   backup daily            stay running: one good backup per day, also after the computer was asleep
#   backup now              make one now
#   backup status           when the last one succeeded, and the last error
#   backup test <name>      restore a backup into a throwaway database inside this container
#   backup unlock <file>    open an encrypted second copy; writes the folder to /backups
#   backup healthy          for Docker: fails when the last good backup is older than MAX_AGE_HOURS
# The real database is only ever read.
set -euo pipefail
umask 077 # personal data and password hashes: only this user may read them

# /copy is a folder only when CAMPUS_BACKUP_COPY_DIR is set (see docker-compose.yml)
DIR=/backups FILES=/files COPY=/copy
KEEP_DAYS="${KEEP_DAYS:-14}" KEEP_MONTHS="${KEEP_MONTHS:-6}" MAX_AGE_HOURS="${MAX_AGE_HOURS:-36}"
# Every tenant (campus_*), the shared tables (public) and the Supabase sign-in accounts (auth). Same list as db.py.
SCHEMAS=(-n 'campus_*' -n public -n auth)

say() { echo "$(date '+%F %T') $*"; }

# Restores a dump into a Postgres that lives only for this test, and prints what is in it.
# Always run as its own process ("$0" restore-test): inside "if" or "||", bash would ignore failing steps.
restore_test() {
  local dump="$1" expected="$2"
  PG="$(mktemp -d /tmp/test.XXXXXX)"
  trap 'su postgres -s /bin/sh -c "pg_ctl -s -m immediate -D $PG/data stop" >/dev/null 2>&1; rm -rf "$PG"' EXIT
  chown postgres "$PG"
  # Point every tool at the throwaway server; from here on nothing knows the real connection.
  unset PGPASSWORD PGSSLMODE PGPORT
  export PGHOST="$PG" PGUSER=postgres PGDATABASE=postgres
  su postgres -s /bin/sh -c "initdb -D $PG/data -A trust -E UTF8 >$PG/log 2>&1 && pg_ctl -s -w -D $PG/data -o \"-c listen_addresses='' -k $PG\" -l $PG/log start" || { cat "$PG/log"; exit 1; }
  # What Supabase has before any app data: roles named in access rules, and the extensions
  psql -qX -v ON_ERROR_STOP=1 <<'SQL'
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE supabase_auth_admin;
CREATE SCHEMA extensions; CREATE EXTENSION "uuid-ossp" SCHEMA extensions; CREATE EXTENSION pgcrypto SCHEMA extensions;
DROP SCHEMA public;
SQL
  pg_restore -d postgres --no-owner --no-privileges --exit-on-error "$dump"
  local ask=(psql -qXAt -v ON_ERROR_STOP=1 -c) schools accounts schema
  schools="$("${ask[@]}" 'SELECT schema_app FROM public.tenants ORDER BY 1')"
  accounts="$("${ask[@]}" 'SELECT count(*) FROM auth.users')"
  [ -n "$schools" ] && [ "$accounts" -gt 0 ] || { echo "The backup has no schools or no sign-in accounts"; exit 1; }
  echo "sign-in accounts: $accounts"
  for schema in $schools; do
    "${ask[@]}" "SELECT '$schema: ' || (SELECT count(*) FROM $schema.users) || ' members, '
      || (SELECT count(*) FROM $schema.students) || ' students, ' || (SELECT count(*) FROM $schema.events) || ' events'"
    "${ask[@]}" "SELECT storage_path FROM $schema.event_resources" >> "$expected"
  done
}

# Also its own process ("$0" check), for the same reason
check_backup() {
  local folder="$1" missing=0 path
  WORK="$(mktemp -d /tmp/check.XXXXXX)"
  trap 'rm -rf "$WORK"' EXIT
  : > "$WORK/expected"
  "$0" restore-test "$folder/database.dump" "$WORK/expected"
  tar -tzf "$folder/files.tar.gz" > "$WORK/listing"
  sed 's|^\./||' "$WORK/listing" > "$WORK/packed"
  while IFS= read -r path; do
    [ -z "$path" ] || grep -qxF -- "$path" "$WORK/packed" || missing=$((missing + 1))
  done < "$WORK/expected"
  echo "event files: $(awk 'NF && !/\/$/' "$WORK/packed" | wc -l) saved, $missing listed in the database but not on disk"
}

newest() { (cd "$DIR" && ls -d $NAME 2>/dev/null || true) | sort | tail -n 1; }

# Also its own process ("$0" copy). Does nothing when the newest backup is already in the second place.
second_copy() {
  local name out
  name="$(newest)" out="$COPY/$(newest).tar.enc"
  [ -n "$name" ] && [ ! -e "$out" ] || return 0
  [ -n "${BACKUP_PASSPHRASE:-}" ] || { echo "CAMPUS_BACKUP_PASSPHRASE is not set in .env"; exit 1; }
  # Encrypted, because the second place may be a cloud folder or a stick that gets lost
  tar -C "$DIR" -cf - "$name" | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE -out "$out.partial"
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$out.partial" | tar -tf - >/dev/null
  mv "$out.partial" "$out"
  say "Second copy written: $name.tar.enc"
}

# Names of backups to delete. Keeps the newest of each of the last KEEP_DAYS days that have one,
# and the first of each month for KEEP_MONTHS.
old_names() {
  sort -r | awk -v days="$KEEP_DAYS" -v months="$KEEP_MONTHS" '
    { name[NR] = $0; first[substr($0, 1, 7)] = NR }  # newest first, so the last one seen is the first of the month
    END {
      for (i = 1; i <= NR; i++) {
        day = substr(name[i], 1, 10); month = substr(name[i], 1, 7); keep = 0
        if (day != previous) { previous = day; if (++d <= days) keep = 1 }
        if (first[month] == i && ++m <= months) keep = 1
        if (!keep) print name[i]
      }
    }'
}
NAME='20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]_[0-9][0-9][0-9][0-9][0-9][0-9]'

clean_up() {
  # Only folders and files this script named itself; backups made by hand are never touched
  (cd "$DIR" && ls -d $NAME 2>/dev/null || true) | old_names | while read -r n; do rm -rf "${DIR:?}/$n"; done
  if [ -d "$COPY" ]; then
    (cd "$COPY" && ls $NAME.tar.enc 2>/dev/null || true) | sed 's/\.tar\.enc$//' | old_names | while read -r n; do rm -f "$COPY/$n.tar.enc"; done
  fi
}

# Also its own process ("$0" make)
make_backup() {
  local name partial="$DIR/.partial"
  name="$(date '+%F_%H%M%S')"
  rm -rf "$partial"
  mkdir -p "$partial"
  pg_dump -Fc --no-owner "${SCHEMAS[@]}" -f "$partial/database.dump"
  tar -C "$FILES" -czf "$partial/files.tar.gz" .
  "$0" check "$partial" > /tmp/report.txt || { cat /tmp/report.txt; echo "The backup could not be restored, so it was not kept"; exit 1; }
  { echo "Backup $name, restored and checked:"; cat /tmp/report.txt; } | tee "$partial/report.txt"
  mv "$partial" "$DIR/$name"
  date '+%s' > "$DIR/.last-success"
  clean_up
}

# Run a step, and keep its last lines when it fails
attempt() {
  local step="$1" log="/tmp/$1.log" rc=0
  "$0" "$step" > "$log" 2>&1 || rc=$?
  cat "$log"
  if [ $rc -eq 0 ]; then rm -f "$DIR/.error-$step"
  else { date '+%F %T'; tail -n 5 "$log"; } > "$DIR/.error-$step"; say "FAILED: $step"; fi
  return $rc
}

backup_now() {
  exec 9> /tmp/backup.lock
  flock -n 9 || { say "A backup is already running"; return 1; }
  local rc=0
  attempt make && say "Backup done" || rc=1
  copy_now || rc=1
  flock -u 9
  return $rc
}
copy_now() { if [ -d "$COPY" ]; then attempt copy; else rm -f "$DIR/.error-copy"; fi; }

last_success() { cat "$DIR/.last-success" 2>/dev/null || echo 0; }

errors() { local f; for f in make copy; do [ ! -s "$DIR/.error-$f" ] || { echo "Last try failed ($f):"; cat "$DIR/.error-$f"; }; done; }

case "${1:-daily}" in
  make) make_backup ;;
  copy) second_copy ;;
  check) check_backup "$2" ;;
  restore-test) restore_test "$2" "$3" ;;
  old-names) old_names ;;
  now) backup_now ;;
  daily)
    say "Daily backup is on. Keeps $KEEP_DAYS days and $KEEP_MONTHS months."
    trap 'exit 0' TERM INT
    while true; do
      # By date, not by a timer: a computer that slept through the night catches up when it wakes.
      # A failed backup is tried again after half an hour, and so is a second copy.
      if [ "$(date -d "@$(last_success)" '+%F')" != "$(date '+%F')" ]; then backup_now || true; else copy_now || true; fi
      sleep 1800 & wait $!
    done ;;
  healthy)
    errors
    age=$(( ($(date '+%s') - $(last_success)) / 3600 ))
    [ "$age" -lt "$MAX_AGE_HOURS" ] || { echo "No good backup for $age hours"; exit 1; } ;;
  status)
    if [ "$(last_success)" = 0 ]; then echo "No backup yet"; else echo "Last good backup: $(date -d "@$(last_success)" '+%F %T')"; fi
    echo "Kept: $(cd "$DIR" && ls -d $NAME 2>/dev/null | wc -l)"
    if [ -d "$COPY" ]; then echo "Second place: $(find "$COPY" -maxdepth 1 -name '*.tar.enc' | wc -l) encrypted copies"; else echo "Second place: not set up"; fi
    [ -z "$(newest)" ] || cat "$DIR/$(newest)/report.txt"
    errors ;;
  test) "$0" check "$DIR/$(basename "$2")" && echo "This backup can be restored" ;;
  unlock) openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$COPY/$(basename "$2")" | tar -C "$DIR" -xf - && echo "Unlocked into the backup folder" ;;
  *) sed -n '2,9p' "$0"; exit 1 ;;
esac
