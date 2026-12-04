import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

describe("mobile foundation route boundary", () => {
  const layout = read("../app/(app)/_layout.tsx");
  const shell = read("../components/SanctuaryShell.tsx");
  const root = read("../app/_layout.tsx");
  const notFound = read("../app/+not-found.tsx");
  const metro = read("../../metro.config.js");
  const chat = read("../app/(app)/chat.tsx");
  const partner = read("../features/partner/PartnerControls.tsx");
  const home = read("../features/cycle/CycleDashboard.tsx");

  it("places Clerk and Convex auth before backend role and relationship checks", () => {
    expect(layout).toContain("<AuthGate>");
    expect(layout).toContain("api.queries.mobileAccess.getGuardState");
    // Routing decisions come only from the guard state; role/relationship queries are not used here.
    expect(layout).not.toMatch(/getCoupleStatus|getCapabilities/);
    // getMe is read only for time-zone sync, and only once the guard has admitted protected content.
    expect(layout.match(/api\.queries\.users\.getMe/g)).toHaveLength(1);
    expect(layout).toContain('useQuery(api.queries.users.getMe, access.canRenderProtectedContent ? {} : "skip")');
    expect(layout.indexOf("api.queries.mobileAccess.getGuardState")).toBeLessThan(layout.indexOf("api.queries.users.getMe"));
    expect(layout).toContain("<Tabs.Protected guard={access.canRenderProtectedContent}>");
    expect(layout).toContain("<Tabs.Protected guard={canRenderPartnerRoute(access)}>");
    expect(layout).toContain("<Tabs.Protected guard={canRenderChatRoute(access)}>");
    expect(layout).toContain("<Tabs.Protected guard={!access.canRenderProtectedContent && access.state !== \"unlinked\"}>");
    expect(metro).toContain("config.watchFolders = [path.resolve(repositoryRoot, \"convex\")]");
    expect(metro).toMatch(
      /config\.resolver\.nodeModulesPaths\s*=\s*\[\s*path\.resolve\(projectRoot,\s*"node_modules"\)\s*\]/,
    );
    expect(metro).not.toContain('path.resolve(repositoryRoot, "node_modules")');
  });

  it("places chat on its own linked-only tab and routes Inbox through Home", () => {
    expect(layout).toContain('<Tabs.Screen name="chat"');
    expect(layout).toContain('<Tabs.Screen name="notifications" options={{ href: null }} />');
    expect(chat).toContain("guard?.couple?.isLinked === true");
    expect(chat).toContain('couple.status === "active"');
    expect(chat).toContain("relationshipGeneration");
    expect(chat).toContain("<CoupleChat");
    expect(partner).not.toContain("<CoupleChat");
    // Bloom v2: Today's header owns the inbox bell and the avatar link into Us (chat).
    const header = readFileSync(new URL("../features/home/TodayHeader.tsx", import.meta.url), "utf8");
    expect(home).toContain("<TodayHeader");
    expect(header).toContain('href="/(app)/notifications"');
    expect(header).toContain('"/(app)/chat"');
  });

  it("keeps status copy generic and renders no cycle or partner data", () => {
    expect(shell).toContain("OfflineBanner");
    expect(shell).not.toMatch(/cycle|period|pain|symptom|email|partner name/i);
  });

  it("contains route errors in an accessible privacy-safe fallback", () => {
    expect(root).toContain("<ErrorBoundary>");
    // Owner decision 2026-12-04: no screenshot blocking or app-switcher blackout.
    expect(root).not.toContain("AppPrivacyShield");
    expect(root).toContain("<ThemePreferenceProvider>");
    expect(root).toContain("<ErrorBoundary>\n        <AppProviders>");
    expect(root).toContain('<Stack.Screen name="onboarding" />');
    expect(root).toContain("<Stack.Protected guard={isLoaded && Boolean(isSignedIn)}>");
    expect(root).toContain('<Stack.Screen name="(auth)/sign-in" />');
    expect(root).toContain('<Stack.Screen name="(auth)/sign-up" />');
    expect(notFound).toContain("This link can’t be opened.");
    expect(notFound).not.toMatch(/useLocalSearchParams|userId|sessionId|email|password|partner|period|pain/i);
  });
});
