"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Eye, Lock, ShieldCheck, SquarePen, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

/**
 * Native RAPPI Sports Hub OAuth 2.1 consent screen.
 * Uses the storefront's white surface, Oswald display headings, Inter body copy,
 * transparent RAPPI logos, RAPPI logo green (#58b82c) pill CTAs, and real AI brand SVGs.
 */
export function AuthorizeCard({
  brand,
  userEmail,
  role,
  scopes,
  previewMode = false,
  oauthParams,
}: AuthorizeCardProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<"allow" | "deny" | "login" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewNote, setPreviewNote] = useState<string | null>(null);

  // Inline sign-in when the user arrives signed out (preserves all OAuth query params)
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const isAdmin = role === "admin";
  const permissions = isAdmin
    ? [
        {
          icon: Eye,
          title: "Catalogue, stock & store reports",
          body: "Browse products, live per-size stock, paid sales summaries, orders, and low-stock alerts.",
        },
        {
          icon: SquarePen,
          title: "Approved store updates",
          body: "Update products, orders, or sync workflows only when you confirm the action in chat.",
        },
        {
          icon: ShieldCheck,
          title: "Guardrails stay enforced",
          body: "Permanent deletes remain blocked by server policy and sensitive fields stay redacted.",
        },
      ]
    : [
        {
          icon: Eye,
          title: "Browse RAPPI & your orders",
          body: "Search products, live per-size stock, prices in NAD, checkout quotes, and order tracking.",
        },
        {
          icon: SquarePen,
          title: "Quotes you approve",
          body: "Build checkout or layby quotes and submit teamwear requests only after you confirm.",
        },
        {
          icon: ShieldCheck,
          title: "Payments stay protected",
          body: "AI cannot charge your card or edit your password. Disconnect anytime from your account.",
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
      setError("Could not sign in right now. Please try again.");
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
    <div className="flex flex-1 flex-col items-center justify-center bg-[var(--bg)] px-4 py-10 sm:px-6 sm:py-14">
      <div className="w-full max-w-[440px] rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-soft)] sm:p-8">
        {/* Transparent RAPPI Sports Hub store lockup */}
        <div className="flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/logo-dark.png"
            alt="RAPPI SPORTS HUB"
            className="h-14 w-auto object-contain"
          />
          <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">
            Connect AI
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-oswald)] text-[2rem] font-bold uppercase leading-[1.04] tracking-tight text-[var(--text-secondary)] sm:text-[2.25rem]">
            Allow {brand.name} to use RAPPI?
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[var(--muted)]">
            {userEmail ? (
              <>
                Signed in as <strong className="font-semibold text-[var(--text)]">{userEmail}</strong>.{" "}
                {brand.name} will act as you.
              </>
            ) : (
              <>
                Sign in to your RAPPI account to connect{" "}
                <strong className="font-semibold text-[var(--text)]">{brand.name}</strong>.
              </>
            )}
          </p>
        </div>

        {/* Transparent RAPPI R mark × Real AI client logo */}
        <div className="mt-6 flex items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-3.5">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/rappi-mark-dark.png"
              alt="RAPPI Sports Hub"
              className="h-9 w-9 object-contain"
            />
            <X className="h-4 w-4 text-[var(--muted-2)]" strokeWidth={2} aria-hidden />
            <span className="flex h-9 w-9 items-center justify-center text-[var(--text)]">
              <AiClientIcon brand={brand.id} className="h-8 w-8" />
            </span>
          </div>
          <div className="min-w-0 flex-1 border-l border-[var(--border)] pl-3.5">
            <p className="truncate text-sm font-semibold text-[var(--text)]">{brand.name}</p>
            <p className="truncate text-xs text-[var(--muted)]">Returns to {brand.returnHost}</p>
          </div>
          {userEmail ? (
            <span className="rounded-full bg-[var(--accent-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[#2d6e10]">
              {isAdmin ? "Admin" : "Shopper"}
            </span>
          ) : null}
        </div>

        {error ? (
          <p className="mt-4 rounded-xl border border-[var(--danger)]/25 bg-[var(--danger)]/5 px-3.5 py-2.5 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        {previewNote ? (
          <p className="mt-4 rounded-xl border border-[var(--ok-border)] bg-[var(--ok-muted)] px-3.5 py-2.5 text-sm text-[#24590d]">
            {previewNote}
          </p>
        ) : null}

        {userEmail ? (
          <>
            <ul className="mt-6 space-y-4">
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
          </>
        ) : (
          <form onSubmit={(e) => void handleSignIn(e)} className="mt-6 space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="oauth-email">Email</Label>
              <Input
                id="oauth-email"
                type="email"
                autoComplete="username"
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
                className="h-11"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>
            <Button type="submit" size="lg" className="mt-1 w-full" disabled={busy !== null}>
              {busy === "login" ? "Signing in…" : `Sign in & connect ${brand.name}`}
            </Button>
          </form>
        )}

        <footer className="mt-6 border-t border-[var(--border)] pt-4 text-center text-xs text-[var(--muted)]">
          <p className="flex items-center justify-center gap-1.5">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>Only allow apps you trust. Revoke access anytime from RAPPI.</span>
          </p>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-[var(--muted-2)]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden />
            <span>Scopes: {scopes.join(", ")}</span>
          </p>
        </footer>
      </div>
    </div>
  );
}
