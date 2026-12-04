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
