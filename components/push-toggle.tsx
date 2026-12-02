"use client";

import { useEffect, useState } from "react";
import { useT } from "@/components/locale-provider";
import { Bell } from "lucide-react";
import { SettingCell } from "@/components/setting-cell";
import { isNativeApp, nativePlatform } from "@/lib/native";
import { cn } from "@/lib/utils";

export function PushToggle() {
  const t = useT();
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled || !isNativeApp()) return;
      try {
        const { PushNotifications } = await import("@capacitor/push-notifications");
        const { receive } = await PushNotifications.checkPermissions();
        if (!cancelled) {
          setSupported(true);
          setEnabled(receive === "granted");
        }
      } catch {
        if (!cancelled) setSupported(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function subscribeNative() {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const platform = nativePlatform() ?? "ios";
    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== "granted") {
      setMessage(t("notify.denied"));
      return;
    }
    await PushNotifications.register();
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("token-timeout")), 15000);
      void PushNotifications.addListener("registration", async ({ value }) => {
        window.clearTimeout(timeout);
        try {
          const res = await fetch("/api/push/subscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              endpoint: value,
              platform,
              userAgent: navigator.userAgent,
            }),
          });
          if (!res.ok) throw new Error("subscribe-failed");
          setEnabled(true);
          resolve();
        } catch (err) {
          reject(err);
        }
      });
      void PushNotifications.addListener("registrationError", (err) => {
        window.clearTimeout(timeout);
        reject(err);
      });
    });
  }

  async function unsubscribeNative() {
    await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" } });
    setEnabled(false);
  }

  async function toggle() {
    setBusy(true);
    setMessage(null);
    try {
      if (enabled) await unsubscribeNative();
      else await subscribeNative();
    } catch {
      setMessage(t("notify.error"));
    } finally {
      setBusy(false);
    }
  }

  const detail = supported ? t("notify.body") : t("notify.unsupported");

  return (
    <SettingCell
      icon={<Bell />}
      title={t("notify.title")}
      hint={message ?? detail}
      control={
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={t("notify.title")}
          disabled={!supported || busy}
          onClick={() => void toggle()}
          className={cn(
            "relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70 focus-visible:ring-offset-2 disabled:cursor-not-allowed",
            enabled ? "bg-[var(--accent)]" : "bg-[#d9dcd8]",
            !supported && "opacity-60",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "absolute left-0.5 top-0.5 h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_5px_rgba(0,0,0,0.25)] transition-transform",
              enabled && "translate-x-5",
            )}
          />
        </button>
      }
    />
  );
}
