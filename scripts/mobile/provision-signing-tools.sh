#!/usr/bin/env bash
# Installs the pinned, checksum-verified APK signing toolkit (Temurin JRE +
# Android build-tools apksigner) into user space on the release signing host.
# Idempotent: re-verifies an existing install and repairs it if needed.
# Prints the toolkit root on success.
set -euo pipefail

ROOT="${CB_SIGNING_TOOLS_ROOT:-$HOME/.local/share/cb-connect/android-signing}"
JRE_URL="https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jre_x64_linux_hotspot_21.0.13.1_2.tar.gz"
JRE_SHA256="18f44fab9065217f3ba61d0eef8a7b5f3c3713aa7293001b0d4ac10ede3850f0"
BT_URL="https://dl.google.com/android/repository/build-tools_r36_linux.zip"
BT_SHA1="b0b6376977657e8ad9b969bacf4093601da2c6fb"
STAMP="jre:${JRE_SHA256} bt:${BT_SHA1}"

[[ "$(uname -s)-$(uname -m)" == "Linux-x86_64" ]] || { echo "signing toolkit supports Linux x86_64 only" >&2; exit 1; }

if [[ -f "$ROOT/.stamp" && "$(cat "$ROOT/.stamp")" == "$STAMP" ]] \
  && "$ROOT/jre/bin/java" -version >/dev/null 2>&1 \
  && [[ -f "$ROOT/build-tools/lib/apksigner.jar" ]]; then
  echo "$ROOT"
  exit 0
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
curl -fsSL --retry 3 -o "$work/jre.tar.gz" "$JRE_URL"
echo "$JRE_SHA256  $work/jre.tar.gz" | sha256sum -c --quiet -
curl -fsSL --retry 3 -o "$work/bt.zip" "$BT_URL"
echo "$BT_SHA1  $work/bt.zip" | sha1sum -c --quiet -

mkdir -p "$work/jre" "$work/bt"
tar -xzf "$work/jre.tar.gz" -C "$work/jre" --strip-components=1
python3 -I -c 'import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "$work/bt.zip" "$work/bt"
bt_dir="$(find "$work/bt" -mindepth 1 -maxdepth 1 -type d | head -1)"
[[ -f "$bt_dir/lib/apksigner.jar" ]] || { echo "apksigner.jar missing from build-tools" >&2; exit 1; }

rm -rf "$ROOT.new"
mkdir -p "$ROOT.new"
mv "$work/jre" "$ROOT.new/jre"
mv "$bt_dir" "$ROOT.new/build-tools"
chmod +x "$ROOT.new/build-tools/aapt2" "$ROOT.new/build-tools/zipalign" 2>/dev/null || true
echo "$STAMP" > "$ROOT.new/.stamp"
rm -rf "$ROOT"
mv "$ROOT.new" "$ROOT"
"$ROOT/jre/bin/java" -version >/dev/null 2>&1
echo "$ROOT"
