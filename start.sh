#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8765}"
NO_OPEN="${NO_OPEN:-0}"
BACKGROUND="${BACKGROUND:-0}"

for arg in "$@"; do
  case "$arg" in
    --no-open)
      NO_OPEN=1
      ;;
    --background|-b)
      BACKGROUND=1
      ;;
    --help|-h)
      echo "Usage: ./start.sh [PORT] [--no-open] [--background]"
      echo "  PORT         Local port to bind (default: 8765; also configurable via PORT env var)"
      echo "  --no-open    Start server without automatically opening a browser tab"
      echo "  --background Detach the HTTP server in the background and return immediately"
      exit 0
      ;;
    *[!0-9]*)
      echo "Error: Unknown argument '$arg'. Run './start.sh --help' for usage." >&2
      exit 1
      ;;
    *)
      PORT="$arg"
      ;;
  esac
done

if ! command -v python3 >/dev/null 2>&1; then
  echo "Error: python3 is required to run yt_foot_player." >&2
  echo "On macOS, install Xcode Command Line Tools (xcode-select --install) or Python 3." >&2
  exit 1
fi

URL="http://${HOST}:${PORT}/"

open_browser() {
  if [ "$NO_OPEN" = "1" ]; then
    return 0
  fi
  if command -v open >/dev/null 2>&1; then
    open "$URL" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1 && { [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; }; then
    python3 - "$URL" <<'PY' >/dev/null 2>&1 || true
import subprocess, sys
subprocess.Popen(
    ["xdg-open", sys.argv[1]],
    stdin=subprocess.DEVNULL,
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
    start_new_session=True,
)
PY
  fi
}

wait_for_server() {
  python3 - "$HOST" "$PORT" <<'PY'
import socket, sys, time

host = sys.argv[1]
port = int(sys.argv[2])
deadline = time.time() + 5.0
while time.time() < deadline:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(0.2)
    try:
        if s.connect_ex((host, port)) == 0:
            sys.exit(0)
    finally:
        s.close()
    time.sleep(0.1)
sys.exit(1)
PY
}

# Check whether HOST:PORT is already in use
PORT_STATUS="$(python3 - "$HOST" "$PORT" <<'PY'
import socket, sys, urllib.request

host = sys.argv[1]
port = int(sys.argv[2])

s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.settimeout(0.5)
try:
    result = s.connect_ex((host, port))
finally:
    s.close()

if result != 0:
    print("FREE")
    sys.exit(0)

try:
    with urllib.request.urlopen(f"http://{host}:{port}/", timeout=1.0) as resp:
        body = resp.read(4096).decode("utf-8", errors="ignore")
        if "yt_foot_player" in body or "YT Foot Player" in body:
            print("ALREADY_RUNNING")
            sys.exit(0)
except Exception:
    pass

print("CONFLICT")
PY
)"

if [ "$PORT_STATUS" = "ALREADY_RUNNING" ]; then
  echo "YT Foot Player is already running at ${URL}"
  open_browser
  exit 0
elif [ "$PORT_STATUS" = "CONFLICT" ]; then
  echo "Error: Port ${PORT} on ${HOST} is already in use by another process." >&2
  echo "Try another port, e.g.:  PORT=8766 ./start.sh" >&2
  exit 1
fi

if [ "$BACKGROUND" = "1" ]; then
  LOG_FILE="/tmp/yt_foot_player_${PORT}.log"
  python3 - "$SCRIPT_DIR" "$HOST" "$PORT" "$LOG_FILE" <<'PY'
import subprocess, sys
script_dir, host, port, log_file = sys.argv[1:5]
with open(log_file, "ab") as log:
    subprocess.Popen(
        [sys.executable, "-m", "http.server", port, "--bind", host],
        cwd=script_dir,
        stdin=subprocess.DEVNULL,
        stdout=log,
        stderr=log,
        start_new_session=True,
    )
PY
  wait_for_server
  open_browser
  echo "YT Foot Player started in background at ${URL} (log: ${LOG_FILE})"
  exit 0
fi

echo "=========================================="
echo "  YT Foot Player — Local Practice Server"
echo "=========================================="
echo "  URL:  ${URL}"
echo "  Dir:  ${SCRIPT_DIR}"
echo "  Note: Use Chrome, Brave, Edge, or Arc for Web MIDI."
echo "        Safari works in Keyboard / Bluetooth HID mode."
echo "  Press Ctrl+C to stop."
echo "=========================================="

SERVER_PID=""
cleanup() {
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" >/dev/null 2>&1; then
    kill "$SERVER_PID" >/dev/null 2>&1 || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup INT TERM EXIT

(
  cd "$SCRIPT_DIR"
  exec python3 -m http.server "$PORT" --bind "$HOST"
) &
SERVER_PID=$!

wait_for_server || true
open_browser
wait "$SERVER_PID"
