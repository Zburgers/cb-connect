import React, { useEffect, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import * as SecureStore from "expo-secure-store";
import { Platform, StyleSheet, View } from "react-native";
import type { NotificationPurpose } from "@cb-connect/contracts";
import { api } from "../../convex/api";
import type { MobilePalette } from "../../theme/tokens";
import { Card, CardBody, CardTitle, PillButton } from "../../ui/bloom";
import { showToast } from "../../components/Toast";
import { enablePushOnThisDevice } from "../../notifications/deviceRegistration";
import { usePushRegistrationDeps } from "../../notifications/pushRuntime";
import { getVisibleNotificationPurposes } from "./presentation";

const DISMISSED_KEY = "cb-connect-updates-prompt-dismissed";
/** Relationship updates only. Cycle reminders need a chosen time, so they stay in You. */
const RELATIONSHIP_PURPOSES = new Set<NotificationPurpose>(["partner_message", "partner_nudge", "partner_linked", "partner_chat_cleared", "connected_since_updated"]);

/**
 * In-app updates are opt-in per type and start off. This one-time card asks
 * once, on Today, so messages and nudges reach the inbox (and push on
 * Android) from day one. Each type can still be changed in You.
 */
export function UpdatesPrompt({ palette, role, partnerName }: { palette: MobilePalette; role: "primary" | "partner"; partnerName: string }): React.JSX.Element | null {
  const online = useConvexConnectionState().isWebSocketConnected;
  const preferences = useQuery(api.queries.notifications.getMyPreferences, online ? {} : "skip");
  const me = useQuery(api.queries.users.getMe, online ? {} : "skip");
  const dismissedKey = me?._id ? `${DISMISSED_KEY}-${me._id.replace(/[^A-Za-z0-9._-]/g, "")}` : null;
  const setPreference = useMutation(api.mutations.notifications.setMyPreference);
  const setPushPreference = useMutation(api.mutations.pushDevices.setMyPushPreference);
  // Only offer this when the server's in-app inbox is actually on.
  const inboxAvailable = useQuery(api.queries.notifications.getMyInboxAvailability, online ? {} : "skip");
  const pushDeps = usePushRegistrationDeps();
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!dismissedKey) return;
    void SecureStore.getItemAsync(dismissedKey).then((value) => setDismissed(value === "1")).catch(() => setDismissed(false));
  }, [dismissedKey]);

  if (dismissed !== false || !preferences || inboxAvailable !== true) return null;
  const targets = getVisibleNotificationPurposes(role).filter((purpose) => RELATIONSHIP_PURPOSES.has(purpose));
  const byPurpose = new Map(preferences.map((preference) => [preference.purpose, preference]));
  const off = targets.filter((purpose) => byPurpose.get(purpose)?.inAppEnabled !== true);
  if (off.length === 0) return null;

  const dismiss = () => { setDismissed(true); if (dismissedKey) void SecureStore.setItemAsync(dismissedKey, "1").catch(() => undefined); };
  const turnOn = async () => {
    if (busy) return;
    setBusy(true);
    try {
      for (const purpose of off) {
        const current = byPurpose.get(purpose);
        await setPreference({ purpose, inAppEnabled: true, ...(current?.localReminderTime === undefined ? {} : { localReminderTime: current.localReminderTime }) });
      }
      let pushNote = "";
      if (Platform.OS === "android") {
        // Push needs the device registered AND push enabled per purpose (server checks both).
        const result = await enablePushOnThisDevice(pushDeps).catch(() => ({ status: "token_unavailable" as const }));
        if (result.status === "enabled") {
          let failed = 0;
          for (const purpose of targets) {
            await setPushPreference({ purpose: purpose as never, pushEnabled: true }).catch(() => { failed += 1; });
          }
          if (failed > 0) pushNote = " · some notifications couldn’t be turned on, check You";
        } else {
          pushNote = result.status === "permission_denied" ? " · notifications are blocked in system settings" : " · push isn’t available on this device right now";
        }
      }
      showToast(`Updates are on${pushNote}`);
      dismiss();
    } catch {
      showToast("Couldn’t turn updates on. Try again in You.");
    } finally {
      setBusy(false);
    }
  };

  return <Card palette={palette} style={styles.card}>
    <View style={styles.head}>
      <View style={[styles.icon, { backgroundColor: palette.accentSoft }]}><Ionicons name="notifications-outline" size={19} color={palette.accent} /></View>
      <View style={styles.flex}>
        <CardTitle palette={palette}>Get updates from {partnerName}</CardTitle>
        <CardBody palette={palette}>Messages, nudges and connection changes, in your inbox{Platform.OS === "android" ? " and as a notification" : ""}. Never message text or health details.</CardBody>
      </View>
    </View>
    <View style={styles.actions}>
      <PillButton palette={palette} label={busy ? "Turning on…" : "Turn on"} disabled={busy || !online} onPress={() => void turnOn()} />
      <PillButton palette={palette} kind="ghost" label="Not now" disabled={busy} onPress={dismiss} />
    </View>
  </Card>;
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  head: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  actions: { flexDirection: "row", gap: 8 },
});
