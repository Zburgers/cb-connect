import { canRenderChatRoute, canRenderPartnerRoute, type AccessResolution } from "./accessResolver";

/**
 * Bloom v2 information architecture: Today · Cycle · Us · You.
 * "Us" is the private chat for a linked couple, and the partner invite /
 * connection screen for a primary who has not linked yet.
 */
export function getDockRoutes(access: AccessResolution): string[] {
  if (!access.canRenderProtectedContent) return [];
  const us = canRenderChatRoute(access) ? "chat" : canRenderPartnerRoute(access) ? "partner" : null;
  return ["index", "log", ...(us ? [us] : []), "settings"];
}

export type DockActionKind = "check_in" | "send_care" | null;

/** The round dock action: daily check-in for the person tracking, care nudges for the supporting partner. */
export function getDockActionKind(access: AccessResolution): DockActionKind {
  if (!access.canRenderProtectedContent) return null;
  if (access.state === "partner") return "send_care";
  if (access.state === "primary" || access.state === "unlinked_primary") return "check_in";
  return null;
}
