import { v } from "convex/values";
import { makeFunctionReference } from "convex/server";

import type { Doc, Id } from "../_generated/dataModel";
import { internalMutation } from "../_generated/server";
import type { MutationCtx } from "../_generated/server";
import {
  calculateRetryDeadline,
  claimExternalDelivery,
  isEventChannelAllowed,
  isValidDeliveryState,
  makeDeliveryIdempotencyKey,
  markDeliveryDispatchStarted,
  notificationAdapterResultValidator,
  recoverExpiredDeliveryClaim,
  type FrozenRenderIdentity,
  type NotificationDeliveryRecord,
} from "../_helpers/notificationDelivery";
import { authorizePushDispatch } from "../_helpers/notificationPolicy";
import { isNotificationSourceCurrent } from "../_helpers/notificationSourceReader";
import { renderFrozen } from "../_helpers/notificationTemplates";
import {
  PUSH_LIMITS,
  PUSH_VALIDITY_MS,
  buildPushMessage,
  pushCollapseKey,
  pushDeactivationReasonValidator,
  webPushKeysValidator,
} from "../_helpers/pushDelivery";
import {
  activeInstallationsForUser,
  currentPushEnvironment,
  hasNotificationControl,
  isPushChannelAvailable,
  pushFlagsEnabled,
} from "../_helpers/pushState";

export const dispatchPushRef = makeFunctionReference<
  "action",
  { deliveryId: Id<"notificationPushDeliveries"> },
  null
>("actions/pushDispatch:dispatch");

const SWEEP_PAGE = 20;
const PENDING_GRACE_MS = 60_000;
const MAX_PROVIDER_MESSAGE_ID = 256;

type PushDelivery = Doc<"notificationPushDeliveries">;

function asRecord(delivery: PushDelivery): NotificationDeliveryRecord {
  return {
    eventId: String(delivery.eventId),
    recipientUserId: String(delivery.recipientUserId),
    channel: "push",
    stableDestinationId: delivery.stableDestinationId,
    destinationVersion: delivery.destinationVersion,
    logicalKey: delivery.logicalKey,
    notBefore: delivery.notBefore,
    expiresAt: delivery.expiresAt,
    state: delivery.state,
    eligibility: delivery.eligibility,
    providerOutcome: delivery.providerOutcome,
    ...(delivery.providerMessageId ? { providerMessageId: delivery.providerMessageId } : {}),
    attemptCount: delivery.attemptCount,
    ...(delivery.nextAttemptAt !== undefined ? { nextAttemptAt: delivery.nextAttemptAt } : {}),
    claimGeneration: delivery.claimGeneration,
    ...(delivery.leaseUntil !== undefined ? { leaseUntil: delivery.leaseUntil } : {}),
    ...(delivery.dispatchStartedAt !== undefined
      ? { dispatchStartedAt: delivery.dispatchStartedAt }
      : {}),
    ...(delivery.reviewAt !== undefined ? { reviewAt: delivery.reviewAt } : {}),
    ...(delivery.errorCode !== undefined ? { errorCode: delivery.errorCode } : {}),
    renderIdentity: delivery.renderIdentity,
    createdAt: delivery.createdAt,
    updatedAt: delivery.updatedAt,
  };
}

function assertValidPushState(fields: {
  state: PushDelivery["state"];
  eligibility: PushDelivery["eligibility"];
  providerOutcome: PushDelivery["providerOutcome"];
  providerMessageId?: string;
  errorCode?: PushDelivery["errorCode"];
}) {
  if (
    !isValidDeliveryState({
      channel: "push",
      status: fields.state,
      eligibility: fields.eligibility,
      providerOutcome: fields.providerOutcome,
      providerMessageId: fields.providerMessageId,
      errorCode: fields.errorCode,
    })
  ) {
    throw new Error("Push delivery transition would produce an invalid state");
  }
}

/**
 * Creates one pending push delivery per active installation of the recipient,
 * called in the same transaction that newly persisted the inbox item. Every
 * gate is rechecked again immediately before dispatch.
 */
export async function enqueuePushDeliveries(
  ctx: MutationCtx,
  args: {
    event: Doc<"notificationEvents">;
    inboxItemId: Id<"notificationInboxItems">;
    renderIdentity: FrozenRenderIdentity;
  },
): Promise<number> {
  const { event } = args;
  if (!isEventChannelAllowed(event.eventType, "push")) return 0;
  if (!(await isPushChannelAvailable(ctx))) return 0;
  if (await hasNotificationControl(ctx, "purpose", event.purpose)) return 0;
  const preference = await ctx.db
    .query("notificationPreferences")
    .withIndex("by_user_and_purpose", (q) =>
      q.eq("userId", event.recipientUserId).eq("purpose", event.purpose),
    )
    .unique();
  if (preference?.inAppEnabled !== true || preference.pushEnabled !== true) return 0;

  const environment = currentPushEnvironment();
  const installations = await activeInstallationsForUser(ctx, event.recipientUserId);
  let created = 0;
  for (const installation of installations) {
    if (installation.environment !== environment || installation.platform === "ios") continue;
    const logicalKey = makeDeliveryIdempotencyKey(
      String(event._id),
      "push",
      String(installation._id),
    );
    const existing = await ctx.db
      .query("notificationPushDeliveries")
      .withIndex("by_logical_key", (q) => q.eq("logicalKey", logicalKey))
      .unique();
    if (existing) continue;
    const now = Date.now();
    const deliveryId = await ctx.db.insert("notificationPushDeliveries", {
      eventId: event._id,
      inboxItemId: args.inboxItemId,
      recipientUserId: event.recipientUserId,
      channel: "push",
      installationId: installation._id,
      stableDestinationId: String(installation._id),
      destinationVersion: String(installation.tokenVersion),
      logicalKey,
      notBefore: now,
      expiresAt: now + PUSH_VALIDITY_MS,
      state: "pending",
      eligibility: "eligible",
      providerOutcome: "none",
      attemptCount: 0,
      claimGeneration: 0,
      renderIdentity: args.renderIdentity,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, dispatchPushRef, { deliveryId });
    created += 1;
  }
  return created;
}

async function terminate(
  ctx: MutationCtx,
  delivery: PushDelivery,
  status: "suppressed" | "cancelled" | "expired",
  now: number,
) {
  const claimGeneration = delivery.claimGeneration + 1;
  if (!Number.isSafeInteger(claimGeneration)) return;
  const errorCode =
    status === "cancelled"
      ? ("authorization_revoked" as const)
      : status === "expired"
        ? ("expired" as const)
        : undefined;
  const providerOutcome =
    delivery.providerOutcome === "retryable_failure" ? "retryable_failure" : delivery.providerOutcome;
  await ctx.db.patch(delivery._id, {
    state: status,
    eligibility: status,
    providerOutcome,
    claimGeneration,
    errorCode,
    nextAttemptAt: undefined,
    leaseUntil: undefined,
    dispatchStartedAt: undefined,
    updatedAt: now,
  });
}

const sendPlanValidator = v.union(
  v.object({ kind: v.literal("skip") }),
  v.object({
    kind: v.literal("send"),
    claimGeneration: v.number(),
    attemptOrdinal: v.number(),
    transport: v.union(v.literal("fcm"), v.literal("webpush")),
    token: v.string(),
    webPushKeys: v.optional(webPushKeysValidator),
    collapseKey: v.string(),
    ttlSeconds: v.number(),
    message: v.object({
      title: v.string(),
      body: v.string(),
      route: v.union(v.literal("messages"), v.literal("settings")),
      inboxItemId: v.string(),
    }),
  }),
);

/**
 * Rechecks every gate, claims the delivery and persists the dispatch marker
 * in one transaction. Only after this commits may the action contact a provider.
 */
export const claimForDispatch = internalMutation({
  args: { deliveryId: v.id("notificationPushDeliveries") },
  returns: sendPlanValidator,
  handler: async (ctx, { deliveryId }) => {
    const skip = { kind: "skip" as const };
    const delivery = await ctx.db.get(deliveryId);
    if (!delivery) return skip;
    if (delivery.state !== "pending" && delivery.state !== "retry_wait") return skip;
    const now = Date.now();
    if (delivery.nextAttemptAt !== undefined && delivery.nextAttemptAt > now) return skip;

    const [event, inboxItem, installation, recipient] = await Promise.all([
      ctx.db.get(delivery.eventId),
      ctx.db.get(delivery.inboxItemId),
      ctx.db.get(delivery.installationId),
      ctx.db.get(delivery.recipientUserId),
    ]);
    if (!event) {
      await terminate(ctx, delivery, "cancelled", now);
      return skip;
    }
    const [preference, globalDenied, channelDenied, purposeDenied, sourceCurrent] =
      await Promise.all([
        ctx.db
          .query("notificationPreferences")
          .withIndex("by_user_and_purpose", (q) =>
            q.eq("userId", event.recipientUserId).eq("purpose", event.purpose),
          )
          .unique(),
        hasNotificationControl(ctx, "global", "delivery"),
        hasNotificationControl(ctx, "channel", "push"),
        hasNotificationControl(ctx, "purpose", event.purpose),
        isNotificationSourceCurrent(ctx, event),
      ]);
    const inboxCurrent =
      inboxItem !== null &&
      inboxItem.eventId === event._id &&
      inboxItem.recipientUserId === event.recipientUserId &&
      inboxItem.state === "current";
    const authorization = authorizePushDispatch({
      eventType: event.eventType,
      purpose: event.purpose,
      recipientUserId: String(event.recipientUserId),
      currentRecipientUserId:
        recipient && recipient.role !== undefined && recipient._id === delivery.recipientUserId
          ? String(recipient._id)
          : null,
      sourceCurrent: sourceCurrent && inboxCurrent,
      inAppEnabled: preference?.inAppEnabled === true,
      pushEnabled: preference?.pushEnabled === true,
      installation: installation
        ? {
            userId: String(installation.userId),
            active: installation.state === "active",
            environmentMatches:
              installation.environment === currentPushEnvironment() &&
              installation.platform !== "ios",
          }
        : null,
      now,
      expiresAt: delivery.expiresAt,
      flags: { pushEnabled: pushFlagsEnabled(), deliveryEnabled: pushFlagsEnabled() },
      controls: { globalDenied, channelDenied, purposeDenied },
    });
    if (!authorization.allowed) {
      const status =
        authorization.reason === "expired"
          ? "expired"
          : authorization.reason === "stale_source" ||
              authorization.reason === "recipient_mismatch" ||
              authorization.reason === "destination_inactive" ||
              authorization.reason === "destination_mismatch"
            ? "cancelled"
            : "suppressed";
      await terminate(ctx, delivery, status, now);
      return skip;
    }
    if (!installation || !inboxItem) return skip;

    let message;
    try {
      const rendered = await renderFrozen({
        eventType: event.eventType,
        templateVersion: delivery.renderIdentity.templateVersion,
        locale: delivery.renderIdentity.locale,
        variableSchemaVersion: delivery.renderIdentity.variableSchemaVersion,
      });
      message = buildPushMessage({
        titleKey: rendered.payload.titleKey,
        bodyKey: rendered.payload.bodyKey,
        route: rendered.payload.route,
        inboxItemId: String(inboxItem._id),
      });
    } catch {
      await terminate(ctx, delivery, "suppressed", now);
      return skip;
    }

    // Token rotation rebinds the version before any send; the logical key is unchanged.
    const destinationVersion = String(installation.tokenVersion);
    const record = { ...asRecord(delivery), destinationVersion };
    const claim = claimExternalDelivery(record, {
      expectedGeneration: delivery.claimGeneration,
      now,
      limits: PUSH_LIMITS,
    });
    if (claim.kind === "expired") {
      await terminate(ctx, delivery, "expired", now);
      return skip;
    }
    if (claim.kind === "attempts_exhausted") {
      await ctx.db.patch(delivery._id, {
        state: "failed_permanent",
        claimGeneration: delivery.claimGeneration + 1,
        errorCode: "attempts_exhausted",
        nextAttemptAt: undefined,
        leaseUntil: undefined,
        updatedAt: now,
      });
      return skip;
    }
    if (claim.kind !== "claimed") return skip;
    const marked = markDeliveryDispatchStarted(claim.record, {
      expectedGeneration: claim.record.claimGeneration,
      now,
    });
    if (marked.kind !== "marked") return skip;
    const next = marked.record;
    await ctx.db.patch(delivery._id, {
      state: "processing",
      destinationVersion,
      attemptCount: next.attemptCount,
      claimGeneration: next.claimGeneration,
      leaseUntil: next.leaseUntil,
      dispatchStartedAt: next.dispatchStartedAt,
      nextAttemptAt: undefined,
      updatedAt: now,
    });
    await ctx.db.insert("notificationPushAttempts", {
      deliveryId: delivery._id,
      attemptOrdinal: next.attemptCount,
      claimGeneration: next.claimGeneration,
      startedAt: now,
      destinationVersion,
    });
    return {
      kind: "send" as const,
      claimGeneration: next.claimGeneration,
      attemptOrdinal: next.attemptCount,
      transport: installation.transport,
      token: installation.token,
      ...(installation.webPushKeys ? { webPushKeys: installation.webPushKeys } : {}),
      collapseKey: await pushCollapseKey(delivery.logicalKey),
      ttlSeconds: Math.max(0, Math.floor((delivery.expiresAt - now) / 1000)),
      message,
    };
  },
});

const dispatchOutcomeValidator = v.union(
  notificationAdapterResultValidator,
  v.object({
    kind: v.literal("not_sent"),
    errorCode: v.union(
      v.literal("transport_unavailable"),
      v.literal("internal_error"),
      v.literal("payload_invalid"),
    ),
  }),
);

/** Records one provider outcome, fenced by the claim generation. */
export const recordDispatchResult = internalMutation({
  args: {
    deliveryId: v.id("notificationPushDeliveries"),
    claimGeneration: v.number(),
    attemptOrdinal: v.number(),
    outcome: dispatchOutcomeValidator,
    deactivate: v.optional(pushDeactivationReasonValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const delivery = await ctx.db.get(args.deliveryId);
    if (
      !delivery ||
      delivery.claimGeneration !== args.claimGeneration ||
      delivery.state !== "processing"
    ) {
      return null; // Lease already recovered or terminated; never regress.
    }
    const now = Date.now();
    const attempt = await ctx.db
      .query("notificationPushAttempts")
      .withIndex("by_delivery_id_and_attempt_ordinal", (q) =>
        q.eq("deliveryId", delivery._id).eq("attemptOrdinal", args.attemptOrdinal),
      )
      .unique();
    const storedResult =
      args.outcome.kind === "not_sent"
        ? { kind: "retryable_failure" as const, errorCode: args.outcome.errorCode }
        : args.outcome;
    if (attempt) await ctx.db.patch(attempt._id, { completedAt: now, result: storedResult });

    if (args.deactivate) {
      const installation = await ctx.db.get(delivery.installationId);
      if (
        installation &&
        installation.state === "active" &&
        String(installation.tokenVersion) === delivery.destinationVersion
      ) {
        await ctx.db.patch(installation._id, {
          state: "inactive",
          deactivatedReason: args.deactivate,
          updatedAt: now,
        });
      }
    }

    const outcome = args.outcome;
    if (outcome.kind === "accepted") {
      const providerMessageId = outcome.providerMessageId?.slice(0, MAX_PROVIDER_MESSAGE_ID);
      const fields = {
        state: "accepted" as const,
        eligibility: delivery.eligibility,
        providerOutcome: "accepted" as const,
        ...(providerMessageId ? { providerMessageId } : {}),
        errorCode: undefined,
      };
      assertValidPushState(fields);
      await ctx.db.patch(delivery._id, { ...fields, leaseUntil: undefined, updatedAt: now });
      return null;
    }
    if (outcome.kind === "permanent_failure") {
      const fields = {
        state: "failed_permanent" as const,
        eligibility: delivery.eligibility,
        providerOutcome: "permanent_failure" as const,
        errorCode: outcome.errorCode,
      };
      assertValidPushState(fields);
      await ctx.db.patch(delivery._id, { ...fields, leaseUntil: undefined, updatedAt: now });
      return null;
    }
    if (outcome.kind === "unknown") {
      // FCM has no idempotency key: an ambiguous dispatch is never resent.
      const fields = {
        state: "unknown" as const,
        eligibility: delivery.eligibility,
        providerOutcome: "unknown" as const,
        ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
      };
      assertValidPushState(fields);
      await ctx.db.patch(delivery._id, {
        ...fields,
        leaseUntil: undefined,
        reviewAt: now + PUSH_LIMITS.receiptDeadlineMs,
        updatedAt: now,
      });
      return null;
    }

    const errorCode = outcome.errorCode;
    const deadline = calculateRetryDeadline({
      now,
      attemptCount: delivery.attemptCount,
      jitterFactor: Math.random(),
      retryAfterMs: outcome.kind === "retryable_failure" ? outcome.retryAfterMs : undefined,
      expiresAt: delivery.expiresAt,
      limits: PUSH_LIMITS,
    });
    if (deadline.kind === "retry") {
      await ctx.db.patch(delivery._id, {
        state: "retry_wait",
        providerOutcome: "retryable_failure",
        errorCode,
        nextAttemptAt: deadline.dueAt,
        dispatchStartedAt: undefined,
        leaseUntil: undefined,
        updatedAt: now,
      });
      await ctx.scheduler.runAt(deadline.dueAt, dispatchPushRef, { deliveryId: delivery._id });
      return null;
    }
    if (deadline.kind === "expired") {
      await ctx.db.patch(delivery._id, {
        state: "expired",
        eligibility: "expired",
        providerOutcome: "retryable_failure",
        errorCode: "expired",
        dispatchStartedAt: undefined,
        leaseUntil: undefined,
        updatedAt: now,
      });
      return null;
    }
    await ctx.db.patch(delivery._id, {
      state: "failed_permanent",
      providerOutcome: "retryable_failure",
      errorCode: deadline.kind === "exhausted" ? "attempts_exhausted" : "internal_error",
      dispatchStartedAt: undefined,
      leaseUntil: undefined,
      updatedAt: now,
    });
    return null;
  },
});

/**
 * Cron backstop: recovers expired leases (ambiguous dispatches become
 * `unknown`, never resent), re-wakes due retries and missed pending work,
 * and expires stale pending rows. Bounded pages only.
 */
export const sweep = internalMutation({
  args: {},
  returns: v.object({ recovered: v.number(), woken: v.number(), expired: v.number() }),
  handler: async (ctx) => {
    const now = Date.now();
    let recovered = 0;
    let woken = 0;
    let expired = 0;

    const leased = await ctx.db
      .query("notificationPushDeliveries")
      .withIndex("by_state_and_lease_until", (q) =>
        q.eq("state", "processing").lte("leaseUntil", now),
      )
      .take(SWEEP_PAGE);
    for (const delivery of leased) {
      const recovery = recoverExpiredDeliveryClaim(asRecord(delivery), {
        expectedGeneration: delivery.claimGeneration,
        now,
        jitterFactor: Math.random(),
        limits: PUSH_LIMITS,
      });
      if (
        recovery.kind === "unknown" ||
        recovery.kind === "expired" ||
        recovery.kind === "exhausted" ||
        recovery.kind === "retry"
      ) {
        const r = recovery.record;
        await ctx.db.patch(delivery._id, {
          state: r.state as PushDelivery["state"],
          eligibility: r.eligibility,
          providerOutcome: r.providerOutcome as PushDelivery["providerOutcome"],
          errorCode: r.errorCode,
          nextAttemptAt: r.nextAttemptAt,
          leaseUntil: undefined,
          dispatchStartedAt: r.dispatchStartedAt,
          reviewAt: r.reviewAt,
          claimGeneration: delivery.claimGeneration + 1,
          updatedAt: now,
        });
        if (recovery.kind === "retry" && r.nextAttemptAt !== undefined) {
          await ctx.scheduler.runAt(r.nextAttemptAt, dispatchPushRef, { deliveryId: delivery._id });
        }
        recovered += 1;
      }
    }

    for (const state of ["pending", "retry_wait"] as const) {
      const rows = await ctx.db
        .query("notificationPushDeliveries")
        .withIndex("by_state_and_next_attempt_at", (q) =>
          state === "pending"
            ? q.eq("state", state)
            : q.eq("state", state).lte("nextAttemptAt", now),
        )
        .take(SWEEP_PAGE);
      for (const delivery of rows) {
        if (delivery.expiresAt <= now) {
          await terminate(ctx, delivery, "expired", now);
          expired += 1;
          continue;
        }
        if (state === "pending" && delivery.createdAt > now - PENDING_GRACE_MS) continue;
        await ctx.scheduler.runAfter(0, dispatchPushRef, { deliveryId: delivery._id });
        woken += 1;
      }
    }
    return { recovered, woken, expired };
  },
});
