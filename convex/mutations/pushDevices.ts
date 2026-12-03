import { v } from "convex/values";

import { mutation } from "../_generated/server";
import { getCurrentUser } from "../_helpers/auth";
import {
  MAX_ACTIVE_INSTALLATIONS_PER_USER,
  MAX_PUSH_TOKEN_LENGTH,
  pushEnvironmentValidator,
  pushPlatformValidator,
  pushTransportValidator,
  webPushKeysValidator,
} from "../_helpers/pushDelivery";
import {
  activeInstallationsForUser,
  currentPushEnvironment,
  isAllowedWebPushEndpoint,
  isPushChannelAvailable,
  isPushPurpose,
} from "../_helpers/pushState";
import { notificationPurposeValidator } from "../schema";

const INSTALLATION_ID_PATTERN = /^[A-Za-z0-9-]{16,64}$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+={0,2}$/;
const MAX_TOKENS_PER_LOOKUP = 5;

/**
 * Registers (or rotates) this device's push destination for the signed-in user.
 * A token is a destination, never an identity: the caller's Clerk/Convex
 * session decides the owner, and one installation belongs to one user.
 */
export const registerMyPushInstallation = mutation({
  args: {
    installationId: v.string(),
    platform: pushPlatformValidator,
    transport: pushTransportValidator,
    environment: pushEnvironmentValidator,
    token: v.string(),
    webPushKeys: v.optional(webPushKeysValidator),
  },
  returns: v.object({ registered: v.literal(true) }),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!(await isPushChannelAvailable(ctx))) {
      throw new Error("Push notifications are not available");
    }
    if (args.environment !== currentPushEnvironment()) {
      throw new Error("Push installation environment does not match this backend");
    }
    if (!INSTALLATION_ID_PATTERN.test(args.installationId)) {
      throw new Error("Invalid push installation ID");
    }
    if (args.token.length === 0 || args.token.length > MAX_PUSH_TOKEN_LENGTH) {
      throw new Error("Invalid push token");
    }
    if (args.platform === "ios") {
      // The free-account iPhone build has no APNs entitlement (Gate 6 decision).
      throw new Error("Native iOS push is not available; use the Home Screen web app");
    }
    if (args.platform === "android") {
      if (args.transport !== "fcm" || args.webPushKeys !== undefined) {
        throw new Error("Android installations must use FCM");
      }
      if (!/^[A-Za-z0-9_:\-.]+$/.test(args.token)) throw new Error("Invalid push token");
    } else {
      if (
        args.transport !== "webpush" ||
        args.webPushKeys === undefined ||
        !isAllowedWebPushEndpoint(args.token) ||
        !BASE64URL_PATTERN.test(args.webPushKeys.p256dh) ||
        !BASE64URL_PATTERN.test(args.webPushKeys.auth) ||
        args.webPushKeys.p256dh.length > 256 ||
        args.webPushKeys.auth.length > 64
      ) {
        throw new Error("Invalid Web Push subscription");
      }
    }

    const now = Date.now();
    const existing = await ctx.db
      .query("pushInstallations")
      .withIndex("by_installation_id", (q) => q.eq("installationId", args.installationId))
      .unique();

    // A token moved to this installation stops receiving work elsewhere.
    const sameToken = await ctx.db
      .query("pushInstallations")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .take(MAX_TOKENS_PER_LOOKUP);
    for (const other of sameToken) {
      if (other._id !== existing?._id && other.state === "active") {
        await ctx.db.patch(other._id, {
          state: "inactive",
          deactivatedReason: "token_moved",
          updatedAt: now,
        });
      }
    }

    const destination = {
      userId: user._id,
      platform: args.platform,
      transport: args.transport,
      environment: args.environment,
      token: args.token,
      ...(args.webPushKeys ? { webPushKeys: args.webPushKeys } : {}),
      state: "active" as const,
      deactivatedReason: undefined,
      updatedAt: now,
    };

    if (existing) {
      const unchanged =
        existing.userId === user._id &&
        existing.state === "active" &&
        existing.token === args.token &&
        existing.platform === args.platform &&
        existing.environment === args.environment &&
        existing.webPushKeys?.p256dh === args.webPushKeys?.p256dh &&
        existing.webPushKeys?.auth === args.webPushKeys?.auth;
      if (unchanged) return { registered: true as const };
      const tokenVersion = existing.tokenVersion + 1;
      if (!Number.isSafeInteger(tokenVersion)) throw new Error("Push token version exhausted");
      // Re-binding to another user invalidates the previous user's pending work
      // because every dispatch rechecks installation ownership.
      await ctx.db.patch(existing._id, {
        ...destination,
        ...(args.webPushKeys ? {} : { webPushKeys: undefined }),
        tokenVersion,
      });
      return { registered: true as const };
    }

    const active = await activeInstallationsForUser(ctx, user._id);
    if (active.length >= MAX_ACTIVE_INSTALLATIONS_PER_USER) {
      throw new Error("Too many active push installations; sign out of an unused device");
    }
    await ctx.db.insert("pushInstallations", {
      ...destination,
      installationId: args.installationId,
      tokenVersion: 1,
      createdAt: now,
    });
    return { registered: true as const };
  },
});

/** Stops push to this device for the caller. Idempotent; call before sign-out. */
export const unregisterMyPushInstallation = mutation({
  args: { installationId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!INSTALLATION_ID_PATTERN.test(args.installationId)) return null;
    const existing = await ctx.db
      .query("pushInstallations")
      .withIndex("by_installation_id", (q) => q.eq("installationId", args.installationId))
      .unique();
    if (existing && existing.userId === user._id && existing.state === "active") {
      await ctx.db.patch(existing._id, {
        state: "inactive",
        deactivatedReason: "signed_out",
        updatedAt: Date.now(),
      });
    }
    return null;
  },
});

/**
 * Per-purpose push opt-in for the five relationship notices. Push always
 * follows the in-app inbox, so enabling push also enables the in-app notice.
 */
export const setMyPushPreference = mutation({
  args: { purpose: notificationPurposeValidator, pushEnabled: v.boolean() },
  returns: v.object({
    purpose: notificationPurposeValidator,
    inAppEnabled: v.boolean(),
    pushEnabled: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    if (!isPushPurpose(args.purpose)) {
      throw new Error("Push is not available for this notification purpose");
    }
    const existing = await ctx.db
      .query("notificationPreferences")
      .withIndex("by_user_and_purpose", (q) =>
        q.eq("userId", user._id).eq("purpose", args.purpose),
      )
      .unique();
    const now = Date.now();
    const inAppEnabled = args.pushEnabled ? true : (existing?.inAppEnabled ?? false);
    if (!existing) {
      await ctx.db.insert("notificationPreferences", {
        userId: user._id,
        purpose: args.purpose,
        inAppEnabled,
        pushEnabled: args.pushEnabled,
        reminderWindowVersion: inAppEnabled ? 1 : 0,
        updatedAt: now,
      });
    } else if (
      existing.inAppEnabled !== inAppEnabled ||
      (existing.pushEnabled ?? false) !== args.pushEnabled
    ) {
      const inAppChanged = existing.inAppEnabled !== inAppEnabled;
      const reminderWindowVersion = existing.reminderWindowVersion + (inAppChanged ? 1 : 0);
      if (!Number.isSafeInteger(reminderWindowVersion)) {
        throw new Error("Reminder schedule version exhausted its safe integer range");
      }
      await ctx.db.patch(existing._id, {
        inAppEnabled,
        pushEnabled: args.pushEnabled,
        reminderWindowVersion,
        updatedAt: now,
      });
    }
    return { purpose: args.purpose, inAppEnabled, pushEnabled: args.pushEnabled };
  },
});
