#!/usr/bin/env bash
# Build "Dialed Helper.app" (universal: Apple silicon + Intel) and Dialed-Helper-mac.zip.
#
#   helper/scripts/build-mac.sh [version]        → helper/dist/
#
# libusb (LGPL-2.1) is built from its release source for both architectures and bundled as a
# dynamic library in Contents/Frameworks, so people install nothing and can swap it.
#
# Signing: unsigned by default (ad-hoc, which Apple silicon requires to run at all). With an
# Apple Developer ID set, it signs with the hardened runtime and, with notary credentials,
# notarizes and staples:
#   DEVELOPER_ID="Developer ID Application: Name (TEAMID)"
#   NOTARY_PROFILE=<a `xcrun notarytool store-credentials` profile>
set -euo pipefail
cd "$(dirname "$0")/.."
HELPER="$PWD"
VERSION="${1:-${VERSION:-0.1.0}}"
DIST="$HELPER/dist"
# A fixed folder (not a temp one): Go caches cgo link flags, which name libusb's path.
WORK="$HELPER/.build"
rm -rf "$WORK"
mkdir -p "$WORK"
LIBUSB_VERSION=1.0.27
LIBUSB_SHA256=ffaa41d741a8a3bee244ac8e54a72ea05bf2879663c098c82fc5757853441575
MIN_MACOS=13.0

say() { echo "==> $*"; }

# ---------- libusb, both architectures ----------
say "libusb $LIBUSB_VERSION"
curl -fsSL -o "$WORK/libusb.tar.bz2" "https://github.com/libusb/libusb/releases/download/v$LIBUSB_VERSION/libusb-$LIBUSB_VERSION.tar.bz2"
echo "$LIBUSB_SHA256  $WORK/libusb.tar.bz2" | shasum -a 256 -c - >/dev/null
for arch in arm64 x86_64; do
  src="$WORK/libusb-src-$arch"
  mkdir -p "$src"
  tar -xjf "$WORK/libusb.tar.bz2" -C "$src" --strip-components 1
  # The build Mac's SDK may be newer than MIN_MACOS: don't let configure find functions
  # (pipe2 is macOS 27+) that older Macs lack, or libusb fails to load there.
  (cd "$src" && ac_cv_func_pipe2=no CFLAGS="-arch $arch -mmacosx-version-min=$MIN_MACOS -O2" LDFLAGS="-arch $arch" \
    ./configure --host="$arch-apple-darwin" --prefix="$WORK/libusb-$arch" --disable-static --enable-shared >/dev/null &&
    make -j"$(sysctl -n hw.ncpu)" >/dev/null && make install >/dev/null) || { echo "libusb build failed ($arch)"; exit 1; }
  if nm -u "$WORK/libusb-$arch/lib/libusb-1.0.0.dylib" | grep -q '_pipe2$'; then echo "libusb uses pipe2 (macOS 27+)"; exit 1; fi
done

# ---------- the Go binary, both architectures ----------
for arch in arm64 amd64; do
  carch=$([ "$arch" = amd64 ] && echo x86_64 || echo arm64)
  say "dialed-helper ($arch)"
  PKG_CONFIG_PATH="$WORK/libusb-$carch/lib/pkgconfig" CGO_ENABLED=1 GOOS=darwin GOARCH=$arch \
    CC="clang -arch $carch -mmacosx-version-min=$MIN_MACOS" CGO_CFLAGS="-mmacosx-version-min=$MIN_MACOS" CGO_LDFLAGS="-mmacosx-version-min=$MIN_MACOS" \
    go build -a -trimpath -ldflags "-s -w -X main.Version=$VERSION" -o "$WORK/dialed-helper-$arch" .
done

# ---------- the app ----------
APP="$WORK/Dialed Helper.app"
say "Dialed Helper.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Frameworks" "$APP/Contents/Resources"
lipo -create -output "$APP/Contents/MacOS/Dialed Helper" "$WORK/dialed-helper-arm64" "$WORK/dialed-helper-amd64"
lipo -create -output "$APP/Contents/Frameworks/libusb-1.0.0.dylib" "$WORK/libusb-arm64/lib/libusb-1.0.0.dylib" "$WORK/libusb-x86_64/lib/libusb-1.0.0.dylib"
install_name_tool -id "@rpath/libusb-1.0.0.dylib" "$APP/Contents/Frameworks/libusb-1.0.0.dylib"
for arch in arm64 x86_64; do
  old="$(otool -arch $arch -L "$APP/Contents/MacOS/Dialed Helper" | awk '/libusb-1.0/ {print $1; exit}')"
  [ -n "$old" ] && install_name_tool -change "$old" "@executable_path/../Frameworks/libusb-1.0.0.dylib" "$APP/Contents/MacOS/Dialed Helper" 2>/dev/null || true
done
cp "$WORK/libusb-src-arm64/COPYING" "$APP/Contents/Resources/libusb-LICENSE.txt"
cat > "$APP/Contents/Resources/libusb-NOTICE.txt" <<EOF
Dialed Helper uses libusb $LIBUSB_VERSION (https://libusb.info), LGPL-2.1, unmodified, as the
separate library Contents/Frameworks/libusb-1.0.0.dylib. Its source is at
https://github.com/libusb/libusb/releases/tag/v$LIBUSB_VERSION; you may replace the library
with your own build of it.
EOF
go run ./scripts/genicons "$WORK/icons" >/dev/null
iconutil -c icns "$WORK/icons/AppIcon.iconset" -o "$APP/Contents/Resources/AppIcon.icns"
sed "s/__VERSION__/$VERSION/g" scripts/Info.plist > "$APP/Contents/Info.plist"

# ---------- sign ----------
if [ -n "${DEVELOPER_ID:-}" ]; then
  say "Signing as $DEVELOPER_ID"
  codesign --force --options runtime --timestamp --sign "$DEVELOPER_ID" "$APP/Contents/Frameworks/libusb-1.0.0.dylib"
  codesign --force --options runtime --timestamp --entitlements scripts/entitlements.plist --sign "$DEVELOPER_ID" "$APP"
else
  say "Ad-hoc signing (unsigned: people right-click › Open the first time)"
  codesign --force --sign - "$APP/Contents/Frameworks/libusb-1.0.0.dylib"
  codesign --force --sign - "$APP"
fi
codesign --verify --deep --strict "$APP"

# ---------- package ----------
mkdir -p "$DIST"
rm -rf "$DIST/Dialed Helper.app" "$DIST/Dialed-Helper-mac.zip"
ditto "$APP" "$DIST/Dialed Helper.app"
ditto -c -k --keepParent "$APP" "$DIST/Dialed-Helper-mac.zip"
if [ -n "${DEVELOPER_ID:-}" ] && [ -n "${NOTARY_PROFILE:-}" ]; then
  say "Notarizing"
  xcrun notarytool submit "$DIST/Dialed-Helper-mac.zip" --keychain-profile "$NOTARY_PROFILE" --wait
  xcrun stapler staple "$DIST/Dialed Helper.app"
  rm "$DIST/Dialed-Helper-mac.zip"
  ditto -c -k --keepParent "$DIST/Dialed Helper.app" "$DIST/Dialed-Helper-mac.zip"
fi
lipo -info "$DIST/Dialed Helper.app/Contents/MacOS/Dialed Helper"
ls -la "$DIST"
