#!/usr/bin/env bash
# Shared helpers for assembling and signing Beam.app with embedded Sparkle.framework.
# Sourced by scripts/build.sh (dev) and scripts/package.sh (release).
# Caller must set APP_NAME and cwd = repo root.

assemble_app() {
  local APP="$1" BIN_DIR="$2"
  local BINARY="$BIN_DIR/$APP_NAME"
  local FW="$BIN_DIR/Sparkle.framework"
  [ -f "$BINARY" ] || { echo "build product not found at $BINARY (run swift build -c release)" >&2; exit 1; }
  [ -d "$FW" ] || { echo "Sparkle.framework not found at $FW (run swift build -c release)" >&2; exit 1; }

  rm -rf "$APP"
  mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$APP/Contents/Frameworks"
  cp "$BINARY" "$APP/Contents/MacOS/$APP_NAME"
  cp "Resources/Info.plist" "$APP/Contents/Info.plist"
  cp "Resources/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"
  cp -R "$FW" "$APP/Contents/Frameworks/"
  if ! otool -l "$APP/Contents/MacOS/$APP_NAME" | grep -q "@executable_path/../Frameworks"; then
    install_name_tool -add_rpath "@executable_path/../Frameworks" "$APP/Contents/MacOS/$APP_NAME"
  fi
}

sign_app() {
  local ID="$1" APP="$2" TS="${3:-}"
  local FWV="$APP/Contents/Frameworks/Sparkle.framework/Versions/B"
  local KEEP="--preserve-metadata=entitlements"
  local x
  for x in "$FWV"/XPCServices/*.xpc; do
    [ -e "$x" ] && codesign --force --options runtime $TS $KEEP -s "$ID" "$x"
  done
  codesign --force --options runtime $TS $KEEP -s "$ID" "$FWV/Updater.app"
  codesign --force --options runtime $TS $KEEP -s "$ID" "$FWV/Autoupdate"
  codesign --force --options runtime $TS -s "$ID" "$APP/Contents/Frameworks/Sparkle.framework"
  codesign --force --options runtime $TS \
    --identifier com.dmalson.Beam \
    --entitlements "$APP_NAME.entitlements" -s "$ID" "$APP"
  codesign --verify --strict --verbose=2 "$APP"
}
