#!/bin/sh
# Hand Board on macOS / Linux: double-click (or run ./handboard.sh). Needs python3.
cd "$(dirname "$0")" || exit 1
exec python3 launcher/serve.py "$@"
