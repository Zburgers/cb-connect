import { describe, expect, test } from "vitest";

import {
  BROWSER_INSTALLATION_KEY,
  base64UrlToUint8Array,
  detectWebPushSupport,
  getBrowserInstallationId,
  peekBrowserInstallationId,
} from "./webPushClient";

const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15";
const apis = { hasServiceWorker: true, hasPushManager: true, hasNotification: true };

describe("G6.10 Web Push client", () => {
  test("iPhone needs the Home Screen app; standalone iPhone and desktop browsers are supported", () => {
    expect(detectWebPushSupport({ userAgent: iphone, maxTouchPoints: 5, standalone: false, ...apis })).toEqual({
      supported: false,
      isIos: true,
      reason: "ios_needs_home_screen",
    });
    expect(detectWebPushSupport({ userAgent: iphone, maxTouchPoints: 5, standalone: true, ...apis })).toEqual({
      supported: true,
      isIos: true,
    });
    expect(
      detectWebPushSupport({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/140", maxTouchPoints: 0, standalone: false, ...apis }),
    ).toEqual({ supported: true, isIos: false });
    expect(
      detectWebPushSupport({
        userAgent: "Mozilla/5.0 (X11; Linux x86_64)",
        maxTouchPoints: 0,
        standalone: false,
        hasServiceWorker: false,
        hasPushManager: false,
        hasNotification: false,
      }),
    ).toEqual({ supported: false, isIos: false, reason: "unsupported" });
  });

  test("an iPadOS desktop user agent with touch counts as iOS", () => {
    expect(
      detectWebPushSupport({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 5, standalone: false, ...apis }),
    ).toMatchObject({ isIos: true, supported: false });
  });

  test("installation IDs are stable per browser profile and corrupted values are replaced", () => {
    const map = new Map<string, string>([[BROWSER_INSTALLATION_KEY, "<script>"]]);
    const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    expect(peekBrowserInstallationId(storage)).toBeNull();
    const id = getBrowserInstallationId(storage, () => "0f8b6c1e-6a4e-4d1b-9a7e-3c2d1e0f9a8b");
    expect(id).toBe("0f8b6c1e-6a4e-4d1b-9a7e-3c2d1e0f9a8b");
    expect(getBrowserInstallationId(storage, () => "ffffffff-ffff-4fff-8fff-ffffffffffff")).toBe(id);
  });

  test("decodes a base64url VAPID public key to 65 raw bytes", () => {
    const key = "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM";
    const bytes = base64UrlToUint8Array(key);
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(0x04);
  });
});
