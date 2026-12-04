"use client";

import { useEffect } from "react";
import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useMutation, useConvexAuth } from "convex/react";
import { motion, AnimatePresence } from "framer-motion";
import ThemeToggle from "@/components/common/ThemeToggle";
import SanctuaryShell from "@/components/common/SanctuaryShell";
import PartnerChat from "@/components/partner/PartnerChat";
import { Home, PenTool, Heart, Settings, Bell } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { HEARTBEAT_INTERVAL_MS } from "@/lib/presence.mjs";
import { usePartnerPresence } from "@/lib/usePartnerPresence";
import { useCycleFactsCapability } from "@/lib/cycleFactsCapability";
import { getLocalTimeZone, toLocalDateString } from "@/lib/utils";
import { resolveShellMood } from "@/lib/dashboardMood";
import { useInboxUnread } from "@/lib/useInboxUnread";

const navItems = [
  { href: "/dashboard",          label: "Home",     icon: Home    },
  { href: "/dashboard/log",      label: "Log",      icon: PenTool },
  { href: "/dashboard/partner",  label: "Partner",  icon: Heart   },
  { href: "/dashboard/notifications", label: "Inbox", icon: Bell },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname  = usePathname();
  const router    = useRouter();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const ensureUser = useMutation(api.mutations.users.ensureUser);
  const updateUserTimeZone = useMutation(api.mutations.users.updateUserTimeZone);
  const me = useQuery(api.queries.users.getMe, isAuthenticated ? {} : "skip");
  const cycleFactsCapability = useCycleFactsCapability(
    isAuthenticated && Boolean(me?.role),
  );
  const coupleStatus = useQuery(
    api.queries.couples.getCoupleStatus,
    isAuthenticated && me?.role ? {} : "skip"
  );

  const partnerPresence = usePartnerPresence(isAuthenticated);
  const partnerPresent = partnerPresence.isPresent;

  // Send periodic heartbeat to indicate this user is online.
  const heartbeat = useMutation(api.mutations.presence.heartbeat);
  const goOffline = useMutation(api.mutations.presence.goOffline);

  // When authenticated, send an immediate heartbeat and then continue sending
  // every 30 seconds. Cleanup the interval on unmount.
  useEffect(() => {
    if (!isAuthenticated) return;
    heartbeat().catch(() => {});
    const interval = setInterval(() => {
      heartbeat().catch(() => {});
    }, HEARTBEAT_INTERVAL_MS);

    const markOffline = () => {
      goOffline().catch(() => {});
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        markOffline();
      } else {
        heartbeat().catch(() => {});
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", markOffline);
    window.addEventListener("beforeunload", markOffline);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", markOffline);
      window.removeEventListener("beforeunload", markOffline);
      markOffline();
    };
  }, [goOffline, heartbeat, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      ensureUser()
        .then(() => updateUserTimeZone({ timeZone: getLocalTimeZone() }))
        .catch(() => {});
    }
  }, [ensureUser, isAuthenticated, updateUserTimeZone]);

  useEffect(() => {
    if (me !== undefined && me !== null && !me.role) {
      router.replace("/onboarding");
    }
  }, [me, router]);

  // Home follows the real phase and deepens when both partners are online.
  // Same query and arguments as the dashboard page, so Convex shares one subscription.
  const onHome = pathname === "/dashboard";
  const dashboardData = useQuery(
    api.queries.dashboard.getDashboardData,
    isAuthenticated && onHome ? { todayDate: toLocalDateString() } : "skip"
  );
  const { phase, intensity } = resolveShellMood({ pathname, data: dashboardData, partnerPresent });
  const inboxUnread = useInboxUnread(isAuthenticated);

  return (
    <SanctuaryShell phase={phase} intensity={intensity} showPresenceGlow={partnerPresent}>

      {/* ── Top bar ─────────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 px-4 py-3 bg-white/70 dark:bg-zinc-950/60 backdrop-blur-2xl border-b border-black/[0.04] dark:border-white/[0.06]">
        <div className="mx-auto flex h-12 max-w-4xl items-center justify-between">
          <Link
            href="/dashboard"
            className="font-display text-xl font-semibold tracking-tight"
            style={{ fontStyle: "italic", color: "hsl(var(--foreground))" }}
          >
            CB Connect
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <UserButton />
          </div>
        </div>
      </header>

      {/* ── Page content ─────────────────────────────────────────── */}
      <main
        className="relative z-10 mx-auto max-w-4xl px-4 py-6 pb-28"
        data-cycle-facts-v1={
          cycleFactsCapability?.cycleFactsV1 ? "enabled" : "disabled"
        }
        data-cycle-state-v1={
          cycleFactsCapability?.cycleFactsV1 && cycleFactsCapability?.cycleStateV1
            ? "enabled"
            : "disabled"
        }
      >
        {children}
      </main>

      {coupleStatus?.isLinked && coupleStatus.relationshipGeneration && (
        <PartnerChat
          partnerName={coupleStatus.partner?.displayName ?? coupleStatus.partner?.name}
          partnerImageUrl={coupleStatus.partner?.imageUrl}
          relationshipGeneration={coupleStatus.relationshipGeneration}
          showLauncher
        />
      )}

      {/* ── Bottom nav ───────────────────────────────────────────── */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-50 px-4 pb-safe"
        aria-label="Bottom navigation"
      >
        <div
          className="mx-auto mb-4 flex max-w-sm items-center justify-around rounded-[2rem] border border-[var(--color-glass-border)] bg-[var(--color-glass)] px-2 py-2 backdrop-blur-2xl"
          style={{ boxShadow: "inset 0 1px 0 var(--color-glass-border), 0 8px 32px rgba(0,0,0,0.14)" }}
        >
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="relative flex flex-col items-center py-2 px-1.5 sm:px-2 no-tap-highlight"
                aria-current={isActive ? "page" : undefined}
                aria-label={item.href === "/dashboard/notifications" && inboxUnread ? `${item.label}, unread notices` : undefined}
              >
                <motion.div
                  whileTap={{ scale: 0.88 }}
                  transition={{ type: "spring", stiffness: 400, damping: 15 }}
                  className="flex flex-col items-center gap-1"
                >
                  {/* Active pill background */}
                  {isActive && (
                    <motion.div
                      layoutId="nav-active-pill"
                      className="absolute inset-0 rounded-2xl"
                      style={{ background: "oklch(from var(--color-accent) l c h / 0.12)" }}
                      transition={{ type: "spring", stiffness: 300, damping: 30 }}
                      aria-hidden="true"
                    />
                  )}

                  {item.href === "/dashboard/notifications" && inboxUnread && !isActive && (
                    <span aria-hidden="true" className="absolute right-0.5 top-1 h-2 w-2 rounded-full bg-primary ring-2 ring-[var(--color-glass-2)]" />
                  )}
                  <Icon
                    className="relative h-5 w-5 transition-colors"
                    style={{ color: isActive ? "hsl(var(--primary))" : "hsl(var(--muted-foreground))" }}
                  />
                  <span
                    className="relative text-[10px] font-semibold transition-colors"
                    style={{ color: isActive ? "hsl(var(--primary))" : "hsl(var(--muted-foreground))" }}
                  >
                    {item.label}
                  </span>
                </motion.div>
              </Link>
            );
          })}
        </div>
      </nav>
    </SanctuaryShell>
  );
}
