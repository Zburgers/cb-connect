import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { MobilePalette } from "../theme/tokens";
import { bloomType } from "../theme/typography";
import { BloomText as Text } from "./BloomText";

/** Bottom glass sheet used by the dock's round action (check-in / send care). */
export function BloomSheet({ visible, onClose, palette, title, children }: {
  visible: boolean;
  onClose: () => void;
  palette: MobilePalette;
  title: string;
  children: React.ReactNode;
}): React.JSX.Element {
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <Pressable accessibilityRole="button" accessibilityLabel={`Close ${title}`} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim }]} />
    <View style={[styles.sheet, { backgroundColor: palette.sheet, borderColor: palette.rim, marginBottom: insets.bottom + 8, shadowColor: palette.foreground }]}>
      <View pointerEvents="none" accessible={false} style={[styles.grab, { backgroundColor: palette.faint }]} />
      <Text accessibilityRole="header" style={[bloomType.heading, { color: palette.foreground }]}>{title}</Text>
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.body} contentContainerStyle={styles.content}>{children}</ScrollView>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  sheet: { position: "absolute", left: 8, right: 8, bottom: 0, maxHeight: "86%", borderRadius: 34, borderWidth: 1, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 18, shadowOffset: { width: 0, height: -6 }, shadowOpacity: 0.12, shadowRadius: 24, elevation: 16 },
  grab: { alignSelf: "center", width: 36, height: 5, borderRadius: 3, opacity: 0.5, marginBottom: 12 },
  body: { marginTop: 8 },
  content: { gap: 12, paddingBottom: 4 },
});
