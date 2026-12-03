/** G6.10 browser-side Web Push helpers (pure where possible, for tests). */

export const BROWSER_INSTALLATION_KEY = "cb.push.installationId.v1";
const INSTALLATION_ID_PATTERN = /^[A-Za-z0-9-]{16,64}$/;

export function base64UrlToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function peekBrowserInstallationId(storage: StorageLike | undefined = safeLocalStorage()): string | null {
  const value = storage?.getItem(BROWSER_INSTALLATION_KEY) ?? null;
  return value && INSTALLATION_ID_PATTERN.test(value) ? value : null;
}

export function getBrowserInstallationId(
  storage: StorageLike | undefined = safeLocalStorage(),
  randomUUID: () => string = () => crypto.randomUUID(),
): string {
  const existing = peekBrowserInstallationId(storage);
  if (existing) return existing;
  const created = randomUUID();
  if (!INSTALLATION_ID_PATTERN.test(created)) throw new Error("Invalid installation ID");
  storage?.setItem(BROWSER_INSTALLATION_KEY, created);
  return created;
}

function safeLocalStorage(): StorageLike | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export type WebPushSupport =
  | { supported: true; isIos: boolean }
  | { supported: false; isIos: boolean; reason: "ios_needs_home_screen" | "unsupported" };

export function detectWebPushSupport(env: {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
}): WebPushSupport {
  const isIos =
    /iPhone|iPad|iPod/.test(env.userAgent) ||
    (/Macintosh/.test(env.userAgent) && env.maxTouchPoints > 1);
  const apis = env.hasServiceWorker && env.hasPushManager && env.hasNotification;
  if (isIos && (!env.standalone || !apis)) {
    return { supported: false, isIos, reason: "ios_needs_home_screen" };
  }
  return apis ? { supported: true, isIos } : { supported: false, isIos, reason: "unsupported" };
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function webPushSupport(): WebPushSupport {
  if (typeof window === "undefined") return { supported: false, isIos: false, reason: "unsupported" };
  return detectWebPushSupport({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    standalone: isStandaloneDisplay(),
    hasServiceWorker: "serviceWorker" in navigator,
    hasPushManager: "PushManager" in window,
    hasNotification: "Notification" in window,
  });
}
