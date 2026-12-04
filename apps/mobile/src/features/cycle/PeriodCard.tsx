import React, { useState } from "react";
import { Link } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { Pressable, StyleSheet, View } from "react-native";
import { BloomText as Text } from "../../components/BloomText";
import { api } from "../../convex/api";
import { loggingApi } from "../logging/loggingApi";
import { loggingErrorMessage } from "../logging/logging";
import type { MobilePalette } from "../../theme/tokens";
import { bloomFonts, bloomType } from "../../theme/typography";
import { addDays, formatRange, formatShortDate, getPeriodCardState, type HistoryPeriod, type PeriodCardState } from "./cycleVisualModel";

/**
 * Period logging, always first on Today. Quiet on an ordinary day, a clear
 * "has it started?" when it is due, and day-by-day progress with "It ended"
 * while it is ongoing. Other dates go to the Cycle tab's full editor.
 */
export function PeriodCard({ today, daysUntilNextPeriod, predictedNextPeriodStart, palette }: {
  today: string;
  daysUntilNextPeriod?: number | null;
  predictedNextPeriodStart?: string | null;
  palette: MobilePalette;
}): React.JSX.Element | null {
  const online = useConvexConnectionState().isWebSocketConnected;
  const periods = useQuery(loggingApi.history.getPeriodHistory, online ? {} : "skip") as readonly HistoryPeriod[] | undefined;
  const capabilities = useQuery(api.queries.capabilities.getCapabilities, online ? {} : "skip");
  const logStart = useMutation(loggingApi.periods.logPeriodStart);
  const logEnd = useMutation(loggingApi.periods.logPeriodEnd);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (periods === undefined) return null;
  const factsEnabled = capabilities?.cycleFactsV1 === true;
  const state = getPeriodCardState({ today, periods, daysUntilNextPeriod, predictedNextPeriodStart });

  const run = async (work: () => Promise<unknown>, message: string) => {
    if (!online || busy) return;
    setBusy(true); setError(null); setDone(null);
    try { await work(); setDone(message); } catch (failure) { setError(loggingErrorMessage(failure)); } finally { setBusy(false); }
  };
  const start = (date: string) => run(() => logStart({ startDate: date, ...(factsEnabled ? { startCertainty: "exact" as const } : {}) }), `Period start logged · ${formatShortDate(date)}`);
  const end = (current: Extract<PeriodCardState, { kind: "ongoing" }>) => run(() => {
    if (!current.periodId) throw new Error("DATE_CONTEXT_UNAVAILABLE");
    return logEnd({
      endDate: today,
      ...(factsEnabled ? { endCertainty: "exact" as const } : {}),
      periodEventId: current.periodId as never,
      ...(current.authorityVersion !== undefined ? { expectedAuthorityVersion: current.authorityVersion } : {}),
    });
  }, `Period logged · ${formatRange(current.startDate, today)}`);

  return <PeriodCardView state={state} palette={palette} busy={busy} online={online} error={error} done={done}
    onStartToday={() => void start(today)} onStartYesterday={() => void start(addDays(today, -1))}
    onEnd={() => state.kind === "ongoing" ? void end(state) : undefined} />;
}

export function PeriodCardView({ state, palette, busy, online, error, done, onStartToday, onStartYesterday, onEnd }: {
  state: PeriodCardState;
  palette: MobilePalette;
  busy: boolean;
  online: boolean;
  error: string | null;
  done: string | null;
  onStartToday: () => void;
  onStartYesterday: () => void;
  onEnd: () => void;
}): React.JSX.Element {
  const disabled = busy || !online;
  const feedback = <>
    {error ? <Text accessibilityRole="alert" style={[styles.feedback, { color: state.kind === "due" ? "#FFFFFF" : palette.accentInk }]}>{error}</Text> : null}
    {done ? <Text accessibilityLiveRegion="polite" style={[styles.feedback, { color: state.kind === "due" ? "#FFFFFF" : palette.sage }]}>{done}</Text> : null}
    {!online ? <Text style={[styles.feedback, { color: state.kind === "due" ? "#FFFFFF" : palette.muted }]}>Offline. Logging returns when you reconnect.</Text> : null}
  </>;

  if (state.kind === "due") {
    return <View accessibilityLabel="Period expected soon" style={styles.dueShadow}>
      <LinearGradient colors={["#B4534A", "#8E4566"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.due}>
        <LinearGradient pointerEvents="none" colors={["rgba(240, 190, 140, 0.55)", "transparent"]} start={{ x: 1, y: 0 }} end={{ x: 0.3, y: 0.7 }} style={StyleSheet.absoluteFill} />
        <Text style={[bloomType.label, styles.dueEyebrow]}>EXPECTED ANY DAY</Text>
        <Text accessibilityRole="header" style={styles.dueTitle}>Has your period started?</Text>
        <View style={styles.row}>
          <Chip label="Today" onPress={onStartToday} disabled={disabled} />
          <Chip label="Yesterday" onPress={onStartYesterday} disabled={disabled} />
          <Link href="/(app)/log" asChild>
            <Pressable accessibilityRole="button" accessibilityLabel="Pick another start day" disabled={disabled} style={StyleSheet.flatten([styles.chip, { opacity: disabled ? 0.55 : 1 }])}>
              <Text style={[bloomType.button, styles.chipText]}>Other day</Text>
            </Pressable>
          </Link>
        </View>
        {feedback}
      </LinearGradient>
    </View>;
  }

  if (state.kind === "stale") {
    return <View accessibilityLabel="Unfinished period entry" style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Text style={[bloomType.label, { color: palette.accentInk }]}>{`STILL OPEN SINCE ${formatShortDate(state.startDate).toUpperCase()}`}</Text>
      <Text accessibilityRole="header" style={[styles.quietTitle, { color: palette.foreground }]}>Did that period end?</Text>
      <Text style={[bloomType.caption, { color: palette.muted }]}>Add its end date so your cycle and estimates stay accurate.</Text>
      <View style={styles.row}>
        <Link href="/(app)/log" asChild>
          <Pressable accessibilityRole="button" accessibilityLabel="Fix period dates" style={StyleSheet.flatten([styles.solid, { backgroundColor: palette.accent }])}>
            <Text style={[bloomType.button, { color: palette.onAccent }]}>Fix dates</Text>
          </Pressable>
        </Link>
      </View>
    </View>;
  }

  if (state.kind === "ongoing") {
    return <View accessibilityLabel={`Period day ${state.day}`} style={[styles.card, { backgroundColor: palette.highlight, borderColor: palette.border }]}>
      <Text style={[bloomType.label, { color: palette.accentInk }]}>{`PERIOD · STARTED ${formatShortDate(state.startDate).toUpperCase()}`}</Text>
      <Text accessibilityRole="header" style={[styles.title, { color: palette.foreground }]}>Day {state.day}</Text>
      <View style={styles.progress} accessible={false}>
        {Array.from({ length: Math.max(5, state.day) }, (_, index) => <View key={index} style={[styles.segment, { backgroundColor: palette.phase.menstruation, opacity: index < state.day ? 1 : 0.25 }]} />)}
      </View>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="My period ended today" disabled={disabled} onPress={onEnd} style={({ pressed }) => [styles.solid, { backgroundColor: palette.accent, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }]}>
          <Text style={[bloomType.button, { color: palette.onAccent }]}>It ended</Text>
        </Pressable>
        <Link href="/(app)/log" asChild>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit period dates" style={StyleSheet.flatten([styles.ghost, { borderColor: palette.accent }])}>
            <Text style={[bloomType.button, { color: palette.accent }]}>Edit dates</Text>
          </Pressable>
        </Link>
      </View>
      {feedback}
    </View>;
  }

  return <View style={[styles.quiet, { backgroundColor: palette.surface, borderColor: palette.border }]}>
    <View style={[styles.icon, { backgroundColor: palette.highlight }]}><Ionicons name="water-outline" size={20} color={palette.accent} /></View>
    <View style={styles.flex}>
      <Text style={[styles.quietTitle, { color: palette.foreground }]}>Period</Text>
      <Text style={[bloomType.caption, { color: palette.muted }]}>{state.nextStart ? `Next likely around ${formatShortDate(state.nextStart)}` : "Log it when it starts"}</Text>
    </View>
    <Link href="/(app)/log" asChild>
      <Pressable accessibilityRole="button" accessibilityLabel="Log a period" style={StyleSheet.flatten([styles.mini, { backgroundColor: palette.accent }])}>
        <Text style={[bloomType.button, { color: palette.onAccent, fontSize: 14 }]}>Log</Text>
      </Pressable>
    </Link>
    {feedback}
  </View>;
}

function Chip({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`My period started ${label.toLowerCase()}`} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.chip, { opacity: disabled ? 0.55 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] }]}>
    <Text style={[bloomType.button, styles.chipText]}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 8, marginTop: 4, flexWrap: "wrap" },
  dueShadow: { borderRadius: 26, shadowColor: "#8E4566", shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.22, shadowRadius: 24, elevation: 6 },
  due: { borderRadius: 26, padding: 18, gap: 8, overflow: "hidden" },
  dueEyebrow: { color: "rgba(255,255,255,0.82)", letterSpacing: 1.4 },
  dueTitle: { fontFamily: bloomFonts.display, fontSize: 26, lineHeight: 31, color: "#FFFFFF" },
  chip: { flexGrow: 1, minHeight: 44, borderRadius: 22, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.2)", borderWidth: 1, borderColor: "rgba(255,255,255,0.4)" },
  chipText: { color: "#FFFFFF", fontSize: 14 },
  card: { borderRadius: 26, borderWidth: 1, padding: 18, gap: 8 },
  title: { fontFamily: bloomFonts.display, fontSize: 28, lineHeight: 33 },
  progress: { flexDirection: "row", gap: 5, marginVertical: 4 },
  segment: { flex: 1, height: 6, borderRadius: 3 },
  solid: { flexGrow: 1, minHeight: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  ghost: { flexGrow: 1, minHeight: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, borderWidth: 1 },
  quiet: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, borderRadius: 22, borderWidth: 1, padding: 12, paddingLeft: 14 },
  icon: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  quietTitle: { fontFamily: bloomFonts.semibold, fontSize: 15, lineHeight: 20 },
  mini: { minHeight: 40, borderRadius: 20, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  feedback: { ...bloomType.caption, width: "100%", marginTop: 4 },
});
