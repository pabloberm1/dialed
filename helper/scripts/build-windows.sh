#!/usr/bin/env bash
# Build Dialed Helper for Windows (x64 and arm64) and Dialed-Helper-windows.zip.
#   helper/scripts/build-windows.sh [version]   → helper/dist/
# No cgo: on Windows the helper reaches the watch through the Windows Shell (winmtp), so it
# cross-compiles from any OS. UNTESTED on a real Windows PC and watch: see docs/helper.md.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="${1:-${VERSION:-0.1.0}}"
OUT="dist/windows"
rm -rf "$OUT" dist/Dialed-Helper-windows.zip
mkdir -p "$OUT"
for arch in amd64 arm64; do
  CGO_ENABLED=0 GOOS=windows GOARCH=$arch go build -trimpath -ldflags "-s -w -H windowsgui -X main.Version=$VERSION" -o "$OUT/Dialed Helper ($arch).exe" .
done
mv "$OUT/Dialed Helper (amd64).exe" "$OUT/Dialed Helper.exe"
mv "$OUT/Dialed Helper (arm64).exe" "$OUT/Dialed Helper (ARM).exe"
cat > "$OUT/README.txt" <<TXT
Dialed Helper $VERSION for Windows (preview)

Open "Dialed Helper.exe" ("Dialed Helper (ARM).exe" on Windows on ARM PCs).
Windows SmartScreen may warn because it isn't signed yet: choose More info > Run anyway.
It opens its setup page in your browser and adds an icon next to the clock.
How it works: https://github.com/pabloberm1/dialed/blob/main/docs/helper.md
TXT
(cd "$OUT" && zip -qr ../Dialed-Helper-windows.zip .)
ls -la dist
