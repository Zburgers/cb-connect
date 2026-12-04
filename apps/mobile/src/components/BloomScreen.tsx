import React from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, type ScrollViewProps } from "react-native";
import type { MobilePalette } from "../theme/tokens";
import { bloomType } from "../theme/typography";
import { dockScroll } from "./dockContext";
import { DOCK_CLEARANCE } from "./bloomDockModel";

export function BloomScreen({ palette, children, title, subtitle, eyebrow, headerAction, contentContainerStyle, style, ...props }: ScrollViewProps & {
  palette: MobilePalette;
  title?: string;
  subtitle?: string;
  eyebrow?: string;
  headerAction?: React.ReactNode;
}): React.JSX.Element {
  const onScroll: ScrollViewProps["onScroll"] = (event) => {
    dockScroll.handler?.(event);
    props.onScroll?.(event);
  };
  return <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView {...props} onScroll={onScroll} scrollEventThrottle={props.scrollEventThrottle ?? 32} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets style={[styles.fill, style]} contentContainerStyle={[styles.screen, contentContainerStyle]}>
      <View style={styles.content}>
        {eyebrow ? <Text allowFontScaling style={[bloomType.label, { color: palette.accent }]}>{eyebrow}</Text> : null}
        {title ? <View style={styles.header}><Text allowFontScaling accessibilityRole="header" style={[bloomType.display, styles.title, { color: palette.foreground }]}>{title}</Text>{headerAction}</View> : null}
        {subtitle ? <Text allowFontScaling style={[bloomType.body, { color: palette.muted }]}>{subtitle}</Text> : null}
        {children}
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // Bottom clearance keeps the last item above the floating dock.
  screen: { flexGrow: 1, paddingHorizontal: 18, paddingTop: 10, paddingBottom: DOCK_CLEARANCE },
  content: { width: "100%", maxWidth: 560, alignSelf: "center", gap: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { flex: 1, flexShrink: 1 },
});
