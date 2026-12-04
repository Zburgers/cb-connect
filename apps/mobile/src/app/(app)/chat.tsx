import { useContext } from "react";
import { useQuery } from "convex/react";
import { KeyboardAvoidingView, Pressable, StyleSheet, Text, useColorScheme, View } from "react-native";
import { Link } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { phaseFromDashboard } from "../../components/moodModel";
import { initialOf, partnerDisplayName } from "../../features/home/TodayHeader";
import { usePartnerPresent } from "../../features/home/usePartnerPresent";
import { bloomFonts } from "../../theme/typography";
import { AccessContext } from "../../navigation/accessContext";
import { api } from "../../convex/api";
import { CoupleChat } from "../../features/chat/CoupleChat";
import { mobileColors } from "../../theme/tokens";

export default function ChatRoute(): React.JSX.Element {
  const access = useContext(AccessContext);
  const activeRole = access === "primary" || access === "partner";
  const guard = useQuery(api.queries.mobileAccess.getGuardState, activeRole ? {} : "skip");
  const couple = useQuery(api.queries.couples.getCoupleStatus, activeRole ? {} : "skip");
  const dark = useColorScheme() === "dark";
  const together = usePartnerPresent(activeRole);
  const dashboard = useQuery(api.queries.dashboard.getDashboardData, activeRole ? {} : "skip");
  const phase = phaseFromDashboard(dashboard);
  const palette = dark ? mobileColors.dark : mobileColors.light;

  if (!activeRole || !guard || !couple) {
    return <View style={styles.unavailable}><Text style={{ color: palette.foreground }}>Checking private chat access…</Text></View>;
  }

  const canChat = guard?.user?.role === access &&
    guard?.couple?.isLinked === true &&
    guard?.couple?.role === access &&
    couple.isLinked === true &&
    couple.status === "active" &&
    couple.role === access &&
    typeof couple.relationshipGeneration === "string" &&
    couple.relationshipGeneration.length > 0;

  if (!canChat || !couple.relationshipGeneration) {
    return <View accessibilityRole="alert" style={styles.unavailable}>
      <Text style={{ color: palette.foreground }}>Private chat is available only while you are connected to a partner.</Text>
    </View>;
  }

  const name = partnerDisplayName(couple.partner) ?? "Your partner";
  return (
    <KeyboardAvoidingView behavior="height" style={styles.container}>
      <View style={[styles.header, { borderColor: palette.rim, backgroundColor: palette.glass, shadowColor: palette.foreground }]}>
        <View style={[styles.avatar, { backgroundColor: palette.phase.luteal, borderColor: together ? palette.online : palette.background }]}>
          <Text style={styles.initial}>{initialOf(name)}</Text>
        </View>
        <View style={styles.who}>
          <Text accessibilityRole="header" style={[styles.heading, { color: palette.foreground }]}>{name}</Text>
          <Text style={{ color: palette.muted, fontSize: 12.5 }}>{together ? "● Here now · private chat" : "Private couple chat"}</Text>
        </View>
        <Link href="/(app)/partner" asChild>
          <Pressable accessibilityRole="button" accessibilityLabel="Partner connection and sharing" style={StyleSheet.flatten([styles.chip, { backgroundColor: palette.dockSelection }])}>
            <Ionicons name="eye-outline" size={15} color={palette.accent} />
            <Text style={{ color: palette.accent, fontSize: 12.5, fontWeight: "600" }}>Sharing</Text>
          </Pressable>
        </Link>
      </View>
      <CoupleChat
        key={couple.relationshipGeneration}
        relationshipGeneration={couple.relationshipGeneration}
        dark={dark}
        phase={phase}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  unavailable: { flex: 1, justifyContent: "center", padding: 24 },
  header: { marginHorizontal: 16, marginTop: 6, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 24, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 10, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.08, shadowRadius: 16, elevation: 3 },
  heading: { fontFamily: bloomFonts.display, fontSize: 21, lineHeight: 26 },
  who: { flex: 1 },
  avatar: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  initial: { color: "#FFFFFF", fontFamily: bloomFonts.semibold, fontSize: 15 },
  chip: { minHeight: 36, borderRadius: 18, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 5 },
});
