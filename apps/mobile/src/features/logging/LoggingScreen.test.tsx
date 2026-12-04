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
  KeyboardAvoidingView: "KeyboardAvoidingView",
  Platform: { OS: "android" },
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { create: (styles: object) => styles },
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
import { BloomPanel } from "../../components/BloomPanel";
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
  runtime.queries = [runtime.account, runtime.periods, runtime.pain, timeline, runtime.capabilities, runtime.pain];
  runtime.mutations = [startSelf, endSelf, startAssist, endAssist, updateSelf, updateAssist, savePain, deletePeriod];
  return LoggingScreen();
}

function find(node: React.ReactNode, predicate: (element: React.ReactElement) => boolean): React.ReactElement | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement(child)) continue;
    if (predicate(child)) return child;
    if (typeof child.type === "function") {
      const renderComponent = child.type as (props: Record<string, unknown>) => React.ReactNode;
      const nested = find(renderComponent(child.props as Record<string, unknown>), predicate);
      if (nested) return nested;
    }
    const nested = find((child.props as { children?: React.ReactNode }).children, predicate);
    if (nested) return nested;
  }
}

function button(tree: React.ReactNode, label: string) {
  const found = find(tree, (element) => element.type === "Pressable" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === label);
  if (!found) throw new Error(`Missing button: ${label}`);
  return (found.props as { onPress: () => Promise<void> }).onPress;
}

function buttonIsDisabled(tree: React.ReactNode, label: string) {
  const found = find(tree, (element) => element.type === "Pressable" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === label);
  if (!found) throw new Error(`Missing button: ${label}`);
  return (found.props as { disabled: boolean }).disabled;
}

function checkbox(tree: React.ReactNode, label: string) {
  const found = find(tree, (element) => element.type === "Pressable" && (element.props as { accessibilityRole?: string; accessibilityLabel?: string }).accessibilityRole === "checkbox" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === label);
  if (!found) throw new Error(`Missing checkbox: ${label}`);
  return found.props as { onPress: () => void; accessibilityState?: { checked?: boolean } };
}

function input(tree: React.ReactNode, label: string) {
  const found = find(tree, (element) => element.type === "TextInput" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === label);
  if (!found) throw new Error(`Missing input: ${label}`);
  return (found.props as { onChangeText: (value: string) => void }).onChangeText;
}

function inputValue(tree: React.ReactNode, label: string) {
  const found = find(tree, (element) => element.type === "TextInput" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === label);
  if (!found) throw new Error(`Missing input: ${label}`);
  return (found.props as { value: string }).value;
}

function dateField(tree: React.ReactNode, label: string) {
  const found = find(tree, (element) => element.type === DateField && (element.props as { label?: string }).label === label);
  if (!found) throw new Error(`Missing date field: ${label}`);
  return found.props as { value: string; onChange: (value: string) => void; palette: { surface: string; foreground: string }; maximumDate?: string; disabled?: boolean };
}

function textContent(node: React.ReactNode): string {
  return React.Children.toArray(node).map((child) => React.isValidElement(child)
    ? textContent((child.props as { children?: React.ReactNode }).children)
    : String(child)).join("");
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
    runtime.queries = [runtime.account, runtime.periods, runtime.pain, runtime.timeline];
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
    let tree = render();
    await button(tree, "Yesterday")();
    tree = render();
    expect(dateField(tree, "Period start date").value).toBe("2026-10-26");
    runtime.access = "partner";
    tree = render();
    expect(find(tree, (element) => element.type === "Pressable" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === "Yesterday")).toBeUndefined();
    expect(textContent(tree)).not.toContain("Loading pain history");
  });

  it("does not offer or submit certainty that the legacy backend cannot retain", async () => {
    runtime.capabilities = { cycleFactsV1: false };
    const tree = render();
    expect(textContent(tree)).toContain("Dates are saved without certainty labels");
    expect(() => button(tree, "Approximate date")).toThrow("Missing button");
    await button(tree, "Save period")();
    expect(startSelf).toHaveBeenCalledWith({ startDate: expect.any(String) });
  });

  it("waits for period capabilities without blocking independent pain logging", () => {
    runtime.capabilities = undefined;
    const tree = render();
    expect(buttonIsDisabled(tree, "Save period")).toBe(true);
    expect(buttonIsDisabled(tree, "Save pain log")).toBe(false);
  });

  it("drops pending certainty promotion when the server capability turns off", async () => {
    runtime.periods = [{ ...openPeriod[0], certainty: "legacy_unknown" }];
    await button(render(), "Correct period")();
    checkbox(render(), "Confirm this start date is exact").onPress();
    runtime.capabilities = { cycleFactsV1: false };
    const tree = render();
    expect(() => checkbox(tree, "Confirm this start date is exact")).toThrow("Missing checkbox");
    await button(tree, "Save correction")();
    expect(updateSelf).toHaveBeenCalledWith({ periodEventId: "event-open", startDate: "2026-10-20", expectedAuthorityVersion: 1 });
  });

  it("keeps an existing note and tags when only the score changes", async () => {
    const date = localDate(new Date(), "UTC");
    runtime.pain = [{ _id: "pain-existing", date, painScore: 4, tags: ["cramps"], note: "existing private note" }];
    const tree = render();
    expect(inputValue(tree, "Pain score from 0 to 10")).toBe("4");
    expect(inputValue(tree, "Private pain note, optional")).toBe("existing private note");
    input(tree, "Pain score from 0 to 10")("6");
    await button(render(), "Save pain log")();
    expect(savePain).toHaveBeenCalledWith({
      date, painScore: 6, tags: ["cramps"], note: "existing private note",
    });
  });

  it("steps pain within the valid range", async () => {
    let tree = render();
    expect(buttonIsDisabled(tree, "Less pain")).toBe(true);
    await button(tree, "More pain")();
    tree = render();
    expect(inputValue(tree, "Pain score from 0 to 10")).toBe("1");
    input(tree, "Pain score from 0 to 10")("10");
    tree = render();
    expect(buttonIsDisabled(tree, "More pain")).toBe(true);
  });

  it("uses readable theme surfaces for inputs and history cards in both color schemes", () => {
    for (const [scheme, background, foreground] of [["light", "#FFFDFB", "#1B1C2E"], ["dark", "#1E1F2F", "#F4ECE6"]]) {
      runtime.scheme = scheme;
      runtime.periods = openPeriod;
      const tree = render();
      const date = dateField(tree, "Period end date");
      const historyCard = find(tree, (element) => element.type === "View" && Array.isArray((element.props as { style?: unknown }).style) && ((element.props as { style: unknown[] }).style).some((style) => Boolean(style && typeof style === "object" && (style as { backgroundColor?: string }).backgroundColor === background)));
      expect(date.palette.surface).toBe(background);
      expect(date.palette.foreground).toBe(foreground);
      expect((historyCard?.props as { style: unknown[] }).style).toContainEqual(expect.objectContaining({ backgroundColor: background }));
    }
  });

  it("groups logging into period, private pain, and history panels with a scrollable header", () => {
    const tree = render();
    const screen = tree as React.ReactElement;
    expect(screen.type).toBe(BloomScreen);
    expect(screen?.props).toMatchObject({ title: "Cycle", eyebrow: "YOUR PRIVATE RECORD" });
    const labels = ["Period entry", "Private pain log", "Cycle history"];
    for (const label of labels) {
      expect(find(tree, (element) => element.type === BloomPanel && (element.props as { accessibilityLabel?: string }).accessibilityLabel === label)).toBeDefined();
    }
    expect({ title: (screen.props as { title: string }).title, panels: labels, fields: ["Period start date", "Optional period end date", "Pain log date"].map((label) => ({ label, disabled: dateField(tree, label).disabled ?? false })), actions: ["Save period", "Save pain log"].map((label) => ({ label, disabled: buttonIsDisabled(tree, label) })) }).toMatchSnapshot();
  });

  it("reports end confirmation and omits timezone changes when closing a saved open period", async () => {
    runtime.periods = openPeriod;
    const tree = render();
    await button(tree, "Confirm end")();

    expect(endSelf).toHaveBeenCalledWith(expect.objectContaining({
      periodEventId: "event-open",
      endDate: expect.any(String),
      expectedAuthorityVersion: 1,
    }));
    expect(endSelf.mock.calls[0][0]).not.toHaveProperty("timeZone");
    expect(textContent(render())).toContain("Period end confirmed.");
  });

  it("reports a partial start/end write without claiming the end was saved", async () => {
    endSelf.mockRejectedValueOnce(new Error("EXACT_INTERVAL_OVERLAP"));
    const tree = render();
    dateField(tree, "Optional period end date").onChange("2026-10-24");
    const ready = render();
    await button(ready, "Save period")();

    expect(startSelf).toHaveBeenCalledOnce();
    expect(endSelf).toHaveBeenCalledOnce();
    expect(textContent(render())).toContain("The start was saved as open, but its end was not saved.");
  });

  it("does not replace the account timezone when the device timezone differs", async () => {
    const originalTimeZone = process.env.TZ;
    process.env.TZ = "Pacific/Kiritimati";
    try {
      expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe("Pacific/Kiritimati");
      const savedAccountTimeZone = "America/Los_Angeles";
      runtime.account = { timeZone: savedAccountTimeZone };
      expect(savedAccountTimeZone).not.toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);

      const tree = render();
      dateField(tree, "Pain log date").onChange("2026-01-02");
      input(render(), "Pain score from 0 to 10")("6");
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
    await button(render(), "Correct period")();
    runtime.periods = openPeriod.map((period) => ({ ...period, authorityVersion: period.authorityVersion + 1 }));
    await button(render(), "Save correction")();

    expect(updateSelf).not.toHaveBeenCalled();
    expect(textContent(render())).toContain("This entry changed. Refresh history before correcting it.");
  });

  it("shows the stale correction failure and does not replace it with success", async () => {
    runtime.periods = openPeriod;
    updateSelf.mockRejectedValueOnce(new Error("STALE_AUTHORITY_VERSION"));
    await button(render(), "Correct period")();
    await button(render(), "Save correction")();

    expect(textContent(render())).toContain("This entry changed. Refresh history before correcting it.");
    expect(textContent(render())).not.toContain("Period correction saved.");
  });

  it("renders mixed history and asks for confirmation before primary deletion", async () => {
    runtime.periods = [{ ...openPeriod[0], _id: "event-open" }];
    runtime.timeline = [{
      date: "2026-10-20", phase: "menstruation", status: "recorded_period", type: "period", isOngoing: true,
      period: { id: "event-open", startDate: "2026-10-20", certainty: "exact", source: "self", confirmationStatus: "confirmed", authorityVersion: 1, createdByName: "Alex", updatedByName: "Alex", createdByViewer: true, updatedByViewer: true, canCorrect: true },
    }, { date: "2026-10-19", phase: "unknown", type: "pain", pain: { score: 4, tags: ["cramps"] } }];
    const tree = render();
    expect(textContent(tree)).toContain("Cycle history");
    expect(textContent(tree)).toContain("Pain 4/10 · Cramps");
    expect(find(tree, (element) => element.type === "Pressable" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === "Delete period")).toBeDefined();

    await button(tree, "Delete period")();
    const confirmation = render();
    expect(textContent(confirmation)).toContain("Delete this period entry?");
    expect(deletePeriod).not.toHaveBeenCalled();
    await button(confirmation, "Confirm delete period")();

    expect(deletePeriod).toHaveBeenCalledWith({ periodEventId: "event-open", expectedAuthorityVersion: 1, requireTombstone: true });
  });

  it("disables legacy deletion while retaining date correction", async () => {
    runtime.periods = openPeriod;
    runtime.capabilities = { cycleFactsV1: false };
    const tree = render();
    expect(buttonIsDisabled(tree, "Delete period")).toBe(true);
    expect(buttonIsDisabled(tree, "Correct period")).toBe(false);
    expect(textContent(tree)).toContain("Deletion is unavailable for this account");
    expect(deletePeriod).not.toHaveBeenCalled();
  });

  it("blocks a pending deletion when cycle-facts capability turns off", async () => {
    runtime.periods = openPeriod;
    await button(render(), "Delete period")();
    runtime.capabilities = { cycleFactsV1: false };
    const tree = render();
    expect(buttonIsDisabled(tree, "Confirm delete period")).toBe(true);
    // Exercise the handler directly as well as its disabled UI affordance.
    await button(tree, "Confirm delete period")();
    expect(deletePeriod).not.toHaveBeenCalled();
    expect(textContent(render())).not.toContain("Period entry removed.");
  });

  it("renders partner-shared pain score and tags without exposing a private note", () => {
    runtime.timeline = [{
      date: "2026-10-19", phase: "unknown", type: "pain",
      pain: { score: 4, tags: ["cramps"], note: "private health detail" },
    }];
    runtime.access = "partner";

    const partnerTree = render();
    expect(textContent(partnerTree)).toContain("Pain 4/10 · Cramps");
    expect(textContent(partnerTree)).not.toContain("private health detail");

    runtime.access = "primary";
    expect(textContent(render())).toContain("private health detail");
  });

  it("keeps stale-authority deletion visible and retryable", async () => {
    runtime.periods = [{ ...openPeriod[0], _id: "event-open" }];
    runtime.timeline = [{
      date: "2026-10-20", phase: "menstruation", type: "period",
      period: { id: "event-open", startDate: "2026-10-20", certainty: "exact", source: "self", confirmationStatus: "confirmed", authorityVersion: 1, createdByName: "Alex", updatedByName: "Alex", createdByViewer: true, updatedByViewer: true, canCorrect: true },
    }];
    deletePeriod.mockRejectedValueOnce(new Error("STALE_AUTHORITY_VERSION"));
    await button(render(), "Delete period")();
    await button(render(), "Confirm delete period")();

    const result = render();
    expect(textContent(result)).toContain("This entry changed. Refresh history before correcting it.");
    expect(find(result, (element) => element.type === "Pressable" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === "Confirm delete period")).toBeDefined();
  });

  it("allows server-authorized partner corrections but never partner deletion", () => {
    runtime.access = "partner";
    runtime.periods = [{ ...openPeriod[0], _id: "event-open" }];
    runtime.timeline = [{
      date: "2026-10-20", phase: "menstruation", type: "period",
      period: { id: "event-open", startDate: "2026-10-20", certainty: "exact", source: "self", confirmationStatus: "confirmed", authorityVersion: 1, createdByName: "Alex", updatedByName: "Alex", createdByViewer: false, updatedByViewer: false, canCorrect: true },
    }];
    const tree = render();
    expect(find(tree, (element) => element.type === "Pressable" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === "Correct period")).toBeDefined();
    expect(find(tree, (element) => element.type === "Pressable" && (element.props as { accessibilityLabel?: string }).accessibilityLabel === "Delete period")).toBeUndefined();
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
    runtime.timeline = [{
      date: "2026-10-20", phase: "menstruation", type: "period",
      period: { id: "event-open", startDate: "2026-10-20", endDate: "2026-10-24", startCertainty: "approximate", endCertainty: "approximate", certainty: "approximate", source: "self", confirmationStatus: "confirmed", authorityVersion: 1, createdByName: "Alex", updatedByName: "Alex", createdByViewer: true, updatedByViewer: true, canCorrect: true },
    }];
    await button(render(), "Correct period")();
    let tree = render();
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
    runtime.timeline = [{
      date: "2026-10-20", phase: "menstruation", type: "period",
      period: { id: "event-open", startDate: "2026-10-20", endDate: "2026-10-24", startCertainty: "legacy_unknown", endCertainty: "approximate", certainty: "legacy_unknown", source: "self", confirmationStatus: "unreviewed", authorityVersion: 1, createdByName: "Alex", updatedByName: "Alex", createdByViewer: true, updatedByViewer: true, canCorrect: true },
    }];
    await button(render(), "Correct period")();
    await button(render(), "Save correction")();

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
    runtime.timeline = [{
      date: "2026-10-20", phase: "menstruation", type: "period",
      period: { id: "event-open", startDate: "2026-10-20", endDate: "2026-10-24", startCertainty: "approximate", endCertainty: "approximate", certainty: "approximate", source: "partner_assist", confirmationStatus: "confirmed", authorityVersion: 2, createdByName: "Alex", updatedByName: "Alex", createdByViewer: true, updatedByViewer: true, canCorrect: true },
    }];
    await button(render(), "Correct period")();
    checkbox(render(), "Confirm this start date is exact").onPress();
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
    const tree = render();

    expect(buttonIsDisabled(tree, "Confirm end")).toBe(true);
    expect(buttonIsDisabled(tree, "Save pain log")).toBe(true);
    expect(buttonIsDisabled(tree, "Correct period")).toBe(true);
    expect(dateField(tree, "Period end date").value).toBe("");
    await button(tree, "Confirm end")();
    await button(tree, "Save pain log")();
    expect(endSelf).not.toHaveBeenCalled();
    expect(startSelf).not.toHaveBeenCalled();
    expect(savePain).not.toHaveBeenCalled();

    runtime.account = { timeZone: "UTC" };
    runtime.periods = undefined;
    runtime.pain = [];
    const periodHistoryLoading = render();
    expect(buttonIsDisabled(periodHistoryLoading, "Save period")).toBe(true);
    await button(periodHistoryLoading, "Save period")();
    expect(startSelf).not.toHaveBeenCalled();
  });

  it("disables an open correction if the account timezone becomes unresolved before save", async () => {
    runtime.periods = openPeriod;
    await button(render(), "Correct period")();
    runtime.account = undefined;
    const tree = render();

    expect(buttonIsDisabled(tree, "Save correction")).toBe(true);
    await button(tree, "Save correction")();
    expect(updateSelf).not.toHaveBeenCalled();
  });

  it("uses the saved account calendar at a UTC date boundary", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-26T20:00:00.000Z"));
    runtime.account = { timeZone: "Asia/Kolkata" };
    expect(dateField(render(), "Period start date").value).toBe("2026-10-27");
  });

  it("requires a partner to enter a date instead of defaulting to the partner calendar", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-26T20:00:00.000Z"));
    runtime.access = "partner";
    runtime.account = { timeZone: "Pacific/Kiritimati" };
    const primaryToday = "2026-10-26";
    expect(localDate(new Date(), "Pacific/Kiritimati")).toBe("2026-10-27");
    expect(localDate(new Date(), "America/Los_Angeles")).toBe(primaryToday);

    let tree = render();
    expect(dateField(tree, "Period start date").value).toBe("");
    expect(buttonIsDisabled(tree, "Save period")).toBe(true);
    dateField(tree, "Period start date").onChange(primaryToday);
    tree = render();
    await button(tree, "Save period")();

    expect(startAssist).toHaveBeenCalledWith({ startDate: primaryToday, startCertainty: "exact" });
  });

  it("leaves partner-assisted picker bounds to the primary calendar while keeping primary bounds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-26T20:00:00.000Z"));
    runtime.access = "partner";
    runtime.account = { timeZone: "America/Los_Angeles" };

    let tree = render();
    expect(dateField(tree, "Period start date").maximumDate).toBeUndefined();
    expect(dateField(tree, "Optional period end date").maximumDate).toBeUndefined();

    runtime.periods = openPeriod;
    await button(render(), "Correct period")();
    tree = render();
    expect(dateField(tree, "Corrected period start date").maximumDate).toBeUndefined();
    expect(dateField(tree, "Corrected period end date").maximumDate).toBeUndefined();

    runtime.access = "primary";
    runtime.account = { timeZone: "Asia/Kolkata" };
    runtime.periods = [];
    tree = render();
    expect(dateField(tree, "Period start date").maximumDate).toBe("2026-10-27");
    expect(dateField(tree, "Optional period end date").maximumDate).toBe("2026-10-27");
  });
});
