import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { EU_TO_UK } from "@/lib/shoe-sizes";
import { whatsappUrl } from "@/lib/site-contact";

export const metadata: Metadata = {
  title: "Size guide",
  description:
    "Shoe sizes in UK and EU, and how our clothing sizes run. Ask us on WhatsApp if you are between sizes.",
  alternates: { canonical: "/size-guide" },
};

const headingClass =
  "font-[family-name:var(--font-oswald)] text-xl uppercase tracking-tight text-[var(--text-secondary)] sm:text-2xl";
const textClass = "text-sm leading-7 text-[var(--muted)] sm:text-base";
const cellClass = "border-b border-[var(--border)] px-3 py-2 text-left tabular-nums";

function shoeRows(from: number, to: number) {
  return Object.entries(EU_TO_UK)
    .filter(([eu]) => Number(eu) >= from && Number(eu) <= to)
    .sort((a, b) => Number(a[0]) - Number(b[0]));
}

function ShoeTable({ rows }: { rows: [string, string][] }) {
  return (
    <table className="mt-4 w-full max-w-md border-collapse text-sm">
      <thead>
        <tr>
          <th className={`${cellClass} font-semibold text-ink`}>UK (Namibia)</th>
          <th className={`${cellClass} font-semibold text-ink`}>EU</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([eu, uk]) => (
          <tr key={eu}>
            <td className={cellClass}>{uk}</td>
            <td className={cellClass}>{eu}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function SizeGuidePage() {
  const ask = whatsappUrl("Hi Rappi Sports Hub, I need help choosing a size.");
  return (
    <div>
      <PageHeader
        crumbs={[{ href: "/", key: "common.home" }, { label: "Size guide" }]}
        title="Size guide"
        description="Our shoes are made in EU sizes. On this site we show the Namibian (UK) size. Use the tables below to compare."
      />
      <div className="page-shell grid gap-12 py-10 lg:grid-cols-2 lg:py-14">
        <section>
          <h2 className={headingClass}>Adult shoes</h2>
          <ShoeTable rows={shoeRows(35, 50)} />
        </section>
        <section>
          <h2 className={headingClass}>Kids shoes</h2>
          <ShoeTable rows={shoeRows(20, 34.5)} />
        </section>
        <section className="lg:col-span-2 max-w-3xl">
          <h2 className={headingClass}>Clothing</h2>
          <p className={`${textClass} mt-3`}>
            Shirts, shorts, tracksuits and jackets use letter sizes (XS, S, M, L, XL and up). Kids
            clothing sizes are shown on each product. If you are between two sizes, we suggest the
            bigger one.
          </p>
          <p className={`${textClass} mt-3`}>
            Not sure?{" "}
            {ask ? (
              <a href={ask} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--accent)]">
                Ask us on WhatsApp
              </a>
            ) : (
              "Ask us"
            )}{" "}
            and we will help you choose. Wrong size? See our{" "}
            <Link href="/returns" className="font-semibold text-[var(--accent)]">
              returns and exchanges
            </Link>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
