import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

/** OS reduce-motion / reduce-transparency, shared by the dock, sheets and mood background. */
export function useMaterialPreferences(): { reduceMotion: boolean; reduceTransparency: boolean } {
  const [reduceMotion, setReduceMotion] = useState(true);
  const [reduceTransparency, setReduceTransparency] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (mounted) setReduceMotion(value); }).catch(() => {});
    const motion = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    const transparency = Platform.OS === "ios" ? AccessibilityInfo.addEventListener("reduceTransparencyChanged", setReduceTransparency) : null;
    if (Platform.OS === "ios") void AccessibilityInfo.isReduceTransparencyEnabled().then((value) => { if (mounted) setReduceTransparency(value); }).catch(() => { if (mounted) setReduceTransparency(true); });
    return () => { mounted = false; motion.remove(); transparency?.remove(); };
  }, []);
  return { reduceMotion, reduceTransparency };
}
