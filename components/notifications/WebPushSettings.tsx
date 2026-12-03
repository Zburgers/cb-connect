"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";

import GlassPanel from "@/components/common/GlassPanel";
import { api } from "@/convex/_generated/api";
import {
  base64UrlToUint8Array,
  getBrowserInstallationId,
  peekBrowserInstallationId,
  webPushSupport,
} from "./webPushClient";

const PURPOSE_LABELS: Record<string, string> = {
  partner_linked: "Connection updates",
  partner_message: "Message activity",
  partner_nudge: "Nudges",
  partner_chat_cleared: "Chat cleared",
  connected_since_updated: "Connected-since changes",
};

type Support = ReturnType<typeof webPushSupport>;

/**
 * G6.10 Web Push opt-in. On iPhone this works only when CB Connect is opened
 * from the Home Screen (iOS 16.4+). Permission is requested only from the
 * button tap; nothing is prompted on page load.
 */
export default function WebPushSettings() {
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

  if (!state?.available || !state.webPushPublicKey || !support) return null;
  const { webPushPublicKey, environment } = state;

  const turnOn = async () => {
    setBusy(true);
    setMessage("");
    try {
      if (!environment) throw new Error("unavailable");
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
          applicationServerKey: base64UrlToUint8Array(webPushPublicKey),
        }));
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error("subscription");
      const id = getBrowserInstallationId();
      await register({
        installationId: id,
        platform: "web",
        transport: "webpush",
        environment,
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
  };

  const turnOff = async () => {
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
  };

  return (
    <GlassPanel variant="quiet" className="space-y-4 p-6">
      <h2 className="text-lg font-semibold text-foreground">Push notifications</h2>
      <p className="text-sm text-foreground/75">
        Push shows a short generic notice, like &ldquo;Message activity&rdquo;, never message text, names or health
        details. The inbox stays the source of truth.
      </p>
      {!support.supported ? (
        <p className="text-sm text-foreground/75" role="status">
          {support.reason === "ios_needs_home_screen"
            ? "On iPhone, push works from the Home Screen app: tap Share, then Add to Home Screen, open CB Connect from there and come back to Settings."
            : "This browser doesn't support push notifications."}
        </p>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void (state.deviceRegistered ? turnOff() : turnOn())}
          className="rounded-full border border-border px-4 py-2 text-sm font-medium text-foreground disabled:opacity-50"
        >
          {state.deviceRegistered ? "Turn off push on this device" : "Turn on push on this device"}
        </button>
      )}
      <div className="space-y-2">
        {state.purposes.map((preference) => (
          <label key={preference.purpose} className="flex items-center justify-between gap-4 text-sm text-foreground">
            <span>{PURPOSE_LABELS[preference.purpose] ?? preference.purpose}</span>
            <input
              type="checkbox"
              role="switch"
              aria-label={`Push: ${PURPOSE_LABELS[preference.purpose] ?? preference.purpose}`}
              checked={preference.pushEnabled}
              disabled={busy}
              onChange={(event) =>
                void setPushPreference({ purpose: preference.purpose, pushEnabled: event.target.checked }).catch(() =>
                  setMessage("That setting couldn't be saved."),
                )
              }
            />
          </label>
        ))}
      </div>
      {message ? (
        <p className="text-sm text-foreground/75" role="status" aria-live="polite">
          {message}
        </p>
      ) : null}
    </GlassPanel>
  );
}
