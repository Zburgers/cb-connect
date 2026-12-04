import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, G } from "react-native-svg";
import { BloomText as Text } from "../../components/BloomText";
import type { MobilePalette, PhaseKey } from "../../theme/tokens";
import { bloomFonts } from "../../theme/typography";
import { useMaterialPreferences } from "../../theme/useMaterialPreferences";
import { ringSegments } from "./cycleVisualModel";

const SWEEP_MS = 900;

/**
 * The cycle as one ring of phase arcs (period, follicular, ovulation window,
 * luteal) with a marker on today, as in the prototype. The arcs sweep in once.
 * Today's arc always uses the server's phase; the rest is the calendar split.
 */
export function CycleRing({ day, length, phase, periodLength = 5, palette, size = 216 }: {
  day: number;
  length: number;
  /** Authoritative phase for today from the server. */
  phase: PhaseKey;
  periodLength?: number;
  palette: MobilePalette;
  size?: number;
}): React.JSX.Element {
  const { reduceMotion } = useMaterialPreferences();
  const [progress, setProgress] = useState(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) { setProgress(1); return; }
    let frame = 0;
    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / SWEEP_MS);
      setProgress(1 - Math.pow(1 - t, 4));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduceMotion]);

  const c = size / 2;
  const stroke = size * 0.068;
  const r = size * 0.4;
  const C = 2 * Math.PI * r;
  const today = Math.min(Math.max(1, day), length);
  const segments = ringSegments(length, periodLength, phase, today);
  const swept = progress * C;
  const angle = ((today - 0.5) / length) * 2 * Math.PI - Math.PI / 2;
  const marker = size * 0.055;

  return <View accessible accessibilityRole="image" accessibilityLabel={`Cycle day ${day} of about ${length}`} style={{ width: size, height: size, alignSelf: "center" }}>
    <Svg width={size} height={size}>
      <Circle cx={c} cy={c} r={r} fill="none" stroke={palette.rule} strokeWidth={stroke} />
      <G rotation={-90} origin={`${c}, ${c}`}>
        {segments.map(({ from, to, phase: segmentPhase }) => {
          const start = ((from - 1 + 0.3) / length) * C;
          const full = ((to - from + 1 - 0.95) / length) * C;
          const visible = Math.max(0, Math.min(full, swept - start));
          if (visible <= 0.5) return null;
          return <Circle key={`${from}-${segmentPhase}`} cx={c} cy={c} r={r} fill="none" stroke={palette.phase[segmentPhase]} strokeWidth={stroke}
            strokeLinecap="round" strokeDasharray={[visible, C * 2]} strokeDashoffset={-start} />;
        })}
      </G>
      {progress > 0.6 ? <Circle cx={c + r * Math.cos(angle)} cy={c + r * Math.sin(angle)} r={marker} fill={palette.surface} stroke={palette.foreground} strokeWidth={3}
        opacity={Math.min(1, (progress - 0.6) / 0.4)} /> : null}
    </Svg>
    <View pointerEvents="none" style={styles.center}>
      <Text allowFontScaling={false} style={[styles.number, { color: palette.foreground, fontSize: size * 0.235, lineHeight: size * 0.25 }]}>{day}</Text>
      <Text style={[styles.caption, { color: palette.muted }]}>of ~{length} days</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  center: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  number: { fontFamily: bloomFonts.display },
  caption: { fontFamily: bloomFonts.regular, fontSize: 13, lineHeight: 17, marginTop: 2 },
});
