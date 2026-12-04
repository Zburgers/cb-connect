import { useEffect, useState } from "react";
import { useAuth } from "@clerk/expo";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { ActivityIndicator, Platform, Pressable, StyleSheet, TextInput, useColorScheme, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { BloomText as Text } from "../../components/BloomText";
import { BloomScreen } from "../../components/BloomScreen";
import { BloomSheet } from "../../components/BloomSheet";
import { bloomFonts } from "../../theme/typography";
import { Card, Chip, Eyebrow, GroupLabel, ListRow, PillButton, Title, Toggle } from "../../ui/bloom";
import { Avatar } from "../home/TodayHeader";
import { formatShortDate } from "../cycle/cycleVisualModel";
import type { NotificationPurpose } from "@cb-connect/contracts";
import { api } from "../../convex/api";
import { mobileColors, type MobilePalette } from "../../theme/tokens";
import { useThemePreference } from "../../theme/ThemePreferenceProvider";
import { themeModes } from "../../theme/themePreference";
import { getNotificationPurposeLabel, getVisibleNotificationPurposes } from "../notifications/presentation";
import { formatReminderTime, parseReminderTime } from "./reminderTime";
import { PushSettings } from "./PushSettings";
import { unregisterBeforeSignOut } from "../../notifications/pushRuntime";

type SharingKey = "sharingPain" | "sharingPhase" | "sharingPeriodWrite";
type Gender = "prefer_not_to_say" | "female" | "male" | "other";
type PartnerType = "partner" | "boyfriend" | "girlfriend" | "spouse" | "other";

const genderOptions: { value: Gender; label: string }[] = [
  { value: "prefer_not_to_say", label: "Prefer not to say" },
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
];

const partnerTypeOptions: { value: PartnerType; label: string }[] = [
  { value: "partner", label: "Partner" },
  { value: "boyfriend", label: "Boyfriend" },
  { value: "girlfriend", label: "Girlfriend" },
  { value: "spouse", label: "Spouse" },
  { value: "other", label: "Other" },
];

type CycleValues = { cycleLength: number; periodLength: number };
type ProfileValues = { preferredName: string; gender: Gender; partnerType: PartnerType };

function sameCycleValues(left: CycleValues, right: CycleValues): boolean {
  return left.cycleLength === right.cycleLength && left.periodLength === right.periodLength;
}

function sameProfileValues(left: ProfileValues, right: ProfileValues): boolean {
  return left.preferredName === right.preferredName && left.gender === right.gender && left.partnerType === right.partnerType;
}

function deviceTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && zone.length <= 128 ? zone : null;
  } catch {
    return null;
  }
}

export function Settings() {
  const palette = useColorScheme() === "dark" ? mobileColors.dark : mobileColors.light;
  const profile = useQuery(api.queries.users.getMe, {});

  if (profile === undefined) {
    return <View style={styles.loading}><ActivityIndicator accessibilityLabel="Loading settings" /></View>;
  }
  if (!profile) {
    return <View accessibilityRole="alert" style={styles.loading}><Text style={{ color: palette.foreground }}>Settings are unavailable for this account.</Text></View>;
  }

  return <ProfileSettings key={profile._id} profile={profile} />;
}

function ProfileSettings({
  profile,
}: {
  profile: {
    _id: string;
    role?: "primary" | "partner";
    preferredName?: string;
    name?: string;
    imageUrl?: string;
    gender?: Gender;
    partnerType?: PartnerType;
    timeZone?: string;
  };
}) {
  const palette = useColorScheme() === "dark" ? mobileColors.dark : mobileColors.light;
  const { mode: themeMode, ready: themeReady, setMode: setThemeMode } = useThemePreference();
  const { signOut } = useAuth();
  const isPrimary = profile?.role === "primary";
  const couple = useQuery(api.queries.couples.getCoupleStatus, {});
  const router = useRouter();
  const [sheet, setSheet] = useState<"cycle" | "sharing" | "context" | "profile" | null>(null);
  const preferences = useQuery(api.queries.notifications.getMyPreferences, {});
  const cycleSettings = useQuery(api.queries.history.getCycleSettings, isPrimary ? {} : "skip");
  const segmentOptions = useQuery(api.queries.history.getPredictionSegmentOptions, isPrimary ? {} : "skip");
  const updatePreference = useMutation(api.mutations.notifications.setMyPreference);
  const updateTimeZone = useMutation(api.mutations.users.updateUserTimeZone);
  const updateProfile = useMutation(api.mutations.users.updateUserPreferences);
  const updateCycleSettings = useMutation(api.mutations.periods.updateCycleSettings);
  const createSegment = useMutation(api.mutations.cycleContext.createPredictionSegment);
  const updateSharing = useMutation(api.mutations.couples.updateSharingSettings);
  const unregisterPush = useMutation(api.mutations.pushDevices.unregisterMyPushInstallation);
  const [nameDraft, setNameDraft] = useState("");
  const [genderDraft, setGenderDraft] = useState<Gender>("prefer_not_to_say");
  const [partnerTypeDraft, setPartnerTypeDraft] = useState<PartnerType>("partner");
  const [profileBaseline, setProfileBaseline] = useState<ProfileValues>({
    preferredName: "",
    gender: "prefer_not_to_say",
    partnerType: "partner",
  });
  const [profileDraftDirty, setProfileDraftDirty] = useState(false);
  const [profileConflict, setProfileConflict] = useState(false);
  const [cycleDraft, setCycleDraft] = useState<CycleValues>(() => ({
    cycleLength: cycleSettings?.cycleLength ?? 28,
    periodLength: cycleSettings?.periodLength ?? 5,
  }));
  const [cycleBaseline, setCycleBaseline] = useState<CycleValues>(() => ({
    cycleLength: cycleSettings?.cycleLength ?? 28,
    periodLength: cycleSettings?.periodLength ?? 5,
  }));
  const [cycleDraftDirty, setCycleDraftDirty] = useState(false);
  const [cycleConflict, setCycleConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [reminderTimeDraft, setReminderTimeDraft] = useState<string | undefined>();
  const [reminderPickerOpen, setReminderPickerOpen] = useState(false);
  const zone = deviceTimeZone();

  useEffect(() => {
    if (!profile) return;
    const saved: ProfileValues = {
      preferredName: profile.preferredName ?? "",
      gender: profile.gender ?? "prefer_not_to_say",
      partnerType: profile.partnerType ?? "partner",
    };
    if (!profileDraftDirty) {
      if (nameDraft !== saved.preferredName) setNameDraft(saved.preferredName);
      if (genderDraft !== saved.gender) setGenderDraft(saved.gender);
      if (partnerTypeDraft !== saved.partnerType) setPartnerTypeDraft(saved.partnerType);
      if (!sameProfileValues(profileBaseline, saved)) setProfileBaseline(saved);
      if (profileConflict) setProfileConflict(false);
    } else if (sameProfileValues(saved, { preferredName: nameDraft, gender: genderDraft, partnerType: partnerTypeDraft })) {
      if (!sameProfileValues(profileBaseline, saved)) setProfileBaseline(saved);
      setProfileDraftDirty(false);
      if (profileConflict) setProfileConflict(false);
    } else if (!sameProfileValues(saved, profileBaseline)) {
      setProfileConflict(true);
    }
  }, [profile?.preferredName, profile?.gender, profile?.partnerType, profileDraftDirty, profileBaseline, nameDraft, genderDraft, partnerTypeDraft, profileConflict]);

  useEffect(() => {
    if (!cycleSettings) return;
    const saved = { cycleLength: cycleSettings.cycleLength, periodLength: cycleSettings.periodLength };
    if (!cycleDraftDirty) {
      if (!sameCycleValues(cycleDraft, saved)) setCycleDraft(saved);
      if (!sameCycleValues(cycleBaseline, saved)) setCycleBaseline(saved);
      if (cycleConflict) setCycleConflict(false);
    } else if (sameCycleValues(saved, cycleDraft)) {
      if (!sameCycleValues(cycleDraft, saved)) setCycleDraft(saved);
      if (!sameCycleValues(cycleBaseline, saved)) setCycleBaseline(saved);
      setCycleDraftDirty(false);
      if (cycleConflict) setCycleConflict(false);
    } else if (!sameCycleValues(saved, cycleBaseline)) {
      setCycleConflict(true);
    }
  }, [cycleSettings?.cycleLength, cycleSettings?.periodLength, cycleDraftDirty, cycleDraft, cycleBaseline, cycleConflict]);

  const run = async (action: () => Promise<unknown>, successMessage?: string) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      setMessage(successMessage ?? "Settings updated.");
      return true;
    } catch (error) {
      const code = error instanceof ConvexError &&
        typeof error.data === "object" &&
        error.data !== null &&
        "code" in error.data
        ? error.data.code
        : undefined;
      if (code === "STALE_CYCLE_SETTINGS") {
        setCycleConflict(true);
        setError("These cycle settings changed elsewhere. Reload before saving.");
      } else if (code === "STALE_PROFILE_PREFERENCES") {
        setProfileConflict(true);
        setError("Profile preferences changed elsewhere. Reload before saving.");
      } else {
        setError("Unable to update settings. Try again.");
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const changeSharing = (key: SharingKey, value: boolean) => {
    const args = key === "sharingPain"
      ? { sharingPain: value }
      : key === "sharingPhase"
        ? { sharingPhase: value }
        : { sharingPeriodWrite: value };
    return run(() => updateSharing(args), "Sharing settings updated.");
  };

  const saveCycleSettings = () => {
    if (!isPrimary || cycleConflict || !cycleSettings) return Promise.resolve(false);
    const current = { cycleLength: cycleSettings.cycleLength, periodLength: cycleSettings.periodLength };
    if (!sameCycleValues(current, cycleBaseline)) {
      setCycleConflict(true);
      setError("These cycle settings changed elsewhere. Reload before saving.");
      return Promise.resolve(false);
    }
    return run(() => updateCycleSettings({ ...cycleDraft, expectedCurrent: cycleBaseline }), "Cycle settings updated.").then((saved) => {
      if (saved) {
        setCycleBaseline(cycleDraft);
        setCycleDraftDirty(false);
        setCycleConflict(false);
      }
      return saved;
    });
  };

  const saveProfilePreferences = () => {
    if (!profile || profileConflict) return Promise.resolve(false);
    const current: ProfileValues = {
      preferredName: profile.preferredName ?? "",
      gender: profile.gender ?? "prefer_not_to_say",
      partnerType: profile.partnerType ?? "partner",
    };
    if (!sameProfileValues(current, profileBaseline)) {
      setProfileConflict(true);
      setError("Profile preferences changed elsewhere. Reload before saving.");
      return Promise.resolve(false);
    }
    return run(() => updateProfile({
      preferredName: nameDraft,
      gender: genderDraft,
      partnerType: partnerTypeDraft,
      expectedCurrent: profileBaseline,
    }), "Profile updated.").then((saved) => {
      if (saved) {
        setProfileBaseline({ preferredName: nameDraft, gender: genderDraft, partnerType: partnerTypeDraft });
        setProfileDraftDirty(false);
        setProfileConflict(false);
      }
      return saved;
    });
  };

  const reloadProfilePreferences = () => {
    if (!profile) return;
    const saved: ProfileValues = {
      preferredName: profile.preferredName ?? "",
      gender: profile.gender ?? "prefer_not_to_say",
      partnerType: profile.partnerType ?? "partner",
    };
    setNameDraft(saved.preferredName);
    setGenderDraft(saved.gender);
    setPartnerTypeDraft(saved.partnerType);
    setProfileBaseline(saved);
    setProfileDraftDirty(false);
    setProfileConflict(false);
  };

  const reloadCycleSettings = () => {
    if (!cycleSettings) return;
    const saved = { cycleLength: cycleSettings.cycleLength, periodLength: cycleSettings.periodLength };
    setCycleDraft(saved);
    setCycleBaseline(saved);
    setCycleDraftDirty(false);
    setCycleConflict(false);
    setError(null);
  };

  const changeCycleDraft = (change: Partial<CycleValues>) => {
    setCycleDraft((current) => ({ ...current, ...change }));
    setCycleDraftDirty(true);
    setCycleConflict(false);
    setError(null);
    setMessage(null);
  };

  if (preferences === undefined || couple === undefined) {
    return <View style={styles.loading}><ActivityIndicator accessibilityLabel="Loading settings" /></View>;
  }

  const visiblePurposes = getVisibleNotificationPurposes(profile.role === "primary" ? "primary" : "partner");
  const preferenceMap = new Map(preferences.map((preference) => [preference.purpose, preference]));
  const cycleWindowPreference = isPrimary ? preferenceMap.get("period_window_approaching") : undefined;
  const savedReminderTime = cycleWindowPreference?.localReminderTime ?? "";
  const reminderTime = reminderTimeDraft ?? savedReminderTime;
  const reminderPickerValue = profile.timeZone
    ? parseReminderTime(reminderTime, profile.timeZone) ?? new Date()
    : new Date();
  const handleReminderPickerChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (event.type === "set" && selected && profile.timeZone) {
      setReminderTimeDraft(formatReminderTime(selected, profile.timeZone));
    }
    setReminderPickerOpen(false);
  };

  const partnerName = couple?.partner ? (couple.partner.nickname || couple.partner.displayName || couple.partner.name || null) : null;
  const linked = Boolean(couple?.isLinked);
  const cap = (value: string) => `${value[0]!.toUpperCase()}${value.slice(1)}`;
  const closeSheet = () => setSheet(null);

  return (
    <BloomScreen palette={palette}>
      <View style={styles.profile}>
        <Avatar name={profile.preferredName || profile.name || null} who="me" size={54} ring={palette.background} imageUrl={profile.imageUrl ?? null} />
        <View style={styles.flex}>
          <Title palette={palette} text={profile.preferredName || profile.name || "You"} size={27} />
          <Text style={[styles.profileSub, { color: palette.muted }]}>{isPrimary ? "Tracking" : "Supporting"}{linked ? ` · connected with ${partnerName ?? "your partner"}` : ""}</Text>
        </View>
      </View>
      {error ? <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>{error}</Text> : null}
      {message ? <Text accessibilityLiveRegion="polite" style={[styles.notice, { color: palette.online }]}>{message}</Text> : null}

      {isPrimary ? <>
        <GroupLabel palette={palette}>Cycle</GroupLabel>
        <Card palette={palette} padded={false} style={styles.group}>
          <ListRow palette={palette} icon="calendar-outline" label="Cycle length" meta={cycleSettings ? `${cycleSettings.cycleLength} days` : "…"} onPress={cycleSettings ? () => setSheet("cycle") : undefined} />
          <ListRow palette={palette} icon="water-outline" label="Period length" meta={cycleSettings ? `${cycleSettings.periodLength} days` : "…"} onPress={cycleSettings ? () => setSheet("cycle") : undefined} />
          <ListRow palette={palette} icon="pulse-outline" label="Predictions" sub={cycleSettings?.predictionPaused ? "Paused · only you are affected" : "On"}
            trailing={<Toggle palette={palette} accessibilityLabel="Pause predictions" value={!(cycleSettings?.predictionPaused ?? false)} disabled={busy || cycleSettings === undefined}
              onValueChange={(on) => void run(() => updateCycleSettings({ predictionPaused: !on }))} />} />
          <ListRow palette={palette} icon="git-branch-outline" label="Private context" sub="Start estimates fresh from a chosen period" onPress={() => setSheet("context")} last />
        </Card>
      </> : null}

      <GroupLabel palette={palette}>Together</GroupLabel>
      <Card palette={palette} padded={false} style={styles.group}>
        {isPrimary ? <ListRow palette={palette} icon="eye-outline" label={`What ${partnerName ?? "your partner"} sees`} meta={couple?.sharingSettings ? [couple.sharingSettings.phase ? "Phase" : null, couple.sharingSettings.pain ? "Pain" : null].filter(Boolean).join(", ") || "Nothing" : null}
          onPress={couple?.sharingSettings ? () => setSheet("sharing") : undefined} /> : null}
        <ListRow palette={palette} icon="link-outline" label="Connection" meta={linked ? partnerName ?? "Connected" : "Not connected"} onPress={() => router.push("/(app)/partner")} last />
      </Card>

      <GroupLabel palette={palette}>Notifications</GroupLabel>
      <Card palette={palette} padded={false} style={styles.group}>
        {visiblePurposes.map((purpose: NotificationPurpose, index) => {
          const preference = preferenceMap.get(purpose);
          if (!preference) return null;
          const scheduledTimeNeedsSave = purpose === "period_window_approaching" && !preference.inAppEnabled && (reminderTime !== savedReminderTime || !savedReminderTime);
          const label = getNotificationPurposeLabel(purpose);
          return <ListRow key={purpose} palette={palette} icon={PURPOSE_ICONS[purpose] ?? "notifications-outline"} label={label}
            last={index === visiblePurposes.length - 1 && !cycleWindowPreference}
            trailing={<Toggle palette={palette} accessibilityLabel={label} value={preference.inAppEnabled} disabled={busy || scheduledTimeNeedsSave}
              onValueChange={(value) => void run(() => updatePreference({ purpose, inAppEnabled: value, ...(preference.localReminderTime === undefined ? {} : { localReminderTime: preference.localReminderTime }) }))} />} />;
        })}
        {cycleWindowPreference ? <ListRow palette={palette} icon="alarm-outline" label="Reminder time" meta={reminderTime || "Choose"} accessibilityLabel={`Reminder time for cycle window: ${reminderTime || "Choose a time"}`}
          onPress={profile.timeZone && !busy ? () => setReminderPickerOpen(true) : undefined} last /> : null}
      </Card>
      {reminderPickerOpen ? <DateTimePicker accessibilityLabel="Cycle window reminder time" mode="time" display={Platform.OS === "ios" ? "spinner" : "default"} timeZoneName={profile.timeZone} value={reminderPickerValue} onChange={handleReminderPickerChange} /> : null}
      {cycleWindowPreference && reminderTime && reminderTime !== savedReminderTime ? <PillButton palette={palette} label="Save reminder time" disabled={busy || !profile.timeZone} grow={false}
        onPress={() => void run(() => updatePreference({ purpose: "period_window_approaching", inAppEnabled: cycleWindowPreference.inAppEnabled, localReminderTime: reminderTime }), "Reminder time saved.").then((saved) => { if (saved) setReminderTimeDraft(undefined); })} /> : null}
      <PushSettings palette={palette} />

      <GroupLabel palette={palette}>App</GroupLabel>
      <Card palette={palette} padded={false} style={styles.group}>
        <ListRow palette={palette} icon="moon-outline" label="Appearance" trailing={<View style={[styles.segment, { backgroundColor: palette.paper2 }]} accessibilityRole="radiogroup">
          {themeModes.map((choice) => <Pressable key={choice} accessibilityRole="radio" accessibilityLabel={`${cap(choice)} appearance`} accessibilityState={{ checked: themeMode === choice, disabled: !themeReady }} disabled={!themeReady}
            onPress={() => void setThemeMode(choice).catch(() => setError("Unable to save appearance preference. Try again."))}
            style={[styles.segmentItem, themeMode === choice ? { backgroundColor: palette.foreground } : null]}>
            <Text style={[styles.segmentText, { color: themeMode === choice ? palette.background : palette.muted }]}>{cap(choice)}</Text>
          </Pressable>)}
        </View>} />
        <ListRow palette={palette} icon="person-outline" label="Profile" meta={profile.preferredName || "Add a name"} onPress={() => setSheet("profile")} />
        <ListRow palette={palette} icon="globe-outline" label="Time zone" sub={zone && zone !== profile.timeZone ? `This device: ${zone}` : null} meta={profile.timeZone ?? "Not set"}
          onPress={zone && zone !== profile.timeZone && !busy ? () => void run(() => updateTimeZone({ timeZone: zone }), "Time zone updated.") : undefined}
          accessibilityLabel={zone && zone !== profile.timeZone ? "Use this device time zone" : "Time zone"} />
        <ListRow palette={palette} icon="log-out-outline" label={busy ? "Signing out…" : "Sign out"} accessibilityLabel={busy ? "Signing out" : "Sign out"} tone="accent" chevron={false} last
          onPress={busy ? undefined : () => void run(async () => { await unregisterBeforeSignOut(unregisterPush); await signOut(); }, "Signed out.")} />
      </Card>
      <Text style={[styles.footnote, { color: palette.faint }]}>Account deletion opens once the data-retention policy is approved.</Text>

      <BloomSheet visible={sheet === "cycle"} onClose={closeSheet} palette={palette} title="Your usual cycle" subtitle="Estimates use these lengths until you’ve logged more cycles.">
        <Stepper palette={palette} label="Cycle length" value={cycleDraft.cycleLength} unit="days" min={21} max={40} disabled={busy}
          onDecrease={() => changeCycleDraft({ cycleLength: cycleDraft.cycleLength - 1 })} onIncrease={() => changeCycleDraft({ cycleLength: cycleDraft.cycleLength + 1 })} />
        <Stepper palette={palette} label="Period length" value={cycleDraft.periodLength} unit="days" min={2} max={8} disabled={busy}
          onDecrease={() => changeCycleDraft({ periodLength: cycleDraft.periodLength - 1 })} onIncrease={() => changeCycleDraft({ periodLength: cycleDraft.periodLength + 1 })} />
        {cycleConflict ? <>
          <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>These cycle settings changed elsewhere. Reload before saving.</Text>
          <PillButton palette={palette} kind="ghost" label="Reload cycle settings" disabled={busy} onPress={reloadCycleSettings} grow={false} />
        </> : null}
        {error && !cycleConflict ? <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>{error}</Text> : null}
        <PillButton palette={palette} label="Save cycle settings" disabled={busy || !cycleDraftDirty || cycleConflict} grow={false} style={styles.go}
          onPress={() => void saveCycleSettings().then((saved) => { if (saved) closeSheet(); })} />
      </BloomSheet>

      <BloomSheet visible={sheet === "sharing"} onClose={closeSheet} palette={palette} title={`What ${partnerName ?? "your partner"} can see`} subtitle="Changes apply right away.">
        {couple?.sharingSettings ? <Card palette={palette} padded={false} style={styles.group}>
          <ListRow palette={palette} icon="calendar-outline" label="Phase and period timing" trailing={<Toggle palette={palette} accessibilityLabel="Share phase" value={couple.sharingSettings.phase} disabled={busy} onValueChange={(value) => void changeSharing("sharingPhase", value)} />} />
          <ListRow palette={palette} icon="pulse-outline" label="Pain check-ins" trailing={<Toggle palette={palette} accessibilityLabel="Share pain details" value={couple.sharingSettings.pain} disabled={busy} onValueChange={(value) => void changeSharing("sharingPain", value)} />} />
          <ListRow palette={palette} icon="water-outline" label={`Let ${partnerName ?? "them"} log my period`} sub={couple.sharingSettings.phase ? null : "Needs phase sharing on"} last
            trailing={<Toggle palette={palette} accessibilityLabel="Allow period assistance" value={couple.sharingSettings.periodWrite} disabled={busy || !couple.sharingSettings.phase} onValueChange={(value) => void changeSharing("sharingPeriodWrite", value)} />} />
        </Card> : <Text style={[styles.notice, { color: palette.muted }]}>Sharing controls are unavailable for this account.</Text>}
        {error ? <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>{error}</Text> : null}
        <PillButton palette={palette} label="Done" onPress={closeSheet} grow={false} style={styles.go} />
      </BloomSheet>

      <BloomSheet visible={sheet === "context"} onClose={closeSheet} palette={palette} title="Private context" subtitle="Start estimates fresh from a period you choose, for example after a big change. Only you see this.">
        {error ? <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>{error}</Text> : null}
        {segmentOptions === undefined ? <ActivityIndicator accessibilityLabel="Loading context options" /> : null}
        {segmentOptions === null ? <Text style={[styles.notice, { color: palette.muted }]}>Unavailable while prediction context is off or history is incomplete.</Text> : null}
        {segmentOptions?.eligibleStartDates.length === 0 ? <Text style={[styles.notice, { color: palette.muted }]}>No eligible periods yet.</Text> : null}
        {segmentOptions?.eligibleStartDates.length ? <Card palette={palette} padded={false} style={styles.group}>
          {segmentOptions.eligibleStartDates.map((date, index, list) => {
            const active = segmentOptions.activeStartDate === date;
            return <ListRow key={date} palette={palette} icon={active ? "checkmark-circle" : "ellipse-outline"} iconColor={active ? palette.online : undefined} label={formatShortDate(date)}
              meta={active ? "Current" : null} accessibilityLabel={active ? `Current context: ${date}` : `Start private context at ${date}`} last={index === list.length - 1}
              onPress={active || busy ? undefined : () => void run(() => createSegment({ startDate: date }), "Private context updated.")} />;
          })}
        </Card> : null}
      </BloomSheet>

      <BloomSheet visible={sheet === "profile"} onClose={closeSheet} palette={palette} title="Profile">
        <TextInput accessibilityLabel="Preferred name" maxLength={40} editable={!busy} placeholder="Preferred name" placeholderTextColor={palette.faint} value={nameDraft}
          onChangeText={(value) => { setNameDraft(value); setProfileDraftDirty(true); setProfileConflict(false); }}
          style={[styles.input, { color: palette.foreground, borderColor: palette.rule, backgroundColor: palette.card }]} />
        <Eyebrow palette={palette}>Gender</Eyebrow>
        <View style={styles.chips}>
          {genderOptions.map((option) => <Chip key={option.value} palette={palette} label={option.label} accessibilityLabel={`Gender: ${option.label}`} selected={genderDraft === option.value} disabled={busy}
            onPress={() => { setGenderDraft(option.value); setProfileDraftDirty(true); setProfileConflict(false); }} />)}
        </View>
        <Eyebrow palette={palette}>Relationship term</Eyebrow>
        <View style={styles.chips}>
          {partnerTypeOptions.map((option) => <Chip key={option.value} palette={palette} label={option.label} accessibilityLabel={`Relationship term: ${option.label}`} selected={partnerTypeDraft === option.value} disabled={busy}
            onPress={() => { setPartnerTypeDraft(option.value); setProfileDraftDirty(true); setProfileConflict(false); }} />)}
        </View>
        {profileConflict ? <>
          <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>Profile preferences changed elsewhere. Reload before saving.</Text>
          <PillButton palette={palette} kind="ghost" label="Reload profile preferences" disabled={busy} onPress={reloadProfilePreferences} grow={false} />
        </> : null}
        {error && !profileConflict ? <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>{error}</Text> : null}
        <PillButton palette={palette} label="Save profile preferences" disabled={busy || profileConflict || !profileDraftDirty} grow={false} style={styles.go}
          onPress={() => void saveProfilePreferences().then((saved) => { if (saved) closeSheet(); })} />
      </BloomSheet>
    </BloomScreen>
  );
}

const PURPOSE_ICONS: Partial<Record<NotificationPurpose, React.ComponentProps<typeof Ionicons>["name"]>> = {
  partner_linked: "link-outline",
  partner_message: "chatbubble-outline",
  partner_nudge: "heart-outline",
  partner_chat_cleared: "chatbubbles-outline",
  connected_since_updated: "calendar-outline",
  period_window_approaching: "time-outline",
};

function Stepper({ palette, label, value, unit, min, max, disabled, onDecrease, onIncrease }: { palette: MobilePalette; label: string; value: number; unit: string; min: number; max: number; disabled: boolean; onDecrease: () => void; onIncrease: () => void }) {
  return <View style={[styles.stepper, { borderColor: palette.rule, backgroundColor: palette.card }]}>
    <Text style={[styles.stepLabel, { color: palette.foreground }]}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${label.toLowerCase()}`} hitSlop={6} disabled={disabled || value <= min} onPress={onDecrease} style={[styles.stepButton, { borderColor: palette.rule, opacity: disabled || value <= min ? 0.4 : 1 }]}>
      <Ionicons name="remove" size={18} color={palette.foreground} />
    </Pressable>
    <Text accessibilityLabel={`${label}: ${value} ${unit}`} style={[styles.stepValue, { color: palette.foreground }]}>{value}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${label.toLowerCase()}`} hitSlop={6} disabled={disabled || value >= max} onPress={onIncrease} style={[styles.stepButton, { borderColor: palette.rule, opacity: disabled || value >= max ? 0.4 : 1 }]}>
      <Ionicons name="add" size={18} color={palette.foreground} />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  profile: { flexDirection: "row", alignItems: "center", gap: 13, marginTop: 8 },
  profileSub: { fontFamily: bloomFonts.regular, fontSize: 13.5, lineHeight: 19, marginTop: 2 },
  notice: { fontFamily: bloomFonts.medium, fontSize: 13.5, lineHeight: 19 },
  group: { paddingHorizontal: 14, paddingVertical: 2 },
  segment: { flexDirection: "row", borderRadius: 11, padding: 3, marginLeft: "auto" },
  segmentItem: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  segmentText: { fontFamily: bloomFonts.semibold, fontSize: 12.5, lineHeight: 17 },
  footnote: { fontFamily: bloomFonts.regular, fontSize: 12.5, lineHeight: 17, textAlign: "center", marginTop: 6 },
  go: { minHeight: 50, borderRadius: 25 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  input: { fontFamily: bloomFonts.regular, fontSize: 15.5, minHeight: 50, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  stepLabel: { flex: 1, fontFamily: bloomFonts.medium, fontSize: 15, lineHeight: 20 },
  stepButton: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  stepValue: { fontFamily: bloomFonts.display, fontSize: 24, lineHeight: 28, minWidth: 30, textAlign: "center" },
});
