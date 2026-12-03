import type { PushDeactivationReason, PushDispatchOutcome } from "./pushDelivery";

function retryAfterMs(header: string | null, minimumMs: number): number {
  const seconds = header === null ? NaN : Number(header);
  return Number.isFinite(seconds) && seconds >= 0
    ? Math.max(minimumMs, Math.min(Math.floor(seconds * 1000), 60 * 60_000))
    : minimumMs;
}

/**
 * Maps a Web Push service HTTP status (RFC 8030) to the normalized adapter
 * result. 404/410 mean the subscription is gone and must not be retried.
 */
export function mapWebPushStatus(
  status: number,
  retryAfter: string | null,
): { outcome: PushDispatchOutcome; deactivate?: PushDeactivationReason } {
  if (status >= 200 && status < 300) return { outcome: { kind: "accepted" } };
  if (status === 404 || status === 410) {
    return {
      outcome: { kind: "permanent_failure", errorCode: "destination_invalid" },
      deactivate: "subscription_expired",
    };
  }
  if (status === 429) {
    return {
      outcome: {
        kind: "retryable_failure",
        errorCode: "rate_limited",
        retryAfterMs: retryAfterMs(retryAfter, 60_000),
      },
    };
  }
  if (status === 400 || status === 413) {
    return { outcome: { kind: "permanent_failure", errorCode: "payload_invalid" } };
  }
  if (status === 401 || status === 403) {
    // VAPID credential problem on our side; the push service rejected it unsent.
    return {
      outcome: { kind: "retryable_failure", errorCode: "provider_rejected", retryAfterMs: 10 * 60_000 },
    };
  }
  if (status >= 500) {
    return {
      outcome: {
        kind: "retryable_failure",
        errorCode: "transport_unavailable",
        retryAfterMs: retryAfterMs(retryAfter, 0),
      },
    };
  }
  return { outcome: { kind: "unknown", errorCode: "provider_rejected" } };
}
