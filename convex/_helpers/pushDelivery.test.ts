import { describe, expect, test } from "vitest";

import { authorizePushDispatch, type PushDispatchRequest } from "./notificationPolicy";
import {
  buildFcmRequestBody,
  buildPushMessage,
  deploymentEnvironment,
  mapFcmResponse,
  pushCollapseKey,
} from "./pushDelivery";
import { isAllowedWebPushEndpoint } from "./pushState";
import { mapWebPushStatus } from "./webPush";

describe("G6 FCM response mapping", () => {
  test("acceptance keeps the provider message name and nothing else", () => {
    expect(
      mapFcmResponse({ status: 200, body: { name: "projects/p/messages/1" }, retryAfter: null }),
    ).toEqual({ result: { kind: "accepted", providerMessageId: "projects/p/messages/1" } });
  });

  test("UNREGISTERED and SENDER_ID_MISMATCH are permanent and deactivate the installation", () => {
    expect(
      mapFcmResponse({
        status: 404,
        body: { error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } },
        retryAfter: null,
      }),
    ).toEqual({
      result: { kind: "permanent_failure", errorCode: "destination_invalid" },
      deactivate: "token_unregistered",
    });
    expect(
      mapFcmResponse({
        status: 403,
        body: { error: { status: "PERMISSION_DENIED", details: [{ errorCode: "SENDER_ID_MISMATCH" }] } },
        retryAfter: null,
      }).deactivate,
    ).toBe("token_sender_mismatch");
  });

  test("an invalid token deactivates; any other invalid argument is a payload bug", () => {
    expect(
      mapFcmResponse({
        status: 400,
        body: {
          error: {
            status: "INVALID_ARGUMENT",
            details: [{ fieldViolations: [{ field: "message.token" }] }],
          },
        },
        retryAfter: null,
      }),
    ).toMatchObject({ deactivate: "token_unregistered" });
    expect(
      mapFcmResponse({ status: 400, body: { error: { status: "INVALID_ARGUMENT" } }, retryAfter: null }),
    ).toEqual({ result: { kind: "permanent_failure", errorCode: "payload_invalid" } });
  });

  test("quota, unavailable and internal errors retry with backoff and honor Retry-After", () => {
    expect(mapFcmResponse({ status: 429, body: null, retryAfter: "5" }).result).toEqual({
      kind: "retryable_failure",
      errorCode: "rate_limited",
      retryAfterMs: 60_000,
    });
    expect(mapFcmResponse({ status: 503, body: null, retryAfter: "120" }).result).toEqual({
      kind: "retryable_failure",
      errorCode: "transport_unavailable",
      retryAfterMs: 120_000,
    });
    expect(mapFcmResponse({ status: 500, body: null, retryAfter: null }).result).toEqual({
      kind: "retryable_failure",
      errorCode: "internal_error",
      retryAfterMs: 0,
    });
  });

  test("our own credential failures retry slowly instead of deactivating devices", () => {
    expect(mapFcmResponse({ status: 401, body: null, retryAfter: null })).toEqual({
      result: { kind: "retryable_failure", errorCode: "provider_rejected", retryAfterMs: 600_000 },
    });
  });

  test("an unexpected status is unknown, never blindly resent", () => {
    expect(mapFcmResponse({ status: 418, body: null, retryAfter: null }).result.kind).toBe("unknown");
  });
});

describe("G6 Web Push status mapping", () => {
  test("201 accepted, 404/410 expire the subscription, 429/5xx retry, 400/413 permanent", () => {
    expect(mapWebPushStatus(201, null).outcome).toEqual({ kind: "accepted" });
    expect(mapWebPushStatus(410, null)).toEqual({
      outcome: { kind: "permanent_failure", errorCode: "destination_invalid" },
      deactivate: "subscription_expired",
    });
    expect(mapWebPushStatus(404, null).deactivate).toBe("subscription_expired");
    expect(mapWebPushStatus(429, null).outcome.kind).toBe("retryable_failure");
    expect(mapWebPushStatus(502, "30").outcome).toEqual({
      kind: "retryable_failure",
      errorCode: "transport_unavailable",
      retryAfterMs: 30_000,
    });
    expect(mapWebPushStatus(413, null).outcome).toEqual({
      kind: "permanent_failure",
      errorCode: "payload_invalid",
    });
  });

  test("only known push services are accepted as endpoints", () => {
    expect(isAllowedWebPushEndpoint("https://web.push.apple.com/QGuQyavXutnMH")).toBe(true);
    expect(isAllowedWebPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isAllowedWebPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isAllowedWebPushEndpoint("http://web.push.apple.com/x")).toBe(false);
    expect(isAllowedWebPushEndpoint("https://evil.example/x")).toBe(false);
    expect(isAllowedWebPushEndpoint("https://web.push.apple.com.evil.example/x")).toBe(false);
    expect(isAllowedWebPushEndpoint("https://u:p@web.push.apple.com/x")).toBe(false);
    expect(isAllowedWebPushEndpoint("https://web.push.apple.com:8443/x")).toBe(false);
  });
});

describe("G6 payload privacy", () => {
  test("only fixed relationship copy, an allowlisted route and an opaque ID leave Convex", () => {
    const message = buildPushMessage({
      titleKey: "g4.partner_message.title",
      bodyKey: "g4.partner_message.body",
      route: "messages",
      inboxItemId: "k57abc123",
    });
    const body = buildFcmRequestBody({
      token: "device-token",
      message,
      collapseKey: "abcd",
      ttlSeconds: 999_999,
    });
    expect(body).toEqual({
      message: {
        token: "device-token",
        data: {
          title: "Message activity",
          body: "Open messages to view current chat activity.",
          channelId: "relationship_updates",
          route: "messages",
          cbInboxItemId: "k57abc123",
        },
        android: { priority: "HIGH", ttl: "86400s", collapse_key: "abcd" },
      },
    });
    for (const value of Object.values(body.message.data)) expect(typeof value).toBe("string");
  });

  test("health templates, unknown routes and non-opaque IDs are rejected", () => {
    expect(() =>
      buildPushMessage({
        titleKey: "g4.late_status.title",
        bodyKey: "g4.late_status.body",
        route: "periods",
        inboxItemId: "k57",
      }),
    ).toThrow(/not approved/);
    expect(() =>
      buildPushMessage({
        titleKey: "g4.partner_nudge.title",
        bodyKey: "g4.partner_nudge.body",
        route: "pain",
        inboxItemId: "k57",
      }),
    ).toThrow(/allowlisted/);
    expect(() =>
      buildPushMessage({
        titleKey: "g4.partner_nudge.title",
        bodyKey: "g4.partner_nudge.body",
        route: "messages",
        inboxItemId: "../../x?y=1",
      }),
    ).toThrow(/opaque/);
  });

  test("collapse keys are deterministic and opaque", async () => {
    const a = await pushCollapseKey('delivery:v1:["e","push","i"]');
    expect(a).toMatch(/^[0-9a-f]{24}$/);
    expect(await pushCollapseKey('delivery:v1:["e","push","i"]')).toBe(a);
    expect(await pushCollapseKey('delivery:v1:["e2","push","i"]')).not.toBe(a);
  });

  test("deployment environment is derived only from the backend identity", () => {
    expect(deploymentEnvironment("prod:festive-malamute-715")).toBe("production");
    expect(deploymentEnvironment("dev:hallowed-hummingbird-284")).toBe("synthetic");
    expect(deploymentEnvironment("prod:someone-else-1")).toBeNull();
    expect(deploymentEnvironment(undefined)).toBeNull();
  });
});

describe("G6 push dispatch authorization", () => {
  const allowed: PushDispatchRequest = {
    eventType: "partner_message.v1",
    purpose: "partner_message",
    recipientUserId: "users:2",
    currentRecipientUserId: "users:2",
    sourceCurrent: true,
    inAppEnabled: true,
    pushEnabled: true,
    installation: { userId: "users:2", active: true, environmentMatches: true },
    now: 1_000,
    expiresAt: 2_000,
    flags: { pushEnabled: true, deliveryEnabled: true },
    controls: {},
  };

  test("allows only when every gate passes", () => {
    expect(authorizePushDispatch(allowed)).toEqual({ allowed: true, reason: "allowed" });
  });

  test.each([
    [{ eventType: "late_status.v1", purpose: "late_status" }, "event_channel_denied"],
    [{ eventType: "assisted_period_start.v1", purpose: "assisted_period_start" }, "event_channel_denied"],
    [{ flags: {} }, "feature_disabled"],
    [{ controls: { channelDenied: true } }, "channel_denied"],
    [{ controls: { globalDenied: true } }, "global_denied"],
    [{ controls: { purposeDenied: true } }, "purpose_denied"],
    [{ pushEnabled: false }, "preference_disabled"],
    [{ inAppEnabled: false }, "preference_disabled"],
    [{ currentRecipientUserId: null }, "recipient_mismatch"],
    [{ sourceCurrent: false }, "stale_source"],
    [{ installation: null }, "destination_inactive"],
    [{ installation: { userId: "users:2", active: false, environmentMatches: true } }, "destination_inactive"],
    [{ installation: { userId: "users:9", active: true, environmentMatches: true } }, "destination_mismatch"],
    [{ installation: { userId: "users:2", active: true, environmentMatches: false } }, "destination_mismatch"],
    [{ now: 2_000 }, "expired"],
  ] as Array<[Partial<PushDispatchRequest>, string]>)("denies %o as %s", (override, reason) => {
    expect(authorizePushDispatch({ ...allowed, ...override })).toEqual({ allowed: false, reason });
  });
});
