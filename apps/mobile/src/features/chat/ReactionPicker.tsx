import React, { useEffect, useRef } from "react";
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { BloomText as Text } from "../../components/BloomText";
import type { MobilePalette } from "../../theme/tokens";
import { useMaterialPreferences } from "../../theme/useMaterialPreferences";

export const REACTIONS = ["💗", "✨", "🫶", "😂", "🥺", "🌙"] as const;
export type ReactionAnchor = { x: number; y: number; width: number; height: number; isMine: boolean };

const PICKER_HEIGHT = 56;
const ITEM = 44;

/** Keeps the picker on screen: above the bubble when there is room, otherwise below it. */
export function placeReactionPicker(anchor: ReactionAnchor, screenWidth: number, topInset = 48) {
  const width = REACTIONS.length * ITEM + 16;
  const preferredLeft = anchor.isMine ? anchor.x + anchor.width - width : anchor.x;
  const left = Math.max(12, Math.min(screenWidth - width - 12, preferredLeft));
  const above = anchor.y - PICKER_HEIGHT - 10;
  const top = above > topInset ? above : anchor.y + anchor.height + 10;
  return { left, top, width };
}

/**
 * iMessage-style tapback: long-press a bubble and a liquid-glass capsule
 * springs out of it with six reactions. Your current reactions are lifted.
 */
export function ReactionPicker({ anchor, palette, dark, mine, onPick, onClose }: {
  anchor: ReactionAnchor | null;
  palette: MobilePalette;
  dark: boolean;
  mine: readonly string[];
  onPick: (emoji: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const { width } = useWindowDimensions();
  const { reduceMotion, reduceTransparency } = useMaterialPreferences();
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!anchor) { grow.setValue(0); return; }
    if (reduceMotion) { grow.setValue(1); return; }
    grow.setValue(0);
    const animation = Animated.spring(grow, { toValue: 1, stiffness: 340, damping: 22, mass: 0.8, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [anchor, grow, reduceMotion]);
  const place = anchor ? placeReactionPicker(anchor, width) : null;
  const blur = !reduceTransparency && (Platform.OS !== "android" || Number(Platform.Version) >= 31);
  return <Modal visible={Boolean(anchor)} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
    <Pressable accessibilityRole="button" accessibilityLabel="Close reactions" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim }]} />
    {place ? <Animated.View accessibilityRole="menu" accessibilityLabel="Reactions" style={[styles.capsule, {
      left: place.left, top: place.top, width: place.width, shadowColor: palette.foreground,
      opacity: grow.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
      transform: [
        { translateY: grow.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
        { scale: grow.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
      ],
    }]}>
      {blur ? <BlurView intensity={50} tint={dark ? "systemUltraThinMaterialDark" : "systemUltraThinMaterialLight"} style={StyleSheet.absoluteFill} /> : null}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: blur ? palette.dockTint : palette.sheet }]} />
      <LinearGradient pointerEvents="none" colors={palette.reflection} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.rim, { borderColor: palette.rim }]} />
      {REACTIONS.map((emoji, index) => {
        const selected = mine.includes(emoji);
        const lift = grow.interpolate({ inputRange: [0, 1], outputRange: [10 + index * 3, 0] });
        return <Animated.View key={emoji} style={{ transform: [{ translateY: lift }] }}>
          <Pressable accessibilityRole="menuitem" accessibilityState={{ selected }} accessibilityLabel={`${selected ? "Remove" : "Add"} ${emoji} reaction`}
            onPress={() => onPick(emoji)}
            style={({ pressed }) => [styles.item, selected ? { backgroundColor: palette.dockSelection } : null, { transform: [{ scale: pressed ? 1.3 : selected ? 1.08 : 1 }] }]}>
            <Text allowFontScaling={false} style={styles.emoji}>{emoji}</Text>
          </Pressable>
        </Animated.View>;
      })}
    </Animated.View> : null}
  </Modal>;
}

/** Grouped reactions as small phase-tinted circles tucked onto the bubble's corner. */
export function ReactionBadges({ reactions, tint, palette, isMine, onPress }: {
  reactions: readonly { emoji: string; count: number; isMine: boolean }[];
  tint: string;
  palette: MobilePalette;
  isMine: boolean;
  onPress: (emoji: string) => void;
}): React.JSX.Element | null {
  if (reactions.length === 0) return null;
  return <View style={[styles.badges, isMine ? styles.badgesMine : styles.badgesTheirs]}>
    {reactions.map((reaction) => <Pressable key={reaction.emoji} accessibilityRole="button" accessibilityState={{ selected: reaction.isMine }}
      accessibilityLabel={`${reaction.count} ${reaction.emoji} reaction${reaction.count === 1 ? "" : "s"}${reaction.isMine ? ", including yours. Tap to remove yours" : ". Tap to add yours"}`}
      onPress={() => onPress(reaction.emoji)}
      style={[styles.badge, { backgroundColor: `${tint}${reaction.isMine ? "55" : "30"}`, borderColor: reaction.isMine ? tint : palette.background }]}>
      <Text allowFontScaling={false} style={styles.badgeEmoji}>{reaction.emoji}</Text>
      {reaction.count > 1 ? <Text allowFontScaling={false} style={[styles.count, { color: palette.foreground }]}>{reaction.count}</Text> : null}
    </Pressable>)}
  </View>;
}

const styles = StyleSheet.create({
  capsule: { position: "absolute", height: PICKER_HEIGHT, borderRadius: PICKER_HEIGHT / 2, flexDirection: "row", alignItems: "center", paddingHorizontal: 8, overflow: "hidden", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.18, shadowRadius: 24, elevation: 12 },
  rim: { borderRadius: PICKER_HEIGHT / 2, borderWidth: 1 },
  item: { width: ITEM, height: ITEM, borderRadius: ITEM / 2, alignItems: "center", justifyContent: "center" },
  emoji: { fontSize: 26, lineHeight: 32 },
  badges: { position: "absolute", bottom: -14, flexDirection: "row", gap: 3 },
  badgesMine: { left: -8 },
  badgesTheirs: { right: -8 },
  badge: { minWidth: 28, height: 28, borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 4, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 1 },
  badgeEmoji: { fontSize: 14, lineHeight: 18 },
  count: { fontSize: 11, lineHeight: 14, fontWeight: "700" },
});
