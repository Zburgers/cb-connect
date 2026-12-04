# Runbook: mobile release (Android APK + iPhone IPA)

Mobile releases are **manual and separate from web**. Merging to `main` deploys the website and Convex automatically. Phones only change when someone installs a new APK or IPA. Every app version talks to the same production Convex, so backend changes must keep older installed apps working (compatibility `v1`).

Workflow: **Actions → Mobile release → Run workflow** (`.github/workflows/mobile-release.yml`). Only the repository owner can run it, and only from `main`.

## Versions

One input drives everything (`apps/mobile/release/version.cjs`):

| Input | Tag / GitHub release | Android versionName / versionCode | iPhone version / build |
|---|---|---|---|
| `0.1.3-alpha.1` | `v0.1.3-alpha.1`, pre-release | `0.1.3-alpha.1` / 10301 | `0.1.3` / 10301 |
| `0.1.3-beta.2` | `v0.1.3-beta.2`, pre-release | 10332 | `0.1.3` / 10332 |
| `0.1.3-rc.1` | `v0.1.3-rc.1`, pre-release | 10361 | `0.1.3` / 10361 |
| `0.1.3` | `v0.1.3`, latest | 10399 | `0.1.3` / 10399 |

The pre-release number runs from 1 to 29. Codes always increase in version order, so each APK installs over the previous one. The workflow refuses a version that exists already or isn't newer than the latest release. `v0.1.2-alpha.1` (versionCode 3) predates this scheme and is accounted for.

## Every release: rehearse, then publish

1. Make sure the change is merged to `main` and **CI is green** for that commit (the workflow checks this).
2. Run with **mode = rehearsal**, version e.g. `0.1.3-alpha.1`. This builds, tests, signs and verifies everything and publishes nothing. Download the APK artifact from the run if you want to try it on a phone first.
3. Run again with **mode = publish**, the same version and platforms, and optional release notes. Publish **does not rebuild**: it promotes the exact signed APK and IPA from the latest passing rehearsal of the same commit, version and platforms (it finds it by run title, `Mobile release <version> · rehearsal · <platforms>`). It re-verifies them (commit, package, versionCode/versionName, pinned signing certificate, production backend, iPhone bundle ID/version/build), creates a draft release, re-downloads and checksums every asset, and only then publishes it. That takes about a minute. If there is no matching rehearsal, or its artifacts have expired (14 days), publish builds and signs from scratch the old way. Pre-releases are not marked "latest".
4. Install and smoke-test on both phones: sign-in, inbox, push opt-in, receive a notice, tap it.

`android-only` publishes the APK alone (for example if the macOS runner is unavailable).

## What the workflow guarantees before publishing

- Owner-only, `main`-only, one release at a time (`concurrency`).
- The version is valid, new and newer than every release. CI passed for the exact commit, and production is `ready` on compatibility `v1`.
- The mobile typecheck and test suite pass in the build job.
- **Android:** built unsigned on a clean GitHub runner, then **signed only on razor-crest** (the key never leaves that host). The verifier checks package `tech.builtbynaki.cbconnect`, the exact versionCode and versionName, the icon, arm64 code, the push permission, the production Convex URL, the embedded Firebase config, a single v2 signer, and that the **signing certificate matches the pinned one** (`apps/mobile/release/android-signing-cert.sha256`). A different key would make the APK refuse to install over earlier versions.
- **iPhone:** unsigned, production backend, bundle ID, version and build, iOS 27 scene manifest, icon, and no entitlements a free Apple account can't sign (push, Sign in with Apple).
- What gets published is what was rehearsed: publish re-verifies the rehearsal's files rather than producing new ones.
- Release assets are checksummed (`SHA256SUMS`) and re-verified after upload, before the release goes public.

## One-time setup

### Android signing key on razor-crest

Copy the existing release keystore (the one that signed `v0.1.2-alpha.1`, certificate SHA-256 `286645f1…78988c2d`) to razor-crest:

```sh
install -d -m 700 ~/.config/cb-connect/android-release
install -m 600 /path/to/your-release.jks ~/.config/cb-connect/android-release/release.jks
cat > ~/.config/cb-connect/android-release/signing.env <<'EOF'
CB_ANDROID_RELEASE_ALIAS=<key alias>
CB_ANDROID_RELEASE_STORE_PASSWORD=<keystore password>
CB_ANDROID_RELEASE_KEY_PASSWORD=<key password>
EOF
chmod 600 ~/.config/cb-connect/android-release/signing.env
```

Keep an offline backup of the keystore and passwords. **Losing it means no future APK can upgrade existing installs.** The workflow installs its own pinned, checksum-verified JRE and `apksigner` under `~/.local/share/cb-connect/android-signing` (`scripts/mobile/provision-signing-tools.sh`).

### Repository secret

`CB_ANDROID_GOOGLE_SERVICES_JSON_B64` holds the base64 of the Firebase Android client config (`~/.config/cb-connect/google-services.json`). It is not a server secret (it ships inside every APK), but it stays out of this public repo.

## Installing on iPhone

Download `CB-Connect-iPhone-<version>-unsigned.ipa`. Sign and install it with xtool (or SideStore) and your Apple Account, and re-sign about every 7 days. For push on iPhone, add cb.builtbynaki.tech to the Home Screen from Safari and turn push on in its Settings.

## Local fallback

`apps/mobile/scripts/build-android-release.mjs production` still builds and signs on a workstation that has the Android SDK, JDK 17, the keystore environment and `CB_MOBILE_RELEASE_VERSION`. Publish through the workflow whenever possible so the checks run.
