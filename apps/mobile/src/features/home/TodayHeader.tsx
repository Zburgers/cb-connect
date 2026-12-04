import React, { useContext } from "react";
import { Link } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery } from "convex/react";
import { Pressable, StyleSheet, View } from "react-native";
import { BloomText as Text } from "../../components/BloomText";
import { api } from "../../convex/api";
import { AccessContext } from "../../navigation/accessContext";
import type { MobilePalette } from "../../theme/tokens";
import { bloomFonts } from "../../theme/typography";
import { usePartnerPresent } from "./usePartnerPresent";

export function initialOf(name: string | null | undefined): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed[0]!.toUpperCase() : "·";
}

export function partnerDisplayName(partner: { displayName?: string | null; nickname?: string | null; name?: string; accountName?: string | null } | null | undefined): string | null {
  return partner?.nickname || partner?.displayName || partner?.name || partner?.accountName || null;
}

/** Avatars + presence (opens Us) on the left, inbox bell on the right. */
export function TodayHeader({ palette }: { palette: MobilePalette }): React.JSX.Element {
  const access = useContext(AccessContext);
  const linked = access === "primary" || access === "partner";
  const me = useQuery(api.queries.users.getMe, {});
  const couple = useQuery(api.queries.couples.getCoupleStatus, linked ? {} : "skip");
  const together = usePartnerPresent(linked);
  const partnerName = linked ? partnerDisplayName(couple?.partner) : null;
  return <TodayHeaderView palette={palette} myName={me?.preferredName ?? null} partnerName={partnerName} linked={linked} together={together} />;
}

export function TodayHeaderView({ palette, myName, partnerName, linked, together }: {
  palette: MobilePalette;
  myName: string | null;
  partnerName: string | null;
  linked: boolean;
  together: boolean;
}): React.JSX.Element {
  const label = linked
    ? `${partnerName ?? "Your partner"} ${together ? "is here now" : "is away"}. Open Us.`
    : "Invite a partner, optional";
  return <View style={styles.row}>
    <Link href={linked ? "/(app)/chat" : "/(app)/partner"} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.presence}>
        <View style={styles.pair}>
          {together ? <View pointerEvents="none" style={[styles.halo, { backgroundColor: palette.dockSelection }]} /> : null}
          <View style={[styles.avatar, { backgroundColor: palette.phase.menstruation, borderColor: palette.background }]}><Text style={styles.initial}>{initialOf(myName)}</Text></View>
          {linked ? <View style={[styles.avatar, styles.second, { backgroundColor: palette.phase.luteal, borderColor: palette.background }]}><Text style={styles.initial}>{initialOf(partnerName)}</Text></View> : null}
        </View>
        <View>
          <Text style={[styles.name, { color: palette.foreground }]}>
            {linked ? <>{together ? <Text style={{ color: palette.online }}>● </Text> : null}{together ? `${partnerName ?? "Your partner"} is here` : partnerName ?? "Your partner"}</> : "Just you"}
          </Text>
          <Text style={[styles.sub, { color: palette.faint }]}>{linked ? together ? "Together now" : "Away right now" : "Invite a partner, optional"}</Text>
        </View>
      </Pressable>
    </Link>
    <Link href="/(app)/notifications" asChild>
      <Pressable accessibilityRole="button" accessibilityLabel="Open inbox" style={StyleSheet.flatten([styles.bell, { backgroundColor: palette.surface, borderColor: palette.border }])}>
        <Ionicons name="notifications-outline" size={21} color={palette.foreground} />
      </Pressable>
    </Link>
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  presence: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, flexShrink: 1 },
  pair: { flexDirection: "row", alignItems: "center" },
  halo: { position: "absolute", left: -6, right: -6, top: -6, bottom: -6, borderRadius: 30 },
  avatar: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  second: { marginLeft: -11 },
  initial: { color: "#FFFFFF", fontFamily: bloomFonts.semibold, fontSize: 13, lineHeight: 16 },
  name: { fontFamily: bloomFonts.semibold, fontSize: 13.5, lineHeight: 18 },
  sub: { fontSize: 12, lineHeight: 16 },
  bell: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
