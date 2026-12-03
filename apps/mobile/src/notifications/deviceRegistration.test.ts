import { describe, expect, it, vi } from "vitest";
import {
  ANDROID_PUSH_CHANNEL_ID,
  INSTALLATION_ID_KEY,
  disablePushOnThisDevice,
  enablePushOnThisDevice,
  getInstallationId,
  registerCurrentToken,
  type RegistrationDeps,
} from "./deviceRegistration";

function makeDeps(overrides: Partial<RegistrationDeps> = {}, permission = { granted: false, canAskAgain: true }) {
  const store = new Map<string, string>();
  const calls: string[] = [];
  const deps: RegistrationDeps = {
    platform: "android",
    environment: "synthetic",
    secureStore: {
      getItemAsync: async (key) => store.get(key) ?? null,
      setItemAsync: async (key, value) => {
        store.set(key, value);
      },
    },
    randomUUID: () => "0f8b6c1e-6a4e-4d1b-9a7e-3c2d1e0f9a8b",
    notifications: {
      setNotificationChannelAsync: vi.fn(async () => {
        calls.push("channel");
      }),
      getPermissionsAsync: vi.fn(async () => {
        calls.push("getPermissions");
        return permission;
      }),
      requestPermissionsAsync: vi.fn(async () => {
        calls.push("requestPermissions");
        permission = { granted: true, canAskAgain: true };
        return permission;
      }),
      getDevicePushTokenAsync: vi.fn(async () => {
        calls.push("token");
        return { type: "android", data: "fcm-token-1" };
      }),
    },
    channelImportance: 3,
    lockscreenPrivate: 0,
    register: vi.fn(async () => ({ registered: true })),
    unregister: vi.fn(async () => null),
    ...overrides,
  };
  return { deps, store, calls };
}

describe("G6 device registration", () => {
  it("creates the channel before prompting, then registers the token for this installation", async () => {
    const { deps, store, calls } = makeDeps();
    await expect(enablePushOnThisDevice(deps)).resolves.toEqual({ status: "enabled" });
    expect(calls).toEqual(["channel", "getPermissions", "requestPermissions", "getPermissions", "token"]);
    expect(deps.notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      ANDROID_PUSH_CHANNEL_ID,
      expect.objectContaining({ lockscreenVisibility: 0 }),
    );
    expect(deps.register).toHaveBeenCalledWith({
      installationId: "0f8b6c1e-6a4e-4d1b-9a7e-3c2d1e0f9a8b",
      platform: "android",
      transport: "fcm",
      environment: "synthetic",
      token: "fcm-token-1",
    });
    expect(store.get(INSTALLATION_ID_KEY)).toBe("0f8b6c1e-6a4e-4d1b-9a7e-3c2d1e0f9a8b");
  });

  it("never prompts or registers on iPhone", async () => {
    const { deps, calls } = makeDeps({ platform: "ios" });
    await expect(enablePushOnThisDevice(deps)).resolves.toEqual({ status: "unsupported" });
    await expect(registerCurrentToken(deps)).resolves.toEqual({ status: "unsupported" });
    expect(calls).toEqual([]);
    expect(deps.register).not.toHaveBeenCalled();
  });

  it("reports a denied permission without registering", async () => {
    const { deps } = makeDeps({
      notifications: {
        setNotificationChannelAsync: async () => undefined,
        getPermissionsAsync: async () => ({ granted: false, canAskAgain: false }),
        requestPermissionsAsync: async () => ({ granted: false, canAskAgain: false }),
        getDevicePushTokenAsync: async () => ({ type: "android", data: "x" }),
      },
    });
    await expect(enablePushOnThisDevice(deps)).resolves.toEqual({
      status: "permission_denied",
      canAskAgain: false,
    });
    expect(deps.register).not.toHaveBeenCalled();
  });

  it("background re-registration never prompts", async () => {
    const { deps, calls } = makeDeps();
    await expect(registerCurrentToken(deps)).resolves.toMatchObject({ status: "permission_denied" });
    expect(calls).not.toContain("requestPermissions");
  });

  it("keeps a stable installation ID and rejects a corrupted stored value", async () => {
    const { deps, store } = makeDeps();
    store.set(INSTALLATION_ID_KEY, "../bad id");
    await expect(getInstallationId(deps)).resolves.toBe("0f8b6c1e-6a4e-4d1b-9a7e-3c2d1e0f9a8b");
    await expect(getInstallationId({ ...deps, randomUUID: () => "different-uuid-value-0000" })).resolves.toBe(
      "0f8b6c1e-6a4e-4d1b-9a7e-3c2d1e0f9a8b",
    );
  });

  it("turning push off unregisters only an existing installation", async () => {
    const empty = makeDeps();
    await disablePushOnThisDevice(empty.deps);
    expect(empty.deps.unregister).not.toHaveBeenCalled();

    const existing = makeDeps();
    existing.store.set(INSTALLATION_ID_KEY, "0f8b6c1e-6a4e-4d1b-9a7e-3c2d1e0f9a8b");
    await disablePushOnThisDevice(existing.deps);
    expect(existing.deps.unregister).toHaveBeenCalledWith({
      installationId: "0f8b6c1e-6a4e-4d1b-9a7e-3c2d1e0f9a8b",
    });
  });
});
