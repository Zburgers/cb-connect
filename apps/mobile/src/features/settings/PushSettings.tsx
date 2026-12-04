import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Linking, Platform, StyleSheet } from "react-native";
import { BloomText as Text } from "../../components/BloomText";
import { bloomFonts } from "../../theme/typography";
import type { mobileColors } from "../../theme/tokens";
import { Card, ListRow, Toggle } from "../../ui/bloom";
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
      <Card palette={palette} padded={false} style={styles.group}>
        <ListRow palette={palette} icon="phone-portrait-outline" label="Push on iPhone" sub="Add CB Connect to your Home Screen from Safari, then turn push on in its settings. The inbox here always works." last />
      </Card>
    );
  }

  return (
    <>
      <Card palette={palette} padded={false} style={styles.group}>
        <ListRow palette={palette} icon="notifications-circle-outline" label="Push on this phone" sub={registered ? "On · short generic notices, never message text or health details" : "Off · notices still land in your inbox"}
          trailing={<Toggle palette={palette} accessibilityLabel={registered ? "Turn off push for this device" : "Turn on push for this device"} value={registered} disabled={busy}
            onValueChange={(on) => void run(async () => {
              if (!on) {
                await disablePushOnThisDevice(deps);
                setDeviceOn(false);
                return "Push is off for this device.";
              }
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
            })} />}
          last={!registered} />
        {registered ? state.purposes.map((preference, index) => {
          const label = getNotificationPurposeLabel(preference.purpose);
          return <ListRow key={preference.purpose} palette={palette} icon="ellipse-outline" iconColor={palette.faint} label={label} last={index === state.purposes.length - 1}
            trailing={<Toggle palette={palette} accessibilityLabel={`Push: ${label}`} value={preference.pushEnabled} disabled={busy}
              onValueChange={(value) => void run(async () => {
                await setPushPreference({ purpose: preference.purpose, pushEnabled: value });
                return null;
              })} />} />;
        }) : null}
      </Card>
      {notice ? <Text allowFontScaling accessibilityLiveRegion="polite" style={[styles.notice, { color: palette.muted }]}>{notice}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  group: { paddingHorizontal: 14, paddingVertical: 2 },
  notice: { fontFamily: bloomFonts.medium, fontSize: 13, lineHeight: 18, marginTop: 6, marginHorizontal: 4 },
});
