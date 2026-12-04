import type { PhaseKey } from "../../theme/tokens";
import { toPhaseKey } from "../../components/moodModel";
import { daysBetween, formatLongDate, isDateOnly, phaseLabel } from "./cycleVisualModel";

type DashboardLike = {
  isPartnerView?: boolean;
  calendarDate?: string;
  cycleStateV1?: { phase?: unknown; cycleDay?: unknown; status?: unknown } | null;
  cycleInfo?: { phase?: unknown; cycleDay?: unknown; daysUntilNextPeriod?: unknown; predictedNextPeriodStart?: unknown } | null;
  periodPredictionV2?: { status?: unknown; pointDate?: unknown; earliestDate?: unknown } | null;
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
