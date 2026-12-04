import React, { useState } from "react";
import { Link } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { StyleSheet, View } from "react-native";
import { BloomText as Text } from "../../components/BloomText";
import { api } from "../../convex/api";
import { loggingApi } from "../logging/loggingApi";
import { loggingErrorMessage } from "../logging/logging";
import type { MobilePalette } from "../../theme/tokens";
import { bloomFonts } from "../../theme/typography";
import { Card, Eyebrow, PillButton } from "../../ui/bloom";
import { showToast } from "../../components/Toast";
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
    try { await work(); setDone(message); showToast(message); } catch (failure) { setError(loggingErrorMessage(failure)); } finally { setBusy(false); }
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
  const onDue = state.kind === "due";
  const feedback = <>
    {error ? <Text accessibilityRole="alert" style={[styles.feedback, { color: onDue ? "#FFFFFF" : palette.accentInk }]}>{error}</Text> : null}
    {done ? <Text accessibilityLiveRegion="polite" style={[styles.feedback, { color: onDue ? "#FFFFFF" : palette.online }]}>{done}</Text> : null}
    {!online ? <Text style={[styles.feedback, { color: onDue ? "rgba(255,255,255,0.85)" : palette.muted }]}>Offline. Logging returns when you reconnect.</Text> : null}
  </>;

  if (state.kind === "due") {
    return <View accessibilityLabel="Period expected soon" style={styles.dueShadow}>
      <LinearGradient colors={["#B4534A", "#8E4566"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.due}>
        <LinearGradient pointerEvents="none" colors={["rgba(236, 184, 128, 0.62)", "rgba(236, 184, 128, 0)"]} start={{ x: 1, y: 0 }} end={{ x: 0.35, y: 0.65 }} style={StyleSheet.absoluteFill} />
        <LinearGradient pointerEvents="none" colors={["rgba(150, 118, 190, 0)", "rgba(150, 118, 190, 0.55)"]} start={{ x: 0.6, y: 0.3 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
        <Eyebrow palette={palette} color="rgba(255,255,255,0.82)">Expected any day</Eyebrow>
        <Text accessibilityRole="header" style={styles.dueTitle}>Has your period started?</Text>
        <View style={styles.row}>
          <PillButton palette={palette} kind="glassy" label="Today" accessibilityLabel="My period started today" disabled={disabled} onPress={onStartToday} />
          <PillButton palette={palette} kind="glassy" label="Yesterday" accessibilityLabel="My period started yesterday" disabled={disabled} onPress={onStartYesterday} />
          <Link href="/(app)/log" asChild>
            <PillButton palette={palette} kind="glassy" label="Other day" accessibilityLabel="Pick another start day" disabled={disabled} />
          </Link>
        </View>
        {feedback}
      </LinearGradient>
    </View>;
  }

  if (state.kind === "stale") {
    return <Card palette={palette} accessibilityLabel="Unfinished period entry">
      <Eyebrow palette={palette} color={palette.menInk}>{`Still open since ${formatShortDate(state.startDate)}`}</Eyebrow>
      <Text accessibilityRole="header" style={[styles.cardTitle, { color: palette.foreground }]}>Did that period end?</Text>
      <Text style={[styles.body, { color: palette.muted }]}>Add its end date so your cycle and estimates stay accurate.</Text>
      <View style={styles.row}>
        <Link href="/(app)/log" asChild>
          <PillButton palette={palette} label="Fix dates" accessibilityLabel="Fix period dates" />
        </Link>
      </View>
    </Card>;
  }

  if (state.kind === "ongoing") {
    const bars = Math.max(5, state.day);
    return <View accessibilityLabel={`Period day ${state.day}`} style={[styles.ongoing, { backgroundColor: palette.accentSoft, borderColor: palette.rule }]}>
      <Eyebrow palette={palette} color={palette.accent}>{`Period · started ${formatShortDate(state.startDate)}`}</Eyebrow>
      <Text accessibilityRole="header" style={[styles.cardTitle, { color: palette.foreground }]}>Day {state.day}</Text>
      <View style={styles.progress} accessible={false}>
        {Array.from({ length: bars }, (_, index) => <View key={index} style={[styles.segment, { backgroundColor: palette.phase.menstruation, opacity: index < state.day ? 1 : 0.22 }]} />)}
      </View>
      <View style={styles.row}>
        <PillButton palette={palette} label="It ended" accessibilityLabel="My period ended today" disabled={disabled} onPress={onEnd} />
        <Link href="/(app)/log" asChild>
          <PillButton palette={palette} kind="ghost" label="Edit dates" accessibilityLabel="Edit period dates" />
        </Link>
      </View>
      {feedback}
    </View>;
  }

  return <Card palette={palette} style={styles.quiet}>
    <View style={[styles.icon, { backgroundColor: palette.accentSoft }]}><Ionicons name="water-outline" size={20} color={palette.accent} /></View>
    <View style={styles.flex}>
      <Text style={[styles.quietTitle, { color: palette.foreground }]}>Period</Text>
      <Text style={[styles.quietSub, { color: palette.muted }]}>{state.nextStart ? `Next likely around ${formatShortDate(state.nextStart)}` : "Log it when it starts"}</Text>
    </View>
    <Link href="/(app)/log" asChild>
      <PillButton palette={palette} label="Log" accessibilityLabel="Log a period" compact grow={false} />
    </Link>
    {done || error || !online ? <View style={styles.fullRow}>{feedback}</View> : null}
  </Card>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 8, marginTop: 14 },
  dueShadow: { borderRadius: 22, shadowColor: "#8E4566", shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.24, shadowRadius: 24, elevation: 6 },
  due: { borderRadius: 22, padding: 17, overflow: "hidden" },
  dueTitle: { fontFamily: bloomFonts.display, fontSize: 25, lineHeight: 29, color: "#FFFFFF", marginTop: 5 },
  ongoing: { borderRadius: 22, borderWidth: 1, padding: 17 },
  cardTitle: { fontFamily: bloomFonts.display, fontSize: 25, lineHeight: 29, marginTop: 5 },
  body: { fontFamily: bloomFonts.regular, fontSize: 13.5, lineHeight: 20, marginTop: 4 },
  progress: { flexDirection: "row", gap: 5, marginTop: 11 },
  segment: { flex: 1, height: 6, borderRadius: 3 },
  quiet: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, paddingVertical: 12, paddingLeft: 14, paddingRight: 12 },
  icon: { width: 40, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  quietTitle: { fontFamily: bloomFonts.semibold, fontSize: 15, lineHeight: 20 },
  quietSub: { fontFamily: bloomFonts.regular, fontSize: 13, lineHeight: 18, marginTop: 1 },
  fullRow: { width: "100%" },
  feedback: { fontFamily: bloomFonts.medium, fontSize: 13, lineHeight: 18, marginTop: 8 },
});
