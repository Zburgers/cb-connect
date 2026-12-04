import React, { useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, View } from "react-native";
import { BloomText as Text } from "../../components/BloomText";
import type { MobilePalette } from "../../theme/tokens";
import { bloomFonts } from "../../theme/typography";
import { fromUtcDay, isLoggedDay, monthTitle, toUtcDay, type HistoryPeriod } from "./cycleVisualModel";

const WEEK = ["M", "T", "W", "T", "F", "S", "S"];

/**
 * The prototype's period picker: tap the first day, then (optionally) the
 * last day. Future days are disabled when `maxDate` is set; days already
 * logged carry a soft outline so overlaps are easy to see.
 */
export function RangeCalendar({ palette, today, start, end, onChange, periods, maxDate, minDate, singleDay = false }: {
  palette: MobilePalette;
  today: string;
  start: string | null;
  end: string | null;
  onChange: (next: { start: string | null; end: string | null }) => void;
  periods: readonly HistoryPeriod[];
  maxDate?: string | null;
  minDate?: string | null;
  /** Pick one day only (e.g. the end of an ongoing period). */
  singleDay?: boolean;
}): React.JSX.Element {
  const anchor = new Date(toUtcDay(start ?? today));
  const [cursor, setCursor] = useState({ year: anchor.getUTCFullYear(), month: anchor.getUTCMonth() });
  const todayDate = new Date(toUtcDay(today));
  const lastMonthIndex = todayDate.getUTCFullYear() * 12 + todayDate.getUTCMonth();
  const index = cursor.year * 12 + cursor.month;
  const shift = (delta: number) => setCursor(({ year, month }) => {
    const next = year * 12 + month + delta;
    return { year: Math.floor(next / 12), month: ((next % 12) + 12) % 12 };
  });
  const first = Date.UTC(cursor.year, cursor.month, 1);
  const days = new Date(Date.UTC(cursor.year, cursor.month + 1, 0)).getUTCDate();
  const leading = (new Date(first).getUTCDay() + 6) % 7;

  const pick = (date: string) => {
    if (singleDay) return onChange({ start: date, end: null });
    if (!start || end || date < start) return onChange({ start: date, end: null });
    // Tapping the start again makes it a one-day period (start = end).
    onChange({ start, end: date });
  };

  return <View>
    <View style={styles.monthRow}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous month" hitSlop={8} onPress={() => shift(-1)} style={styles.nav}>
        <Ionicons name="chevron-back" size={18} color={palette.foreground} />
      </Pressable>
      <Text style={[styles.month, { color: palette.foreground }]}>{monthTitle(cursor.year, cursor.month)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Next month" hitSlop={8} disabled={index >= lastMonthIndex + (maxDate ? 0 : 2)} onPress={() => shift(1)}
        style={[styles.nav, { opacity: index >= lastMonthIndex + (maxDate ? 0 : 2) ? 0.3 : 1 }]}>
        <Ionicons name="chevron-forward" size={18} color={palette.foreground} />
      </Pressable>
    </View>
    <View style={styles.grid}>
      {WEEK.map((day, i) => <Text key={`w${i}`} style={[styles.weekday, { color: palette.faint }]}>{day}</Text>)}
      {Array.from({ length: leading }, (_, i) => <View key={`b${i}`} style={styles.cell} />)}
      {Array.from({ length: days }, (_, i) => {
        const date = fromUtcDay(Date.UTC(cursor.year, cursor.month, i + 1));
        const disabled = (maxDate ? date > maxDate : false) || (minDate ? date < minDate : false);
        const inRange = start ? (end ? date >= start && date <= end : date === start) : false;
        const isStart = date === start;
        const isEnd = date === (end ?? start);
        const logged = !inRange && isLoggedDay(date, today, periods);
        const column = (leading + i) % 7;
        return <Pressable key={date} disabled={disabled} onPress={() => pick(date)}
          accessibilityRole="button" accessibilityState={{ selected: inRange, disabled }}
          accessibilityLabel={`${i + 1}${date === today ? ", today" : ""}${logged ? ", already logged" : ""}${isStart ? ", start" : isEnd && end ? ", end" : ""}`}
          style={[styles.cell, inRange ? { backgroundColor: palette.phase.menstruation } : null,
            inRange && (isStart || column === 0) ? styles.capStart : null,
            inRange && (isEnd || column === 6) ? styles.capEnd : null,
            { opacity: disabled ? 0.3 : 1 }]}>
          <View style={[styles.day, logged ? { borderWidth: 1.5, borderColor: palette.phase.menstruation } : null,
            date === today && !inRange ? { borderWidth: 1.5, borderColor: palette.foreground } : null]}>
            <Text allowFontScaling={false} style={[styles.dayText, { color: inRange ? "#1B1C2E" : palette.foreground, fontFamily: inRange || date === today ? bloomFonts.semibold : bloomFonts.regular }]}>{i + 1}</Text>
          </View>
        </Pressable>;
      })}
    </View>
  </View>;
}

const CELL = `${100 / 7}%` as const;
const styles = StyleSheet.create({
  monthRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  nav: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  month: { fontFamily: bloomFonts.semibold, fontSize: 14.5, lineHeight: 19 },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 4 },
  weekday: { width: CELL, textAlign: "center", fontFamily: bloomFonts.semibold, fontSize: 11, lineHeight: 18 },
  cell: { width: CELL, height: 38, alignItems: "center", justifyContent: "center" },
  capStart: { borderTopLeftRadius: 19, borderBottomLeftRadius: 19 },
  capEnd: { borderTopRightRadius: 19, borderBottomRightRadius: 19 },
  day: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  dayText: { fontSize: 14, lineHeight: 18 },
});
