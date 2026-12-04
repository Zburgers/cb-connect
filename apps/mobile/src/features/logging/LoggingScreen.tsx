import { useContext, useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, useColorScheme, View } from "react-native";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { api } from "../../convex/api";
import { loggingApi } from "./loggingApi";
import { AccessContext } from "../../navigation/accessContext";
import { mobileColors } from "../../theme/tokens";
import { BloomNotice, BloomPanel } from "../../components/BloomPanel";
import { CycleOverview } from "../cycle/CycleOverview";
import { calendarEstimatesAllowed } from "../cycle/todayModel";
import { BloomScreen } from "../../components/BloomScreen";
import { bloomType } from "../../theme/typography";
import { BloomText as Text } from "../../components/BloomText";
import { dateDaysAgo, isValidTimeZone, localDate, loggingErrorMessage, periodSuccessMessage } from "./logging";
import { DateField } from "./DateField";
import { buildHistoryCsv, historyCsvFilename } from "./historyExport";

function Action({ label, onPress, disabled, selected = false }: { label: string; onPress: () => void; disabled: boolean; selected?: boolean }) {
  const palette = mobileColors[useColorScheme() === "dark" ? "dark" : "light"];
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress} style={[styles.button, { backgroundColor: selected ? palette.accent : palette.surface, borderColor: selected ? palette.accent : palette.outline }, disabled && styles.disabled]}><Text allowFontScaling style={[styles.buttonText, { color: selected ? palette.onAccent : palette.foreground }]}>{label}</Text></Pressable>;
}

type PainTag = "cramps" | "headache" | "back" | "fatigue" | "other";
type PainDraft = { score: string; tags: PainTag[]; note: string };
function Confirmation({ label, checked, hint, onPress, disabled, palette }: { label: string; checked: boolean; hint: string; onPress: () => void; disabled: boolean; palette: (typeof mobileColors)["light"] | (typeof mobileColors)["dark"] }) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked, disabled }} disabled={disabled} onPress={onPress} style={[styles.confirmation, { borderColor: palette.outline }, disabled && styles.disabled]}>
    <Text style={{ color: palette.foreground }}>{checked ? "☑" : "☐"} {label}</Text>
    <Text style={{ color: palette.muted }}>{hint}</Text>
  </Pressable>;
}

const painTagLabels: Record<string, string> = {
  cramps: "Cramps",
  headache: "Head pressure",
  back: "Back ache",
  fatigue: "Low energy",
  other: "Something else",
};

function certaintyLabel(certainty: "exact" | "approximate" | "legacy_unknown") {
  if (certainty === "exact") return "Exact observation";
  if (certainty === "approximate") return "Approximate observation";
  return "Legacy fact needs review";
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
  const painHistory = useQuery(loggingApi.history.getPainHistory, online && role === "primary" && today && timeZone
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
    try { await work(); setSaved(success); }
    catch (failure) { setError(loggingErrorMessage(failure)); }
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
  }, "Pain entry saved.");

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
    if (!factsEnabled) throw new Error("PERIOD_DELETION_UNAVAILABLE");
    if (!periodWritesReady) throw new Error("DATE_CONTEXT_UNAVAILABLE");
    if (role !== "primary" || !period._id || !period.canCorrect || period.authorityVersion === undefined) throw new Error("not authorized");
    await deletePeriod({ periodEventId: period._id, expectedAuthorityVersion: period.authorityVersion, requireTombstone: true });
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

  return <BloomScreen palette={palette} eyebrow={role === "partner" ? "SHARED WITH YOU · VIEW AND ASSIST" : "YOUR PRIVATE RECORD"} title="Cycle">
    {today && periodHistory !== undefined ? <CycleOverview today={today} periods={periodHistory} palette={palette} cycleLength={cycleSettings?.cycleLength} periodLength={cycleSettings?.periodLength} estimatesAllowed={estimatesAllowed} /> : null}
    {!online ? <BloomNotice palette={palette} alert>Offline. Nothing can be saved until your connection returns.</BloomNotice> : null}
    {online && account === undefined ? <BloomNotice palette={palette}>Loading account timezone…</BloomNotice> : null}
    {online && account !== undefined && !isValidTimeZone(timeZone) ? <BloomNotice palette={palette} alert>Account timezone is unavailable. Update it in Settings before logging.</BloomNotice> : null}
    <BloomPanel palette={palette} variant="warm" accessibilityLabel="Period entry">
    <Text accessibilityRole="header" style={[styles.heading, { color: palette.foreground }]}>{openPeriod ? "Confirm period end" : "Period start"}</Text>
    <Text style={{ color: palette.muted }}>{openPeriod ? "Choose when your period ended." : "Add the first day of bleeding. Leave the end date blank if it has not ended."}</Text>
    {role === "partner" ? <Text style={{ color: palette.muted }}>Select the date in the primary user’s calendar.</Text> : null}
    <Text accessibilityRole="text" style={[bloomType.label, { color: palette.muted }]}>{openPeriod ? "END DATE" : "START DATE"}</Text>
    <DateField label={openPeriod ? "Period end date" : "Period start date"} value={selectedStartDate} onChange={setStartDate} palette={palette} disabled={disabledPeriod} maximumDate={role === "primary" ? today ?? undefined : undefined} minimumDate={openPeriod?.startDate} />
    {role === "primary" && today && timeZone ? <View style={styles.row}><Action label="Today" disabled={disabledPeriod} onPress={() => setStartDate(today)} /><Action label="Yesterday" disabled={disabledPeriod} onPress={() => setStartDate(dateDaysAgo(1, now, timeZone))} /></View> : null}
    {!openPeriod ? <><Text style={{ color: palette.foreground }}>End date (optional)</Text><DateField label="Optional period end date" value={endDate} onChange={setEndDate} palette={palette} disabled={disabledPeriod} placeholder="Leave blank to keep it open" maximumDate={role === "primary" ? today ?? undefined : undefined} minimumDate={selectedStartDate || undefined} clearable /></> : null}
    {factsEnabled ? <><View style={styles.row}><Action label="Exact date" disabled={disabledPeriod} selected={certainty === "exact"} onPress={() => setCertainty("exact")} /><Action label="Approximate date" disabled={disabledPeriod} selected={certainty === "approximate"} onPress={() => setCertainty("approximate")} /></View>
    <Text accessibilityLabel={`Selected certainty: ${certainty}`} style={{ color: palette.muted }}>Selected: {certainty}</Text></> : <Text style={{ color: palette.muted }}>{capabilities === undefined ? "Checking date options…" : "Dates are saved without certainty labels for this account. You can review them in history."}</Text>}
    <Action label={openPeriod ? "Confirm end" : "Save period"} disabled={disabledPeriod || !selectedStartDate.trim()} onPress={savePeriod} />
    </BloomPanel>

    {role === "primary" ? <>
      <BloomPanel palette={palette} variant="sage" accessibilityLabel="Private pain log">
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.foreground }]}>Pain log</Text>
      <Text style={{ color: palette.muted }}>Rate your pain from 0 (none) to 10 (worst).</Text>
      <Text style={{ color: palette.foreground }}>Date</Text>
      <DateField label="Pain log date" value={selectedPainDate} onChange={setPainDate} palette={palette} disabled={!dateContextReady || busy} maximumDate={today ?? undefined} />
      {selectedPain === undefined && dateContextReady ? <Text style={{ color: palette.muted }}>Loading pain entry…</Text> : null}
      <Text style={{ color: palette.foreground }}>Pain score</Text>
      <TextInput accessibilityLabel="Pain score from 0 to 10" keyboardType="number-pad" value={painScore} editable={!disabledPain} onChangeText={setPainScore} style={[styles.input, { color: palette.foreground, backgroundColor: palette.surface, borderColor: palette.controlBorder }]} />
      <View style={styles.row}>
        <Action label="Less pain" disabled={disabledPain || !/^\d+$/.test(painScore) || Number(painScore) <= 0 || Number(painScore) > 10} onPress={() => setPainScore(String(Number(painScore) - 1))} />
        <Action label="More pain" disabled={disabledPain || !/^\d+$/.test(painScore) || Number(painScore) >= 10} onPress={() => setPainScore(String(Number(painScore) + 1))} />
      </View>
      <Text style={{ color: palette.muted }}>Pain tags</Text>
      <View style={styles.row}>{(["cramps", "headache", "back", "fatigue", "other"] as const).map((tag) => <Pressable key={tag} accessibilityRole="button" accessibilityLabel={`${painTags.includes(tag) ? "Remove" : "Add"} ${tag} pain tag`} accessibilityState={{ selected: painTags.includes(tag), disabled: disabledPain }} disabled={disabledPain} onPress={() => togglePainTag(tag)} style={[styles.button, { minHeight: 48, backgroundColor: painTags.includes(tag) ? palette.accent : palette.surface, borderColor: palette.outline, borderWidth: 1 }]}><Text allowFontScaling style={[styles.buttonText, { color: painTags.includes(tag) ? palette.onAccent : palette.foreground }]}>{painTagLabels[tag]}</Text></Pressable>)}</View>
      <Text style={{ color: palette.foreground }}>Private note (optional)</Text>
      <TextInput accessibilityLabel="Private pain note, optional" maxLength={140} value={note} editable={!disabledPain} onChangeText={setNote} placeholder="Up to 140 characters" placeholderTextColor={palette.muted} style={[styles.input, { color: palette.foreground, backgroundColor: palette.surface, borderColor: palette.controlBorder }]} />
      <Action label="Save pain log" disabled={disabledPain || !selectedPainDate.trim()} onPress={savePainEntry} />
      </BloomPanel>
    </> : null}

    {error ? <BloomNotice palette={palette} alert>{error}</BloomNotice> : null}
    {saved ? <BloomNotice palette={palette} tone="sage" alert>{saved}</BloomNotice> : null}

    <BloomPanel palette={palette} variant="quiet" accessibilityLabel={role === "partner" ? "Shared history" : "Cycle history"}>
    <View style={styles.row}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.foreground }]}>{role === "partner" ? "Shared history" : "Cycle history"}</Text>
      <Action label="Export CSV" disabled={!today || periodHistory === undefined || timelineHistory === undefined || exporting} onPress={exportHistory} />
    </View>
    {role === "primary" && capabilities?.cycleFactsV1 === false ? <Text style={{ color: palette.muted }}>Deletion is unavailable for this account. You can still correct period dates.</Text> : null}
    {timelineHistory === undefined ? <BloomNotice palette={palette}>Loading history…</BloomNotice> : null}
    {timelineHistory?.length === 0 ? <BloomNotice palette={palette}>No shared history recorded in this range.</BloomNotice> : null}
    {timelineHistory?.length ? <Text style={[bloomType.caption, { color: palette.muted }]}>Recent entries · last 90 days</Text> : null}
    {timelineHistory?.map((entry, index) => <View key={`${entry.type}-${entry.date}-${entry.period?.id ?? index}`} style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.outline }]}>
      <Text style={{ color: palette.foreground }}>{entry.date}{entry.isOngoing ? " · ongoing" : ""}</Text>
      <Text style={{ color: palette.muted }}>{entry.phase}{entry.status ? ` · ${entry.status.replaceAll("_", " ")}` : ""}{entry.period ? entry.isOngoing ? " · current period" : " · past period" : ""}</Text>
      {entry.period ? <>
        <Text style={{ color: palette.muted }}>{entry.period.startDate}{entry.period.endDate ? ` – ${entry.period.endDate}` : " – open"}</Text>
        <Text style={{ color: palette.muted }}>{certaintyLabel(entry.period.certainty)} · {entry.period.source === "system" ? "auto-ended by CB Connect" : entry.period.source === "partner_assist" ? entry.period.updatedByViewer && !entry.period.createdByViewer ? `added by ${entry.period.createdByName} · corrected by you` : role === "partner" && entry.period.createdByViewer ? "added by you for your partner" : `added by ${entry.period.createdByName}` : role === "partner" ? `logged by ${entry.period.createdByName}` : "logged by you"}{entry.period.confirmationStatus === "unreviewed" ? " · needs review" : " · accepted"}</Text>
      </> : null}
      {entry.pain ? <>
        <Text style={{ color: palette.foreground }}>Pain {entry.pain.score}/10 · {entry.pain.tags?.map((tag) => painTagLabels[tag] ?? tag).join(", ") || "No tags"}</Text>
        {role === "primary" && entry.pain.note ? <Text style={{ color: palette.muted }}>{entry.pain.note}</Text> : null}
      </> : null}
      {entry.period?.canCorrect && entry.period.id && entry.period.authorityVersion !== undefined ? editing === entry.period.id ? <>
        <DateField label="Corrected period start date" value={editStartDate} onChange={setEditStartDate} palette={palette} disabled={disabledPeriod} maximumDate={role === "primary" ? today ?? undefined : undefined} />
        <DateField label="Corrected period end date" value={editEndDate} onChange={setEditEndDate} palette={palette} disabled={disabledPeriod} placeholder="End date (blank means open)" maximumDate={role === "primary" ? today ?? undefined : undefined} minimumDate={editStartDate || undefined} clearable />
        <Action label="Save correction" disabled={disabledPeriod || !editStartDate.trim()} onPress={() => {
          const period = periodHistory?.find((item) => item._id === entry.period?.id);
          if (period) return correct(period);
        }} />
        <Action label="Cancel correction" disabled={busy} onPress={() => setEditing(null)} />
        {factsEnabled && entry.period.startCertainty !== "exact" ? <Confirmation
          label="Confirm this start date is exact"
          checked={promoteStartCertainty}
          hint="Leave unchecked to preserve the existing uncertainty."
          disabled={disabledPeriod}
          palette={palette}
          onPress={() => setPromoteStartCertainty((checked) => !checked)}
        /> : null}
        {factsEnabled && editEndDate && entry.period.endCertainty !== "exact" ? <Confirmation
          label="Confirm this end date is exact"
          checked={promoteEndCertainty}
          hint="Leave unchecked to save this end as approximate."
          disabled={disabledPeriod}
          palette={palette}
          onPress={() => setPromoteEndCertainty((checked) => !checked)}
        /> : null}
      </> : <>
        <Action label="Correct period" disabled={disabledPeriod} onPress={() => {
          setEditing(entry.period!.id!);
          setEditAuthorityVersion(entry.period!.authorityVersion!);
          setEditStartDate(entry.period!.startDate);
          setEditEndDate(entry.period!.endDate ?? "");
          setPromoteStartCertainty(false);
          setPromoteEndCertainty(false);
          setEditEndCertainty(entry.period!.endCertainty === "exact" ? "exact" : "approximate");
        }} />
        {role === "primary" ? deleteConfirming === entry.period.id ? <>
          <Text style={{ color: palette.noticeForeground }} accessibilityRole="alert">Delete this period entry? This changes cycle history.</Text>
          <Action label="Confirm delete period" disabled={disabledPeriod || !factsEnabled} onPress={() => {
            const period = periodHistory?.find((item) => item._id === entry.period?.id);
            if (period) return removePeriod(period);
          }} />
          <Action label="Cancel delete period" disabled={busy} onPress={() => setDeleteConfirming(null)} />
        </> : <Action label="Delete period" disabled={disabledPeriod || !factsEnabled} onPress={() => setDeleteConfirming(entry.period!.id!)} /> : null}
      </> : null}
    </View>)}
    </BloomPanel>
  </BloomScreen>;
}

const styles = StyleSheet.create({ heading: { ...bloomType.section, marginTop: 4 }, input: { ...bloomType.body, minHeight: 52, borderWidth: 1, borderRadius: 16, padding: 12 }, row: { flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" }, button: { minHeight: 48, paddingHorizontal: 14, justifyContent: "center", backgroundColor: "transparent", borderColor: "#9CA3AF", borderWidth: 1, borderRadius: 16 }, confirmation: { minHeight: 48, padding: 12, justifyContent: "center", gap: 4, borderRadius: 16, borderWidth: 1, borderColor: "#9CA3AF" }, buttonText: { ...bloomType.button, flexShrink: 1 }, disabled: { opacity: 0.45 }, card: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 8 } });
