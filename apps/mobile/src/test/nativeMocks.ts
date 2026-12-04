// Shared vitest setup: native-only Expo/RN modules that cannot load under Node.
// Suites can still override any of these with their own vi.mock.
import { vi } from "vitest";

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("expo-blur", () => ({ BlurView: "BlurView", BlurTargetView: "BlurTargetView" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("expo-glass-effect", () => ({
  GlassView: "GlassView",
  GlassContainer: "GlassContainer",
  isLiquidGlassAvailable: () => false,
  isGlassEffectAPIAvailable: () => false,
}));
vi.mock("react-native-svg", () => ({ default: "Svg", Svg: "Svg", Circle: "Circle", G: "G", Path: "Path", Defs: "Defs", LinearGradient: "SvgLinearGradient", Stop: "Stop" }));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: "SafeAreaView",
  SafeAreaProvider: "SafeAreaProvider",
}));

