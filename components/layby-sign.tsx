"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";
import { LAYBY } from "@/lib/layby";
import { LAYBY_TERMS, LAYBY_TERMS_INTRO, LAYBY_TERMS_PATH, LAYBY_TERMS_VERSION } from "@/lib/layby-terms";
import { validSignatureName, type LaybySignatureInput } from "@/lib/layby-signature";

export type LaybySigned = LaybySignatureInput & { signedAt: string; total: number };

type Plan = { total: number; deposit: number; balance: number; monthly: number; finalDue: string };

const longDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
const stamp = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

/** PNG of just the ink (plus a small margin), so the signature fills the thumbnail and the PDF box. */
function croppedPng(c: HTMLCanvasElement) {
  const ctx = c.getContext("2d");
  if (!ctx) return c.toDataURL("image/png");
  const { width, height } = c;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return c.toDataURL("image/png");
  const pad = 12;
  const x = Math.max(0, minX - pad);
  const y = Math.max(0, minY - pad);
  const w = Math.min(width, maxX + pad) - x;
  const h = Math.min(height, maxY + pad) - y;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  out.getContext("2d")?.drawImage(c, x, y, w, h, 0, 0, w, h);
  return out.toDataURL("image/png");
}

/** Finger / mouse signature pad. Reports a PNG data URL once enough has been drawn, or null. */
function SignaturePad({ onChange }: { onChange: (png: string | null) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const inked = useRef(0);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = c.getBoundingClientRect();
    c.width = Math.round(width * dpr);
    c.height = Math.round(height * dpr);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = "#111111";
  }, []);

  const point = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function down(e: ReactPointerEvent<HTMLCanvasElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
    const ctx = e.currentTarget.getContext("2d");
    ctx?.beginPath();
    ctx?.arc(last.current.x, last.current.y, 1.1, 0, Math.PI * 2);
    ctx?.fill();
  }
  function move(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return;
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    inked.current += Math.hypot(p.x - last.current.x, p.y - last.current.y);
    last.current = p;
  }
  function up() {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    // A real signature, not a dot or a slip.
    const ok = inked.current > 80;
    setEmpty(inked.current === 0);
    onChange(ok ? croppedPng(canvas.current!) : null);
  }
  function clear() {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.restore();
    inked.current = 0;
    setEmpty(true);
    onChange(null);
  }

  return (
    <div>
      <div className="relative overflow-hidden rounded-xl border border-[var(--border-strong)] bg-white">
        <canvas
          ref={canvas}
          aria-label="Signature pad. Draw your signature with your finger or mouse."
          className="block h-40 w-full cursor-crosshair touch-none"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={up}
        />
        <div className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-dashed border-neutral-300" />
        <span className="pointer-events-none absolute bottom-3 left-6 text-[11px] uppercase tracking-[0.14em] text-neutral-400">
          {empty ? "Sign here" : "Signature"}
        </span>
      </div>
      <div className="mt-1.5 flex items-center justify-between text-xs text-[var(--muted)]">
        <span>Use your finger on a phone, or your mouse.</span>
        <button type="button" onClick={clear} className="font-semibold underline underline-offset-2 hover:text-ink">
          Clear
        </button>
      </div>
    </div>
  );
}

/** The Layby Agreement dialog: plan, full terms, typed name, drawn signature, consent. */
function SignDialog(props: { plan: Plan; email: string; defaultName: string; onClose: () => void; onSigned: (s: LaybySigned) => void }) {
  const { plan, email } = props;
  // Empty on purpose: typing the name is part of signing (Layby Agreement 8.1).
  const [name, setName] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [tried, setTried] = useState(false);
  const nameOk = validSignatureName(name);
  const ready = nameOk && Boolean(image) && agree;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function sign() {
    setTried(true);
    if (!ready || !image) return;
    props.onSigned({
      name: name.replace(/\s+/g, " ").trim(),
      image,
      termsVersion: LAYBY_TERMS_VERSION,
      signedAt: new Date().toISOString(),
      total: plan.total,
    });
  }

  const row = (k: string, v: string, strong = false) => (
    <>
      <span className="text-[var(--muted)]">{k}</span>
      <span className={strong ? "text-right font-bold text-[var(--accent)]" : "text-right font-medium"}>{v}</span>
    </>
  );

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onClick={props.onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="layby-sign-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[100dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-[var(--shadow-soft)] sm:max-h-[min(100dvh-3rem,52rem)] sm:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4 sm:px-7">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Step 1 of 2 · Sign</p>
            <h2 id="layby-sign-title" className="mt-1 font-[family-name:var(--font-oswald)] text-2xl uppercase leading-tight">
              Layby Agreement
            </h2>
            <p className="text-xs text-[var(--muted)]">Version {LAYBY_TERMS_VERSION} · RAPPI Sports Hub</p>
          </div>
          <button type="button" aria-label="Close" onClick={props.onClose} className="rounded-full p-2 text-[var(--muted)] hover:bg-[var(--hover)] hover:text-ink">
            <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7">
          <section className="rounded-xl bg-[var(--surface-2)] p-4 text-sm">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Your layby plan</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              {row("Total price (fixed)", formatPrice(plan.total))}
              {row("Deposit today (20%)", formatPrice(plan.deposit), true)}
              {row("Balance", formatPrice(plan.balance))}
              {row("Suggested monthly", `${formatPrice(plan.monthly)} × ${LAYBY.TERM_MONTHS}`)}
              {row("Pay in full by", longDate(plan.finalDue))}
              {row("Cancellation fee", `None in the first ${LAYBY.FREE_CANCEL_DAYS} days, then ${Math.round(LAYBY.FEE_RATE * 100)}% (max. what you've paid)`)}
            </div>
          </section>

          <section className="mt-5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Read the agreement</p>
              <Link href={LAYBY_TERMS_PATH} target="_blank" className="text-xs font-semibold text-[var(--accent)] underline underline-offset-2">
                Open as a page ↗
              </Link>
            </div>
            <div tabIndex={0} className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-[var(--border)] p-4 text-[13px] leading-6 text-neutral-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50">
              {LAYBY_TERMS_INTRO.map((p) => (
                <p key={p} className="mb-3">{p}</p>
              ))}
              {LAYBY_TERMS.map((s) => (
                <div key={s.number} className="mb-3">
                  <p className="font-semibold text-ink">{s.number}. {s.title}</p>
                  {s.items.map((t, i) => (
                    <p key={t} className="mt-1"><span className="font-medium text-ink">{s.number}.{i + 1}</span> {t}</p>
                  ))}
                </div>
              ))}
            </div>
          </section>

          <section className="mt-5 space-y-4">
            <label className="block">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Type your full name to sign</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
                placeholder={props.defaultName.trim() || "First and last name"}
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--border-strong)] bg-white px-3.5 text-base outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20"
              />
              {tried && !nameOk ? <span className="mt-1 block text-xs text-red-600">Type your first and last name.</span> : null}
            </label>

            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Signature</span>
              <div className="mt-1.5">
                <SignaturePad onChange={setImage} />
              </div>
              {tried && !image ? <span className="mt-1 block text-xs text-red-600">Draw your signature in the box.</span> : null}
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-relaxed">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 flex-none accent-[var(--accent)]" />
              <span>
                I have read and agree to the Layby Agreement. I agree that my typed name and drawn signature are my electronic signature
                and have the same effect as signing by hand (clause 8).
              </span>
            </label>
            {tried && !agree ? <span className="-mt-2 block text-xs text-red-600">Tick the box to agree.</span> : null}
          </section>
        </div>

        <footer className="flex flex-col-reverse gap-2 border-t border-[var(--border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <p className="text-[11px] leading-snug text-[var(--muted)]">
            Signing as {email || "your account"} · {stamp(new Date().toISOString())}
            <br />
            We record your name, signature, time, IP address and browser as proof.
          </p>
          <Button type="button" size="lg" onClick={sign} className={ready ? "" : "opacity-60"}>
            Sign agreement
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Checkout step for layby: open the agreement, sign it, then show who signed and when.
 * `signed` is null until the customer has signed.
 */
export function LaybySign(props: {
  plan: Plan;
  email: string;
  defaultName: string;
  signed: LaybySigned | null;
  onSigned: (s: LaybySigned | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const { signed } = props;

  return (
    <div className="mt-4">
      {signed ? (
        <div className="flex items-center gap-4 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/5 p-3.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={signed.image} alt={`Signature of ${signed.name}`} className="h-14 w-32 flex-none rounded-lg border border-[var(--border)] bg-white object-contain p-1.5" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="flex items-center gap-1.5 font-semibold">
              <svg viewBox="0 0 20 20" className="h-4 w-4 text-[var(--accent)]" aria-hidden><path d="M5 10.5l3.2 3.2L15 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
              Layby Agreement signed
            </p>
            <p className="truncate text-xs text-[var(--muted)]">
              {signed.name} · {stamp(signed.signedAt)}
            </p>
          </div>
          <button type="button" onClick={() => props.onSigned(null)} className="flex-none text-xs font-semibold underline underline-offset-2 text-[var(--muted)] hover:text-ink">
            Sign again
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4">
          <p className="text-sm font-semibold">Sign the Layby Agreement</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
            Before you pay the deposit, read the agreement and sign it with your name and signature. It takes about a minute, and
            we email you a signed copy.
          </p>
          <Button type="button" variant="outline" className="mt-3 w-full sm:w-auto" onClick={() => setOpen(true)}>
            Read &amp; sign agreement
          </Button>
        </div>
      )}
      {open ? (
        <SignDialog
          plan={props.plan}
          email={props.email}
          defaultName={props.defaultName}
          onClose={() => setOpen(false)}
          onSigned={(s) => {
            props.onSigned(s);
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
