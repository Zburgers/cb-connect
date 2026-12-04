"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

/** True when the newest inbox page holds an unread item. Skips entirely when the inbox is off. */
export function useInboxUnread(isAuthenticated: boolean): boolean {
  const available = useQuery(api.queries.notifications.getMyInboxAvailability, isAuthenticated ? {} : "skip");
  const page = useQuery(
    api.queries.notifications.getMyInbox,
    isAuthenticated && available === true ? { paginationOpts: { numItems: 10, cursor: null } } : "skip",
  );
  return Boolean(page?.page.some((item) => item.readAt === undefined));
}
