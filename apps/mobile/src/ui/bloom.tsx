import React from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Platform, Pressable, StyleSheet, View, type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { BloomText as Text } from "../components/BloomText";
import type { MobilePalette } from "../theme/tokens";
import { bloomFonts } from "../theme/typography";

/**
 * Bloom v2 building blocks, one per prototype atom
 * (docs/design/2026-12-04-mobile-app-prototype.html). Sizes follow the
 * prototype CSS so screens can be compared side by side.
 */

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export function Eyebrow({ palette, children, color, style }: { palette: MobilePalette; children: React.ReactNode; color?: string; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.eyebrow, { color: color ?? palette.faint }, style]}>{typeof children === "string" ? children.toUpperCase() : children}</Text>;
}

/** Serif headline; `italic` renders after `text` in the italic face, like "Day 27, *luteal*". */
export function Title({ palette, text, italic, after, size = 31, style, italicColor }: { palette: MobilePalette; text: string; italic?: string | null; after?: string; size?: number; style?: StyleProp<TextStyle>; italicColor?: string }) {
  const metrics = { fontSize: size, lineHeight: Math.round(size * 1.12) };
  return <Text accessibilityRole="header" style={[styles.title, { color: palette.foreground }, metrics, style]}>
    {text}{italic ? <Text style={[metrics, { fontFamily: bloomFonts.displayItalic }, italicColor ? { color: italicColor } : null]}>{italic}</Text> : null}{after ?? null}
  </Text>;
}

export function Card({ palette, children, style, tint, padded = true, ...rest }: { palette: MobilePalette; children: React.ReactNode; style?: StyleProp<ViewStyle>; tint?: string | null; padded?: boolean } & Omit<React.ComponentProps<typeof View>, "style">) {
  return <View {...rest} style={[styles.card, padded ? styles.cardPad : null, { backgroundColor: palette.card, borderColor: palette.rule }, style]}>
    {tint ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: 0.18 }]} /> : null}
    {children}
  </View>;
}

export function CardTitle({ palette, children, style }: { palette: MobilePalette; children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text accessibilityRole="header" style={[styles.cardTitle, { color: palette.foreground }, style]}>{children}</Text>;
}

export function CardBody({ palette, children, style }: { palette: MobilePalette; children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.cardBody, { color: palette.muted }, style]}>{children}</Text>;
}

export function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

/** The small rounded "note" pill under the ring. */
export function NotePill({ palette, color, children }: { palette: MobilePalette; color?: string; children: React.ReactNode }) {
  return <View style={[styles.note, { backgroundColor: palette.card, borderColor: palette.rule }]}>
    {color ? <Dot color={color} /> : null}
    <Text style={[styles.noteText, { color: palette.foreground }]}>{children}</Text>
  </View>;
}

export function Chip({ palette, label, selected = false, onPress, accessibilityLabel, disabled, icon, tone }: {
  palette: MobilePalette;
  label: string;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  disabled?: boolean;
  icon?: IconName;
  tone?: "accent";
}) {
  const fg = selected ? palette.background : tone === "accent" ? palette.accent : palette.foreground;
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} accessibilityLabel={accessibilityLabel ?? label} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.chip, {
      backgroundColor: selected ? palette.foreground : palette.card,
      borderColor: selected ? palette.foreground : tone === "accent" ? palette.accentSoft : palette.rule,
      opacity: disabled ? 0.5 : 1, transform: [{ scale: pressed ? 0.95 : 1 }],
    }]}>
    {icon ? <Ionicons name={icon} size={14} color={fg} /> : null}
    <Text style={[styles.chipText, { color: fg }]}>{label}</Text>
  </Pressable>;
}

type ButtonKind = "solid" | "ghost" | "glassy";
export function PillButton({ palette, label, kind = "solid", onPress, disabled, compact = false, accessibilityLabel, style, grow = true }: {
  palette: MobilePalette;
  label: string;
  kind?: ButtonKind;
  onPress?: PressableProps["onPress"];
  disabled?: boolean;
  compact?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  grow?: boolean;
}) {
  const look: Record<ButtonKind, { bg: string; fg: string; border: string }> = {
    solid: { bg: palette.accent, fg: palette.onAccent, border: palette.accent },
    ghost: { bg: "transparent", fg: palette.accent, border: withAlpha(palette.accent, 0.4) },
    glassy: { bg: "rgba(255,255,255,0.22)", fg: "#FFFFFF", border: "rgba(255,255,255,0.32)" },
  };
  const l = look[kind];
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.pill, compact ? styles.pillCompact : null, grow && !compact ? styles.grow : null,
      { backgroundColor: l.bg, borderColor: l.border, opacity: disabled ? 0.5 : 1, transform: [{ scale: pressed ? 0.95 : 1 }] }, style]}>
    {kind === "glassy" ? <View pointerEvents="none" style={styles.glassyHighlight} /> : null}
    <Text style={[styles.pillText, { color: l.fg }]}>{label}</Text>
  </Pressable>;
}

/** Rounded square icon tile used in list rows and the inbox. */
export function IconTile({ palette, name, color, background, size = 34 }: { palette: MobilePalette; name: IconName; color?: string; background?: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size * 0.3, alignItems: "center", justifyContent: "center", backgroundColor: background ?? palette.paper2 }}>
    <Ionicons name={name} size={Math.round(size * 0.53)} color={color ?? palette.muted} />
  </View>;
}

export function GroupLabel({ palette, children }: { palette: MobilePalette; children: string }) {
  return <Eyebrow palette={palette} style={styles.groupLabel}>{children}</Eyebrow>;
}

/** A list row: icon tile, label (+ optional sub), trailing meta + chevron or a custom trailing node. */
export function ListRow({ palette, icon, iconColor, label, sub, meta, trailing, onPress, last = false, accessibilityLabel, tone, chevron = true }: {
  palette: MobilePalette;
  icon?: IconName;
  iconColor?: string;
  label: string;
  sub?: string | null;
  meta?: string | null;
  trailing?: React.ReactNode;
  onPress?: () => void;
  last?: boolean;
  accessibilityLabel?: string;
  tone?: "accent";
  chevron?: boolean;
}) {
  const content = <>
    {icon ? <IconTile palette={palette} name={icon} color={tone === "accent" ? palette.accent : iconColor} /> : null}
    <View style={styles.rowText}>
      <Text style={[styles.rowLabel, { color: tone === "accent" ? palette.accent : palette.foreground }]}>{label}</Text>
      {sub ? <Text style={[styles.rowSub, { color: palette.faint }]}>{sub}</Text> : null}
    </View>
    {trailing ?? (meta !== undefined || onPress ? <View style={styles.meta}>
      {meta ? <Text style={[styles.metaText, { color: palette.faint }]}>{meta}</Text> : null}
      {onPress && chevron ? <Ionicons name="chevron-forward" size={16} color={palette.faint} /> : null}
    </View> : null)}
  </>;
  const rowStyle = [styles.row, last ? null : { borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: palette.rule }];
  return onPress
    ? <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} style={({ pressed }) => [...rowStyle, { opacity: pressed ? 0.6 : 1 }]}>{content}</Pressable>
    : <View accessible accessibilityLabel={accessibilityLabel} style={rowStyle}>{content}</View>;
}

/** iOS-style toggle in the prototype's green. */
export function Toggle({ palette, value, onValueChange, accessibilityLabel, disabled }: { palette: MobilePalette; value: boolean; onValueChange: (next: boolean) => void; accessibilityLabel: string; disabled?: boolean }) {
  return <Pressable accessibilityRole="switch" accessibilityLabel={accessibilityLabel} accessibilityState={{ checked: value, disabled }} disabled={disabled} onPress={() => onValueChange(!value)}
    hitSlop={8} style={[styles.toggle, { backgroundColor: value ? palette.online : palette.toggleOff, opacity: disabled ? 0.5 : 1 }]}>
    <View style={[styles.knob, { transform: [{ translateX: value ? 18 : 0 }] }]} />
  </Pressable>;
}

const nativeGlass = Platform.OS === "ios" && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/**
 * One transparency level for all native glass: Apple's "clear" glass with a
 * light tint, a step more see-through than "regular" but still legible.
 * Sheets get a denser tint so their text stays easy to read.
 */
/** Android 12+: Kyant0's AndroidLiquidGlass (refraction + blur) via expo-liquid-glass-native. */
export const androidLiquidGlass = Platform.OS === "android" && Number(Platform.Version) >= 31;

// Loaded lazily and only on Android: the module looks up its native view on import.
type AndroidGlassView = typeof import("expo-liquid-glass-native").ExpoLiquidGlassNativeView;
const AndroidGlassNative: AndroidGlassView | null = androidLiquidGlass
  ? (require("expo-liquid-glass-native") as typeof import("expo-liquid-glass-native")).ExpoLiquidGlassNativeView
  : null;

/**
 * Android liquid glass as a background layer only. Controls render above it
 * in the normal React tree (the library's own overlay window would lose
 * navigation and app context).
 */
export function AndroidGlass({ dark, radius, style, strong = false }: { dark: boolean; radius: number; style?: StyleProp<ViewStyle>; strong?: boolean }) {
  if (!AndroidGlassNative) return null;
  return <AndroidGlassNative
    tint={dark ? "#2A2C40" : "#FFFFFF"}
    surfaceColor={dark ? (strong ? "#8C1E1F2F" : "#4D1E1F2F") : (strong ? "#8CFFFDFB" : "#40FFFDFB")}
    blurRadius={strong ? 10 : 6}
    lensX={Math.min(40, radius)}
    lensY={Math.min(40, radius)}
    cornerRadius={radius}
    useRealtimeCapture
    pointerEvents="none"
    style={[{ borderRadius: radius, overflow: "hidden" }, style]} />;
}

export function glassTint(dark: boolean, strong = false): string {
  if (strong) return dark ? "rgba(22, 23, 36, 0.52)" : "rgba(255, 253, 251, 0.5)";
  return dark ? "rgba(22, 23, 36, 0.30)" : "rgba(255, 253, 251, 0.30)";
}

/**
 * A floating glass surface (composer, headers, toasts): Apple's Liquid Glass
 * on iOS 26+, a soft blur with a hairline edge elsewhere.
 */
export function GlassPanel({ dark, palette, radius, style, children, reduceTransparency = false, interactive = false, blurTarget, strong = false }: {
  dark: boolean; palette: MobilePalette; radius: number; style?: StyleProp<ViewStyle>; children: React.ReactNode;
  reduceTransparency?: boolean; interactive?: boolean;
  /** Android blur source (expo-blur BlurTargetView). Without it Android uses a tinted pane. */
  blurTarget?: React.RefObject<View | null>;
  /** Denser fill for large surfaces such as sheets, so text stays readable. */
  strong?: boolean;
}) {
  if (nativeGlass && !reduceTransparency) {
    return <GlassView glassEffectStyle="clear" tintColor={glassTint(dark, strong)} isInteractive={interactive} colorScheme={dark ? "dark" : "light"} style={[{ borderRadius: radius }, style]}>{children}</GlassView>;
  }
  if (androidLiquidGlass && !reduceTransparency) {
    return <View style={[{ borderRadius: radius }, style]}>
      <AndroidGlass dark={dark} radius={radius} strong={strong} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.7)" }]} />
      {children}
    </View>;
  }
  return <View style={[{ borderRadius: radius, overflow: "hidden" }, style]}>
    <GlassBackdrop dark={dark} palette={palette} radius={radius} reduceTransparency={reduceTransparency} blurTarget={blurTarget} strong={strong} />
    {children}
  </View>;
}

/**
 * Liquid Glass as closely as Android (and pre-26 iOS) allow: a real blur where
 * available, a light tint, a specular highlight along the top edge and a
 * hairline rim that is brighter at the top, like Apple's material.
 */
export function GlassBackdrop({ dark, palette, radius, reduceTransparency = false, blurTarget, strong = false }: { dark: boolean; palette: MobilePalette; radius: number; reduceTransparency?: boolean; blurTarget?: React.RefObject<View | null>; strong?: boolean }) {
  const canBlur = !reduceTransparency && (Platform.OS === "ios" || (Platform.OS === "android" && Number(Platform.Version) >= 31 && Boolean(blurTarget)));
  const fill = reduceTransparency || !canBlur
    ? (dark ? (strong ? "rgba(34, 35, 52, 0.96)" : "rgba(40, 42, 62, 0.86)") : (strong ? "rgba(255, 253, 251, 0.96)" : "rgba(255, 253, 251, 0.82)"))
    : (dark ? (strong ? "rgba(30, 31, 47, 0.46)" : "rgba(40, 42, 62, 0.2)") : (strong ? "rgba(255, 253, 251, 0.5)" : "rgba(255, 255, 255, 0.16)"));
  return <>
    {canBlur ? <BlurView intensity={dark ? 40 : 36} tint={dark ? "systemUltraThinMaterialDark" : "systemUltraThinMaterialLight"}
      {...(Platform.OS === "android" ? { blurTarget, blurMethod: "dimezisBlurViewSdk31Plus" as const, blurReductionFactor: 2 } : {})}
      pointerEvents="none" style={StyleSheet.absoluteFill} /> : null}
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} />
    <LinearGradient pointerEvents="none" colors={dark ? ["rgba(255,255,255,0.10)", "rgba(255,255,255,0)"] : ["rgba(255,255,255,0.55)", "rgba(255,255,255,0)"]}
      start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 0.45 }} style={StyleSheet.absoluteFill} />
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, {
      borderRadius: radius, borderWidth: StyleSheet.hairlineWidth * 2,
      borderTopColor: dark ? "rgba(255,255,255,0.26)" : "rgba(255,255,255,0.95)",
      borderLeftColor: dark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.55)",
      borderRightColor: dark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.55)",
      borderBottomColor: dark ? "rgba(255,255,255,0.06)" : "rgba(120,90,70,0.10)",
    }]} />
  </>;
}

export function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const styles = StyleSheet.create({
  eyebrow: { fontFamily: bloomFonts.semibold, fontSize: 11, lineHeight: 15, letterSpacing: 1.6 },
  title: { fontFamily: bloomFonts.display, fontWeight: "400" },
  card: { borderRadius: 22, borderWidth: 1, overflow: "hidden" },
  cardPad: { padding: 16 },
  cardTitle: { fontFamily: bloomFonts.semibold, fontSize: 15.5, lineHeight: 21 },
  cardBody: { fontFamily: bloomFonts.regular, fontSize: 13.5, lineHeight: 20, marginTop: 3 },
  note: { alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999, borderWidth: 1, maxWidth: "100%" },
  noteText: { fontFamily: bloomFonts.medium, fontSize: 13, lineHeight: 17, flexShrink: 1 },
  chip: { minHeight: 34, paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 5 },
  chipText: { fontFamily: bloomFonts.medium, fontSize: 13.5, lineHeight: 18 },
  pill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, overflow: "hidden" },
  pillCompact: { minHeight: 38, borderRadius: 19, paddingHorizontal: 17 },
  grow: { flexGrow: 1, flexBasis: 0 },
  pillText: { fontFamily: bloomFonts.semibold, fontSize: 14.5, lineHeight: 19 },
  glassyHighlight: { position: "absolute", top: 0, left: 10, right: 10, height: 1, backgroundColor: "rgba(255,255,255,0.6)" },
  groupLabel: { marginTop: 20, marginBottom: 7, marginHorizontal: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, minHeight: 56 },
  rowText: { flex: 1, minWidth: 0 },
  rowLabel: { fontFamily: bloomFonts.medium, fontSize: 15, lineHeight: 20 },
  rowSub: { fontFamily: bloomFonts.regular, fontSize: 12.5, lineHeight: 17, marginTop: 1 },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, marginLeft: "auto" },
  metaText: { fontFamily: bloomFonts.regular, fontSize: 14, lineHeight: 19 },
  toggle: { width: 46, height: 28, borderRadius: 14, padding: 3, marginLeft: "auto" },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: "#FFFFFF", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
});
