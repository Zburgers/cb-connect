import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dateDaysAgo, isValidTimeZone, localDate, loggingErrorMessage, periodSuccessMessage } from "./logging";

const source = readFileSync(new URL("./LoggingScreen.tsx", import.meta.url), "utf8");
const exportSource = readFileSync(new URL("./historyExport.ts", import.meta.url), "utf8");
const dateFieldSource = readFileSync(new URL("./DateField.tsx", import.meta.url), "utf8");
const rangeCalendarSource = readFileSync(new URL("../cycle/RangeCalendar.tsx", import.meta.url), "utf8");

describe("mobile logging safety", () => {
  it("renders backend duplicate, overlap, future and stale-authority failures as safe guidance", () => {
    for (const code of ["DUPLICATE_EXACT_START", "EXACT_INTERVAL_OVERLAP", "PERIOD_HISTORY_TOO_DENSE"]) {
      expect(loggingErrorMessage(new Error(`${code}: private date 2026-01-01`))).toContain("overlaps");
      expect(loggingErrorMessage(new Error(`${code}: private date 2026-01-01`))).not.toContain("2026-01-01");
    }
    expect(loggingErrorMessage(new Error("PERIOD_START_FUTURE"))).toContain("today or an earlier date");
    expect(loggingErrorMessage(new Error("STALE_AUTHORITY_VERSION"))).toContain("changed");
    expect(loggingErrorMessage(new Error("FUTURE_DATE"))).toContain("today or an earlier date");
  });

  it("leaves write authorization, correction, and deletion eligibility with Convex", () => {
    expect(source).toContain("loggingApi.periods.logPeriodStart");
    expect(source).toContain("loggingApi.periods.assistLogPeriodStart");
    expect(source).toContain("loggingApi.periods.updatePeriodEvent");
    expect(source).toContain("!period.canCorrect");
    expect(source).toContain("period.canCorrect && period._id");
    expect(source).toContain("loggingApi.periods.deletePeriodEvent");
    expect(source).toContain("expectedAuthorityVersion: period.authorityVersion");
  });

  it("reports offline writes truthfully and labels controls for assistive technology", () => {
    expect(source).toContain("if (!online) throw new Error(\"offline\")");
    expect(source).toContain("Nothing can be saved until your connection returns.");
    expect(source).toContain("accessibilityRole=\"button\"");
    // Period start/end are picked on a range calendar whose days are labelled buttons.
    expect(source).toContain("<RangeCalendar");
    expect(rangeCalendarSource).toContain('accessibilityRole="button"');
    expect(rangeCalendarSource).toContain('accessibilityLabel="Previous month"');
    expect(rangeCalendarSource).toContain('", already logged"');
    // Corrections and pain dates still use the labelled DateField.
    expect(source).toContain('<DateField label="Corrected period start date"');
    expect(source).toContain('<DateField label="Pain log date"');
    expect(dateFieldSource).toContain("accessibilityRole=\"button\"");
    expect(dateFieldSource).toContain("accessibilityLabel={`${label}: ${value || placeholder}`}");
    expect(source).toContain("accessibilityRole=\"alert\"");
  });

  it("uses saved account timezone dates without sending timezone changes on writes", () => {
    const now = new Date("2026-10-26T06:30:00.000Z");
    expect(localDate(now, "Asia/Kolkata")).toBe("2026-10-26");
    expect(localDate(now, "America/Los_Angeles")).toBe("2026-10-25");
    expect(dateDaysAgo(1, now, "America/Los_Angeles")).toBe("2026-10-24");
    expect(isValidTimeZone(undefined)).toBe(false);
    expect(isValidTimeZone("not-a-timezone")).toBe(false);
    expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
    expect(exportSource).toContain("isPartner ? \"\" : entry.pain!.note");
    expect(source).toContain("account?.timeZone");
    expect(source).not.toContain('account?.timeZone ?? "UTC"');
    expect(source).not.toContain("timeZone:");
  });

  it("confirms the action that actually completed and reports partial starts and stale corrections", () => {
    expect(periodSuccessMessage(true, false)).toBe("Period end confirmed.");
    expect(periodSuccessMessage(false, false)).toBe("Period start saved as open.");
    expect(periodSuccessMessage(false, true)).toBe("Period start and end saved.");
    expect(loggingErrorMessage(new Error("START_SAVED_END_FAILED"))).toContain("saved as open");
    expect(loggingErrorMessage(new Error("STALE_AUTHORITY_VERSION"))).toContain("Refresh history");
  });
});
