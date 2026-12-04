import { useState } from "react";
import { useRouter } from "expo-router";
import { usePaginatedQuery, useMutation, useQuery } from "convex/react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, useColorScheme, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "../../convex/api";
import type { NotificationInboxItemDTO } from "@cb-connect/contracts";
import { mobileColors } from "../../theme/tokens";
import { bloomFonts } from "../../theme/typography";
import { BloomScreen } from "../../components/BloomScreen";
import { Card, IconTile, PillButton, Title, withAlpha } from "../../ui/bloom";
import { relativeTime } from "../home/HomeNudges";
import { BloomText as Text } from "../../components/BloomText";
import { getInboxPresentation, isInboxItemUnread } from "./presentation";

export function Inbox() {
  const router = useRouter();
  const palette = useColorScheme() === "dark" ? mobileColors.dark : mobileColors.light;
  const [actionFailed, setActionFailed] = useState(false);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const available = useQuery(api.queries.notifications.getMyInboxAvailability, {});
  const items = usePaginatedQuery(
    api.queries.notifications.getMyInbox,
    available === true ? {} : "skip",
    { initialNumItems: 20 },
  );
  const markRead = useMutation(api.mutations.notifications.markMyInboxItemRead);
  const dismiss = useMutation(api.mutations.notifications.dismissMyInboxItem);
  const visibleItems = available === true
    ? items.results.filter((item) => getInboxPresentation(item as NotificationInboxItemDTO))
    : [];

  const runAction = async (itemId: string, action: () => Promise<unknown>) => {
    setActionFailed(false);
    setBusyItem(itemId);
    try {
      await action();
    } catch {
      setActionFailed(true);
    } finally {
      setBusyItem(null);
    }
  };

  const unreadItems = visibleItems.filter((item) => isInboxItemUnread(item as NotificationInboxItemDTO));
  const markAll = () => void runAction("all", async () => {
    for (const item of unreadItems) await markRead({ itemId: item.itemId as never });
  });
  const open = (item: NotificationInboxItemDTO, destination: "chat" | "partner" | "settings") => {
    if (isInboxItemUnread(item)) void markRead({ itemId: item.itemId as never }).catch(() => undefined);
    router.push(destination === "settings" ? "/(app)/settings" : destination === "chat" ? "/(app)/chat" : "/(app)/partner");
  };
  const confirmDismiss = (item: NotificationInboxItemDTO, title: string) => Alert.alert("Remove this update?", title, [
    { text: "Cancel", style: "cancel" },
    { text: "Remove", style: "destructive", onPress: () => void runAction(item.itemId, () => dismiss({ itemId: item.itemId as never })) },
  ]);

  return (
    <BloomScreen palette={palette}>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to Today" onPress={() => router.canGoBack() ? router.back() : router.push("/(app)")} hitSlop={10} style={styles.back}>
          <Ionicons name="chevron-back" size={20} color={palette.accent} />
          <Text style={[styles.backText, { color: palette.accent }]}>Today</Text>
        </Pressable>
        {unreadItems.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel="Mark all as read" disabled={busyItem !== null} onPress={markAll} hitSlop={10}>
          <Text style={[styles.backText, { color: palette.accent, opacity: busyItem ? 0.5 : 1 }]}>Mark all read</Text>
        </Pressable> : null}
      </View>
      <Title palette={palette} text="Inbox" />
      {available === undefined || (available && items.status === "LoadingFirstPage") ? <ActivityIndicator accessibilityLabel="Loading notifications" /> : null}
      {available === false ? <Text accessibilityRole="alert" style={[styles.note, { color: palette.muted }]}>Your inbox isn’t available for this account right now.</Text> : null}
      {actionFailed ? <Text accessibilityRole="alert" style={[styles.note, { color: palette.accentInk }]}>Couldn’t update that. Try again.</Text> : null}
      {available === true && items.status !== "LoadingFirstPage" && visibleItems.length === 0 ? <Card palette={palette} style={styles.empty}>
        <Ionicons name="checkmark-circle-outline" size={26} color={palette.online} />
        <Text style={[styles.note, { color: palette.foreground }]}>You’re all caught up.</Text>
      </Card> : null}
      {visibleItems.length > 0 ? <Card palette={palette} padded={false} style={styles.list}>
        {visibleItems.map((raw, index) => {
          const item = raw as NotificationInboxItemDTO;
          const presentation = getInboxPresentation(item);
          if (!presentation) return null;
          const unread = isInboxItemUnread(item);
          const look = ICONS[item.eventType] ?? { icon: "notifications-outline" as const, tone: "luteal" as const };
          const color = palette.phase[look.tone];
          return <Pressable key={item.itemId} accessibilityRole="button" accessibilityLabel={`${unread ? "Unread. " : ""}${presentation.title}. ${presentation.body}`}
            accessibilityHint="Opens it. Long press to remove." onPress={() => open(item, presentation.destination)} onLongPress={() => confirmDismiss(item, presentation.title)}
            style={({ pressed }) => [styles.row, index < visibleItems.length - 1 ? { borderBottomWidth: 1, borderBottomColor: palette.rule } : null, { opacity: pressed || busyItem === item.itemId ? 0.6 : 1 }]}>
            <IconTile palette={palette} name={look.icon} color={color} background={withAlpha(color, 0.14)} size={38} />
            <View style={styles.flex}>
              <Text style={[styles.title, { color: palette.foreground, fontFamily: unread ? bloomFonts.semibold : bloomFonts.medium }]}>{presentation.title}</Text>
              <Text style={[styles.body, { color: palette.muted }]}>{presentation.body}</Text>
              <Text style={[styles.when, { color: palette.faint }]}>{relativeTime(item.createdAt)}</Text>
            </View>
            {unread ? <View style={[styles.unread, { backgroundColor: palette.accent }]} /> : null}
          </Pressable>;
        })}
      </Card> : null}
      {available === true && items.status === "CanLoadMore" ? <PillButton palette={palette} kind="ghost" label="Load more" accessibilityLabel="Load more notifications" onPress={() => items.loadMore(20)} grow={false} /> : null}
      {available === true && items.status === "LoadingMore" ? <ActivityIndicator accessibilityLabel="Loading more notifications" /> : null}
      <Text style={[styles.footnote, { color: palette.faint }]}>Long press an update to remove it. Push is set up in You.</Text>
    </BloomScreen>
  );
}

const ICONS: Partial<Record<NotificationInboxItemDTO["eventType"], { icon: React.ComponentProps<typeof Ionicons>["name"]; tone: "menstruation" | "follicular" | "ovulation" | "luteal" }>> = {
  "partner_message.v1": { icon: "chatbubble-outline", tone: "luteal" },
  "partner_nudge.v1": { icon: "heart-outline", tone: "menstruation" },
  "partner_linked.v1": { icon: "link-outline", tone: "follicular" },
  "partner_chat_cleared.v1": { icon: "chatbubbles-outline", tone: "ovulation" },
  "connected_since_updated.v1": { icon: "calendar-outline", tone: "follicular" },
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 40, marginTop: 4 },
  back: { flexDirection: "row", alignItems: "center", gap: 1 },
  backText: { fontFamily: bloomFonts.semibold, fontSize: 15, lineHeight: 20 },
  note: { fontFamily: bloomFonts.medium, fontSize: 14, lineHeight: 20 },
  empty: { flexDirection: "row", alignItems: "center", gap: 10 },
  list: { paddingHorizontal: 14, paddingVertical: 2 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 13, alignItems: "flex-start" },
  title: { fontSize: 15, lineHeight: 20 },
  body: { fontFamily: bloomFonts.regular, fontSize: 13.5, lineHeight: 19, marginTop: 1 },
  when: { fontFamily: bloomFonts.regular, fontSize: 12.5, lineHeight: 17, marginTop: 3 },
  unread: { width: 9, height: 9, borderRadius: 5, marginTop: 6 },
  footnote: { fontFamily: bloomFonts.regular, fontSize: 12.5, lineHeight: 17, textAlign: "center" },
});
