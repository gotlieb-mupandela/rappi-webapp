import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { formatPrice as nad } from "@/lib/format";
import { LAYBY, laybyPlan } from "@/lib/layby";
import { LAYBY_TERMS, LAYBY_TERMS_INTRO, LAYBY_TERMS_VERSION } from "@/lib/layby-terms";
import { TERMS_ADDRESS, TERMS_COMPANY } from "@/app/terms/terms";

export const metadata: Metadata = {
  title: "Layby terms",
  description:
    "How layby works at RAPPI Sports Hub: 20% deposit, the rest within 3 months, and the full Layby Agreement.",
  alternates: { canonical: "/layby-terms" },
};

const headingClass =
  "font-[family-name:var(--font-oswald)] text-xl uppercase tracking-tight text-[var(--text-secondary)] sm:text-2xl";
const textClass = "text-sm leading-7 text-[var(--muted)] sm:text-base";
const linkClass = "font-semibold text-[var(--accent)] hover:text-[var(--accent-bright)]";


export default function LaybyTermsPage() {
  const example = laybyPlan(1000);
  const steps: [string, string][] = [
    ["Fill your bag", `Add N$${LAYBY.MIN_ORDER} or more of items that are not on a promotion, then tap Layby in your bag.`],
    ["Sign and pay 20%", "Read and sign the Layby Agreement online, then pay the 20% deposit by card. Your items are reserved."],
    ["Pay the rest in 3 months", `Pay any amount from N$${LAYBY.MIN_PAYMENT} at any time in My account or in store. We remind you before each date.`],
    ["Get your order", "When it's fully paid, we send it or you collect it at the Hub."],
  ];

  return (
    <div>
      <PageHeader
        crumbs={[{ href: "/", key: "common.home" }, { href: "/terms", key: "footer.terms" }, { label: "Layby terms" }]}
        eyebrow="Legal"
        title="Layby terms"
        description="Layby Agreement"
      />
      <div className="page-shell py-10 lg:py-14">
        <article className="max-w-3xl">
          <p className={textClass}>{TERMS_COMPANY}</p>
          <p className={textClass}>{TERMS_ADDRESS}</p>
          <p className="mt-3 text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Version: {LAYBY_TERMS_VERSION}</p>

          <section className="mt-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
            <h2 className={headingClass}>How layby works</h2>
            <ol className="mt-4 grid gap-4 sm:grid-cols-2">
              {steps.map(([title, body], i) => (
                <li key={title} className="flex gap-3">
                  <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-[var(--accent)] text-sm font-bold text-white">
                    {i + 1}
                  </span>
                  <span className="text-sm leading-6">
                    <span className="block font-semibold text-[var(--text-secondary)]">{title}</span>
                    <span className="text-[var(--muted)]">{body}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className={`${textClass} mt-5`}>
              Example: on a {nad(example.total)} order you pay {nad(example.deposit)} today, then {LAYBY.TERM_MONTHS} payments of
              about {nad(example.monthly)}. No interest. Changed your mind? Cancel within {LAYBY.FREE_CANCEL_DAYS} days and you get
              everything back. After that a {Math.round(LAYBY.FEE_RATE * 100)}% admin fee applies (never more than you&apos;ve paid).
            </p>
          </section>

          <section className="mt-10">
            <h2 className={headingClass}>Layby Agreement</h2>
            {LAYBY_TERMS_INTRO.map((p) => (
              <p key={p} className={`${textClass} mt-3`}>
                {p}
              </p>
            ))}
          </section>

          {LAYBY_TERMS.map((section) => (
            <section key={section.number} id={`layby-${section.number}`} className="mt-10 scroll-mt-24">
              <h2 className={headingClass}>
                {section.number}. {section.title}
              </h2>
              <ol className="mt-3 space-y-3">
                {section.items.map((item, i) => (
                  <li key={item} className={`${textClass} grid grid-cols-[3rem_minmax(0,1fr)]`}>
                    <span className="font-semibold text-[var(--text-secondary)]">
                      {section.number}.{i + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            </section>
          ))}

          <p className={`${textClass} mt-12 border-t border-[var(--border)] pt-6`}>
            See also our{" "}
            <Link href="/terms#clause-7" className={linkClass}>
              Terms and Conditions (clause 7)
            </Link>
            , the{" "}
            <Link href="/returns" className={linkClass}>
              Returns Policy
            </Link>{" "}
            and our{" "}
            <Link href="/privacy" className={linkClass}>
              privacy policy
            </Link>
            .
          </p>
        </article>
      </div>
    </div>
  );
}
