import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./Settings.tsx", import.meta.url), "utf8");
const route = readFileSync(new URL("../../app/(app)/settings.tsx", import.meta.url), "utf8");

describe("mobile settings privacy and accessibility", () => {
  it("keys draft-bearing settings state to the authenticated profile", () => {
    expect(source).toContain("key={profile._id}");
  });

  it("offers app-level Light, System, and Dark appearance choices", () => {
    expect(source).toContain("Appearance");
    expect(source).toContain("themeModes.map");
    expect(source).toContain('accessibilityRole="radio"');
    expect(source).toContain("setThemeMode(choice)");
    expect(source).toContain("System follows your device setting.");
  });
  it("keeps pause, context, and sharing controls primary-private", () => {
    expect(source).toContain("{isPrimary ? (");
    expect(source).toContain("Private prediction controls");
    expect(source).toContain("Start private context at");
    expect(source).toContain("Sharing");
    expect(source).toContain("updateSharing(args)");
    expect(source).toContain('getPredictionSegmentOptions, isPrimary ? {} : "skip"');
    expect(route).toContain('access === "primary" || access === "partner" || access === "unlinked_primary" ? <Settings />');
  });

  it("uses the role-specific preference contract and accessible switches", () => {
    expect(source).toContain("getVisibleNotificationPurposes");
    expect(source).toContain('accessibilityRole="switch"');
    expect(source).toContain('accessibilityRole="button"');
    expect(source).toContain("These preferences control the in-app inbox. Push for relationship notices is set separately below.");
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
    expect(source).toContain("Set an account time zone before choosing a reminder time.");
    expect(source).toContain('const scheduledTimeNeedsSave = purpose === "period_window_approaching"');
    expect(source).toContain("cycleWindowPreference ? (");
    expect(source).toContain("Changing your time zone keeps this clock time.");
    expect(source).toContain("timeZoneName={profile.timeZone}");
    expect(source).toContain("Reminder time saved.");
    expect(source).toContain("Unable to update settings. Try again.");
    expect(source).toContain('accessibilityLabel="Loading settings"');
  });

  it("does not offer account erasure while D-012 is unresolved or expose mutation errors", () => {
    expect(source).toContain("Account deletion is unavailable until the retention and deletion policy is approved.");
    expect(source).not.toMatch(/setError\(error\.message\)|console\.(log|error|warn)/i);
  });
});
