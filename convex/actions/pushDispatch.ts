"use node";

import { createSign } from "node:crypto";
import { v } from "convex/values";
import { makeFunctionReference } from "convex/server";
import webpush from "web-push";

import type { Id } from "../_generated/dataModel";
import { internalAction } from "../_generated/server";
import {
  FCM_REQUEST_TIMEOUT_MS,
  FCM_SERVICE_ACCOUNT_ENV,
  buildFcmRequestBody,
  mapFcmResponse,
  type PushDeactivationReason,
  type PushDispatchOutcome,
  type PushMessage,
} from "../_helpers/pushDelivery";
import { mapWebPushStatus } from "../_helpers/webPush";

type SendPlan =
  | { kind: "skip" }
  | {
      kind: "send";
      claimGeneration: number;
      attemptOrdinal: number;
      transport: "fcm" | "webpush";
      token: string;
      webPushKeys?: { p256dh: string; auth: string };
      collapseKey: string;
      ttlSeconds: number;
      message: PushMessage;
    };

const claimRef = makeFunctionReference<
  "mutation",
  { deliveryId: Id<"notificationPushDeliveries"> },
  SendPlan
>("internal/pushDelivery:claimForDispatch");

const recordRef = makeFunctionReference<
  "mutation",
  {
    deliveryId: Id<"notificationPushDeliveries">;
    claimGeneration: number;
    attemptOrdinal: number;
    outcome: PushDispatchOutcome;
    deactivate?: PushDeactivationReason;
  },
  null
>("internal/pushDelivery:recordDispatchResult");

type ServiceAccount = { client_email: string; private_key: string; project_id: string };

// Warm-instance cache only; access tokens are never persisted.
let cachedToken: { value: string; expiresAt: number; clientEmail: string } | null = null;

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env[FCM_SERVICE_ACCOUNT_ENV];
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (
      typeof parsed.client_email === "string" &&
      typeof parsed.private_key === "string" &&
      typeof parsed.project_id === "string" &&
      /^[a-z0-9-]{4,64}$/.test(parsed.project_id)
    ) {
      return parsed as ServiceAccount;
    }
  } catch {
    // Fall through: a malformed credential is treated as unavailable.
  }
  return null;
}

const base64url = (input: Buffer | string) => Buffer.from(input).toString("base64url");

async function fcmAccessToken(account: ServiceAccount): Promise<string | null> {
  const now = Date.now();
  if (
    cachedToken &&
    cachedToken.clientEmail === account.client_email &&
    cachedToken.expiresAt > now + 60_000
  ) {
    return cachedToken.value;
  }
  const iat = Math.floor(now / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat,
      exp: iat + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const assertion = `${header}.${claims}.${base64url(signer.sign(account.private_key))}`;
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      signal: AbortSignal.timeout(FCM_REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { access_token?: unknown; expires_in?: unknown };
    if (typeof body.access_token !== "string") return null;
    const ttlMs = typeof body.expires_in === "number" ? body.expires_in * 1000 : 3_000_000;
    cachedToken = { value: body.access_token, expiresAt: now + ttlMs, clientEmail: account.client_email };
    return body.access_token;
  } catch {
    return null;
  }
}

async function sendFcm(
  plan: Extract<SendPlan, { kind: "send" }>,
): Promise<{ outcome: PushDispatchOutcome; deactivate?: PushDeactivationReason }> {
  const account = readServiceAccount();
  if (!account) return { outcome: { kind: "not_sent", errorCode: "transport_unavailable" } };
  const accessToken = await fcmAccessToken(account);
  if (!accessToken) return { outcome: { kind: "not_sent", errorCode: "transport_unavailable" } };

  const body = buildFcmRequestBody({
    token: plan.token,
    message: plan.message,
    collapseKey: plan.collapseKey,
    ttlSeconds: plan.ttlSeconds,
  });
  let response: Response;
  try {
    response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(FCM_REQUEST_TIMEOUT_MS),
      },
    );
  } catch {
    // The request may have reached FCM; without an idempotency key this is unknown.
    return { outcome: { kind: "unknown", errorCode: "timeout" } };
  }
  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }
  if (response.status === 401 || response.status === 403) cachedToken = null;
  const mapped = mapFcmResponse({
    status: response.status,
    body: parsed,
    retryAfter: response.headers.get("retry-after"),
  });
  return { outcome: mapped.result, ...(mapped.deactivate ? { deactivate: mapped.deactivate } : {}) };
}

async function sendWebPush(
  plan: Extract<SendPlan, { kind: "send" }>,
): Promise<{ outcome: PushDispatchOutcome; deactivate?: PushDeactivationReason }> {
  const publicKey = process.env.CB_WEBPUSH_VAPID_PUBLIC_KEY;
  const privateKey = process.env.CB_WEBPUSH_VAPID_PRIVATE_KEY;
  const subject = process.env.CB_WEBPUSH_VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject || !plan.webPushKeys) {
    return { outcome: { kind: "not_sent", errorCode: "transport_unavailable" } };
  }
  try {
    const result = await webpush.sendNotification(
      { endpoint: plan.token, keys: plan.webPushKeys },
      JSON.stringify({
        title: plan.message.title,
        body: plan.message.body,
        route: plan.message.route,
        inboxItemId: plan.message.inboxItemId,
      }),
      {
        vapidDetails: { subject, publicKey, privateKey },
        TTL: plan.ttlSeconds,
        urgency: "high",
        topic: plan.collapseKey.slice(0, 24),
        timeout: FCM_REQUEST_TIMEOUT_MS,
      },
    );
    return mapWebPushStatus(result.statusCode, result.headers?.["retry-after"] ?? null);
  } catch (error) {
    const status =
      error && typeof error === "object" && typeof (error as { statusCode?: unknown }).statusCode === "number"
        ? (error as { statusCode: number }).statusCode
        : null;
    if (status === null) {
      // Network failure after the request may have started.
      return { outcome: { kind: "unknown", errorCode: "timeout" } };
    }
    const headers = (error as { headers?: Record<string, string> }).headers;
    return mapWebPushStatus(status, headers?.["retry-after"] ?? null);
  }
}

/** Sends one claimed push delivery. Never logs tokens, endpoints or copy. */
export const dispatch = internalAction({
  args: { deliveryId: v.id("notificationPushDeliveries") },
  returns: v.null(),
  handler: async (ctx, { deliveryId }) => {
    const plan = await ctx.runMutation(claimRef, { deliveryId });
    if (plan.kind !== "send") return null;
    const sent = plan.transport === "fcm" ? await sendFcm(plan) : await sendWebPush(plan);
    await ctx.runMutation(recordRef, {
      deliveryId,
      claimGeneration: plan.claimGeneration,
      attemptOrdinal: plan.attemptOrdinal,
      outcome: sent.outcome,
      ...(sent.deactivate ? { deactivate: sent.deactivate } : {}),
    });
    return null;
  },
});
