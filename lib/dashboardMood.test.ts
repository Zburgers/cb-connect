import { describe, expect, it } from "vitest";
import { resolveShellMood } from "./dashboardMood";

describe("dashboard shell mood", () => {
  it("follows the exposed phase on the home dashboard and deepens when both are online", () => {
    expect(resolveShellMood({ pathname: "/dashboard", data: { cycleInfo: { phase: "luteal" } }, partnerPresent: false })).toEqual({ phase: "luteal", intensity: "medium" });
    expect(resolveShellMood({ pathname: "/dashboard", data: { cycleStateV1: { phase: "menstruation" } }, partnerPresent: true })).toEqual({ phase: "menstruation", intensity: "heavy" });
  });

  it("never borrows a calendar phase when the cycle state is paused or late", () => {
    expect(resolveShellMood({ pathname: "/dashboard", data: { cycleStateV1: { phase: null }, cycleInfo: { phase: "ovulation" } }, partnerPresent: false }).phase).toBe("follicular");
  });

  it("keeps every other page on the calm default", () => {
    expect(resolveShellMood({ pathname: "/dashboard/log", data: { cycleInfo: { phase: "luteal" } }, partnerPresent: true })).toEqual({ phase: "follicular", intensity: "medium" });
  });
});
