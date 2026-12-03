/**
 * G6 notification tap handling. A push carries only an opaque inbox item ID
 * and an allowlisted route. The app always lands on the authenticated inbox,
 * which fetches the item only after Clerk/Convex authorization; foreign,
 * stale or malformed data falls back to the inbox with no content.
 */

export const INBOX_HREF = "/(app)/notifications" as const;
const OPAQUE_ID = /^[A-Za-z0-9_-]{1,64}$/;

export type NotificationTarget = {
  href: typeof INBOX_HREF;
  inboxItemId: string | null;
  route: "messages" | "settings" | null;
};

export function parseNotificationData(data: unknown): NotificationTarget {
  const fallback: NotificationTarget = { href: INBOX_HREF, inboxItemId: null, route: null };
  if (!data || typeof data !== "object" || Array.isArray(data)) return fallback;
  const record = data as Record<string, unknown>;
  const rawId = record.cbInboxItemId ?? record.inboxItemId;
  const inboxItemId = typeof rawId === "string" && OPAQUE_ID.test(rawId) ? rawId : null;
  const route = record.route === "messages" || record.route === "settings" ? record.route : null;
  return { href: INBOX_HREF, inboxItemId, route };
}

export type ResponseLike = {
  actionIdentifier: string;
  notification: { request: { identifier: string; content: { data?: unknown } } };
};

/** Returns where to navigate for a tap, or null for non-default actions. */
export function targetForResponse(
  response: ResponseLike | null | undefined,
  defaultActionIdentifier: string,
): NotificationTarget | null {
  if (!response || response.actionIdentifier !== defaultActionIdentifier) return null;
  return parseNotificationData(response.notification.request.content.data);
}

/**
 * Deduplicates the same tap delivered by both the cold-start lookup and the
 * live listener.
 */
export function createResponseDeduper() {
  const seen = new Set<string>();
  return (identifier: string): boolean => {
    if (seen.has(identifier)) return false;
    seen.add(identifier);
    if (seen.size > 50) seen.delete(seen.values().next().value as string);
    return true;
  };
}
