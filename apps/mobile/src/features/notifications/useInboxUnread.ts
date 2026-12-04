import { useQuery } from "convex/react";
import { api } from "../../convex/api";

/** True when the newest inbox page holds an unread item (drives the bell's dot). */
export function useInboxUnread(enabled = true): boolean {
  const available = useQuery(api.queries.notifications.getMyInboxAvailability, enabled ? {} : "skip");
  const page = useQuery(
    api.queries.notifications.getMyInbox,
    enabled && available === true ? { paginationOpts: { numItems: 10, cursor: null } } : "skip",
  );
  return Boolean(page?.page.some((item) => item.readAt === undefined));
}
