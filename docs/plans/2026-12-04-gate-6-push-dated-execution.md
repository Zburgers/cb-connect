# Gate 6 — Android push over the APK channel: dated execution plan

> **Date:** 2026-12-04 · **Status: APPROVED 2026-12-04 by the sole owner** ("I approve all of it… enable all of it") for G6.0–G6.10, including production enablement (G6.9) for the two-person cohort. The approval commit is the first commit on `gate6/push-notifications` that contains this line.
> **Base:** `main` at `82f10a9b7a9a3b33eb463311533aecc24ffe9253` · **Branch/worktree:** `gate6/push-notifications`
> **Parent plans:** [Gate 6 work packages](2026-08-01-07-push-and-store-qualification.md), [Gate 4 notification platform](2026-08-01-05-notification-platform.md), [G4-DELIVERY-V1](../notifications/delivery-contract.md), [G4-EVENT-V1](../notifications/event-catalog.md), [Gate 5 distribution freeze](../decisions/2026-10-14-gate-5-mobile-client-distribution-freeze.md)

## 1. Owner decisions (conversation, 2026-12-04)

These narrow the gate-level plan. Record them in the [decision register](../decisions/major-release-decision-register.md) during task G6.0.

1. **Convex stays authoritative.** Notification events, preferences, scheduling, the in-app inbox, and delivery lifecycle remain the Gate 4 core. Push is one more channel on that core. It adds no scheduler, queue, or lifecycle.
2. **Provider: Convex → FCM HTTP v1 directly.** Firebase/FCM only where Android requires it. **Expo's hosted push service is not used.** The `expo-notifications` library is used on-device only, for channels, permission, device-token retrieval, display, and tap handling.
3. **Scope: the five approved relationship notices only.** These are `partner_linked.v1`, `partner_message.v1`, `partner_nudge.v1`, `partner_chat_cleared.v1`, and `connected_since_updated.v1`. All health and inferred-health events stay in-app-only and blocked under D-011.
4. **Distribution: signed APKs through GitHub Releases.** No Play Store, App Store, or TestFlight in this gate. Staged rollout and the off switch apply to the APK channel and to server-side push enablement, not to store tracks. This supersedes PUSH6/PUSH7 store work.
5. **iPhone: personal install of the same Expo/RN app, no paid Apple membership.** GitHub macOS CI builds an unsigned device IPA. The owner signs it locally on Fedora with **xtool** (first choice; **SideStore** is the fallback) using a free Apple Account, installs over USB, and renews about every seven days. No Apple credentials in CI. This amends the Gate 5 freeze, which had deferred xtool.
6. **No native iOS remote push on the free-account build** and no phone-scheduled reminder workaround. The in-app inbox must keep working in the native iPhone app. For iPhone push, the owner asked for "whatever is free and works": **Web Push to the CB Connect website installed on the Home Screen** (G6.10). It needs no Apple Developer account.
7. **Gate 5 Android APK is treated as shipped.** Old preflight failures are rechecked (section 2), not reopened.

## 2. Prerequisite recheck (2026-12-04, read-only)

| Check | Result | Evidence |
|---|---|---|
| Production web health/readiness | PASS | `/api/health` and `/api/ready` HTTP 200; `ready`. |
| Production host (`razor-crest`) | PASS | `razorctl inspect app/cb-connect`: healthy, PM2 `cb-connect` online (39 h, 0 restarts), Next.js on port 6050 from release `82f10a9…-run-45592863845-1`. Convex is the hosted `prod:festive-malamute-715` (no local Convex). The host has no Convex production deploy key and no built APK. |
| Production identity | PASS | Frontend `82f10a9` (`run-45592863845-1`), backend `prod:festive-malamute-715`, compatibility `v1`, deployed 2026-11-25. The `deploy.yml` job deploys Convex from the same qualified `main` SHA. |
| Clerk production native API | PASS | Public FAPI environment reports `native_settings.api_enabled: true`, production instance, home `https://cb.builtbynaki.tech`. This was `false` on 2026-11-18. |
| Previously missing mobile functions | PASS | Owner-supplied production deploy key via `scripts/convex-safe-exec production -- function-spec` (identity verified before and after). 104 production functions; all **50/50** mobile inventory references present and public; no push functions yet. |
| Cycle-save / chat-clear argument schemas | PASS | `periods.updateCycleSettings` accepts `expectedCurrent`; `messages.clear` accepts `relationshipGeneration`. |
| APK on GitHub Releases | **NOT FOUND** | `Zburgers/cb-connect` has 0 GitHub Releases. The owner reports the APK shipped; record its actual location/tag and SHA-256 before G6.7. |
| Production Gate 4 flags | **ON (2026-12-04)** | Were unset; after D-012 (notification retention) and D-019 (exposure) were recorded, `OUTBOX`, `PROJECTION`, `DELIVERY` and `INBOX` `_V1` were set to `true` via `convex-safe-exec` and read back. `SCHEDULER_V1` stays unset. Readiness stayed `ready`; no new function errors in the following log window. |
| iPhone unsigned IPA (synthetic) | IN PROGRESS | Run [47206401486](https://github.com/Zburgers/cb-connect/actions/runs/47206401486) on `spike/ios-personal-xtool` @ `8a5cf06`. Not proven on device. |

## 3. Architecture

```
domain mutation ──► notificationEvents (Gate 4, unchanged)
                     │ scheduled projectInApp (Gate 4)
                     ▼
            inbox item + in_app delivery (atomic)
                     │ same transaction, only if push is allowed for this event
                     ▼
     one push delivery per active pushInstallation of the recipient
     logicalKey = [eventId, "push", installationId]
                     │ claim/lease (Gate 4 reducer) ─► internal action
                     ▼
     recheck eligibility in a mutation ─► FCM v1 send ─► record attempt/outcome
                                           └─ UNREGISTERED etc. ─► deactivate installation
```

- **Push only follows a successful in-app projection.** A push never exists for something the inbox doesn't have, and the push carries the inbox item's opaque ID. The inbox stays authoritative.
- **Destination:** a new `pushInstallations` record, not the token. `stableDestinationId` is the installation document ID. `destinationVersion` is a monotonically increasing `tokenVersion`. Token rotation bumps the version and never creates a new logical delivery (G4-DELIVERY-V1).
- **Late fan-out:** an installation registered after projection receives no push for older events. They remain in the inbox.

### 3.1 FCM provider capability declaration (G6-PUSH-FCM-V1)

| Capability | Declared value | Consequence |
|---|---|---|
| Provider idempotency | `{ supported: false }` | An ambiguous dispatch (timeout, lost response, lease expiry after `dispatchStartedAt`) becomes `unknown` and is **never resent**. Gate 4 already transitions this way. |
| Receipts | None. FCM HTTP v1 returns a message `name` on acceptance and offers no per-message device receipt. | `accepted` is the terminal factual outcome. Push never reports `delivered`. PUSH3 receipt polling and its cron are **removed** from scope; the "ticket without receipt" criterion is replaced in section 6. |
| Batch send | None (the legacy batch endpoint is retired) | One HTTP request per installation, bounded per action run. |
| Device-side dedupe | `android.collapse_key` = opaque hash of the logical key | Reduces visible duplicates if a manual operator replay ever happens. It is not an exactly-once claim. |
| TTL | `android.ttl` = min(event validity remaining, 24 h) | Stale notices are dropped by FCM. Expiry is also rechecked before send. |

**Response mapping** (from the [FCM v1 ErrorCode reference](https://firebase.google.com/docs/reference/fcm/rest/v1/ErrorCode)):

| FCM result | Normalized adapter result | Side effect |
|---|---|---|
| 200 with `name` | `accepted(providerMessageId=name)` | — |
| 404 `UNREGISTERED` | `permanent_failure("token_unregistered")` | Deactivate installation until it re-registers |
| 403 `SENDER_ID_MISMATCH` | `permanent_failure("token_sender_mismatch")` | Deactivate installation (e.g. a token from the other environment's Firebase project) |
| 400 `INVALID_ARGUMENT` | `permanent_failure("provider_rejected")` | Deactivate only if FCM details identify the token; otherwise raise an operator alert, since the payload is a code bug |
| 429 `QUOTA_EXCEEDED` | `retryable_failure(retryAfterMs ≥ 60 000)` | Bounded by the Gate 4 attempt budget |
| 503 `UNAVAILABLE` | `retryable_failure(Retry-After)` | Bounded |
| 500 `INTERNAL` | `retryable_failure` with exponential backoff + jitter (Google's documented handling) | Bounded by the attempt budget. A rare duplicate is collapsed on-device by `collapse_key`. Owner chose best practice, 2026-12-04. |
| 401/403 on our service account (auth/permission) | `retryable_failure("provider_auth")`, long backoff | Operator alert. The channel kill switch is the remedy, not retries. |
| OAuth token mint fails (FCM never called) | `retryable_failure("provider_auth_unavailable")` | Definitely not dispatched |
| Network error/timeout after the FCM request starts | `unknown` | Not resent |

### 3.2 Payload and on-device display

The message is a data-only FCM message with `android.priority: "high"`, following the Expo [direct FCM guide](https://docs.expo.dev/push-notifications/sending-notifications-custom/). All values are strings:

`{ title, body, channelId: "relationship_updates", cbInboxItemId, route }`

- `title`/`body` are the fixed G4 template strings for the frozen `titleKey`/`bodyKey`. There is no interpolation, name, message text, emoji, date, or health value.
- `route` ∈ {`messages`, `settings`} from the frozen render payload.
- `cbInboxItemId` is an opaque Convex ID. The app fetches the item only after Clerk/Convex authorization.
- **Must be proven in G6.6:** that a data-only message is displayed by `expo-notifications` with the app backgrounded and swiped away, and that the tap reaches `getLastNotificationResponseAsync`. If it isn't, fall back to an FCM `notification` block with `android.notification.channel_id` and the same opaque `data`. Record which one ships.
- Android channel `relationship_updates`: default importance, `lockscreenVisibility: PRIVATE` for defence in depth even though the copy is generic.

### 3.3 iOS behaviour

- `expo-notifications` plugin with `enableRemoteNotifications: false`, so the plugin never adds `aps-environment` and the free Personal Team can sign the IPA. Add a source test that fails if the entitlement appears. The CI IPA job also asserts the built app has no `aps-environment`.
- On iOS the app never requests notification permission, never calls `getDevicePushTokenAsync`, and hides the push opt-in. The server rejects `platform: "ios"` registration in this gate.
- No local scheduled notifications on either platform.

## 4. Environments and credentials

- **One Firebase project, `cb-connect-495719`** (owner choice, 2026-12-04), with Android apps `tech.builtbynaki.cbconnect` and `tech.builtbynaki.cbconnect.beta`. Cross-environment isolation comes from the server-side environment check on registration, not from sender IDs. Send-only service account `cb-connect-fcm-sender` (role `roles/firebasecloudmessaging.admin`). Its key and `google-services.json` are kept on the production host in `~/.config/cb-connect/` (0700/0600), outside git.
- **Server credential:** the FCM service-account JSON (role limited to Firebase Cloud Messaging sending) goes in a Convex environment variable per deployment, `CB_FCM_SERVICE_ACCOUNT_JSON`. It is set by the owner via `scripts/convex-safe-exec`. It is never in git, CI logs, evidence, or chat. Access tokens are minted per action run (RS256 JWT → `oauth2.googleapis.com/token`) and never persisted.
- **App config:** each environment's `google-services.json` is supplied at build time through `CB_ANDROID_GOOGLE_SERVICES_JSON` (a file path, like the signing inputs). `app.config.ts` sets `android.googleServicesFile` only when the variable is present. `build-android-release.mjs` requires it and checks that its `package_name` matches the selected profile. It is kept out of git. The JS-only CI bundle job doesn't need it.
- The server rejects a registration whose declared environment differs from the deployment's (`CB_CONNECT_DEPLOYMENT_ENVIRONMENT`, or reuse of the existing identity marker).

## 5. Tasks

One task = one test-first → implement → pass → commit cycle. Run them in order unless noted. Convex tasks follow `convex/_generated/ai/guidelines.md`. Run commands with system Node 22 (`PATH=/usr/bin:$PATH`); CI remains the Node 20 authority for root code.

| ID | Task | Files (main) | Verification |
|---|---|---|---|
| **G6.0** | **Contract amendments (docs only).** G4-EVENT-V1.1: add `push` to `allowedChannels` for the five relationship events only. G6-PUSH-FCM-V1: the section 3.1 declaration. Make `accepted` terminal for no-receipt adapters. Record decision-register entries for section 1 (D-014 amendment: xtool/SideStore, no stores) and a new entry for the provider choice. Add a vendor-register entry for Google Firebase (FCM). | `docs/notifications/*.md`, `docs/decisions/major-release-decision-register.md`, `docs/privacy/vendor-register.md` (new), `docs/privacy/mobile-data-flow.md` (new) | Owner/privacy review of the diff |
| **G6.1** | **Catalog and policy.** Add `push` to the five definitions. Extend `authorizeNotificationProjection` (or add a sibling `authorizeNotificationDispatch`) so push needs: push channel flag, `notificationControls` channel `push` not denied, purpose not denied, purpose `pushEnabled`, active installation, current source, and cohort membership. Health events must still deny push. | `convex/_helpers/notificationTypes.ts`, `notificationPolicy.ts` (+ tests) | `npx vitest run convex/_helpers/notificationTypes.test.ts convex/_helpers/notificationPolicy.test.ts convex/_helpers/notificationDelivery.test.ts` |
| **G6.2** | **Installations and preference (backend).** Add a `pushInstallations` table (`userId`, `installationId`, `platform`, `environment`, `token`, `tokenVersion`, `state`, `deactivatedReason?`, timestamps; indexes by installation, user+state, token). Add optional `pushEnabled` to `notificationPreferences` (absent = off; no backfill). Public mutations: `registerMyPushInstallation`, `unregisterMyPushInstallation`, and `setMyPreference` accepting `pushEnabled`. Public query `getMyPushAvailability` (server-derived; never returns tokens). Re-registering an installation under another user deactivates the previous binding. A token held by another installation is moved, not duplicated. iOS and environment mismatches are rejected. | `convex/schema.ts`, `convex/mutations/pushDevices.ts`, `convex/queries/pushDevices.ts`, `convex/mutations/notifications.ts` (+ tests) | `npx vitest run convex/mutations/pushDevices.test.ts convex/mutations/notifications.test.ts`; tests cover register/rotate/sign-out/user switch/duplicate token/env mismatch/iOS reject/no token leakage |
| **G6.3** | **Push delivery records.** Add a push variant to the delivery and attempt storage validators (destination ID/version, provider message ID). In `projectInAppInTransaction`, after inbox persistence, create one `pending` push delivery per active installation when G6.1 allows it. This is idempotent on the logical key. Cancellation and source supersession must cover push deliveries too. | `convex/schema.ts`, `convex/_helpers/notificationDelivery.ts`, `convex/internal/notificationDelivery.ts` (+ tests) | `npx vitest run convex/internal/notificationDelivery.test.ts convex/_helpers/notificationDelivery.test.ts`; replay creates no duplicates; health events create none; flag-off creates none |
| **G6.4** | **FCM sender.** `convex/actions/pushFcm.ts` (`internalAction`): claim a bounded batch, then recheck eligibility in a mutation (preference, membership/source current, expiry, installation active and version unchanged, controls, cohort) and mark `dispatchStartedAt`. Then mint the OAuth token, send, and record the normalized result in a mutation. Wire claiming into the existing reconciler cron (push state pages) instead of a new scheduler. Use injected `fetch`/clock for tests. | `convex/actions/pushFcm.ts`, `convex/_helpers/fcm.ts` (pure mapping + JWT), `convex/internal/notificationReconciler.ts` (+ tests) | `npx vitest run convex/actions/pushFcm.test.ts convex/_helpers/fcm.test.ts convex/internal/notificationReconciler.test.ts`; cover every row of the 3.1 mapping, timeout → `unknown` with no resend, deactivated token gets no further attempt, opt-out between claim and send → suppressed, payload snapshot has no variable content |
| **G6.5** | **Mobile registration.** Add `expo-notifications` (plugin with `enableRemoteNotifications: false`, Android icon/colour), a per-install `installationId` (expo-crypto UUID in SecureStore), a `relationship_updates` channel, and a contextual opt-in in Settings shown only when `getMyPushAvailability` allows it on Android. The permission request comes only from that tap. The app registers the token and listens for token changes (`addPushTokenListener`). Unregister runs before Clerk `signOut` (best effort; the server-side user-switch rule is the backstop). Update the API inventory and contract parity. | `apps/mobile/app.config.ts`, `apps/mobile/src/notifications/deviceRegistration.ts`, `features/settings/Settings.tsx`, `components/SanctuaryShell.tsx`, `src/convex/api.*`, `packages/contracts` (+ tests) | `npm run mobile:test -- deviceRegistration settings api.inventory`; `npm run mobile:typecheck`; `npm run mobile:doctor`; a test asserts the resolved iOS config has no `aps-environment` |
| **G6.6** | **Tap handling / deep links.** Accept only `cbInboxItemId` + allowlisted `route`. Handle foreground, background, and terminated launch (`getLastNotificationResponseAsync`). When signed out, revoked, from another user, or stale, go to the inbox (or sign-in) with no content. Fetch the item only after auth. Clear the badge/notification only after the authorized inbox transition. Prove the data-only display/tap behaviour from 3.2 on a device. | `apps/mobile/src/notifications/notificationLinks.ts`, `src/app/_layout.tsx` (+ tests) | `npm run mobile:test -- notificationLinks`; the device check is recorded in G6.8 |
| **G6.7** | **Kill switch and runbooks.** Add the master flag `CB_CONNECT_PUSH_V1` (default off) and the kill switch `notificationControls` `{scope: "channel", key: "push"}`. Both take effect at the next pre-send recheck and also hide the opt-in UI. No cohort mechanism: the cohort is the two owner-known users (D-015, 2026-12-04). APK channel: alpha GitHub pre-release (owner is publishing it alongside the IPA). Deploy the backend (flags off) before the APK; old APKs are unaffected. | `convex/_helpers/notificationPolicy.ts`, `docs/runbooks/push-disable.md`, `docs/runbooks/mobile-apk-rollout.md`, `apps/mobile/scripts/build-android-release.mjs` | Unit tests for flag/kill-switch denial; rehearsal on the synthetic deployment: enable → send → kill switch → zero further attempts → re-enable |
| **G6.8** | **Device qualification.** Android: a physical device (required) plus an emulator with Play services. Cover permission granted/denied/revoked in system settings, channel disabled, lock-screen preview locked/unlocked, foreground/background/terminated tap, sign-out/user switch, uninstall/reinstall (`UNREGISTERED` → deactivate), token rotation, kill switch. iPhone (xtool install of the synthetic IPA): sign-in, inbox works, no permission prompt, no push opt-in shown, renewal after re-sign keeps the session. | `docs/testing/push-device-matrix.md`, `apps/mobile/.maestro/push-inbox.yaml` | Every matrix cell has evidence or an owned blocker; evidence under `docs/evidence/push-gate-6/` |
| **G6.9** | **Production enablement (approved 2026-12-04).** Set `CB_FCM_SERVICE_ACCOUNT_JSON` and `CB_CONNECT_PUSH_V1=true` on production after G6.1–G6.8 pass on synthetic. Production APK built with the production profile and `google-services.json`. | Ops only | Readiness, function spec, first real push to each of the two users recorded |
| **G6.10** | **iPhone (and any browser) via Web Push.** Free route for iPhone with no Apple Developer account: the CB Connect website added to the Home Screen (iOS 16.4+) receives standard Web Push (VAPID). Same `push` channel and preference; the installation record gains `transport: "fcm" \| "webpush"` with the subscription endpoint/keys instead of a token. Add a web manifest (`display: standalone`), a service worker that shows the fixed copy and opens the authorized inbox, and a contextual opt-in button in web Settings. The sender adds an aes128gcm/VAPID path (node action, `web-push` library). Endpoints are allowlisted to known push services, and a 404/410 response deactivates the subscription. The subscription is rechecked on every app launch (iOS has no `pushsubscriptionchange`). VAPID keys go in Convex env and the private key on the host in `~/.config/cb-connect/`. | `public/manifest.webmanifest`, `public/sw.js`, `components/notifications/*`, `convex/actions/pushWeb.ts` (+ tests) | Unit tests for transport mapping and endpoint allowlist; iPhone Home Screen install receives a relationship notice and the tap opens the inbox |

Parallelism: G6.5 can start after G6.2's public API shape is frozen. G6.6 follows G6.5. Everything else is sequential.

## 6. Hard success criteria (Gate 6, adapted)

- Permission requested without the contextual opt-in tap: **0**. Permission requested on iOS: **0**.
- Push attempts after purpose/channel opt-out, sign-out/user switch, kill switch, expiry, link revocation, or stale source: **0**.
- Push for any health or inferred-health event: **0**.
- More than one dispatched attempt for a logical delivery whose earlier attempt was `accepted` or `unknown`: **0**.
- Push payload or URL containing names, message text, emoji, dates, or health values: **0** (enforced by a payload snapshot test).
- Further attempts to an installation after `UNREGISTERED`/`SENDER_ID_MISMATCH`, before it re-registers: **0**.
- Every push delivery reaches a recorded terminal or `unknown` outcome within the claim deadline. No silent `pending` past expiry.
- Server-side push processing success (excluding provider outage) ≥ 99.9% over the observation window. FCM/device delivery is not promised and never reported as `delivered`.
- `aps-environment` present in any IPA: **0**.

## 7. Rollout and rollback

Synthetic deployment + `.beta` APK → staff cohort on production → invited cohort → all, each after a full observation window (D-015). **Stop and set the kill switch** on: any cross-user tap destination, any non-generic preview, a duplicate visible notice traced to resend, or a credential exposure (also rotate the service-account key). Rollback = kill switch + `CB_CONNECT_PUSH_V1=false`. Withdraw the pre-release APK if needed. The inbox keeps working throughout. No schema rollback is needed; all fields are additive or optional.

## 8. Open items for the owner

1. ~~D-012 / production Gate 4 flags~~ — resolved 2026-12-04 (D-012 notification retention, D-019 exposure; flags on). Push still needs its own G6.9 enablement.
2. ~~APK release location~~ — owner is publishing an alpha GitHub pre-release with the APK and IPA.
3. ~~Firebase~~ — set up 2026-12-04 on `cb-connect-495719` (section 4).
4. ~~FCM 500~~ — retry with backoff (section 3.1).
5. ~~D-015~~ — the cohort is two owner-known users; no staged percentages.

## 9. Approval record

Approved by the sole owner in the Gate 6 coordinating conversation on 2026-12-04: the whole plan (G6.0–G6.10), including production enablement for the two-person cohort and Firebase setup by the agent on `cb-connect-495719`.

## 10. Execution log

| Date | Item | Result |
|---|---|---|
| 2026-12-04 | Firebase | `cb-connect-495719`: FCM + Firebase APIs enabled, Android apps `tech.builtbynaki.cbconnect` and `.beta` created, send-only SA `cb-connect-fcm-sender` (`roles/firebasecloudmessaging.admin`). OAuth + FCM `validate_only` smoke test: credential valid; an invalid token returns 400 `INVALID_ARGUMENT` with `fieldViolations: message.token` (matches the mapper). |
| 2026-12-04 | G6.0–G6.4 backend | `dd3316a`: catalog V1.1, policy, installations, push deliveries/attempts, FCM + Web Push dispatch, sweep cron. 970 root tests pass, including 13 end-to-end push lifecycle tests. |
| 2026-12-04 | G6.5–G6.6 mobile | `495a196`: contextual opt-in, token upkeep, tap routing, unregister before sign-out. 324 mobile tests pass. **Finding:** installed `expo-notifications` 57.0.26 has no `enableRemoteNotifications` option, and `@clerk/expo` adds Sign in with Apple. Both entitlements block free Personal Team signing. A config plugin now strips both, and resolved iOS entitlements are `{}`. Expo Doctor reports only pre-existing patch drift (`expo`, `expo-router`, `expo-sharing`). |
| 2026-12-04 | G6.10 web | `f4ba816`: manifest, apple-icon, service worker, Settings Web Push opt-in. `next build` passes. |
| 2026-12-04 | Production credentials | `CB_FCM_SERVICE_ACCOUNT_JSON` and `CB_WEBPUSH_VAPID_*` set via `convex-safe-exec`; `CB_CONNECT_PUSH_V1` left unset until the code deploys. Kill-switch runbook: `docs/runbooks/push-disable.md`. |
