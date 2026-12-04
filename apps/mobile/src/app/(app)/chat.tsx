import { useContext } from "react";
import { useQuery } from "convex/react";
import { Pressable, StyleSheet, Text, useColorScheme, View } from "react-native";
import { GlassPanel } from "../../ui/bloom";
import { Link } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { phaseFromDashboard } from "../../components/moodModel";
import { Avatar, partnerDisplayName } from "../../features/home/TodayHeader";
import { usePartnerPresence } from "../../features/home/usePartnerPresent";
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
  const { present: together, lastHere } = usePartnerPresence(activeRole);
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
    <View style={styles.container}>
      <GlassPanel dark={dark} palette={palette} radius={22} style={styles.header}>
        <View>
          {together ? <View pointerEvents="none" style={[styles.halo, { backgroundColor: palette.accentSoft }]} /> : null}
          <Avatar name={name} who="partner" size={36} ring={together ? palette.online : palette.background} imageUrl={couple.partner?.imageUrl ?? null} />
        </View>
        <View style={styles.who}>
          <Text accessibilityRole="header" style={[styles.heading, { color: palette.foreground }]}>{name}</Text>
          <Text style={[styles.presence, { color: palette.muted }]}>{together ? <Text style={{ color: palette.online }}>● </Text> : null}{together ? "Here now" : lastHere ?? "Private chat"}</Text>
        </View>
        <Link href="/(app)/partner" asChild>
          <Pressable accessibilityRole="button" accessibilityLabel="Partner connection and sharing" style={StyleSheet.flatten([styles.chip, { backgroundColor: palette.accentSoft }])}>
            <Ionicons name="eye-outline" size={15} color={palette.accent} />
            <Text style={[styles.chipText, { color: palette.accent }]}>Sharing</Text>
          </Pressable>
        </Link>
      </GlassPanel>
      <CoupleChat
        key={couple.relationshipGeneration}
        relationshipGeneration={couple.relationshipGeneration}
        dark={dark}
        phase={phase}
        partnerName={name}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  unavailable: { flex: 1, justifyContent: "center", padding: 24 },
  header: { marginHorizontal: 14, marginTop: 6, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 11 },
  halo: { position: "absolute", left: -6, right: -6, top: -6, bottom: -6, borderRadius: 30 },
  heading: { fontFamily: bloomFonts.display, fontSize: 21, lineHeight: 25 },
  presence: { fontFamily: bloomFonts.regular, fontSize: 12.5, lineHeight: 17 },
  who: { flex: 1 },
  chip: { minHeight: 32, borderRadius: 16, paddingHorizontal: 11, flexDirection: "row", alignItems: "center", gap: 4 },
  chipText: { fontFamily: bloomFonts.semibold, fontSize: 12.5, lineHeight: 16 },
});
