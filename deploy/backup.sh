#!/bin/sh
# Daily pg_dump of the legacy database at 02:00 server time; keeps 14 days.
#   backup.sh        loop forever (the compose "backup" service)
#   backup.sh once   take one backup now and exit
set -eu

OUT=/backups
KEEP_DAYS=14

run_backup() {
  stamp=$(date +%Y%m%d-%H%M%S)
  file="$OUT/legacy-$stamp.dump"
  echo "$(date '+%F %T') backup: starting $file"
  if pg_dump -Fc -f "$file.partial" && mv "$file.partial" "$file"; then
    find "$OUT" -name 'legacy-*.dump' -mtime +"$KEEP_DAYS" -print -delete | sed 's/^/pruned: /'
    echo "$(date '+%F %T') backup: ok ($(wc -c < "$file") bytes)"
  else
    rm -f "$file.partial"
    echo "$(date '+%F %T') backup: FAILED" >&2
    return 1
  fi
}

if [ "${1:-}" = "once" ]; then
  run_backup
  exit $?
fi

while true; do
  now=$(date +%s)
  next=$(date -d "$(date +%F) 02:00:00" +%s)
  [ "$next" -le "$now" ] && next=$((next + 86400))
  echo "$(date '+%F %T') backup: next run in $((next - now))s"
  sleep $((next - now))
  run_backup || true
done
