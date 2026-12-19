#!/bin/bash
# Nightly full backup plus the WAL archive (continuous), copied to a different server.
# Point-in-time restore to any minute of the last 7 days; 30 daily and 12 monthly copies kept off-server.
set -euo pipefail
: "${BACKUP_REMOTE:?rsync target on the backup server, e.g. backup@host:/srv/enersi-backups}"
day=$(TZ=Asia/Tashkent date +%F)

docker compose exec -T db pg_basebackup -U enersi_owner -D - -Ft -z -X fetch > /srv/enersi-v2/backups/base-$day.tar.gz
rsync -a /srv/enersi-v2/backups/base-$day.tar.gz "$BACKUP_REMOTE/daily/"
rsync -a --remove-source-files /srv/enersi-v2/wal/ "$BACKUP_REMOTE/wal/"
if [ "$(TZ=Asia/Tashkent date +%d)" = "01" ]; then rsync -a /srv/enersi-v2/backups/base-$day.tar.gz "$BACKUP_REMOTE/monthly/"; fi
# Local copies: keep 2 days. Retention on the backup server: see ops/README.md (prune-remote.sh runs there).
find /srv/enersi-v2/backups -name 'base-*.tar.gz' -mtime +2 -delete
echo "backup $day done"
