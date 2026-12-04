import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./Settings.tsx", import.meta.url), "utf8");
const route = readFileSync(new URL("../../app/(app)/settings.tsx", import.meta.url), "utf8");
const bloom = readFileSync(new URL("../../ui/bloom.tsx", import.meta.url), "utf8");

describe("mobile settings privacy and accessibility", () => {
  it("keys draft-bearing settings state to the authenticated profile", () => {
    expect(source).toContain("key={profile._id}");
  });

  it("offers app-level Light, System, and Dark appearance choices", () => {
    expect(source).toContain("Appearance");
    expect(source).toContain("themeModes.map");
    expect(source).toContain('accessibilityRole="radio"');
    expect(source).toContain("setThemeMode(choice)");
    expect(source).toContain('accessibilityRole="radiogroup"');
    expect(source).toContain("accessibilityState={{ checked: themeMode === choice, disabled: !themeReady }}");
  });
  it("keeps pause, context, and sharing controls primary-private", () => {
    // Cycle group (lengths, predictions, private context) and the sharing row render only for the primary.
    expect(source).toContain("{isPrimary ? <>\n        <GroupLabel palette={palette}>Cycle</GroupLabel>");
    expect(source).toContain('{isPrimary ? <ListRow palette={palette} icon="eye-outline"');
    expect(source).toContain('accessibilityLabel="Pause predictions"');
    expect(source).toContain("Only you see this.");
    expect(source).toContain("Start private context at");
    expect(source).toContain('accessibilityLabel="Share pain details"');
    expect(source).toContain("updateSharing(args)");
    expect(source).toContain('getPredictionSegmentOptions, isPrimary ? {} : "skip"');
    expect(route).toContain('access === "primary" || access === "partner" || access === "unlinked_primary" ? <Settings />');
  });

  it("uses the role-specific preference contract and accessible switches", () => {
    expect(source).toContain("getVisibleNotificationPurposes");
    expect(source).toContain("<Toggle palette={palette} accessibilityLabel={label} value={preference.inAppEnabled}");
    expect(bloom).toMatch(/export function Toggle[\s\S]*?accessibilityRole="switch"[\s\S]*?accessibilityState=\{\{ checked: value, disabled \}\}/);
    expect(source).toContain('accessibilityRole="button"');
    // These toggles only change the in-app inbox; push is managed by PushSettings.
    expect(source).toContain("updatePreference({ purpose, inAppEnabled: value");
    expect(source).toContain("<PushSettings palette={palette} />");
    expect(source).toContain("await unregisterBeforeSignOut(unregisterPush);");
    expect(source).not.toContain("Gate 6");
  });

  it("lets primary users edit the cycle-window reminder in their saved account timezone", () => {
    expect(source).toContain('api.mutations.notifications.setMyPreference');
    expect(source).toContain('isPrimary ? preferenceMap.get("period_window_approaching")');
    expect(source).toContain("DateTimePicker");
    expect(source).toContain('mode="time"');
    expect(source).toContain("profile.timeZone");
    expect(source).toContain("formatReminderTime(selected, profile.timeZone)");
    expect(source).toContain("Save reminder time");
    expect(source).toContain("inAppEnabled: cycleWindowPreference.inAppEnabled");
    expect(source).toContain("localReminderTime: reminderTime");
    // Without an account time zone the reminder time cannot be picked or saved.
    expect(source).toContain("onPress={profile.timeZone && !busy ? () => setReminderPickerOpen(true) : undefined}");
    expect(source).toContain("disabled={busy || !profile.timeZone}");
    expect(source).toContain('const scheduledTimeNeedsSave = purpose === "period_window_approaching"');
    expect(source).toContain('{cycleWindowPreference ? <ListRow palette={palette} icon="alarm-outline" label="Reminder time"');
    expect(source).toContain("timeZoneName={profile.timeZone}");
    expect(source).toContain("Reminder time saved.");
    expect(source).toContain("Unable to update settings. Try again.");
    expect(source).toContain('accessibilityLabel="Loading settings"');
  });

  it("does not offer account erasure while D-012 is unresolved or expose mutation errors", () => {
    expect(source).toContain("Account deletion opens once the data-retention policy is approved.");
    expect(source).not.toMatch(/deleteAccount|deleteMe|eraseAccount|deleteUser|Delete account/i);
    expect(source).not.toMatch(/setError\(error\.message\)|console\.(log|error|warn)/i);
  });
});
