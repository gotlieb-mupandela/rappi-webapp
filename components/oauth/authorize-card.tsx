"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Eye, Lock, Mail, ShieldCheck, SquarePen, X } from "lucide-react";
import { GoogleSignInButton } from "@/components/google-sign-in";
import { useLocale } from "@/components/locale-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isGoogleIdentityConfigured } from "@/lib/auth/google-identity";
import { authCallbackUrl } from "@/lib/auth/session";
import type { AiClientBrand } from "@/lib/mcp/oauth-clients";
import { isNativeApp } from "@/lib/native";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { AiClientIcon } from "./ai-client-icon";

const OAUTH_RETURN_COOKIE = "rappi_oauth_return";

function oauthReturnCookieAttrs(): string {
  if (typeof window === "undefined") return "path=/oauth; samesite=lax";
  const host = window.location.hostname.toLowerCase();
  const domain =
    host === "rappisportshub.com" || host.endsWith(".rappisportshub.com")
      ? "; domain=.rappisportshub.com"
      : "";
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  return `path=/oauth; samesite=lax${domain}${secure}`;
}

export type AuthorizeCardProps = {
  brand: AiClientBrand;
  userEmail: string | null;
  scopes: string[];
  previewMode?: boolean;
  oauthParams: {
    client_id: string;
    redirect_uri: string;
    state: string;
    code_challenge: string;
    code_challenge_method: string;
    scope: string;
    resource: string;
  };
};

/**
 * Distraction-free RAPPI Sports Hub OAuth 2.1 sign-in & consent screen (Option A).
 * Signed-out users see Google sign-in front and center with a subtle
 * "Continue with email" link that swaps cleanly to the email/password view.
 * Strictly scoped to personal shopping, cart, wishlist, and own orders.
 */
export function AuthorizeCard({
  brand,
  userEmail,
  previewMode = false,
  oauthParams,
}: AuthorizeCardProps) {
  const router = useRouter();
  const { market } = useLocale();
  const [busy, setBusy] = useState<"allow" | "deny" | "google" | "login" | "signout" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  const [emailView, setEmailView] = useState(false);
  const [googleUnavailable, setGoogleUnavailable] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const nativeApp = useSyncExternalStore(
    () => () => {},
    isNativeApp,
    () => false,
  );

  const configured = isSupabaseConfigured();
  const useGoogleIdentity =
    configured && isGoogleIdentityConfigured() && !nativeApp && !userEmail && !googleUnavailable;

  // Clear any leftover redirect-return cookie once we're back on the real authorize URL.
  useEffect(() => {
    if (typeof document !== "undefined" && document.cookie.includes(`${OAUTH_RETURN_COOKIE}=`)) {
      document.cookie = `${OAUTH_RETURN_COOKIE}=; max-age=0; ${oauthReturnCookieAttrs()}`;
    }
  }, []);

  const permissions = [
    {
      icon: Eye,
      title: "Browse RAPPI & your orders",
      body: "Search products, live per-size stock, prices in NAD, your orders, invoices, laybys and returns.",
    },
    {
      icon: SquarePen,
      title: "Shop & manage your account",
      body: "Manage your cart, wishlist, addresses and preferences. Place orders, cancel unshipped orders and request returns, always after you confirm.",
    },
    {
      icon: ShieldCheck,
      title: "Private & protected",
      body: "Limited strictly to your own account. No admin access, no other customers' data, and it never charges your card: you pay yourself on the secure DPO Pay page or by EFT.",
    },
  ];

  async function onGoogleCredential(idToken: string, nonce: string) {
    if (!configured) {
      setError("Sign-in is not configured in this environment.");
      return;
    }
    setBusy("google");
    setError(null);
    try {
      const { error: authErr } = await createClient().auth.signInWithIdToken({
        provider: "google",
        token: idToken,
        nonce,
      });
      if (authErr) {
        setError(authErr.message || "Could not sign in with Google.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not sign in with Google right now. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function handleGoogleRedirect() {
    if (!configured) {
      setError("Sign-in is not configured in this environment.");
      return;
    }
    setBusy("google");
    setError(null);
    try {
      const query = typeof window !== "undefined" ? window.location.search : "";
      if (query.startsWith("?") && typeof document !== "undefined") {
        document.cookie = `${OAUTH_RETURN_COOKIE}=${encodeURIComponent(query)}; max-age=600; ${oauthReturnCookieAttrs()}`;
      }
      const supabase = createClient();
      const native = isNativeApp();
      const { data, error: authErr } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: authCallbackUrl("/oauth/authorize?resume=1"),
          skipBrowserRedirect: native,
          queryParams: { prompt: "select_account" },
        },
      });
      if (authErr) {
        setError(authErr.message);
        setBusy(null);
        return;
      }
      if (native && data.url) {
        const { Browser } = await import("@capacitor/browser");
        await Browser.open({ url: data.url });
        setBusy(null);
      }
    } catch {
      setError("Could not start Google sign-in right now. Please try again.");
      setBusy(null);
    }
  }

  async function handleEmailSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!configured) {
      setError("Sign-in is not configured in this environment.");
      return;
    }
    setBusy("login");
    setError(null);
    try {
      const supabase = createClient();
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authErr) {
        setError(authErr.message);
      } else {
        router.refresh();
      }
    } catch {
      setError("Could not sign in right now. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function handleSwitchAccount() {
    if (previewMode) {
      setPreviewNote("Preview mode: would sign out and return to Google sign-in.");
      return;
    }
    setBusy("signout");
    setError(null);
    try {
      await createClient().auth.signOut();
      router.refresh();
    } catch {
      setError("Could not sign out right now.");
    } finally {
      setBusy(null);
    }
  }

  async function submitDecision(decision: "allow" | "deny") {
    if (previewMode) {
      setPreviewNote(
        decision === "allow"
          ? `Preview mode: would approve ${brand.name} and return to ${brand.returnHost}.`
          : `Preview mode: would deny ${brand.name} and return access_denied.`,
      );
      return;
    }
    setBusy(decision);
    setError(null);
    try {
      const res = await fetch("/oauth/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, ...oauthParams }),
      });
      const json = (await res.json()) as { redirectTo?: string; error?: string };
      if (!res.ok || !json.redirectTo) {
        setError(json.error ?? "Authorization could not be completed.");
        setBusy(null);
        return;
      }
      window.location.assign(json.redirectTo);
    } catch {
      setError("Could not reach the RAPPI authorization server.");
      setBusy(null);
    }
  }

  return (
    <div className="flex min-h-dvh flex-1 flex-col items-center justify-center bg-[radial-gradient(circle_at_20%_0%,rgba(88,184,44,0.07),transparent_45%),#f6f7f6] px-4 py-10 sm:px-6">
      {userEmail ? (
        <div className="w-full max-w-[420px] rounded-[20px] border border-black/[0.09] bg-white px-7 pt-9 pb-7 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.10),0_2px_6px_rgba(0,0,0,0.04)] sm:px-8">
          <div className="flex flex-col items-center text-center">
            <BrandPair brand={brand} />
            <h1 className="mt-5 font-[family-name:var(--font-oswald)] text-[1.9rem] font-bold uppercase leading-[1.05] tracking-tight text-[var(--text-secondary)]">
              Allow {brand.name} to use RAPPI?
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[var(--muted)]">
              Signed in as{" "}
              <strong className="font-semibold text-[var(--text)]">{userEmail}</strong>.{" "}
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleSwitchAccount()}
                className="underline decoration-black/20 underline-offset-4 transition-colors hover:text-[var(--text)]"
              >
                Switch
              </button>
            </p>
          </div>

          {error ? <ErrorBanner message={error} /> : null}
          {previewNote ? <PreviewBanner message={previewNote} /> : null}

          <ul className="mt-6 space-y-3.5 text-left">
            {permissions.map((perm) => {
              const Icon = perm.icon;
              return (
                <li key={perm.title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-muted)] text-[var(--accent-bright)]">
                    <Icon className="h-4 w-4" strokeWidth={2} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-snug text-[var(--text)]">
                      {perm.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                      {perm.body}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-7 flex flex-col gap-2.5">
            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={busy !== null}
              onClick={() => void submitDecision("allow")}
            >
              {busy === "allow" ? (
                "Authorizing…"
              ) : (
                <>
                  Allow {brand.name}
                  <ArrowRight className="h-4 w-4" strokeWidth={2.2} aria-hidden />
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="w-full"
              disabled={busy !== null}
              onClick={() => void submitDecision("deny")}
            >
              {busy === "deny" ? "Cancelling…" : "Deny"}
            </Button>
          </div>

          <CardFooter returnHost={brand.returnHost} />
        </div>
      ) : emailView ? (
        <div className="w-full max-w-[380px] rounded-[20px] border border-black/[0.09] bg-white px-7 pt-7 pb-7 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.10),0_2px_6px_rgba(0,0,0,0.04)] sm:px-8">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setEmailView(false);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] transition-colors hover:text-[var(--text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            <span>Back</span>
          </button>

          <div className="mt-4 flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/rappi-mark-dark.png"
              alt="RAPPI Sports Hub"
              className="h-6 w-6 object-contain"
            />
            <h1 className="font-[family-name:var(--font-oswald)] text-[1.45rem] font-bold uppercase leading-none tracking-tight text-[var(--text-secondary)]">
              Sign in with email
            </h1>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
            Connecting <strong className="font-semibold text-[var(--text)]">{brand.name}</strong> to
            your RAPPI account.
          </p>

          {error ? <ErrorBanner message={error} /> : null}

          <form onSubmit={(e) => void handleEmailSignIn(e)} className="mt-5 space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="oauth-email">Email</Label>
              <Input
                id="oauth-email"
                type="email"
                autoComplete="username"
                placeholder="you@example.com"
                autoFocus
                className="h-11"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="oauth-password">Password</Label>
              <Input
                id="oauth-password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                className="h-11"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>
            <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy !== null}>
              {busy === "login" ? "Signing in…" : "Sign in & connect"}
            </Button>
          </form>
        </div>
      ) : (
        <div className="w-full max-w-[400px] rounded-[20px] border border-black/[0.09] bg-white px-7 pt-9 pb-7 text-center shadow-[0_12px_32px_-12px_rgba(0,0,0,0.10),0_2px_6px_rgba(0,0,0,0.04)] sm:px-8">
          <div className="flex flex-col items-center">
            <BrandPair brand={brand} />
            <h1 className="mt-5 font-[family-name:var(--font-oswald)] text-[1.95rem] font-bold uppercase leading-[1.05] tracking-tight text-[var(--text-secondary)]">
              Connect {brand.name} to RAPPI
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[var(--muted)]">
              Sign in to your RAPPI account.
              <br />
              Returns to{" "}
              <strong className="font-semibold text-[var(--text)]">{brand.returnHost}</strong>.
            </p>
          </div>

          {error ? <ErrorBanner message={error} /> : null}

          {useGoogleIdentity ? (
            <GoogleSignInButton
              locale={market === "eu" ? "fr" : "en"}
              disabled={busy !== null}
              onCredential={onGoogleCredential}
              onUnavailable={() => setGoogleUnavailable(true)}
            />
          ) : (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleGoogleRedirect()}
              className="mt-7 flex h-12 w-full items-center justify-center gap-2.5 rounded-full border border-black/15 bg-white px-5 text-sm font-semibold text-[var(--text)] shadow-[0_2px_5px_rgba(0,0,0,0.05)] transition hover:bg-[#f9fafb] active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
            >
              <GoogleMark />
              <span>{busy === "google" ? "Connecting to Google…" : "Continue with Google"}</span>
            </button>
          )}

          <div className="mt-3.5 text-center">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => {
                setError(null);
                setEmailView(true);
              }}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 px-3 text-[12.5px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--text)]"
            >
              <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="underline decoration-black/20 underline-offset-4 hover:decoration-current">
                Continue with email
              </span>
            </button>
          </div>

          <CardFooter />
        </div>
      )}
    </div>
  );
}

function BrandPair({ brand }: { brand: AiClientBrand }) {
  return (
    <div className="inline-flex items-center gap-3 rounded-full border border-black/[0.07] bg-[#f9fafb] px-4 py-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/rappi-mark-dark.png"
        alt="RAPPI Sports Hub"
        className="h-[26px] w-[26px] object-contain"
      />
      <X className="h-3.5 w-3.5 text-[var(--muted-2)]" strokeWidth={2.2} aria-hidden />
      <span className="flex h-6 w-6 items-center justify-center text-[var(--text)]">
        <AiClientIcon brand={brand.id} className="h-6 w-6" />
      </span>
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <p className="mt-4 rounded-xl border border-[var(--danger)]/25 bg-[var(--danger)]/5 px-3.5 py-2.5 text-left text-xs leading-relaxed text-[var(--danger)]">
      {message}
    </p>
  );
}

function PreviewBanner({ message }: { message: string }) {
  return (
    <p className="mt-4 rounded-xl border border-[var(--ok-border)] bg-[var(--ok-muted)] px-3.5 py-2.5 text-left text-xs leading-relaxed text-[#24590d]">
      {message}
    </p>
  );
}

function CardFooter({ returnHost }: { returnHost?: string }) {
  return (
    <footer className="mt-6 border-t border-black/[0.07] pt-4 text-center text-[11.5px] text-[var(--muted-2)]">
      <p className="flex items-center justify-center gap-1.5">
        <Lock className="h-3 w-3 shrink-0" aria-hidden />
        <span>
          {returnHost
            ? `Returns to ${returnHost} · Revoke anytime in RAPPI`
            : "Revoke access anytime in RAPPI settings"}
        </span>
      </p>
    </footer>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}
