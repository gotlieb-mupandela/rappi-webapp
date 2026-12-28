"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  action: "eft_paid" | "eft_cancel" | "proof" | "return" | "quote";
  id: string;
  /** Status options for a select; omit for a single button. */
  statuses?: string[];
  current?: string;
  label?: string;
  confirmText?: string;
  withNote?: boolean;
};

/** Small staff control for /admin/requests: one button, or a status select with an optional note. */
export function RequestAction({ action, id, statuses, current, label, confirmText, withNote }: Props) {
  const router = useRouter();
  const [status, setStatus] = useState(current ?? statuses?.[0] ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function run() {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, id, status, note }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; orderId?: string };
      if (!res.ok) {
        setMessage(data.error ?? "Failed.");
      } else {
        setMessage(data.orderId ? `Order ${data.orderId} created.` : "Saved.");
        setNote("");
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const button =
    "rounded-full border border-[var(--border)] bg-white px-3 py-1 text-xs font-semibold hover:bg-[var(--surface)] disabled:opacity-50";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {statuses ? (
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-md border border-[var(--border)] bg-white px-2 py-1 text-xs"
        >
          {statuses.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      ) : null}
      {withNote ? (
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note to customer"
          className="w-40 rounded-md border border-[var(--border)] bg-white px-2 py-1 text-xs"
        />
      ) : null}
      <button type="button" disabled={busy} onClick={run} className={button}>
        {busy ? "…" : (label ?? "Save")}
      </button>
      {message ? <span className="text-xs text-[var(--muted)]">{message}</span> : null}
    </div>
  );
}
