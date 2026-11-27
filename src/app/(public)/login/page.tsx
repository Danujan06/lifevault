import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { authState } from "@/server/auth/session";
import { safeNext } from "@/server/auth/tokens";
import { devLoginAllowed, googleSignInConfigured } from "@/server/env";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  denied: "That Google account isn't allowed to use this LifeVault.",
  state: "The sign-in took too long or was interrupted. Please try again.",
  failed: "Google sign-in failed. Please try again.",
  not_configured: "Google sign-in isn't configured yet. See docs/SETUP-GOOGLE.md.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : undefined);
  const state = await authState(await cookies());
  if (state.session) redirect(next);

  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  const googleReady = googleSignInConfigured();

  return (
    <main className="pt-safe pb-safe flex min-h-dvh items-center justify-center px-6">
      <div className="w-full max-w-sm space-y-8 text-center">
        <div className="flex flex-col items-center gap-3">
          <BrandMark className="size-16" />
          <h1 className="text-2xl font-semibold tracking-tight">LifeVault</h1>
          <p className="text-muted-foreground text-sm">Your documents, payments and warranties, with reminders.</p>
        </div>

        {error && (
          <p role="alert" className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-sm">
            {error}
          </p>
        )}

        <div className="space-y-3">
          {googleReady ? (
            <Button asChild size="lg" className="h-12 w-full text-base">
              <a href={`/api/auth/google?next=${encodeURIComponent(next)}`}>
                <GoogleIcon />
                Sign in with Google
              </a>
            </Button>
          ) : (
            <p className="text-muted-foreground text-sm">Google sign-in is not configured on this server.</p>
          )}

          {devLoginAllowed() && (
            <form action="/api/auth/dev-login" method="post">
              <Button type="submit" variant="outline" size="lg" className="h-12 w-full text-base">
                Dev sign-in (local only)
              </Button>
            </form>
          )}
        </div>

        <p className="text-muted-foreground text-xs">Private app. Only the owner&apos;s Google account can sign in.</p>
      </div>
    </main>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.8l4-3z" />
      <path fill="#EA4335" d="M12 4.8c1.7 0 3.3.6 4.5 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z" />
    </svg>
  );
}
