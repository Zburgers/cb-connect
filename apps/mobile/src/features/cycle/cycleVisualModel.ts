import type { PhaseKey } from "../../theme/tokens";

/**
 * Pure presentation maths for the Bloom v2 cycle visuals (ring, calendar,
 * period card, stats). Dates are calendar-only `YYYY-MM-DD` strings handled
 * in UTC so a device timezone can never shift a day.
 */

export type CertaintyLabel = "exact" | "approximate" | "legacy_unknown";

export type HistoryPeriod = Readonly<{
  _id?: string;
  authorityVersion?: number;
  startDate: string;
  endDate?: string;
  /** Server read label (getCycleFactReadLabel). Absent means exact. */
  certainty?: CertaintyLabel;
}>;

const DAY_MS = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

export function isDateOnly(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function toUtcDay(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

export function fromUtcDay(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return fromUtcDay(toUtcDay(date) + days * DAY_MS);
}

/** Whole days from `b` to `a` (positive when `a` is later). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUtcDay(a) - toUtcDay(b)) / DAY_MS);
}

export function formatShortDate(date: string): string {
  const d = new Date(toUtcDay(date));
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function formatLongDate(date: string): string {
  const d = new Date(toUtcDay(date));
  const weekday = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getUTCDay()];
  return `${weekday}, ${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`;
}

export function formatRange(start: string, end: string): string {
  const a = new Date(toUtcDay(start));
  const b = new Date(toUtcDay(end));
  if (a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear()) {
    return `${MONTHS[a.getUTCMonth()]} ${a.getUTCDate()} to ${b.getUTCDate()}`;
  }
  return `${MONTHS[a.getUTCMonth()]} ${a.getUTCDate()} to ${MONTHS[b.getUTCMonth()]} ${b.getUTCDate()}`;
}

export function monthTitle(year: number, month: number): string {
  return `${MONTH_NAMES[month]} ${year}`;
}

export const phaseLabel: Record<PhaseKey, string> = {
  menstruation: "period",
  follicular: "follicular",
  ovulation: "ovulation",
  luteal: "luteal",
};

/** Typical-cycle phase for a day: bleed, then follicular, a 3-day fertile window ~14 days before the next start, then luteal. */
export function phaseForCycleDay(day: number, cycleLength: number, periodLength: number): PhaseKey {
  if (day <= periodLength) return "menstruation";
  const ovulationDay = Math.max(periodLength + 2, cycleLength - 14);
  if (day >= ovulationDay - 1 && day <= ovulationDay + 1) return "ovulation";
  if (day < ovulationDay - 1) return "follicular";
  return "luteal";
}

export type CycleStats = Readonly<{
  cycleLength: number | null;
  periodLength: number | null;
  cyclesLogged: number;
}>;

const average = (values: number[]) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);

export function getCycleStats(periods: readonly HistoryPeriod[]): CycleStats {
  const starts = [...new Set(periods.map((period) => period.startDate).filter(isDateOnly))].sort();
  const gaps: number[] = [];
  for (let i = 1; i < starts.length; i += 1) {
    const gap = daysBetween(starts[i], starts[i - 1]);
    if (gap >= 15 && gap <= 60) gaps.push(gap);
  }
  const lengths = periods
    .filter((period) => isDateOnly(period.startDate) && isDateOnly(period.endDate))
    .map((period) => daysBetween(period.endDate!, period.startDate) + 1)
    .filter((length) => length >= 1 && length <= 14);
  return {
    cycleLength: gaps.length ? average(gaps.slice(-6)) : null,
    periodLength: lengths.length ? average(lengths.slice(0, 6)) : null,
    cyclesLogged: starts.length,
  };
}

export type CalendarCell = Readonly<{
  date: string;
  day: number;
  phase: PhaseKey | null;
  logged: boolean;
  /** Certainty of the record covering a logged day; only "exact" is drawn as observed bleeding. */
  certainty: CertaintyLabel | null;
  estimate: boolean;
  today: boolean;
  runStart: boolean;
  runEnd: boolean;
}>;

/**
 * A closed record covers its whole range. An open record (no end yet) is
 * observed bleeding only on its start date, matching the server read model;
 * the following days are shown as the period phase, not as logged days.
 */
export function isLoggedDay(date: string, today: string, periods: readonly HistoryPeriod[]): boolean {
  return loggedCertainty(date, today, periods) !== null;
}

const CERTAINTY_RANK: Record<CertaintyLabel, number> = { exact: 2, approximate: 1, legacy_unknown: 0 };

/** Most certain label among records covering `date`, or null when none do. */
export function loggedCertainty(date: string, _today: string, periods: readonly HistoryPeriod[]): CertaintyLabel | null {
  let best: CertaintyLabel | null = null;
  for (const period of periods) {
    if (!isDateOnly(period.startDate) || date < period.startDate || date > (period.endDate ?? period.startDate)) continue;
    const label = period.certainty ?? "exact";
    if (best === null || CERTAINTY_RANK[label] > CERTAINTY_RANK[best]) best = label;
  }
  return best;
}

export function buildCalendarMonth({ year, month, today, periods, cycleLength, periodLength, estimatesAllowed = true, anchorStart = null }: {
  /** Start of the current cycle as the server sees it (Today's ring), so the calendar agrees with Today. */
  anchorStart?: string | null;
  year: number;
  month: number;
  today: string;
  periods: readonly HistoryPeriod[];
  cycleLength?: number | null;
  periodLength?: number | null;
  /** False when predictions are paused, late/uncertain or lack data: only logged days are shown. */
  estimatesAllowed?: boolean;
}): { leading: number; cells: CalendarCell[] } {
  const length = cycleLength ?? 28;
  const bleed = periodLength ?? 5;
  const starts = [...new Set([...periods.map((period) => period.startDate), ...(isDateOnly(anchorStart) ? [anchorStart] : [])].filter(isDateOnly))].sort();
  const first = Date.UTC(year, month, 1);
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const leading = (new Date(first).getUTCDay() + 6) % 7;

  const lastStart = starts.at(-1) ?? null;
  const horizon = lastStart ? addDays(lastStart, length * 2 - 1) : null;
  const phaseOn = (date: string): PhaseKey | null => {
    if (!estimatesAllowed) return null;
    // Never project beyond the next predicted cycle.
    if (horizon && date > horizon) return null;
    let latest: string | null = null;
    for (const start of starts) if (start <= date) latest = start;
    if (!latest) return null;
    const raw = daysBetween(date, latest) + 1;
    const day = ((raw - 1) % length) + 1;
    return phaseForCycleDay(day, length, bleed);
  };

  const cells: CalendarCell[] = [];
  for (let day = 1; day <= days; day += 1) {
    const date = fromUtcDay(Date.UTC(year, month, day));
    const column = (leading + day - 1) % 7;
    const certainty = loggedCertainty(date, today, periods);
    const logged = certainty !== null;
    const phase = logged ? "menstruation" : phaseOn(date);
    const prev = addDays(date, -1);
    const next = addDays(date, 1);
    const sameRun = (other: string) => {
      const otherCertainty = loggedCertainty(other, today, periods);
      if ((otherCertainty !== null) !== logged) return false;
      return logged ? otherCertainty === certainty : phaseOn(other) === phase;
    };
    cells.push({
      date,
      day,
      phase,
      logged,
      certainty,
      estimate: date > today,
      today: date === today,
      runStart: column === 0 || day === 1 || !sameRun(prev),
      runEnd: column === 6 || day === days || !sameRun(next),
    });
  }
  return { leading, cells };
}

/** An open record older than this is treated as an unfinished entry to fix, not an ongoing period. */
export const STALE_OPEN_PERIOD_DAYS = 14;

export type PeriodCardState =
  | Readonly<{ kind: "ongoing"; startDate: string; day: number; periodId?: string; authorityVersion?: number }>
  | Readonly<{ kind: "stale"; startDate: string }>
  | Readonly<{ kind: "due" }>
  | Readonly<{ kind: "quiet"; nextStart: string | null }>;

export function getPeriodCardState({ today, periods, daysUntilNextPeriod, predictedNextPeriodStart }: {
  today: string;
  periods: readonly HistoryPeriod[];
  daysUntilNextPeriod?: number | null;
  predictedNextPeriodStart?: string | null;
}): PeriodCardState {
  const open = periods.find((period) => !period.endDate && period._id && isDateOnly(period.startDate) && period.startDate <= today);
  if (open && daysBetween(today, open.startDate) + 1 > STALE_OPEN_PERIOD_DAYS) {
    return { kind: "stale", startDate: open.startDate };
  }
  if (open) {
    return {
      kind: "ongoing",
      startDate: open.startDate,
      day: daysBetween(today, open.startDate) + 1,
      periodId: open._id,
      authorityVersion: open.authorityVersion,
    };
  }
  if (typeof daysUntilNextPeriod === "number" && daysUntilNextPeriod <= 2) return { kind: "due" };
  return { kind: "quiet", nextStart: isDateOnly(predictedNextPeriodStart) ? predictedNextPeriodStart : null };
}

/** True when the range collides with an existing period (used to block overlapping backfills). */
export function findOverlap(start: string, end: string, today: string, periods: readonly HistoryPeriod[]): HistoryPeriod | null {
  return periods.find((period) => {
    if (!isDateOnly(period.startDate)) return false;
    const periodEnd = period.endDate ?? (period.startDate <= today ? today : period.startDate);
    return start <= periodEnd && end >= period.startDate;
  }) ?? null;
}

/**
 * Phase colour for ring dot `n`. Today always shows the server's phase; a
 * recorded period longer than the default keeps every bleed day in period colour.
 */
export function ringDotPhase(n: number, today: number, length: number, phase: PhaseKey, periodLength: number): PhaseKey {
  if (n === today) return phase;
  const bleed = phase === "menstruation" ? Math.max(periodLength, today) : periodLength;
  return phaseForCycleDay(n, length, bleed);
}

/** Contiguous runs of days that share a phase, for the ring's arcs. */
export function ringSegments(length: number, periodLength: number, phase: PhaseKey, today: number): { from: number; to: number; phase: PhaseKey }[] {
  const out: { from: number; to: number; phase: PhaseKey }[] = [];
  for (let n = 1; n <= length; n += 1) {
    const p = ringDotPhase(n, today, length, phase, periodLength);
    const last = out[out.length - 1];
    if (last && last.phase === p && last.to === n - 1) last.to = n;
    else out.push({ from: n, to: n, phase: p });
  }
  return out;
}

/** Dot positions for the cycle ring, clockwise from 12 o'clock. */
export function ringDots(count: number, radius: number, center: number): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
    return { x: center + radius * Math.cos(angle), y: center + radius * Math.sin(angle) };
  });
}
