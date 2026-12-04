import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({
  scale: 1, width: 390, os: "android", version: 37, access: "primary",
  states: [false, false, false] as unknown[], cursor: 0,
  effects: [] as Array<() => unknown>, spring: vi.fn(),
}));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useContext: () => runtime.access,
  useState: () => [runtime.states[runtime.cursor++], vi.fn()],
  useRef: (current: unknown) => ({ current }),
  useEffect: (effect: () => unknown) => { runtime.effects.push(effect); },
  useCallback: <T,>(fn: T) => fn,
}));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable", ScrollView: "ScrollView", KeyboardAvoidingView: "KeyboardAvoidingView", ActivityIndicator: "ActivityIndicator", AppState: {},
  I18nManager: { isRTL: false },
  Platform: { get OS() { return runtime.os; }, get Version() { return runtime.version; } },
  useWindowDimensions: () => ({ width: runtime.width, height: 800, fontScale: runtime.scale }),
  StyleSheet: { create: <T,>(s: T) => s, absoluteFill: { position: "absolute", inset: 0 }, hairlineWidth: 1, flatten: (s: object[]) => Object.assign({}, ...s) },
  Animated: (() => {
    const handle = () => ({ start: vi.fn(), stop: vi.fn() });
    class Value {
      value: number;
      constructor(value: number) { this.value = value; }
      stopAnimation() {}
      setValue(value: number) { this.value = value; }
      interpolate(config: unknown) { return { interpolate: config }; }
    }
    return {
      View: "AnimatedView", Image: "AnimatedImage", Value,
      spring: (...args: unknown[]) => { runtime.spring(...args); return handle(); },
      timing: () => handle(), parallel: () => handle(), sequence: () => handle(), loop: () => handle(),
      multiply: (a: unknown, b: unknown) => ({ multiply: [a, b] }), add: (a: unknown, b: unknown) => ({ add: [a, b] }),
    };
  })(),
  Easing: { inOut: () => undefined, out: () => undefined, sin: undefined, exp: undefined },
  LayoutAnimation: { configureNext: vi.fn(), create: () => ({}), Types: {}, Properties: {} },
  Keyboard: { isVisible: () => false, addListener: () => ({ remove() {} }) },
  AccessibilityInfo: { isReduceMotionEnabled: async () => false, isReduceTransparencyEnabled: async () => false, addEventListener: () => ({ remove() {} }) },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 24, left: 0, right: 0 }) }));
vi.mock("expo-blur", () => ({ BlurTargetView: "BlurTargetView", BlurView: "BlurView" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("expo-router", () => ({ Link: "Link" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("convex/react", () => ({ useQuery: vi.fn(), useMutation: vi.fn(), useConvexConnectionState: () => ({ isWebSocketConnected: true }) }));
vi.mock("../features/home/HomeNudges", () => ({ HomeNudges: "HomeNudges", NudgeReceivedCard: "NudgeReceivedCard" }));
vi.mock("../features/home/HomeSupport", () => ({ HomeSupport: "HomeSupport" }));
vi.mock("../features/notifications/UpdatesPrompt", () => ({ UpdatesPrompt: "UpdatesPrompt" }));
vi.mock("./MoodBackground", () => ({ MoodBackground: "MoodBackground" }));
vi.mock("../features/cycle/PeriodCard", () => ({ PeriodCard: "PeriodCard" }));
vi.mock("./BloomPhaseArtwork", async (original) => ({ ...await original<typeof import("./BloomPhaseArtwork")>(), BloomPhaseArtwork: "PhaseArtwork" }));

import { BloomTabBar, BloomTabLayout } from "./BloomTabBar";
import { BloomScreen } from "./BloomScreen";
import { BloomText } from "./BloomText";
import { mobileColors, type MobilePalette } from "../theme/tokens";
import { DOCK_CLEARANCE, getBloomDockGeometry, getSplitDockGeometry, isBloomDockRoute, lensStretch } from "./bloomDockModel";
import { nextDockMinimized } from "./dockContext";
import { CycleDashboardView } from "../features/cycle/CycleDashboard";
import type { CycleDashboardData } from "../features/cycle/CycleDashboardModel";

type Element = React.ReactElement<Record<string, any>>;
function elements(node: React.ReactNode): Element[] {
  return React.Children.toArray(node).flatMap((child) => {
    if (!React.isValidElement(child)) return [];
    const el = child as Element;
    if (typeof el.type === "function") return elements((el.type as (props: Record<string, unknown>) => React.ReactNode)(el.props));
    return [el, ...elements(el.props.children)];
  });
}
function text(node: React.ReactNode): string {
  return React.Children.toArray(node).map((child) => React.isValidElement(child) ? text((child as Element).props.children) : String(child)).join(" ");
}
const DOCK = ["index", "log", "chat", "settings"];
const TITLES: Record<string, string> = { index: "Today", log: "Cycle", chat: "Us", partner: "Us", settings: "You" };
function fixture({ names = ["index", "log", "chat", "partner", "settings", "notifications", "status"], dockRoutes = DOCK, selected = "index", prevented = false, action = null as null | { label: string; icon: React.ReactNode; onPress: () => void } } = {}) {
  const routes = names.map((name) => ({ key: name + "-key", name }));
  const navigation = { emit: vi.fn(() => ({ defaultPrevented: prevented })), navigate: vi.fn() };
  const props = { state: { index: names.indexOf(selected), routes }, descriptors: Object.fromEntries(routes.map((route) => [route.key, { options: { title: TITLES[route.name] ?? route.name } }])), navigation, dark: false, palette: mobileColors.light, blurTarget: { current: null }, dockRoutes, action };
  return { props: props as unknown as React.ComponentProps<typeof BloomTabBar>, navigation };
}
const tabsOf = (node: React.ReactNode) => elements(node).filter((el) => el.props.accessibilityRole === "tab");
beforeEach(() => {
  runtime.scale = 1; runtime.width = 390; runtime.os = "android"; runtime.version = 37; runtime.access = "primary";
  runtime.states = [false, false, false]; runtime.cursor = 0; runtime.effects = []; runtime.spring.mockClear();
});

describe("Bloom v2 glass dock", () => {
  it("shows Today · Cycle · Us · You in order, hides inbox/status and emits cancellable native tab events", () => {
    const { props, navigation } = fixture();
    const tabs = tabsOf(BloomTabBar(props));
    expect(tabs.map((el) => el.props.accessibilityLabel)).toEqual(["Today", "Cycle", "Us", "You"]);
    tabs[0].props.onPress();
    expect(navigation.navigate).not.toHaveBeenCalled();
    tabs[1].props.onPress();
    expect(navigation.emit).toHaveBeenLastCalledWith({ type: "tabPress", target: "log-key", canPreventDefault: true });
    expect(navigation.navigate).toHaveBeenCalledWith("log", undefined);
    tabs[1].props.onLongPress();
    expect(navigation.emit).toHaveBeenLastCalledWith({ type: "tabLongPress", target: "log-key" });
  });
  it("respects prevented presses and maps Us to partner when chat is not available", () => {
    const { props, navigation } = fixture({ names: ["index", "log", "partner", "settings"], dockRoutes: ["index", "log", "partner", "settings"], prevented: true });
    const tabs = tabsOf(BloomTabBar(props));
    expect(tabs.map((el) => el.props.accessibilityLabel)).toEqual(["Today", "Cycle", "Us", "You"]);
    tabs[2].props.onPress();
    expect(navigation.emit).toHaveBeenLastCalledWith({ type: "tabPress", target: "partner-key", canPreventDefault: true });
    expect(navigation.navigate).not.toHaveBeenCalled();
  });
  it("puts the mood background and scene inside the blur target and floats the dock above them", () => {
    const { props } = fixture();
    const tree = BloomTabLayout({ ...props, children: <ViewFixture />, showDock: true }) as Element;
    const [blurTarget, dockLayer] = React.Children.toArray(tree.props.children) as Element[];
    expect(blurTarget.type).toBe("BlurTargetView");
    const [background, scene] = React.Children.toArray(blurTarget.props.children) as Element[];
    expect(background.props.pointerEvents).toBe("none");
    expect((background.props.children as Element).type).toBe("MoodBackground");
    expect(scene.props.style[0]).toMatchObject({ flex: 1 });
    expect(scene.props.style[1]).toMatchObject({ paddingBottom: 0 });
    // The dock floats over the scene (so it blurs real content); screens reserve DOCK_CLEARANCE instead.
    expect(dockLayer.props.pointerEvents).toBe("box-none");
    expect(dockLayer.props.style).toMatchObject({ position: "absolute", bottom: 0 });
    const dock = dockLayer.props.children as Element;
    expect(dock.type).toBe(BloomTabBar);
    expect(dock.props.blurTarget).toBe(blurTarget.props.ref);
    const dockRow = BloomTabBar(dock.props as React.ComponentProps<typeof BloomTabBar>) as Element;
    const dockStyle = Object.assign({}, ...dockRow.props.style);
    expect(dockStyle).toMatchObject({ paddingBottom: 36 });
    runtime.cursor = 0;
    expect(elements(BloomTabLayout({ ...props, children: <ViewFixture />, showDock: false })).some((el) => el.props.testID === "bloom-glass-dock")).toBe(false);
    runtime.cursor = 0;
    runtime.states[0] = true; // keyboard visible
    expect(elements(BloomTabLayout({ ...props, children: <ViewFixture />, showDock: true })).some((el) => el.props.testID === "bloom-glass-dock")).toBe(false);
  });
  it("uses a real backdrop blur on Android 12+, and a native-driver spring + stretch for the lens", () => {
    const tree = elements(BloomTabBar(fixture().props));
    const glass = tree.find((el) => el.type === "BlurView");
    expect(glass?.props.blurTarget).toBeDefined();
    expect(glass?.props.pointerEvents).toBe("none");
    expect(tree.some((el) => el.props.testID === "bloom-dock-lens")).toBe(true);
    runtime.effects.at(-1)!();
    expect(runtime.spring.mock.calls[0][1]).toMatchObject({ useNativeDriver: true });
    expect(runtime.spring.mock.calls.every((call) => (call[1] as { useNativeDriver: boolean }).useNativeDriver)).toBe(true);
  });
  it.each(["older Android", "reduced transparency"])("uses a solid surface instead of blur for %s", (reason) => {
    if (reason === "older Android") runtime.version = 30;
    else runtime.states[1] = true;
    const tree = elements(BloomTabBar(fixture().props));
    expect(tree.some((el) => el.type === "BlurView")).toBe(false);
    expect(tree.some((el) => [el.props.style].flat(3).some((style) => style?.backgroundColor === mobileColors.light.surface))).toBe(true);
  });
  it("does not animate under reduced motion or cover a visible keyboard", () => {
    runtime.states[0] = true;
    BloomTabBar(fixture().props); runtime.effects.at(-1)!();
    expect(runtime.spring).not.toHaveBeenCalled();
    runtime.cursor = 0;
    expect(BloomTabBar({ ...fixture().props, keyboardVisible: true })).toBeNull();
  });
  it("shrinks to the current tab while reading and expands when that tab is pressed", () => {
    const onExpand = vi.fn();
    const tabs = tabsOf(BloomTabBar({ ...fixture({ selected: "log" }).props, minimized: true, onExpand }));
    expect(tabs).toHaveLength(1);
    expect(tabs[0].props.accessibilityLabel).toBe("Cycle");
    expect(tabs[0].props.accessibilityState).toEqual({ selected: true });
    tabs[0].props.onPress();
    expect(onExpand).toHaveBeenCalled();
    expect(nextDockMinimized(false, 100, 140)).toBe(true);
    expect(nextDockMinimized(true, 300, 280)).toBe(false);
    expect(nextDockMinimized(true, 60, 30)).toBe(false);
    expect(nextDockMinimized(false, 100, 103)).toBe(false);
  });
  it("renders the round action beside the capsule with its own label", () => {
    const onPress = vi.fn();
    const tree = elements(BloomTabBar(fixture({ action: { label: "Check in", icon: "♥", onPress } }).props));
    const action = tree.find((el) => el.props.testID === "bloom-dock-action")!;
    expect(action.props.accessibilityLabel).toBe("Check in");
    action.props.onPress();
    expect(onPress).toHaveBeenCalled();
  });
  it.each([320, 390, 430])("keeps every tab target at least 48 wide at width %s", (width) => {
    expect(getSplitDockGeometry(width, 4, true).itemWidth).toBeGreaterThanOrEqual(48);
    for (const scale of [1, 1.3, 2, 3]) expect(getBloomDockGeometry(width, scale, 4).itemWidth).toBeGreaterThanOrEqual(48);
    expect(isBloomDockRoute("notifications")).toBe(false);
    expect(isBloomDockRoute("status")).toBe(false);
    expect(lensStretch(0)).toBe(1);
    expect(lensStretch(3)).toBeGreaterThan(lensStretch(1));
    expect(lensStretch(10)).toBeLessThanOrEqual(1.36);
  });
  it("keeps enlarged labels unclipped with selected state at large font scales", () => {
    runtime.scale = 2;
    const tree = elements(BloomTabBar(fixture({ selected: "settings" }).props));
    const tabs = tree.filter((el) => el.props.accessibilityRole === "tab");
    expect(tabs).toHaveLength(4);
    expect(tabs.at(-1)!.props.accessibilityState).toEqual({ selected: true });
    expect(tree.filter((el) => el.type === "Text").every((el) => el.props.allowFontScaling && !el.props.numberOfLines)).toBe(true);
    const screen = elements(BloomScreen({ palette: mobileColors.light, title: "Settings", children: "Last action" }));
    expect(screen.find((el) => el.type === "ScrollView")!.props.contentContainerStyle[0].paddingBottom).toBe(DOCK_CLEARANCE);
  });
  it.each([[1, 4], [2, 2]])("lays tabs out in nowrap rows at fractional Pixel 7 width, font scale %s", (scale, perRow) => {
    runtime.width = 411.428571;
    runtime.scale = scale;
    const tablist = elements(BloomTabBar(fixture().props)).find((el) => el.props.accessibilityRole === "tablist")!;
    if (scale === 1) {
      expect(tablist.props.style.flexWrap).toBe("nowrap");
      expect(React.Children.count(tablist.props.children)).toBe(perRow);
    } else {
      const rows = React.Children.toArray(tablist.props.children) as Element[];
      expect(rows.every((row) => row.props.style.flexWrap === "nowrap")).toBe(true);
      expect(React.Children.count(rows[0].props.children)).toBe(perRow);
    }
  });
});

function ViewFixture() { return React.createElement("SceneContent"); }
const emptyData: CycleDashboardData = { hasData: false, isPartnerView: false, cycleStateV1: null, cycleStateV1Exposed: false, partnerPredictionV2Exposed: false, partnerPredictionV2CanEnsureSnapshot: false };
describe("Bloom Home presentation", () => {
  it.each(["Menstruation", "Follicular", "Ovulation", "Luteal", "Calendar estimates are paused", "Timing is uncertain", "Not enough information"])("retains public state copy and health caveats for %s", (title) => {
    const card = { title, status: title === "Menstruation" ? "Recorded" : "Calendar estimate", details: ["Server-provided detail"], ...(title === "Ovulation" ? { disclaimer: "Calendar timing is an estimate and does not confirm ovulation." } : {}) };
    const statusCard = (palette: MobilePalette) => {
      runtime.cursor = 0;
      const nodes = elements(CycleDashboardView({ model: { role: "primary", state: card, prediction: null, message: "" }, data: emptyData, palette }));
      const summary = nodes.find((el) => el.props.accessibilityRole === "summary")!;
      return { summary, nodes: [summary, ...elements(summary.props.children)] };
    };
    const light = statusCard(mobileColors.light);
    const dark = statusCard(mobileColors.dark);
    const copy = [card.status, title, ...card.details, ...(card.disclaimer ? [card.disclaimer] : [])];
    expect(light.nodes.filter((el) => el.type === "Text" && !React.isValidElement(el.props.children)).map((el) => text(el.props.children))).toEqual([card.status.toUpperCase(), ...copy.slice(1)]);
    expect(light.summary.props.accessibilityLabel).toBe(copy.join(". "));
    expect({ light: light.nodes.map((el) => ({ type: el.type, role: el.props.accessibilityRole, copy: el.type === "Text" ? text(el.props.children) : undefined })), darkSurface: Object.assign({}, ...[dark.summary.props.style].flat(3)).backgroundColor }).toMatchSnapshot();
  });
  it.each(["primary", "partner", "unlinked_primary"])("keeps existing role destinations for %s", (access) => {
    runtime.access = access;
    const nodes = elements(CycleDashboardView({ model: { role: access === "partner" ? "partner" : "primary", state: null, prediction: null, message: "Cycle details are not available yet." }, data: emptyData, palette: mobileColors.light }));
    const labels = nodes.map((el) => el.props.accessibilityLabel).filter(Boolean) as string[];
    // Bloom v2: the header avatars open Us (chat) for a couple, or the optional invite.
    expect(labels.some((label) => label.endsWith("Open Us."))).toBe(access !== "unlinked_primary");
    expect(labels.includes("Invite a partner, optional")).toBe(access === "unlinked_primary");
    expect(labels.includes("Open inbox")).toBe(true);
    expect(nodes.some((el) => el.type === "Text" && text(el.props.children).includes("Cycle details are not available yet."))).toBe(true);
  });
  it("keeps native font scaling on the shared text primitive", () => {
    const node = BloomText({ children: "A long native label" }) as Element;
    expect(node.props.allowFontScaling).toBe(true);
    expect(node.props.maxFontSizeMultiplier).toBeUndefined();
  });
});
