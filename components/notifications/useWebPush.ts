"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/convex/_generated/api";
import {
  base64UrlToUint8Array,
  getBrowserInstallationId,
  peekBrowserInstallationId,
  webPushSupport,
} from "./webPushClient";

export const PUSH_PURPOSE_LABELS: Record<string, string> = {
  partner_linked: "Connection updates",
  partner_message: "Message activity",
  partner_nudge: "Nudges",
  partner_chat_cleared: "Chat cleared",
  connected_since_updated: "Connected-since changes",
};

type Support = ReturnType<typeof webPushSupport>;
type PushPurposeArg = Parameters<ReturnType<typeof useMutation<typeof api.mutations.pushDevices.setMyPushPreference>>>[0]["purpose"];

/**
 * G6.10 Web Push for this browser, shared by Settings and the Inbox prompt.
 * Permission is requested only from an explicit tap; nothing prompts on load.
 * On iPhone this works only from the Home Screen app (iOS 16.4+).
 */
export function useWebPush() {
  const { isAuthenticated } = useConvexAuth();
  const [installationId, setInstallationId] = useState<string | null | undefined>(undefined);
  const [support, setSupport] = useState<Support | null>(null);
  const state = useQuery(
    api.queries.pushDevices.getMyPushState,
    !isAuthenticated || installationId === undefined
      ? "skip"
      : installationId
        ? { installationId }
        : {},
  );
  const register = useMutation(api.mutations.pushDevices.registerMyPushInstallation);
  const unregister = useMutation(api.mutations.pushDevices.unregisterMyPushInstallation);
  const setPushPreference = useMutation(api.mutations.pushDevices.setMyPushPreference);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setInstallationId(peekBrowserInstallationId());
    setSupport(webPushSupport());
  }, []);

  // Keep an existing subscription current on every launch (iOS has no
  // pushsubscriptionchange event). Never prompts.
  useEffect(() => {
    if (!state?.available || !state.deviceRegistered || !state.environment || !installationId) return;
    if (!support?.supported || Notification.permission !== "granted") return;
    void (async () => {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      const json = subscription?.toJSON();
      if (!json?.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;
      await register({
        installationId,
        platform: "web",
        transport: "webpush",
        environment: state.environment!,
        token: json.endpoint,
        webPushKeys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      });
    })().catch(() => undefined);
  }, [state?.available, state?.deviceRegistered, state?.environment, installationId, support?.supported, register]);

  const turnOn = useCallback(async () => {
    if (!state?.webPushPublicKey) return;
    setBusy(true);
    setMessage("");
    try {
      if (!state.environment) throw new Error("unavailable");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage("Notifications are blocked for this site. Allow them in your browser or iPhone Settings.");
        return;
      }
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToUint8Array(state.webPushPublicKey),
        }));
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error("subscription");
      const id = getBrowserInstallationId();
      await register({
        installationId: id,
        platform: "web",
        transport: "webpush",
        environment: state.environment,
        token: json.endpoint,
        webPushKeys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      });
      setInstallationId(id);
      setMessage("Push is on for this device.");
    } catch {
      setMessage("Push couldn't be turned on here. Try again.");
    } finally {
      setBusy(false);
    }
  }, [register, state?.environment, state?.webPushPublicKey]);

  const turnOff = useCallback(async () => {
    setBusy(true);
    setMessage("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      await (await registration?.pushManager.getSubscription())?.unsubscribe();
      if (installationId) await unregister({ installationId });
      setMessage("Push is off for this device.");
    } catch {
      setMessage("Push couldn't be turned off. Try again.");
    } finally {
      setBusy(false);
    }
  }, [installationId, unregister]);

  const setPurpose = useCallback((purpose: PushPurposeArg, pushEnabled: boolean) => {
    void setPushPreference({ purpose, pushEnabled }).catch(() =>
      setMessage("That setting couldn't be saved."),
    );
  }, [setPushPreference]);

  return {
    /** False until the server says push is configured for this deployment. */
    available: Boolean(state?.available && state.webPushPublicKey && support),
    support,
    enabled: state?.deviceRegistered === true,
    purposes: state?.purposes ?? [],
    busy,
    message,
    turnOn,
    turnOff,
    setPurpose,
  };
}
