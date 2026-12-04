import React, { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { AuthScreen } from "../auth/AuthScreen";
import { useRouter } from "expo-router";
import { useThemePreference } from "../theme/ThemePreferenceProvider";
import { DEV_ACTION, DEV_ROUTE, DEV_THEME } from "./devNav";

/** See devNav.ts. Renders nothing; does nothing in release builds. */
export function DevNavigator(): React.JSX.Element | null {
  const router = useRouter();
  const { setMode, ready } = useThemePreference();
  useEffect(() => {
    if (!__DEV__ || !DEV_ROUTE) return;
    const timer = setTimeout(() => router.navigate(DEV_ROUTE as never), 2500);
    return () => clearTimeout(timer);
  }, [router]);
  useEffect(() => {
    if (!__DEV__ || !DEV_THEME || !ready) return;
    void setMode(DEV_THEME).catch(() => undefined);
  }, [ready, setMode]);
  if (__DEV__ && DEV_ACTION === "preview-signin") return <View style={StyleSheet.absoluteFill}><AuthScreen mode="sign-in" /></View>;
  return null;
}
