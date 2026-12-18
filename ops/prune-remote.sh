#!/bin/bash
# Runs ON THE BACKUP SERVER: 30 daily, 12 monthly, WAL for the last 8 days.
set -euo pipefail
root="${1:-/srv/enersi-backups}"
ls -1t "$root"/daily/base-*.tar.gz | tail -n +31 | xargs -r rm --
ls -1t "$root"/monthly/base-*.tar.gz | tail -n +13 | xargs -r rm --
find "$root/wal" -type f -mtime +8 -delete
