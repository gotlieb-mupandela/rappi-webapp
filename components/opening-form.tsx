"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { useMoney } from "@/components/locale-provider";
import { OPENING_SIGNED_UP_KEY } from "@/components/opening-popup";
import { ProductImage } from "@/components/product-image";
import {
  BUYS_FOR,
  COUPON_RATE,
  COUPON_VALID_LABEL,
  DRAWS,
  MAX_DRAWS,
  MAX_WANTS,
  NO_SPORT,
  ORG_SIZES,
  SPEND,
  SPORTS,
  TOWNS,
  WANTS,
  needsOrgStep,
  type OpeningAnswers,
} from "@/lib/opening-options";
import type { SearchNote } from "@/lib/search-engine";
import type { Product } from "@/lib/types";

const EMPTY: OpeningAnswers = {
  name: "", email: "", whatsapp: "", town: "", sports: [], buysFor: [], wants: [], spend: "", wishCode: "",
  draws: [], orgName: "", orgRole: "", orgSize: "", notes: "", marketingConsent: false, privacyConsent: false,
};
const DRAFT_KEY = "rsh-opening-draft";

type StepKey = "you" | "sports" | "pick" | "org" | "finish";
const STEP_META: Record<StepKey, { name: string; title: string; sub: string }> = {
  you: { name: "You", title: "Let's start with you", sub: "We send your coupon to this email and WhatsApp." },
  sports: { name: "About you", title: "What are you into?", sub: "This helps us stock the right things for Walvis Bay. Skip anything that doesn't apply." },
  pick: { name: "Your pick", title: "Choose your product", sub: `Pick something you'd like to use your ${COUPON_RATE}% on.` },
  org: { name: "School / club", title: "Tell us about your team", sub: "We'll get in touch about team kits and school orders." },
  finish: { name: "Finish", title: "Almost done", sub: "Check your details and get your coupon." },
};

const field =
  "mt-2 h-12 w-full rounded-lg border border-neutral-300 bg-white px-3.5 text-[16px] text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-neutral-900 focus:ring-2 focus:ring-neutral-900/10";

function Chevron({ open = false }: { open?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={`pointer-events-none h-4 w-4 flex-none text-neutral-500 transition ${open ? "rotate-180" : ""}`}>
      <path d="m5 7.5 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Check({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={`h-4 w-4 ${className}`}>
      <path d="M5 10.5l3.2 3.2L15 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className="h-4 w-4">
      <path d="M4 10h11m-4-4 4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const panel =
  "absolute inset-x-0 z-30 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-[0_18px_40px_-18px_rgba(0,0,0,.3)] animate-[rshPop_.14s_ease-out]";
const row =
  "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] text-neutral-800 transition hover:bg-neutral-100 focus:bg-neutral-100 focus:outline-none disabled:cursor-not-allowed disabled:opacity-40";

/** Close on outside click / Escape (focus back on the trigger); arrow keys move between options. */
function useDropdown() {
  const [open, setOpenRaw] = useState(false);
  const [up, setUp] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement>(null);
  // Open upwards when there isn't room below (e.g. the last question, above the sticky button bar).
  const setOpen = (v: boolean | ((o: boolean) => boolean)) => {
    const next = typeof v === "function" ? v(open) : v;
    if (next && !open) {
      const r = (trigger.current ?? box.current)?.getBoundingClientRect();
      if (r) setUp(window.innerHeight - r.bottom < 340 && r.top > window.innerHeight - r.bottom);
    }
    setOpenRaw(next);
  };
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpenRaw(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenRaw(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function move(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(box.current?.querySelectorAll<HTMLButtonElement>("[data-opt]:not(:disabled)") ?? [])];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (i + 1) % items.length : i <= 0 ? items.length - 1 : i - 1;
    items[next]?.focus();
  }
  const place = up ? "bottom-full mb-2" : "top-full mt-2";
  return { open, setOpen, box, trigger, move, place };
}

function Trigger({ open, label, text, empty, onClick, refEl, onKeyDown }: {
  open: boolean; label: string; text: string; empty: boolean; onClick: () => void;
  refEl: RefObject<HTMLElement | null>; onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}) {
  return (
    <button
      ref={refEl as RefObject<HTMLButtonElement>}
      type="button"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label={label}
      onClick={onClick}
      onKeyDown={onKeyDown}
      className={`${field} flex items-center justify-between gap-3 text-left ${open ? "border-neutral-900 ring-2 ring-neutral-900/10" : "hover:border-neutral-400"}`}
    >
      <span className={`truncate ${empty ? "text-neutral-400" : "text-neutral-900"}`}>{text}</span>
      <Chevron open={open} />
    </button>
  );
}

/** Dropdown with tick boxes. `exclusive` is an option that clears the others when picked (e.g. "I don't play sports"). */
function MultiSelect({ label, options, value, onChange, max, exclusive, placeholder = "Choose…" }: {
  label: string; options: readonly string[]; value: string[]; onChange: (v: string[]) => void; max?: number; exclusive?: string; placeholder?: string;
}) {
  const { open, setOpen, box, trigger, move, place } = useDropdown();

  function toggle(o: string) {
    if (value.includes(o)) return onChange(value.filter((v) => v !== o));
    if (o === exclusive) return onChange([o]);
    onChange([...value.filter((v) => v !== exclusive), o]);
  }

  return (
    <div ref={box} className="relative" onKeyDown={move}>
      <Trigger open={open} label={label} refEl={trigger} onKeyDown={() => {}}
        text={value.length ? value.join(", ") : placeholder} empty={!value.length} onClick={() => setOpen((v) => !v)} />
      {open ? (
        <div className={`${panel} ${place}`}>
          <ul role="listbox" aria-multiselectable aria-label={label} className="max-h-72 overflow-y-auto p-1">
            {options.map((o) => {
              const on = value.includes(o);
              const full = !on && o !== exclusive && max !== undefined && value.filter((v) => v !== exclusive).length >= max;
              return (
                <li key={o} role="option" aria-selected={on} aria-disabled={full}
                  className={o === exclusive ? "mt-1 border-t border-neutral-100 pt-1" : undefined}>
                  <button type="button" data-opt disabled={full} onClick={() => toggle(o)} className={row}>
                    <span className={`flex h-[18px] w-[18px] flex-none items-center justify-center rounded-[5px] border transition ${on ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white"}`}>
                      {on ? <Check className="h-3.5 w-3.5" /> : null}
                    </span>
                    <span className={on ? "font-medium text-neutral-950" : undefined}>{o}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between border-t border-neutral-100 bg-neutral-50/60 px-4 py-2.5">
            <span className="text-[12px] text-neutral-500">
              {value.length ? `${value.length} selected` : max ? `Choose up to ${max}` : "Tick all that apply"}
            </span>
            <div className="flex items-center gap-1">
              {value.length ? (
                <button type="button" onClick={() => onChange([])} className="rounded-full px-3 py-1.5 text-[13px] text-neutral-500 transition hover:text-neutral-900">
                  Clear
                </button>
              ) : null}
              <button type="button" onClick={() => { setOpen(false); trigger.current?.focus(); }}
                className="rounded-full bg-neutral-900 px-4 py-1.5 text-[13px] font-medium text-white transition hover:bg-neutral-700">
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Type anything, or pick from suggestions. Chosen items show as removable tags under the box. */
function TypeSelect({ label, options, value, onChange, max, placeholder = "Type or choose…" }: {
  label: string; options: readonly string[]; value: string[]; onChange: (v: string[]) => void; max: number; placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const listId = useId();
  const { open, setOpen, box, trigger, move, place } = useDropdown();

  const full = value.length >= max;
  const term = q.replace(/\s+/g, " ").trim();
  const has = (s: string) => value.some((v) => v.toLowerCase() === s.toLowerCase());
  const matches = options.filter((o) => !has(o) && o.toLowerCase().includes(term.toLowerCase()));
  const exact = options.find((o) => o.toLowerCase() === term.toLowerCase());
  const canAddTyped = term.length >= 2 && !exact && !has(term);

  function add(s: string) {
    if (full || has(s)) return;
    onChange([...value, s.slice(0, 60)]);
    setQ("");
    (trigger.current as HTMLInputElement | null)?.focus();
  }

  return (
    <div ref={box} className="relative" onKeyDown={move}>
      <div className="relative">
        <svg viewBox="0 0 20 20" aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 mt-1 h-[18px] w-[18px] -translate-y-1/2 text-neutral-400">
          <circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="m14 14 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <input
          ref={trigger as RefObject<HTMLInputElement>}
          className={`${field} pl-10 pr-10 ${open && !full ? "border-neutral-900 ring-2 ring-neutral-900/10" : "hover:border-neutral-400"} disabled:bg-neutral-50`}
          value={q}
          disabled={full}
          aria-label={label}
          role="combobox"
          aria-controls={listId}
          aria-expanded={open && !full}
          aria-autocomplete="list"
          placeholder={full ? `You've picked ${max}. Remove one to change.` : placeholder}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              if (exact) add(exact);
              else if (canAddTyped) add(term);
              else if (term && matches[0]) add(matches[0]);
            }
          }}
          maxLength={60}
          enterKeyHint="done"
          autoComplete="off"
        />
        <span className="absolute right-3.5 top-1/2 mt-1 -translate-y-1/2"><Chevron open={open && !full} /></span>
      {open && !full && (canAddTyped || matches.length) ? (
        <div className={`${panel} ${place}`}>
          <ul id={listId} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto p-1">
            {canAddTyped ? (
              <li role="option" aria-selected={false}>
                <button type="button" data-opt onClick={() => add(term)} className={row}>
                  <span className="flex h-[18px] w-[18px] flex-none items-center justify-center rounded-[5px] bg-neutral-900 text-[14px] leading-none text-white">+</span>
                  <span>Add &ldquo;<span className="font-medium text-neutral-950">{term}</span>&rdquo;</span>
                </button>
              </li>
            ) : null}
            {matches.length ? (
              <li aria-hidden className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-[0.12em] text-neutral-400">
                {term ? "Suggestions" : "Popular"}
              </li>
            ) : null}
            {matches.map((o) => (
              <li key={o} role="option" aria-selected={false}>
                <button type="button" data-opt onClick={() => add(o)} className={row}>{o}</button>
              </li>
            ))}
          </ul>
          <div className="border-t border-neutral-100 bg-neutral-50/60 px-4 py-2.5 text-[12px] text-neutral-500">
            {value.length}/{max} chosen · press Enter to add what you typed
          </div>
        </div>
      ) : null}
      </div>
      {value.length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {value.map((v) => (
            <span key={v} className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white py-1.5 pl-3.5 pr-1.5 text-[14px] text-neutral-800">
              {v}
              <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}
                className="flex h-5 w-5 items-center justify-center rounded-full text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-900">
                <svg viewBox="0 0 20 20" aria-hidden className="h-3 w-3"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Single-answer dropdown, styled to match the others (no browser default menu). */
function Select({ label, options, value, onChange, placeholder = "Choose…" }: {
  label: string; options: readonly string[]; value: string; onChange: (v: string) => void; placeholder?: string;
}) {
  const { open, setOpen, box, trigger, move, place } = useDropdown();
  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      const sel = box.current?.querySelector<HTMLButtonElement>("[data-opt][aria-current='true']") ?? box.current?.querySelector<HTMLButtonElement>("[data-opt]");
      sel?.focus({ preventScroll: true });
    });
  }, [open, box]);

  return (
    <div ref={box} className="relative" onKeyDown={move}>
      <Trigger open={open} label={label} refEl={trigger} text={value || placeholder} empty={!value}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setOpen(true);
          }
        }} />
      {open ? (
        <div className={`${panel} ${place}`}>
          <ul role="listbox" aria-label={label} className="max-h-72 overflow-y-auto p-1">
            {options.map((o) => {
              const on = o === value;
              return (
                <li key={o} role="option" aria-selected={on}>
                  <button type="button" data-opt aria-current={on} onClick={() => { onChange(on ? "" : o); setOpen(false); trigger.current?.focus(); }}
                    className={`${row} justify-between ${on ? "bg-neutral-100 font-medium text-neutral-950" : ""}`}>
                    {o}
                    {on ? <Check className="text-neutral-900" /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function Q({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="mt-8 first:mt-0" data-error={error ? "1" : undefined}>
      <p className="text-[15px] font-medium text-neutral-900">{label}</p>
      {hint ? <p className="mt-0.5 text-[13px] text-neutral-500">{hint}</p> : null}
      {children}
      {error ? (
        <p role="alert" className="mt-2 text-[13px] text-red-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const QUICK = ["Boots", "Running shoes", "School shoes", "Padel", "Rugby", "Team kit", "Swimwear"];

function ProductPicker({ value, onChange, initial }: { value: string; onChange: (code: string, product: Product | null) => void; initial: Product | null }) {
  const { format } = useMoney();
  const [q, setQ] = useState("");
  const [sub, setSub] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [subs, setSubs] = useState<{ slug: string; name: string; count: number }[]>([]);
  const [note, setNote] = useState<SearchNote | null>(null);
  const [loading, setLoading] = useState(false);
  const [more, setMore] = useState(false);
  const [chosen, setChosen] = useState<Product | null>(initial);

  const url = (term: string, p: number) =>
    `/api/search?q=${encodeURIComponent(term)}${sub ? `&sub=${encodeURIComponent(sub)}` : ""}${p > 1 ? `&page=${p}` : ""}`;

  // Every match, not just the first few: page 1 here, the rest via "Show more".
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setLoading(true);
      fetch(url(term, 1), { signal: ctrl.signal })
        .then((r) => r.json())
        .then((d) => {
          const l = d?.listing ?? {};
          setResults(l.products ?? []);
          setTotal(Number(l.total) || 0);
          setPage(1);
          setPageCount(Number(l.pageCount) || 1);
          if (!sub) setSubs((l.facets?.subs ?? []).filter((x: { count: number }) => x.count > 0));
          setNote(l.searchNote ?? null);
          setLoading(false);
        })
        .catch(() => setLoading(false));
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, sub]);

  function showMore() {
    if (more || page >= pageCount) return;
    setMore(true);
    fetch(url(q.trim(), page + 1))
      .then((r) => r.json())
      .then((d) => {
        const extra: Product[] = d?.listing?.products ?? [];
        setResults((cur) => [...cur, ...extra.filter((x) => !cur.some((c) => c.code === x.code))]);
        setPage((n) => n + 1);
      })
      .finally(() => setMore(false));
  }

  function search(term: string) {
    setQ(term);
    setSub("");
  }

  if (value && chosen) {
    return (
      <div className="mt-3 flex items-center gap-3.5 rounded-xl border border-neutral-200 p-3">
        <span className="h-16 w-16 flex-none overflow-hidden rounded-lg bg-neutral-50">
          <ProductImage product={chosen} src={chosen.imageUrl} className="h-full w-full object-contain" sizes="64px" width={128} height={128} priority />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block text-[14px] font-medium leading-snug text-neutral-900">{chosen.displayName || chosen.title}</span>
          <span className="text-[13px] text-neutral-500">{format(chosen.price)}</span>
        </span>
        <button type="button" onClick={() => { onChange("", null); setChosen(null); }} className="flex-none px-2 text-[13px] font-medium text-neutral-600 underline underline-offset-2 hover:text-neutral-900">
          Change
        </button>
      </div>
    );
  }
  const searching = q.trim().length >= 2;
  return (
    <div className="mt-3">
      <div className="relative">
        <svg viewBox="0 0 20 20" aria-hidden className="pointer-events-none absolute left-4 top-1/2 mt-1 h-5 w-5 -translate-y-1/2 text-neutral-400">
          <circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m14 14 4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          className={`${field} pl-12`}
          value={q}
          onChange={(e) => search(e.target.value)}
          placeholder="Search boots, school shoes, rugby…"
          aria-label="Search products"
          enterKeyHint="search"
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {QUICK.map((k) => (
          <button key={k} type="button" onClick={() => search(k)} className={`min-h-9 rounded-full px-3.5 text-[13px] font-medium transition ${q === k ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"}`}>
            {k}
          </button>
        ))}
      </div>
      {searching ? (
        <div className="mt-3 overflow-hidden rounded-xl border border-neutral-200 bg-white">
          {results.length ? (
            <div className="border-b border-neutral-100 px-3 py-2.5">
              <p className="px-1 text-[13px] text-neutral-500" role="status">
                {total} {total === 1 ? "product" : "products"}{sub ? ` in ${subs.find((x) => x.slug === sub)?.name ?? "this group"}` : ""}
              </p>
              {subs.length > 1 ? (
                <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
                  {[{ slug: "", name: "All", count: 0 }, ...subs].map((x) => (
                    <button key={x.slug || "all"} type="button" onClick={() => setSub(x.slug)}
                      className={`flex-none rounded-full px-3 py-1.5 text-[12px] font-medium transition ${sub === x.slug ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"}`}>
                      {x.name}{x.count ? <span className="ml-1 opacity-60">{x.count}</span> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          {note && results.length ? (
            <p className="border-b border-neutral-100 bg-neutral-50 px-4 py-2.5 text-[13px] text-neutral-600" role="status">
              {note.corrected && !note.closest ? <>Showing results for <strong className="text-neutral-900">{note.corrected}</strong></> : note.message}
            </p>
          ) : null}
          {loading && !results.length ? (
            <ul aria-hidden>
              {[0, 1, 2].map((i) => (
                <li key={i} className="flex items-center gap-3 p-3">
                  <span className="h-14 w-14 animate-pulse rounded-xl bg-neutral-100" />
                  <span className="flex-1 space-y-2"><span className="block h-3 w-3/4 animate-pulse rounded bg-neutral-100" /><span className="block h-3 w-1/4 animate-pulse rounded bg-neutral-100" /></span>
                </li>
              ))}
            </ul>
          ) : results.length ? (
            <div className={`max-h-[520px] overflow-y-auto overscroll-contain transition-opacity ${loading ? "opacity-60" : ""}`}>
            <ul className="divide-y divide-neutral-100">
              {results.map((p) => (
                <li key={p.code}>
                  <button type="button" onClick={() => { onChange(p.code, p); setChosen(p); }} className="flex w-full items-center gap-3 p-3 text-left transition hover:bg-neutral-50">
                    <span className="h-14 w-14 flex-none overflow-hidden rounded-xl bg-neutral-50">
                      <ProductImage product={p} src={p.imageUrl} className="h-full w-full object-contain" sizes="56px" width={112} height={112} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[14px] font-medium leading-snug text-neutral-900">{p.displayName || p.title}</span>
                      <span className="text-[13px] text-neutral-500">{format(p.price)}</span>
                    </span>
                    <span className="flex-none text-[13px] font-medium text-neutral-500">Choose</span>
                  </button>
                </li>
              ))}
            </ul>
            {page < pageCount ? (
              <div className="border-t border-neutral-100 p-3">
                <button type="button" onClick={showMore} disabled={more}
                  className="h-10 w-full rounded-full border border-neutral-300 text-[13px] font-medium text-neutral-800 transition hover:border-neutral-500 disabled:opacity-60">
                  {more ? "Loading…" : `Show more (${Math.max(0, total - results.length)} left)`}
                </button>
              </div>
            ) : null}
            </div>
          ) : (
            <p className="p-4 text-sm text-neutral-500">No matches for &ldquo;{q.trim()}&rdquo;. Try &ldquo;boots&rdquo;, &ldquo;running&rdquo; or &ldquo;school shoes&rdquo;.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** 0811234567 -> "081 123 4567" as the user types; +264 numbers keep their prefix. */
function formatWhatsapp(raw: string) {
  const plus = raw.trim().startsWith("+");
  const d = raw.replace(/\D/g, "").slice(0, plus ? 12 : 10);
  if (plus) return `+${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8)}`.trim();
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(" ");
}

type Errors = Partial<Record<keyof OpeningAnswers, string>>;

export function OpeningForm() {
  const router = useRouter();
  const [a, setA] = useState<OpeningAnswers>(EMPTY);
  const [pick, setPick] = useState<Product | null>(null);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"existing" | null>(null);
  const [company, setCompany] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const restored = useRef(false);
  // This browser already got a coupon: show it instead of the questionnaire.
  const [mine, setMine] = useState<string | null>(null);

  // Keep answers if the page is refreshed or the back button is used.
  useEffect(() => {
    void Promise.resolve().then(() => {
      try {
        const signedUp = localStorage.getItem(OPENING_SIGNED_UP_KEY);
        if (signedUp) setMine(signedUp);
      } catch {
        // Storage blocked: the server still allows one coupon per email and number.
      }
      try {
        const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as { a?: OpeningAnswers; step?: number; pick?: Product } | null;
        if (saved?.a) {
          setA({ ...EMPTY, ...saved.a });
          setStep(Math.max(0, Number(saved.step) || 0));
          setPick(saved.pick ?? null);
        }
      } catch {
        // Storage blocked or corrupt: start fresh.
      }
      restored.current = true;
    });
  }, []);
  useEffect(() => {
    if (!restored.current) return;
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ a, step, pick }));
    } catch {
      // Storage blocked: nothing else breaks.
    }
  }, [a, step, pick]);

  const set = <K extends keyof OpeningAnswers>(k: K, v: OpeningAnswers[K]) => {
    setErrors((e) => ({ ...e, [k]: undefined }));
    setFormError("");
    setA((s) => ({ ...s, [k]: v }));
  };

  const keys: StepKey[] = ["you", "sports", "pick", ...(needsOrgStep(a.buysFor) ? (["org"] as StepKey[]) : []), "finish"];
  const at = Math.min(step, keys.length - 1);
  const current = keys[at]!;
  const last = at === keys.length - 1;
  const meta = STEP_META[current];

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, [current]);

  function validate(): Errors {
    const e: Errors = {};
    if (current === "you") {
      if (a.name.trim().length < 2) e.name = "Enter your full name.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email.trim())) e.email = "Enter a valid email, e.g. name@gmail.com.";
      const digits = a.whatsapp.replace(/\D/g, "");
      if (!(digits.length === 10 && digits.startsWith("0")) && !(digits.length === 12 && digits.startsWith("264"))) {
        e.whatsapp = "Enter a Namibian number, e.g. 081 234 5678.";
      }
      if (!a.town) e.town = "Choose where you live.";
    }
    if (current === "org" && a.orgName.trim().length < 2) e.orgName = "Enter the school or club name.";
    if (current === "finish") {
      if (!a.marketingConsent) e.marketingConsent = "Tick this so we can send your coupon.";
      if (!a.privacyConsent) e.privacyConsent = "Please agree to the privacy policy.";
    }
    return e;
  }

  async function next() {
    if (busy) return;
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      requestAnimationFrame(() => document.querySelector("[data-error]")?.scrollIntoView({ behavior: "smooth", block: "center" }));
      return;
    }
    if (!last) {
      setStep(at + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/opening", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...a, company }),
      });
      const data = (await res.json().catch(() => ({}))) as { code?: string; existing?: boolean; error?: string };
      if (!res.ok) {
        setFormError(data.error ?? "We couldn't save your answers. Please try again.");
        return;
      }
      try {
        localStorage.setItem(OPENING_SIGNED_UP_KEY, data.code ?? "1");
        sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        // Storage blocked: the pop-up may show again, nothing else breaks.
      }
      if (data.code) router.push(`/c/${data.code}?new=1`);
      else setDone("existing");
    } catch {
      setFormError("No connection. Please check your internet and try again.");
    } finally {
      setBusy(false);
    }
  }

  function back() {
    setErrors({});
    setFormError("");
    setStep(Math.max(0, at - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const t = e.target as HTMLElement;
    if (e.key === "Enter" && t.tagName === "INPUT" && (t as HTMLInputElement).type !== "checkbox" && t.getAttribute("aria-label") !== "Search products") {
      e.preventDefault();
      void next();
    }
  }

  if (mine && !done) {
    const hasCode = /^RSH-OPEN-[A-Z0-9]{6}$/.test(mine);
    return (
      <div className="py-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-neutral-900 text-white"><Check className="h-6 w-6" /></span>
        <p className="mt-4 text-xl font-semibold tracking-tight">You already have your coupon</p>
        <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-neutral-600">
          It&apos;s one {COUPON_RATE}% coupon per person. We emailed it to you when you signed up, so check your inbox, and the Promotions or Spam folder.
        </p>
        {hasCode ? (
          <Link href={`/c/${mine}`} className="mt-6 inline-flex h-12 items-center justify-center rounded-full bg-neutral-950 px-7 text-[15px] font-medium text-white transition hover:bg-neutral-800">
            View my coupon
          </Link>
        ) : null}
        <p className="mt-6 text-[13px] text-neutral-500">
          Signing up someone else on this device?{" "}
          <button type="button" onClick={() => setMine(null)} className="font-medium text-neutral-700 underline underline-offset-2 hover:text-neutral-900">
            Use a different email and number
          </button>
        </p>
      </div>
    );
  }

  if (done === "existing") {
    return (
      <div className="py-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-neutral-900 text-white"><Check className="h-6 w-6" /></span>
        <p className="mt-4 text-xl font-semibold tracking-tight">You&apos;re already signed up</p>
        <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-neutral-600">
          That email or WhatsApp number already has a {COUPON_RATE}% coupon (one per person). We&apos;ve sent it again to the email you first used. Check your inbox, and the Promotions or Spam folder.
        </p>
      </div>
    );
  }

  const summary: [string, string][] = [
    ["Name", a.name],
    ["Email", a.email],
    ["WhatsApp", a.whatsapp],
    ["Town", a.town],
    ["Sports", a.sports.join(", ") || "Not chosen"],
    ["Your pick", pick ? pick.displayName || pick.title : "Not chosen"],
    ...(needsOrgStep(a.buysFor) ? ([["School / club", a.orgName]] as [string, string][]) : []),
  ];

  return (
    <div onKeyDown={onKey}>
      <style>{`@keyframes rshStep{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}@keyframes rshPop{from{opacity:0;transform:translateY(-4px) scale(.98)}to{opacity:1;transform:none}}`}</style>
      <div role="group" aria-label={`Step ${at + 1} of ${keys.length}`}>
        <div className="flex items-center justify-between text-[13px] text-neutral-500">
          <span>Step {at + 1} of {keys.length}</span>
          <span>{meta.name}</span>
        </div>
        <div className="mt-2.5 h-0.5 overflow-hidden rounded-full bg-neutral-200">
          <div className="h-full bg-neutral-900 transition-all duration-500" style={{ width: `${((at + 1) / keys.length) * 100}%` }} />
        </div>
      </div>

      <div key={current} style={{ animation: "rshStep .3s ease-out" }} className="pb-8 pt-8">
        <h2 ref={titleRef} tabIndex={-1} style={{ outline: "none", boxShadow: "none" }}
          className="text-[22px] font-semibold tracking-tight text-neutral-950 outline-none focus:outline-none focus-visible:outline-none sm:text-[26px]">
          {meta.title}
        </h2>
        <p className="mt-1.5 text-[15px] text-neutral-500">{meta.sub}</p>

        <div className="mt-8">
          {current === "you" ? (
            <>
              <Q label="Full name" error={errors.name}>
                <input className={field} value={a.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" placeholder="e.g. Anna Shikongo" />
              </Q>
              <Q label="Email" hint="Your coupon is sent here." error={errors.email}>
                <input className={field} type="email" inputMode="email" value={a.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" placeholder="name@gmail.com" />
              </Q>
              <Q label="WhatsApp number" error={errors.whatsapp}>
                <input className={field} type="tel" inputMode="tel" value={a.whatsapp} onChange={(e) => set("whatsapp", formatWhatsapp(e.target.value))} placeholder="081 234 5678" autoComplete="tel" />
              </Q>
              <Q label="Where do you live?" error={errors.town}>
                <Select label="Where do you live?" options={TOWNS} value={a.town} onChange={(v) => set("town", v)} placeholder="Choose your town" />
              </Q>
              <input tabIndex={-1} autoComplete="off" aria-hidden className="absolute left-[-9999px] h-0 w-0" value={company} onChange={(e) => setCompany(e.target.value)} name="company" />
            </>
          ) : null}
          {current === "sports" ? (
            <>
              <Q label="Do you or your family play any sports?" hint="Optional. Choose “I don't play sports” if none.">
                <MultiSelect label="Sports played" options={SPORTS} value={a.sports} onChange={(v) => set("sports", v)} exclusive={NO_SPORT} placeholder="Choose sports" />
              </Q>
              <Q label="Who do you usually buy for?" hint="Optional">
                <MultiSelect label="Who you buy for" options={BUYS_FOR} value={a.buysFor} onChange={(v) => set("buysFor", v)} />
              </Q>
              <Q label="What would you most like to find in our store?" hint={`Optional. Type anything, or pick a suggestion. Up to ${MAX_WANTS}.`}>
                <TypeSelect label="What you want in the store" options={WANTS} value={a.wants} onChange={(v) => set("wants", v)} max={MAX_WANTS} placeholder="e.g. Nike running shoes, rugby balls…" />
              </Q>
              <Q label="How much do you usually spend per visit?" hint="Optional">
                <Select label="Spend per visit" options={SPEND} value={a.spend} onChange={(v) => set("spend", v)} />
              </Q>
            </>
          ) : null}
          {current === "pick" ? (
            <>
              <Q label={`The product you'd like with your ${COUPON_RATE}%`} hint="Optional. Search the shop or tap a suggestion.">
                <ProductPicker value={a.wishCode} initial={pick} onChange={(code, p) => { set("wishCode", code); setPick(p); }} />
              </Q>
              <Q label="What would make you visit in January?" hint={`Optional. Up to ${MAX_DRAWS}.`}>
                <MultiSelect label="What would bring you in" options={DRAWS} value={a.draws} onChange={(v) => set("draws", v)} max={MAX_DRAWS} />
              </Q>
            </>
          ) : null}
          {current === "org" ? (
            <>
              <Q label="School or club name" error={errors.orgName}><input className={field} value={a.orgName} onChange={(e) => set("orgName", e.target.value)} placeholder="e.g. Walvis Bay Private School" /></Q>
              <Q label="Your role"><input className={field} value={a.orgRole} onChange={(e) => set("orgRole", e.target.value)} placeholder="e.g. sports teacher, coach" /></Q>
              <Q label="Roughly how many players or learners?"><Select label="Number of players or learners" options={ORG_SIZES} value={a.orgSize} onChange={(v) => set("orgSize", v)} /></Q>
            </>
          ) : null}
          {current === "finish" ? (
            <>
              <dl className="divide-y divide-neutral-100 border-y border-neutral-200 text-[14px]">
                {summary.map(([k, v]) => (
                  <div key={k} className="flex gap-3 py-2.5">
                    <dt className="w-24 flex-none text-neutral-500">{k}</dt>
                    <dd className="min-w-0 break-words text-neutral-900">{v}</dd>
                  </div>
                ))}
              </dl>
              <button type="button" onClick={() => setStep(0)} className="mt-3 text-[13px] font-medium text-neutral-600 underline underline-offset-2 hover:text-neutral-900">
                Edit details
              </button>
              <Q label="Anything else you'd like us to stock?" hint="Optional">
                <textarea className={`${field} h-28 py-3`} value={a.notes} onChange={(e) => set("notes", e.target.value)} maxLength={500} />
              </Q>
              <div className="mt-8 space-y-4" data-error={errors.marketingConsent || errors.privacyConsent ? "1" : undefined}>
                <label className={`flex cursor-pointer items-start gap-3 text-[14px] leading-relaxed ${errors.marketingConsent ? "text-red-700" : "text-neutral-700"}`}>
                  <input type="checkbox" className="mt-0.5 h-[18px] w-[18px] flex-none accent-neutral-900" checked={a.marketingConsent} onChange={(e) => set("marketingConsent", e.target.checked)} />
                  <span><span className="font-medium text-neutral-900">Send me my coupon and offers from RAPPI Sports Hub</span> by email and WhatsApp. I can unsubscribe at any time.</span>
                </label>
                <label className={`flex cursor-pointer items-start gap-3 text-[14px] leading-relaxed ${errors.privacyConsent ? "text-red-700" : "text-neutral-700"}`}>
                  <input type="checkbox" className="mt-0.5 h-[18px] w-[18px] flex-none accent-neutral-900" checked={a.privacyConsent} onChange={(e) => set("privacyConsent", e.target.checked)} />
                  <span>I agree to the <Link href="/privacy" className="underline underline-offset-2" target="_blank">privacy policy</Link>.</span>
                </label>
                {errors.marketingConsent || errors.privacyConsent ? (
                  <p role="alert" className="text-[13px] text-red-600">{errors.marketingConsent ?? errors.privacyConsent}</p>
                ) : null}
              </div>
            </>
          ) : null}
        </div>

        {formError ? <p role="alert" className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{formError}</p> : null}
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-neutral-200 bg-white/95 px-4 py-4 backdrop-blur sm:static sm:mx-0 sm:px-0 sm:pb-0 sm:pt-6">
        <div className="flex items-center gap-3">
          {at > 0 ? (
            <button type="button" onClick={back} className="h-12 rounded-full px-5 text-[14px] font-medium text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900">
              Back
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={() => void next()}
            className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-neutral-950 px-6 text-[15px] font-medium text-white transition hover:bg-neutral-800 active:scale-[0.99] disabled:opacity-60"
          >
            {busy ? (
              <>
                <svg viewBox="0 0 24 24" className="h-5 w-5 animate-spin" aria-hidden><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3" opacity=".25" /><path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
                Creating your coupon
              </>
            ) : last ? (
              <>Get my {COUPON_RATE}% coupon</>
            ) : (
              <>
                Continue <Arrow />
              </>
            )}
          </button>
        </div>
        <p className="mt-3 text-center text-[12px] text-neutral-400">
          {COUPON_RATE}% off one order · valid {COUPON_VALID_LABEL} · in store or online · one coupon per person
        </p>
      </div>
    </div>
  );
}
