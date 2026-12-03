import { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { useRouter } from "expo-router";
import { useMutation } from "convex/react";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { api } from "../convex/api";
import {
  peekInstallationId,
  registerCurrentToken,
  registerToken,
  type PushEnvironment,
  type RegistrationDeps,
} from "./deviceRegistration";
import { createResponseDeduper, targetForResponse } from "./notificationLinks";

export const pushEnvironment: PushEnvironment =
  process.env.EXPO_PUBLIC_MOBILE_ENVIRONMENT === "production" ? "production" : "synthetic";

const secureStore = {
  getItemAsync: (key: string) => SecureStore.getItemAsync(key),
  setItemAsync: (key: string, value: string) => SecureStore.setItemAsync(key, value),
};

/** Show foreground notices as a banner; the fixed copy is already generic. */
if (Platform.OS === "android") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export function usePushRegistrationDeps(): RegistrationDeps {
  const register = useMutation(api.mutations.pushDevices.registerMyPushInstallation);
  const unregister = useMutation(api.mutations.pushDevices.unregisterMyPushInstallation);
  return useMemo(
    () => ({
      platform: Platform.OS,
      environment: pushEnvironment,
      secureStore,
      randomUUID: () => Crypto.randomUUID(),
      notifications: {
        setNotificationChannelAsync: (id, channel) =>
          Notifications.setNotificationChannelAsync(id, channel as Notifications.NotificationChannelInput),
        getPermissionsAsync: () => Notifications.getPermissionsAsync(),
        requestPermissionsAsync: () => Notifications.requestPermissionsAsync(),
        getDevicePushTokenAsync: () => Notifications.getDevicePushTokenAsync(),
      },
      channelImportance: Notifications.AndroidImportance.DEFAULT,
      lockscreenPrivate: Notifications.AndroidNotificationVisibility.PRIVATE,
      register: (args) => register(args),
      unregister: (args) => unregister(args),
    }),
    [register, unregister],
  );
}

export function useInstallationId(): string | null | undefined {
  const [id, setId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void peekInstallationId({ secureStore }).then((value) => {
      if (active) setId(value);
    });
    return () => {
      active = false;
    };
  }, []);
  return id;
}

/** Best-effort: stop push to this device for the current user before sign-out. */
export async function unregisterBeforeSignOut(
  unregister: (args: { installationId: string }) => Promise<unknown>,
): Promise<void> {
  if (Platform.OS !== "android") return;
  try {
    const installationId = await peekInstallationId({ secureStore });
    if (installationId) await unregister({ installationId });
  } catch {
    // Server-side ownership rechecks remain the backstop.
  }
}

/**
 * Mounted inside the authenticated, access-resolved app. Keeps this device's
 * token current (rotation, app resume) without ever prompting, and routes
 * notification taps to the authorized inbox.
 */
export function PushRuntime({ deviceRegistered }: { deviceRegistered: boolean }) {
  const deps = usePushRegistrationDeps();
  const router = useRouter();
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const dedupe = useRef(createResponseDeduper()).current;

  useEffect(() => {
    if (Platform.OS !== "android" || !deviceRegistered) return;
    void registerCurrentToken(depsRef.current).catch(() => undefined);
    const tokenSubscription = Notifications.addPushTokenListener((token) => {
      if (typeof token.data === "string") void registerToken(depsRef.current, token.data).catch(() => undefined);
    });
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void registerCurrentToken(depsRef.current).catch(() => undefined);
    });
    return () => {
      tokenSubscription.remove();
      appStateSubscription.remove();
    };
  }, [deviceRegistered]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const target = targetForResponse(response, Notifications.DEFAULT_ACTION_IDENTIFIER);
      if (!target || !response || !dedupe(response.notification.request.identifier)) return;
      router.navigate(target.href);
      // Clear only after the authorized inbox transition has been requested.
      void Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => undefined);
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    };
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, [router, dedupe]);

  return null;
}
