#!/bin/sh
# Rebuild the three dorado sizes (about 10 seconds each), the manifest and the proof sheet.
cd "$(dirname "$0")"
export PYTHONDONTWRITEBYTECODE=1
python3 dorado.py massive adult baby --even | grep -E "wrote|done"
python3 -I make_manifest.py
python3 -I make_sheet.py
