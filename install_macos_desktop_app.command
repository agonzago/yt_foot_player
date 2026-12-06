#!/usr/bin/env bash
set -euo pipefail

# Creates a double-clickable "YT Foot Player.app" icon on your macOS Desktop.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_PATH="$HOME/Desktop/YT Foot Player.app"
CONTENTS_DIR="$APP_PATH/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"

mkdir -p "$MACOS_DIR" "$RESOURCES_DIR"

cat > "$MACOS_DIR/yt-foot-player" <<EOF
#!/usr/bin/env bash
exec bash "$SCRIPT_DIR/start.sh" 8765 --background
EOF
chmod +x "$MACOS_DIR/yt-foot-player"

ICON_KEY=""
if [ -f "$SCRIPT_DIR/icon.png" ] && command -v sips >/dev/null 2>&1 && command -v iconutil >/dev/null 2>&1; then
  ICONSET_DIR="$(mktemp -d)/AppIcon.iconset"
  mkdir -p "$ICONSET_DIR"
  for size in 16 32 128 256 512; do
    sips -z "$size" "$size" "$SCRIPT_DIR/icon.png" --out "$ICONSET_DIR/icon_${size}x${size}.png" >/dev/null 2>&1 || true
    size2=$((size * 2))
    if [ "$size2" -le 1024 ]; then
      sips -z "$size2" "$size2" "$SCRIPT_DIR/icon.png" --out "$ICONSET_DIR/icon_${size}x${size}@2x.png" >/dev/null 2>&1 || true
    fi
  done
  if iconutil -c icns "$ICONSET_DIR" -o "$RESOURCES_DIR/AppIcon.icns" >/dev/null 2>&1; then
    ICON_KEY="<key>CFBundleIconFile</key><string>AppIcon</string>"
  fi
fi

cat > "$CONTENTS_DIR/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>YT Foot Player</string>
  <key>CFBundleDisplayName</key>
  <string>YT Foot Player</string>
  <key>CFBundleIdentifier</key>
  <string>local.yt-foot-player</string>
  <key>CFBundleVersion</key>
  <string>1.0</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleExecutable</key>
  <string>yt-foot-player</string>
  ${ICON_KEY}
</dict>
</plist>
EOF

echo "Created macOS Desktop app: $APP_PATH"
