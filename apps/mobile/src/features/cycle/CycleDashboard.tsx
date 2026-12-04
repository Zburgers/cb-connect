import React, { useContext, useEffect, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQuery } from "convex/react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  useColorScheme,
  View,
} from "react-native";
import { BloomScreen } from "../../components/BloomScreen";
import { BloomText as Text } from "../../components/BloomText";
import { api } from "../../convex/api";
import { AccessContext } from "../../navigation/accessContext";
import { mobileColors, moodPalettes, type MobilePalette } from "../../theme/tokens";
import { bloomFonts } from "../../theme/typography";
import { Card, CardBody, CardTitle, Eyebrow, NotePill, Title } from "../../ui/bloom";
import { FeelCard } from "../home/FeelCard";
import { UpdatesPrompt } from "../notifications/UpdatesPrompt";
import { getHomeSupportPresentation } from "../home/HomeModel";
import { NudgeReceivedCard } from "../home/HomeNudges";
import { partnerDisplayName, TodayHeader } from "../home/TodayHeader";
import { CycleRing } from "./CycleRing";
import { PeriodCard } from "./PeriodCard";
import { getCycleStats, isDateOnly, type HistoryPeriod } from "./cycleVisualModel";
import { loggingApi } from "../logging/loggingApi";
import { PHASE_TIPS, periodTimingFromDashboard, predictionNote, ringFromDashboard, ringPeriodLength, todayEyebrow, todayTitleParts, type TodayRing } from "./todayModel";
import {
  getCycleDashboardPresentation,
  nextCalendarDate,
  shouldEnsureCyclePredictionSnapshot,
  type CycleCard,
  type CycleDashboardData,
  type CycleDashboardPresentation,
} from "./CycleDashboardModel";

export function CycleDashboard(): React.JSX.Element {
  const account = useQuery(api.queries.users.getMe, {});
  const [rollover, setRollover] = useState<{ userId: string; date: string } | null>(null);
  const todayDate = account && rollover?.userId === account._id ? rollover.date : undefined;
  const data = useQuery(
    api.queries.dashboard.getDashboardData,
    todayDate ? { todayDate } : {},
  );
  const capabilities = useQuery(api.queries.capabilities.getCapabilities, {});
  const ensurePredictionSnapshot = useMutation(
    api.mutations.predictionSnapshots.ensureForViewer,
  );
  const model = getCycleDashboardPresentation(data, capabilities);
  const palette =
    useColorScheme() === "dark" ? mobileColors.dark : mobileColors.light;

  useEffect(() => {
    if (
      rollover &&
      account?._id === rollover.userId &&
      data?.calendarDate === rollover.date
    ) {
      // The date argument forces one fresh subscription at rollover. Return to
      // server-derived date context so account timezone changes stay current.
      setRollover(null);
    }
  }, [account?._id, data?.calendarDate, rollover]);

  useEffect(() => {
    if (!account?._id || !data?.calendarDate || !data.nextCalendarDayAt) return;
    const advanceDateIfNeeded = () => {
      if (Date.now() < data.nextCalendarDayAt!) return;
      setRollover({ userId: account._id, date: nextCalendarDate(data.calendarDate!) });
    };
    const timeout = setTimeout(
      advanceDateIfNeeded,
      Math.max(0, data.nextCalendarDayAt - Date.now() + 25),
    );
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") advanceDateIfNeeded();
    });
    return () => {
      clearTimeout(timeout);
      subscription.remove();
    };
  }, [account?._id, data?.calendarDate, data?.nextCalendarDayAt]);

  useEffect(() => {
    if (shouldEnsureCyclePredictionSnapshot(data, capabilities)) {
      ensurePredictionSnapshot().catch(() => {});
    }
  }, [capabilities, data, ensurePredictionSnapshot]);

  if (!model) {
    return (
      <View
        style={styles.loading}
        accessibilityRole="progressbar"
        accessibilityLabel="Loading cycle information"
        accessibilityLiveRegion="polite"
      >
        <ActivityIndicator color={palette.foreground} />
        <Text allowFontScaling style={{ color: palette.muted }}>
          Loading cycle information…
        </Text>
      </View>
    );
  }

  return <CycleDashboardView model={model} data={data!} palette={palette} />;
}

export function CycleDashboardView({ model, data, palette }: {
  model: CycleDashboardPresentation;
  data: CycleDashboardData;
  palette: MobilePalette;
}): React.JSX.Element {
  const access = useContext(AccessContext);
  const linked = access === "primary" || access === "partner";
  const partner = model.role === "partner";
  const couple = useQuery(api.queries.couples.getCoupleStatus, linked ? {} : "skip");
  const ring = ringFromDashboard(data);
  const partnerName = partner ? partnerDisplayName(couple?.partner) ?? "Your partner" : null;
  const title = todayTitleParts(ring, model.role, partnerName);
  const note = predictionNote(data);
  const periods = useQuery(loggingApi.history.getPeriodHistory, linked || !partner ? {} : "skip") as readonly HistoryPeriod[] | undefined;
  const settings = useQuery(api.queries.history.getCycleSettings, partner ? "skip" : {});
  const periodLength = ringPeriodLength({ ring, today: data.calendarDate, periods, averageLength: periods ? getCycleStats(periods).periodLength : null, settingsLength: settings?.periodLength });
  const support = getHomeSupportPresentation(data);
  return <BloomScreen palette={palette}>
    <TodayHeader palette={palette} />
    <View style={styles.heading}>
      <Eyebrow palette={palette}>{todayEyebrow(data.calendarDate, null)}</Eyebrow>
      <Title palette={palette} text={title.text} italic={title.italic} after={title.after} italicColor={ring ? palette.phaseInk[ring.phase] : undefined} />
    </View>
    {!partner && isDateOnly(data.calendarDate) ? <PeriodCard palette={palette} today={data.calendarDate} {...periodTimingFromDashboard(data)} /> : null}
    {linked ? <UpdatesPrompt palette={palette} role={model.role} partnerName={partner ? partnerName ?? "your partner" : coupleName(couple) ?? "your partner"} /> : null}
    {ring ? <View style={styles.ringBlock}>
      <CycleRing day={ring.day} length={ring.length} phase={ring.phase} periodLength={periodLength} palette={palette} size={220} />
      {note ? <NotePill palette={palette} color={palette.phase.menstruation}>{note}</NotePill> : null}
      {ring.phase === "ovulation" ? <Text style={[styles.fine, { color: palette.faint }]}>A calendar estimate. It does not confirm ovulation.</Text> : null}
    </View> : <StatusCard palette={palette} card={model.state ?? model.prediction} message={model.message} />}
    {ring && !note && model.prediction ? <StatusCard palette={palette} card={model.prediction} compact /> : null}
    {!partner ? <FeelCard palette={palette} accent={ring ? palette.phaseInk[ring.phase] : undefined} /> : null}
    {support.painTip ? <SupportCard palette={palette} tip={support.painTip} /> : ring ? <TipCard palette={palette} ring={ring} partner={partner} /> : null}
    {partner && ring ? <HelpCard palette={palette} ring={ring} today={data.calendarDate ?? ""} /> : null}
    <NudgeReceivedCard palette={palette} />
    {partner ? <SharedCard palette={palette} name={partnerName ?? "Your partner"} pain={data.painData ?? null} sharing={couple?.sharingSettings ?? null} /> : null}
  </BloomScreen>;
}

/** The server's pain-support tip (shown when a check-in is 4/10 or more). */
function SupportCard({ palette, tip }: { palette: MobilePalette; tip: NonNullable<CycleDashboardData["painTip"]> }) {
  return <Card palette={palette} tint={moodPalettes.menstruation[2]}>
    <Eyebrow palette={palette} color={palette.accent}>Support for today</Eyebrow>
    <CardTitle palette={palette} style={styles.supportTitle}>{tip.title}</CardTitle>
    {tip.suggestions.map((suggestion) => <View key={suggestion} style={styles.supportRow}>
      <View style={[styles.supportDot, { backgroundColor: palette.phase.menstruation }]} />
      <Text style={[styles.helpText, { color: palette.foreground }]}>{suggestion}</Text>
    </View>)}
    {tip.safetyNote ? <CardBody palette={palette} style={styles.supportNote}>{tip.safetyNote}</CardBody> : null}
  </Card>;
}

const TIP_ICONS = { menstruation: "water-outline", follicular: "leaf-outline", ovulation: "sunny-outline", luteal: "moon-outline" } as const;

function coupleName(couple: { partner?: { nickname?: string | null; displayName?: string | null; name?: string } | null } | null | undefined): string | null {
  return couple?.partner ? partnerDisplayName(couple.partner) : null;
}

function TipCard({ palette, ring, partner }: { palette: MobilePalette; ring: TodayRing; partner: boolean }) {
  const [title, body] = PHASE_TIPS[ring.phase][partner ? "partner" : "primary"];
  return <Card palette={palette} tint={moodPalettes[ring.phase][2]} style={styles.tip}>
    <Ionicons name={TIP_ICONS[ring.phase]} size={21} color={palette.phaseInk[ring.phase]} style={styles.tipIcon} />
    <View style={styles.flex}>
      <CardTitle palette={palette}>{title}</CardTitle>
      <CardBody palette={palette}>{body}</CardBody>
    </View>
  </Card>;
}

/** Partner view: a small, tickable list of practical ways to help. Ticks reset each day. */
function HelpCard({ palette, ring, today }: { palette: MobilePalette; ring: TodayRing; today: string }) {
  const [done, setDone] = useState<Record<string, boolean>>({});
  useEffect(() => { setDone({}); }, [today, ring.phase]);
  const items = PHASE_TIPS[ring.phase].help;
  return <Card palette={palette}>
    <CardTitle palette={palette}>Ways to help today</CardTitle>
    {items.map((item, index) => {
      const on = Boolean(done[item]);
      return <Pressable key={item} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={item}
        onPress={() => setDone((current) => ({ ...current, [item]: !current[item] }))}
        style={[styles.helpRow, index < items.length - 1 ? { borderBottomWidth: 1, borderBottomColor: palette.rule } : null]}>
        <View style={[styles.tick, { borderColor: on ? palette.online : palette.faint, backgroundColor: on ? palette.online : "transparent" }]}>
          {on ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
        </View>
        <Text style={[styles.helpText, { color: on ? palette.faint : palette.foreground, textDecorationLine: on ? "line-through" : "none" }]}>{item}</Text>
      </Pressable>;
    })}
  </Card>;
}

function SharedCard({ palette, name, pain, sharing }: { palette: MobilePalette; name: string; pain: CycleDashboardData["painData"] | null; sharing: { phase: boolean; pain: boolean; periodWrite: boolean } | null }) {
  const shared = sharing ? [sharing.phase ? "phase and period timing" : null, sharing.pain ? "pain check-ins" : null].filter(Boolean).join(" and ") : "phase and period timing";
  return <Card palette={palette} tint={moodPalettes.neutral[2]}>
    <View style={styles.sharedHead}>
      <Ionicons name="lock-closed-outline" size={15} color={palette.foreground} />
      <CardTitle palette={palette}>What {name} shares</CardTitle>
    </View>
    <CardBody palette={palette}>
      {pain ? `Today feels ${pain.severity.toLowerCase()} (${pain.score}/10). ` : ""}{shared ? `${name} shares ${shared}.` : `${name} isn’t sharing anything right now.`}{sharing && !sharing.pain ? " Pain details stay private." : ""}
    </CardBody>
  </Card>;
}

function StatusCard({ palette, card, message, compact = false }: { palette: MobilePalette; card: CycleCard | null; message?: string; compact?: boolean }) {
  if (!card && !message) return null;
  return <Card palette={palette} accessibilityRole="summary" accessibilityLabel={[card?.status, card?.title, ...(card?.details ?? []), card?.disclaimer, message].filter(Boolean).join(". ")}>
    {card ? <>
      <Eyebrow palette={palette} color={palette.accent}>{card.status}</Eyebrow>
      <Title palette={palette} text={card.title} size={compact ? 19 : 23} style={styles.statusTitle} />
      {card.details.map((detail) => <CardBody key={detail} palette={palette}>{detail}</CardBody>)}
      {card.disclaimer ? <CardBody palette={palette}>{card.disclaimer}</CardBody> : null}
    </> : null}
    {message ? <CardBody palette={palette}>{message}</CardBody> : null}
  </Card>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, justifyContent: "center", alignItems: "center", gap: 16, padding: 24 },
  flex: { flex: 1 },
  heading: { gap: 3, marginTop: 6 },
  ringBlock: { alignItems: "center", gap: 10, marginTop: 6 },
  fine: { fontFamily: bloomFonts.regular, fontSize: 12.5, lineHeight: 17, textAlign: "center" },
  tip: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  tipIcon: { marginTop: 1 },
  helpRow: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 11 },
  tick: { width: 23, aspectRatio: 1, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  helpText: { fontFamily: bloomFonts.regular, fontSize: 14.5, lineHeight: 20, flex: 1 },
  sharedHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  statusTitle: { marginTop: 4, marginBottom: 2 },
  supportTitle: { marginTop: 4, marginBottom: 6 },
  supportRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 5 },
  supportDot: { width: 7, aspectRatio: 1, borderRadius: 4, marginTop: 7 },
  supportNote: { marginTop: 8, fontSize: 12.5, lineHeight: 17 },
});
