import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  BACKEND_DEPLOYMENT_ENV,
  MAX_ACTIVE_INSTALLATIONS_PER_USER,
  PUSH_ENABLED_ENV,
  deploymentEnvironment,
  type PushEnvironment,
} from "./pushDelivery";

/** Purposes whose catalog events allow push (the five relationship notices). */
export const pushPurposes = [
  "partner_linked",
  "partner_message",
  "partner_nudge",
  "partner_chat_cleared",
  "connected_since_updated",
] as const;
export type PushPurpose = (typeof pushPurposes)[number];

export function isPushPurpose(purpose: string): purpose is PushPurpose {
  return (pushPurposes as readonly string[]).includes(purpose);
}

const REQUIRED_FLAGS = [
  "CB_CONNECT_NOTIFICATION_OUTBOX_V1",
  "CB_CONNECT_NOTIFICATION_PROJECTION_V1",
  "CB_CONNECT_NOTIFICATION_DELIVERY_V1",
  "CB_CONNECT_NOTIFICATION_INBOX_V1",
  PUSH_ENABLED_ENV,
] as const;

export function pushFlagsEnabled(): boolean {
  return REQUIRED_FLAGS.every((name) => process.env[name] === "true");
}

export function currentPushEnvironment(): PushEnvironment | null {
  return deploymentEnvironment(process.env[BACKEND_DEPLOYMENT_ENV]);
}

export async function hasNotificationControl(
  ctx: QueryCtx | MutationCtx,
  scope: "global" | "channel" | "purpose",
  key: string,
): Promise<boolean> {
  const control = await ctx.db
    .query("notificationControls")
    .withIndex("by_scope_and_key", (q) => q.eq("scope", scope).eq("key", key))
    .unique();
  return control !== null;
}

/** Server-derived: flags on, environment known, and no kill switch set. */
export async function isPushChannelAvailable(ctx: QueryCtx | MutationCtx): Promise<boolean> {
  if (!pushFlagsEnabled() || currentPushEnvironment() === null) return false;
  const [globalDenied, channelDenied] = await Promise.all([
    hasNotificationControl(ctx, "global", "delivery"),
    hasNotificationControl(ctx, "channel", "push"),
  ]);
  return !globalDenied && !channelDenied;
}

export async function activeInstallationsForUser(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
): Promise<Doc<"pushInstallations">[]> {
  return await ctx.db
    .query("pushInstallations")
    .withIndex("by_user_id_and_state", (q) => q.eq("userId", userId).eq("state", "active"))
    .take(MAX_ACTIVE_INSTALLATIONS_PER_USER + 1);
}

/** Known Web Push services; anything else is rejected (no arbitrary outbound URLs). */
const WEB_PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];

export function isAllowedWebPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    (url.port === "" || url.port === "443") &&
    WEB_PUSH_HOSTS.some((pattern) => pattern.test(url.hostname))
  );
}
