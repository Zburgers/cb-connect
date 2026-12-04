import React, { useContext, useEffect, useRef, useState } from "react";
import { Link } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery } from "convex/react";
import { Animated, Easing, Image, Pressable, StyleSheet, View } from "react-native";
import { useMaterialPreferences } from "../../theme/useMaterialPreferences";
import { BloomText as Text } from "../../components/BloomText";
import { api } from "../../convex/api";
import { AccessContext } from "../../navigation/accessContext";
import type { MobilePalette } from "../../theme/tokens";
import { bloomFonts } from "../../theme/typography";
import { usePartnerPresence } from "./usePartnerPresent";
import { LinearGradient } from "expo-linear-gradient";
import { useInboxUnread } from "../notifications/useInboxUnread";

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
  const { present: together, lastHere } = usePartnerPresence(linked);
  const partnerName = linked ? partnerDisplayName(couple?.partner) : null;
  const unread = useInboxUnread();
  return <TodayHeaderView palette={palette} myName={me?.preferredName || me?.name || null} myImage={me?.imageUrl ?? null} partnerImage={couple?.partner?.imageUrl ?? null} partnerName={partnerName} linked={linked} together={together} unread={unread} lastHere={lastHere} />;
}

/** The together halo: breathes slowly (scale 1 to 1.09 over 4.8s), still when Reduce Motion is on. */
function BreathingHalo({ color }: { color: string }) {
  const { reduceMotion } = useMaterialPreferences();
  const breath = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 2400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breath, { toValue: 0, duration: 2400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breath, reduceMotion]);
  const scale = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.09] });
  return <Animated.View pointerEvents="none" style={[styles.halo, { backgroundColor: color, transform: [{ scale }] }]} />;
}

/** The prototype's two avatar gradients: you (coral) and your partner (indigo). */
export const AVATAR_GRADIENTS = { me: ["#D2553F", "#E59A6A"], partner: ["#5E6FA8", "#9A84C6"] } as const;

/** Profile photo from the account (Clerk) when there is one, else a gradient initial. */
export function Avatar({ name, who, size = 32, ring, imageUrl }: { name: string | null; who: "me" | "partner"; size?: number; ring: string; imageUrl?: string | null }) {
  const [failed, setFailed] = useState(false);
  const outer = size + 4;
  return <LinearGradient colors={AVATAR_GRADIENTS[who]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
    style={{ width: outer, height: outer, borderRadius: outer / 2, borderWidth: 2, borderColor: ring, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
    {imageUrl && !failed
      ? <Image accessibilityIgnoresInvertColors source={{ uri: imageUrl }} onError={() => setFailed(true)} style={{ width: size, height: size, borderRadius: size / 2 }} />
      : <Text style={[styles.initial, { fontSize: size * 0.4 }]}>{initialOf(name)}</Text>}
  </LinearGradient>;
}

export function TodayHeaderView({ palette, myName, partnerName, linked, together, unread = false, myImage = null, partnerImage = null, lastHere = null }: {
  lastHere?: string | null;
  myImage?: string | null;
  partnerImage?: string | null;
  palette: MobilePalette;
  myName: string | null;
  partnerName: string | null;
  linked: boolean;
  together: boolean;
  unread?: boolean;
}): React.JSX.Element {
  const label = linked
    ? `${partnerName ?? "Your partner"} ${together ? "is here now" : "is away"}. Open Us.`
    : "Invite a partner, optional";
  return <View style={styles.row}>
    <Link href={linked ? "/(app)/chat" : "/(app)/partner"} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.presence}>
        <View style={styles.pair}>
          {together ? <BreathingHalo color={palette.accentSoft} /> : null}
          <Avatar name={myName} who="me" ring={palette.background} imageUrl={myImage} />
          {linked ? <View style={together ? styles.secondTogether : styles.second}><Avatar name={partnerName} who="partner" ring={palette.background} imageUrl={partnerImage} /></View> : null}
        </View>
        <View>
          <Text style={[styles.name, { color: palette.foreground }]}>
            {linked ? <>{together ? <Text style={{ color: palette.online }}>● </Text> : null}{together ? `${partnerName ?? "Your partner"} is here` : partnerName ?? "Your partner"}</> : "Just you"}
          </Text>
          <Text style={[styles.sub, { color: palette.faint }]}>{linked ? together ? "Together now" : lastHere ?? "Away right now" : "Invite a partner, optional"}</Text>
        </View>
      </Pressable>
    </Link>
    <Link href="/(app)/notifications" asChild>
      <Pressable accessibilityRole="button" hitSlop={6} accessibilityLabel={unread ? "Open inbox, unread updates" : "Open inbox"} style={StyleSheet.flatten([styles.bell, { backgroundColor: palette.card, borderColor: palette.rule }])}>
        <Ionicons name="notifications-outline" size={20} color={palette.foreground} />
        {unread ? <View style={[styles.pip, { backgroundColor: palette.accent, borderColor: palette.surface }]} /> : null}
      </Pressable>
    </Link>
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  presence: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, flexShrink: 1 },
  pair: { flexDirection: "row", alignItems: "center" },
  halo: { position: "absolute", left: -6, right: -6, top: -6, bottom: -6, borderRadius: 30 },
  second: { marginLeft: -7 },
  secondTogether: { marginLeft: -13 },
  initial: { color: "#FFFFFF", fontFamily: bloomFonts.semibold, lineHeight: 17 },
  pip: { position: "absolute", top: 9, right: 10, width: 9, height: 9, borderRadius: 5, borderWidth: 2 },
  name: { fontFamily: bloomFonts.semibold, fontSize: 13.5, lineHeight: 18 },
  sub: { fontSize: 12, lineHeight: 16 },
  bell: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
