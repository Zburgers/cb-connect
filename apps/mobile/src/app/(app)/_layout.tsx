import { useEffect, useState } from "react";
import { Redirect, Tabs } from "expo-router";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { ActivityIndicator, useColorScheme, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "../../convex/api";
import { AuthGate } from "../../auth/AuthGate";
import { canRenderChatRoute, canRenderPartnerRoute, resolveAccessState, resolvePrimaryCycleSetupRoute } from "../../navigation/accessResolver";
import { AccessContext } from "../../navigation/accessContext";
import { mobileColors } from "../../theme/tokens";
import { BloomTabLayout } from "../../components/BloomTabBar";
import { PresenceHeartbeat } from "../../features/home/PresenceHeartbeat";
import { PushRuntime, useInstallationId } from "../../notifications/pushRuntime";
import { BloomSheet } from "../../components/BloomSheet";
import { ToastHost } from "../../components/Toast";
import { CheckInIcon, UsIcon } from "../../components/dockIcons";
import { phaseFromDashboard } from "../../components/moodModel";
import { HomePainCheckIn } from "../../features/home/HomePainCheckIn";
import { HomeNudges } from "../../features/home/HomeNudges";
import { usePartnerPresent } from "../../features/home/usePartnerPresent";
import { getDockActionKind, getDockRoutes } from "../../navigation/dockRoutes";
import { DEV_ACTION } from "../../dev/devNav";

function GuardedRoutes() {
  const palette = useColorScheme() === "dark" ? mobileColors.dark : mobileColors.light;
  const connection = useConvexConnectionState();
  const guardState = useQuery(api.queries.mobileAccess.getGuardState, {});
  const access = resolveAccessState({
    auth: "authenticated",
    online: connection.isWebSocketConnected,
    user: guardState?.user,
    couple: guardState?.couple,
    backendCurrent: connection.isWebSocketConnected && guardState !== undefined,
  });
  const periodHistory = useQuery(
    api.queries.history.getPeriodHistory,
    access.role === "primary" ? {} : "skip",
  );
  const cycleSetupRoute = resolvePrimaryCycleSetupRoute(access.role, periodHistory);
  const linked = access.state === "primary" || access.state === "partner";
  const dashboard = useQuery(api.queries.dashboard.getDashboardData, access.canRenderProtectedContent ? {} : "skip");
  const together = usePartnerPresent(linked);
  const chatUnread = useQuery(api.queries.messages.unreadSummary, canRenderChatRoute(access) ? {} : "skip");
  const me = useQuery(api.queries.users.getMe, access.canRenderProtectedContent ? {} : "skip");
  const updateTimeZone = useMutation(api.mutations.users.updateUserTimeZone);
  // Keep the account time zone in step with the device, as the web app does on every load.
  useEffect(() => {
    if (!me) return;
    let zone: string | undefined;
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { zone = undefined; }
    if (!zone || zone.length > 128 || zone === me.timeZone) return;
    void updateTimeZone({ timeZone: zone }).catch(() => undefined);
  }, [me?._id, me?.timeZone, updateTimeZone]);
  const [sheetOpen, setSheetOpen] = useState(false);
  useEffect(() => {
    if (!__DEV__ || DEV_ACTION !== "open-action") return;
    const timer = setTimeout(() => setSheetOpen(true), 3000);
    return () => clearTimeout(timer);
  }, []);
  const dark = palette === mobileColors.dark;
  const actionKind = getDockActionKind(access);
  const action = actionKind ? {
    label: actionKind === "check_in" ? "Check in" : "Send your partner some care",
    icon: actionKind === "check_in" ? <CheckInIcon color={palette.accent} /> : <Ionicons name="heart-outline" size={25} color={palette.accent} />,
    onPress: () => setSheetOpen(true),
  } : null;

  if (cycleSetupRoute === "pending") {
    return (
      <SafeAreaView edges={["top"]} style={{ flex: 1, justifyContent: "center", backgroundColor: palette.background }}>
        <ActivityIndicator accessibilityLabel="Checking cycle setup" color={palette.accent} />
      </SafeAreaView>
    );
  }
  if (cycleSetupRoute === "onboarding") {
    return <Redirect href="/onboarding" />;
  }

  return (
    <AccessContext.Provider value={access.state}>
      {access.state === "primary" || access.state === "partner" ? (
        <PresenceHeartbeat />
      ) : null}
      {access.canRenderProtectedContent ? <PushGate /> : null}
      <View style={{ flex: 1, backgroundColor: palette.background }}>
      <Tabs tabBar={() => null} layout={(props) => <BloomTabLayout {...props} dark={dark} showDock={access.canRenderProtectedContent} dockRoutes={getDockRoutes(access)} phase={phaseFromDashboard(dashboard)} together={together} action={action} badges={(chatUnread?.unreadCount ?? 0) > 0 ? ["chat"] : []} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: "transparent" } }}>
        <Tabs.Protected guard={access.canRenderProtectedContent}>
          <Tabs.Screen name="index" options={{ title: "Today", tabBarIcon: ({ color, size }) => <Ionicons name="sunny-outline" color={color} size={size} /> }} />
          <Tabs.Screen name="log" options={{ title: "Cycle", tabBarIcon: ({ color, size }) => <Ionicons name="calendar-outline" color={color} size={size} /> }} />
        </Tabs.Protected>
        <Tabs.Protected guard={canRenderChatRoute(access)}>
          <Tabs.Screen name="chat" options={{ title: "Us", tabBarAccessibilityLabel: "Us, private chat", tabBarIcon: ({ color, size }) => <UsIcon color={color} size={size} /> }} />
        </Tabs.Protected>
        <Tabs.Protected guard={canRenderPartnerRoute(access)}>
          <Tabs.Screen name="partner" options={{ title: "Us", tabBarAccessibilityLabel: "Us, partner connection", href: access.state === "unlinked" ? null : undefined, tabBarIcon: ({ color, size }) => <UsIcon color={color} size={size} /> }} />
        </Tabs.Protected>
        <Tabs.Protected guard={access.canRenderProtectedContent}>
          <Tabs.Screen name="settings" options={{ title: "You", tabBarAccessibilityLabel: "You, settings", tabBarIcon: ({ color, size }) => <Ionicons name="person-outline" color={color} size={size} /> }} />
          <Tabs.Screen name="notifications" options={{ href: null }} />
        </Tabs.Protected>
        <Tabs.Protected guard={!access.canRenderProtectedContent && access.state !== "unlinked"}>
          <Tabs.Screen name="status" options={{ href: null }} />
        </Tabs.Protected>
      </Tabs>
      </View>
      <ToastHost />
      {actionKind ? <BloomSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} palette={palette} title={actionKind === "check_in" ? "How does today feel?" : "Send some care"}>
        {actionKind === "check_in" ? <HomePainCheckIn dark={dark} variant="sheet" onSaved={() => setTimeout(() => setSheetOpen(false), 700)} /> : <HomeNudges dark={dark} />}
      </BloomSheet> : null}
    </AccessContext.Provider>
  );
}

function PushGate() {
  const installationId = useInstallationId();
  const state = useQuery(
    api.queries.pushDevices.getMyPushState,
    installationId === undefined ? "skip" : installationId ? { installationId } : {},
  );
  return <PushRuntime deviceRegistered={state?.deviceRegistered === true} />;
}

export default function AppLayout() {
  return (
    <AuthGate>
      <GuardedRoutes />
    </AuthGate>
  );
}
