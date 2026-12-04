import React, { useEffect, useState } from "react";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { Pressable, StyleSheet, View } from "react-native";
import { BloomText as Text } from "../../components/BloomText";
import { api } from "../../convex/api";
import type { MobilePalette } from "../../theme/tokens";
import { bloomFonts } from "../../theme/typography";
import { Card, CardTitle } from "../../ui/bloom";
import { showToast } from "../../components/Toast";
import { isValidTimeZone, localDate } from "../logging/logging";
import type { PainTag } from "../cycle/CycleDashboardModel";

export const FEELINGS = [
  { label: "Clear", score: 0 },
  { label: "Tender", score: 3 },
  { label: "Heavy", score: 6 },
  { label: "Rough", score: 8 },
] as const;

export function feelingForScore(score: number | null | undefined): (typeof FEELINGS)[number]["label"] | null {
  if (typeof score !== "number") return null;
  if (score <= 1) return "Clear";
  if (score <= 4) return "Tender";
  if (score <= 7) return "Heavy";
  return "Rough";
}

type PainRow = { date: string; painScore: number; tags?: readonly PainTag[]; note?: string };

/**
 * "How does today feel?" on Today. One tap saves today's check-in and keeps
 * any tags or note already saved from the full check-in sheet.
 */
export function FeelCard({ palette, accent }: { palette: MobilePalette; accent?: string }): React.JSX.Element | null {
  const online = useConvexConnectionState().isWebSocketConnected;
  const account = useQuery(api.queries.users.getMe, online ? {} : "skip");
  const timeZone = account?.timeZone;
  const today = isValidTimeZone(timeZone) ? localDate(new Date(), timeZone) : null;
  const rows = useQuery(api.queries.history.getPainHistory, online && today ? { startDate: today, endDate: today } : "skip") as readonly PainRow[] | undefined;
  const save = useMutation(api.mutations.painLog.createOrUpdatePainLog);
  const record = rows?.find((row) => row.date === today) ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [, setRolledOver] = useState(0);
  useEffect(() => { setPicked(feelingForScore(record?.painScore)); }, [record?.painScore]);

  if (!today || !isValidTimeZone(timeZone)) return null;
  // Saving merges today's tags and note, so wait until today's record has loaded.
  const ready = online && rows !== undefined;

  const choose = async (feeling: (typeof FEELINGS)[number]) => {
    if (!ready || state === "saving") return;
    const previous = picked;
    setPicked(feeling.label);
    setState("saving");
    try {
      const date = localDate(new Date(), timeZone);
      if (date !== today) {
        // Midnight passed while Today was open: re-render for the new day and
        // wait for its history, so saving never overwrites that day's tags or note.
        setPicked(previous);
        setState("idle");
        setRolledOver((n) => n + 1);
        return;
      }
      await save({
        date,
        timeZone,
        painScore: feeling.score,
        tags: date === record?.date ? [...(record.tags ?? [])] : [],
        ...(date === record?.date && record.note ? { note: record.note } : {}),
      });
      setState("saved");
      showToast(`Check-in saved · ${feeling.label}`);
    } catch {
      setPicked(previous);
      setState("error");
    }
  };

  return <Card palette={palette}>
    <View style={styles.head}>
      <CardTitle palette={palette}>How does today feel?</CardTitle>
      {state === "saved" ? <Text accessibilityLiveRegion="polite" style={[styles.status, { color: palette.online }]}>Saved</Text> : null}
    </View>
    <View style={styles.grid} accessibilityRole="radiogroup">
      {FEELINGS.map((feeling) => {
        const on = picked === feeling.label;
        return <Pressable key={feeling.label} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: !ready }} accessibilityLabel={`Today feels ${feeling.label.toLowerCase()}`}
          disabled={!ready} onPress={() => void choose(feeling)}
          style={({ pressed }) => [styles.option, {
            borderColor: on ? accent ?? palette.foreground : palette.rule,
            borderWidth: on ? 1.5 : 1,
            backgroundColor: on ? palette.surface : "transparent",
            transform: [{ scale: pressed ? 0.95 : 1 }],
          }]}>
          <Text style={[styles.optionText, { color: palette.foreground }]}>{feeling.label}</Text>
        </Pressable>;
      })}
    </View>
    {state === "error" ? <Text accessibilityRole="alert" style={[styles.status, styles.error, { color: palette.accentInk }]}>Couldn’t save. Check your connection and try again.</Text> : null}
    {!online ? <Text style={[styles.status, styles.error, { color: palette.muted }]}>Offline. Check-ins save when you reconnect.</Text> : null}
  </Card>;
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  grid: { flexDirection: "row", gap: 7, marginTop: 12 },
  option: { flex: 1, minHeight: 54, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  optionText: { fontFamily: bloomFonts.semibold, fontSize: 13.5, lineHeight: 18 },
  status: { fontFamily: bloomFonts.medium, fontSize: 12.5, lineHeight: 17 },
  error: { marginTop: 8 },
});
