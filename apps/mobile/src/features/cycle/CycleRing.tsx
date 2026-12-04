import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { BloomText as Text } from "../../components/BloomText";
import type { MobilePalette, PhaseKey } from "../../theme/tokens";
import { bloomFonts } from "../../theme/typography";
import { useMaterialPreferences } from "../../theme/useMaterialPreferences";
import { ringDotPhase, ringDots } from "./cycleVisualModel";

/**
 * The cycle as a ring of day-dots in phase colours. Past days are full,
 * today is a larger ringed dot, and the days ahead are softer. Plain views,
 * no SVG; the ring fades and turns in once when it appears.
 */
export function CycleRing({ day, length, phase, periodLength = 5, palette, size = 216 }: {
  day: number;
  length: number;
  /** Authoritative phase for today from the server; today's dot always uses it. */
  phase: PhaseKey;
  periodLength?: number;
  palette: MobilePalette;
  size?: number;
}): React.JSX.Element {
  const { reduceMotion } = useMaterialPreferences();
  const enter = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) { enter.setValue(1); return; }
    const animation = Animated.timing(enter, { toValue: 1, duration: 900, easing: Easing.out(Easing.exp), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [enter, reduceMotion]);

  const dot = Math.max(7, Math.round(size / 26));
  const radius = size / 2 - dot;
  const points = ringDots(length, radius, size / 2);
  const today = Math.min(day, length);
  const rotate = enter.interpolate({ inputRange: [0, 1], outputRange: ["-24deg", "0deg"] });
  return <View accessible accessibilityRole="image" accessibilityLabel={`Cycle day ${day} of about ${length}`} style={{ width: size, height: size, alignSelf: "center" }}>
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: enter, transform: [{ rotate }] }]}>
      {points.map((point, index) => {
        const n = index + 1;
        const isToday = n === today;
        const color = palette.phase[ringDotPhase(n, today, length, phase, periodLength)];
        const d = isToday ? dot * 2.1 : dot;
        return <View key={n} style={[styles.dot, {
          width: d, height: d, borderRadius: d / 2, left: point.x - d / 2, top: point.y - d / 2,
          backgroundColor: isToday ? palette.surface : color,
          opacity: isToday ? 1 : n < today ? 1 : 0.38,
          borderWidth: isToday ? 3 : 0, borderColor: color,
        }]} />;
      })}
    </Animated.View>
    <View pointerEvents="none" style={styles.center}>
      <Text allowFontScaling={false} style={[styles.number, { color: palette.foreground }]}>{day}</Text>
      <Text style={[styles.caption, { color: palette.muted }]}>of ~{length} days</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  dot: { position: "absolute" },
  center: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  number: { fontFamily: bloomFonts.display, fontSize: 54, lineHeight: 58 },
  caption: { fontSize: 13, lineHeight: 18 },
});
