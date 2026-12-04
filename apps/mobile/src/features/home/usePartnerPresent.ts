import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/api";

/** Whether the linked partner is online right now; expires on the server's own deadline. */
export function usePartnerPresent(linked: boolean): boolean {
  const presence = useQuery(api.queries.presence.getPartnerPresence, linked ? {} : "skip");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!presence?.expiresAt) return;
    const timeout = setTimeout(() => setNow(Date.now()), Math.max(0, presence.expiresAt - Date.now() + 50));
    return () => clearTimeout(timeout);
  }, [presence]);
  return Boolean(linked && presence?.isPresent && presence.expiresAt > now);
}

/** "Last here 2h ago" style label from the partner's last heartbeat, or null when unknown. */
export function lastHereLabel(lastSeen: number | null | undefined, now = Date.now()): string | null {
  if (typeof lastSeen !== "number" || lastSeen <= 0) return null;
  const minutes = Math.max(0, Math.round((now - lastSeen) / 60000));
  if (minutes < 2) return "Here a moment ago";
  if (minutes < 60) return `Last here ${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Last here ${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `Last here ${days}d ago`;
  const weeks = Math.round(days / 7);
  return weeks < 5 ? `Last here ${weeks}w ago` : "Last here a while ago";
}

/** Presence plus a last-here label that refreshes each minute. */
export function usePartnerPresence(linked: boolean): { present: boolean; lastHere: string | null } {
  const presence = useQuery(api.queries.presence.getPartnerPresence, linked ? {} : "skip");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(tick);
  }, []);
  useEffect(() => {
    if (!presence?.expiresAt) return;
    const timeout = setTimeout(() => setNow(Date.now()), Math.max(0, presence.expiresAt - Date.now() + 50));
    return () => clearTimeout(timeout);
  }, [presence]);
  const present = Boolean(linked && presence?.isPresent && presence.expiresAt > now);
  return { present, lastHere: present ? null : lastHereLabel(presence?.lastSeen, now) };
}
