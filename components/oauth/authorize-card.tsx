"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Lock,
  Moon,
  ShieldCheck,
  Sparkles,
  SquarePen,
  Sun,
  X,
} from "lucide-react";
import type { AiClientBrand } from "@/lib/mcp/oauth-clients";
import { createClient } from "@/lib/supabase/client";
import { AiClientIcon } from "./ai-client-icon";

export type AuthorizeCardProps = {
  brand: AiClientBrand;
  userEmail: string | null;
  role: "customer" | "admin";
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

export function AuthorizeCard({
  brand,
  userEmail,
  role,
  scopes,
  previewMode = false,
  oauthParams,
}: AuthorizeCardProps) {
  const router = useRouter();
  const [dark, setDark] = useState(false);
  const [busy, setBusy] = useState<"allow" | "deny" | "login" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewNote, setPreviewNote] = useState<string | null>(null);

  // Inline sign-in state when user arrives logged out
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const isAdmin = role === "admin";
  const permissions = isAdmin
    ? [
        {
          icon: Eye,
          title: "See your RAPPI store & reports",
          body: "Catalogue, live stock, paid sales summaries, customer orders, and low-stock alerts.",
        },
        {
          icon: SquarePen,
          title: "Make changes you approve",
          body: "Update products, orders, or sync workflows. Every write asks for your approval first.",
        },
        {
          icon: ShieldCheck,
          title: "Guardrails stay on",
          body: "Permanent deletes remain blocked by server policy and sensitive fields stay redacted.",
        },
      ]
    : [
        {
          icon: Eye,
          title: "Browse RAPPI & your account",
          body: "Search products, live per-size stock, prices in NAD, checkout quotes, and order tracking.",
        },
        {
          icon: SquarePen,
          title: "Make requests you approve",
          body: "Prepare shopping quotes and submit teamwear quote requests only when you confirm.",
        },
        {
          icon: ShieldCheck,
          title: "Checkout stays protected",
          body: "AI cannot charge your card or change your account password. You stay in control.",
        },
      ];

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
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
      setError("Could not sign in right now. Try again.");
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
    <div
      className={`relative min-h-dvh w-full overflow-hidden transition-colors ${
        dark ? "bg-[#0c120e] text-[#f3f6f3]" : "bg-[#f4f8f4] text-[#0f1510]"
      }`}
    >
      {/* Subtle ambient emerald top-right glow matching the Connect AI visual style */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0"
        style={{
          background: dark
            ? "radial-gradient(620px 420px at 85% 12%, rgba(58, 168, 86, 0.22), transparent 70%), radial-gradient(500px 360px at 10% 80%, rgba(122, 224, 58, 0.08), transparent 70%)"
            : "radial-gradient(560px 420px at 85% 12%, rgba(164, 229, 178, 0.45), transparent 70%), radial-gradient(480px 380px at 12% 85%, rgba(206, 241, 198, 0.35), transparent 72%)",
        }}
      />

      <div className="relative mx-auto flex min-h-dvh w-full max-w-[460px] flex-col px-6 pb-10 pt-6">
        {/* Top brand header */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-[13px] bg-[#0e1911] p-2 shadow-sm ring-1 ring-black/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/rappi-mark.png"
                alt="RAPPI Sports Hub"
                className="h-full w-full object-contain"
              />
            </span>
            <span className="text-[19px] font-bold tracking-[-0.03em]">
              RAPPI<span className="text-[#1b8a42]">.</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
              dark
                ? "border-white/15 bg-white/5 text-[#d7dfd8] hover:bg-white/10"
                : "border-black/10 bg-white/80 text-[#3c443d] shadow-xs hover:bg-white"
            }`}
          >
            {dark ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
          </button>
        </header>

        {/* Main body */}
        <main className="mt-10 flex flex-1 flex-col">
          <div className="inline-flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.14em] text-[#1b7f40]">
            <Sparkles className="h-4 w-4 text-[#1b8a42]" />
            Connect AI
          </div>

          <h1 className="mt-3 text-[34px] font-bold leading-[1.08] tracking-[-0.035em]">
            Allow {brand.name} to use RAPPI?
          </h1>

          {userEmail ? (
            <p className={`mt-3.5 text-[15px] leading-relaxed ${dark ? "text-[#a4b0a6]" : "text-[#4e5750]"}`}>
              Signed in as{" "}
              <strong className={dark ? "font-semibold text-white" : "font-semibold text-[#0f1510]"}>
                {userEmail}
              </strong>
              . {brand.name} will act as you.
            </p>
          ) : (
            <p className={`mt-3.5 text-[15px] leading-relaxed ${dark ? "text-[#a4b0a6]" : "text-[#4e5750]"}`}>
              Sign in to your RAPPI Sports Hub account to connect{" "}
              <strong className={dark ? "font-semibold text-white" : "font-semibold text-[#0f1510]"}>
                {brand.name}
              </strong>
              .
            </p>
          )}

          {/* Signature green accent bar */}
          <div className="mt-5 h-[3.5px] w-14 rounded-full bg-[#1b8a42]" />

          {/* Hero Connection Pill Card: [RAPPI] × [AI Client] */}
          <div
            className={`mt-6 flex items-center gap-4 rounded-[20px] border p-4 shadow-[0_6px_22px_-12px_rgba(14,20,14,0.14)] ${
              dark
                ? "border-white/12 bg-white/[0.05]"
                : "border-black/[0.08] bg-white"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#0e1911] p-2.5 shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/rappi-mark.png"
                  alt="RAPPI"
                  className="h-full w-full object-contain"
                />
              </span>
              <X
                className={`h-4 w-4 ${dark ? "text-[#6f7b71]" : "text-[#8b948c]"}`}
                strokeWidth={2}
                aria-hidden
              />
              <span
                className={`flex h-12 w-12 items-center justify-center rounded-[14px] border ${
                  dark ? "border-white/10 bg-white/[0.06] text-white" : "border-black/[0.06] bg-[#fafbfa] text-[#0f1510]"
                }`}
              >
                <AiClientIcon brand={brand.id} className="h-8 w-8" />
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-[17px] font-semibold leading-tight tracking-[-0.015em]">
                {brand.name}
              </p>
              <p className={`mt-0.5 truncate text-[13.5px] ${dark ? "text-[#95a297]" : "text-[#606a62]"}`}>
                Returns to {brand.returnHost}
              </p>
            </div>
          </div>

          {error ? (
            <div className="mt-4 rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : null}

          {previewNote ? (
            <div className="mt-4 rounded-2xl border border-[#1b8a42]/25 bg-[#1b8a42]/10 px-4 py-3 text-sm text-[#145c2c]">
              {previewNote}
            </div>
          ) : null}

          {userEmail ? (
            <>
              {/* Permission items */}
              <ul className="mt-7 flex flex-col gap-5">
                {permissions.map((perm) => {
                  const Icon = perm.icon;
                  return (
                    <li key={perm.title} className="flex items-start gap-3.5">
                      <Icon
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#1b8a42]"
                        strokeWidth={1.85}
                        aria-hidden
                      />
                      <div>
                        <p className="text-[15.5px] font-semibold leading-snug tracking-[-0.01em]">
                          {perm.title}
                        </p>
                        <p className={`mt-0.5 text-[14px] leading-relaxed ${dark ? "text-[#9aa79c]" : "text-[#58625a]"}`}>
                          {perm.body}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Action buttons */}
              <div className="mt-8 flex flex-col gap-3">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void submitDecision("allow")}
                  className="flex h-[54px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#0f8a4b] text-[16px] font-semibold text-white shadow-[0_12px_28px_-10px_rgba(15,138,75,0.6)] transition-all hover:bg-[#0d7a42] active:scale-[0.99] disabled:opacity-55"
                >
                  {busy === "allow" ? (
                    "Authorizing…"
                  ) : (
                    <>
                      Allow {brand.name}
                      <ArrowRight className="h-4.5 w-4.5" strokeWidth={2.2} />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void submitDecision("deny")}
                  className={`flex h-[52px] w-full items-center justify-center rounded-[16px] border text-[15.5px] font-semibold transition-colors disabled:opacity-55 ${
                    dark
                      ? "border-white/15 bg-white/[0.04] text-[#e8eee9] hover:bg-white/[0.08]"
                      : "border-black/12 bg-white/70 text-[#1d241e] hover:bg-white"
                  }`}
                >
                  {busy === "deny" ? "Cancelling…" : "Deny"}
                </button>
              </div>
            </>
          ) : (
            /* Inline Sign-In form so redirect_uri & PKCE params stay intact */
            <form onSubmit={(e) => void handleSignIn(e)} className="mt-7 flex flex-col gap-3.5">
              <label className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#58625a]">
                Email
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className={`h-12 rounded-2xl border px-4 text-[15px] font-normal normal-case tracking-normal outline-none focus:ring-2 focus:ring-[#0f8a4b]/40 ${
                    dark
                      ? "border-white/15 bg-white/[0.06] text-white"
                      : "border-black/12 bg-white text-[#0f1510]"
                  }`}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#58625a]">
                Password
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Your RAPPI password"
                  className={`h-12 rounded-2xl border px-4 text-[15px] font-normal normal-case tracking-normal outline-none focus:ring-2 focus:ring-[#0f8a4b]/40 ${
                    dark
                      ? "border-white/15 bg-white/[0.06] text-white"
                      : "border-black/12 bg-white text-[#0f1510]"
                  }`}
                />
              </label>
              <button
                type="submit"
                disabled={busy !== null}
                className="mt-2 flex h-[54px] w-full items-center justify-center gap-2 rounded-[16px] bg-[#0f8a4b] text-[16px] font-semibold text-white shadow-[0_12px_28px_-10px_rgba(15,138,75,0.6)] transition-all hover:bg-[#0d7a42] disabled:opacity-55"
              >
                {busy === "login" ? "Signing in…" : `Sign in to connect ${brand.name}`}
                <ArrowRight className="h-4.5 w-4.5" strokeWidth={2.2} />
              </button>
            </form>
          )}

          {/* Footer trust & scopes note */}
          <footer className={`mt-7 flex flex-col gap-2 text-[12.5px] leading-relaxed ${dark ? "text-[#8a968c]" : "text-[#636d65]"}`}>
            <div className="flex items-start gap-2">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>
                Only allow apps you trust. Disconnect any time in{" "}
                <strong className={dark ? "font-semibold text-[#c5d0c7]" : "font-semibold text-[#3d463f]"}>
                  Account → Connect AI
                </strong>
                .
              </span>
            </div>
            <div className="flex items-center justify-center gap-1.5 pt-1 text-[12px]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#1b8a42]" aria-hidden />
              <span>Requested: {scopes.join(", ")}</span>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
