# Runbook: mobile dev client (live UI work on a real phone)

For refining the mobile UI on the owner's iPhone (and an Android emulator) without cutting a release. Nothing here is published.

## Build once

Push any commit to a branch named `dev/ios-client/<name>`. The **Mobile dev clients** workflow (`.github/workflows/ios-dev-client.yml`) builds:

- **iPhone:** an unsigned *Debug* IPA (`ios-dev-client` artifact). Its `ip.txt` points at the Metro host in the repository variable `CB_DEV_METRO_HOST`, which is the LAN IP of the machine running Metro.
- **Android:** a debug APK for an x86_64 emulator (`android-dev-client` artifact). It loads JS from `10.0.2.2:8081`, so run `adb reverse tcp:8081 tcp:8081`.

Both use the production backend and public client keys only. Artifacts expire after 3 days. Rebuild only when native modules change; JS changes reach the phone live.

## Install

- **iPhone** (plugged into the Metro host): `env -u USBMUXD_SOCKET_ADDRESS ~/.local/bin/xtool-beta install cb-connect-dev-client.ipa`. Close the app first, or the install waits at 100%. On first launch, tap **Allow** for local network access.
- **Emulator:** `adb install cb-connect-dev.apk`. Uninstall a release build first, because the signatures differ.

## Run Metro on the host

Run it with the same `EXPO_PUBLIC_*` production values the workflow uses, and **without `CI=1`**: CI mode turns off file watching and Fast Refresh. A copy of the repo (minus `node_modules`) lives on the host; sync `apps/mobile/src` there and Fast Refresh applies it.

To reload the phone without touching it, send `{"version":2,"method":"reload"}` to `ws://127.0.0.1:8081/message`. That's the same as pressing `r`. Plain `POST /reload` does nothing on Expo's dev server.

## Remote checks without taps

`src/dev/devNav.ts` holds `DEV_ROUTE`, `DEV_THEME` and `DEV_ACTION` (`focus-composer`, `open-action`, `open-period`, `preview-signin`). Edit them **only on the Metro host's copy** and keep them `null` in the repo. They do nothing outside `__DEV__`.

Screenshots: `pymobiledevice3 developer dvt screenshot` (iPhone, no sudo on iOS 17+; mount the DDI once per reboot with `pymobiledevice3 mounter auto-mount`) or `adb exec-out screencap -p` (emulator).
