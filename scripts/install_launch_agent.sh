#!/usr/bin/env bash
set -euo pipefail

LABEL="com.dmalson.beam"
PLIST_PATH="${HOME}/Library/LaunchAgents/${LABEL}.plist"
PROJECT_DIR="/Users/dmalson/.gemini/antigravity/scratch/brave-airplay-bridge"
if [[ -x "/Applications/Beam.app/Contents/MacOS/Beam" ]]; then
  APP_BIN="/Applications/Beam.app/Contents/MacOS/Beam"
else
  APP_BIN="${PROJECT_DIR}/build/Beam.app/Contents/MacOS/Beam"
fi
LOG_DIR="${HOME}/Library/Logs/beam"
UID_NUM="$(id -u)"

if [[ "${1:-}" == "--uninstall" ]]; then
  echo "Unloading ${LABEL}..."
  launchctl bootout "gui/${UID_NUM}" "${PLIST_PATH}" 2>/dev/null || true
  if [[ -f "${PLIST_PATH}" ]]; then
    mv "${PLIST_PATH}" "${PLIST_PATH}.disabled"
    echo "Moved plist to ${PLIST_PATH}.disabled"
  else
    echo "No plist found at ${PLIST_PATH}"
  fi
  exit 0
fi

if [[ ! -x "${APP_BIN}" ]]; then
  echo "Error: ${APP_BIN} not found. Install Beam.app to /Applications or run ./scripts/build.sh first." >&2
  exit 1
fi

mkdir -p "${HOME}/Library/LaunchAgents" "${LOG_DIR}"

cat > "${PLIST_PATH}" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${APP_BIN}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:${HOME}/.local/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${LOG_DIR}/beam.out.log</string>
  <key>StandardErrorPath</key>
  <string>${LOG_DIR}/beam.err.log</string>
</dict>
</plist>
EOF

echo "Wrote ${PLIST_PATH}"
launchctl bootout "gui/${UID_NUM}" "${PLIST_PATH}" 2>/dev/null || true
launchctl bootstrap "gui/${UID_NUM}" "${PLIST_PATH}"
echo "Loaded ${LABEL}. Logs: ${LOG_DIR}/beam.out.log and ${LOG_DIR}/beam.err.log"
