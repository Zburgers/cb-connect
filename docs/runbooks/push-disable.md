# Runbook: disable or re-enable push (Gate 6)

Push is one channel on the Gate 4 notification core. Turning it off never affects the in-app inbox. Every send rechecks these switches immediately before contacting FCM or a Web Push service, so a change takes effect at the next dispatch. Work already accepted by a provider cannot be recalled.

All commands run on the production host from a CB Connect checkout. The deploy key is in `~/.config/cb-connect/convex-prod-deploy-key` (0600). Never print it.

```sh
prod() {
  env -u CONVEX_DEPLOYMENT CB_CONNECT_CONVEX_CREDENTIAL_CLASS=production \
    CB_CONNECT_PROTECTED_EXECUTION=1 \
    CONVEX_DEPLOY_KEY="$(cat ~/.config/cb-connect/convex-prod-deploy-key)" \
    bash scripts/convex-safe-exec production -- "$@"
}
```

## Fastest stop: master flag

```sh
prod env set CB_CONNECT_PUSH_V1 false     # stop all push; hides the opt-in UI
prod env set CB_CONNECT_PUSH_V1 true      # resume
```

Pending push deliveries are suppressed (terminal) at their next dispatch. They are not resent after re-enabling.

## Channel kill switch (versioned, auditable)

Insert or remove the `notificationControls` row `{ scope: "channel", key: "push" }` from the Convex dashboard (Data → `notificationControls`) with `version`, `operatorReference` (who/why) and `updatedAt`. Its presence denies push. `{ scope: "purpose", key: "partner_message" }` (etc.) denies one notice type on every channel, and `{ scope: "global", key: "delivery" }` denies all notification delivery.

## Credential compromise

1. Set `CB_CONNECT_PUSH_V1=false`.
2. FCM: in Google Cloud project `cb-connect-495719` → IAM → Service accounts → `cb-connect-fcm-sender`, delete the leaked key, create a new one, store it at `~/.config/cb-connect/fcm-service-account.json` (0600), and set `CB_FCM_SERVICE_ACCOUNT_JSON` with `prod env set CB_FCM_SERVICE_ACCOUNT_JSON --from-file <compact-json-file>`. Delete the temp file.
3. Web Push: rotating VAPID keys invalidates every browser subscription. Users must turn push on again from Settings.
4. Re-enable the flag.

## Rehearsal record

| Date | Environment | Steps | Result |
|---|---|---|---|
| 2026-12-04 | Unit/integration (`convex/internal/pushDelivery.test.ts`) | Kill switch set after enqueue → dispatch | Suppressed, zero provider calls |
