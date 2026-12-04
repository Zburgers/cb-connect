import type { PhaseKey } from "../../theme/tokens";
import { toPhaseKey } from "../../components/moodModel";
import { daysBetween, formatLongDate, isDateOnly, phaseLabel } from "./cycleVisualModel";

export type DashboardLike = {
  isPartnerView?: boolean;
  calendarDate?: string;
  cycleStateV1?: { phase?: unknown; cycleDay?: unknown; status?: unknown } | null;
  cycleInfo?: { phase?: unknown; cycleDay?: unknown; daysUntilNextPeriod?: unknown; predictedNextPeriodStart?: unknown } | null;
  periodPredictionV2?: { status?: unknown; pointDate?: unknown; earliestDate?: unknown; latestDate?: unknown; quality?: unknown } | null;
  partnerPredictionV2?: { status?: unknown; pointDate?: unknown; earliestDate?: unknown; latestDate?: unknown; quality?: unknown } | null;
} | null | undefined;

const ACTIVE_V2 = new Set(["configured", "personalized", "limited_evidence"]);

export type TodayRing = Readonly<{ day: number; length: number; phase: PhaseKey }>;

/**
 * The ring only renders a phase the server already exposes. When the cycle
 * state contract is present it is authoritative, so paused, late or
 * insufficient states (phase null) never fall back to a calendar guess.
 */
export function ringFromDashboard(data: DashboardLike): TodayRing | null {
  if (!data) return null;
  const info = data.cycleInfo;
  const fromState = data.cycleStateV1 !== undefined && data.cycleStateV1 !== null;
  const phase = toPhaseKey(fromState ? data.cycleStateV1?.phase : info?.phase);
  const rawDay = fromState ? data.cycleStateV1?.cycleDay : info?.cycleDay;
  if (!phase || typeof rawDay !== "number" || rawDay < 1) return null;
  // Expected cycle length = days already in this cycle + days until the next
  // predicted start. V2 serves timing in periodPredictionV2 (cycleInfo is null).
  const v2 = data.periodPredictionV2;
  let expected: number | null = null;
  if (v2 && ACTIVE_V2.has(String(v2.status)) && isDateOnly(v2.pointDate) && isDateOnly(data.calendarDate)) {
    expected = rawDay - 1 + daysBetween(v2.pointDate, data.calendarDate);
  } else if (typeof info?.daysUntilNextPeriod === "number" && typeof info.cycleDay === "number") {
    expected = info.cycleDay + info.daysUntilNextPeriod - 1;
  }
  const length = Math.min(45, Math.max(21, expected ?? 28, rawDay));
  return { day: rawDay, length, phase };
}

export function todayTitle(ring: TodayRing | null, role: "primary" | "partner"): string {
  if (!ring) return "Welcome back";
  if (ring.phase === "menstruation") return role === "partner" ? `Period, day ${ring.day}` : `Day ${ring.day} of your period`;
  return `Day ${ring.day}, ${phaseLabel[ring.phase]}`;
}

export function todayEyebrow(calendarDate: string | undefined, partnerName: string | null): string {
  const date = isDateOnly(calendarDate) ? formatLongDate(calendarDate) : "Today";
  return partnerName ? `${partnerName}’s cycle · ${date}` : date;
}

/**
 * Whether calendar phase estimates may be shown. The server's cycle state is
 * authoritative (estimated or recorded only); paused predictions in settings
 * always win; without the cycle-state contract, a server cycleInfo is needed.
 */
export function calendarEstimatesAllowed(data: DashboardLike, predictionPaused?: boolean | null): boolean {
  if (predictionPaused) return false;
  if (!data) return false;
  if (data.cycleStateV1) return data.cycleStateV1.status === "estimated" || data.cycleStateV1.status === "recorded_period";
  if (data.periodPredictionV2) return ACTIVE_V2.has(String(data.periodPredictionV2.status));
  return Boolean(data.cycleInfo);
}

/**
 * Next-period timing for the period card. With period prediction V2 the
 * server returns `cycleInfo: null` and serves timing in `periodPredictionV2`;
 * a paused or unavailable V2 prediction yields no timing at all.
 */
export function periodTimingFromDashboard(data: DashboardLike): { daysUntilNextPeriod: number | null; predictedNextPeriodStart: string | null } {
  const none = { daysUntilNextPeriod: null, predictedNextPeriodStart: null };
  if (!data) return none;
  const v2 = data.periodPredictionV2;
  if (v2) {
    if (!ACTIVE_V2.has(String(v2.status)) || !isDateOnly(data.calendarDate) || !isDateOnly(v2.earliestDate)) return none;
    return {
      daysUntilNextPeriod: daysBetween(v2.earliestDate, data.calendarDate),
      predictedNextPeriodStart: isDateOnly(v2.pointDate) ? v2.pointDate : v2.earliestDate,
    };
  }
  const info = data.cycleInfo;
  return {
    daysUntilNextPeriod: typeof info?.daysUntilNextPeriod === "number" ? info.daysUntilNextPeriod : null,
    predictedNextPeriodStart: isDateOnly(info?.predictedNextPeriodStart) ? info.predictedNextPeriodStart : null,
  };
}

export type TitleParts = Readonly<{ text: string; italic: string | null; after?: string }>;

/** Today's headline split so the phase word can be set in the italic serif. */
export function todayTitleParts(ring: TodayRing | null, role: "primary" | "partner", partnerName: string | null): TitleParts {
  if (!ring) return { text: "Welcome back", italic: null };
  const who = partnerName ?? "Your partner";
  if (ring.phase === "menstruation") {
    return role === "partner" ? { text: `Day ${ring.day} of ${who}’s `, italic: "period" } : { text: `Day ${ring.day} of your `, italic: "period" };
  }
  const label = phaseLabel[ring.phase].toLowerCase();
  return role === "partner" ? { text: `${who} is in the `, italic: label, after: " phase" } : { text: `Day ${ring.day}, `, italic: label };
}

const QUALITY: Record<string, string> = {
  high: "high confidence",
  moderate: "moderate",
  low: "low confidence",
  timing_less_predictable: "timing varies",
  limited_evidence: "limited history",
};

function shortRange(start: string, end: string): string {
  const s = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end}T00:00:00Z`);
  const month = (d: Date) => d.toLocaleString("en", { month: "short", timeZone: "UTC" });
  if (start === end) return `${month(s)} ${s.getUTCDate()}`;
  return s.getUTCMonth() === e.getUTCMonth()
    ? `${month(s)} ${s.getUTCDate()} to ${e.getUTCDate()}`
    : `${month(s)} ${s.getUTCDate()} to ${month(e)} ${e.getUTCDate()}`;
}

type PredictionLike = { status?: unknown; earliestDate?: unknown; latestDate?: unknown; pointDate?: unknown; quality?: unknown } | null | undefined;

/**
 * The note under the ring: the server's estimated window and its quality,
 * e.g. "Period likely Dec 6 to 10 · moderate". Null when there is no active
 * estimate (paused, unavailable or recorded), so nothing is guessed.
 */
export function predictionNote(data: DashboardLike): string | null {
  if (!data) return null;
  const prediction: PredictionLike = data.isPartnerView ? data.partnerPredictionV2 : data.periodPredictionV2;
  if (prediction) {
    const active = data.isPartnerView ? prediction.status === "estimated" : ACTIVE_V2.has(String(prediction.status));
    if (!active || !isDateOnly(prediction.earliestDate) || !isDateOnly(prediction.latestDate)) return null;
    const quality = QUALITY[String(prediction.quality)];
    return `Period likely ${shortRange(prediction.earliestDate, prediction.latestDate)}${quality ? ` · ${quality}` : ""}`;
  }
  const info = data.cycleInfo as { predictedNextPeriodStart?: unknown; predictedNextPeriodEnd?: unknown } | null | undefined;
  if (isDateOnly(info?.predictedNextPeriodStart)) {
    return isDateOnly(info?.predictedNextPeriodEnd)
      ? `Period likely ${shortRange(info.predictedNextPeriodStart, info.predictedNextPeriodEnd)}`
      : `Period likely around ${shortRange(info.predictedNextPeriodStart, info.predictedNextPeriodStart)}`;
  }
  return null;
}

/**
 * Gentle, practical prompts per phase. Suggestions only: no claims about
 * hormones, fertility or symptoms, so they stay safe on a calendar estimate.
 */
export const PHASE_TIPS: Record<PhaseKey, { primary: readonly [string, string]; partner: readonly [string, string]; help: readonly string[] }> = {
  menstruation: {
    primary: ["Go gentle today", "Warmth, rest and fewer plans are all fair game."],
    partner: ["A care-first few days", "Small, practical help lands best right now."],
    help: ["Offer a hot water bottle", "Take dinner off their plate", "Keep tonight low-key"],
  },
  follicular: {
    primary: ["A good week for small plans", "Pick one thing you would enjoy and pencil it in."],
    partner: ["A good week for small plans", "Ask what they are looking forward to."],
    help: ["Plan something light together", "Suggest a walk", "Ask what they are excited about"],
  },
  ovulation: {
    primary: ["Make room for connection", "Plan something together and keep it easy."],
    partner: ["Make room for connection", "Plan something together and keep it easy."],
    help: ["Plan a date night", "Say yes to their plans", "Leave a note they will find"],
  },
  luteal: {
    primary: ["Slow evenings help", "Keep plans predictable and leave room to rest."],
    partner: ["Slow evenings help", "Predictable plans and a quiet night in go a long way."],
    help: ["Keep plans predictable", "Stock their favourite snacks", "Offer a quiet night in"],
  },
};

/**
 * Period length for the ring: the current cycle's logged period when it is
 * known (ended, or ongoing and longer than usual), else the average of logged
 * periods, else settings, else 5. Keeps the ring's arcs true to the timeline.
 */
export function ringPeriodLength(args: {
  ring: TodayRing | null;
  today: string | undefined;
  periods: readonly { startDate: string; endDate?: string }[] | undefined;
  averageLength: number | null;
  settingsLength: number | null | undefined;
}): number {
  const fallback = Math.min(10, Math.max(2, args.averageLength ?? args.settingsLength ?? 5));
  if (!args.ring || !isDateOnly(args.today) || !args.periods?.length) return fallback;
  const cycleStart = new Date(Date.parse(`${args.today}T00:00:00Z`) - (args.ring.day - 1) * 86400000).toISOString().slice(0, 10);
  const current = args.periods.find((period) => period.startDate === cycleStart);
  if (!current) return fallback;
  if (isDateOnly(current.endDate)) return Math.min(14, Math.max(1, daysBetween(current.endDate, current.startDate) + 1));
  return Math.min(14, Math.max(fallback, args.ring.phase === "menstruation" ? args.ring.day : fallback));
}
