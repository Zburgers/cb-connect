"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BellRing, Smartphone } from "lucide-react";

import { useWebPush } from "./useWebPush";

const DISMISS_KEY = "cb-connect-push-prompt-dismissed";

/**
 * Inbox card that makes Web Push discoverable: offer it on this device, show
 * the iPhone Home Screen step, or confirm it is on. Dismissible ("Not now").
 */
export default function PushPrompt() {
  const push = useWebPush();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    try { setDismissed(window.localStorage.getItem(DISMISS_KEY) === "1"); } catch { setDismissed(false); }
  }, []);

  if (!push.available || !push.support) return null;

  if (push.enabled) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm text-foreground/75" role="status">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[oklch(62%_0.14_150)]" />
        Push is on for this device.
        <Link href="/dashboard/settings" className="font-semibold text-primary underline-offset-4 hover:underline">Manage</Link>
      </p>
    );
  }
  if (dismissed) return null;

  const dismiss = () => {
    setDismissed(true);
    try { window.localStorage.setItem(DISMISS_KEY, "1"); } catch { /* private mode: dismiss for this visit only */ }
  };
  const needsHomeScreen = !push.support.supported && push.support.reason === "ios_needs_home_screen";
  if (!push.support.supported && !needsHomeScreen) return null;

  return (
    <aside aria-labelledby="push-prompt-title" className="relative overflow-hidden rounded-3xl border border-[var(--color-glass-border)] bg-[var(--color-glass)] p-5 shadow-sm">
      <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-[radial-gradient(closest-side,oklch(66%_0.12_24/0.35),transparent)]" />
      <div className="relative flex items-start gap-4">
        <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
          {needsHomeScreen ? <Smartphone className="h-5 w-5" /> : <BellRing className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="push-prompt-title" className="font-display text-xl text-foreground">
            {needsHomeScreen ? "Get notices on your iPhone" : "Get a gentle heads-up on this device"}
          </h2>
          <p className="mt-1 text-sm leading-6 text-foreground/75">
            {needsHomeScreen
              ? "Tap Share, then Add to Home Screen. Open CB Connect from your Home Screen and turn push on there."
              : "A short, private notice when something new lands here. Never message text or health details."}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {!needsHomeScreen ? (
              <button
                type="button"
                disabled={push.busy}
                onClick={() => void push.turnOn()}
                className="min-h-11 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60"
              >
                {push.busy ? "Turning on…" : "Turn on push"}
              </button>
            ) : null}
            <button
              type="button"
              onClick={dismiss}
              className="min-h-11 rounded-full px-4 text-sm font-semibold text-foreground/75 outline-none transition-colors hover:bg-[var(--color-glass-2)] focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Not now
            </button>
          </div>
          {push.message ? <p className="mt-3 text-sm text-foreground/75" role="status" aria-live="polite">{push.message}</p> : null}
        </div>
      </div>
    </aside>
  );
}
