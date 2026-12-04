import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Inbox } from "./Inbox";

const inboxMocks = vi.hoisted(() => ({
  available: false as boolean | undefined,
  paginationArgs: undefined as unknown,
  results: [] as unknown[],
  mutationIndex: 0,
  mutationCalls: [] as Array<{ kind: "read" | "dismiss"; args: unknown }>,
  pressables: [] as Array<{ label?: string; onPress?: () => void; onLongPress?: () => void }>,
  alerts: [] as Array<{ title: string; message: string; actions: Array<{ text: string; onPress?: () => void }> }>,
  routes: [] as string[],
}));

vi.mock("convex/react", () => ({
  useQuery: () => inboxMocks.available,
  usePaginatedQuery: (_query: unknown, args: unknown) => {
    inboxMocks.paginationArgs = args;
    return { results: inboxMocks.results, status: "Exhausted", loadMore: () => undefined };
  },
  // Inbox calls useMutation for markMyInboxItemRead, then dismissMyInboxItem, on every render.
  useMutation: () => {
    const kind = inboxMocks.mutationIndex++ % 2 === 0 ? "read" as const : "dismiss" as const;
    return async (args: unknown) => {
      inboxMocks.mutationCalls.push({ kind, args });
      return null;
    };
  },
}));

vi.mock("expo-router", () => ({ useRouter: () => ({ push: (route: string) => inboxMocks.routes.push(route), canGoBack: () => false, back: () => undefined }) }));

vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  const native = (tag: string) => ({
    children,
    accessibilityRole,
    accessibilityLabel,
  }: {
    children?: React.ReactNode;
    accessibilityRole?: string;
    accessibilityLabel?: string;
  }) => createElement(tag, { role: accessibilityRole, "aria-label": accessibilityLabel }, children);
  return {
    ActivityIndicator: ({ accessibilityLabel }: { accessibilityLabel?: string }) =>
      createElement("span", { "aria-label": accessibilityLabel }),
    Alert: { alert: (title: string, message: string, actions: Array<{ text: string; onPress?: () => void }>) => inboxMocks.alerts.push({ title, message, actions }) },
    KeyboardAvoidingView: native("section"),
    Platform: { OS: "android" },
    Pressable: ({ children, accessibilityLabel, onPress, onLongPress }: {
      children?: React.ReactNode;
      accessibilityLabel?: string;
      onPress?: () => void;
      onLongPress?: () => void;
    }) => {
      inboxMocks.pressables.push({ label: accessibilityLabel, onPress, onLongPress });
      return createElement("button", { "aria-label": accessibilityLabel }, children);
    },
    ScrollView: native("main"),
    StyleSheet: { create: <T,>(styles: T) => styles, hairlineWidth: 1, absoluteFill: {} },
    Text: native("span"),
    useColorScheme: () => "light",
    View: native("div"),
    useWindowDimensions: () => ({ fontScale: 1, width: 390, height: 844 }),
  };
});

const source = readFileSync(new URL("./Inbox.tsx", import.meta.url), "utf8");
const route = readFileSync(new URL("../../app/(app)/notifications.tsx", import.meta.url), "utf8");

const MESSAGE_ROW = "Unread. Message activity. Open your partner space to view your messages.";

function render(): string {
  inboxMocks.mutationIndex = 0;
  inboxMocks.pressables = [];
  return renderToStaticMarkup(<Inbox />);
}
function press(label: string, kind: "onPress" | "onLongPress" = "onPress") {
  const target = inboxMocks.pressables.find((item) => item.label === label);
  if (!target?.[kind]) throw new Error(`Missing ${kind} for ${label}`);
  target[kind]!();
}

describe("mobile notification inbox contract", () => {
  it("skips disabled pagination and hides stale results across OFF → ON → OFF", () => {
    inboxMocks.results = [{
      itemId: "stale-item",
      eventType: "partner_message.v1",
      templateVersion: "g4-static-v1",
      route: "messages",
      state: "current",
      createdAt: 1,
    }];

    inboxMocks.available = false;
    let markup = render();
    expect(inboxMocks.paginationArgs).toBe("skip");
    expect(markup).toContain("Your inbox isn’t available for this account right now.");
    // The inbox is in-app only; push is configured separately.
    expect(markup).toContain("Push is set up in You.");
    expect(markup).not.toContain("Message activity");

    inboxMocks.available = true;
    markup = render();
    expect(inboxMocks.paginationArgs).toEqual({});
    expect(markup).toContain("Message activity");
    expect(markup).toContain(`aria-label="${MESSAGE_ROW}"`);
    expect(markup).toContain("aria-label=\"Mark all as read\"");

    inboxMocks.available = false;
    markup = render();
    expect(inboxMocks.paginationArgs).toBe("skip");
    expect(markup).not.toContain("Message activity");
  });

  it("uses bounded reactive pagination and supports read, dismiss, and continuation", () => {
    expect(source).toContain("api.queries.notifications.getMyInboxAvailability");
    expect(source).toContain('available === true ? {} : "skip"');
    expect(source).toContain("available === true\n    ? items.results.filter");
    expect(source).toContain("initialNumItems: 20");
    expect(source).toContain("markMyInboxItemRead");
    expect(source).toContain("dismissMyInboxItem");
    expect(source).toContain("items.loadMore(20)");
    expect(source).toContain('"/(app)/settings"');
    expect(source).toContain('"/(app)/partner"');
    expect(source).toContain('"/(app)/chat"');
    expect(source).toContain("You’re all caught up.");
    expect(source).not.toContain("Gate 6");
    // Opening an unread item marks it read; removal needs a confirmation.
    expect(source).toContain("if (isInboxItemUnread(item)) void markRead({ itemId: item.itemId as never })");
    expect(source).toContain('Alert.alert("Remove this update?"');
    expect(source).toContain("() => dismiss({ itemId: item.itemId as never })");
    expect(source).toContain('accessibilityHint="Opens it. Long press to remove."');
    expect(source).toContain('opacity: pressed || busyItem === item.itemId ? 0.6 : 1');
    expect(source).toContain('available === true && items.status !== "LoadingFirstPage" && visibleItems.length === 0');
  });

  it("calls the existing read and dismiss mutations and opens the matching destinations", () => {
    inboxMocks.available = true;
    inboxMocks.results = [
      {
        itemId: "message-item",
        eventType: "partner_message.v1",
        templateVersion: "g4-static-v1",
        route: "messages",
        state: "current",
        createdAt: 1,
      },
      {
        itemId: "nudge-item",
        eventType: "partner_nudge.v1",
        templateVersion: "g4-static-v1",
        route: "messages",
        state: "current",
        createdAt: 2,
      },
      {
        itemId: "connection-item",
        eventType: "partner_linked.v1",
        templateVersion: "g4-static-v1",
        route: "settings",
        state: "current",
        createdAt: 3,
      },
    ];
    inboxMocks.mutationCalls = [];
    inboxMocks.alerts = [];
    inboxMocks.routes = [];
    render();

    // Long press asks first; cancelling leaves the item.
    press(MESSAGE_ROW, "onLongPress");
    expect(inboxMocks.alerts).toHaveLength(1);
    expect(inboxMocks.alerts[0]!.title).toBe("Remove this update?");
    inboxMocks.alerts[0]!.actions.find((action) => action.text === "Cancel")?.onPress?.();
    expect(inboxMocks.mutationCalls).toEqual([]);
    inboxMocks.alerts[0]!.actions.find((action) => action.text === "Remove")!.onPress!();
    expect(inboxMocks.mutationCalls).toEqual([{ kind: "dismiss", args: { itemId: "message-item" } }]);

    inboxMocks.mutationCalls = [];
    press(MESSAGE_ROW);
    expect(inboxMocks.mutationCalls).toEqual([{ kind: "read", args: { itemId: "message-item" } }]);
    press("Unread. A nudge is ready. Open your partner space to see your nudge.");
    press("Unread. Connection update. Review your connection settings.");
    expect(inboxMocks.routes).toEqual(["/(app)/chat", "/(app)/partner", "/(app)/settings"]);
  });

  it("marks every unread item read from the header action", async () => {
    inboxMocks.available = true;
    inboxMocks.results = [
      { itemId: "a", eventType: "partner_message.v1", templateVersion: "g4-static-v1", route: "messages", state: "current", createdAt: 1 },
      { itemId: "b", eventType: "partner_message.v1", templateVersion: "g4-static-v1", route: "messages", state: "current", createdAt: 2, readAt: 3 },
    ];
    inboxMocks.mutationCalls = [];
    render();
    press("Mark all as read");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(inboxMocks.mutationCalls).toEqual([{ kind: "read", args: { itemId: "a" } }]);
  });

  it("keeps read state explicit and action controls reachable in large-text layouts", () => {
    inboxMocks.available = true;
    // createdAt is relative to now so the "5 min ago" label stays stable in the snapshot.
    inboxMocks.results = [{ itemId: "read-item", eventType: "partner_message.v1", templateVersion: "g4-static-v1", route: "messages", state: "current", createdAt: Date.now() - 5 * 60_000, readAt: Date.now() }];
    const markup = render();
    expect(markup).not.toContain("Unread");
    expect(markup).not.toContain("Mark all as read");
    expect(markup).toContain("aria-label=\"Message activity. Open your partner space to view your messages.\"");
    expect(markup).toMatchSnapshot();
    // Text scales through the shared BloomText primitive; rows stay at least 64pt tall (38pt tile + 2×13 padding).
    expect(source).toContain('import { BloomText as Text } from "../../components/BloomText"');
    expect(source).toContain("row: { flexDirection: \"row\", gap: 12, paddingVertical: 13");
    expect(source).toContain("size={38}");
  });

  it("does not query inbox content unless the server-derived active role is available", () => {
    expect(route).toContain('access === "primary" || access === "partner" || access === "unlinked_primary" ? <Inbox />');
    expect(route).toContain('accessibilityRole="alert"');
    expect(route).toContain('accessibilityRole="header"');
    expect(route).toContain("In-app notifications are unavailable right now.");
    expect(source).not.toMatch(/console\.(log|error|warn)|error\.message/i);
  });
});
