import { useEffect, useMemo, useState } from "react";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "../../convex/api";
import { mobileColors, type MobilePalette } from "../../theme/tokens";
import { BloomText as Text } from "../../components/BloomText";
import { bloomFonts } from "../../theme/typography";
import { Card, Chip, PillButton } from "../../ui/bloom";
import { isValidTimeZone, localDate } from "../logging/logging";
import { loggingApi } from "../logging/loggingApi";
import { showToast } from "../../components/Toast";
import type { PainTag } from "../cycle/CycleDashboardModel";

const TAGS = [
  ["cramps", "Cramps"],
  ["headache", "Head pressure"],
  ["back", "Backache"],
  ["fatigue", "Low energy"],
  ["other", "Something else"],
] as const;

const FEELINGS = [
  { label: "Clear", help: "Body feels mostly okay", score: 0 },
  { label: "Tender", help: "Noticeable but manageable", score: 3 },
  { label: "Heavy", help: "Needs a softer day", score: 6 },
  { label: "Rough", help: "Needs active care", score: 8 },
] as const;

type CurrentPain = {
  score: number;
  tags?: readonly PainTag[];
  note?: string;
} | null;

type PainHistoryRow = {
  date: string;
  painScore: number;
  tags?: readonly PainTag[];
  note?: string;
};

export function getPainCheckInSubmission(input: {
  sourceDate: string;
  currentDate: string;
  timeZone: string;
  score: number;
  tags: readonly PainTag[];
  note: string;
}):
  | { kind: "refresh"; date: string }
  | {
      kind: "save";
      args: {
        date: string;
        timeZone: string;
        painScore: number;
        tags: PainTag[];
        note?: string;
      };
    } {
  if (input.sourceDate !== input.currentDate) {
    return { kind: "refresh", date: input.currentDate };
  }
  return {
    kind: "save",
    args: {
      date: input.currentDate,
      timeZone: input.timeZone,
      painScore: input.score,
      tags: [...input.tags],
      ...(input.note ? { note: input.note } : {}),
    },
  };
}

function feelingLabel(score: number): string {
  if (score <= 1) return "Clear";
  if (score <= 4) return "Tender";
  if (score <= 7) return "Heavy";
  return "Rough";
}

export function HomePainCheckIn({
  dark,
  variant = "panel",
  onSaved,
}: {
  dark: boolean;
  /** "sheet" drops the card chrome and heading when hosted in the dock's check-in sheet. */
  variant?: "panel" | "sheet";
  onSaved?: () => void;
}): React.JSX.Element {
  const palette = dark ? mobileColors.dark : mobileColors.light;
  const online = useConvexConnectionState().isWebSocketConnected;
  const account = useQuery(api.queries.users.getMe, online ? {} : "skip");
  const [draftDate, setDraftDate] = useState<string | null>(null);
  const [dateChanged, setDateChanged] = useState(false);
  const timeZone = account?.timeZone;
  const today = isValidTimeZone(timeZone) ? localDate(new Date(), timeZone) : null;
  const sourceDate = draftDate ?? today;
  const painHistory = useQuery(
    api.queries.history.getPainHistory,
    online && sourceDate && isValidTimeZone(timeZone)
      ? { startDate: sourceDate, endDate: sourceDate }
      : "skip",
  ) as readonly PainHistoryRow[] | undefined;
  const record = painHistory?.find((row) => row.date === sourceDate);
  const recordTagsSignature = JSON.stringify(record?.tags ?? []);
  const currentPain = useMemo(
    () => record
      ? { score: record.painScore, tags: record.tags, note: record.note }
      : null,
    [record?.date, record?.painScore, recordTagsSignature, record?.note],
  );

  if (!online) {
    return (
      <Text style={[styles.hint, { color: palette.muted }]}>Offline. Nothing can be saved until your connection returns.</Text>
    );
  }
  if (account === undefined) {
    return (
      <Text style={[styles.hint, { color: palette.muted }]}>Checking your account timezone…</Text>
    );
  }
  if (!isValidTimeZone(timeZone)) {
    return (
      <Text style={[styles.hint, { color: palette.muted }]}>Account timezone is unavailable. Add it in Settings before saving.</Text>
    );
  }
  if (!sourceDate || painHistory === undefined) {
    return (
      <Text style={[styles.hint, { color: palette.muted }]}>Loading today’s check-in…</Text>
    );
  }

  return (
    <PainCheckInForm
      key={sourceDate}
      currentPain={currentPain}
      dark={dark}
      online={online}
      timeZone={timeZone}
      sourceDate={sourceDate}
      dateChanged={dateChanged}
      variant={variant}
      onSaved={onSaved}
      onDateRollover={(date) => {
        setDraftDate(date);
        setDateChanged(true);
      }}
    />
  );
}

function PainCheckInForm({
  currentPain,
  dark,
  online,
  timeZone,
  sourceDate,
  dateChanged,
  onDateRollover,
  variant,
  onSaved,
}: {
  variant: "panel" | "sheet";
  onSaved?: () => void;
  currentPain: CurrentPain;
  dark: boolean;
  online: boolean;
  timeZone: string;
  sourceDate: string;
  dateChanged: boolean;
  onDateRollover: (date: string) => void;
}): React.JSX.Element {
  const palette = dark ? mobileColors.dark : mobileColors.light;
  const savePain = useMutation(api.mutations.painLog.createOrUpdatePainLog);
  const [score, setScore] = useState(currentPain?.score ?? 0);
  const [tags, setTags] = useState<PainTag[]>([
    ...(currentPain?.tags ?? []),
  ]);
  const [note, setNote] = useState(currentPain?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setScore(currentPain?.score ?? 0);
    setTags([...(currentPain?.tags ?? [])]);
    setNote(currentPain?.note ?? "");
  }, [currentPain]);

  async function submit() {
    if (!online || !isValidTimeZone(timeZone) || busy) return;
    const date = localDate(new Date(), timeZone);
    const submission = getPainCheckInSubmission({
      sourceDate,
      currentDate: date,
      timeZone,
      score,
      tags,
      note,
    });
    if (submission.kind === "refresh") {
      setSaved(false);
      setError(null);
      onDateRollover(submission.date);
      return;
    }
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      await savePain(submission.args);
      setSaved(true);
      showToast("Check-in saved");
      onSaved?.();
    } catch {
      setError("Could not save this check-in. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const periodShortcut = variant === "sheet" ? <PeriodStartChip palette={palette} today={sourceDate} /> : null;
  const content = (
    <>
      <Text style={[styles.sub, { color: palette.muted }]}>One tap is enough. Your partner only sees pain if you choose to share it.</Text>
      <View style={styles.feelGrid}>
        {FEELINGS.map((feeling) => {
          const selected = feelingLabel(score) === feeling.label;
          return (
            <Pressable key={feeling.label} accessibilityRole="button" accessibilityLabel={`${feeling.label}: ${feeling.help}`} accessibilityState={{ selected }}
              onPress={() => setScore(feeling.score)}
              style={({ pressed }) => [styles.feeling, { borderColor: selected ? palette.foreground : palette.rule, borderWidth: selected ? 1.5 : 1, backgroundColor: selected ? palette.surface : palette.card, transform: [{ scale: pressed ? 0.95 : 1 }] }]}>
              <Text style={[styles.feelingText, { color: palette.foreground }]}>{feeling.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.intensityRow}>
        <Text style={[styles.hint, styles.flex, { color: palette.muted }]}>Fine-tune · saved as {score}/10</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Decrease pain intensity" accessibilityState={{ disabled: score <= 0 }} disabled={score <= 0}
          hitSlop={6} onPress={() => setScore((value) => Math.max(0, value - 1))} style={[styles.stepper, { borderColor: palette.rule }]}>
          <Ionicons name="remove" size={17} color={palette.foreground} />
        </Pressable>
        <Text accessibilityLabel={`Pain intensity ${score} out of 10`} style={[styles.score, { color: palette.foreground }]}>{score}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Increase pain intensity" accessibilityState={{ disabled: score >= 10 }} disabled={score >= 10}
          onPress={() => setScore((value) => Math.min(10, value + 1))} style={[styles.stepper, { borderColor: palette.rule }]}>
          <Ionicons name="add" size={17} color={palette.foreground} />
        </Pressable>
      </View>
      <View style={styles.chips}>
        {TAGS.map(([value, label]) => {
          const selected = tags.includes(value);
          return <Chip key={value} palette={palette} label={label} selected={selected} accessibilityLabel={`${selected ? "Remove" : "Add"} ${label}`}
            onPress={() => setTags((current) => selected ? current.filter((tag) => tag !== value) : [...current, value])} />;
        })}
        {periodShortcut}
      </View>
      <TextInput
        accessibilityLabel="Pain note, optional"
        maxLength={140}
        multiline
        onChangeText={setNote}
        placeholder="A private note for your history (optional)"
        placeholderTextColor={palette.faint}
        style={[styles.note, { backgroundColor: palette.card, borderColor: palette.rule, color: palette.foreground }]}
        value={note}
      />
      {note.length > 100 ? <Text style={[styles.counter, { color: palette.faint }]}>{note.length}/140</Text> : null}
      {!online ? <Text style={[styles.hint, { color: palette.muted }]}>Offline. Nothing can be saved until your connection returns.</Text> : null}
      {dateChanged ? <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: palette.foreground }]}>The date changed. Today’s check-in is ready. Review it before saving.</Text> : null}
      {error ? <Text accessibilityRole="alert" style={[styles.hint, { color: palette.accentInk }]}>{error}</Text> : null}
      <PillButton palette={palette} label={busy ? "Saving…" : saved ? "Saved" : "Save check-in"} accessibilityLabel={busy ? "Saving check-in" : "Save today’s signal"}
        disabled={busy || !online} onPress={() => void submit()} style={styles.save} grow={false} />
    </>
  );
  if (variant === "sheet") return <View style={styles.sheetBody}>{content}</View>;
  return <Card palette={palette} style={styles.sheetBody}>{content}</Card>;
}

/** "My period started today" in the check-in sheet: logs the start when no period is open. */
function PeriodStartChip({ palette, today }: { palette: MobilePalette; today: string }) {
  const online = useConvexConnectionState().isWebSocketConnected;
  const periods = useQuery(loggingApi.history.getPeriodHistory, online ? {} : "skip") as readonly { endDate?: string; startDate: string }[] | undefined;
  const capabilities = useQuery(api.queries.capabilities.getCapabilities, online ? {} : "skip");
  const logStart = useMutation(loggingApi.periods.logPeriodStart);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  if (!periods || periods.some((period) => !period.endDate) && state !== "done") return null;
  const press = async () => {
    if (state !== "idle" && state !== "error") return;
    setState("busy");
    try {
      await logStart({ startDate: today, ...(capabilities?.cycleFactsV1 ? { startCertainty: "exact" as const } : {}) });
      setState("done");
    } catch { setState("error"); }
  };
  return <Chip palette={palette} icon="water-outline" tone="accent" selected={state === "done"} disabled={!online || state === "busy"}
    label={state === "done" ? "Period start logged" : state === "error" ? "Couldn’t log, try again" : "My period started today"} onPress={() => void press()} />;
}

const styles = StyleSheet.create({
  sheetBody: { gap: 13 },
  flex: { flex: 1 },
  sub: { fontFamily: bloomFonts.regular, fontSize: 13.5, lineHeight: 19 },
  feelGrid: { flexDirection: "row", gap: 7 },
  feeling: { flex: 1, minHeight: 56, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  feelingText: { fontFamily: bloomFonts.semibold, fontSize: 13.5, lineHeight: 18 },
  intensityRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  hint: { fontFamily: bloomFonts.regular, fontSize: 13, lineHeight: 18 },
  stepper: { width: 36, height: 36, borderWidth: 1, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  score: { minWidth: 24, textAlign: "center", fontFamily: bloomFonts.display, fontSize: 22, lineHeight: 26 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  note: { minHeight: 64, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, textAlignVertical: "top", fontFamily: bloomFonts.regular, fontSize: 15 },
  counter: { alignSelf: "flex-end", marginTop: -8, fontSize: 12.5, lineHeight: 17 },
  save: { minHeight: 50, borderRadius: 25 },
});
