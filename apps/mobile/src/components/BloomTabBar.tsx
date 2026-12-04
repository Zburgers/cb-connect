import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Keyboard, LayoutAnimation, Platform, Pressable, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurTargetView, BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { GlassContainer, GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import type { Tabs } from "expo-router";
import type { BottomTabBarProps } from "expo-router/tabs";
import { mobileColors, type MobilePalette, type PhaseKey } from "../theme/tokens";
import { bloomFonts } from "../theme/typography";
import { useMaterialPreferences } from "../theme/useMaterialPreferences";
import { BloomText } from "./BloomText";
import { canUseBloomBlur, DOCK_GAP, DOCK_HEIGHT, DOCK_PADDING, getBloomDockGeometry, getSplitDockGeometry, lensStretch } from "./bloomDockModel";
import { dockScroll, nextDockMinimized } from "./dockContext";
import { MoodBackground } from "./MoodBackground";
import { AndroidGlass, androidLiquidGlass, glassTint, withAlpha } from "../ui/bloom";

type NavigatorLayoutProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["layout"]>>[0];
export type DockAction = { label: string; icon: React.ReactNode; onPress: () => void };
type LayoutProps = NavigatorLayoutProps & {
  children: React.ReactNode;
  dark: boolean;
  showDock: boolean;
  dockRoutes: readonly string[];
  phase?: PhaseKey | null;
  together?: boolean;
  action?: DockAction | null;
  /** Routes that show a small unread dot (e.g. Us when there are unread messages). */
  badges?: readonly string[];
};

/**
 * The scene fills the whole screen and the glass dock floats over it, so the
 * dock blurs real content (as in the prototype). Screens leave DOCK_CLEARANCE
 * at the bottom so their last item scrolls clear of the dock.
 */
export function BloomTabLayout({ children, dark, showDock, dockRoutes, phase = null, together = false, action = null, badges = [], ...navigationProps }: LayoutProps): React.JSX.Element {
  const blurTarget = useRef<View>(null);
  const palette = dark ? mobileColors.dark : mobileColors.light;
  const insets = useSafeAreaInsets();
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());
  const [minimized, setMinimized] = useState(false);
  const lastY = useRef(0);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboardVisible(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const activeName = navigationProps.state.routes[navigationProps.state.index]?.name;
  useEffect(() => { setMinimized(false); lastY.current = 0; }, [activeName]);
  const setDockMinimized = useCallback((next: boolean) => {
    setMinimized((current) => {
      if (current === next) return current;
      LayoutAnimation.configureNext(LayoutAnimation.create(320, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));
      return next;
    });
  }, []);
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    setMinimized((current) => {
      const next = nextDockMinimized(current, lastY.current, y);
      if (next !== current) LayoutAnimation.configureNext(LayoutAnimation.create(320, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));
      return next;
    });
    lastY.current = y;
  }, []);
  useEffect(() => {
    dockScroll.handler = onScroll;
    return () => { if (dockScroll.handler === onScroll) dockScroll.handler = null; };
  }, [onScroll]);
  const dockVisible = showDock && !keyboardVisible &&
    navigationProps.state.routes.some((route) => dockRoutes.includes(route.name));
  return <View style={styles.fill}>
    <BlurTargetView ref={blurTarget} style={StyleSheet.absoluteFill}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <MoodBackground phase={phase} together={together} dark={dark} background={palette.background} />
      </View>
    <View style={[styles.scene, { paddingTop: insets.top, paddingBottom: dockVisible || keyboardVisible ? 0 : insets.bottom }]}>
        {children}
    </View>
    </BlurTargetView>
    {dockVisible ? <View pointerEvents="box-none" style={styles.dockLayer}>
      <BloomTabBar {...navigationProps} dark={dark} palette={palette} blurTarget={blurTarget} dockRoutes={dockRoutes} minimized={minimized} onExpand={() => setDockMinimized(false)} action={action} badges={badges} phase={phase} />
    </View> : null}
  </View>;
}

/** Apple's own Liquid Glass when the OS has it (iOS 26+). */
export const nativeGlass = Platform.OS === "ios" && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/**
 * Fallback glass for Android and older iOS: a blur with a very faint edge.
 * On iOS 26+ the dock uses native GlassView instead (see GlassShape).
 */
function GlassSurface({ blur, dark, palette, blurTarget, radius }: { blur: boolean; dark: boolean; palette: MobilePalette; blurTarget: React.RefObject<View | null>; radius: number }) {
  return <>
    {blur ? <BlurView blurTarget={blurTarget} blurMethod="dimezisBlurViewSdk31Plus" intensity={dark ? 36 : 30} blurReductionFactor={2} tint={dark ? "systemUltraThinMaterialDark" : "systemUltraThinMaterialLight"} pointerEvents="none" style={StyleSheet.absoluteFill} /> : null}
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { backgroundColor: blur ? palette.dockTint : palette.surface }]} />
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: StyleSheet.hairlineWidth, borderColor: palette.rimSoft }]} />
  </>;
}

/** A glass shape: native interactive Liquid Glass on iOS 26+, the blur fallback elsewhere. */
function GlassShape({ style, radius, dark, palette, blur, blurTarget, children, interactive = true, ...rest }: React.ComponentProps<typeof View> & { radius: number; dark: boolean; palette: MobilePalette; blur: boolean; blurTarget: React.RefObject<View | null>; interactive?: boolean }) {
  if (nativeGlass) {
    return <GlassView {...rest} glassEffectStyle="clear" tintColor={glassTint(dark)} isInteractive={interactive} colorScheme={dark ? "dark" : "light"} style={[style, { borderRadius: radius }]}>{children}</GlassView>;
  }
  if (androidLiquidGlass && blur) {
    return <View {...rest} style={style}><AndroidGlass dark={dark} radius={radius} style={StyleSheet.absoluteFill} />{children}</View>;
  }
  return <View {...rest} style={[style, { borderRadius: radius, overflow: "hidden" }]}>
    <GlassSurface blur={blur} dark={dark} palette={palette} blurTarget={blurTarget} radius={radius} />
    {children}
  </View>;
}

export function BloomTabBar({ state, descriptors, navigation, dark, palette, blurTarget, dockRoutes, minimized = false, onExpand, action = null, keyboardVisible = false, badges = [], phase = null }: Omit<LayoutProps, "children" | "showDock" | "together"> & {
  palette: MobilePalette;
  blurTarget: React.RefObject<View | null>;
  minimized?: boolean;
  onExpand?: () => void;
  keyboardVisible?: boolean;
}): React.JSX.Element | null {
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { reduceMotion, reduceTransparency } = useMaterialPreferences();
  // The navigator layout's generic helper erases its tab event map.
  const tabNavigation = navigation as BottomTabBarProps["navigation"];
  const routes = dockRoutes.map((name) => state.routes.find((route) => route.name === name)).filter((route): route is NonNullable<typeof route> => Boolean(route));
  const activeKey = state.routes[state.index]?.key;
  const activeIndex = routes.findIndex((route) => route.key === activeKey);
  const largeText = fontScale >= 1.6;
  const split = getSplitDockGeometry(width - insets.left - insets.right, routes.length, Boolean(action));
  const blur = canUseBloomBlur(Platform.OS, Platform.Version, reduceTransparency);

  const position = useRef(new Animated.Value(Math.max(0, activeIndex) * split.itemWidth)).current;
  const stretch = useRef(new Animated.Value(1)).current;
  const press = useRef(new Animated.Value(0)).current;
  const lastIndex = useRef(activeIndex);
  const dragging = useRef(false);
  const touchStartX = useRef(0);
  const pillX = useRef(0);
  const pillRef = useRef<View>(null);

  useEffect(() => {
    if (dragging.current) return;
    const target = Math.max(0, activeIndex) * split.itemWidth;
    const distance = activeIndex - lastIndex.current;
    lastIndex.current = activeIndex;
    position.stopAnimation();
    if (reduceMotion) { position.setValue(target); stretch.setValue(1); return; }
    const animation = Animated.parallel([
      Animated.spring(position, { toValue: target, stiffness: 260, damping: 24, mass: 0.9, useNativeDriver: true }),
      Animated.sequence([
        Animated.timing(stretch, { toValue: lensStretch(distance), duration: 120, useNativeDriver: true }),
        Animated.spring(stretch, { toValue: 1, stiffness: 220, damping: 14, mass: 0.8, useNativeDriver: true }),
      ]),
    ]);
    animation.start();
    return () => animation.stop();
  }, [activeIndex, position, reduceMotion, split.itemWidth, stretch]);

  if (keyboardVisible || routes.length === 0) return null;

  const go = (index: number) => {
    const route = routes[index];
    if (!route) return;
    const event = tabNavigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (route.key !== activeKey && !event.defaultPrevented) tabNavigation.navigate(route.name, route.params);
  };
  const lensX = (pageX: number) => Math.max(0, Math.min((routes.length - 1) * split.itemWidth, pageX - pillX.current - DOCK_PADDING - split.itemWidth / 2));
  const settlePress = () => Animated.spring(press, { toValue: 0, stiffness: 300, damping: 22, useNativeDriver: true }).start();
  const dragHandlers = largeText || minimized ? {} : {
    onTouchStart: (event: GestureResponderEvent) => { touchStartX.current = event.nativeEvent.pageX; },
    onMoveShouldSetResponderCapture: (event: GestureResponderEvent) => Math.abs(event.nativeEvent.pageX - touchStartX.current) > 8,
    onResponderGrant: () => {
      dragging.current = true;
      pillRef.current?.measureInWindow((x) => { pillX.current = x; });
      if (!reduceMotion) Animated.spring(press, { toValue: 1, stiffness: 320, damping: 20, useNativeDriver: true }).start();
    },
    onResponderMove: (event: GestureResponderEvent) => { position.setValue(lensX(event.nativeEvent.pageX)); },
    onResponderRelease: (event: GestureResponderEvent) => {
      dragging.current = false;
      settlePress();
      const index = Math.round(lensX(event.nativeEvent.pageX) / Math.max(1, split.itemWidth));
      Animated.spring(position, { toValue: index * split.itemWidth, stiffness: 300, damping: 26, useNativeDriver: true }).start();
      lastIndex.current = index;
      go(index);
    },
    onResponderTerminate: () => {
      dragging.current = false;
      settlePress();
      Animated.spring(position, { toValue: Math.max(0, activeIndex) * split.itemWidth, stiffness: 300, damping: 26, useNativeDriver: true }).start();
    },
  };

  const item = (route: (typeof routes)[number], index: number, itemWidth: number, compact = false) => {
    const options = descriptors[route.key].options;
    const focused = route.key === activeKey;
    const color = focused ? palette.accent : palette.tab;
    const label = typeof options.tabBarLabel === "string" ? options.tabBarLabel : options.title ?? route.name;
    return <Pressable key={route.key} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={`${options.tabBarAccessibilityLabel ?? label}${badges.includes(route.name) && !focused ? ", unread" : ""}`} testID={options.tabBarButtonTestID}
      onPress={() => compact ? onExpand?.() : go(index)}
      onLongPress={() => tabNavigation.emit({ type: "tabLongPress", target: route.key })}
      style={({ pressed }) => [styles.item, { width: itemWidth, minHeight: split.itemHeight, opacity: pressed && largeText ? 0.68 : 1 }, largeText && focused ? { backgroundColor: palette.dockSelection, borderRadius: 18 } : null]}>
      {!largeText ? <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {options.tabBarIcon?.({ focused, color, size: 22 })}
        {badges.includes(route.name) && !focused ? <View style={[styles.badge, { backgroundColor: palette.accent }]} /> : null}
      </View> : null}
      {!compact ? <BloomText numberOfLines={largeText ? undefined : 1} style={[styles.label, { color, fontFamily: focused ? bloomFonts.semibold : bloomFonts.medium, fontSize: largeText ? 14 : 10.5, lineHeight: largeText ? 18 : 13 }]}>{label}</BloomText> : null}
    </Pressable>;
  };

  // Very large text: labels only, in rows, with a solid highlight instead of the lens.
  if (largeText) {
    const geometry = getBloomDockGeometry(width - insets.left - insets.right, fontScale, routes.length);
    return <View style={[styles.dockRow, { paddingBottom: insets.bottom + 12, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <GlassShape testID="bloom-glass-dock" radius={26} dark={dark} palette={palette} blur={blur} blurTarget={blurTarget} interactive={false} style={{ width: geometry.width, padding: 6 }}>
        <View accessibilityRole="tablist">
          {Array.from({ length: Math.ceil(routes.length / geometry.columns) }, (_, row) => <View key={row} style={styles.items}>
            {routes.slice(row * geometry.columns, (row + 1) * geometry.columns).map((route, i) => item(route, row * geometry.columns + i, geometry.itemWidth))}
          </View>)}
        </View>
      </GlassShape>
      {action ? <ActionButton action={action} blur={blur} dark={dark} palette={palette} blurTarget={blurTarget} /> : null}
    </View>;
  }

  const active = routes[Math.max(0, activeIndex)];
  const lensScaleY = stretch.interpolate({ inputRange: [1, 1.4], outputRange: [1, 0.86], extrapolate: "clamp" });
  const lensPress = press.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] });
  const Group = nativeGlass ? GlassContainer : View;
  return <Group spacing={nativeGlass ? 14 : undefined} style={[styles.dockRow, styles.splitRow, { paddingBottom: insets.bottom + 12, paddingLeft: insets.left + 14, paddingRight: insets.right + 14 }]}>
    <View ref={pillRef} testID="bloom-glass-dock" collapsable={false} onLayout={() => pillRef.current?.measureInWindow((x) => { pillX.current = x; })}
      style={[styles.pillFrame, { width: minimized ? DOCK_HEIGHT : split.pillWidth, height: DOCK_HEIGHT }, nativeGlass ? null : { shadowColor: "#000" }]} {...dragHandlers}>
      <GlassShape radius={DOCK_HEIGHT / 2} dark={dark} palette={palette} blur={blur} blurTarget={blurTarget} style={styles.pillGlass}>
        {!minimized && activeIndex >= 0 ? <Animated.View testID="bloom-dock-lens" pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.lens, { width: split.itemWidth, height: split.itemHeight, borderRadius: split.itemHeight / 2, backgroundColor: phase ? withAlpha(palette.phase[phase], dark ? 0.2 : 0.18) : palette.dockSelection, transform: [{ translateX: position }, { scaleX: Animated.multiply(stretch, lensPress) }, { scaleY: Animated.multiply(lensScaleY, lensPress) }] }]} /> : null}
        <View accessibilityRole="tablist" style={styles.items}>
          {minimized && active ? item(active, Math.max(0, activeIndex), DOCK_HEIGHT - DOCK_PADDING * 2, true) : routes.map((route, index) => item(route, index, split.itemWidth))}
        </View>
      </GlassShape>
    </View>
    {action ? <ActionButton action={action} blur={blur} dark={dark} palette={palette} blurTarget={blurTarget} /> : null}
  </Group>;
}

function ActionButton({ action, blur, dark, palette, blurTarget }: { action: DockAction; blur: boolean; dark: boolean; palette: MobilePalette; blurTarget: React.RefObject<View | null> }) {
  return <Pressable testID="bloom-dock-action" accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress}
    style={({ pressed }) => [styles.action, nativeGlass ? null : { shadowColor: "#000" }, { transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
    <GlassShape radius={DOCK_HEIGHT / 2} dark={dark} palette={palette} blur={blur} blurTarget={blurTarget} style={styles.actionGlass}>
      <View accessible={false} importantForAccessibility="no-hide-descendants">{action.icon}</View>
    </GlassShape>
  </Pressable>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scene: { flex: 1, minHeight: 0 },
  dockLayer: { position: "absolute", left: 0, right: 0, bottom: 0 },
  dockRow: { alignItems: "center", paddingTop: 8 },
  splitRow: { flexDirection: "row", justifyContent: "center", gap: DOCK_GAP },
  pillFrame: { shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.1, shadowRadius: 16 },
  pillGlass: { flex: 1, padding: DOCK_PADDING },
  // Explicit rows keep fractional Yoga widths from wrapping the final tab.
  items: { flexDirection: "row", flexWrap: "nowrap" },
  lens: { position: "absolute", left: DOCK_PADDING, top: DOCK_PADDING },
  item: { justifyContent: "center", alignItems: "center", paddingHorizontal: 2, gap: 2 },
  label: { textAlign: "center", flexShrink: 1 },
  badge: { position: "absolute", top: -1, right: -5, width: 8, height: 8, borderRadius: 4 },
  action: { width: DOCK_HEIGHT, height: DOCK_HEIGHT, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.1, shadowRadius: 16 },
  actionGlass: { flex: 1, alignItems: "center", justifyContent: "center" },
});
