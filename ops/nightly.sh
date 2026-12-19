#!/bin/bash
# 02:00 Tashkent: copy the old app's data, then load and check it.
# A failed load alerts from inside the import; a failed copy alerts here. Either way the app keeps last night's copy.
set -uo pipefail
cd /srv/enersi-v2
if ! ./fetch-legacy.sh /srv/enersi-v2/imports/incoming.json; then
  if [ -n "${ALERT_TELEGRAM_BOT_TOKEN:-}" ]; then
    curl -fsS -X POST "https://api.telegram.org/bot${ALERT_TELEGRAM_BOT_TOKEN}/sendMessage" \
      -d chat_id="${ALERT_TELEGRAM_CHAT_ID}" -d text="ENERSI: эски иловадан нусха олиб бўлмади, кечаги нусха қолди" >/dev/null || true
  fi
  exit 1
fi
docker compose --profile jobs run --rm import /data/imports/incoming.json
