"use client";

import GlassPanel from "@/components/common/GlassPanel";
import { PUSH_PURPOSE_LABELS, useWebPush } from "./useWebPush";

/**
 * G6.10 Web Push opt-in, styled to sit beside the in-app preferences.
 * On iPhone this works only when CB Connect is opened from the Home Screen
 * (iOS 16.4+). Permission is requested only from the button tap.
 */
export default function WebPushSettings() {
  const push = useWebPush();
  if (!push.available || !push.support) return null;
  const { support } = push;

  return (
    <GlassPanel variant="quiet" className="p-6">
      <section aria-labelledby="web-push-heading" className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="web-push-heading" className="text-lg font-semibold text-foreground">Push notifications</h2>
            <p className="mt-1 text-sm leading-6 text-foreground/75">
              Push shows a short generic notice, like &ldquo;Message activity&rdquo;, never message text, names or health
              details. The inbox stays the source of truth.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold ${push.enabled ? "bg-[oklch(62%_0.12_150/0.16)] text-foreground" : "bg-foreground/5 text-foreground/70"}`}
          >
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${push.enabled ? "bg-[oklch(62%_0.14_150)]" : "bg-foreground/30"}`} />
            {push.enabled ? "On for this device" : "Off on this device"}
          </span>
        </div>

        {!support.supported ? (
          <p className="rounded-2xl border border-[var(--color-glass-border)] bg-[var(--color-glass)] p-4 text-sm leading-6 text-foreground/80" role="status">
            {support.reason === "ios_needs_home_screen"
              ? "On iPhone, push works from the Home Screen app: tap Share, then Add to Home Screen, open CB Connect from there and come back to Settings."
              : "This browser doesn't support push notifications."}
          </p>
        ) : (
          <button
            type="button"
            disabled={push.busy}
            onClick={() => void (push.enabled ? push.turnOff() : push.turnOn())}
            className={`min-h-11 rounded-full px-5 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60 ${push.enabled ? "border border-foreground/15 text-foreground hover:bg-[var(--color-glass-2)]" : "bg-primary text-primary-foreground hover:opacity-90"}`}
          >
            {push.enabled ? "Turn off push on this device" : "Turn on push on this device"}
          </button>
        )}

        {push.purposes.length > 0 ? (
          <div className="space-y-3">
            {push.purposes.map((preference) => {
              const label = PUSH_PURPOSE_LABELS[preference.purpose] ?? preference.purpose;
              const id = `push-${preference.purpose}`;
              return (
                <article key={preference.purpose} className="rounded-2xl border border-[var(--color-glass-border)] bg-[var(--color-glass)] p-4">
                  <div className="flex items-center justify-between gap-4">
                    <label htmlFor={id} className="cursor-pointer text-sm font-semibold text-foreground">{label}</label>
                    <input
                      id={id}
                      type="checkbox"
                      role="switch"
                      aria-label={`Push: ${label}`}
                      checked={preference.pushEnabled}
                      disabled={push.busy}
                      onChange={(event) => push.setPurpose(preference.purpose, event.target.checked)}
                      className="h-4 w-4 shrink-0 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    />
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}

        {push.message ? (
          <p className="text-sm text-foreground/75" role="status" aria-live="polite">{push.message}</p>
        ) : null}
      </section>
    </GlassPanel>
  );
}
