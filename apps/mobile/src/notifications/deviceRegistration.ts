/**
 * G6 device push registration. Permission is requested only from an explicit
 * user action in Settings. The token is a destination, never an identity: the
 * signed-in Convex session decides who owns it.
 */

export const ANDROID_PUSH_CHANNEL_ID = "relationship_updates";
export const INSTALLATION_ID_KEY = "cb.push.installationId.v1";
const INSTALLATION_ID_PATTERN = /^[A-Za-z0-9-]{16,64}$/;

export type PushEnvironment = "synthetic" | "production";

export type RegistrationDeps = {
  platform: "android" | "ios" | "web" | string;
  environment: PushEnvironment;
  secureStore: {
    getItemAsync(key: string): Promise<string | null>;
    setItemAsync(key: string, value: string): Promise<void>;
  };
  randomUUID(): string;
  notifications: {
    setNotificationChannelAsync(id: string, channel: Record<string, unknown>): Promise<unknown>;
    getPermissionsAsync(): Promise<{ granted: boolean; canAskAgain?: boolean }>;
    requestPermissionsAsync(): Promise<{ granted: boolean; canAskAgain?: boolean }>;
    getDevicePushTokenAsync(): Promise<{ type: string; data: unknown }>;
  };
  channelImportance: number;
  lockscreenPrivate: number;
  register(args: {
    installationId: string;
    platform: "android";
    transport: "fcm";
    environment: PushEnvironment;
    token: string;
  }): Promise<unknown>;
  unregister(args: { installationId: string }): Promise<unknown>;
};

/** Native remote push exists only on Android in this gate (no APNs on the free iPhone build). */
export function isNativePushSupported(platform: string): boolean {
  return platform === "android";
}

export async function getInstallationId(
  deps: Pick<RegistrationDeps, "secureStore" | "randomUUID">,
): Promise<string> {
  const stored = await deps.secureStore.getItemAsync(INSTALLATION_ID_KEY);
  if (stored && INSTALLATION_ID_PATTERN.test(stored)) return stored;
  const created = deps.randomUUID();
  if (!INSTALLATION_ID_PATTERN.test(created)) throw new Error("Invalid generated installation ID");
  await deps.secureStore.setItemAsync(INSTALLATION_ID_KEY, created);
  return created;
}

/** Reads the existing ID without creating one (for queries and sign-out cleanup). */
export async function peekInstallationId(
  deps: Pick<RegistrationDeps, "secureStore">,
): Promise<string | null> {
  const stored = await deps.secureStore.getItemAsync(INSTALLATION_ID_KEY);
  return stored && INSTALLATION_ID_PATTERN.test(stored) ? stored : null;
}

export async function ensureAndroidChannel(deps: RegistrationDeps): Promise<void> {
  if (deps.platform !== "android") return;
  // Android 13+ shows the permission prompt only after a channel exists.
  await deps.notifications.setNotificationChannelAsync(ANDROID_PUSH_CHANNEL_ID, {
    name: "Relationship updates",
    description: "Connection, message and nudge notices. No message text is shown.",
    importance: deps.channelImportance,
    lockscreenVisibility: deps.lockscreenPrivate,
    showBadge: true,
  });
}

export type EnableResult =
  | { status: "enabled" }
  | { status: "unsupported" }
  | { status: "permission_denied"; canAskAgain: boolean }
  | { status: "token_unavailable" };

/**
 * Called only from the user's tap on "Turn on push for this device".
 */
export async function enablePushOnThisDevice(deps: RegistrationDeps): Promise<EnableResult> {
  if (!isNativePushSupported(deps.platform)) return { status: "unsupported" };
  await ensureAndroidChannel(deps);
  let permission = await deps.notifications.getPermissionsAsync();
  if (!permission.granted) permission = await deps.notifications.requestPermissionsAsync();
  if (!permission.granted) {
    return { status: "permission_denied", canAskAgain: permission.canAskAgain !== false };
  }
  return await registerCurrentToken(deps);
}

/** Re-sends the current token (app start, token rotation). Never prompts. */
export async function registerCurrentToken(deps: RegistrationDeps): Promise<EnableResult> {
  if (!isNativePushSupported(deps.platform)) return { status: "unsupported" };
  const permission = await deps.notifications.getPermissionsAsync();
  if (!permission.granted) {
    return { status: "permission_denied", canAskAgain: permission.canAskAgain !== false };
  }
  let token: unknown;
  try {
    token = (await deps.notifications.getDevicePushTokenAsync()).data;
  } catch {
    return { status: "token_unavailable" };
  }
  if (typeof token !== "string" || token.length === 0) return { status: "token_unavailable" };
  return await registerToken(deps, token);
}

export async function registerToken(deps: RegistrationDeps, token: string): Promise<EnableResult> {
  if (!isNativePushSupported(deps.platform)) return { status: "unsupported" };
  const installationId = await getInstallationId(deps);
  await deps.register({
    installationId,
    platform: "android",
    transport: "fcm",
    environment: deps.environment,
    token,
  });
  return { status: "enabled" };
}

export async function disablePushOnThisDevice(
  deps: Pick<RegistrationDeps, "secureStore" | "unregister">,
): Promise<void> {
  const installationId = await peekInstallationId(deps);
  if (installationId) await deps.unregister({ installationId });
}
