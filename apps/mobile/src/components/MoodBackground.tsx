import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from "react-native";
import type { PhaseKey } from "../theme/tokens";
import { useMaterialPreferences } from "../theme/useMaterialPreferences";
import { BREATH_MS, getMoodPresentation, JOIN_MS, MOOD_FIELDS, MOOD_Y_RATIO } from "./moodModel";

const glow = () => require("../../assets/mood/glow.png");

/**
 * Living background: three tinted soft fields that drift on the native driver.
 * Only transform and opacity animate, so it costs no layout or blur work.
 * When both partners are online the "you" and "partner" fields drift together,
 * brighten and breathe in sync.
 */
export function MoodBackground({ phase, together, dark, background }: {
  phase: PhaseKey | null;
  together: boolean;
  dark: boolean;
  background: string;
}): React.JSX.Element {
  const { width, height } = useWindowDimensions();
  const { reduceMotion } = useMaterialPreferences();
  const mood = getMoodPresentation(phase, dark);
  // Two independent loops with unrelated periods trace slow Lissajous paths,
  // so the fields wander the whole screen instead of sliding back and forth.
  const driftX = useRef(new Animated.Value(0)).current;
  const driftY = useRef(new Animated.Value(0)).current;
  const breath = useRef(new Animated.Value(0)).current;
  const join = useRef(new Animated.Value(together ? 1 : 0)).current;

  useEffect(() => {
    const ease = Easing.inOut(Easing.sin);
    const loops = ([[driftX, mood.driftMs], [driftY, Math.round(mood.driftMs * MOOD_Y_RATIO)]] as const).map(([value, duration]) => {
      value.stopAnimation();
      if (reduceMotion) { value.setValue(0.5); return null; }
      return Animated.loop(Animated.sequence([
        Animated.timing(value, { toValue: 1, duration, easing: ease, useNativeDriver: true }),
        Animated.timing(value, { toValue: 0, duration, easing: ease, useNativeDriver: true }),
      ]));
    });
    loops.forEach((loop) => loop?.start());
    return () => loops.forEach((loop) => loop?.stop());
  }, [driftX, driftY, mood.driftMs, reduceMotion]);

  useEffect(() => {
    const animation = Animated.timing(join, { toValue: together ? 1 : 0, duration: reduceMotion ? 1 : JOIN_MS, easing: Easing.out(Easing.exp), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [join, together, reduceMotion]);

  useEffect(() => {
    breath.stopAnimation();
    if (!together || reduceMotion) { breath.setValue(0); return; }
    const ease = Easing.inOut(Easing.sin);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: BREATH_MS / 2, easing: ease, useNativeDriver: true }),
      Animated.timing(breath, { toValue: 0, duration: BREATH_MS / 2, easing: ease, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breath, together, reduceMotion]);

  const pulse = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.09] });
  const size = Math.max(width * 1.25, height * 0.62);
  const sweep = (value: Animated.Value, from: number, to: number) => value.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  const fields = MOOD_FIELDS.map((spec, index) => ({
    key: spec.key,
    color: mood.colors[index],
    box: { width: size, height: size, left: spec.x * width - size / 2, top: spec.y * height - size / 2 },
    opacity: spec.key === "partner" ? join.interpolate({ inputRange: [0, 1], outputRange: [0.32, 1] }) : spec.opacity,
    transform: [
      { translateX: Animated.add(sweep(driftX, spec.path[0] * width, spec.path[1] * width), join.interpolate({ inputRange: [0, 1], outputRange: [0, spec.joinX * width] })) },
      { translateY: Animated.add(sweep(driftY, spec.path[2] * height, spec.path[3] * height), join.interpolate({ inputRange: [0, 1], outputRange: [0, spec.joinY * height] })) },
      ...(spec.key === "ambient" ? [] : [{ scale: pulse }]),
    ],
  }));

  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, styles.clip, { backgroundColor: background }]}>
    <Animated.View testID="mood-fields" style={[StyleSheet.absoluteFill, { opacity: join.interpolate({ inputRange: [0, 1], outputRange: [mood.aloneOpacity, mood.togetherOpacity] }) }]}>
      {fields.map((item) => <Animated.Image
        key={item.key}
        testID={`mood-${item.key}`}
        source={glow()}
        resizeMode="stretch"
        style={[styles.field, item.box, { tintColor: item.color, opacity: item.opacity, transform: item.transform }]}
      />)}
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  field: { position: "absolute" },
});
