#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="$SCRIPT_DIR/dist"
OUT_ZIP="$OUT_DIR/yt-foot-player-extension.zip"

mkdir -p "$OUT_DIR"
rm -f "$OUT_ZIP"

python3 - "$SCRIPT_DIR/extension" "$OUT_ZIP" <<'PY'
import os, sys, zipfile

src_dir, out_zip = sys.argv[1], sys.argv[2]
SKIP_DIRS = {"skills", ".git", "__pycache__", "node_modules"}
with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED) as zf:
    for root, dirs, files in os.walk(src_dir):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
        for name in sorted(files):
            if name in (".DS_Store", "Thumbs.db") or name.endswith(".log"):
                continue
            full = os.path.join(root, name)
            rel = os.path.relpath(full, src_dir)
            zf.write(full, os.path.join("yt-foot-player-extension", rel))

print(f"Built {out_zip}")
PY
