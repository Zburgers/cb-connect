#!/usr/bin/env bash
# Verifies a CB Connect release APK before it can be published.
#   verify-android-apk.sh unsigned <apk> <aapt2> <versionCode> <versionName> <apksigner>
#   verify-android-apk.sh signed   <apk> <aapt2> <versionCode> <versionName> <java> <apksigner.jar> <pinned-cert-sha256>
set -euo pipefail

mode="$1"; apk="$2"; aapt2="$3"; code="$4"; name="$5"
package="tech.builtbynaki.cbconnect"
prod_convex="festive-malamute-715.convex.cloud"
firebase_project="cb-connect-495719"
fail() { echo "::error::APK verification failed: $*" >&2; exit 1; }

[[ -s "$apk" ]] || fail "missing APK"
unzip -tq "$apk" >/dev/null || fail "corrupt archive"

if [[ "$mode" == "signed" ]]; then
  java="$6"; apksigner="$7"; pinned="$8"
  certs="$("$java" -jar "$apksigner" verify --verbose --print-certs "$apk")" || fail "signature does not verify"
  grep -q "^Verified using v2 scheme (APK Signature Scheme v2): true" <<<"$certs" || fail "missing v2 signature"
  signers="$(grep -c '^Signer #[0-9]* certificate SHA-256 digest:' <<<"$certs")"
  [[ "$signers" == "1" ]] || fail "expected exactly one signer, found ${signers}"
  digest="$(sed -n 's/^Signer #1 certificate SHA-256 digest: //p' <<<"$certs")"
  [[ "$digest" == "$pinned" ]] || fail "signed with an unexpected certificate (${digest}); it would not install over earlier releases"
elif [[ "$mode" == "unsigned" ]]; then
  apksigner_bin="$6"
  if "$apksigner_bin" verify "$apk" >/dev/null 2>&1; then
    fail "the CI build must be unsigned; only the release host signs"
  fi
else
  fail "unknown mode $mode"
fi

badging="$("$aapt2" dump badging "$apk")"
grep -q "^package: name='${package}' versionCode='${code}' versionName='${name}' " <<<"$badging" \
  || fail "expected ${package} versionCode=${code} versionName=${name}; got: $(grep '^package:' <<<"$badging")"
grep -q "^application-icon-" <<<"$badging" || fail "no app icon"
grep -q "^native-code: .*'arm64-v8a'" <<<"$badging" || fail "no arm64-v8a native code"
grep -q "uses-permission: name='android.permission.POST_NOTIFICATIONS'" <<<"$badging" || fail "push permission missing"

# The bundle carries both approved targets (auth/targets.json); production
# selection is enforced by the app ID above and by app.config.ts at build time.
bundle="$(unzip -p "$apk" assets/index.android.bundle | LC_ALL=C tr -c '[:print:]' '\n')"
grep -q "$prod_convex" <<<"$bundle" || fail "bundle does not contain the production Convex deployment"

# FCM client config must be compiled in, or the app can never get a push token.
"$aapt2" dump strings "$apk" | grep -q "$firebase_project" || fail "Firebase config (google-services.json) not embedded"

echo "APK verified (${mode}): ${package} ${name} (${code})"
