import { beforeEach, describe, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { latestUnreadPartnerMessage, orderMessagesForDisplay } from "../partner/partnerAccess";

const runtime = vi.hoisted(() => ({
  hookIndex: 0,
  states: [] as unknown[],
  refs: [] as Array<{ current: unknown }>,
  mutationIndex: 0,
  mutations: [] as Array<(...args: never[]) => unknown>,
  connected: true,
  alert: vi.fn(),
  results: [] as unknown[],
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T,>(initial: T | (() => T)): [T, (value: T | ((previous: T) => T)) => void] => {
      const index = runtime.hookIndex++;
      if (runtime.states.length <= index) runtime.states[index] = typeof initial === "function" ? (initial as () => T)() : initial;
      return [runtime.states[index] as T, (value) => {
        runtime.states[index] = typeof value === "function" ? (value as (previous: T) => T)(runtime.states[index] as T) : value;
      }];
    },
    useRef: <T,>(initial: T) => {
      const index = runtime.hookIndex++;
      if (!runtime.refs[index]) runtime.refs[index] = { current: initial };
      return runtime.refs[index] as { current: T };
    },
    useCallback: <T,>(callback: T) => callback,
    useLayoutEffect: () => undefined,
    useEffect: () => undefined,
  };
});

vi.mock("react-native", () => ({
  Alert: { alert: (...args: unknown[]) => runtime.alert(...args) },
  AccessibilityInfo: { announceForAccessibility: () => undefined },
  Animated: {
    View: "AnimatedView",
    Value: class { value: number; constructor(value: number) { this.value = value; } setValue(value: number) { this.value = value; } },
    timing: () => ({ start: () => undefined }),
  },
  Easing: { out: () => undefined, cubic: undefined },
  KeyboardAvoidingView: "KeyboardAvoidingView",
  Platform: { OS: "android" },
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  StyleSheet: { create: (styles: object) => styles, hairlineWidth: 1 },
  Text: "Text",
  TextInput: "TextInput",
  View: "View",
  useWindowDimensions: () => ({ fontScale: 1, width: 390, height: 844 }),
}));


vi.mock("expo-router", () => ({ useFocusEffect: () => undefined }));
vi.mock("./ReactionPicker", () => ({ REACTIONS: ["💗", "✨", "🫶", "😂", "🥺", "🌙"], ReactionPicker: "ReactionPicker", ReactionBadges: "ReactionBadges" }));
vi.mock("convex/react", () => ({
  usePaginatedQuery: () => ({ results: runtime.results, status: "Exhausted", loadMore: vi.fn() }),
  useMutation: () => runtime.mutations[runtime.mutationIndex++],
  useConvexConnectionState: () => ({ isWebSocketConnected: runtime.connected }),
}));

import React from "react";
import { CoupleChat } from "./CoupleChat";
import { Chip } from "../../ui/bloom";

const mobileRoot = process.cwd().endsWith("/apps/mobile")
  ? process.cwd()
  : resolve(process.cwd(), "apps/mobile");

type Element = React.ReactElement<Record<string, unknown>>;

function renderChat(): Element[] {
  runtime.hookIndex = 0;
  runtime.mutationIndex = 0;
  const tree = CoupleChat({ relationshipGeneration: "membership-7" });
  const elements: Element[] = [];
  const visit = (node: React.ReactNode): void => {
    for (const child of React.Children.toArray(node)) {
      if (!React.isValidElement(child)) continue;
      const element = child as Element;
      elements.push(element);
      visit(element.props.children as React.ReactNode);
    }
  };
  visit(tree);
  return elements;
}

function button(elements: Element[], label: string): { onPress: () => unknown; disabled?: boolean } {
  const element = elements.find((item) => (item.type === "Pressable" || item.type === Chip) && item.props.accessibilityLabel === label);
  if (!element) throw new Error(`Missing button ${label}`);
  return element.props as { onPress: () => unknown; disabled?: boolean };
}

function input(elements: Element[]): {
  value: string;
  onChangeText: (value: string) => void;
} {
  const element = elements.find((item) => item.type === "TextInput");
  if (!element) throw new Error("Missing message composer");
  return element.props as { value: string; onChangeText: (value: string) => void };
}

const MESSAGE = { _id: "message-1", body: "Hi", createdAt: 1_700_000_000_000, isMine: false, senderName: "Sam", readAt: null, reactions: [] };

beforeEach(() => {
  runtime.hookIndex = 0;
  runtime.states = [];
  runtime.refs = [];
  runtime.mutationIndex = 0;
  runtime.connected = true;
  runtime.results = [];
  runtime.alert.mockReset();
  // Hook order in CoupleChat: send, react, clear, nudges.send, markDelivered, markReadThrough.
  runtime.mutations = [vi.fn().mockResolvedValue("message-1"), vi.fn().mockResolvedValue({}), vi.fn().mockResolvedValue({ clearedAt: 123 }), vi.fn().mockResolvedValue({}), vi.fn().mockResolvedValue({}), vi.fn().mockResolvedValue({})];
});

describe("mobile private chat pagination and receipts", () => {
  test("older pages append before newer messages in display order", () => {
    const newestFirst = ["page-1-newest", "page-1-older", "page-2-newest", "page-2-older"];
    expect(orderMessagesForDisplay(newestFirst)).toEqual([
      "page-2-older",
      "page-2-newest",
      "page-1-older",
      "page-1-newest",
    ]);
  });

  test("receipt advances only through the latest unread incoming message", () => {
    const messages = [
      { id: "newest-incoming", isMine: false, readAt: null },
      { id: "older-incoming", isMine: false, readAt: null },
    ];
    expect(latestUnreadPartnerMessage(messages, true)?.id).toBe("newest-incoming");
  });

  test("a newer outgoing message does not acknowledge an older unread incoming message", () => {
    expect(latestUnreadPartnerMessage([
      { id: "newest-mine", isMine: true, readAt: null },
      { id: "older-incoming", isMine: false, readAt: null },
    ], true)).toBeNull();
  });

  test("already-read incoming messages do not trigger another receipt", () => {
    expect(latestUnreadPartnerMessage([{ isMine: false, readAt: 123 }], true)).toBeNull();
  });

  test("scroll position gates read receipts and the initial view scrolls to latest", () => {
    const unread = [{ isMine: false, readAt: null }];
    expect(latestUnreadPartnerMessage(unread, false)).toBeNull();
    expect(latestUnreadPartnerMessage(unread, true)).toBe(unread[0]);
    const source = readFileSync(resolve(mobileRoot, "src/features/chat/CoupleChat.tsx"), "utf8");
    expect(source).toMatch(/scrollToEnd\(\{ animated: false \}\)/);
    expect(source).toMatch(/useLayoutEffect/);
    expect(source).toContain('import { useFocusEffect } from "expo-router"');
    expect(source).toMatch(/useFocusEffect\(useCallback\(\(\) => \{/);
    expect(source).not.toMatch(/useIsFocused/);
    expect(source).toMatch(/remaining <= 2/);
    expect(source).toMatch(/!unread \|\| !isAtBottomRef\.current/);
    expect(source).not.toMatch(/selectable/);
  });

  test("dedicated chat page keeps every conversation generation isolated", () => {
    const source = readFileSync(resolve(mobileRoot, "src/app/(app)/chat.tsx"), "utf8");
    expect(source).toContain('access === "primary" || access === "partner"');
    expect(source).toContain('guard?.couple?.role === access');
    expect(source).toContain('couple.role === access');
    expect(source).toContain('key={couple.relationshipGeneration}');
    expect(source).not.toMatch(/messages\.clear/);
  });

  test("chat distinguishes private ownership and uses the active theme surfaces", () => {
    const source = readFileSync(resolve(mobileRoot, "src/features/chat/CoupleChat.tsx"), "utf8");
    expect(source).toContain('message.isMine ? "You" : message.senderName');
    expect(source).toContain("backgroundColor: message.isMine ? palette.bubbleMine : palette.card");
    expect(source).toContain("borderColor: message.isMine ? palette.bubbleMine : palette.rule");
    // The composer follows the keyboard (iOS height/timing; Android resizes the window).
    expect(source).toContain('Keyboard.addListener("keyboardWillShow"');
    expect(source).toContain('Keyboard.addListener("keyboardDidShow"');
    expect(source).toContain("minHeight: 52");
    expect(source).toContain("hitSlop={8}");
  });
});

describe("mobile private chat composer interactions", () => {
  test("snapshots empty-thread actions and keyboard-safe composer semantics", () => {
    expect(renderChat().filter((element) => element.type === "Pressable" || element.type === "TextInput" || element.type === Chip).map((element) => ({ type: element.type === Chip ? "Chip" : element.type, role: element.props.accessibilityRole, label: element.props.accessibilityLabel, disabled: element.props.disabled, multiline: element.props.multiline, maxLength: element.props.maxLength }))).toMatchSnapshot();
  });

  test("nudge chips send a nudge without touching the draft or sending a message", () => {
    let elements = renderChat();

    const nudges = elements.find((element) => element.type === "ScrollView" &&
      (element.props as { horizontal?: boolean }).horizontal);
    expect(nudges?.props).toMatchObject({ keyboardShouldPersistTaps: "handled" });

    input(elements).onChangeText("Draft in progress");
    elements = renderChat();
    button(elements, "Send nudge: Thinking of you").onPress();
    elements = renderChat();

    expect(runtime.mutations[3]).toHaveBeenCalledWith({ emoji: "💗" });
    expect(input(elements).value).toBe("Draft in progress");
    expect(runtime.mutations[0]).not.toHaveBeenCalled();
  });

  test("nudges are disabled while offline (nothing is queued)", () => {
    runtime.connected = false;
    const elements = renderChat();
    expect(button(elements, "Send nudge: Thinking of you").disabled).toBe(true);
    expect(button(elements, "Send message").disabled).toBe(true);
  });

  test("a typed draft submits only after Send is pressed", () => {
    let elements = renderChat();
    input(elements).onChangeText("Thinking of you.");
    elements = renderChat();
    expect(runtime.mutations[0]).not.toHaveBeenCalled();
    button(elements, "Send message").onPress();

    expect(runtime.mutations[0]).toHaveBeenCalledWith({ body: "Thinking of you." });
  });

  test("the composer caps a draft at 500 characters and keeps it on screen", () => {
    let elements = renderChat();
    expect((elements.find((element) => element.type === "TextInput")!.props as { maxLength: number }).maxLength).toBe(500);
    input(elements).onChangeText("x".repeat(500));
    elements = renderChat();
    expect(input(elements).value).toBe("x".repeat(500));
    expect(button(elements, "Send message").disabled).toBe(false);
  });

  test("clear is only offered once there is a conversation", () => {
    expect(renderChat().some((element) => element.props.accessibilityLabel === "Clear chat")).toBe(false);
  });

  test("canceling clear confirmation leaves the thread unchanged", () => {
    runtime.results = [MESSAGE];
    const elements = renderChat();
    button(elements, "Clear chat").onPress();
    const [, , actions] = runtime.alert.mock.calls[0] as [string, string, Array<{ text: string; onPress?: () => void }>];
    actions[0].onPress?.();

    expect(runtime.mutations[2]).not.toHaveBeenCalled();
  });

  test("confirmed clear submits the generation shown by the active chat", () => {
    runtime.results = [MESSAGE];
    const elements = renderChat();
    button(elements, "Clear chat").onPress();
    const [, , actions] = runtime.alert.mock.calls[0] as [string, string, Array<{ text: string; onPress?: () => void }>];
    actions[1].onPress?.();

    expect(runtime.mutations[2]).toHaveBeenCalledWith({ relationshipGeneration: "membership-7" });
  });

  test("clear confirmation rejects a connection lost while the alert is open", () => {
    runtime.results = [MESSAGE];
    const elements = renderChat();
    button(elements, "Clear chat").onPress();
    const [, , actions] = runtime.alert.mock.calls[0] as [string, string, Array<{ text: string; onPress?: () => void }>];
    runtime.connected = false;
    renderChat();
    actions[1].onPress?.();
    const afterConfirm = renderChat();

    expect(runtime.mutations[2]).not.toHaveBeenCalled();
    expect(JSON.stringify(afterConfirm.map((element) => element.props.children))).toContain("Reconnect before clearing chat.");
  });
});
