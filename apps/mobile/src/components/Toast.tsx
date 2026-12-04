import React, { useEffect, useRef, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { AccessibilityInfo, Animated, StyleSheet, useColorScheme, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { mobileColors } from "../theme/tokens";
import { bloomFonts } from "../theme/typography";
import { useMaterialPreferences } from "../theme/useMaterialPreferences";
import { GlassPanel } from "../ui/bloom";
import { BloomText as Text } from "./BloomText";

type Listener = (text: string) => void;
let listener: Listener | null = null;

/** Show a short confirmation ("Period start logged · Thu 3 Dec") at the top of the app. */
export function showToast(text: string): void {
  listener?.(text);
  AccessibilityInfo.announceForAccessibility?.(text);
}

/** Mount once near the app root. A glass pill that slides in under the status bar. */
export function ToastHost(): React.JSX.Element | null {
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === "dark";
  const palette = dark ? mobileColors.dark : mobileColors.light;
  const { reduceMotion, reduceTransparency } = useMaterialPreferences();
  const [text, setText] = useState<string | null>(null);
  const progress = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    listener = (next) => {
      setText(next);
      if (timer.current) clearTimeout(timer.current);
      progress.stopAnimation();
      if (reduceMotion) progress.setValue(1);
      else Animated.spring(progress, { toValue: 1, stiffness: 260, damping: 22, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(progress, { toValue: 0, duration: reduceMotion ? 1 : 260, useNativeDriver: true }).start(({ finished }) => { if (finished) setText(null); });
      }, 2100);
    };
    return () => { listener = null; if (timer.current) clearTimeout(timer.current); };
  }, [progress, reduceMotion]);

  if (!text) return null;
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] });
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] });
  return <View pointerEvents="none" style={[styles.layer, { top: insets.top + 6 }]}>
    <Animated.View style={{ opacity: progress, transform: [{ translateY }, { scale }] }}>
      <GlassPanel dark={dark} palette={palette} radius={22} reduceTransparency={reduceTransparency} style={styles.pill}>
        <Ionicons name="checkmark-circle" size={18} color={palette.online} />
        <Text accessibilityLiveRegion="polite" numberOfLines={1} style={[styles.text, { color: palette.foreground }]}>{text}</Text>
      </GlassPanel>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 50 },
  pill: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 10, maxWidth: 360 },
  text: { fontFamily: bloomFonts.semibold, fontSize: 13.5, lineHeight: 18, flexShrink: 1 },
});
