import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({
  access: "primary" as string,
  connection: true,
  scheme: "light",
  account: { timeZone: "UTC" } as { timeZone?: string } | null | undefined,
  periods: [] as unknown[] | undefined,
  pain: [] as unknown[] | undefined,
  timeline: undefined as unknown[] | undefined,
  capabilities: { cycleFactsV1: true } as { cycleFactsV1: boolean } | undefined,
  writeFile: vi.fn(),
  deleteFile: vi.fn(),
  shareFile: vi.fn().mockResolvedValue(undefined),
  queries: [] as unknown[],
  mutations: [] as unknown[],
  state: [] as unknown[],
  cursor: 0,
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useContext: () => runtime.access,
    useMemo: (factory: () => unknown) => factory(),
    useRef: (initial: unknown) => ({ current: initial }),
    useLayoutEffect: (effect: () => void) => effect(),
    useEffect: () => {},
    useState: (initial: unknown) => {
      const index = runtime.cursor++;
      if (runtime.state.length <= index) runtime.state[index] = initial;
      return [runtime.state[index], (value: unknown) => {
        runtime.state[index] = typeof value === "function"
          ? (value as (oldValue: unknown) => unknown)(runtime.state[index])
          : value;
      }];
    },
  };
});

vi.mock("react-native", () => ({
  AccessibilityInfo: {
    isReduceMotionEnabled: async () => true,
    isReduceTransparencyEnabled: async () => false,
    addEventListener: () => ({ remove() {} }),
    announceForAccessibility: () => undefined,
  },
  Animated: {
    View: "AnimatedView",
    Value: class { value: number; constructor(value: number) { this.value = value; } setValue(value: number) { this.value = value; } interpolate() { return 0; } },
    spring: () => ({ start: () => undefined }),
    timing: () => ({ start: () => undefined }),
  },
  Easing: { in: () => undefined, quad: undefined },
  Modal: "Modal",
  KeyboardAvoidingView: "KeyboardAvoidingView",
  Platform: { OS: "android" },
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { create: (styles: object) => styles, hairlineWidth: 1, absoluteFill: {} },
  Text: "Text",
  TextInput: "TextInput",
  View: "View",
  useWindowDimensions: () => ({ fontScale: 1 }),
  useColorScheme: () => runtime.scheme,
}));

vi.mock("@react-native-community/datetimepicker", () => ({
  default: "DateTimePicker",
  DateTimePickerAndroid: { open: vi.fn(), dismiss: vi.fn().mockResolvedValue(true) },
}));
vi.mock("expo-file-system", () => ({
  File: class { uri = "file:///cache/history.csv"; exists = true; create() {} write(contents: string) { runtime.writeFile(contents); } delete() { runtime.deleteFile(); } },
  Paths: { cache: "file:///cache" },
}));
vi.mock("../cycle/CycleOverview", () => ({ CycleOverview: "CycleOverview" }));
vi.mock("expo-sharing", () => ({ shareAsync: (...args: unknown[]) => runtime.shareFile(...args) }));

vi.mock("convex/react", () => ({
  useConvexConnectionState: () => ({ isWebSocketConnected: runtime.connection }),
  useQuery: (_reference: unknown, args?: { startDate?: string; endDate?: string } | "skip") =>
    args && args !== "skip" && args.startDate && args.startDate === args.endDate
      ? runtime.pain
      : runtime.queries.shift(),
  useMutation: () => runtime.mutations.shift(),
}));

import React from "react";
import { DateField } from "./DateField";
import { LoggingScreen } from "./LoggingScreen";
import { BloomScreen } from "../../components/BloomScreen";
import { BloomSheet } from "../../components/BloomSheet";
import { RangeCalendar } from "../cycle/RangeCalendar";
import { mobileColors } from "../../theme/tokens";
import { localDate } from "./logging";

const startSelf = vi.fn().mockResolvedValue({ eventId: "event-new" });
const endSelf = vi.fn().mockResolvedValue({ eventId: "event-open" });
const startAssist = vi.fn().mockResolvedValue({ eventId: "event-new" });
const endAssist = vi.fn().mockResolvedValue({ eventId: "event-open" });
const updateSelf = vi.fn().mockResolvedValue({ success: true as const });
const updateAssist = vi.fn().mockResolvedValue({ eventId: "event-corrected" });
const savePain = vi.fn().mockResolvedValue({ logId: "pain-log", created: true });
const deletePeriod = vi.fn().mockResolvedValue({ success: true });

function render() {
  runtime.cursor = 0;
  const timeline = runtime.timeline ?? runtime.periods?.map((period) => {
    const item = period as { _id?: string; startDate: string; endDate?: string; certainty: string; source: string; confirmationStatus: string; authorityVersion?: number; createdByName: string; updatedByName: string; canCorrect: boolean };
    return { date: item.startDate, phase: "menstruation", type: "period", isOngoing: !item.endDate, period: { id: item._id, startDate: item.startDate, endDate: item.endDate, certainty: item.certainty, source: item.source, confirmationStatus: item.confirmationStatus, authorityVersion: item.authorityVersion, createdByName: item.createdByName, updatedByName: item.updatedByName, createdByViewer: true, updatedByViewer: true, canCorrect: item.canCorrect } };
  });
  // Query order: account, period history, 365-day pain history, timeline, capabilities, cycle settings, dashboard.
  // The single-day pain query (startDate === endDate) is answered by runtime.pain directly.
  runtime.queries = [runtime.account, runtime.periods, runtime.pain, timeline, runtime.capabilities, undefined, undefined];
  runtime.mutations = [startSelf, endSelf, startAssist, endAssist, updateSelf, updateAssist, savePain, deletePeriod];
  return LoggingScreen();
}

/** Walks the tree like a renderer would; a closed BloomSheet renders nothing. */
function find(node: React.ReactNode, predicate: (element: React.ReactElement) => boolean): React.ReactElement | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement(child)) continue;
    if (predicate(child)) return child;
    if (child.type === BloomSheet && !(child.props as { visible: boolean }).visible) continue;
    if (typeof child.type === "function") {
      const renderComponent = child.type as (props: Record<string, unknown>) => React.ReactNode;
      const nested = find(renderComponent(child.props as Record<string, unknown>), predicate);
      if (nested) return nested;
    }
    const nested = find((child.props as { children?: React.ReactNode }).children, predicate);
    if (nested) return nested;
  }
}

async function flush() {
  for (let index = 0; index < 8; index += 1) await Promise.resolve();
}

function pressableProps(tree: React.ReactNode, label: string | ((label: string) => boolean)) {
  const matches = typeof label === "string" ? (value: string) => value === label : label;
  const found = find(tree, (element) => element.type === "Pressable" && matches(String((element.props as { accessibilityLabel?: string }).accessibilityLabel ?? "")));
  if (!found) throw new Error(`Missing button: ${String(label)}`);
  return found.props as { onPress: () => unknown; disabled?: boolean; accessibilityState?: { checked?: boolean; selected?: boolean } };
}

/** Presses a control and lets its async handler settle. */
function button(tree: React.ReactNode, label: string | ((label: string) => boolean)) {
  const { onPress } = pressableProps(tree, label);
  return async () => { await onPress(); await flush(); };
}

function buttonIsDisabled(tree: React.ReactNode, label: string) {
  return pressableProps(tree, label).disabled;
}

function hasButton(tree: React.ReactNode, label: string) {
  return Boolean(find(tree, (element) => element.type === "Pressable" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === label));
}

function checkbox(tree: React.ReactNode, label: string) {
  const found = find(tree, (element) => element.type === "Pressable" && (element.props as { accessibilityRole?: string; accessibilityLabel?: string }).accessibilityRole === "checkbox" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === label);
  if (!found) throw new Error(`Missing checkbox: ${label}`);
  return found.props as { onPress: () => void; accessibilityState?: { checked?: boolean } };
}

function inputValue(tree: React.ReactNode, label: string) {
  const found = find(tree, (element) => element.type === "TextInput" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === label);
  if (!found) throw new Error(`Missing input: ${label}`);
  return (found.props as { value: string }).value;
}

function hasLabel(tree: React.ReactNode, label: string) {
  return Boolean(find(tree, (element) => (element.props as { accessibilityLabel?: string }).accessibilityLabel === label));
}

function dateField(tree: React.ReactNode, label: string) {
  const found = find(tree, (element) => element.type === DateField && (element.props as { label?: string }).label === label);
  if (!found) throw new Error(`Missing date field: ${label}`);
  return found.props as { value: string; onChange: (value: string) => void; palette: { surface: string; foreground: string }; maximumDate?: string; disabled?: boolean };
}

function calendar(tree: React.ReactNode) {
  const found = find(tree, (element) => element.type === RangeCalendar);
  if (!found) throw new Error("Missing period calendar");
  return found.props as React.ComponentProps<typeof RangeCalendar>;
}

function textContent(node: React.ReactNode): string {
  return React.Children.toArray(node).map((child) => {
    if (!React.isValidElement(child)) return String(child);
    if (child.type === BloomSheet && !(child.props as { visible: boolean }).visible) return "";
    if (typeof child.type === "function") return textContent((child.type as (props: Record<string, unknown>) => React.ReactNode)(child.props as Record<string, unknown>));
    return textContent((child.props as { children?: React.ReactNode }).children);
  }).join("");
}

const isCorrectRow = (label: string) => label.startsWith("Correct period ");
/** Opens the period sheet (log a start, or confirm the end of an open period). */
async function openPeriodSheet() {
  const tree = render();
  await button(tree, (label) => label === "Add a period" || label === "Confirm period end")();
  return render();
}
async function openPainSheet() {
  await button(render(), "Log a past check-in")();
  return render();
}
async function openEditSheet() {
  await button(render(), isCorrectRow)();
  return render();
}

const openPeriod = [{
  _id: "event-open",
  authorityVersion: 1,
  startDate: "2026-10-20",
  certainty: "exact",
  source: "self",
  confirmationStatus: "confirmed",
  createdByName: "You",
  canCorrect: true,
}];

describe("LoggingScreen actions", () => {
  afterEach(() => vi.useRealTimers());

  beforeEach(() => {
    vi.useRealTimers();
    runtime.access = "primary";
    runtime.connection = true;
    runtime.scheme = "light";
    runtime.account = { timeZone: "UTC" };
    runtime.periods = [];
    runtime.pain = [];
    runtime.timeline = undefined;
    runtime.capabilities = { cycleFactsV1: true };
    runtime.queries = [];
    runtime.state = [];
    runtime.cursor = 0;
    for (const mutation of [startSelf, endSelf, startAssist, endAssist, updateSelf, updateAssist, savePain, deletePeriod]) {
      mutation.mockReset().mockResolvedValue({ eventId: "event" });
    }
    runtime.writeFile.mockReset();
    runtime.deleteFile.mockReset();
    runtime.shareFile.mockReset().mockResolvedValue(undefined);
  });

  it("offers local-date shortcuts only to the primary user", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-27T12:00:00Z"));
    let tree = await openPeriodSheet();
    await button(tree, "Yesterday")();
    tree = render();
    expect(calendar(tree).start).toBe("2026-10-26");
    runtime.state = [];
    runtime.access = "partner";
    tree = await openPeriodSheet();
    expect(hasButton(tree, "Yesterday")).toBe(false);
    expect(hasButton(tree, "Today")).toBe(false);
    expect(textContent(tree)).not.toContain("Loading pain history");
  });

  it("does not offer or submit certainty that the legacy backend cannot retain", async () => {
    runtime.capabilities = { cycleFactsV1: false };
    const tree = await openPeriodSheet();
    expect(hasButton(tree, "Approximate date")).toBe(false);
    expect(hasButton(tree, "Exact date")).toBe(false);
    await button(tree, "Today")();
    await button(render(), "Save period")();
    expect(startSelf).toHaveBeenCalledWith({ startDate: expect.any(String) });
  });

  it("waits for period capabilities without blocking independent pain logging", async () => {
    runtime.capabilities = undefined;
    expect(buttonIsDisabled(render(), "Add a period")).toBe(true);
    const periodSheet = await openPeriodSheet();
    expect(buttonIsDisabled(periodSheet, "Save period")).toBe(true);
    runtime.state = [];
    const painSheet = await openPainSheet();
    expect(buttonIsDisabled(painSheet, "Save pain log")).toBe(false);
  });

  it("drops pending certainty promotion when the server capability turns off", async () => {
    runtime.periods = [{ ...openPeriod[0], certainty: "legacy_unknown" }];
    checkbox(await openEditSheet(), "Confirm this start date is exact").onPress();
    runtime.capabilities = { cycleFactsV1: false };
    const tree = render();
    expect(() => checkbox(tree, "Confirm this start date is exact")).toThrow("Missing checkbox");
    await button(tree, "Save correction")();
    expect(updateSelf).toHaveBeenCalledWith({ periodEventId: "event-open", startDate: "2026-10-20", expectedAuthorityVersion: 1 });
  });

  it("keeps an existing note and tags when only the score changes", async () => {
    const date = localDate(new Date(), "UTC");
    runtime.pain = [{ _id: "pain-existing", date, painScore: 4, tags: ["cramps"], note: "existing private note" }];
    const tree = await openPainSheet();
    expect(hasLabel(tree, "Pain score 4 out of 10")).toBe(true);
    expect(inputValue(tree, "Private pain note, optional")).toBe("existing private note");
    await button(tree, "Felt heavy")();
    await button(render(), "Save pain log")();
    expect(savePain).toHaveBeenCalledWith({
      date, painScore: 6, tags: ["cramps"], note: "existing private note",
    });
  });

  it("steps pain within the valid range", async () => {
    let tree = await openPainSheet();
    expect(buttonIsDisabled(tree, "Less pain")).toBe(true);
    await button(tree, "More pain")();
    tree = render();
    expect(hasLabel(tree, "Pain score 1 out of 10")).toBe(true);
    for (let step = 1; step < 10; step += 1) await button(render(), "More pain")();
    tree = render();
    expect(hasLabel(tree, "Pain score 10 out of 10")).toBe(true);
    expect(buttonIsDisabled(tree, "More pain")).toBe(true);
  });

  it("uses readable theme surfaces for inputs and history cards in both color schemes", async () => {
    for (const scheme of ["light", "dark"] as const) {
      runtime.scheme = scheme;
      runtime.periods = openPeriod;
      runtime.state = [];
      const palette = mobileColors[scheme];
      const tree = await openPainSheet();
      const date = dateField(tree, "Pain log date");
      const historyCard = find(tree, (element) => element.type === "View" && Array.isArray((element.props as { style?: unknown }).style) && ((element.props as { style: unknown[] }).style).some((style) => Boolean(style && typeof style === "object" && (style as { backgroundColor?: string }).backgroundColor === palette.card)));
      expect(date.palette.surface).toBe(palette.surface);
      expect(date.palette.foreground).toBe(palette.foreground);
      expect((historyCard?.props as { style: unknown[] }).style).toContainEqual(expect.objectContaining({ backgroundColor: palette.card, borderColor: palette.rule }));
    }
  });

  it("groups logging into period, check-in, and more sections under a scrollable header", () => {
    const tree = render();
    const screen = tree as React.ReactElement;
    expect(screen.type).toBe(BloomScreen);
    const text = textContent(tree);
    expect(text).toContain("YOUR CYCLE HISTORY");
    expect(find(tree, (element) => element.type === "Text" && (element.props as { accessibilityRole?: string }).accessibilityRole === "header" && textContent((element.props as { children?: React.ReactNode }).children) === "Cycle")).toBeDefined();
    const groups = ["PERIODS", "MORE"];
    for (const group of groups) expect(text).toContain(group);
    // Editors live in sheets that stay closed until opened.
    expect(hasButton(tree, "Save period")).toBe(false);
    expect(hasButton(tree, "Save pain log")).toBe(false);
    expect({ groups, actions: ["Add a period", "Log a past check-in", "Export CSV"].map((label) => ({ label, disabled: buttonIsDisabled(tree, label) ?? false })) }).toMatchSnapshot();
  });

  it("reports end confirmation and omits timezone changes when closing a saved open period", async () => {
    runtime.periods = openPeriod;
    const tree = await openPeriodSheet();
    expect(calendar(tree).singleDay).toBe(true);
    expect(calendar(tree).minDate).toBe("2026-10-20");
    calendar(tree).onChange({ start: "2026-10-24", end: null });
    await button(render(), "Confirm end")();

    expect(endSelf).toHaveBeenCalledWith(expect.objectContaining({
      periodEventId: "event-open",
      endDate: "2026-10-24",
      expectedAuthorityVersion: 1,
    }));
    expect(endSelf.mock.calls[0][0]).not.toHaveProperty("timeZone");
    expect(textContent(render())).toContain("Period end confirmed.");
  });

  it("reports a partial start/end write without claiming the end was saved", async () => {
    endSelf.mockRejectedValueOnce(new Error("EXACT_INTERVAL_OVERLAP"));
    const tree = await openPeriodSheet();
    calendar(tree).onChange({ start: "2026-10-20", end: "2026-10-24" });
    await button(render(), "Save period")();

    expect(startSelf).toHaveBeenCalledOnce();
    expect(endSelf).toHaveBeenCalledOnce();
    const result = textContent(render());
    expect(result).toContain("The start was saved as open, but its end was not saved.");
    expect(result).not.toContain("Period start and end saved.");
  });

  it("does not replace the account timezone when the device timezone differs", async () => {
    const originalTimeZone = process.env.TZ;
    process.env.TZ = "Pacific/Kiritimati";
    try {
      expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("Pacific/Kiritimati");
      const savedAccountTimeZone = "America/Los_Angeles";
      runtime.account = { timeZone: savedAccountTimeZone };
      expect(savedAccountTimeZone).not.toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);

      const tree = await openPainSheet();
      dateField(tree, "Pain log date").onChange("2026-01-02");
      await button(render(), "Felt heavy")();
      await button(render(), "Save pain log")();

      expect(savePain).toHaveBeenCalledWith({ date: "2026-01-02", painScore: 6, tags: [] });
      expect(savePain.mock.calls[0][0]).not.toHaveProperty("timeZone");
    } finally {
      if (originalTimeZone === undefined) delete process.env.TZ;
      else process.env.TZ = originalTimeZone;
    }
  });

  it("does not submit an old correction draft after history gets a newer version", async () => {
    runtime.periods = openPeriod;
    await openEditSheet();
    runtime.periods = openPeriod.map((period) => ({ ...period, authorityVersion: period.authorityVersion + 1 }));
    await button(render(), "Save correction")();

    expect(updateSelf).not.toHaveBeenCalled();
    expect(textContent(render())).toContain("This entry changed. Refresh history before correcting it.");
  });

  it("shows the stale correction failure and does not replace it with success", async () => {
    runtime.periods = openPeriod;
    updateSelf.mockRejectedValueOnce(new Error("STALE_AUTHORITY_VERSION"));
    await button(await openEditSheet(), "Save correction")();

    expect(textContent(render())).toContain("This entry changed. Refresh history before correcting it.");
    expect(textContent(render())).not.toContain("Period correction saved.");
  });

  it("renders mixed history and asks for confirmation before primary deletion", async () => {
    runtime.periods = [{ ...openPeriod[0], _id: "event-open" }];
    runtime.pain = [{ date: "2026-10-19", painScore: 4, tags: ["cramps"] }];
    const tree = render();
    expect(textContent(tree)).toContain("RECENT CHECK-INS");
    expect(textContent(tree)).toContain("4/10");
    expect(textContent(tree)).toContain("Cramps");
    // Deletion lives behind the correction sheet.
    expect(hasButton(tree, "Delete period")).toBe(false);

    const edit = await openEditSheet();
    await button(edit, "Delete period")();
    const confirmation = render();
    expect(textContent(confirmation)).toContain("Delete this period? This changes your cycle history.");
    expect(deletePeriod).not.toHaveBeenCalled();
    await button(confirmation, "Cancel delete period")();
    expect(deletePeriod).not.toHaveBeenCalled();
    await button(render(), "Delete period")();
    await button(render(), "Confirm delete period")();

    expect(deletePeriod).toHaveBeenCalledWith({ periodEventId: "event-open", expectedAuthorityVersion: 1, requireTombstone: true });
  });

  it("uses the plain legacy delete (no tombstone) for legacy accounts, still behind confirmation", async () => {
    runtime.periods = openPeriod;
    runtime.capabilities = { cycleFactsV1: false };
    const tree = await openEditSheet();
    expect(buttonIsDisabled(tree, "Save correction")).toBe(false);
    await button(tree, "Delete period")();
    expect(deletePeriod).not.toHaveBeenCalled();
    await button(render(), "Confirm delete period")();
    expect(deletePeriod).toHaveBeenCalledWith({ periodEventId: "event-open" });
  });

  it("blocks a pending deletion when period capabilities become unavailable", async () => {
    runtime.periods = openPeriod;
    await button(await openEditSheet(), "Delete period")();
    runtime.capabilities = undefined;
    const tree = render();
    expect(buttonIsDisabled(tree, "Confirm delete period")).toBe(true);
    // Exercise the handler directly as well as its disabled UI affordance.
    await button(tree, "Confirm delete period")();
    expect(deletePeriod).not.toHaveBeenCalled();
    expect(textContent(render())).not.toContain("Period entry removed.");
  });

  it("renders partner-shared pain score and tags without exposing a private note", () => {
    runtime.pain = [{ date: "2026-10-19", painScore: 4, tags: ["cramps"], note: "private health detail" }];
    runtime.access = "partner";

    const partnerTree = render();
    expect(textContent(partnerTree)).toContain("4/10");
    expect(textContent(partnerTree)).toContain("Cramps");
    expect(textContent(partnerTree)).not.toContain("private health detail");

    runtime.access = "primary";
    expect(textContent(render())).toContain("private health detail");
  });

  it("keeps stale-authority deletion visible and retryable", async () => {
    runtime.periods = [{ ...openPeriod[0], _id: "event-open" }];
    deletePeriod.mockRejectedValueOnce(new Error("STALE_AUTHORITY_VERSION"));
    await button(await openEditSheet(), "Delete period")();
    await button(render(), "Confirm delete period")();

    const result = render();
    expect(textContent(result)).toContain("This entry changed. Refresh history before correcting it.");
    expect(hasButton(result, "Confirm delete period")).toBe(true);
  });

  it("allows server-authorized partner corrections but never partner deletion", async () => {
    runtime.access = "partner";
    runtime.periods = [{ ...openPeriod[0], _id: "event-open" }];
    const tree = render();
    expect(find(tree, (element) => element.type === "Pressable" && isCorrectRow(String((element.props as { accessibilityLabel?: string }).accessibilityLabel)))).toBeDefined();
    const edit = await openEditSheet();
    expect(hasButton(edit, "Save correction")).toBe(true);
    expect(hasButton(edit, "Delete period")).toBe(false);
    expect(hasButton(edit, "Confirm delete period")).toBe(false);
  });

  it("does not offer correction for entries the server marks as not correctable", () => {
    runtime.periods = [{ ...openPeriod[0], canCorrect: false }];
    const tree = render();
    expect(find(tree, (element) => element.type === "Pressable" && isCorrectRow(String((element.props as { accessibilityLabel?: string }).accessibilityLabel)))).toBeUndefined();
  });

  it("exports history through the native share sheet", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-13T12:00:00.000Z"));
    runtime.periods = [{ ...openPeriod[0], _id: "event-open" }];
    runtime.timeline = [{ date: "2026-11-12", phase: "unknown", type: "pain", pain: { score: 2, tags: ["fatigue"], note: "private note" } }];
    await button(render(), "Export CSV")();

    expect(runtime.writeFile).toHaveBeenCalledWith(expect.stringContaining('"pain","2026-11-12","","2","fatigue","private note"'));
    expect(runtime.shareFile).toHaveBeenCalledWith("file:///cache/history.csv", expect.objectContaining({ mimeType: "text/csv" }));
    expect(runtime.deleteFile).toHaveBeenCalledOnce();
  });

  it("deletes the cached CSV when native sharing fails", async () => {
    runtime.shareFile.mockRejectedValueOnce(new Error("sharing cancelled"));
    await button(render(), "Export CSV")();

    expect(runtime.deleteFile).toHaveBeenCalledOnce();
    expect(textContent(render())).toContain("Could not prepare or share history.");
  });

  it("keeps a successful export successful if best-effort file cleanup fails", async () => {
    runtime.deleteFile.mockImplementationOnce(() => { throw new Error("cleanup failed"); });
    await button(render(), "Export CSV")();

    expect(textContent(render())).toContain("History is ready to share.");
  });

  it("promotes uncertain correction facts only after explicit confirmation", async () => {
    runtime.periods = [{ ...openPeriod[0], _id: "event-open", startCertainty: "approximate", endDate: "2026-10-24", endCertainty: "approximate" }];
    let tree = await openEditSheet();
    expect(checkbox(tree, "Confirm this start date is exact").accessibilityState?.checked).toBe(false);
    expect(checkbox(tree, "Confirm this end date is exact").accessibilityState?.checked).toBe(false);
    checkbox(tree, "Confirm this start date is exact").onPress();
    checkbox(render(), "Confirm this end date is exact").onPress();
    tree = render();
    await button(tree, "Save correction")();

    expect(updateSelf).toHaveBeenCalledWith(expect.objectContaining({
      startDate: "2026-10-20",
      endDate: "2026-10-24",
      promoteStartCertainty: true,
      promoteEndCertainty: true,
      expectedAuthorityVersion: 1,
    }));
  });

  it("preserves uncertain correction facts when the exact-confirmation controls stay unchecked", async () => {
    runtime.periods = [{ ...openPeriod[0], _id: "event-open", startCertainty: "legacy_unknown", endDate: "2026-10-24", endCertainty: "approximate" }];
    await button(await openEditSheet(), "Save correction")();

    expect(updateSelf).toHaveBeenCalledWith(expect.objectContaining({
      periodEventId: "event-open",
      expectedAuthorityVersion: 1,
      endCertainty: "approximate",
    }));
    expect(updateSelf.mock.calls[0][0]).not.toHaveProperty("promoteStartCertainty");
    expect(updateSelf.mock.calls[0][0]).not.toHaveProperty("promoteEndCertainty");
  });

  it("passes explicit certainty confirmation through the partner correction mutation", async () => {
    runtime.access = "partner";
    runtime.periods = [{ ...openPeriod[0], _id: "event-open", authorityVersion: 2, startCertainty: "approximate", endDate: "2026-10-24", endCertainty: "approximate" }];
    checkbox(await openEditSheet(), "Confirm this start date is exact").onPress();
    checkbox(render(), "Confirm this end date is exact").onPress();
    await button(render(), "Save correction")();

    expect(updateAssist).toHaveBeenCalledWith(expect.objectContaining({
      periodEventId: "event-open",
      expectedAuthorityVersion: 2,
      promoteStartCertainty: true,
      promoteEndCertainty: true,
      endCertainty: "exact",
    }));
  });

  it("disables period, pain, and correction writes until the account timezone and required history resolve", async () => {
    runtime.account = undefined;
    runtime.periods = openPeriod;
    runtime.pain = undefined;
    expect(buttonIsDisabled(render(), "Confirm period end")).toBe(true);
    const periodSheet = await openPeriodSheet();
    expect(buttonIsDisabled(periodSheet, "Confirm end")).toBe(true);
    expect(() => calendar(periodSheet)).toThrow("Missing period calendar");
    await button(periodSheet, "Confirm end")();
    runtime.state = [];
    const painSheet = await openPainSheet();
    expect(buttonIsDisabled(painSheet, "Save pain log")).toBe(true);
    await button(painSheet, "Save pain log")();
    runtime.state = [];
    const edit = await openEditSheet();
    expect(buttonIsDisabled(edit, "Save correction")).toBe(true);
    await button(edit, "Save correction")();
    expect(endSelf).not.toHaveBeenCalled();
    expect(startSelf).not.toHaveBeenCalled();
    expect(savePain).not.toHaveBeenCalled();
    expect(updateSelf).not.toHaveBeenCalled();

    runtime.state = [];
    runtime.account = { timeZone: "UTC" };
    runtime.periods = undefined;
    runtime.pain = [];
    expect(buttonIsDisabled(render(), "Add a period")).toBe(true);
    const periodHistoryLoading = await openPeriodSheet();
    expect(buttonIsDisabled(periodHistoryLoading, "Save period")).toBe(true);
    await button(periodHistoryLoading, "Save period")();
    expect(startSelf).not.toHaveBeenCalled();
  });

  it("disables an open correction if the account timezone becomes unresolved before save", async () => {
    runtime.periods = openPeriod;
    await openEditSheet();
    runtime.account = undefined;
    const tree = render();

    expect(buttonIsDisabled(tree, "Save correction")).toBe(true);
    await button(tree, "Save correction")();
    expect(updateSelf).not.toHaveBeenCalled();
  });

  it("uses the saved account calendar at a UTC date boundary", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-26T20:00:00.000Z"));
    runtime.account = { timeZone: "Asia/Kolkata" };
    const tree = await openPeriodSheet();
    expect(calendar(tree).today).toBe("2026-10-27");
    await button(tree, "Today")();
    expect(calendar(render()).start).toBe("2026-10-27");
  });

  it("requires a partner to enter a date instead of defaulting to the partner calendar", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-26T20:00:00.000Z"));
    runtime.access = "partner";
    runtime.account = { timeZone: "Pacific/Kiritimati" };
    const primaryToday = "2026-10-26";
    expect(localDate(new Date(), "Pacific/Kiritimati")).toBe("2026-10-27");
    expect(localDate(new Date(), "America/Los_Angeles")).toBe(primaryToday);

    let tree = await openPeriodSheet();
    expect(calendar(tree).start).toBeNull();
    expect(buttonIsDisabled(tree, "Save period")).toBe(true);
    calendar(tree).onChange({ start: primaryToday, end: null });
    tree = render();
    await button(tree, "Save period")();

    expect(startAssist).toHaveBeenCalledWith({ startDate: primaryToday, startCertainty: "exact" });
  });

  it("caps partner-assisted picks at today (the server checks the primary calendar) and keeps primary bounds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-26T20:00:00.000Z"));
    runtime.access = "partner";
    runtime.account = { timeZone: "America/Los_Angeles" };

    let tree = await openPeriodSheet();
    expect(calendar(tree).maxDate).toBe("2026-10-26");

    runtime.state = [];
    runtime.periods = openPeriod;
    tree = await openEditSheet();
    expect(dateField(tree, "Corrected period start date").maximumDate).toBeUndefined();
    expect(dateField(tree, "Corrected period end date").maximumDate).toBeUndefined();

    runtime.state = [];
    runtime.access = "primary";
    runtime.account = { timeZone: "Asia/Kolkata" };
    runtime.periods = [];
    tree = await openPeriodSheet();
    expect(calendar(tree).maxDate).toBe("2026-10-27");

    runtime.state = [];
    runtime.periods = openPeriod;
    tree = await openEditSheet();
    expect(dateField(tree, "Corrected period start date").maximumDate).toBe("2026-10-27");
    expect(dateField(tree, "Corrected period end date").maximumDate).toBe("2026-10-27");
  });
});
