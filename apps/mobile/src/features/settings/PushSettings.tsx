import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Linking, Platform, Pressable, StyleSheet, Switch, View } from "react-native";
import { BloomText as Text } from "../../components/BloomText";
import { BloomPanel } from "../../components/BloomPanel";
import { bloomType } from "../../theme/typography";
import type { mobileColors } from "../../theme/tokens";
import { api } from "../../convex/api";
import { getNotificationPurposeLabel } from "../notifications/presentation";
import { disablePushOnThisDevice, enablePushOnThisDevice } from "../../notifications/deviceRegistration";
import { useInstallationId, usePushRegistrationDeps } from "../../notifications/pushRuntime";

type Palette = (typeof mobileColors)["light"] | (typeof mobileColors)["dark"];

/**
 * Contextual push opt-in. Nothing here prompts for permission until the user
 * taps "Turn on push for this device". iPhone builds explain the Home Screen
 * web app route instead (no APNs on the free-account build).
 */
export function PushSettings({ palette }: { palette: Palette }) {
  const installationId = useInstallationId();
  const state = useQuery(
    api.queries.pushDevices.getMyPushState,
    installationId === undefined ? "skip" : installationId ? { installationId } : {},
  );
  const setPushPreference = useMutation(api.mutations.pushDevices.setMyPushPreference);
  const deps = usePushRegistrationDeps();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [deviceOn, setDeviceOn] = useState<boolean | null>(null);

  if (!state || !state.available) return null;
  const registered = deviceOn ?? state.deviceRegistered;

  const run = async (task: () => Promise<string | null>) => {
    setBusy(true);
    setNotice(null);
    try {
      setNotice(await task());
    } catch {
      setNotice("Push settings could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (Platform.OS !== "android") {
    return (
      <BloomPanel palette={palette} variant="quiet">
        <Text allowFontScaling accessibilityRole="header" style={[bloomType.section, { color: palette.foreground }]}>Push notifications</Text>
        <Text allowFontScaling style={[bloomType.caption, { color: palette.muted }]}>
          This iPhone build can't receive push. To get notices on iPhone, open CB Connect in Safari, add it to your Home Screen, and turn on push in its Settings. The inbox here keeps working.
        </Text>
      </BloomPanel>
    );
  }

  return (
    <BloomPanel palette={palette} variant="quiet">
      <Text allowFontScaling accessibilityRole="header" style={[bloomType.section, { color: palette.foreground }]}>Push notifications</Text>
      <Text allowFontScaling style={[bloomType.caption, { color: palette.muted }]}>
        Push shows a short generic notice, like "Message activity", never message text, names or health details. The inbox stays the source of truth.
      </Text>
      {registered ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Turn off push for this device"
          disabled={busy}
          onPress={() => void run(async () => {
            await disablePushOnThisDevice(deps);
            setDeviceOn(false);
            return "Push is off for this device.";
          })}
          style={[styles.button, { borderColor: palette.outline, backgroundColor: palette.surface, opacity: busy ? 0.5 : 1 }]}
        >
          <Text allowFontScaling style={[bloomType.button, { color: palette.foreground }]}>Turn off push for this device</Text>
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Turn on push for this device"
          disabled={busy}
          onPress={() => void run(async () => {
            const result = await enablePushOnThisDevice(deps);
            if (result.status === "enabled") {
              setDeviceOn(true);
              return "Push is on for this device.";
            }
            if (result.status === "permission_denied") {
              if (!result.canAskAgain) void Linking.openSettings();
              return "Notifications are blocked for CB Connect in system settings.";
            }
            return "This device couldn't get a push token. Try again later.";
          })}
          style={[styles.button, { borderColor: palette.outline, backgroundColor: palette.surface, opacity: busy ? 0.5 : 1 }]}
        >
          <Text allowFontScaling style={[bloomType.button, { color: palette.foreground }]}>Turn on push for this device</Text>
        </Pressable>
      )}
      {state.purposes.map((preference) => (
        <View key={preference.purpose} style={styles.switchRow}>
          <Text allowFontScaling style={[styles.switchLabel, { color: palette.foreground }]}>
            {getNotificationPurposeLabel(preference.purpose)}
          </Text>
          <Switch
            accessibilityLabel={`Push: ${getNotificationPurposeLabel(preference.purpose)}`}
            accessibilityRole="switch"
            trackColor={{ false: palette.border, true: palette.sage }}
            disabled={busy || !registered}
            value={preference.pushEnabled}
            onValueChange={(value) => void run(async () => {
              await setPushPreference({ purpose: preference.purpose, pushEnabled: value });
              return null;
            })}
          />
        </View>
      ))}
      {notice ? <Text allowFontScaling accessibilityLiveRegion="polite" style={{ color: palette.muted }}>{notice}</Text> : null}
    </BloomPanel>
  );
}

const styles = StyleSheet.create({
  switchRow: { minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 },
  switchLabel: { flex: 1, ...bloomType.body },
  button: { minHeight: 52, alignSelf: "flex-start", justifyContent: "center", borderWidth: 1, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 },
});
