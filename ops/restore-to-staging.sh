#!/bin/bash
# Monthly restore test: put a backup into STAGING and time it. Never run on the live server.
# Usage: restore-to-staging.sh base-YYYY-MM-DD.tar.gz [recovery target time, e.g. "2026-12-18 14:05:00+05"]
set -euo pipefail
[ "$(hostname)" != "${LIVE_HOSTNAME:-enersi-live}" ] || { echo "refusing to run on the live server"; exit 1; }
start=$(date +%s)
docker compose stop app db
vol=$(docker volume inspect -f '{{.Mountpoint}}' "$(basename "$PWD")_pgdata")
sudo rm -rf "$vol"/* && sudo tar -xzf "$1" -C "$vol"
sudo touch "$vol/recovery.signal"
echo "restore_command = 'cp /wal/%f %p'" | sudo tee -a "$vol/postgresql.auto.conf" >/dev/null
[ -n "${2:-}" ] && echo "recovery_target_time = '$2'" | sudo tee -a "$vol/postgresql.auto.conf" >/dev/null
docker compose up -d db app
until docker compose exec -T db pg_isready -U enersi_owner -d enersi; do sleep 2; done
echo "restore took $(( $(date +%s) - start )) s — write this down in ops/restore-log.md"
