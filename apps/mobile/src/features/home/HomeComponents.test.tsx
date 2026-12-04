import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({
  access: "primary" as string,
  connection: true,
  account: { timeZone: "UTC" } as { timeZone?: string } | null | undefined,
  painHistory: [] as Array<{ date: string; painScore: number; tags?: readonly string[]; note?: string }>,
  presence: undefined as { isPresent: boolean; expiresAt: number } | undefined,
  latest: null as null | { _id: string; senderName: string; message: string; emoji: string; createdAt: number },
  queries: [] as unknown[],
  mutations: [] as ReturnType<typeof vi.fn>[],
  state: [] as unknown[],
  cursor: 0,
  formDate: "",
  memoized: [] as Array<{ dependencies: readonly unknown[]; value: unknown } | undefined>,
  effectDependencies: [] as Array<readonly unknown[] | undefined>,
  runEffects: false,
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useContext: () => runtime.access,
    useEffect: (effect: () => void, dependencies?: readonly unknown[]) => {
      const index = runtime.cursor++;
      if (!runtime.runEffects || !dependencies) return;
      const previous = runtime.effectDependencies[index];
      const changed = !previous || previous.length !== dependencies.length ||
        dependencies.some((dependency, dependencyIndex) => !Object.is(dependency, previous[dependencyIndex]));
      if (changed) {
        runtime.effectDependencies[index] = dependencies;
        effect();
      }
    },
    useMemo: (factory: () => unknown, dependencies: readonly unknown[]) => {
      const index = runtime.cursor++;
      const previous = runtime.memoized[index];
      const changed = !previous || previous.dependencies.length !== dependencies.length ||
        dependencies.some((dependency, dependencyIndex) => !Object.is(dependency, previous.dependencies[dependencyIndex]));
      if (changed) runtime.memoized[index] = { dependencies, value: factory() };
      return runtime.memoized[index]!.value;
    },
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
  AccessibilityInfo: { announceForAccessibility: () => undefined },
  Platform: { OS: "android", Version: 34 },
  Pressable: "Pressable",
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
  Text: "Text",
  TextInput: "TextInput",
  View: "View",
}));

vi.mock("convex/react", () => ({
  useConvexConnectionState: () => ({ isWebSocketConnected: runtime.connection }),
  useQuery: () => runtime.queries.shift(),
  useMutation: () => runtime.mutations.shift(),
}));

import React from "react";
import { HomeNudges, NudgeReceivedCard } from "./HomeNudges";
import { mobileColors } from "../../theme/tokens";
import { getPainCheckInSubmission, HomePainCheckIn } from "./HomePainCheckIn";
import { HomeSupport } from "./HomeSupport";

function find(
  node: React.ReactNode,
  predicate: (element: React.ReactElement) => boolean,
): React.ReactElement | undefined {
  for (const child of React.Children.toArray(node)) {
    if (!React.isValidElement(child)) continue;
    if (predicate(child)) return child;
    if (typeof child.type === "function") {
      const nested = find(
        (child.type as (props: Record<string, unknown>) => React.ReactNode)(
          child.props as Record<string, unknown>,
        ),
        predicate,
      );
      if (nested) return nested;
    }
    const nested = find(
      (child.props as { children?: React.ReactNode }).children,
      predicate,
    );
    if (nested) return nested;
  }
}

function textContent(node: React.ReactNode): string {
  return React.Children.toArray(node).map((child) => React.isValidElement(child)
    ? textContent((child.props as { children?: React.ReactNode }).children)
    : String(child)).join("");
}

function renderFunctionComponents(node: React.ReactNode): React.ReactNode {
  return React.Children.map(node, (child) => {
    if (!React.isValidElement(child)) return child;
    if (typeof child.type === "function") {
      return renderFunctionComponents(
        (child.type as (props: Record<string, unknown>) => React.ReactNode)(
          child.props as Record<string, unknown>,
        ),
      );
    }
    return React.cloneElement(
      child,
      undefined,
      renderFunctionComponents((child.props as { children?: React.ReactNode }).children),
    );
  });
}

function pressable(tree: React.ReactNode, label: string): React.ReactElement {
  const found = find(tree, (element) =>
    element.type === "Pressable" &&
    (element.props as { accessibilityLabel?: string }).accessibilityLabel === label,
  );
  if (!found) throw new Error(`Missing Pressable: ${label}`);
  return found;
}

function renderPain(dark = false) {
  runtime.cursor = 0;
  runtime.runEffects = true;
  const date = (runtime.state[0] as string | null) ?? new Date().toISOString().slice(0, 10);
  if (runtime.formDate && runtime.formDate !== date) {
    // The real form is keyed by source date; discard its old-day draft state.
    runtime.state = runtime.state.slice(0, 2);
  }
  runtime.formDate = date;
  runtime.queries = [runtime.account, runtime.painHistory];
  runtime.mutations = [savePain];
  return renderFunctionComponents(HomePainCheckIn({ dark }));
}

function renderNudges() {
  runtime.cursor = 0;
  runtime.runEffects = false;
  runtime.queries = [];
  runtime.mutations = [sendNudge];
  return renderFunctionComponents(HomeNudges({ dark: false }));
}

function renderReceivedNudge() {
  runtime.cursor = 0;
  runtime.runEffects = false;
  runtime.queries = [runtime.latest];
  runtime.mutations = [sendNudge, markSeen];
  return renderFunctionComponents(NudgeReceivedCard({ palette: mobileColors.light }));
}

const savePain = vi.fn().mockResolvedValue({ logId: "pain", created: true });
const sendNudge = vi.fn().mockResolvedValue({ nudgeId: "sent" });
const markSeen = vi.fn().mockResolvedValue({ success: true });

describe("Home native interactions", () => {
  beforeEach(() => {
    runtime.access = "primary";
    runtime.connection = true;
    runtime.account = { timeZone: "UTC" };
    runtime.painHistory = [];
    runtime.presence = { isPresent: false, expiresAt: 0 };
    runtime.latest = null;
    runtime.state = [];
    runtime.cursor = 0;
    runtime.formDate = "";
    runtime.memoized = [];
    runtime.effectDependencies = [];
    runtime.runEffects = false;
    for (const mutation of [savePain, sendNudge, markSeen]) {
      mutation.mockReset().mockResolvedValue({ success: true });
    }
  });

  afterEach(() => vi.useRealTimers());

  it("saves, edits, and clears the private pain note", async () => {
    let tree = renderPain();
    expect(textContent(tree)).toContain("Your partner only sees pain if you choose to share it.");
    const note = find(tree, (element) => element.type === "TextInput" &&
      (element.props as { accessibilityLabel?: string }).accessibilityLabel === "Pain note, optional");
    expect(note).toBeDefined();
    expect((note!.props as { placeholder: string }).placeholder).toBe("A private note for your history (optional)");
    (note!.props as { onChangeText: (value: string) => void }).onChangeText("Need a quieter evening");
    tree = renderPain();
    await (pressable(tree, "Save today’s signal").props as { onPress: () => void }).onPress();
    await Promise.resolve();
    expect(savePain).toHaveBeenLastCalledWith(expect.objectContaining({ note: "Need a quieter evening" }));

    const edited = find(renderPain(), (element) => element.type === "TextInput" &&
      (element.props as { accessibilityLabel?: string }).accessibilityLabel === "Pain note, optional");
    (edited!.props as { onChangeText: (value: string) => void }).onChangeText("Updated privately");
    tree = renderPain();
    await (pressable(tree, "Save today’s signal").props as { onPress: () => void }).onPress();
    await Promise.resolve();
    expect(savePain).toHaveBeenLastCalledWith(expect.objectContaining({ note: "Updated privately" }));

    const cleared = find(renderPain(), (element) => element.type === "TextInput" &&
      (element.props as { accessibilityLabel?: string }).accessibilityLabel === "Pain note, optional");
    (cleared!.props as { onChangeText: (value: string) => void }).onChangeText("");
    tree = renderPain();
    await (pressable(tree, "Save today’s signal").props as { onPress: () => void }).onPress();
    await Promise.resolve();
    expect(savePain.mock.calls.at(-1)?.[0]).not.toHaveProperty("note");
  });

  it("preserves edited check-in values when the parent rerenders for a theme change", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-28T09:00:00.000Z"));
    runtime.painHistory = [{
      date: "2026-10-28",
      painScore: 6,
      tags: ["cramps"],
      note: "Saved note",
    }];

    let tree = renderPain();
    (pressable(tree, "Rough: Needs active care").props as { onPress: () => void }).onPress();
    tree = renderPain();
    (pressable(tree, "Add Head pressure").props as { onPress: () => void }).onPress();
    tree = renderPain();
    const note = find(tree, (element) => element.type === "TextInput" &&
      (element.props as { accessibilityLabel?: string }).accessibilityLabel === "Pain note, optional");
    (note!.props as { onChangeText: (value: string) => void }).onChangeText("Unsaved theme-safe note");

    // Simulate a parent rerender that receives an equivalent newly allocated query row.
    runtime.painHistory = runtime.painHistory.map((record) => ({ ...record }));
    tree = renderPain(true);
    expect((pressable(tree, "Rough: Needs active care").props as { accessibilityState: { selected: boolean } }).accessibilityState.selected).toBe(true);
    expect((pressable(tree, "Remove Head pressure").props as { accessibilityState: { selected: boolean } }).accessibilityState.selected).toBe(true);
    const preservedNote = find(tree, (element) => element.type === "TextInput" &&
      (element.props as { accessibilityLabel?: string }).accessibilityLabel === "Pain note, optional");
    expect(preservedNote?.props).toMatchObject({ value: "Unsaved theme-safe note" });

    await (pressable(tree, "Save today’s signal").props as { onPress: () => void }).onPress();
    await Promise.resolve();
    expect(savePain).toHaveBeenCalledWith({
      date: "2026-10-28",
      timeZone: "UTC",
      painScore: 8,
      tags: ["cramps", "headache"],
      note: "Unsaved theme-safe note",
    });
  });

  it("keeps pain writes disabled when the account timezone is missing", async () => {
    runtime.account = {};
    const tree = renderPain();
    expect(textContent(tree)).toContain("Account timezone is unavailable");
    expect(savePain).not.toHaveBeenCalled();
  });

  it("requests the new date instead of submitting a draft from before midnight", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-27T23:59:59.000Z"));
    const tree = renderPain();
    const save = pressable(tree, "Save today’s signal").props as { onPress: () => void };
    vi.setSystemTime(new Date("2026-10-28T00:00:01.000Z"));
    save.onPress();
    await Promise.resolve();
    expect(savePain).not.toHaveBeenCalled();
    expect(runtime.state[0]).toBe("2026-10-28");
  });

  it("refreshes the authoritative new-day check-in before saving after midnight", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-27T23:59:59.000Z"));
    runtime.painHistory = [{
      date: "2026-10-27",
      painScore: 8,
      tags: ["cramps"],
      note: "Yesterday’s private note",
    }];

    const yesterdayForm = renderPain();
    vi.setSystemTime(new Date("2026-10-28T00:00:01.000Z"));
    await (pressable(yesterdayForm, "Save today’s signal").props as { onPress: () => void }).onPress();
    expect(savePain).not.toHaveBeenCalled();

    runtime.painHistory = [{
      date: "2026-10-28",
      painScore: 2,
      tags: ["fatigue"],
      note: "Today’s private note",
    }];
    const refreshedForm = renderPain();
    expect(textContent(refreshedForm)).toContain("Today’s check-in is ready");
    expect(textContent(refreshedForm)).toContain("2/10");
    const refreshedNote = find(refreshedForm, (element) => element.type === "TextInput" &&
      (element.props as { accessibilityLabel?: string }).accessibilityLabel === "Pain note, optional");
    expect(refreshedNote?.props).toMatchObject({ value: "Today’s private note" });

    await (pressable(refreshedForm, "Save today’s signal").props as { onPress: () => void }).onPress();
    await Promise.resolve();
    expect(savePain).toHaveBeenCalledWith({
      date: "2026-10-28",
      timeZone: "UTC",
      painScore: 2,
      tags: ["fatigue"],
      note: "Today’s private note",
    });
  });

  it("returns refresh instead of stale values when a draft date no longer matches today", () => {
    expect(getPainCheckInSubmission({
      sourceDate: "2026-10-27",
      currentDate: "2026-10-28",
      timeZone: "UTC",
      score: 8,
      tags: ["cramps"],
      note: "Yesterday’s private note",
    })).toEqual({ kind: "refresh", date: "2026-10-28" });
  });

  it("keeps phase nutrition hidden with current unapproved defaults", () => {
    runtime.cursor = 0;
    runtime.mutations = [vi.fn()];
    const tree = HomeSupport({
      dark: false,
      data: {
        hasData: true,
        isPartnerView: false,
        cycleStateV1: { status: "estimated" } as never,
        cycleStateV1Exposed: true,
        partnerPredictionV2Exposed: false,
        partnerPredictionV2CanEnsureSnapshot: false,
        nutritionTipsPhase: "follicular",
        nutritionTips: [{ _id: "tip", foodItem: "Oats", reasoning: "Gentle" }],
      },
    });
    expect(textContent(tree)).not.toContain("Gentle nourishment ideas");
    expect(textContent(tree)).not.toContain("Oats");
  });

  it("does not expose a private pain note to a partner when the server hides shared pain", () => {
    runtime.cursor = 0;
    runtime.mutations = [vi.fn()];
    const tree = HomeSupport({
      dark: false,
      data: {
        hasData: true,
        isPartnerView: true,
        cycleStateV1: null,
        cycleStateV1Exposed: false,
        partnerPredictionV2Exposed: false,
        partnerPredictionV2CanEnsureSnapshot: false,
        painData: null,
      },
    });
    expect(textContent(tree)).toContain("Pain signal is private");
    expect(textContent(tree)).not.toContain("private note");
    expect(textContent(tree)).not.toContain("Pain note, optional");
  });

  it("allows nudges while the partner is away and sends only the picked care", async () => {
    // Presence no longer gates sending: a linked, online user can always send care.
    let tree = renderNudges();
    const option = pressable(tree, "Thinking of you");
    expect((option.props as { accessibilityRole?: string }).accessibilityRole).toBe("radio");
    (option.props as { onPress: () => void }).onPress();
    tree = renderNudges();
    expect((pressable(tree, "Thinking of you").props as { accessibilityState: { selected: boolean } }).accessibilityState.selected).toBe(true);
    const send = pressable(tree, "Send");
    expect((send.props as { disabled: boolean }).disabled).toBe(false);
    await (send.props as { onPress: () => void }).onPress();
    expect(sendNudge).toHaveBeenCalledWith({ emoji: "💗" });
  });

  it("does not send nudges while offline", () => {
    runtime.connection = false;
    const tree = renderNudges();
    expect((pressable(tree, "Send").props as { disabled: boolean }).disabled).toBe(true);
    expect(textContent(tree)).toContain("Offline.");
  });

  it("keeps dismiss on a received nudge independently accessible and does not reply", async () => {
    runtime.latest = { _id: "nudge", senderName: "Sam Rivers", message: "Thinking of you", emoji: "💗", createdAt: Date.now() };
    const tree = renderReceivedNudge();
    expect(textContent(tree)).toContain("Sam is thinking of you");
    const dismiss = pressable(tree, "Dismiss");
    expect((dismiss.props as { accessibilityRole?: string }).accessibilityRole).toBe("button");
    await (dismiss.props as { onPress: () => void }).onPress();
    expect(markSeen).toHaveBeenCalledWith({ nudgeId: "nudge" });
    expect(sendNudge).not.toHaveBeenCalled();
  });

  it("shows no received-nudge card when unlinked", () => {
    runtime.access = "unlinked_primary";
    runtime.latest = { _id: "nudge", senderName: "Sam", message: "Thinking of you", emoji: "💗", createdAt: Date.now() };
    expect(renderReceivedNudge()).toBeNull();
  });
});
