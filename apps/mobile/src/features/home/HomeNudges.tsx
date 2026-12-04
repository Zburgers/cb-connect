import React, { useContext, useState } from "react";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { Pressable, StyleSheet, View } from "react-native";
import { api } from "../../convex/api";
import { AccessContext } from "../../navigation/accessContext";
import { mobileColors, type MobilePalette } from "../../theme/tokens";
import { BloomText as Text } from "../../components/BloomText";
import { bloomFonts } from "../../theme/typography";
import { Card, CardBody, CardTitle, Chip, PillButton } from "../../ui/bloom";
import { canSendNudge, NUDGE_OPTIONS } from "./HomeModel";
import { showToast } from "../../components/Toast";

/** Short labels for the care grid, keyed by the server's allowed nudge emoji. */
export const NUDGE_LABELS: Record<(typeof NUDGE_OPTIONS)[number]["emoji"], string> = {
  "💗": "Thinking of you",
  "🤗": "Hug",
  "☕": "Tea?",
  "🌙": "Rest well",
  "✨": "All yours",
  "🫶": "I’m here",
};

/** How a received nudge reads as a sentence after the sender's name. */
export const NUDGE_PHRASES: Record<string, string> = {
  "💗": "is thinking of you",
  "🤗": "sent you a hug",
  "☕": "offered you tea",
  "🌙": "wishes you a restful night",
  "✨": "says you have their attention",
  "🫶": "is here with you",
};

export function relativeTime(at: number, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - at) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "Your partner";
}

/**
 * The latest unseen nudge on Today, with one-tap replies. Replying (or
 * dismissing) marks it seen so it does not come back.
 */
export function NudgeReceivedCard({ palette }: { palette: MobilePalette }): React.JSX.Element | null {
  const access = useContext(AccessContext);
  const linked = access === "primary" || access === "partner";
  const online = useConvexConnectionState().isWebSocketConnected;
  const latest = useQuery(api.queries.nudges.latestReceived, linked ? {} : "skip");
  const send = useMutation(api.mutations.nudges.send);
  const markSeen = useMutation(api.mutations.nudges.markSeen);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repliedTo, setRepliedTo] = useState<string | null>(null);
  if (!linked || !latest) return null;
  const sender = firstName(latest.senderName);
  const reply = async (emoji: string | null) => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      // If the reply went out but marking it seen failed, a retry only marks it seen.
      if (emoji && repliedTo !== latest._id) { await send({ emoji }); setRepliedTo(latest._id); }
      await markSeen({ nudgeId: latest._id });
      if (emoji) showToast(`Sent · ${NUDGE_LABELS[emoji as keyof typeof NUDGE_LABELS] ?? "care"}`);
    } catch {
      setError("That didn’t go through. Try again.");
    } finally { setBusy(false); }
  };
  return <Card palette={palette} accessibilityLabel={`${sender} sent you ${latest.message}`}>
    <View style={styles.head}>
      <Text style={styles.emoji}>{latest.emoji}</Text>
      <View style={styles.flex}>
        <CardTitle palette={palette}>{sender} {NUDGE_PHRASES[latest.emoji] ?? "sent you a nudge"}</CardTitle>
        <CardBody palette={palette} style={styles.tight}>{relativeTime(latest.createdAt)}</CardBody>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={10} disabled={busy} onPress={() => void reply(null)} style={styles.dismiss}>
        <Text style={[styles.dismissText, { color: palette.faint }]}>×</Text>
      </Pressable>
    </View>
    <View style={styles.chips}>
      <Chip palette={palette} label="Hug back" disabled={busy || !online} onPress={() => void reply("🤗")} />
      <Chip palette={palette} label="Thinking of you" disabled={busy || !online} onPress={() => void reply("💗")} />
    </View>
    {error ? <Text accessibilityRole="alert" style={[styles.error, { color: palette.accentInk }]}>{error}</Text> : null}
  </Card>;
}

/** "Send some care": the dock sheet's grid of gentle nudges. */
export function HomeNudges({ dark, onSent }: { dark: boolean; onSent?: () => void }): React.JSX.Element | null {
  const access = useContext(AccessContext);
  const online = useConvexConnectionState().isWebSocketConnected;
  const palette = dark ? mobileColors.dark : mobileColors.light;
  const send = useMutation(api.mutations.nudges.send);
  const [picked, setPicked] = useState<string>(NUDGE_OPTIONS[1].emoji);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const canSend = canSendNudge(access, online);
  if (access !== "primary" && access !== "partner") return null;

  const submit = async () => {
    if (!canSend || state === "sending") return;
    setState("sending");
    try { await send({ emoji: picked }); setState("sent"); showToast(`Sent · ${NUDGE_LABELS[picked as keyof typeof NUDGE_LABELS] ?? "care"}`); onSent?.(); } catch { setState("error"); }
  };

  return <View>
    <View style={styles.grid}>
      {NUDGE_OPTIONS.map(({ emoji, message }) => {
        const on = picked === emoji;
        return <Pressable key={emoji} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={message} onPress={() => { setPicked(emoji); setState("idle"); }}
          style={({ pressed }) => [styles.care, { backgroundColor: palette.card, borderColor: on ? palette.accent : palette.rule, borderWidth: on ? 1.5 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
          <Text style={styles.careEmoji}>{emoji}</Text>
          <Text style={[styles.careLabel, { color: palette.foreground }]}>{NUDGE_LABELS[emoji]}</Text>
        </Pressable>;
      })}
    </View>
    <PillButton palette={palette} label={state === "sending" ? "Sending…" : state === "sent" ? "Sent" : "Send"} disabled={!canSend || state === "sending"} onPress={() => void submit()} style={styles.go} grow={false} />
    {state === "error" ? <Text accessibilityRole="alert" style={[styles.error, { color: palette.accentInk }]}>Not sent. Check your connection and try again.</Text> : null}
    {!online ? <Text style={[styles.error, { color: palette.muted }]}>Offline. Care sends when you reconnect.</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  emoji: { fontSize: 26, lineHeight: 34 },
  tight: { marginTop: 1 },
  dismiss: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  dismissText: { fontSize: 22, lineHeight: 24 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 12 },
  error: { fontFamily: bloomFonts.medium, fontSize: 12.5, lineHeight: 17, marginTop: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  care: { width: "31.5%", flexGrow: 1, height: 78, borderRadius: 18, alignItems: "center", justifyContent: "center", gap: 6 },
  careEmoji: { fontSize: 25, lineHeight: 32 },
  careLabel: { fontFamily: bloomFonts.semibold, fontSize: 12.5, lineHeight: 17 },
  go: { marginTop: 16, minHeight: 50, borderRadius: 25 },
});
