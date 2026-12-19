#!/bin/bash
# Take a read-only copy of the old app's storage.json from its server.
# Needs a dedicated SSH key whose authorized_keys entry on the old server only allows reading that file, e.g.:
#   command="cat /path/to/storage.json",no-pty,no-port-forwarding,no-agent-forwarding <key>
# Never writes anything on the old server.
#
# Same server as the old app: set LEGACY_FILE to storage.json's path and it is only read (cat), never opened for writing.
set -euo pipefail
out="${1:-/srv/enersi-v2/incoming/storage.json}"
tmp="$out.part"
if [ -n "${LEGACY_FILE:-}" ]; then
  cat -- "$LEGACY_FILE" > "$tmp"
else
  : "${LEGACY_SSH:?user@old-server, or LEGACY_FILE}" "${LEGACY_KEY:?path to the SSH key}"
  ssh -i "$LEGACY_KEY" -o BatchMode=yes -o StrictHostKeyChecking=yes "$LEGACY_SSH" > "$tmp"
fi
python3 -c 'import json,sys; json.load(open(sys.argv[1]))' "$tmp"   # refuse a half-written copy
mv "$tmp" "$out"
