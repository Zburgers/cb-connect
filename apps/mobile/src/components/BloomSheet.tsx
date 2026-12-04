import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { GlassBackdrop, glassTint } from "../ui/bloom";
import type { MobilePalette } from "../theme/tokens";
import { bloomFonts } from "../theme/typography";
import { useMaterialPreferences } from "../theme/useMaterialPreferences";
import { BloomText as Text } from "./BloomText";

const nativeGlass = Platform.OS === "ios" && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/**
 * Bottom glass sheet (check-in, care, period entry). The scrim fades while
 * the sheet springs up from below, as in the prototype.
 */
export function BloomSheet({ visible, onClose, palette, title, subtitle, children }: {
  visible: boolean;
  onClose: () => void;
  palette: MobilePalette;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  const insets = useSafeAreaInsets();
  const { reduceMotion, reduceTransparency } = useMaterialPreferences();
  const [mounted, setMounted] = useState(visible);
  // Lift the sheet above the keyboard (the transparent modal doesn't resize on iOS).
  const keyboard = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const move = (to: number, duration?: number) => Animated.timing(keyboard, { toValue: to, duration: duration && duration > 0 ? duration : 250, easing: Easing.bezier(0.17, 0.59, 0.4, 0.77), useNativeDriver: true }).start();
    const show = Keyboard.addListener("keyboardWillShow", (event) => move(-(event.endCoordinates.height - insets.bottom), event.duration));
    const hide = Keyboard.addListener("keyboardWillHide", (event) => move(0, event.duration));
    return () => { show.remove(); hide.remove(); };
  }, [keyboard, insets.bottom]);
  const progress = useRef(new Animated.Value(0)).current;
  const dark = palette.background === "#11121D";

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reduceMotion) { progress.setValue(1); return; }
      Animated.spring(progress, { toValue: 1, stiffness: 240, damping: 26, mass: 0.9, useNativeDriver: true }).start();
    } else if (mounted) {
      if (reduceMotion) { progress.setValue(0); setMounted(false); return; }
      Animated.timing(progress, { toValue: 0, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(({ finished }) => { if (finished) setMounted(false); });
    }
  }, [visible, mounted, progress, reduceMotion]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [520, 0] });
  return <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: progress }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Close ${title}`} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim }]} />
    </Animated.View>
    <Animated.View style={[styles.sheet, { marginBottom: insets.bottom + 8, shadowColor: "#000", borderRadius: 34, transform: [{ translateY }, { translateY: keyboard }] }]}>
      {nativeGlass && !reduceTransparency
        ? <GlassView glassEffectStyle="regular" tintColor={glassTint(dark, true)} colorScheme={dark ? "dark" : "light"} style={[StyleSheet.absoluteFill, { borderRadius: 34 }]} />
        : <GlassBackdrop dark={dark} palette={palette} radius={34} reduceTransparency={reduceTransparency} strong />}
      <View pointerEvents="none" accessible={false} style={[styles.grab, { backgroundColor: palette.faint }]} />
      <Text accessibilityRole="header" style={[styles.title, { color: palette.foreground }]}>{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, { color: palette.muted }]}>{subtitle}</Text> : null}
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.body} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>{children}</ScrollView>
    </Animated.View>
  </Modal>;
}

const styles = StyleSheet.create({
  sheet: { position: "absolute", left: 8, right: 8, bottom: 0, maxHeight: "88%", borderRadius: 34, overflow: "hidden", paddingHorizontal: 18, paddingTop: 10, paddingBottom: 18, shadowOffset: { width: 0, height: -6 }, shadowOpacity: 0.16, shadowRadius: 26, elevation: 16 },
  grab: { alignSelf: "center", width: 36, height: 5, borderRadius: 3, opacity: 0.45, marginBottom: 12 },
  title: { fontFamily: bloomFonts.display, fontSize: 25, lineHeight: 29 },
  subtitle: { fontFamily: bloomFonts.regular, fontSize: 13.5, lineHeight: 19, marginTop: 3 },
  body: { marginTop: 12 },
  content: { gap: 12, paddingBottom: 4 },
});
