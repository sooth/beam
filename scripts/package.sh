#!/usr/bin/env bash
# Build, sign (Developer ID), notarize, staple, zip, and publish a Sparkle release of Beam.
#
# Before each release: bump Resources/Info.plist CFBundleVersion (strictly increasing integer)
# and CFBundleShortVersionString, and update site/changelog.html.
#
# Flags:
#   --profile NAME   notarytool keychain profile (default: smr-notary)
#   --no-upload      build/notarize/appcast locally without publishing to GitHub/pfe2
#
# Environment:
#   BEAM_SKIP_APPCAST_CHECK=1   skip live appcast comparison (e.g. first release)
set -euo pipefail
cd "$(dirname "$0")/.."

APP_NAME="Beam"
source scripts/package-lib.sh

NOTARY_PROFILE="${NOTARY_PROFILE:-smr-notary}"
UPLOAD=1
REMOTE=pfe2
REL=/var/www/beam-releases
GH_REPO="sooth/beam"
DL_PREFIX="https://beam.dmalson.com/releases/"

while [ $# -gt 0 ]; do
  case "$1" in
    --profile)   NOTARY_PROFILE="$2"; shift 2;;
    --no-upload) UPLOAD=0; shift;;
    *) echo "unknown arg: $1" >&2; exit 1;;
  esac
done

echo "==> Guard: clean git tree"
if [ -n "$(git status --porcelain)" ]; then
  echo "ERROR: working tree is dirty — commit or discard changes before releasing:" >&2
  git status --short >&2
  exit 1
fi

VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' Resources/Info.plist)"
BUILD="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' Resources/Info.plist)"
FEED_URL="$(/usr/libexec/PlistBuddy -c 'Print :SUFeedURL' Resources/Info.plist)"

echo "==> Guard: build $BUILD must exceed live appcast ($FEED_URL)"
if [ "${BEAM_SKIP_APPCAST_CHECK:-0}" = "1" ]; then
  echo "    SKIPPED (BEAM_SKIP_APPCAST_CHECK=1)"
else
  FEED="$(curl -fsS --max-time 20 "$FEED_URL")" || {
    echo "ERROR: could not fetch $FEED_URL — refusing to release blind." >&2
    exit 1
  }
  LIVE="$(printf '%s' "$FEED" | grep -oE 'sparkle:version(>|=")[0-9]+' | grep -oE '[0-9]+$' | sort -n | tail -1)"
  [ -n "$LIVE" ] || { echo "ERROR: no sparkle:version found in $FEED_URL" >&2; exit 1; }
  [[ "$BUILD" =~ ^[0-9]+$ ]] || { echo "ERROR: CFBundleVersion '$BUILD' is not an integer" >&2; exit 1; }
  if [ "$BUILD" -le "$LIVE" ]; then
    echo "ERROR: CFBundleVersion $BUILD <= live appcast sparkle:version $LIVE — bump Resources/Info.plist." >&2
    exit 1
  fi
  echo "    ok: $BUILD > live $LIVE"
fi

IDENTITY="$(security find-identity -v -p codesigning | awk -F'"' '/Developer ID Application/{print $2; exit}')"
[ -n "$IDENTITY" ] || { echo "ERROR: no 'Developer ID Application' identity in keychain." >&2; exit 1; }
echo "==> Developer ID: $IDENTITY"

DIST="dist"
APP="$DIST/$APP_NAME.app"
RELDIR="$DIST/releases"
EXTDIR="$DIST/extension"
ARCHIVE="$RELDIR/$APP_NAME-$VERSION.zip"
EXT_ARCHIVE="$EXTDIR/$APP_NAME-Extension-$VERSION.zip"
echo "==> Releasing $APP_NAME v$VERSION (build $BUILD)"

echo "==> swift build (release)"
swift build -c release --product "$APP_NAME"
BIN_DIR="$(swift build -c release --product "$APP_NAME" --show-bin-path)"

echo "==> Assembling + embedding Sparkle"
rm -rf "$APP" "$DIST/notarize.zip" "$EXTDIR"
mkdir -p "$RELDIR" "$EXTDIR"
assemble_app "$APP" "$BIN_DIR"

echo "==> Codesigning (Developer ID + hardened runtime + timestamp)"
sign_app "$IDENTITY" "$APP" --timestamp

echo "==> Notarizing via profile $NOTARY_PROFILE"
ditto -c -k --keepParent --norsrc --noextattr --noqtn "$APP" "$DIST/notarize.zip"
xcrun notarytool submit "$DIST/notarize.zip" --keychain-profile "$NOTARY_PROFILE" --wait
xcrun stapler staple "$APP"
xcrun stapler validate "$APP"
rm -f "$DIST/notarize.zip"

echo "==> Gatekeeper assessment"
spctl -a -vv -t exec "$APP"

echo "==> Packaging $ARCHIVE"
ditto -c -k --keepParent --norsrc --noextattr --noqtn "$APP" "$ARCHIVE"
SHA256="$(shasum -a 256 "$ARCHIVE" | awk '{print $1}')"
echo "$SHA256  $(basename "$ARCHIVE")" > "${ARCHIVE}.sha256"

echo "==> Packaging $EXT_ARCHIVE"
STAGE_EXT="$EXTDIR/Beam-Extension-$VERSION"
mkdir -p "$STAGE_EXT"
cp -R extension/* "$STAGE_EXT/"
find "$STAGE_EXT" -name ".DS_Store" -delete
ditto -c -k --keepParent --norsrc --noextattr --noqtn "$STAGE_EXT" "$EXT_ARCHIVE"

echo "==> Generating Sparkle appcast"
GEN="$(find .build/artifacts -name generate_appcast -type f | head -1)"
[ -n "$GEN" ] || { echo "generate_appcast not found under .build/artifacts" >&2; exit 1; }
"$GEN" --download-url-prefix "$DL_PREFIX" "$RELDIR"

echo "==> Local release ready:"
echo "    $ARCHIVE"
echo "    ${ARCHIVE}.sha256"
echo "    $EXT_ARCHIVE"
echo "    $RELDIR/appcast.xml"

if [ "$UPLOAD" = "1" ]; then
  echo "==> Uploading zips to $REMOTE:$REL/releases/"
  ssh "$REMOTE" "mkdir -p $REL/releases"
  scp "$ARCHIVE" "${ARCHIVE}.sha256" "$EXT_ARCHIVE" "$REMOTE:$REL/releases/"
  ssh "$REMOTE" "ln -sfn $APP_NAME-$VERSION.zip $REL/releases/$APP_NAME.zip && ln -sfn $APP_NAME-Extension-$VERSION.zip $REL/releases/$APP_NAME-Extension.zip"

  echo "==> Publishing GitHub release v$VERSION on $GH_REPO"
  TAG="v$VERSION"
  NOTES="Beam $VERSION (build $BUILD). Signed & notarized macOS app + Brave MV3 extension."
  gh release create "$TAG" \
    --repo "$GH_REPO" \
    --latest \
    --title "Beam $VERSION" \
    --notes "$NOTES" \
    "$ARCHIVE" "${ARCHIVE}.sha256" "$EXT_ARCHIVE"

  # Point Sparkle enclosures at GitHub release asset (same bytes -> valid EdDSA sig, avoids corporate proxy HTML swap).
  GH_DL="https://github.com/$GH_REPO/releases/download"
  sed -E -i '' "s#url=\"${DL_PREFIX}(${APP_NAME}-([^\"]+))\\.zip\"#url=\"${GH_DL}/v\\2/\\1.zip\"#g" "$RELDIR/appcast.xml"
  ENCLOSURE_URL="$(grep -oE 'url="[^"]+"' "$RELDIR/appcast.xml" | grep -F "$APP_NAME-$VERSION.zip" | head -1 | cut -d'"' -f2)"
  [ "$ENCLOSURE_URL" = "$GH_DL/v$VERSION/$APP_NAME-$VERSION.zip" ] \
    || { echo "ERROR: appcast enclosure not rewritten to GitHub (got '$ENCLOSURE_URL')" >&2; exit 1; }
  echo "==> Verifying GitHub asset Content-Length"
  GH_LEN="$(curl -sIL "$ENCLOSURE_URL" | awk 'tolower($1)=="content-length:"{n=$2} END{gsub(/\r/,"",n); print n}')"
  LOCAL_LEN="$(stat -f %z "$ARCHIVE")"
  [ "$GH_LEN" = "$LOCAL_LEN" ] \
    || { echo "ERROR: $ENCLOSURE_URL returned length '$GH_LEN', expected $LOCAL_LEN — appcast NOT published" >&2; exit 1; }

  echo "==> Uploading appcast.xml atomically"
  scp "$RELDIR/appcast.xml" "$REMOTE:$REL/releases/appcast.xml.tmp"
  ssh "$REMOTE" "mv $REL/releases/appcast.xml.tmp $REL/releases/appcast.xml"

  echo "==> Published:"
  echo "    feed:      $FEED_URL"
  echo "    sparkle:   $ENCLOSURE_URL"
  echo "    download:  $DL_PREFIX$APP_NAME-$VERSION.zip"
  echo "    extension: $DL_PREFIX$APP_NAME-Extension-$VERSION.zip"
fi
