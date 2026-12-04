#!/usr/bin/env bash
# Signs an unsigned CB Connect APK with the owner release key held on the
# release host, then verifies the result.
#   sign-android-apk.sh <unsigned.apk> <out.apk> <versionCode> <versionName>
# Key material: $CB_ANDROID_RELEASE_DIR (default ~/.config/cb-connect/android-release)
#   release.jks  (mode 600)
#   signing.env  (mode 600): CB_ANDROID_RELEASE_ALIAS=..., CB_ANDROID_RELEASE_STORE_PASSWORD=...,
#                            CB_ANDROID_RELEASE_KEY_PASSWORD=...
set -euo pipefail

in="$1"; out="$2"; code="$3"; name="$4"
here="$(cd "$(dirname "$0")" && pwd)"
keydir="${CB_ANDROID_RELEASE_DIR:-$HOME/.config/cb-connect/android-release}"
pin_file="${CB_ANDROID_CERT_PIN_FILE:-$here/../../apps/mobile/release/android-signing-cert.sha256}"
ks="$keydir/release.jks"; envfile="$keydir/signing.env"
fail() { echo "::error::$*" >&2; exit 1; }

for f in "$ks" "$envfile"; do
  [[ -f "$f" ]] || fail "Missing $f (see docs/runbooks/mobile-release.md)"
  [[ "$(stat -c %a "$f")" == 600 ]] || fail "$f must be mode 600"
done
[[ -s "$in" ]] || fail "Missing unsigned APK $in"
pinned="$(tr -d '[:space:]' < "$pin_file")"
[[ "$pinned" =~ ^[0-9a-f]{64}$ ]] || fail "Invalid certificate pin in $pin_file"

tools="$(bash "$here/provision-signing-tools.sh")"
java="$tools/jre/bin/java"; apksigner="$tools/build-tools/lib/apksigner.jar"
aapt2="$tools/build-tools/aapt2"; zipalign="$tools/build-tools/zipalign"

# Read KEY=VALUE pairs without executing the file; mask values in CI logs.
while IFS= read -r line; do
  [[ -z "$line" || "$line" == \#* || "$line" != *=* ]] && continue
  key="${line%%=*}"; value="${line#*=}"
  value="${value%\"}"; value="${value#\"}"; value="${value%\'}"; value="${value#\'}"
  case "$key" in
    CB_ANDROID_RELEASE_ALIAS|CB_ANDROID_RELEASE_STORE_PASSWORD|CB_ANDROID_RELEASE_KEY_PASSWORD)
      [[ -n "${GITHUB_ACTIONS:-}" && "$key" != CB_ANDROID_RELEASE_ALIAS ]] && echo "::add-mask::$value"
      export "$key=$value" ;;
  esac
done < "$envfile"
for key in CB_ANDROID_RELEASE_ALIAS CB_ANDROID_RELEASE_STORE_PASSWORD CB_ANDROID_RELEASE_KEY_PASSWORD; do
  [[ -n "${!key:-}" ]] || fail "signing.env is missing $key"
done

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
cp "$in" "$work/in.apk"
if ! "$zipalign" -c -P 16 4 "$work/in.apk" >/dev/null 2>&1; then
  "$zipalign" -f -P 16 4 "$work/in.apk" "$work/aligned.apk" && mv "$work/aligned.apk" "$work/in.apk"
fi
mkdir -p "$(dirname "$out")"
"$java" -jar "$apksigner" sign \
  --ks "$ks" --ks-key-alias "$CB_ANDROID_RELEASE_ALIAS" \
  --ks-pass env:CB_ANDROID_RELEASE_STORE_PASSWORD --key-pass env:CB_ANDROID_RELEASE_KEY_PASSWORD \
  --out "$out" "$work/in.apk"
rm -f "$out.idsig"

bash "$here/verify-android-apk.sh" signed "$out" "$aapt2" "$code" "$name" "$java" "$apksigner" "$pinned"
