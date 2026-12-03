import { v } from "convex/values";

import {
  frozenRenderIdentityValidator,
  notificationAdapterResultValidator,
  type DeliveryErrorCode,
  type NotificationAdapterResult,
  type NotificationOperationalLimits,
  type NotificationTemplateBodyKey,
  type NotificationTemplateTitleKey,
} from "./notificationDelivery";

/**
 * G6-PUSH-V1. Push is one more channel on the Gate 4 core. The records below
 * hold only opaque identifiers, a destination version and normalized outcomes:
 * never rendered copy, health values, provider bodies or free-text errors.
 */

export const PUSH_ENABLED_ENV = "CB_CONNECT_PUSH_V1";
export const FCM_SERVICE_ACCOUNT_ENV = "CB_FCM_SERVICE_ACCOUNT_JSON";
export const BACKEND_DEPLOYMENT_ENV = "CB_CONNECT_BACKEND_DEPLOYMENT";
export const PRODUCTION_DEPLOYMENT = "prod:festive-malamute-715";

/** FCM v1 has no idempotency key and no receipts; `accepted` is terminal. */
export const PUSH_LIMITS: NotificationOperationalLimits = Object.freeze({
  version: "g4-limits-v1",
  maxBatchSize: 20,
  maxConcurrent: 5,
  maxAttempts: 5,
  leaseMs: 60_000,
  receiptDeadlineMs: 60_000,
  baseBackoffMs: 30_000,
  maxBackoffMs: 15 * 60_000,
  jitterRatio: 0.25,
});

/** A relationship notice older than this is no longer worth interrupting someone for. */
export const PUSH_VALIDITY_MS = 24 * 60 * 60_000;
export const FCM_REQUEST_TIMEOUT_MS = 15_000;
export const MAX_ACTIVE_INSTALLATIONS_PER_USER = 10;
export const MAX_PUSH_TOKEN_LENGTH = 4_096;

export const pushPlatformValidator = v.union(
  v.literal("android"),
  v.literal("ios"),
  v.literal("web"),
);
export type PushPlatform = "android" | "ios" | "web";

export const pushTransportValidator = v.union(v.literal("fcm"), v.literal("webpush"));
export type PushTransport = "fcm" | "webpush";

export const pushEnvironmentValidator = v.union(
  v.literal("synthetic"),
  v.literal("production"),
);
export type PushEnvironment = "synthetic" | "production";

export const pushDeactivationReasonValidator = v.union(
  v.literal("signed_out"),
  v.literal("user_switched"),
  v.literal("token_moved"),
  v.literal("token_unregistered"),
  v.literal("token_sender_mismatch"),
  v.literal("subscription_expired"),
  v.literal("device_disabled"),
);
export type PushDeactivationReason =
  | "signed_out"
  | "user_switched"
  | "token_moved"
  | "token_unregistered"
  | "token_sender_mismatch"
  | "subscription_expired"
  | "device_disabled";

export const webPushKeysValidator = v.object({
  p256dh: v.string(),
  auth: v.string(),
});

export const pushInstallationValidator = v.object({
  userId: v.id("users"),
  /** Client-generated random UUID, stable per app install or browser profile. */
  installationId: v.string(),
  platform: pushPlatformValidator,
  transport: pushTransportValidator,
  environment: pushEnvironmentValidator,
  /** FCM registration token or Web Push endpoint URL. Never returned to clients. */
  token: v.string(),
  webPushKeys: v.optional(webPushKeysValidator),
  tokenVersion: v.number(),
  state: v.union(v.literal("active"), v.literal("inactive")),
  deactivatedReason: v.optional(pushDeactivationReasonValidator),
  createdAt: v.number(),
  updatedAt: v.number(),
});

const pushDeliveryStateValidator = v.union(
  v.literal("pending"),
  v.literal("processing"),
  v.literal("accepted"),
  v.literal("retry_wait"),
  v.literal("failed_permanent"),
  v.literal("unknown"),
  v.literal("expired"),
  v.literal("suppressed"),
  v.literal("cancelled"),
);

const pushProviderOutcomeValidator = v.union(
  v.literal("none"),
  v.literal("accepted"),
  v.literal("retryable_failure"),
  v.literal("permanent_failure"),
  v.literal("unknown"),
);

const deliveryErrorCodeValidator = v.union(
  v.literal("timeout"),
  v.literal("rate_limited"),
  v.literal("transport_unavailable"),
  v.literal("provider_rejected"),
  v.literal("destination_invalid"),
  v.literal("authorization_revoked"),
  v.literal("expired"),
  v.literal("payload_invalid"),
  v.literal("internal_error"),
  v.literal("attempts_exhausted"),
);

export const notificationPushDeliveryValidator = v.object({
  eventId: v.id("notificationEvents"),
  inboxItemId: v.id("notificationInboxItems"),
  recipientUserId: v.id("users"),
  channel: v.literal("push"),
  installationId: v.id("pushInstallations"),
  /** Equals `String(installationId)`; the stable destination in the logical key. */
  stableDestinationId: v.string(),
  destinationVersion: v.string(),
  logicalKey: v.string(),
  notBefore: v.number(),
  expiresAt: v.number(),
  state: pushDeliveryStateValidator,
  eligibility: v.union(
    v.literal("eligible"),
    v.literal("expired"),
    v.literal("suppressed"),
    v.literal("cancelled"),
  ),
  providerOutcome: pushProviderOutcomeValidator,
  providerMessageId: v.optional(v.string()),
  attemptCount: v.number(),
  nextAttemptAt: v.optional(v.number()),
  claimGeneration: v.number(),
  leaseUntil: v.optional(v.number()),
  dispatchStartedAt: v.optional(v.number()),
  reviewAt: v.optional(v.number()),
  errorCode: v.optional(deliveryErrorCodeValidator),
  renderIdentity: frozenRenderIdentityValidator,
  createdAt: v.number(),
  updatedAt: v.number(),
});

export const notificationPushAttemptValidator = v.object({
  deliveryId: v.id("notificationPushDeliveries"),
  attemptOrdinal: v.number(),
  claimGeneration: v.number(),
  startedAt: v.number(),
  completedAt: v.optional(v.number()),
  destinationVersion: v.string(),
  result: v.optional(notificationAdapterResultValidator),
});

/** Fixed, reviewed G4 relationship copy (docs/notifications/template-review.md). */
export const pushCopy: Partial<
  Record<NotificationTemplateTitleKey | NotificationTemplateBodyKey, string>
> = Object.freeze({
  "g4.partner_linked.title": "Connection update",
  "g4.partner_linked.body": "Review your connection settings.",
  "g4.partner_message.title": "Message activity",
  "g4.partner_message.body": "Open messages to view current chat activity.",
  "g4.partner_nudge.title": "A nudge is ready",
  "g4.partner_nudge.body": "Open messages to see the nudge.",
  "g4.partner_chat_cleared.title": "Chat updated",
  "g4.partner_chat_cleared.body": "Open messages to see the current chat state.",
  "g4.connected_since_updated.title": "Connection setting updated",
  "g4.connected_since_updated.body": "Review settings for the current details.",
});

export const ANDROID_PUSH_CHANNEL_ID = "relationship_updates";

export type PushMessage = {
  title: string;
  body: string;
  route: "messages" | "settings";
  inboxItemId: string;
};

/**
 * Builds the only data that leaves Convex for a push: fixed copy, an
 * allowlisted route and an opaque inbox item ID.
 *
 * @throws Error when the frozen payload is not an approved relationship notice.
 */
export function buildPushMessage(args: {
  titleKey: NotificationTemplateTitleKey;
  bodyKey: NotificationTemplateBodyKey;
  route: string;
  inboxItemId: string;
}): PushMessage {
  const title = pushCopy[args.titleKey];
  const body = pushCopy[args.bodyKey];
  if (!title || !body) throw new Error("Push copy is not approved for this notice");
  if (args.route !== "messages" && args.route !== "settings") {
    throw new Error("Push route is not allowlisted");
  }
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(args.inboxItemId)) {
    throw new Error("Push inbox item ID is not opaque");
  }
  return { title, body, route: args.route, inboxItemId: args.inboxItemId };
}

export function deploymentEnvironment(deployment: string | undefined): PushEnvironment | null {
  if (!deployment) return null;
  if (deployment === PRODUCTION_DEPLOYMENT) return "production";
  if (deployment.startsWith("dev:")) return "synthetic";
  return null;
}

/** Deterministic opaque collapse key so a rare duplicate replaces, not stacks. */
export async function pushCollapseKey(logicalKey: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cb-push:${logicalKey}`)),
  );
  return Array.from(digest.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The FCM v1 HTTP request body. Data-only; all values are strings. */
export function buildFcmRequestBody(args: {
  token: string;
  message: PushMessage;
  collapseKey: string;
  ttlSeconds: number;
}) {
  const ttl = Math.max(0, Math.min(Math.floor(args.ttlSeconds), 24 * 60 * 60));
  return {
    message: {
      token: args.token,
      data: {
        title: args.message.title,
        body: args.message.body,
        channelId: ANDROID_PUSH_CHANNEL_ID,
        route: args.message.route,
        cbInboxItemId: args.message.inboxItemId,
      },
      android: {
        priority: "HIGH",
        ttl: `${ttl}s`,
        collapse_key: args.collapseKey,
      },
    },
  };
}

export type FcmOutcome = {
  result: NotificationAdapterResult;
  /** When set, the installation must stop receiving attempts. */
  deactivate?: PushDeactivationReason;
};

function retryAfterMs(header: string | null, minimumMs: number): number {
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.max(minimumMs, Math.min(Math.floor(seconds * 1000), 60 * 60_000));
    }
    const date = Date.parse(header);
    if (Number.isFinite(date)) {
      return Math.max(minimumMs, Math.min(date - Date.now(), 60 * 60_000));
    }
  }
  return minimumMs;
}

function fcmErrorCode(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const error = (body as { error?: { status?: unknown; details?: unknown } }).error;
  if (!error || typeof error !== "object") return null;
  if (Array.isArray(error.details)) {
    for (const detail of error.details) {
      if (
        detail &&
        typeof detail === "object" &&
        typeof (detail as { errorCode?: unknown }).errorCode === "string"
      ) {
        return (detail as { errorCode: string }).errorCode;
      }
    }
  }
  return typeof error.status === "string" ? error.status : null;
}

function fcmMentionsToken(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const error = (body as { error?: { message?: unknown; details?: unknown } }).error;
  if (!error || !Array.isArray(error.details)) return false;
  return error.details.some(
    (detail) =>
      detail &&
      typeof detail === "object" &&
      Array.isArray((detail as { fieldViolations?: unknown }).fieldViolations) &&
      ((detail as { fieldViolations: Array<{ field?: unknown }> }).fieldViolations).some(
        (violation) => violation.field === "message.token",
      ),
  );
}

/**
 * Maps an FCM v1 HTTP response to the normalized Gate 4 adapter result
 * (https://firebase.google.com/docs/reference/fcm/rest/v1/ErrorCode).
 */
export function mapFcmResponse(response: {
  status: number;
  body: unknown;
  retryAfter: string | null;
}): FcmOutcome {
  const { status, body } = response;
  if (status >= 200 && status < 300) {
    const name =
      body && typeof body === "object" && typeof (body as { name?: unknown }).name === "string"
        ? (body as { name: string }).name
        : undefined;
    return name ? { result: { kind: "accepted", providerMessageId: name } } : { result: { kind: "accepted" } };
  }
  const code = fcmErrorCode(body);
  if (status === 404 || code === "UNREGISTERED") {
    return {
      result: { kind: "permanent_failure", errorCode: "destination_invalid" },
      deactivate: "token_unregistered",
    };
  }
  if (code === "SENDER_ID_MISMATCH") {
    return {
      result: { kind: "permanent_failure", errorCode: "destination_invalid" },
      deactivate: "token_sender_mismatch",
    };
  }
  if (status === 400 || code === "INVALID_ARGUMENT") {
    return fcmMentionsToken(body)
      ? {
          result: { kind: "permanent_failure", errorCode: "destination_invalid" },
          deactivate: "token_unregistered",
        }
      : { result: { kind: "permanent_failure", errorCode: "payload_invalid" } };
  }
  if (status === 429 || code === "QUOTA_EXCEEDED") {
    return {
      result: {
        kind: "retryable_failure",
        errorCode: "rate_limited",
        retryAfterMs: retryAfterMs(response.retryAfter, 60_000),
      },
    };
  }
  if (status === 401 || status === 403) {
    // Our own credential or project permission; the request was rejected unsent.
    return {
      result: {
        kind: "retryable_failure",
        errorCode: "provider_rejected",
        retryAfterMs: 10 * 60_000,
      },
    };
  }
  if (status === 503 || status === 500 || code === "UNAVAILABLE" || code === "INTERNAL") {
    // Owner chose Google's documented handling: retry with backoff. The
    // collapse key keeps a rare duplicate from stacking on the device.
    return {
      result: {
        kind: "retryable_failure",
        errorCode: status === 500 ? "internal_error" : "transport_unavailable",
        retryAfterMs: retryAfterMs(response.retryAfter, 0),
      },
    };
  }
  return { result: { kind: "unknown", errorCode: "provider_rejected" } };
}

export type PushDispatchOutcome =
  | NotificationAdapterResult
  | { kind: "not_sent"; errorCode: DeliveryErrorCode };
