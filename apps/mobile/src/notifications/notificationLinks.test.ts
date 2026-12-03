import { describe, expect, it } from "vitest";
import {
  INBOX_HREF,
  createResponseDeduper,
  parseNotificationData,
  targetForResponse,
} from "./notificationLinks";

const DEFAULT = "expo.modules.notifications.actions.DEFAULT";

function response(data: unknown, actionIdentifier = DEFAULT) {
  return { actionIdentifier, notification: { request: { identifier: "n1", content: { data } } } };
}

describe("G6 notification links", () => {
  it("always targets the authenticated inbox with only an opaque ID and allowlisted route", () => {
    expect(parseNotificationData({ cbInboxItemId: "k57abc_1-2", route: "messages", title: "x" })).toEqual({
      href: INBOX_HREF,
      inboxItemId: "k57abc_1-2",
      route: "messages",
    });
  });

  it.each([
    [null],
    ["string"],
    [[1, 2]],
    [{ cbInboxItemId: "../../etc/passwd", route: "messages" }],
    [{ cbInboxItemId: "https://evil.example", route: "settings" }],
    [{ cbInboxItemId: "k57", route: "periods" }],
    [{ cbInboxItemId: 42, route: "pain" }],
  ])("falls back to the plain inbox for %o", (data) => {
    const target = parseNotificationData(data);
    expect(target.href).toBe(INBOX_HREF);
    if (data && typeof data === "object" && !Array.isArray(data) && (data as { cbInboxItemId?: unknown }).cbInboxItemId === "k57") {
      expect(target.route).toBeNull();
    } else {
      expect(target.inboxItemId).toBeNull();
    }
  });

  it("ignores non-default actions and missing responses", () => {
    expect(targetForResponse(null, DEFAULT)).toBeNull();
    expect(targetForResponse(response({ cbInboxItemId: "k1" }, "dismiss"), DEFAULT)).toBeNull();
    expect(targetForResponse(response({ cbInboxItemId: "k1", route: "settings" }), DEFAULT)).toMatchObject({
      inboxItemId: "k1",
      route: "settings",
    });
  });

  it("handles a cold-start tap and the live listener only once", () => {
    const dedupe = createResponseDeduper();
    expect(dedupe("n1")).toBe(true);
    expect(dedupe("n1")).toBe(false);
    expect(dedupe("n2")).toBe(true);
  });
});
