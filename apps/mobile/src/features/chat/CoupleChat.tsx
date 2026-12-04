import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePaginatedQuery, useMutation, useConvexConnectionState } from "convex/react";
import { Alert, Keyboard, LayoutAnimation, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { api } from "../../convex/api";
import { mobileColors, type PhaseKey } from "../../theme/tokens";
import { ReactionBadges, ReactionPicker, REACTIONS, type ReactionAnchor } from "./ReactionPicker";
import { bloomFonts } from "../../theme/typography";
import { BloomText as Text } from "../../components/BloomText";
import { DOCK_CLEARANCE } from "../../components/bloomDockModel";
import { useMaterialPreferences } from "../../theme/useMaterialPreferences";
import { Chip, GlassPanel } from "../../ui/bloom";
import { DEV_ACTION } from "../../dev/devNav";
import { NUDGE_OPTIONS } from "../home/HomeModel";
import { NUDGE_LABELS } from "../home/HomeNudges";
import { latestUnreadPartnerMessage, orderMessagesForDisplay } from "../partner/partnerAccess";

export function CoupleChat({ dark = false, relationshipGeneration, phase = null, partnerName = "your partner" }: { dark?: boolean; relationshipGeneration: string; phase?: PhaseKey | null; partnerName?: string }): React.JSX.Element {
  const palette = dark ? mobileColors.dark : mobileColors.light;
  const reactionTint = phase ? palette.phase[phase] : palette.accent;
  const [picker, setPicker] = useState<{ id: string; anchor: ReactionAnchor; mine: string[] } | null>(null);
  const connection = useConvexConnectionState();
  const connected = connection.isWebSocketConnected;
  const { results, status, loadMore } = usePaginatedQuery(
    api.queries.messages.listPageForMobile,
    { relationshipGeneration },
    { initialNumItems: 30 },
  );
  const sendMessage = useMutation(api.mutations.messages.send);
  const reactToMessage = useMutation(api.mutations.messages.react);
  const clearThread = useMutation(api.mutations.messages.clear);
  const sendNudgeMutation = useMutation(api.mutations.nudges.send);
  const { reduceTransparency } = useMaterialPreferences();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const keyboardVisible = keyboardHeight > 0;
  const [nudging, setNudging] = useState<string | null>(null);
  const [nudged, setNudged] = useState<string | null>(null);
  useEffect(() => {
    // iOS: follow the keyboard's height and timing. Android resizes the window itself.
    const animate = (duration?: number) => LayoutAnimation.configureNext(LayoutAnimation.create(duration && duration > 0 ? duration : 250, LayoutAnimation.Types.keyboard, LayoutAnimation.Properties.opacity));
    const subs = Platform.OS === "ios" ? [
      Keyboard.addListener("keyboardWillShow", (event) => { animate(event.duration); setKeyboardHeight(event.endCoordinates.height); }),
      Keyboard.addListener("keyboardWillHide", (event) => { animate(event.duration); setKeyboardHeight(0); }),
    ] : [
      Keyboard.addListener("keyboardDidShow", () => setKeyboardHeight(1)),
      Keyboard.addListener("keyboardDidHide", () => setKeyboardHeight(0)),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, []);
  const markDelivered = useMutation(api.mutations.messages.markDelivered);
  const markReadThrough = useMutation(api.mutations.messages.markReadThrough);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [isAtBottom, setIsAtBottom] = useState(false);
  const connectedRef = useRef(connected);
  connectedRef.current = connected;
  const isAtBottomRef = useRef(false);
  const scrollRef = useRef<ScrollView | null>(null);
  const contentHeight = useRef(0);
  const viewportHeight = useRef(0);
  const hasMeasuredContent = useRef(false);
  const didScrollToLatest = useRef(false);
  const latestMessageId = results[0]?._id;
  const unread = latestUnreadPartnerMessage(results, isAtBottom);
  const messages = orderMessagesForDisplay(results);

  function updateAtBottom(value: boolean) {
    isAtBottomRef.current = value;
    setIsAtBottom(value);
  }

  const previousLatestMessageId = useRef<string | undefined>(latestMessageId);
  useLayoutEffect(() => {
    if (latestMessageId === previousLatestMessageId.current) return;
    previousLatestMessageId.current = latestMessageId;
    if (!isAtBottomRef.current) return;
    updateAtBottom(false);
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, [latestMessageId]);

  useFocusEffect(useCallback(() => {
    if (!unread || !isAtBottomRef.current) return;
    void markDelivered({ messageId: unread._id })
      .then(() => markReadThrough({ messageId: unread._id }))
      .catch(() => undefined);
  }, [isAtBottom, markDelivered, markReadThrough, unread?._id]));

  async function handleSend() {
    if (!connected) {
      setError("Reconnect to send. Messages are not queued offline.");
      return;
    }
    const body = draft.trim();
    if (!body || sending) return;
    setError(null);
    setSending(true);
    try {
      await sendMessage({ body });
      setDraft("");
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    } catch {
      setError("Message not sent. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  async function sendNudge(emoji: string) {
    if (!connected || nudging) return;
    setNudging(emoji); setError(null);
    try { await sendNudgeMutation({ emoji }); setNudged(emoji); setTimeout(() => setNudged((current) => current === emoji ? null : current), 1800); }
    catch { setError("Nudge not sent. Try again."); }
    finally { setNudging(null); }
  }

  function insertEmoji(emoji: string) {
    const { start, end } = selection;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    if (next.length > 500) return;
    setDraft(next);
    setSelection({ start: start + emoji.length, end: start + emoji.length });
  }

  function confirmClearThread() {
    if (!connected || clearing) return;
    Alert.alert("Clear this chat?", "This clears the conversation for both of you. It cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear chat",
        style: "destructive",
        onPress: () => {
          if (!connectedRef.current) {
            setError("Reconnect before clearing chat.");
            return;
          }
          setError(null);
          setClearing(true);
          void clearThread({ relationshipGeneration })
            .catch(() => setError("Chat not cleared. Refresh and try again."))
            .finally(() => setClearing(false));
        },
      },
    ]);
  }

  const lastMine = messages.filter((message) => message.isMine).at(-1)?._id;
  const composerBottom = keyboardVisible ? (Platform.OS === "ios" ? keyboardHeight + 8 : 8) : DOCK_CLEARANCE - 22;

  return (
    <View style={styles.fill}>
    <View style={styles.container}>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.nudgeScroll} contentContainerStyle={styles.nudges}>
        {NUDGE_OPTIONS.map(({ emoji, message }) => (
          <Chip key={emoji} palette={palette} label={`${emoji} ${NUDGE_LABELS[emoji]}`} accessibilityLabel={`Send nudge: ${message}`} disabled={!connected || nudging !== null}
            selected={nudged === emoji} onPress={() => void sendNudge(emoji)} />
        ))}
      </ScrollView>
      <ScrollView
        ref={scrollRef}
        accessibilityLabel="Couple chat messages"
        style={styles.messages}
        contentContainerStyle={[styles.messageList, { paddingBottom: composerBottom + 70 }]}
        keyboardDismissMode="interactive"
        onLayout={({ nativeEvent }) => {
          viewportHeight.current = nativeEvent.layout.height;
          if (hasMeasuredContent.current && contentHeight.current <= viewportHeight.current + 2) {
            updateAtBottom(true);
          }
        }}
        onContentSizeChange={(_, height) => {
          const grew = height > contentHeight.current;
          contentHeight.current = height;
          hasMeasuredContent.current = true;
          if (!didScrollToLatest.current && status !== "LoadingFirstPage") {
            didScrollToLatest.current = true;
            requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: false }));
          } else if (didScrollToLatest.current && grew) {
            updateAtBottom(false);
          }
          if (didScrollToLatest.current && status !== "LoadingFirstPage" && height <= viewportHeight.current + 2) {
            updateAtBottom(true);
          }
        }}
        onScroll={({ nativeEvent }) => {
          const remaining = nativeEvent.contentSize.height -
            nativeEvent.layoutMeasurement.height - nativeEvent.contentOffset.y;
          updateAtBottom(remaining <= 2);
        }}
        scrollEventThrottle={16}
      >
        {status === "CanLoadMore" ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Load older messages" onPress={() => loadMore(40)} style={styles.older}>
            <Text style={[styles.daySep, { color: palette.accent }]}>Load older messages</Text>
          </Pressable>
        ) : status === "LoadingMore" ? (
          <Text accessibilityRole="progressbar" accessibilityLiveRegion="polite" style={[styles.daySep, { color: palette.faint }]}>Loading older messages…</Text>
        ) : null}
        {messages.map((message, index) => {
          const day = dayLabel(message.createdAt);
          const previous = index > 0 ? dayLabel(messages[index - 1]!.createdAt) : null;
          return <View key={message._id}>
            {day !== previous ? <Text style={[styles.daySep, { color: palette.faint }]}>{day}</Text> : null}
            <MessageBubble
              message={message}
              palette={palette}
              reactionTint={reactionTint}
              showStatus={message._id === lastMine}
              onReact={(emoji) => void reactToMessage({ messageId: message._id, emoji }).catch(() => {
                setError("Reaction not saved. Try again.");
              })}
              onOpenReactions={(anchor) => setPicker({ id: message._id, anchor, mine: message.reactions.filter((entry) => entry.isMine).map((entry) => entry.emoji) })}
            />
          </View>;
        })}
        {messages.length === 0 && status !== "LoadingFirstPage" ? (
          <Text style={[styles.empty, { color: palette.muted }]}>Start a private conversation. Messages stay between the two of you.</Text>
        ) : null}
        {messages.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel={clearing ? "Clearing chat" : "Clear chat"} accessibilityState={{ disabled: !connected || clearing }}
          disabled={!connected || clearing} onPress={confirmClearThread} style={styles.older}>
          <Text style={[styles.clearText, { color: palette.faint }]}>{clearing ? "Clearing…" : "Clear chat for both of us"}</Text>
        </Pressable> : null}
      </ScrollView>

      <View style={[styles.composerWrap, { bottom: composerBottom }]}>
        {error ? <Text accessibilityRole="alert" style={[styles.error, { color: palette.accentInk, backgroundColor: palette.card }]}>{error}</Text> : null}
        {!connected ? <Text style={[styles.error, { color: palette.muted, backgroundColor: palette.card }]}>Reconnect before sending. Messages are not queued offline.</Text> : null}
        {showEmojiPicker ? (
          <View accessibilityLabel="Emoji input" style={[styles.emojiPicker, { backgroundColor: palette.sheet, borderColor: palette.rule }]}>
            {REACTIONS.map((emoji) => (
              <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`Insert ${emoji}`} onPress={() => insertEmoji(emoji)} style={styles.reactionButton}>
                <Text style={styles.emojiGlyph}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <GlassPanel dark={dark} palette={palette} radius={26} reduceTransparency={reduceTransparency} style={styles.composer}>
          <Pressable accessibilityRole="button" accessibilityLabel={showEmojiPicker ? "Hide emoji picker" : "Add emoji"} accessibilityState={{ expanded: showEmojiPicker }}
            onPress={() => setShowEmojiPicker((visible) => !visible)} style={styles.emojiToggle}>
            <Ionicons name={showEmojiPicker ? "close" : "happy-outline"} size={22} color={palette.muted} />
          </Pressable>
          <TextInput
            autoFocus={__DEV__ && DEV_ACTION === "focus-composer"}
            accessibilityLabel="Write a private message"
            maxLength={500}
            multiline
            onChangeText={setDraft}
            onSelectionChange={({ nativeEvent }) => setSelection(nativeEvent.selection)}
            placeholder={`Message ${partnerName}`}
            placeholderTextColor={palette.faint}
            selection={selection}
            style={[styles.input, { color: palette.foreground }]}
            value={draft}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={sending ? "Sending message" : "Send message"}
            accessibilityState={{ disabled: !connected || !draft.trim() || sending }}
            disabled={!connected || !draft.trim() || sending}
            onPress={() => void handleSend()}
            hitSlop={8}
            style={({ pressed }) => [styles.send, { opacity: connected && draft.trim() && !sending ? 1 : 0.35, transform: [{ scale: pressed ? 0.88 : 1 }] }]}
          >
            <Ionicons name={draft.trim() ? "paper-plane" : "paper-plane-outline"} size={22} color={palette.accent} />
          </Pressable>
        </GlassPanel>
      </View>
    </View>
    <ReactionPicker anchor={picker?.anchor ?? null} palette={palette} dark={dark} mine={picker?.mine ?? []} onClose={() => setPicker(null)}
      onPick={(emoji) => {
        const target = picker;
        setPicker(null);
        if (target) void reactToMessage({ messageId: target.id as never, emoji }).catch(() => setError("Reaction not saved. Try again."));
      }} />
    </View>
  );
}

function dayLabel(at: number | undefined): string {
  if (typeof at !== "number") return "";
  const date = new Date(at);
  const today = new Date();
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((start(today) - start(date)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function timeLabel(at: number): string {
  return new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

type ChatMessage = {
  _id: string;
  body: string;
  createdAt: number;
  isMine: boolean;
  senderName: string;
  readAt?: number | null;
  deliveredAt?: number | null;
  reactions: readonly { emoji: string; count: number; isMine: boolean }[];
};

/** One bubble. Long-press (or the accessibility action) opens the glass reaction picker above it. */
function MessageBubble({ message, palette, reactionTint, onReact, onOpenReactions, showStatus }: {
  showStatus: boolean;
  message: ChatMessage;
  palette: typeof mobileColors.light | typeof mobileColors.dark;
  reactionTint: string;
  onReact: (emoji: string) => void;
  onOpenReactions: (anchor: ReactionAnchor) => void;
}) {
  const ref = useRef<View | null>(null);
  const open = () => ref.current?.measureInWindow((x, y, width, height) => onOpenReactions({ x, y, width, height, isMine: message.isMine }));
  const status = message.readAt ? "Read" : message.deliveredAt ? "Delivered" : "Sent";
  return <View style={[styles.bubbleRow, { alignItems: message.isMine ? "flex-end" : "flex-start", marginBottom: message.reactions.length ? 14 : 0 }]}>
    <Pressable
      ref={ref}
      collapsable={false}
      delayLongPress={260}
      onLongPress={open}
      accessibilityRole="text"
      accessibilityLabel={`${message.isMine ? "You" : message.senderName}: ${message.body}. ${status}.`}
      accessibilityHint="Long press to react"
      accessibilityActions={[{ name: "react", label: "Add a reaction" }]}
      onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === "react") open(); }}
      style={({ pressed }) => [styles.message, {
        backgroundColor: message.isMine ? palette.bubbleMine : palette.card,
        borderColor: message.isMine ? palette.bubbleMine : palette.rule,
        borderBottomRightRadius: message.isMine ? 6 : 20,
        borderBottomLeftRadius: message.isMine ? 20 : 6,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      }]}
    >
      <Text allowFontScaling style={[styles.body, { color: message.isMine ? palette.onBubbleMine : palette.foreground }]}>{message.body}</Text>
      <ReactionBadges reactions={message.reactions} tint={reactionTint} palette={palette} isMine={message.isMine} onPress={onReact} />
    </Pressable>
    {message.isMine && showStatus ? <Text allowFontScaling style={[styles.status, { color: palette.faint }]}>{status === "Read" && message.readAt ? `Read ${timeLabel(message.readAt)}` : status}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  container: { flex: 1, minHeight: 0 },
  nudgeScroll: { flexGrow: 0, flexShrink: 0, marginTop: 10 },
  nudges: { flexDirection: "row", gap: 7, paddingHorizontal: 18 },
  messages: { flex: 1, minHeight: 96 },
  messageList: { gap: 6, paddingHorizontal: 18, paddingTop: 12 },
  daySep: { alignSelf: "center", fontFamily: bloomFonts.semibold, fontSize: 11.5, lineHeight: 16, marginVertical: 8 },
  older: { alignSelf: "center", paddingVertical: 8, paddingHorizontal: 12 },
  clearText: { fontFamily: bloomFonts.medium, fontSize: 12, lineHeight: 16, marginTop: 10 },
  empty: { fontFamily: bloomFonts.regular, fontSize: 14, lineHeight: 20, textAlign: "center", marginTop: 40, paddingHorizontal: 24 },
  bubbleRow: { width: "100%" },
  message: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1, maxWidth: "80%", minHeight: 38, justifyContent: "center" },
  body: { fontFamily: bloomFonts.regular, fontSize: 15, lineHeight: 21 },
  status: { fontFamily: bloomFonts.regular, fontSize: 11.5, lineHeight: 15, marginTop: 3, marginRight: 6 },
  reactions: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  composerWrap: { position: "absolute", left: 14, right: 14, gap: 8 },
  composer: { flexDirection: "row", alignItems: "flex-end", minHeight: 52, paddingLeft: 4, paddingRight: 4, paddingVertical: 6 },
  input: { flex: 1, minHeight: 40, maxHeight: 140, paddingHorizontal: 6, paddingTop: 10, paddingBottom: 10, fontFamily: bloomFonts.regular, fontSize: 15.5 },
  emojiToggle: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  send: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  emojiPicker: { flexDirection: "row", justifyContent: "space-around", flexWrap: "wrap", borderRadius: 22, borderWidth: 1, paddingVertical: 4 },
  reactionButton: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
  emojiGlyph: { fontSize: 22, lineHeight: 30 },
  error: { alignSelf: "center", fontFamily: bloomFonts.medium, fontSize: 12.5, lineHeight: 17, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, overflow: "hidden" },
});
