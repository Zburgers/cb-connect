import {
  notificationEventDefinitions,
  type NotificationEventType,
} from "./notificationTypes";
import {
  isEventChannelAllowed,
  type NotificationDeliveryChannel,
} from "./notificationDelivery";

export type NotificationPolicyFlags = {
  projectionEnabled?: boolean;
  deliveryEnabled?: boolean;
};

export type NotificationPolicyControls = {
  globalDenied?: boolean;
  channelDenied?: boolean;
  purposeDenied?: boolean;
};

export type NotificationPolicyDenial =
  | "external_channel_denied"
  | "event_channel_denied"
  | "content_not_approved"
  | "feature_disabled"
  | "global_denied"
  | "channel_denied"
  | "purpose_denied"
  | "purpose_mismatch"
  | "preference_disabled"
  | "recipient_mismatch"
  | "stale_source"
  | "stale_generation";

export type NotificationPolicyResult =
  | { allowed: true; reason: "allowed" }
  | { allowed: false; reason: NotificationPolicyDenial };

export type NotificationPolicyRequest = {
  eventType: NotificationEventType;
  purpose: (typeof notificationEventDefinitions)[NotificationEventType]["purpose"];
  channel: NotificationDeliveryChannel;
  recipientUserId: string;
  currentRecipientUserId: string | null;
  sourceAuthorityVersion: string;
  currentSourceAuthorityVersion: string | null;
  expectedGeneration: number;
  currentGeneration: number;
  purposeEnabled: boolean;
  /** D-011 approval is explicit and applies only to the Late event and copy. */
  lateContentApproved?: boolean;
  flags?: NotificationPolicyFlags;
  controls?: NotificationPolicyControls;
};

const deny = (reason: NotificationPolicyDenial): NotificationPolicyResult => ({
  allowed: false,
  reason,
});

/** Pure projection authorization; every absent execution flag is treated as false. */
export function authorizeNotificationProjection(
  request: NotificationPolicyRequest,
): NotificationPolicyResult {
  const definition = notificationEventDefinitions[request.eventType];
  if (request.channel !== "in_app") return deny("external_channel_denied");
  if (!isEventChannelAllowed(request.eventType, request.channel)) {
    return deny("event_channel_denied");
  }

  if (
    request.flags?.projectionEnabled !== true ||
    request.flags?.deliveryEnabled !== true
  ) {
    return deny("feature_disabled");
  }

  if (request.purpose !== definition.purpose) return deny("purpose_mismatch");
  if (request.eventType === "late_status.v1" && request.lateContentApproved !== true) {
    return deny("content_not_approved");
  }
  if (request.controls?.globalDenied === true) return deny("global_denied");
  if (request.controls?.channelDenied === true) return deny("channel_denied");
  if (request.controls?.purposeDenied === true) return deny("purpose_denied");
  if (!request.purposeEnabled) return deny("preference_disabled");
  if (
    !request.recipientUserId ||
    request.currentRecipientUserId === null ||
    request.recipientUserId !== request.currentRecipientUserId
  ) {
    return deny("recipient_mismatch");
  }
  if (
    !request.sourceAuthorityVersion ||
    request.currentSourceAuthorityVersion === null ||
    request.sourceAuthorityVersion !== request.currentSourceAuthorityVersion
  ) {
    return deny("stale_source");
  }
  if (
    !Number.isSafeInteger(request.expectedGeneration) ||
    request.expectedGeneration < 0 ||
    !Number.isSafeInteger(request.currentGeneration) ||
    request.currentGeneration < 0 ||
    request.expectedGeneration !== request.currentGeneration
  ) {
    return deny("stale_generation");
  }

  return { allowed: true, reason: "allowed" };
}

export type PushDispatchDenial =
  | "event_channel_denied"
  | "feature_disabled"
  | "global_denied"
  | "channel_denied"
  | "purpose_denied"
  | "purpose_mismatch"
  | "preference_disabled"
  | "recipient_mismatch"
  | "stale_source"
  | "destination_inactive"
  | "destination_mismatch"
  | "expired";

export type PushDispatchResult =
  | { allowed: true; reason: "allowed" }
  | { allowed: false; reason: PushDispatchDenial };

export type PushDispatchRequest = {
  eventType: NotificationEventType;
  purpose: (typeof notificationEventDefinitions)[NotificationEventType]["purpose"];
  recipientUserId: string;
  /** Null when the recipient no longer exists or has no role. */
  currentRecipientUserId: string | null;
  sourceCurrent: boolean;
  inAppEnabled: boolean;
  pushEnabled: boolean;
  installation: {
    userId: string;
    active: boolean;
    environmentMatches: boolean;
  } | null;
  now: number;
  expiresAt?: number;
  flags?: { pushEnabled?: boolean; deliveryEnabled?: boolean };
  controls?: NotificationPolicyControls;
};

/**
 * Pure G6 push authorization. It runs when a push delivery is created and
 * again immediately before every provider dispatch. Absent flags mean off.
 */
export function authorizePushDispatch(request: PushDispatchRequest): PushDispatchResult {
  const no = (reason: PushDispatchDenial): PushDispatchResult => ({ allowed: false, reason });
  const definition = notificationEventDefinitions[request.eventType];
  if (!isEventChannelAllowed(request.eventType, "push")) return no("event_channel_denied");
  if (request.flags?.pushEnabled !== true || request.flags?.deliveryEnabled !== true) {
    return no("feature_disabled");
  }
  if (request.purpose !== definition.purpose) return no("purpose_mismatch");
  if (request.controls?.globalDenied === true) return no("global_denied");
  if (request.controls?.channelDenied === true) return no("channel_denied");
  if (request.controls?.purposeDenied === true) return no("purpose_denied");
  if (!request.inAppEnabled || !request.pushEnabled) return no("preference_disabled");
  if (
    !request.recipientUserId ||
    request.currentRecipientUserId === null ||
    request.recipientUserId !== request.currentRecipientUserId
  ) {
    return no("recipient_mismatch");
  }
  if (!request.sourceCurrent) return no("stale_source");
  if (!request.installation || !request.installation.active) return no("destination_inactive");
  if (
    request.installation.userId !== request.recipientUserId ||
    !request.installation.environmentMatches
  ) {
    return no("destination_mismatch");
  }
  if (request.expiresAt !== undefined && request.expiresAt <= request.now) return no("expired");
  return { allowed: true, reason: "allowed" };
}
