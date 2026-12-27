#!/usr/bin/env bash
# Dev build: Release compile + Apple Development signing into build/Beam.app.
set -euo pipefail
cd "$(dirname "$0")/.."

APP_NAME="Beam"
source scripts/package-lib.sh

SIGN_ID="${SIGN_ID:-Apple Development: David Malson (X9YGKFQZ7X)}"
MODCACHE="$PWD/.scratch/swift-modcache"
mkdir -p "$MODCACHE"

swift build -c release --product "$APP_NAME" \
  -Xswiftc -module-cache-path -Xswiftc "$MODCACHE" \
  -Xcc -fmodules-cache-path="$MODCACHE"
BIN_DIR="$(swift build -c release --product "$APP_NAME" --show-bin-path)"

APP="build/$APP_NAME.app"
assemble_app "$APP" "$BIN_DIR"
sign_app "$SIGN_ID" "$APP" --timestamp=none
echo "Built and signed $APP"
