"use client";

import { useEffect, useState } from "react";
import { Bell, Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/components/locale-provider";
import { useAuth } from "@/lib/stores/auth";

type Props = {
  productCode: string;
  productName: string;
  selectedSize?: string;
};

export function ComingSoonNotify({ productCode, productName, selectedSize }: Props) {
  const user = useAuth((s) => s.user);
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (!user?.email) {
      setOpen(false);
      setChecked(false);
      return;
    }
    let cancelled = false;
    const dismissKey = `coming-soon-dismissed:${productCode}`;

    (async () => {
      try {
        const res = await fetch(
          `/api/stock-notifications?code=${encodeURIComponent(productCode)}`,
          { cache: "no-store" },
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { subscribed?: boolean; authenticated?: boolean };
        if (cancelled) return;
        setChecked(true);
        if (data.subscribed) {
          setSubscribed(true);
          return;
        }
        if (data.authenticated) {
          let dismissed = false;
          try {
            dismissed = sessionStorage.getItem(dismissKey) === "1";
          } catch {
            dismissed = false;
          }
          if (!dismissed) setOpen(true);
        }
      } catch {
        // Ignore transient network errors.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [productCode, user?.email]);

  function dismiss() {
    setOpen(false);
    try {
      sessionStorage.setItem(`coming-soon-dismissed:${productCode}`, "1");
    } catch {
      // Ignore storage failures.
    }
  }

  async function subscribe() {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/stock-notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productCode,
          productName,
          size: selectedSize || "",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        toast.error(data.error || t("product.notifyError"));
        return;
      }
      setSubscribed(true);
      setOpen(false);
      toast.success(t("product.notifySaved", { email: user?.email ?? "" }));
    } catch {
      toast.error(t("product.notifyError"));
    } finally {
      setSaving(false);
    }
  }

  if (!user?.email) return null;

  return (
    <>
      <div className="mt-4">
        {subscribed ? (
          <p className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text)]">
            <Check className="h-4 w-4 text-[var(--accent)]" />
            {t("product.notifySubscribed", { email: user.email })}
          </p>
        ) : checked ? (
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

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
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
              {t("product.notifyPrompt", {
                title: productName,
                email: user.email,
              })}
            </p>

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                size="lg"
                onClick={subscribe}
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
          </div>
        </div>
      ) : null}
    </>
  );
}
