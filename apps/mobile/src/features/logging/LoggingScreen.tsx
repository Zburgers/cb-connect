import { useContext, useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, useColorScheme, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { api } from "../../convex/api";
import { loggingApi } from "./loggingApi";
import { AccessContext } from "../../navigation/accessContext";
import { mobileColors, type MobilePalette } from "../../theme/tokens";
import { CycleOverview } from "../cycle/CycleOverview";
import { calendarEstimatesAllowed, ringFromDashboard } from "../cycle/todayModel";
import { addDays, daysBetween, findOverlap, formatRange, formatShortDate } from "../cycle/cycleVisualModel";
import { RangeCalendar } from "../cycle/RangeCalendar";
import { showToast } from "../../components/Toast";
import { DEV_ACTION } from "../../dev/devNav";
import { BloomScreen } from "../../components/BloomScreen";
import { BloomSheet } from "../../components/BloomSheet";
import { bloomFonts } from "../../theme/typography";
import { BloomText as Text } from "../../components/BloomText";
import { Card, Chip, Eyebrow, GroupLabel, ListRow, PillButton, Title } from "../../ui/bloom";
import { FEELINGS, feelingForScore } from "../home/FeelCard";
import { dateDaysAgo, isValidTimeZone, localDate, loggingErrorMessage, periodSuccessMessage } from "./logging";
import { DateField } from "./DateField";
import { buildHistoryCsv, historyCsvFilename } from "./historyExport";

type PainTag = "cramps" | "headache" | "back" | "fatigue" | "other";
type PainDraft = { score: string; tags: PainTag[]; note: string };

const painTagLabels: Record<string, string> = {
  cramps: "Cramps",
  headache: "Head pressure",
  back: "Backache",
  fatigue: "Low energy",
  other: "Something else",
};

function certaintyLabel(certainty: "exact" | "approximate" | "legacy_unknown" | undefined) {
  if (certainty === "approximate") return "approximate";
  if (certainty === "legacy_unknown") return "needs review";
  return null;
}

function Confirmation({ label, checked, hint, onPress, disabled, palette }: { label: string; checked: boolean; hint: string; onPress: () => void; disabled: boolean; palette: MobilePalette }) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked, disabled }} disabled={disabled} onPress={onPress}
    style={[styles.confirm, { borderColor: palette.rule, opacity: disabled ? 0.5 : 1 }]}>
    <Ionicons name={checked ? "checkbox" : "square-outline"} size={20} color={checked ? palette.online : palette.faint} />
    <View style={styles.flex}>
      <Text style={[styles.confirmLabel, { color: palette.foreground }]}>{label}</Text>
      <Text style={[styles.hint, { color: palette.muted }]}>{hint}</Text>
    </View>
  </Pressable>;
}

function FieldLabel({ palette, children }: { palette: MobilePalette; children: string }) {
  return <Eyebrow palette={palette} style={styles.fieldLabel}>{children}</Eyebrow>;
}

export function LoggingScreen() {
  const access = useContext(AccessContext);
  const role = access === "partner" ? "partner" : "primary";
  const online = useConvexConnectionState().isWebSocketConnected;
  const account = useQuery(api.queries.users.getMe, online ? {} : "skip");
  const palette = mobileColors[useColorScheme() === "dark" ? "dark" : "light"];
  const timeZone = account?.timeZone;
  const now = new Date();
  const today = online && isValidTimeZone(timeZone) ? localDate(now, timeZone) : null;
  const dateContextReady = today !== null;
  const periodHistory = useQuery(loggingApi.history.getPeriodHistory, online ? {} : "skip");
  const painHistory = useQuery(loggingApi.history.getPainHistory, online && today && timeZone
    ? { startDate: dateDaysAgo(365, now, timeZone), endDate: today }
    : "skip");
  const timelineHistory = useQuery(loggingApi.history.getTimelineHistory, online && today && timeZone
    ? { startDate: dateDaysAgo(90, now, timeZone), endDate: today }
    : "skip");
  const capabilities = useQuery(api.queries.capabilities.getCapabilities, online ? {} : "skip");
  const cycleSettings = useQuery(api.queries.history.getCycleSettings, online && role === "primary" ? {} : "skip");
  const dashboard = useQuery(api.queries.dashboard.getDashboardData, online ? {} : "skip");
  const estimatesAllowed = calendarEstimatesAllowed(dashboard, cycleSettings?.predictionPaused);
  const factsEnabled = capabilities?.cycleFactsV1 === true;
  const startSelf = useMutation(loggingApi.periods.logPeriodStart);
  const endSelf = useMutation(loggingApi.periods.logPeriodEnd);
  const startAssist = useMutation(loggingApi.periods.assistLogPeriodStart);
  const endAssist = useMutation(loggingApi.periods.assistLogPeriodEnd);
  const updateSelf = useMutation(loggingApi.periods.updatePeriodEvent);
  const updateAssist = useMutation(loggingApi.periods.correctAssistedPeriodEvent);
  const savePain = useMutation(loggingApi.painLog.createOrUpdatePainLog);
  const deletePeriod = useMutation(loggingApi.periods.deletePeriodEvent);
  const [startDate, setStartDate] = useState<string | null>(null);
  const [endDate, setEndDate] = useState("");
  const [painDate, selectPainDate] = useState<string | null>(null);
  const [painDraft, setPainDraft] = useState<{ key: string; changes: Partial<PainDraft> } | null>(null);
  const [certainty, setCertainty] = useState<"exact" | "approximate">("exact");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editAuthorityVersion, setEditAuthorityVersion] = useState<number | null>(null);
  const [editStartDate, setEditStartDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [promoteStartCertainty, setPromoteStartCertainty] = useState(false);
  const [promoteEndCertainty, setPromoteEndCertainty] = useState(false);
  const [editEndCertainty, setEditEndCertainty] = useState<"exact" | "approximate">("approximate");
  const [deleteConfirming, setDeleteConfirming] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [sheet, setSheet] = useState<"period" | "edit" | "pain" | null>(__DEV__ && DEV_ACTION === "open-period" ? "period" : null);
  const openPeriod = useMemo(() => periodHistory?.find((item) => !item.endDate && item._id), [periodHistory]);
  const periodWritesReady = dateContextReady && periodHistory !== undefined && capabilities !== undefined;
  const disabledPeriod = !periodWritesReady || busy;
  const selectedStartDate = startDate ?? (role === "partner" ? "" : today ?? "");
  const selectedPainDate = painDate ?? today ?? "";
  const selectedPain = useQuery(loggingApi.history.getPainHistory,
    dateContextReady && role === "primary" && selectedPainDate
      ? { startDate: selectedPainDate, endDate: selectedPainDate }
      : "skip",
  );
  const painWritesReady = dateContextReady && selectedPain !== undefined;
  const disabledPain = !painWritesReady || busy;
  const existingPain = selectedPain?.find((entry) => entry.date === selectedPainDate);
  const painDraftKey = `${account?._id ?? ""}:${selectedPainDate}`;
  const painChanges = painDraft?.key === painDraftKey ? painDraft.changes : undefined;
  const painScore = painChanges?.score ?? String(existingPain?.painScore ?? 0);
  const painTags = painChanges?.tags ?? existingPain?.tags ?? [];
  const note = painChanges?.note ?? existingPain?.note ?? "";

  const changePain = (changes: Partial<PainDraft>) => {
    if (disabledPain) return;
    setPainDraft((current) => ({
      key: painDraftKey,
      changes: { ...(current?.key === painDraftKey ? current.changes : {}), ...changes },
    }));
  };
  const setPainDate = (date: string) => {
    if (date === selectedPainDate) return;
    setPainDraft(null);
    selectPainDate(date);
  };
  const setPainScore = (score: string) => changePain({ score });
  const setNote = (value: string) => changePain({ note: value });
  const togglePainTag = (tag: PainTag) => changePain({
    tags: painTags.includes(tag) ? painTags.filter((item) => item !== tag) : [...painTags, tag],
  });

  const run = async (work: () => Promise<unknown>, success: string) => {
    setError(""); setSaved(""); setBusy(true);
    try { await work(); setSaved(success); setSheet(null); showToast(success); }
    catch (failure) {
      setError(loggingErrorMessage(failure));
      // The start was saved but the end wasn't: close the sheet so a retry can't
      // turn into "it ended" on the start date.
      if (failure instanceof Error && failure.message === "START_SAVED_END_FAILED") { setSheet(null); setStartDate(""); setEndDate(""); }
    }
    finally { setBusy(false); }
  };

  const savePeriod = () => run(async () => {
    if (!online) throw new Error("offline");
    if (!periodWritesReady) throw new Error("DATE_CONTEXT_UNAVAILABLE");
    if (!selectedStartDate.trim()) throw new Error("DATE_SELECTION_REQUIRED");
    if (openPeriod?._id) {
      const args = { endDate: selectedStartDate, ...(factsEnabled ? { endCertainty: certainty } : {}), periodEventId: openPeriod._id, ...(openPeriod.authorityVersion !== undefined ? { expectedAuthorityVersion: openPeriod.authorityVersion } : {}) };
      await (role === "partner" ? endAssist(args) : endSelf(args));
      return;
    }
    const started = await (role === "partner"
      ? startAssist({ startDate: selectedStartDate, ...(factsEnabled ? { startCertainty: certainty } : {}) })
      : startSelf({ startDate: selectedStartDate, ...(factsEnabled ? { startCertainty: certainty } : {}) }));
    if (endDate) {
      try {
        const args = { endDate, ...(factsEnabled ? { endCertainty: certainty } : {}), periodEventId: started.eventId, expectedAuthorityVersion: 1 };
        await (role === "partner" ? endAssist(args) : endSelf(args));
      } catch {
        throw new Error("START_SAVED_END_FAILED");
      }
    }
  }, periodSuccessMessage(Boolean(openPeriod), Boolean(endDate)));

  const savePainEntry = () => run(async () => {
    if (!online) throw new Error("offline");
    if (!painWritesReady) throw new Error("DATE_CONTEXT_UNAVAILABLE");
    const score = Number(painScore);
    if (!Number.isInteger(score) || score < 0 || score > 10) throw new Error("invalid pain score");
    await savePain({ date: selectedPainDate, painScore: score, tags: [...painTags], ...(note ? { note } : {}) });
  }, "Check-in saved.");

  const correct = (period: NonNullable<typeof periodHistory>[number]) => run(async () => {
    if (!periodWritesReady) throw new Error("DATE_CONTEXT_UNAVAILABLE");
    if (!period._id || !period.canCorrect || period.authorityVersion === undefined) throw new Error("not authorized");
    if (editing !== period._id || editAuthorityVersion === null || period.authorityVersion !== editAuthorityVersion) {
      throw new Error("STALE_AUTHORITY_VERSION");
    }
    const args = {
      periodEventId: period._id,
      startDate: editStartDate,
      ...(editEndDate ? {
        endDate: editEndDate,
        ...(factsEnabled ? { endCertainty: promoteEndCertainty ? "exact" as const : editEndCertainty } : {}),
        ...(factsEnabled && promoteEndCertainty ? { promoteEndCertainty: true } : {}),
      } : {}),
      ...(factsEnabled && promoteStartCertainty ? { promoteStartCertainty: true } : {}),
      expectedAuthorityVersion: editAuthorityVersion,
    };
    if (role === "partner") await updateAssist(args);
    else await updateSelf(args);
    setEditing(null);
  }, "Period correction saved.");

  const removePeriod = (period: NonNullable<typeof periodHistory>[number]) => run(async () => {
    if (!online) throw new Error("offline");
    if (!periodWritesReady) throw new Error("DATE_CONTEXT_UNAVAILABLE");
    if (role !== "primary" || !period._id || !period.canCorrect || period.authorityVersion === undefined) throw new Error("not authorized");
    // Same contract as web: version-checked tombstones when cycle facts are on, a plain delete otherwise.
    await deletePeriod(factsEnabled
      ? { periodEventId: period._id, expectedAuthorityVersion: period.authorityVersion, requireTombstone: true }
      : { periodEventId: period._id });
    setDeleteConfirming(null);
  }, "Period entry removed.");

  const exportHistory = async () => {
    if (!today || periodHistory === undefined || timelineHistory === undefined) return;
    setError(""); setSaved(""); setExporting(true);
    let file: File | null = null;
    try {
      const csv = buildHistoryCsv({
        periods: periodHistory,
        timeline: timelineHistory,
        isPartner: role === "partner",
      });
      file = new File(Paths.cache, `${Date.now()}-${historyCsvFilename(today)}`);
      file.create();
      file.write(csv);
      await Sharing.shareAsync(file.uri, { mimeType: "text/csv", dialogTitle: "Share cycle history" });
      setSaved("History is ready to share.");
    } catch {
      setError("Could not prepare or share history. Try again when your device is available.");
    } finally {
      try {
        if (file?.exists) file.delete();
      } catch {
        // A temporary export is best-effort cleanup; cleanup failures don't hide the share result.
      }
      setExporting(false);
    }
  };

  const sortedPeriods = useMemo(() => [...(periodHistory ?? [])].sort((a, b) => b.startDate.localeCompare(a.startDate)), [periodHistory]);
  const ring = ringFromDashboard(dashboard);
  // Anchor on the server's own date so the calendar and Today's ring agree across midnight and time zones.
  const anchorDate = dashboard?.calendarDate && /^\d{4}-\d{2}-\d{2}$/.test(dashboard.calendarDate) ? dashboard.calendarDate : today;
  const anchor = ring && anchorDate ? { start: addDays(anchorDate, -(ring.day - 1)), length: ring.length } : null;
  const recentCheckIns = useMemo(() => [...(painHistory ?? [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6), [painHistory]);
  const checkInDates = useMemo(() => new Set((painHistory ?? []).map((entry) => entry.date)), [painHistory]);
  const editingPeriod = editing ? periodHistory?.find((item) => item._id === editing) ?? null : null;
  const openEdit = (period: NonNullable<typeof periodHistory>[number]) => {
    if (!period._id || period.authorityVersion === undefined) return;
    setError(""); setSaved("");
    setEditing(period._id);
    setEditAuthorityVersion(period.authorityVersion);
    setEditStartDate(period.startDate);
    setEditEndDate(period.endDate ?? "");
    setPromoteStartCertainty(false);
    setPromoteEndCertainty(false);
    setEditEndCertainty(period.endCertainty === "exact" ? "exact" : "approximate");
    setDeleteConfirming(null);
    setSheet("edit");
  };
  const overlap = !openPeriod && today && periodHistory && selectedStartDate
    ? findOverlap(selectedStartDate, endDate || selectedStartDate, today, periodHistory)
    : null;
  // A past start without an end would create an open period behind later ones.
  const needsEnd = Boolean(!openPeriod && selectedStartDate && !endDate && periodHistory?.some((item) => item.startDate > selectedStartDate));
  const periodSaveLabel = !selectedStartDate
    ? "Pick a day"
    : needsEnd
      ? "Tap the last day too"
    : overlap
      ? `Overlaps your ${overlap.endDate ? formatRange(overlap.startDate, overlap.endDate) : formatShortDate(overlap.startDate)} period`
      : openPeriod
        ? `It ended · ${formatShortDate(selectedStartDate)}`
        : endDate
          ? `Add period · ${formatRange(selectedStartDate, endDate)}`
          : `Log period start · ${formatShortDate(selectedStartDate)}`;
  const closeSheet = () => { setSheet(null); setEditing(null); setDeleteConfirming(null); };
  const partnerView = role === "partner";

  return <BloomScreen palette={palette}>
    <View style={styles.heading}>
      <Eyebrow palette={palette}>{partnerView ? "Shared with you · view and assist" : "Your cycle history"}</Eyebrow>
      <Title palette={palette} text="Cycle" />
    </View>
    {!online ? <Text accessibilityRole="alert" style={[styles.notice, { color: palette.muted }]}>Offline. Nothing can be saved until your connection returns.</Text> : null}
    {online && account !== undefined && !isValidTimeZone(timeZone) ? <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>Your account timezone is missing. Set it in You before logging.</Text> : null}
    {today && periodHistory !== undefined ? <CycleOverview today={today} periods={periodHistory} palette={palette} cycleLength={cycleSettings?.cycleLength} periodLength={cycleSettings?.periodLength} estimatesAllowed={estimatesAllowed} checkInDates={checkInDates} anchor={anchor} /> : null}

    <View style={styles.actions}>
      <PillButton palette={palette} kind={openPeriod ? "solid" : "ghost"} label={openPeriod ? "End current period" : partnerView ? "Log a period for them" : "Add a period"}
        accessibilityLabel={openPeriod ? "Confirm period end" : "Add a period"} disabled={!periodWritesReady}
        onPress={() => { setError(""); setSaved(""); setStartDate(""); setEndDate(""); setSheet("period"); }} />
    </View>
    {saved ? <Text accessibilityLiveRegion="polite" style={[styles.notice, { color: palette.online }]}>{saved}</Text> : null}
    {error && !sheet ? <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>{error}</Text> : null}

    <GroupLabel palette={palette}>{partnerView ? "Shared history" : "Periods"}</GroupLabel>
    <Card palette={palette} padded={false} style={styles.listCard}>
      {periodHistory === undefined ? <Text style={[styles.empty, { color: palette.muted }]}>Loading history…</Text> : null}
      {periodHistory?.length === 0 ? <Text style={[styles.empty, { color: palette.muted }]}>No periods logged yet.</Text> : null}
      {sortedPeriods.slice(0, 12).map((period, index, list) => {
        const range = period.endDate ? formatRange(period.startDate, period.endDate) : `${formatShortDate(period.startDate)} · ongoing`;
        const days = period.endDate ? daysBetween(period.endDate, period.startDate) + 1 : null;
        const tag = certaintyLabel(period.startCertainty);
        const who = period.source === "system" ? "auto-ended" : period.createdByViewer ? (partnerView ? "added by you" : null) : `added by ${period.createdByName}`;
        const editable = Boolean(period.canCorrect && period._id && period.authorityVersion !== undefined);
        return <ListRow key={period._id ?? period.startDate} palette={palette} icon="water-outline" iconColor={palette.phase.menstruation}
          label={range} sub={[days ? `${days} day${days === 1 ? "" : "s"}` : null, tag, who].filter(Boolean).join(" · ") || null}
          meta={editable ? "Edit" : null} onPress={editable ? () => openEdit(period) : undefined}
          accessibilityLabel={editable ? `Correct period ${range}` : range} last={index === list.length - 1} />;
      })}
    </Card>

    {recentCheckIns.length ? <>
      <GroupLabel palette={palette}>{partnerView ? "Check-ins they share" : "Recent check-ins"}</GroupLabel>
      <Card palette={palette} padded={false} style={styles.listCard}>
        {recentCheckIns.map((entry, index, list) => <ListRow key={entry.date} palette={palette} icon="pulse-outline" iconColor={palette.phase.luteal}
          label={`${feelingForScore(entry.painScore) ?? "Logged"} · ${entry.painScore}/10`} sub={[formatShortDate(entry.date), entry.tags.map((tag) => painTagLabels[tag] ?? tag).join(", ") || null, !partnerView && entry.note ? `“${entry.note}”` : null].filter(Boolean).join(" · ")}
          last={index === list.length - 1} />)}
      </Card>
    </> : null}

    <GroupLabel palette={palette}>More</GroupLabel>
    <Card palette={palette} padded={false} style={styles.listCard}>
      {role === "primary" ? <ListRow palette={palette} icon="pulse-outline" label="Log a past check-in" sub="Pain, tags and a private note" onPress={() => { setError(""); setSaved(""); setSheet("pain"); }} /> : null}
      <ListRow palette={palette} icon="share-outline" label={exporting ? "Preparing…" : "Export history (CSV)"} accessibilityLabel="Export CSV"
        onPress={!today || periodHistory === undefined || timelineHistory === undefined || exporting ? undefined : () => void exportHistory()} last />
    </Card>

    <BloomSheet visible={sheet === "period"} onClose={closeSheet} palette={palette} title={openPeriod ? "When did it end?" : partnerView ? "Log their period" : "When did it start?"}>
      <Text style={[styles.sub, { color: palette.muted }]}>{openPeriod ? `Started ${formatShortDate(openPeriod.startDate)}. Tap the last day.` : partnerView ? "Tap the first day in their calendar, then the last day if it has ended." : "Tap the first day. If it’s already over, tap the last day too."}</Text>
      {role === "primary" && today && timeZone ? <View style={styles.quick}>
        <Chip palette={palette} label="Today" selected={selectedStartDate === today} disabled={disabledPeriod} onPress={() => setStartDate(today)} />
        <Chip palette={palette} label="Yesterday" selected={selectedStartDate === dateDaysAgo(1, now, timeZone)} disabled={disabledPeriod} onPress={() => setStartDate(dateDaysAgo(1, now, timeZone))} />
      </View> : null}
      {today && periodHistory ? <Card palette={palette} style={styles.calendarCard}>
        <RangeCalendar palette={palette} today={today} periods={openPeriod ? periodHistory.filter((item) => item._id !== openPeriod._id) : periodHistory}
          start={selectedStartDate || null} end={endDate || null} singleDay={Boolean(openPeriod)}
          maxDate={role === "primary" ? today : today ? addDays(today, 1) : null} minDate={openPeriod?.startDate ?? null}
          onChange={({ start, end }) => { setStartDate(start ?? ""); setEndDate(end ?? ""); }} />
      </Card> : null}
      {factsEnabled ? <View style={styles.quick}>
        <Chip palette={palette} label="Exact date" selected={certainty === "exact"} disabled={disabledPeriod} onPress={() => setCertainty("exact")} />
        <Chip palette={palette} label="Approximate" accessibilityLabel="Approximate date" selected={certainty === "approximate"} disabled={disabledPeriod} onPress={() => setCertainty("approximate")} />
      </View> : null}
      {error ? <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>{error}</Text> : null}
      <PillButton palette={palette} label={busy ? "Saving…" : periodSaveLabel} accessibilityLabel={openPeriod ? "Confirm end" : "Save period"}
        disabled={disabledPeriod || !selectedStartDate.trim() || Boolean(overlap) || needsEnd} onPress={() => void savePeriod()} style={styles.go} grow={false} />
    </BloomSheet>

    <BloomSheet visible={sheet === "edit" && Boolean(editingPeriod)} onClose={closeSheet} palette={palette} title="Change these dates">
      {editingPeriod ? <>
        <Text style={[styles.sub, { color: palette.muted }]}>{editingPeriod.endDate ? formatRange(editingPeriod.startDate, editingPeriod.endDate) : `Started ${formatShortDate(editingPeriod.startDate)}`}</Text>
        <FieldLabel palette={palette}>Start date</FieldLabel>
        <DateField label="Corrected period start date" value={editStartDate} onChange={setEditStartDate} palette={palette} disabled={disabledPeriod} maximumDate={role === "primary" ? today ?? undefined : undefined} />
        <FieldLabel palette={palette}>End date</FieldLabel>
        <DateField label="Corrected period end date" value={editEndDate} onChange={setEditEndDate} palette={palette} disabled={disabledPeriod} placeholder="Blank means it’s still going" maximumDate={role === "primary" ? today ?? undefined : undefined} minimumDate={editStartDate || undefined} clearable />
        {factsEnabled && editingPeriod.startCertainty !== "exact" ? <Confirmation label="Confirm this start date is exact" checked={promoteStartCertainty} hint="Leave unchecked to keep it approximate." disabled={disabledPeriod} palette={palette} onPress={() => setPromoteStartCertainty((checked) => !checked)} /> : null}
        {factsEnabled && editEndDate && editingPeriod.endCertainty !== "exact" ? <Confirmation label="Confirm this end date is exact" checked={promoteEndCertainty} hint="Leave unchecked to save it as approximate." disabled={disabledPeriod} palette={palette} onPress={() => setPromoteEndCertainty((checked) => !checked)} /> : null}
        {error ? <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>{error}</Text> : null}
        <PillButton palette={palette} label={busy ? "Saving…" : "Save correction"} disabled={disabledPeriod || !editStartDate.trim()} onPress={() => void correct(editingPeriod)} style={styles.go} grow={false} />
        {role === "primary" ? deleteConfirming === editingPeriod._id ? <View style={styles.deleteBox}>
          <Text accessibilityRole="alert" style={[styles.hint, { color: palette.accentInk }]}>Delete this period? This changes your cycle history.</Text>
          <View style={styles.quick}>
            <PillButton palette={palette} label="Delete" accessibilityLabel="Confirm delete period" disabled={disabledPeriod} onPress={() => void removePeriod(editingPeriod)} />
            <PillButton palette={palette} kind="ghost" label="Keep it" accessibilityLabel="Cancel delete period" disabled={busy} onPress={() => setDeleteConfirming(null)} />
          </View>
        </View> : <Pressable accessibilityRole="button" accessibilityLabel="Delete period" disabled={disabledPeriod} onPress={() => setDeleteConfirming(editingPeriod._id!)} style={styles.deleteLink}>
          <Text style={[styles.deleteText, { color: palette.accent }]}>Delete this period</Text>
        </Pressable> : null}
      </> : null}
    </BloomSheet>

    {role === "primary" ? <BloomSheet visible={sheet === "pain"} onClose={closeSheet} palette={palette} title="A past check-in">
      <FieldLabel palette={palette}>Day</FieldLabel>
      <DateField label="Pain log date" value={selectedPainDate} onChange={setPainDate} palette={palette} disabled={!dateContextReady || busy} maximumDate={today ?? undefined} />
      <View style={styles.feelGrid}>
        {FEELINGS.map((feeling) => {
          const on = feelingForScore(Number(painScore)) === feeling.label;
          return <Pressable key={feeling.label} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: disabledPain }} accessibilityLabel={`Felt ${feeling.label.toLowerCase()}`} disabled={disabledPain}
            onPress={() => setPainScore(String(feeling.score))}
            style={[styles.feel, { borderColor: on ? palette.foreground : palette.rule, borderWidth: on ? 1.5 : 1, backgroundColor: on ? palette.surface : "transparent" }]}>
            <Text style={[styles.feelText, { color: palette.foreground }]}>{feeling.label}</Text>
          </Pressable>;
        })}
      </View>
      <View style={styles.scoreRow}>
        <Text style={[styles.hint, { color: palette.muted }]}>Pain score</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Less pain" disabled={disabledPain || Number(painScore) <= 0} hitSlop={6} onPress={() => setPainScore(String(Math.max(0, Number(painScore) - 1)))} style={[styles.step, { borderColor: palette.rule }]}><Ionicons name="remove" size={18} color={palette.foreground} /></Pressable>
        <Text accessibilityLabel={`Pain score ${painScore} out of 10`} style={[styles.score, { color: palette.foreground }]}>{painScore}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="More pain" disabled={disabledPain || Number(painScore) >= 10} onPress={() => setPainScore(String(Math.min(10, Number(painScore) + 1)))} style={[styles.step, { borderColor: palette.rule }]}><Ionicons name="add" size={18} color={palette.foreground} /></Pressable>
      </View>
      <View style={styles.quick}>
        {(["cramps", "headache", "back", "fatigue", "other"] as const).map((tag) => <Chip key={tag} palette={palette} label={painTagLabels[tag]!} selected={painTags.includes(tag)} disabled={disabledPain}
          accessibilityLabel={`${painTags.includes(tag) ? "Remove" : "Add"} ${tag} pain tag`} onPress={() => togglePainTag(tag)} />)}
      </View>
      <TextInput accessibilityLabel="Private pain note, optional" maxLength={140} value={note} editable={!disabledPain} onChangeText={setNote} placeholder="Private note (optional)" placeholderTextColor={palette.faint}
        style={[styles.input, { color: palette.foreground, backgroundColor: palette.card, borderColor: palette.rule }]} />
      {error ? <Text accessibilityRole="alert" style={[styles.notice, { color: palette.accentInk }]}>{error}</Text> : null}
      <PillButton palette={palette} label={busy ? "Saving…" : "Save check-in"} accessibilityLabel="Save pain log" disabled={disabledPain || !selectedPainDate.trim()} onPress={() => void savePainEntry()} style={styles.go} grow={false} />
    </BloomSheet> : null}
  </BloomScreen>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  heading: { gap: 3, marginTop: 6 },
  notice: { fontFamily: bloomFonts.medium, fontSize: 13.5, lineHeight: 19 },
  actions: { flexDirection: "row", gap: 8 },
  listCard: { paddingHorizontal: 14, paddingVertical: 2 },
  empty: { fontFamily: bloomFonts.regular, fontSize: 14, lineHeight: 20, paddingVertical: 14 },
  sub: { fontFamily: bloomFonts.regular, fontSize: 13.5, lineHeight: 19 },
  quick: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  fieldLabel: { marginTop: 4 },
  calendarCard: { paddingHorizontal: 8, paddingVertical: 10 },
  go: { marginTop: 6, minHeight: 50, borderRadius: 25 },
  confirm: { flexDirection: "row", gap: 10, alignItems: "center", padding: 12, borderRadius: 16, borderWidth: 1 },
  confirmLabel: { fontFamily: bloomFonts.medium, fontSize: 14.5, lineHeight: 19 },
  hint: { fontFamily: bloomFonts.regular, fontSize: 13, lineHeight: 18 },
  deleteBox: { gap: 8, marginTop: 4 },
  deleteLink: { alignSelf: "center", paddingVertical: 10 },
  deleteText: { fontFamily: bloomFonts.semibold, fontSize: 14, lineHeight: 19 },
  feelGrid: { flexDirection: "row", gap: 7 },
  feel: { flex: 1, minHeight: 52, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  feelText: { fontFamily: bloomFonts.semibold, fontSize: 13.5, lineHeight: 18 },
  scoreRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  step: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  score: { fontFamily: bloomFonts.display, fontSize: 24, lineHeight: 28, minWidth: 26, textAlign: "center" },
  input: { fontFamily: bloomFonts.regular, fontSize: 15, minHeight: 50, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14 },
});
