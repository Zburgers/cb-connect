import React, { useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, View } from "react-native";
import { BloomText as Text } from "../../components/BloomText";
import type { MobilePalette, PhaseKey } from "../../theme/tokens";
import { bloomFonts, bloomType } from "../../theme/typography";
import { buildCalendarMonth, getCycleStats, monthTitle, toUtcDay, type HistoryPeriod } from "./cycleVisualModel";

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];
const LEGEND: { phase: PhaseKey; label: string }[] = [
  { phase: "menstruation", label: "Period" },
  { phase: "follicular", label: "Follicular" },
  { phase: "ovulation", label: "Ovulation (est.)" },
  { phase: "luteal", label: "Luteal" },
];

/** Hex colour with an alpha suffix (RN accepts #RRGGBBAA). */
function tint(hex: string, alpha: number): string {
  return `${hex}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
}

/**
 * Month calendar tinted by phase: logged period days are solid, every other
 * day carries a soft wash of its phase, and days ahead are lighter because
 * they are estimates. Below it: cycle length, period length, cycles logged.
 */
export function CycleOverview({ today, periods, palette, cycleLength: configuredCycle, periodLength: configuredPeriod, estimatesAllowed, checkInDates, anchor }: {
  /** The server's current cycle (from Today's ring); its start and length drive the estimates. */
  anchor?: { start: string; length: number } | null;
  today: string;
  /** Days with a check-in get a small dot, as in the prototype. */
  checkInDates?: ReadonlySet<string>;
  /** Server-authorized: false when predictions are paused, late/uncertain or lack data. */
  estimatesAllowed: boolean;
  periods: readonly HistoryPeriod[];
  palette: MobilePalette;
  cycleLength?: number | null;
  periodLength?: number | null;
}): React.JSX.Element {
  const todayDate = new Date(toUtcDay(today));
  const [cursor, setCursor] = useState({ year: todayDate.getUTCFullYear(), month: todayDate.getUTCMonth() });
  const stats = getCycleStats(periods);
  const cycleLength = anchor?.length ?? stats.cycleLength ?? configuredCycle ?? 28;
  const periodLength = stats.periodLength ?? configuredPeriod ?? 5;
  const { leading, cells } = buildCalendarMonth({ ...cursor, today, periods, cycleLength, periodLength, estimatesAllowed, anchorStart: anchor?.start ?? null });
  const canGoForward = cursor.year * 12 + cursor.month < todayDate.getUTCFullYear() * 12 + todayDate.getUTCMonth() + 2;
  const shift = (delta: number) => setCursor(({ year, month }) => {
    const index = year * 12 + month + delta;
    return { year: Math.floor(index / 12), month: ((index % 12) + 12) % 12 };
  });

  return <View style={styles.stack}>
    <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.rule }]}>
      <View style={styles.monthRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={8} onPress={() => shift(-1)} style={[styles.nav, { backgroundColor: palette.paper2 }]}><Ionicons name="chevron-back" size={18} color={palette.foreground} /></Pressable>
        <Text accessibilityRole="header" style={[styles.month, { color: palette.foreground }]}>{monthTitle(cursor.year, cursor.month)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" hitSlop={8} disabled={!canGoForward} onPress={() => shift(1)} style={[styles.nav, { backgroundColor: palette.paper2, opacity: canGoForward ? 1 : 0.35 }]}><Ionicons name="chevron-forward" size={18} color={palette.foreground} /></Pressable>
      </View>
      <View style={styles.grid}>
        {WEEK.map((day, index) => <Text key={`w${index}`} style={[styles.weekday, { color: palette.faint }]}>{day}</Text>)}
        {Array.from({ length: leading }, (_, index) => <View key={`b${index}`} style={styles.cell} />)}
        {cells.map((cell) => {
          const color = cell.phase ? palette.phase[cell.phase] : null;
          const exact = cell.logged && cell.certainty === "exact";
          const background = exact ? palette.phase.menstruation : cell.logged ? tint(palette.phase.menstruation, 0.5) : color ? tint(color, cell.estimate ? 0.13 : 0.26) : "transparent";
          const textColor = exact ? "#1B1C2E" : cell.logged || cell.phase === "menstruation" ? palette.accentInk : cell.estimate ? palette.faint : palette.foreground;
          const loggedLabel = cell.certainty === "approximate" ? ", period recorded, date approximate" : cell.certainty === "legacy_unknown" ? ", period recorded, needs review" : ", period logged";
          return <View key={cell.date} accessible accessibilityLabel={`${cell.day}${cell.today ? ", today" : ""}${cell.logged ? loggedLabel : cell.phase ? `, ${cell.phase === "ovulation" ? "estimated ovulation window" : `${cell.estimate ? "estimated " : ""}${LEGEND.find((item) => item.phase === cell.phase)?.label.toLowerCase()}`}` : ""}`}
            style={[styles.cell, { backgroundColor: background },
              cell.runStart ? styles.capStart : null, cell.runEnd ? styles.capEnd : null]}>
            <View style={[styles.dayBubble, cell.today ? { borderWidth: 2, borderColor: exact ? "#FFFFFF" : palette.foreground } : null]}>
              <Text allowFontScaling={false} style={[styles.dayText, { color: textColor, fontFamily: cell.today || exact ? bloomFonts.semibold : bloomFonts.regular }]}>{cell.day}</Text>
            </View>
            {checkInDates?.has(cell.date) && !exact ? <View style={[styles.checkIn, { backgroundColor: palette.phase.luteal }]} /> : null}
          </View>;
        })}
      </View>
      <View style={styles.legend}>
        {(estimatesAllowed ? LEGEND : LEGEND.slice(0, 1)).map((item) => <View key={item.phase} style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: palette.phase[item.phase] }]} /><Text style={[styles.legendText, { color: palette.muted }]}>{item.label}</Text></View>)}
        {cells.some((cell) => cell.logged && cell.certainty !== "exact") ? <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: tint(palette.phase.menstruation, 0.5) }]} /><Text style={[styles.legendText, { color: palette.muted }]}>Recorded, not exact</Text></View> : null}
      </View>
      <Text style={[styles.footnote, { color: palette.faint }]}>{estimatesAllowed ? `Lighter days ahead are estimates${checkInDates?.size ? " · dots are check-ins" : ""}. Phases don’t confirm ovulation.` : "Estimates are off or unavailable, so only logged days are shown."}</Text>
    </View>
    <View style={styles.stats}>
      <Stat palette={palette} value={stats.cycleLength ?? configuredCycle ?? null} label="day cycle" />
      <Stat palette={palette} value={stats.periodLength ?? configuredPeriod ?? null} label="day period" />
      <Stat palette={palette} value={stats.cyclesLogged} label={stats.cyclesLogged === 1 ? "period logged" : "periods logged"} />
    </View>
  </View>;
}

function Stat({ palette, value, label }: { palette: MobilePalette; value: number | null; label: string }) {
  return <View accessible accessibilityLabel={`${value ?? "Not enough data"} ${label}`} style={[styles.stat, { backgroundColor: palette.card, borderColor: palette.rule }]}>
    <Text allowFontScaling={false} style={[styles.statValue, { color: palette.foreground }]}>{value ?? "-"}</Text>
    <Text style={[bloomType.caption, { color: palette.faint, fontSize: 12.5, lineHeight: 17 }]}>{label}</Text>
  </View>;
}

const CELL = `${100 / 7}%` as const;
const styles = StyleSheet.create({
  stack: { gap: 12 },
  card: { borderWidth: 1, borderRadius: 22, paddingHorizontal: 10, paddingVertical: 14 },
  checkIn: { position: "absolute", bottom: 1, width: 4, height: 4, borderRadius: 2 },
  monthRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4, marginBottom: 8 },
  month: { fontFamily: bloomFonts.display, fontSize: 22, lineHeight: 28 },
  nav: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 5 },
  weekday: { width: CELL, textAlign: "center", fontFamily: bloomFonts.semibold, fontSize: 11, lineHeight: 18 },
  cell: { width: CELL, height: 38, alignItems: "center", justifyContent: "center" },
  capStart: { borderTopLeftRadius: 19, borderBottomLeftRadius: 19 },
  capEnd: { borderTopRightRadius: 19, borderBottomRightRadius: 19 },
  dayBubble: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  dayText: { fontSize: 14, lineHeight: 18 },
  legend: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 14, marginTop: 12 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 12.5, lineHeight: 17 },
  footnote: { textAlign: "center", fontSize: 12.5, lineHeight: 17, marginTop: 6 },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10 },
  statValue: { fontFamily: bloomFonts.display, fontSize: 26, lineHeight: 30 },
});
