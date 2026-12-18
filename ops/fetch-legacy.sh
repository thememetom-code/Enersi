#!/bin/bash
# Take a read-only copy of the old app's storage.json from its server.
# Needs a dedicated SSH key whose authorized_keys entry on the old server only allows reading that file, e.g.:
#   command="cat /path/to/storage.json",no-pty,no-port-forwarding,no-agent-forwarding <key>
# Never writes anything on the old server.
set -euo pipefail
: "${LEGACY_SSH:?user@old-server}" "${LEGACY_KEY:?path to the SSH key}"
out="${1:-/srv/enersi/incoming/storage.json}"
tmp="$out.part"
ssh -i "$LEGACY_KEY" -o BatchMode=yes -o StrictHostKeyChecking=yes "$LEGACY_SSH" > "$tmp"
python3 -c 'import json,sys; json.load(open(sys.argv[1]))' "$tmp"   # refuse a half-written copy
mv "$tmp" "$out"
