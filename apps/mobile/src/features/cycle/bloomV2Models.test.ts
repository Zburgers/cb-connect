import { describe, expect, it, vi } from "vitest";

vi.mock("expo-blur", () => ({ BlurView: "BlurView" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("react-native", () => ({ StyleSheet: { create: <T,>(s: T) => s, absoluteFill: {} }, Animated: {}, Easing: {}, Modal: "Modal", Platform: { OS: "android", Version: 36 }, Pressable: "Pressable", View: "View", Text: "Text", useWindowDimensions: () => ({ width: 390, height: 844 }), AccessibilityInfo: {} }));

import { ringDotPhase, addDays, buildCalendarMonth, daysBetween, findOverlap, formatRange, getCycleStats, getPeriodCardState, phaseForCycleDay, ringDots } from "./cycleVisualModel";
import { calendarEstimatesAllowed, periodTimingFromDashboard, ringFromDashboard, todayEyebrow, todayTitle } from "./todayModel";
import { getMoodPresentation, phaseFromDashboard, TOGETHER_BOOST } from "../../components/moodModel";
import { getDockActionKind, getDockRoutes } from "../../navigation/dockRoutes";
import { placeReactionPicker } from "../chat/ReactionPicker";
import { mobileColors, moodPalettes } from "../../theme/tokens";

const periods = [
  { _id: "c", startDate: "2026-11-08", endDate: "2026-11-12" },
  { _id: "b", startDate: "2026-10-10", endDate: "2026-10-14" },
  { _id: "a", startDate: "2026-09-11", endDate: "2026-09-15" },
];

describe("cycle visual model", () => {
  it("does calendar-only date maths in UTC", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-12-04", "2026-11-08")).toBe(26);
    expect(formatRange("2026-11-30", "2026-12-04")).toBe("Nov 30 to Dec 4");
    expect(formatRange("2026-12-01", "2026-12-04")).toBe("Dec 1 to 4");
  });

  it("maps a typical cycle into bleed, follicular, a 3-day fertile window and luteal", () => {
    const phases = Array.from({ length: 29 }, (_, i) => phaseForCycleDay(i + 1, 29, 5));
    expect(phases.slice(0, 5).every((p) => p === "menstruation")).toBe(true);
    expect(phases.filter((p) => p === "ovulation")).toHaveLength(3);
    expect(phases.indexOf("ovulation")).toBe(13);
    expect(phases.at(-1)).toBe("luteal");
  });

  it("averages cycle and period lengths and ignores implausible gaps", () => {
    expect(getCycleStats(periods)).toEqual({ cycleLength: 29, periodLength: 5, cyclesLogged: 3 });
    expect(getCycleStats([{ startDate: "2026-01-01" }, { startDate: "2026-01-05" }])).toEqual({ cycleLength: null, periodLength: null, cyclesLogged: 2 });
  });

  it("tints each December day by phase, marks logged days solid and future days as estimates", () => {
    const { leading, cells } = buildCalendarMonth({ year: 2026, month: 11, today: "2026-12-04", periods, cycleLength: 29, periodLength: 5 });
    expect(leading).toBe(1); // Dec 1 2026 is a Tuesday, Monday-first grid
    expect(cells).toHaveLength(31);
    const day = (n: number) => cells[n - 1]!;
    expect(day(4)).toMatchObject({ today: true, estimate: false, phase: "luteal" });
    expect(day(7)).toMatchObject({ phase: "menstruation", estimate: true, logged: false, runStart: true });
    expect(day(15)).toMatchObject({ phase: "follicular", estimate: true });
    expect(day(20)).toMatchObject({ phase: "ovulation", estimate: true });
    expect(cells.some((cell) => cell.logged)).toBe(false);
    const nov = buildCalendarMonth({ year: 2026, month: 10, today: "2026-12-04", periods, cycleLength: 29, periodLength: 5 });
    expect(nov.cells.filter((cell) => cell.logged).map((cell) => cell.day)).toEqual([8, 9, 10, 11, 12]);
    expect(nov.cells[7]).toMatchObject({ runStart: true, runEnd: true }); // Sunday ends the week row
    expect(nov.cells[9]).toMatchObject({ runStart: false, runEnd: false });
    expect(nov.cells[11]).toMatchObject({ runEnd: true });
  });

  it("shows no estimated phases when the server does not allow estimates, and stops after the next cycle", () => {
    const off = buildCalendarMonth({ year: 2026, month: 11, today: "2026-12-04", periods, cycleLength: 29, periodLength: 5, estimatesAllowed: false });
    expect(off.cells.every((cell) => cell.phase === null && !cell.logged)).toBe(true);
    const nov = buildCalendarMonth({ year: 2026, month: 10, today: "2026-12-04", periods, cycleLength: 29, periodLength: 5, estimatesAllowed: false });
    expect(nov.cells.filter((cell) => cell.phase !== null).every((cell) => cell.logged)).toBe(true);
    const feb = buildCalendarMonth({ year: 2027, month: 1, today: "2026-12-04", periods, cycleLength: 29, periodLength: 5 });
    expect(feb.cells.every((cell) => cell.phase === null)).toBe(true);
    expect(calendarEstimatesAllowed({ cycleStateV1: { status: "prediction_paused", phase: null } })).toBe(false);
    expect(calendarEstimatesAllowed({ cycleStateV1: { status: "late_or_uncertain", phase: null } })).toBe(false);
    expect(calendarEstimatesAllowed({ cycleStateV1: { status: "estimated", phase: "luteal" } })).toBe(true);
    expect(calendarEstimatesAllowed({ cycleStateV1: null, cycleInfo: { phase: "luteal" } })).toBe(true);
    expect(calendarEstimatesAllowed({ cycleStateV1: null, cycleInfo: { phase: "luteal" } }, true)).toBe(false);
    expect(calendarEstimatesAllowed({ cycleStateV1: null, cycleInfo: null })).toBe(false);
  });

  it("keeps approximate and legacy records distinct from exact observations", () => {
    const mixed = [
      { _id: "e", startDate: "2026-11-02", endDate: "2026-11-04", certainty: "exact" as const },
      { _id: "a", startDate: "2026-11-10", endDate: "2026-11-12", certainty: "approximate" as const },
      { _id: "l", startDate: "2026-11-20", endDate: "2026-11-21", certainty: "legacy_unknown" as const },
    ];
    const nov = buildCalendarMonth({ year: 2026, month: 10, today: "2026-12-04", periods: mixed, cycleLength: 29, periodLength: 5, estimatesAllowed: false });
    const day = (n: number) => nov.cells[n - 1]!;
    expect(day(3)).toMatchObject({ logged: true, certainty: "exact" });
    expect(day(11)).toMatchObject({ logged: true, certainty: "approximate" });
    expect(day(20)).toMatchObject({ logged: true, certainty: "legacy_unknown" });
    expect(day(15)).toMatchObject({ logged: false, certainty: null });
  });

  it("treats an open record as logged only on its start date", () => {
    const open = [{ _id: "o", startDate: "2026-10-01" }];
    const oct = buildCalendarMonth({ year: 2026, month: 9, today: "2026-12-04", periods: open, cycleLength: 29, periodLength: 5 });
    expect(oct.cells.filter((cell) => cell.logged).map((cell) => cell.day)).toEqual([1]);
    expect(oct.cells[1]).toMatchObject({ logged: false, phase: "menstruation" });
    const dec = buildCalendarMonth({ year: 2026, month: 11, today: "2026-12-04", periods: open, cycleLength: 29, periodLength: 5 });
    expect(dec.cells.some((cell) => cell.logged)).toBe(false);
    expect(getPeriodCardState({ today: "2026-12-04", periods: open })).toEqual({ kind: "stale", startDate: "2026-10-01" });
  });

  it("shows ongoing, due and quiet period-card states", () => {
    expect(getPeriodCardState({ today: "2026-12-04", periods: [{ _id: "x", authorityVersion: 2, startDate: "2026-12-03" }, ...periods] }))
      .toEqual({ kind: "ongoing", startDate: "2026-12-03", day: 2, periodId: "x", authorityVersion: 2 });
    expect(getPeriodCardState({ today: "2026-12-04", periods, daysUntilNextPeriod: 2 })).toEqual({ kind: "due" });
    expect(getPeriodCardState({ today: "2026-12-04", periods, daysUntilNextPeriod: 9, predictedNextPeriodStart: "2026-12-13" })).toEqual({ kind: "quiet", nextStart: "2026-12-13" });
  });

  it("detects overlapping backfills including an ongoing period", () => {
    expect(findOverlap("2026-11-02", "2026-11-09", "2026-12-04", periods)?._id).toBe("c");
    expect(findOverlap("2026-10-20", "2026-10-24", "2026-12-04", periods)).toBeNull();
    expect(findOverlap("2026-12-02", "2026-12-02", "2026-12-04", [{ _id: "open", startDate: "2026-12-01" }])?._id).toBe("open");
  });

  it("colours today's ring dot with the server phase, including a 7-day period", () => {
    expect(ringDotPhase(7, 7, 29, "menstruation", 5)).toBe("menstruation");
    expect(ringDotPhase(6, 7, 29, "menstruation", 5)).toBe("menstruation");
    expect(ringDotPhase(8, 7, 29, "menstruation", 5)).toBe("follicular");
    expect(ringDotPhase(20, 20, 29, "luteal", 5)).toBe("luteal");
  });

  it("places ring dots clockwise from twelve o'clock", () => {
    const dots = ringDots(4, 10, 10);
    expect(dots[0]).toEqual({ x: 10, y: 0 });
    expect(dots[1]!.x).toBeCloseTo(20);
  });
});

describe("Today model", () => {
  it("never guesses a phase when the exposed cycle state has none", () => {
    expect(ringFromDashboard({ cycleStateV1: { phase: null, cycleDay: null }, cycleInfo: { phase: "luteal", cycleDay: 20, daysUntilNextPeriod: 9 } })).toBeNull();
    expect(ringFromDashboard({ cycleStateV1: null, cycleInfo: { phase: "luteal", cycleDay: 20, daysUntilNextPeriod: 9 } })).toEqual({ day: 20, length: 28, phase: "luteal" });
    expect(ringFromDashboard({ cycleStateV1: { phase: "menstruation", cycleDay: 2 } })).toEqual({ day: 2, length: 28, phase: "menstruation" });
  });

  it("takes period-card timing from prediction V2 when the server serves it, and none when paused", () => {
    const v2 = (status: string) => ({ calendarDate: "2026-12-04", cycleInfo: null, periodPredictionV2: { status, pointDate: "2026-12-06", earliestDate: "2026-12-05" } });
    expect(periodTimingFromDashboard(v2("personalized"))).toEqual({ daysUntilNextPeriod: 1, predictedNextPeriodStart: "2026-12-06" });
    expect(periodTimingFromDashboard({ ...v2("paused"), periodPredictionV2: { status: "paused", pointDate: null, earliestDate: null } })).toEqual({ daysUntilNextPeriod: null, predictedNextPeriodStart: null });
    expect(periodTimingFromDashboard({ cycleInfo: { daysUntilNextPeriod: 9, predictedNextPeriodStart: "2026-12-13" } })).toEqual({ daysUntilNextPeriod: 9, predictedNextPeriodStart: "2026-12-13" });
    expect(calendarEstimatesAllowed({ cycleStateV1: null, cycleInfo: null, periodPredictionV2: { status: "configured" } })).toBe(true);
    expect(calendarEstimatesAllowed({ cycleStateV1: null, cycleInfo: null, periodPredictionV2: { status: "unavailable" } })).toBe(false);
    expect(getPeriodCardState({ today: "2026-12-04", periods, ...periodTimingFromDashboard(v2("personalized")) })).toEqual({ kind: "due" });
  });

  it("sizes the ring from V2 prediction timing when cycleInfo is absent", () => {
    expect(ringFromDashboard({ calendarDate: "2026-12-04", cycleStateV1: { phase: "follicular", cycleDay: 10, status: "estimated" }, cycleInfo: null, periodPredictionV2: { status: "personalized", pointDate: "2026-12-30", earliestDate: "2026-12-28" } }))
      .toEqual({ day: 10, length: 35, phase: "follicular" });
    expect(ringFromDashboard({ calendarDate: "2026-12-04", cycleStateV1: { phase: "follicular", cycleDay: 10, status: "estimated" }, cycleInfo: null, periodPredictionV2: { status: "paused", pointDate: null, earliestDate: null } }))
      .toEqual({ day: 10, length: 28, phase: "follicular" });
  });

  it("titles the day by role without guessing pronouns", () => {
    expect(todayTitle({ day: 19, length: 29, phase: "luteal" }, "primary")).toBe("Day 19, luteal");
    expect(todayTitle({ day: 2, length: 29, phase: "menstruation" }, "primary")).toBe("Day 2 of your period");
    expect(todayTitle({ day: 2, length: 29, phase: "menstruation" }, "partner")).toBe("Period, day 2");
    expect(todayTitle(null, "primary")).toBe("Welcome back");
    expect(todayEyebrow("2026-12-04", "Riya")).toBe("Riya’s cycle · Friday, 4 December");
  });
});

describe("mood background and navigation", () => {
  it("raises intensity when together and stays softer in dark mode", () => {
    const light = getMoodPresentation("ovulation", false);
    const dark = getMoodPresentation("ovulation", true);
    expect(light.colors).toBe(moodPalettes.ovulation);
    expect(light.togetherOpacity - light.aloneOpacity).toBeCloseTo(TOGETHER_BOOST);
    expect(dark.aloneOpacity).toBeLessThan(light.aloneOpacity);
    expect(getMoodPresentation(null, false).key).toBe("neutral");
    expect(phaseFromDashboard({ cycleStateV1: { phase: null }, cycleInfo: { phase: "luteal" } })).toBeNull();
  });

  it("keeps phase colours in one tonal band so none dominates", () => {
    const lum = (hex: string) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!; };
    const values = Object.values(mobileColors.light.phase).map(lum);
    expect(Math.max(...values) - Math.min(...values)).toBeLessThan(0.25);
  });

  it("builds Today · Cycle · Us · You per access state and a role-appropriate action", () => {
    expect(getDockRoutes({ state: "primary", canRenderProtectedContent: true })).toEqual(["index", "log", "chat", "settings"]);
    expect(getDockRoutes({ state: "unlinked_primary", canRenderProtectedContent: true })).toEqual(["index", "log", "partner", "settings"]);
    expect(getDockRoutes({ state: "offline", canRenderProtectedContent: false })).toEqual([]);
    expect(getDockActionKind({ state: "primary", canRenderProtectedContent: true })).toBe("check_in");
    expect(getDockActionKind({ state: "partner", canRenderProtectedContent: true })).toBe("send_care");
    expect(getDockActionKind({ state: "backend_pending", canRenderProtectedContent: false })).toBeNull();
  });

  it("keeps the reaction picker on screen above the bubble, or below when there is no room", () => {
    expect(placeReactionPicker({ x: 200, y: 400, width: 160, height: 44, isMine: true }, 390)).toMatchObject({ top: 334 });
    const nearTop = placeReactionPicker({ x: 20, y: 60, width: 160, height: 44, isMine: false }, 390);
    expect(nearTop.top).toBe(114);
    expect(nearTop.left).toBeGreaterThanOrEqual(12);
    expect(nearTop.left + nearTop.width).toBeLessThanOrEqual(378);
  });
});
