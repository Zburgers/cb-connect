import React, { useContext, useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  ActivityIndicator,
  AppState,
  StyleSheet,
  useColorScheme,
  View,
} from "react-native";
import { BloomPhaseArtwork, presentedArtworkPhase } from "../../components/BloomPhaseArtwork";
import { BloomScreen } from "../../components/BloomScreen";
import { BloomPanel, BloomNotice } from "../../components/BloomPanel";
import { BloomText as Text } from "../../components/BloomText";
import { bloomType } from "../../theme/typography";
import { api } from "../../convex/api";
import { AccessContext } from "../../navigation/accessContext";
import { mobileColors } from "../../theme/tokens";
import { HomeNudges } from "../home/HomeNudges";
import { HomeSupport } from "../home/HomeSupport";
import { partnerDisplayName, TodayHeader } from "../home/TodayHeader";
import { CycleRing } from "./CycleRing";
import { PeriodCard } from "./PeriodCard";
import { isDateOnly } from "./cycleVisualModel";
import { ringFromDashboard, todayEyebrow, todayTitle } from "./todayModel";
import {
  getCycleDashboardPresentation,
  nextCalendarDate,
  shouldEnsureCyclePredictionSnapshot,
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
        style={[styles.loading, { backgroundColor: palette.background }]}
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
  palette: typeof mobileColors.light | typeof mobileColors.dark;
}): React.JSX.Element {
  const access = useContext(AccessContext);
  const linked = access === "primary" || access === "partner";
  const couple = useQuery(api.queries.couples.getCoupleStatus, linked && model.role === "partner" ? {} : "skip");
  const ring = ringFromDashboard(data);
  const partnerName = model.role === "partner" ? partnerDisplayName(couple?.partner) ?? "Your partner" : null;
  const dark = palette === mobileColors.dark;
  return <BloomScreen palette={palette}>
    <TodayHeader palette={palette} />
    <View style={styles.heading}>
      <Text style={[bloomType.label, { color: palette.faint }]}>{todayEyebrow(data.calendarDate, partnerName).toUpperCase()}</Text>
      <Text accessibilityRole="header" style={[bloomType.display, { color: palette.foreground }]}>{todayTitle(ring, model.role)}</Text>
    </View>
    {model.role === "primary" && isDateOnly(data.calendarDate) ? <PeriodCard palette={palette} today={data.calendarDate} daysUntilNextPeriod={data.cycleInfo?.daysUntilNextPeriod} predictedNextPeriodStart={data.cycleInfo?.predictedNextPeriodStart} /> : null}
    {ring ? <CycleRing day={ring.day} length={ring.length} phase={ring.phase} palette={palette} /> : null}
    {model.message ? <BloomNotice palette={palette}>{model.message}</BloomNotice> : null}
    {model.state ? <CycleCardView card={model.state} palette={palette} hero={!ring} /> : null}
    {model.prediction ? <CycleCardView card={model.prediction} palette={palette} /> : null}
    <HomeSupport data={data} dark={dark} />
    <HomeNudges dark={dark} />
    {model.role !== "partner" ? <BloomNotice palette={palette} tone="sage">{access === "unlinked_primary" ? "You can track privately without linking a partner." : "Choose what your partner can see from Us."}</BloomNotice> : null}
    <View style={styles.dockSpace} />
  </BloomScreen>;
}

export function CycleCardView({ card, palette, hero = false }: {
  card: NonNullable<CycleDashboardPresentation["state"]>;
  palette: typeof mobileColors.light | typeof mobileColors.dark;
  hero?: boolean;
}): React.JSX.Element {
  // Match only a phase already rendered by the authorized presentation model.
  // Paused, withheld, uncertain and unknown states never get a guessed phase.
  const artworkPhase = hero ? presentedArtworkPhase(card.title) : null;
  return <BloomPanel palette={palette} variant={hero ? "warm" : "quiet"} accessible accessibilityRole="summary" accessibilityLabel={[card.status, card.title, ...card.details, card.disclaimer].filter(Boolean).join(". ")}>
    <Text style={[bloomType.label, { color: palette.accent }]}>{card.status}</Text>
    <Text accessibilityRole="header" style={[hero ? bloomType.heading : bloomType.section, { color: palette.foreground }]}>{card.title}</Text>
    {artworkPhase ? <BloomPhaseArtwork phase={artworkPhase} /> : null}
    {card.details.map((detail) => <Text key={detail} style={[bloomType.body, { color: palette.muted }]}>{detail}</Text>)}
    {card.disclaimer ? <Text style={[bloomType.caption, styles.disclaimer, { color: palette.foreground }]}>{card.disclaimer}</Text> : null}
  </BloomPanel>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, justifyContent: "center", alignItems: "center", gap: 16, padding: 24 },
  heading: { gap: 4, marginTop: -6 },
  dockSpace: { minHeight: 64 },
  disclaimer: { paddingTop: 10 },
});
