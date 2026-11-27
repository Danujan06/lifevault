import type { Metadata } from "next";

export const metadata: Metadata = { title: "Offline" };
export const dynamic = "force-static";

/** Shown by the service worker when a page can't load. No data is ever cached offline. */
export default function OfflinePage() {
  return (
    <main className="pt-safe pb-safe flex min-h-dvh items-center justify-center px-6 text-center">
      <div className="max-w-sm space-y-3">
        <h1 className="text-xl font-semibold">You&apos;re offline</h1>
        <p className="text-muted-foreground text-sm">
          LifeVault doesn&apos;t keep your data on this device, so it needs a connection. Reconnect and try again.
        </p>
        {/* A full reload on purpose: this page may be served from the service worker cache without JS. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="text-primary inline-block text-sm font-medium underline underline-offset-4">
          Try again
        </a>
      </div>
    </main>
  );
}
