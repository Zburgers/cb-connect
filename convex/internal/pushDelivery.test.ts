import { generateKeyPairSync } from "node:crypto";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { api } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import { seedActiveCouple } from "../test.fixtures";

const sweepRef = makeFunctionReference<"mutation">("internal/pushDelivery:sweep");
const registerRef = makeFunctionReference<"mutation">(
  "mutations/pushDevices:registerMyPushInstallation",
);
const unregisterRef = makeFunctionReference<"mutation">(
  "mutations/pushDevices:unregisterMyPushInstallation",
);
const setPushPreferenceRef = makeFunctionReference<"mutation">(
  "mutations/pushDevices:setMyPushPreference",
);
const pushStateRef = makeFunctionReference<"query">("queries/pushDevices:getMyPushState");

const INSTALLATION = "0f8b6c1e-6a4e-4d1b-9a7e-3c2d1e0f9a8b";
const PRIVATE_BODY = "private-chat-text-must-never-reach-a-push-provider";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const SERVICE_ACCOUNT = JSON.stringify({
  client_email: "sender@cb-test.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  project_id: "cb-connect-test",
});

type FcmBehaviour = () => Response | Promise<Response>;
let fcmCalls: Array<{ url: string; body: unknown }> = [];
let fcmBehaviour: FcmBehaviour[] = [];

function enablePush() {
  vi.stubEnv("CB_CONNECT_NOTIFICATION_OUTBOX_V1", "true");
  vi.stubEnv("CB_CONNECT_NOTIFICATION_PROJECTION_V1", "true");
  vi.stubEnv("CB_CONNECT_NOTIFICATION_DELIVERY_V1", "true");
  vi.stubEnv("CB_CONNECT_NOTIFICATION_INBOX_V1", "true");
  vi.stubEnv("CB_CONNECT_PUSH_V1", "true");
  vi.stubEnv("CB_CONNECT_BACKEND_DEPLOYMENT", "dev:hallowed-hummingbird-284");
  vi.stubEnv("CB_FCM_SERVICE_ACCOUNT_JSON", SERVICE_ACCOUNT);
}

beforeEach(() => {
  fcmCalls = [];
  fcmBehaviour = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(JSON.stringify({ access_token: "test-access", expires_in: 3600 }), {
          status: 200,
        });
      }
      if (url.startsWith("https://fcm.googleapis.com/v1/projects/cb-connect-test/messages:send")) {
        fcmCalls.push({ url, body: JSON.parse(String(init?.body)) });
        const next = fcmBehaviour.shift();
        return next
          ? await next()
          : new Response(JSON.stringify({ name: `projects/cb-connect-test/messages/${fcmCalls.length}` }), {
              status: 200,
            });
      }
      throw new Error(`Unexpected fetch ${url}`);
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  enablePush();
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  const couple = await seedActiveCouple(t);
  await couple.asPartner.mutation(registerRef, {
    installationId: INSTALLATION,
    platform: "android",
    transport: "fcm",
    environment: "synthetic",
    token: "partner-fcm-token-1",
  });
  await couple.asPartner.mutation(setPushPreferenceRef, {
    purpose: "partner_message",
    pushEnabled: true,
  });
  return { t, ...couple };
}

async function sendMessage(asPrimary: Awaited<ReturnType<typeof setup>>["asPrimary"]) {
  return await asPrimary.mutation(api.mutations.messages.send, { body: PRIVATE_BODY });
}

async function drain(t: Awaited<ReturnType<typeof setup>>["t"]) {
  await t.finishAllScheduledFunctions(() => vi.runAllTimers());
}

async function pushRows(t: Awaited<ReturnType<typeof setup>>["t"]) {
  return await t.run(async (ctx) => ({
    deliveries: await ctx.db.query("notificationPushDeliveries").take(20),
    attempts: await ctx.db.query("notificationPushAttempts").take(20),
    installations: await ctx.db.query("pushInstallations").take(20),
    inbox: await ctx.db.query("notificationInboxItems").take(20),
  }));
}

describe("G6 push delivery lifecycle", () => {
  test("a message reaches the partner's device once with generic copy and an opaque inbox ID", async () => {
    const { t, asPrimary, partnerId } = await setup();
    await sendMessage(asPrimary);
    await drain(t);

    const rows = await pushRows(t);
    expect(rows.inbox).toHaveLength(1);
    expect(rows.deliveries).toHaveLength(1);
    expect(rows.deliveries[0]).toMatchObject({
      recipientUserId: partnerId,
      channel: "push",
      state: "accepted",
      providerOutcome: "accepted",
      providerMessageId: "projects/cb-connect-test/messages/1",
      attemptCount: 1,
    });
    expect(rows.attempts).toHaveLength(1);
    expect(fcmCalls).toHaveLength(1);
    expect(fcmCalls[0].body).toEqual({
      message: {
        token: "partner-fcm-token-1",
        data: {
          title: "Message activity",
          body: "Open messages to view current chat activity.",
          channelId: "relationship_updates",
          route: "messages",
          cbInboxItemId: String(rows.inbox[0]._id),
        },
        android: expect.objectContaining({ priority: "HIGH" }),
      },
    });
    expect(JSON.stringify(fcmCalls)).not.toContain(PRIVATE_BODY);
    expect(JSON.stringify(rows.deliveries)).not.toContain("partner-fcm-token-1");

    // Replays and the sweep never send again.
    await t.mutation(sweepRef, {});
    await drain(t);
    expect(fcmCalls).toHaveLength(1);
  });

  test("no push without the master flag, the purpose opt-in, or an active installation", async () => {
    const { t, asPrimary, asPartner } = await setup();
    vi.stubEnv("CB_CONNECT_PUSH_V1", "false");
    await sendMessage(asPrimary);
    await drain(t);
    expect((await pushRows(t)).deliveries).toHaveLength(0);

    vi.stubEnv("CB_CONNECT_PUSH_V1", "true");
    await asPartner.mutation(setPushPreferenceRef, { purpose: "partner_message", pushEnabled: false });
    await sendMessage(asPrimary);
    await drain(t);
    expect((await pushRows(t)).deliveries).toHaveLength(0);

    await asPartner.mutation(setPushPreferenceRef, { purpose: "partner_message", pushEnabled: true });
    await asPartner.mutation(unregisterRef, { installationId: INSTALLATION });
    await sendMessage(asPrimary);
    await drain(t);
    const rows = await pushRows(t);
    expect(rows.deliveries).toHaveLength(0);
    expect(rows.inbox.length).toBeGreaterThan(0);
    expect(fcmCalls).toHaveLength(0);
  });

  test("the kill switch set after enqueue suppresses the send at the pre-dispatch recheck", async () => {
    const { t, asPrimary } = await setup();
    await sendMessage(asPrimary);
    // Run only the projection; the dispatch is scheduled but not yet run.
    vi.runOnlyPendingTimers();
    await t.finishInProgressScheduledFunctions();
    const pending = await pushRows(t);
    expect(pending.deliveries).toHaveLength(1);
    expect(pending.deliveries[0].state).toBe("pending");

    await t.run(async (ctx) => {
      await ctx.db.insert("notificationControls", {
        scope: "channel",
        key: "push",
        version: 1,
        operatorReference: "test-kill-switch",
        updatedAt: Date.now(),
      });
    });
    await drain(t);
    const rows = await pushRows(t);
    expect(rows.deliveries[0]).toMatchObject({ state: "suppressed", eligibility: "suppressed" });
    expect(fcmCalls).toHaveLength(0);
  });

  test("UNREGISTERED deactivates the token and later notices skip it until re-registration", async () => {
    const { t, asPrimary } = await setup();
    fcmBehaviour.push(
      () =>
        new Response(
          JSON.stringify({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }),
          { status: 404 },
        ),
    );
    await sendMessage(asPrimary);
    await drain(t);
    let rows = await pushRows(t);
    expect(rows.deliveries[0]).toMatchObject({
      state: "failed_permanent",
      errorCode: "destination_invalid",
    });
    expect(rows.installations[0]).toMatchObject({
      state: "inactive",
      deactivatedReason: "token_unregistered",
    });

    await sendMessage(asPrimary);
    await drain(t);
    rows = await pushRows(t);
    expect(rows.deliveries).toHaveLength(1);
    expect(fcmCalls).toHaveLength(1);
  });

  test("a network failure after dispatch starts is unknown and never resent", async () => {
    const { t, asPrimary } = await setup();
    fcmBehaviour.push(() => {
      throw new TypeError("socket hang up");
    });
    await sendMessage(asPrimary);
    await drain(t);
    await t.mutation(sweepRef, {});
    await drain(t);
    const rows = await pushRows(t);
    expect(rows.deliveries[0]).toMatchObject({ state: "unknown", providerOutcome: "unknown" });
    expect(fcmCalls).toHaveLength(1);
  });

  test("a 503 retries with backoff and succeeds on a later attempt with the same logical key", async () => {
    const { t, asPrimary } = await setup();
    fcmBehaviour.push(() => new Response("{}", { status: 503, headers: { "Retry-After": "1" } }));
    await sendMessage(asPrimary);
    await drain(t);
    const rows = await pushRows(t);
    expect(rows.deliveries).toHaveLength(1);
    expect(rows.deliveries[0]).toMatchObject({ state: "accepted", attemptCount: 2 });
    expect(rows.attempts.map((a) => a.result?.kind).sort()).toEqual([
      "accepted",
      "retryable_failure",
    ]);
    expect(fcmCalls).toHaveLength(2);
  });

  test("registering the device for another user cancels the previous user's pending push", async () => {
    const { t, asPrimary } = await setup();
    await sendMessage(asPrimary);
    vi.runOnlyPendingTimers();
    await t.finishInProgressScheduledFunctions();
    // The primary signs in on the partner's phone before the send runs.
    await asPrimary.mutation(registerRef, {
      installationId: INSTALLATION,
      platform: "android",
      transport: "fcm",
      environment: "synthetic",
      token: "partner-fcm-token-1",
    });
    await drain(t);
    const rows = await pushRows(t);
    expect(rows.deliveries[0]).toMatchObject({ state: "cancelled" });
    expect(fcmCalls).toHaveLength(0);
  });

  test("a missing server credential retries and never reaches FCM", async () => {
    const { t, asPrimary } = await setup();
    vi.stubEnv("CB_FCM_SERVICE_ACCOUNT_JSON", "");
    await sendMessage(asPrimary);
    await drain(t);
    const rows = await pushRows(t);
    expect(["failed_permanent", "expired"]).toContain(rows.deliveries[0].state);
    expect(rows.deliveries[0].attemptCount).toBeGreaterThan(1);
    expect(fcmCalls).toHaveLength(0);
  });
});

describe("G6 push installation registration", () => {
  test("rejects iOS, environment mismatch, foreign endpoints and disabled push", async () => {
    const { asPartner } = await setup();
    const base = {
      installationId: "1a2b3c4d-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
      platform: "android" as const,
      transport: "fcm" as const,
      environment: "synthetic" as const,
      token: "another-token",
    };
    await expect(
      asPartner.mutation(registerRef, { ...base, platform: "ios" }),
    ).rejects.toThrow(/Native iOS push/);
    await expect(
      asPartner.mutation(registerRef, { ...base, environment: "production" }),
    ).rejects.toThrow(/environment/);
    await expect(
      asPartner.mutation(registerRef, {
        ...base,
        platform: "web",
        transport: "webpush",
        token: "https://evil.example/push",
        webPushKeys: { p256dh: "BNcR", auth: "tBHI" },
      }),
    ).rejects.toThrow(/Web Push/);
    vi.stubEnv("CB_CONNECT_PUSH_V1", "false");
    await expect(asPartner.mutation(registerRef, base)).rejects.toThrow(/not available/);
  });

  test("accepts an iPhone Home Screen Web Push subscription", async () => {
    const { t, asPrimary } = await setup();
    await asPrimary.mutation(registerRef, {
      installationId: "2b3c4d5e-2b3c-4d5e-8f90-1a2b3c4d5e6f",
      platform: "web",
      transport: "webpush",
      environment: "synthetic",
      token: "https://web.push.apple.com/QGuQyavXutnMHsSvo",
      webPushKeys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" },
    });
    const rows = await pushRows(t);
    expect(rows.installations.find((i) => i.platform === "web")).toMatchObject({
      transport: "webpush",
      state: "active",
    });
  });

  test("the state query reports availability and device registration without tokens", async () => {
    const { asPartner } = await setup();
    const state = await asPartner.query(pushStateRef, { installationId: INSTALLATION });
    expect(state).toMatchObject({ available: true, environment: "synthetic", deviceRegistered: true });
    expect(state.purposes).toContainEqual({
      purpose: "partner_message",
      inAppEnabled: true,
      pushEnabled: true,
    });
    expect(JSON.stringify(state)).not.toContain("partner-fcm-token-1");
  });

  test("health purposes cannot opt into push", async () => {
    const { asPartner } = await setup();
    await expect(
      asPartner.mutation(setPushPreferenceRef, { purpose: "late_status", pushEnabled: true }),
    ).rejects.toThrow(/not available/);
  });

  test("a token moving to a new installation deactivates the old one", async () => {
    const { t, asPartner } = await setup();
    await asPartner.mutation(registerRef, {
      installationId: "3c4d5e6f-3c4d-4e5f-9a0b-2b3c4d5e6f70",
      platform: "android",
      transport: "fcm",
      environment: "synthetic",
      token: "partner-fcm-token-1",
    });
    const rows = await pushRows(t);
    const old = rows.installations.find((i) => i.installationId === INSTALLATION);
    expect(old).toMatchObject({ state: "inactive", deactivatedReason: "token_moved" });
  });
});
