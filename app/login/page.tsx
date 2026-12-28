"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/brand-logo";
import { useChristmasLive } from "@/components/christmas-decor";
import { GoogleSignInButton } from "@/components/google-sign-in";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isGoogleIdentityConfigured } from "@/lib/auth/google-identity";
import { authCallbackUrl, safeNextPath, userFromProfile } from "@/lib/auth/session";
import { isNativeApp } from "@/lib/native";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { useAuth } from "@/lib/stores/auth";
import { useLocale } from "@/components/locale-provider";

const LOGIN_VISUAL = "/brand/hero-athlete.png";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"), "/account");
  const login = useAuth((s) => s.login);
  const setUser = useAuth((s) => s.setUser);
  const user = useAuth((s) => s.user);
  const { t, market } = useLocale();
  const christmasLive = useChristmasLive();
  const [mode, setMode] = useState<"signin" | "signup">(
    searchParams.get("mode") === "signup" ? "signup" : "signin",
  );
  const [emailOpen, setEmailOpen] = useState(searchParams.get("mode") === "signup");
  const [googleUnavailable, setGoogleUnavailable] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const nativeApp = useSyncExternalStore(
    () => () => {},
    isNativeApp,
    () => false,
  );
  const configured = isSupabaseConfigured();
  const useGoogleIdentity =
    configured && isGoogleIdentityConfigured() && !nativeApp && !user && !googleUnavailable;
  // Redirect sign-in (Supabase OAuth) for the app, and on the web whenever Google's
  // one-tap button can't run: no client ID in this build, or this origin isn't allowed.
  const redirectGoogle = configured && (nativeApp || (!user && !useGoogleIdentity));
  const hasGoogle = useGoogleIdentity || redirectGoogle;
  const showEmailForm = emailOpen || !hasGoogle;

  useEffect(() => {
    if (searchParams.get("error") === "auth") {
      toast.error(t("login.authError"));
    }
  }, [searchParams, t]);

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, next, router]);

  async function applySessionUser() {
    const supabase = createClient();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();
    if (!authUser) return false;
    const { data: profile } = await supabase
      .from("profiles")
      .select("email, full_name, role")
      .eq("id", authUser.id)
      .maybeSingle();
    setUser(userFromProfile(authUser, profile));
    return true;
  }

  async function onGoogleCredential(idToken: string, nonce: string) {
    if (!configured) {
      toast.error(t("login.supabaseRequired"));
      return;
    }
    setGoogleLoading(true);
    const { error } = await createClient().auth.signInWithIdToken({
      provider: "google",
      token: idToken,
      nonce,
    });
    if (error) {
      setGoogleLoading(false);
      toast.error(error.message || t("login.authError"));
      return;
    }
    await applySessionUser();
    toast.success(t("login.welcome"));
    setGoogleLoading(false);
    router.push(next);
  }

  async function onGoogle() {
    if (!configured) {
      toast.error(t("login.supabaseRequired"));
      return;
    }
    setGoogleLoading(true);
    const supabase = createClient();
    const native = isNativeApp();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: authCallbackUrl(next),
        skipBrowserRedirect: native,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) {
      setGoogleLoading(false);
      toast.error(error.message);
      return;
    }
    if (native && data.url) {
      try {
        const { Browser } = await import("@capacitor/browser");
        await Browser.open({ url: data.url });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("login.authError"));
      } finally {
        setGoogleLoading(false);
      }
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);

    if (configured) {
      const supabase = createClient();
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() || email.split("@")[0] },
            emailRedirectTo: authCallbackUrl(next),
          },
        });
        if (error) {
          setLoading(false);
          toast.error(error.message);
          return;
        }
        const signedIn = await applySessionUser();
        setLoading(false);
        if (signedIn) {
          toast.success(t("login.welcome"));
          router.push(next);
        } else {
          toast.success(t("login.checkEmail"));
          setMode("signin");
        }
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (!error) {
        await applySessionUser();
        toast.success(t("login.welcome"));
        setLoading(false);
        router.push(next);
        return;
      }
      setLoading(false);
      toast.error(error.message || t("login.invalid"));
      return;
    }

    const result = login(email, password);
    setLoading(false);
    if (result.ok) {
      toast.success(t("login.welcome"));
      router.push(next);
    } else {
      toast.error(t("login.invalid"));
    }
  }

  return (
    <div className="flex flex-1 flex-col bg-white lg:min-h-[30rem] lg:flex-row">
      <aside className="hidden bg-white p-4 lg:flex lg:w-[46%] lg:shrink-0 lg:p-5 xl:p-6">
        <div className="relative flex-1 overflow-hidden rounded-2xl bg-[#0d110d] ring-1 ring-black/5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={LOGIN_VISUAL}
            alt=""
            className="absolute inset-0 h-full w-full max-w-none object-cover object-top"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-6 text-white lg:p-8">
            {christmasLive ? (
              <span className="mb-2.5 inline-flex items-center rounded-full border border-[#e7be5b]/50 bg-[#991b1b]/90 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#fef3c7]">
                {market === "eu" ? "Noël chez RAPPI" : "Christmas at RAPPI"}
              </span>
            ) : null}
            <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-white/75">
              {t("home.tagline")}
            </p>
            <p className="mt-1.5 max-w-sm font-[family-name:var(--font-oswald)] text-3xl font-bold uppercase leading-[1.08] tracking-tight xl:text-[2.15rem]">
              {t("home.title")}
            </p>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col bg-white px-6 pt-8 pb-16 [justify-content:safe_center] sm:px-8 sm:pt-10 lg:px-12 lg:py-10 xl:px-16">
        <div className="mx-auto w-full min-w-0 max-w-sm">
          <div className="text-center lg:text-left">
            <BrandLogo
              className="mb-6 hidden h-14 w-auto max-w-[min(100%,9.5rem)] lg:block"
              priority
            />
            <h1 className="font-[family-name:var(--font-oswald)] text-[2rem] font-bold uppercase leading-none tracking-tight text-[var(--text-secondary)] sm:text-4xl">
              {showEmailForm && mode === "signup" ? t("login.createTitle") : t("login.title")}
            </h1>
            <p className="mx-auto mt-3 max-w-xs text-sm leading-relaxed text-[var(--muted)] lg:mx-0 lg:max-w-none">
              {next === "/checkout" ? t("login.checkoutHint") : t("login.hint")}
            </p>
          </div>

          {useGoogleIdentity ? (
            <GoogleSignInButton
              locale={market === "eu" ? "fr" : "en"}
              disabled={googleLoading || loading}
              onCredential={onGoogleCredential}
              onUnavailable={() => setGoogleUnavailable(true)}
            />
          ) : null}
          {redirectGoogle ? (
            <Button
              type="button"
              variant="outline"
              className="mt-7 h-11 w-full border-black/15 bg-white normal-case tracking-normal shadow-[var(--shadow-soft)] hover:bg-[var(--bg-elevated)] hover:text-ink"
              size="lg"
              disabled={googleLoading || loading}
              onClick={() => void onGoogle()}
            >
              <GoogleMark />
              {googleLoading ? t("login.signingIn") : t("login.google")}
            </Button>
          ) : null}

          {hasGoogle && !showEmailForm ? (
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={() => setEmailOpen(true)}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 px-4 text-xs font-medium text-[var(--muted)] transition-colors hover:text-ink"
              >
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-current">
                  {t("login.continueWithEmail")}
                </span>
              </button>
            </div>
          ) : null}

          {showEmailForm ? (
            <div className="text-left">
              {hasGoogle ? (
                <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-[var(--muted-2)]">
                  <span className="h-px flex-1 bg-[var(--border)]" />
                  {t("login.orEmail")}
                  <span className="h-px flex-1 bg-[var(--border)]" />
                </div>
              ) : (
                <div className="mt-6" />
              )}

              <form onSubmit={onSubmit} className="space-y-3.5">
                {mode === "signup" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="name">{t("login.name")}</Label>
                    <Input
                      id="name"
                      className="h-12 text-base sm:h-11 sm:text-sm"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                ) : null}
                <div className="space-y-1.5">
                  <Label htmlFor="email">{t("login.email")}</Label>
                  <Input
                    id="email"
                    className="h-12 text-base sm:h-11 sm:text-sm"
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password">{t("login.password")}</Label>
                  <Input
                    id="password"
                    className="h-12 text-base sm:h-11 sm:text-sm"
                    type="password"
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                  />
                </div>
                <Button type="submit" className="mt-1 w-full" size="lg" disabled={loading || googleLoading}>
                  {loading
                    ? t("login.signingIn")
                    : mode === "signup"
                      ? t("login.createAccount")
                      : t("login.submit")}
                </Button>
              </form>

              <p className="mt-4 text-center text-sm leading-relaxed text-[var(--muted)]">
                {mode === "signup" ? (
                  <>
                    {t("login.haveAccount")}{" "}
                    <button
                      type="button"
                      className="font-semibold text-[var(--accent)]"
                      onClick={() => setMode("signin")}
                    >
                      {t("login.submit")}
                    </button>
                  </>
                ) : (
                  <>
                    {t("login.noAccount")}{" "}
                    <button
                      type="button"
                      className="font-semibold text-[var(--accent)]"
                      onClick={() => setMode("signup")}
                    >
                      {t("login.createAccount")}
                    </button>
                  </>
                )}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none">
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

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center px-[max(1rem,env(safe-area-inset-left))] pt-16 pb-[max(4rem,env(safe-area-inset-bottom))] text-sm text-[var(--muted)]">
          …
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
