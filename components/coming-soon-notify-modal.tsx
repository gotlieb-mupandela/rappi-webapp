"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Bell, Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/components/locale-provider";
import { useAuth } from "@/lib/stores/auth";

type Props = {
  productCode: string;
  productName: string;
  selectedSize?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ComingSoonNotify({ productCode, productName, selectedSize }: Props) {
  const user = useAuth((s) => s.user);
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [subscribedEmail, setSubscribedEmail] = useState<string | null>(null);
  const [guestEmail, setGuestEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);

  const dismissKey = `coming-soon-dismissed:${productCode}`;
  const savedKey = `coming-soon-subscribed:${productCode}`;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      try {
        sessionStorage.setItem(dismissKey, "1");
      } catch {
        // Ignore storage failures.
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dismissKey, open]);

  useEffect(() => {
    let cancelled = false;

    const wasDismissed = () => {
      try {
        return sessionStorage.getItem(dismissKey) === "1";
      } catch {
        return false;
      }
    };

    const savedInSession = () => {
      try {
        return sessionStorage.getItem(savedKey);
      } catch {
        return null;
      }
    };

    const existingLocal = savedInSession();
    if (existingLocal) {
      // sessionStorage is client-only, so it is read after mount to avoid a hydration mismatch.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSubscribedEmail(existingLocal);
      setReady(true);
      return;
    }

    if (user?.email) {
      (async () => {
        try {
          const res = await fetch(
            `/api/stock-notifications?code=${encodeURIComponent(productCode)}`,
            { cache: "no-store" },
          );
          if (cancelled) return;
          setReady(true);
          if (res.ok) {
            const data = (await res.json()) as { subscribed?: boolean };
            if (cancelled) return;
            if (data.subscribed) {
              setSubscribedEmail(user.email);
              return;
            }
          }
          if (!wasDismissed()) setOpen(true);
        } catch {
          if (!cancelled) {
            setReady(true);
            if (!wasDismissed()) setOpen(true);
          }
        }
      })();
    } else {
      setReady(true);
      if (!wasDismissed()) setOpen(true);
    }

    return () => {
      cancelled = true;
    };
  }, [dismissKey, productCode, savedKey, user?.email]);

  function dismiss() {
    setOpen(false);
    try {
      sessionStorage.setItem(dismissKey, "1");
    } catch {
      // Ignore storage failures.
    }
  }

  async function subscribe(e?: FormEvent) {
    e?.preventDefault();
    if (saving) return;

    const targetEmail = (user?.email || guestEmail).trim().toLowerCase();
    if (!EMAIL_RE.test(targetEmail)) {
      toast.error(t("product.notifyInvalidEmail"));
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/stock-notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: user?.email ? undefined : targetEmail,
          productCode,
          productName,
          size: selectedSize || "",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        email?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        toast.error(data.error || t("product.notifyError"));
        return;
      }
      const confirmed = data.email || targetEmail;
      setSubscribedEmail(confirmed);
      setOpen(false);
      try {
        sessionStorage.setItem(savedKey, confirmed);
      } catch {
        // Ignore storage failures.
      }
      toast.success(t("product.notifySaved", { email: confirmed }));
    } catch {
      toast.error(t("product.notifyError"));
    } finally {
      setSaving(false);
    }
  }

  const isLoggedIn = Boolean(user?.email);

  return (
    <>
      <div className="mt-4">
        {subscribedEmail ? (
          <p className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text)]">
            <Check className="h-4 w-4 text-[var(--accent)]" />
            {t("product.notifySubscribed", { email: subscribedEmail })}
          </p>
        ) : ready ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--accent)] underline-offset-4 hover:underline"
          >
            <Bell className="h-3.5 w-3.5" />
            {t("product.notifyMeButton")}
          </button>
        ) : null}
      </div>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
              role="dialog"
              aria-modal="true"
              aria-labelledby="coming-soon-notify-title"
              onClick={dismiss}
            >
              <div
                className="relative w-full max-w-md border border-[var(--rule)] bg-[var(--bg)] p-6 text-[var(--text)] shadow-xl"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={dismiss}
                  aria-label={t("product.notifyNo")}
                  className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center text-[var(--muted)] transition-colors hover:text-[var(--text)]"
                >
                  <X className="h-4 w-4" />
                </button>

                <div className="mb-3 inline-flex items-center gap-2 bg-[var(--accent)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--on-accent)]">
                  <Bell className="h-3.5 w-3.5" />
                  {t("common.comingSoon")}
                </div>

                <h2
                  id="coming-soon-notify-title"
                  className="text-lg font-semibold leading-snug text-[var(--text)]"
                >
                  {t("product.notifyTitle")}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                  {isLoggedIn
                    ? t("product.notifyPrompt", {
                        title: productName,
                        email: user!.email,
                      })
                    : t("product.notifyGuestPrompt", { title: productName })}
                </p>

                <form onSubmit={subscribe} className="mt-4 space-y-3">
                  {!isLoggedIn ? (
                    <Input
                      type="email"
                      required
                      autoComplete="email"
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder={t("product.notifyEmailPlaceholder")}
                      aria-label={t("product.notifyEmailPlaceholder")}
                    />
                  ) : null}

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button
                      type="submit"
                      size="lg"
                      disabled={saving}
                      className="flex-1"
                    >
                      {saving ? t("product.notifySaving") : t("product.notifyYes")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={dismiss}
                      disabled={saving}
                      className="sm:w-auto"
                    >
                      {t("product.notifyNo")}
                    </Button>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
