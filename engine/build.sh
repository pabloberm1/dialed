#!/usr/bin/env bash
# Build this Dialed watch face, and copy it to your watch if you like.
#
#   ./build.sh                 build for every watch in manifest.xml
#   ./build.sh fr265           build for one watch
#   ./build.sh --install       build for the plugged-in watch and copy it to GARMIN/APPS
#   ./build.sh fr265 --install
#
# Needs Garmin's Connect IQ SDK (free, but Garmin's license doesn't let us bundle it) and Java.
# Made with Dialed: https://github.com/pabloberm1/dialed
set -euo pipefail
cd "$(dirname "$0")"

APP="__APP__"
PRODUCTS="__PRODUCTS__"
DEVICE=""
INSTALL=0
for a in "$@"; do
  case "$a" in
    --install|-i) INSTALL=1 ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    -*) echo "Unknown option $a"; exit 2 ;;
    *) DEVICE="$a" ;;
  esac
done

if [ -t 1 ]; then B=$'\033[1m'; G=$'\033[32m'; R=$'\033[31m'; Y=$'\033[33m'; N=$'\033[0m'; else B=""; G=""; R=""; Y=""; N=""; fi
say()  { echo "${B}==>${N} $*"; }
ok()   { echo "${G}✓${N} $*"; }
warn() { echo "${Y}!${N} $*"; }
die()  { echo; echo "${R}✗ $1${N}"; shift; for l in "$@"; do echo "  $l"; done; echo; exit 1; }

# Ctrl-C: stop cleanly, without a half-written .prg that looks finished.
CURRENT=""
trap 'echo; [ -n "$CURRENT" ] && rm -f "$CURRENT"; echo "${Y:-}!${N:-} Stopped."; exit 130' INT TERM

OS="$(uname -s)"
case "$OS" in
  Darwin) GARMIN_HOME="$HOME/Library/Application Support/Garmin/ConnectIQ" ;;
  *)      GARMIN_HOME="$HOME/.Garmin/ConnectIQ" ;;
esac

# ---------- Java ----------
find_java() {
  if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/java" ]; then echo "$JAVA_HOME/bin"; return; fi
  if command -v java >/dev/null 2>&1 && java -version >/dev/null 2>&1; then dirname "$(command -v java)"; return; fi
  for d in /opt/homebrew/opt/openjdk/bin /usr/local/opt/openjdk/bin /opt/homebrew/opt/openjdk@21/bin /usr/lib/jvm/default-java/bin; do
    if [ -x "$d/java" ]; then echo "$d"; return; fi
  done
  if [ "$OS" = Darwin ] && /usr/libexec/java_home >/dev/null 2>&1; then echo "$(/usr/libexec/java_home)/bin"; return; fi
}
JAVA_BIN="$(find_java || true)"
if [ -z "$JAVA_BIN" ]; then
  if [ "$OS" = Darwin ]; then
    die "Java isn't installed (Garmin's compiler needs it)." \
      "Install it with Homebrew:  brew install openjdk" \
      "or download it from https://adoptium.net, then run ./build.sh again."
  else
    die "Java isn't installed (Garmin's compiler needs it)." \
      "Install it:  sudo apt install default-jre   (or your distro's OpenJDK package)"
  fi
fi
export PATH="$JAVA_BIN:$PATH"
JAVA_VERSION="$("$JAVA_BIN/java" -version 2>&1 | sed -n 's/.*version "\([^"]*\)".*/\1/p' | head -n1)"
JAVA_MAJOR="$(echo "$JAVA_VERSION" | sed -e 's/^1\.//' -e 's/[^0-9].*//')"
if [ -n "$JAVA_MAJOR" ] && [ "$JAVA_MAJOR" -lt 8 ] 2>/dev/null; then
  die "Java $JAVA_VERSION is too old for Garmin's compiler." \
    "Install a current Java: brew install openjdk (Mac), or https://adoptium.net, then run ./build.sh again." \
    "If you keep the old one, point JAVA_HOME at the new one."
fi
ok "Java ${JAVA_VERSION:-found}"

# ---------- Connect IQ SDK ----------
find_sdk() {
  for v in "${CIQ_SDK:-}" "${CIQ_HOME:-}"; do
    if [ -n "$v" ] && [ -x "$v/bin/monkeyc" ]; then echo "$v"; return; fi
  done
  if [ -f "$GARMIN_HOME/current-sdk.cfg" ]; then
    local p; p="$(head -n1 "$GARMIN_HOME/current-sdk.cfg" | sed 's:/*$::')"
    if [ -x "$p/bin/monkeyc" ]; then echo "$p"; return; fi
  fi
  if [ -d "$GARMIN_HOME/Sdks" ]; then
    local last=""
    for d in "$GARMIN_HOME"/Sdks/*/; do [ -x "$d/bin/monkeyc" ] && last="${d%/}"; done
    if [ -n "$last" ]; then echo "$last"; return; fi
  fi
  if command -v monkeyc >/dev/null 2>&1; then dirname "$(dirname "$(command -v monkeyc)")"; return; fi
}
SDK="$(find_sdk || true)"
if [ -z "$SDK" ]; then
  die "Garmin's Connect IQ SDK isn't installed." \
    "1. Download the SDK Manager: https://developer.garmin.com/connect-iq/sdk/" \
    "2. Open it, sign in with your Garmin account, and download the latest SDK." \
    "3. In the Devices tab, download your watch (${PRODUCTS})." \
    "Then run ./build.sh again. (Or set CIQ_SDK=/path/to/sdk.)"
fi
ok "Connect IQ SDK: $(basename "$SDK")"

# ---------- which watch ----------
model_to_id() {
  case "$1" in
    *"Forerunner 265S"*|*"Forerunner 265s"*) echo fr265s ;;
    *"Forerunner 265"*) echo fr265 ;;
    *"Forerunner 965"*) echo fr965 ;;
    *"Forerunner 165 Music"*) echo fr165m ;;
    *"Forerunner 165"*) echo fr165 ;;
    *"Forerunner 255S Music"*|*"Forerunner 255s Music"*) echo fr255sm ;;
    *"Forerunner 255S"*|*"Forerunner 255s"*) echo fr255s ;;
    *"Forerunner 255 Music"*) echo fr255m ;;
    *"Forerunner 255"*) echo fr255 ;;
    *"Forerunner 955"*) echo fr955 ;;
    *"epix Pro"*"42"*) echo epix2pro42mm ;;
    *"epix Pro"*"47"*) echo epix2pro47mm ;;
    *"epix Pro"*"51"*) echo epix2pro51mm ;;
    *"epix"*) echo epix2 ;;
    *"fenix 7X Pro"*|*"fēnix 7X Pro"*) echo fenix7xpro ;;
    *"fenix 7S Pro"*|*"fēnix 7S Pro"*) echo fenix7spro ;;
    *"fenix 7 Pro"*|*"fēnix 7 Pro"*) echo fenix7pro ;;
    *"fenix 7X"*|*"fēnix 7X"*) echo fenix7x ;;
    *"fenix 7S"*|*"fēnix 7S"*) echo fenix7s ;;
    *"fenix 7"*|*"fēnix 7"*) echo fenix7 ;;
    *"Venu 3S"*) echo venu3s ;;
    *"Venu 3"*) echo venu3 ;;
    *"vivoactive 5"*|*"vívoactive 5"*) echo vivoactive5 ;;
    *"MARQ"*) echo marq2 ;;
    *"Mach 2"*) echo d2mach2 ;;
    *"Mach 1"*) echo d2mach1 ;;
  esac
}

mtp_model() {
  command -v mtp-detect >/dev/null 2>&1 || return 0
  LANG=en_US.UTF-8 mtp-detect 2>/dev/null | sed -n 's/^ *Model: *//p' | head -n1
}

if [ "$INSTALL" = 1 ] && [ -z "$DEVICE" ]; then
  set -- $PRODUCTS
  if [ "$#" = 1 ]; then DEVICE="$1"; else
    MODEL="$(mtp_model)"
    if [ -n "$MODEL" ]; then DEVICE="$(model_to_id "$MODEL")"; [ -n "$DEVICE" ] && ok "Found $MODEL ($DEVICE)"; fi
    [ -z "$DEVICE" ] && die "Which watch? Run ./build.sh <device> --install with one of: $PRODUCTS"
  fi
fi
TARGETS=""
MISSING=""
for d in ${DEVICE:-$PRODUCTS}; do
  case " $PRODUCTS " in *" $d "*) ;; *) die "$d isn't in this face's manifest.xml." "Built for: $PRODUCTS" "Export again from Dialed with $d ticked, or add <iq:product id=\"$d\"/> to manifest.xml." ;; esac
  if [ ! -d "$GARMIN_HOME/Devices/$d" ]; then
    # One watch's files missing shouldn't stop the others; asked for by name, it should.
    [ -n "$DEVICE" ] && die "The SDK doesn't have the $d device files yet." \
      "Open the Connect IQ SDK Manager, go to Devices, and download $d. Then run ./build.sh again."
    warn "Skipping $d: the SDK doesn't have its device files. Download $d in the SDK Manager's Devices tab to build it."
    MISSING="$MISSING $d"
  else
    TARGETS="$TARGETS $d"
  fi
done
[ -n "$TARGETS" ] || die "The SDK doesn't have the device files for any of this face's watches ($PRODUCTS)." \
  "Open the Connect IQ SDK Manager, go to Devices, and download your watch. Then run ./build.sh again."

# ---------- developer key ----------
KEY="${DIALED_KEY:-$HOME/.dialed/developer_key.der}"
if [ ! -f "$KEY" ]; then
  command -v openssl >/dev/null 2>&1 || die "openssl is needed to make a developer key." "Install OpenSSL, or set DIALED_KEY to an existing Connect IQ developer key (.der)."
  mkdir -p "$(dirname "$KEY")"
  openssl genrsa -out "${KEY%.der}.pem" 4096 >/dev/null 2>&1
  openssl pkcs8 -topk8 -inform PEM -outform DER -in "${KEY%.der}.pem" -out "$KEY" -nocrypt
  chmod 600 "$KEY" "${KEY%.der}.pem"
  ok "Made a developer key at $KEY (keep it: updates to this face must be signed with the same key)"
fi

# ---------- build ----------
mkdir -p bin
BUILT=""
FAILED=""
for d in $TARGETS; do
  OUT="bin/$APP-$d.prg"
  say "Building $OUT"
  rm -f "$OUT"
  CURRENT="$OUT"
  "$SDK/bin/monkeyc" -d "$d" -f monkey.jungle -o "$OUT" -y "$KEY" -r || true
  CURRENT=""
  if [ -f "$OUT" ]; then
    ok "Built $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes)"
    BUILT="$OUT"
  else
    warn "The build for $d failed (see the messages above)."
    FAILED="$FAILED $d"
  fi
done
if [ -n "$FAILED" ]; then
  die "Couldn't build:$FAILED" "Java $JAVA_VERSION, SDK $(basename "$SDK")." \
    "Please open an issue with the messages above: https://github.com/pabloberm1/dialed/issues"
fi
[ -z "$MISSING" ] || warn "Not built (no device files in the SDK):$MISSING"

[ "$INSTALL" = 1 ] || { echo; echo "Next: ./build.sh ${DEVICE:-<device>} --install with your watch plugged in, or see INSTALL.md."; exit 0; }

# ---------- install ----------
PRG="$BUILT"
NAME="$(basename "$PRG")"
# Older watches and some Linux setups mount as a drive.
for v in /Volumes/GARMIN /media/"$USER"/GARMIN /run/media/"$USER"/GARMIN; do
  if [ -d "$v/GARMIN/APPS" ]; then
    cp "$PRG" "$v/GARMIN/APPS/$NAME"
    ok "Copied to $v/GARMIN/APPS/$NAME. Eject the watch, then pick the face on the watch."
    exit 0
  fi
done
for g in /run/user/"$(id -u)"/gvfs/mtp:*/; do
  for s in "$g"*/GARMIN/Apps "$g"*/GARMIN/APPS; do
    if [ -d "$s" ]; then cp "$PRG" "$s/$NAME"; ok "Copied to $s/$NAME. Unplug, then pick the face on the watch."; exit 0; fi
  done
done

manual() {
  if [ "$OS" = Darwin ]; then
    die "$1" \
      "Copy it by hand instead (see INSTALL.md):" \
      "1. Quit Garmin Express if it's open (it holds on to the watch)." \
      "2. Open OpenMTP (free: https://openmtp.ganeshrvel.com), pick the watch on the right." \
      "3. Drag $PRG into GARMIN/APPS. Unplug, then pick the face on the watch." \
      "Or install libmtp (brew install libmtp) and run ./build.sh --install again."
  else
    die "$1" "Copy $PRG into GARMIN/APPS on the watch with your file manager (see INSTALL.md)," "or install libmtp (sudo apt install mtp-tools) and run ./build.sh --install again."
  fi
}

command -v mtp-sendfile >/dev/null 2>&1 || manual "The watch isn't mounted as a drive, and libmtp isn't installed."
MODEL="$(mtp_model)"
[ -n "$MODEL" ] || manual "No watch found over USB. Plug it in (data cable) and unlock it."
say "Copying to $MODEL over MTP"
if LANG=en_US.UTF-8 mtp-sendfile "$PRG" "/GARMIN/APPS/$NAME" >/tmp/dialed-mtp.log 2>&1; then
  ok "Installed $NAME on $MODEL. Unplug the watch, then pick the face: hold UP (or the screen) on the watch face > Watch Face."
else
  cat /tmp/dialed-mtp.log | tail -n 5
  manual "Copying over MTP failed."
fi
