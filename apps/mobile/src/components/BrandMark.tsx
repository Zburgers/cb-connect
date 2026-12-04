import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useMaterialPreferences } from "../theme/useMaterialPreferences";

const glow = () => require("../../assets/mood/glow.png");

/**
 * The CB Connect mark: two filled, glowing rings that slide together, then
 * float on slow, offset breaths so they never move in lockstep.
 */
export function BrandMark({ size = 150, colors, rim }: { size?: number; colors: readonly [string, string]; rim: string }): React.JSX.Element {
  const { reduceMotion } = useMaterialPreferences();
  const meet = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const floatA = useRef(new Animated.Value(0)).current;
  const floatB = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) { meet.setValue(1); return; }
    const ease = Easing.inOut(Easing.sin);
    const bob = (value: Animated.Value, duration: number) => Animated.loop(Animated.sequence([
      Animated.timing(value, { toValue: 1, duration, easing: ease, useNativeDriver: true }),
      Animated.timing(value, { toValue: 0, duration, easing: ease, useNativeDriver: true }),
    ]));
    const loops = [bob(floatA, 3_400), bob(floatB, 4_100)];
    const intro = Animated.timing(meet, { toValue: 1, duration: 1_500, easing: Easing.out(Easing.exp), useNativeDriver: true });
    intro.start(() => loops.forEach((loop) => loop.start()));
    return () => { intro.stop(); loops.forEach((loop) => loop.stop()); };
  }, [floatA, floatB, meet, reduceMotion]);

  const overlap = size * 0.36;
  const ring = (index: 0 | 1, float: Animated.Value) => {
    const from = index === 0 ? -size * 0.35 : size * 0.35;
    return <Animated.View key={index} style={[styles.ring, {
      width: size, height: size, borderRadius: size / 2, borderColor: rim,
      left: index === 0 ? 0 : size - overlap,
      opacity: meet,
      transform: [
        { translateX: meet.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) },
        { translateY: float.interpolate({ inputRange: [0, 1], outputRange: index === 0 ? [-7, 9] : [8, -8] }) },
        { scale: float.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) },
      ],
    }]}>
      <Animated.Image source={glow()} resizeMode="stretch" style={[styles.fill, { tintColor: colors[index], opacity: 0.85 }]} />
      <View style={[styles.fill, styles.inner, { borderRadius: size / 2, backgroundColor: colors[index] }]} />
    </Animated.View>;
  };

  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: size * 2 - overlap, height: size, alignSelf: "center" }}>
    <Animated.Image source={glow()} resizeMode="stretch" style={[styles.halo, { width: size * 2.6, height: size * 2.2, left: -size * 0.5, top: -size * 0.6, tintColor: colors[0], opacity: meet.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }) }]} />
    {ring(0, floatA)}
    {ring(1, floatB)}
  </View>;
}

const styles = StyleSheet.create({
  ring: { position: "absolute", top: 0, borderWidth: 1.5, overflow: "hidden" },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  inner: { opacity: 0.22 },
  halo: { position: "absolute" },
});
