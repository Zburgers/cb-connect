import { v } from "convex/values";

import { query } from "../_generated/server";
import { getCurrentUser } from "../_helpers/auth";
import {
  currentPushEnvironment,
  isPushChannelAvailable,
  pushPurposes,
} from "../_helpers/pushState";

const pushPurposeValidator = v.union(
  v.literal("partner_linked"),
  v.literal("partner_message"),
  v.literal("partner_nudge"),
  v.literal("partner_chat_cleared"),
  v.literal("connected_since_updated"),
);

/**
 * Server-derived push state for the signed-in user. Never returns tokens,
 * subscription endpoints or other users' installations.
 */
export const getMyPushState = query({
  args: { installationId: v.optional(v.string()) },
  returns: v.object({
    available: v.boolean(),
    environment: v.union(v.literal("synthetic"), v.literal("production"), v.null()),
    deviceRegistered: v.boolean(),
    /** Public VAPID key for browser/Home Screen Web Push; not a secret. */
    webPushPublicKey: v.union(v.string(), v.null()),
    purposes: v.array(
      v.object({
        purpose: pushPurposeValidator,
        inAppEnabled: v.boolean(),
        pushEnabled: v.boolean(),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx);
    const available = await isPushChannelAvailable(ctx);
    let deviceRegistered = false;
    if (args.installationId !== undefined && /^[A-Za-z0-9-]{16,64}$/.test(args.installationId)) {
      const installation = await ctx.db
        .query("pushInstallations")
        .withIndex("by_installation_id", (q) => q.eq("installationId", args.installationId!))
        .unique();
      deviceRegistered =
        installation !== null &&
        installation.userId === user._id &&
        installation.state === "active";
    }
    const purposes = [];
    for (const purpose of pushPurposes) {
      const preference = await ctx.db
        .query("notificationPreferences")
        .withIndex("by_user_and_purpose", (q) => q.eq("userId", user._id).eq("purpose", purpose))
        .unique();
      purposes.push({
        purpose,
        inAppEnabled: preference?.inAppEnabled ?? false,
        pushEnabled: preference?.pushEnabled ?? false,
      });
    }
    return {
      available,
      environment: currentPushEnvironment(),
      deviceRegistered: available && deviceRegistered,
      webPushPublicKey: available ? (process.env.CB_WEBPUSH_VAPID_PUBLIC_KEY || null) : null,
      purposes,
    };
  },
});
