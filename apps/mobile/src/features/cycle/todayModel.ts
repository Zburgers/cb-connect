import type { PhaseKey } from "../../theme/tokens";
import { toPhaseKey } from "../../components/moodModel";
import { formatLongDate, isDateOnly, phaseLabel } from "./cycleVisualModel";

type DashboardLike = {
  isPartnerView?: boolean;
  calendarDate?: string;
  cycleStateV1?: { phase?: unknown; cycleDay?: unknown } | null;
  cycleInfo?: { phase?: unknown; cycleDay?: unknown; daysUntilNextPeriod?: unknown } | null;
} | null | undefined;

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
  const until = typeof info?.daysUntilNextPeriod === "number" && typeof info.cycleDay === "number"
    ? info.cycleDay + info.daysUntilNextPeriod - 1
    : 28;
  const length = Math.min(45, Math.max(21, until, rawDay));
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
