import type { Metadata } from "next";
import { OpeningForm } from "@/components/opening-form";
import { COUPON_RATE, COUPON_VALID_LABEL, OPENING_DAY_LABEL } from "@/lib/opening-options";

export const metadata: Metadata = {
  title: `Store opening: get ${COUPON_RATE}% off`,
  description: `RAPPI Sports Hub opens in Walvis Bay on ${OPENING_DAY_LABEL}. Answer a few questions and get a personal ${COUPON_RATE}% coupon, valid ${COUPON_VALID_LABEL}.`,
  alternates: { canonical: "/opening" },
};

export default function OpeningPage() {
  return (
    <div className="min-h-screen bg-white">
      <div className="page-shell pb-16 pt-10 sm:pb-24 sm:pt-16">
        <div className="mx-auto max-w-xl">
          <p className="text-[12px] font-medium uppercase tracking-[0.18em] text-neutral-500">
            New store · Walvis Bay · {OPENING_DAY_LABEL}
          </p>
          <h1 className="mt-3 text-[32px] font-semibold leading-[1.1] tracking-tight text-neutral-950 sm:text-[42px]">
            {COUPON_RATE}% off at our opening
          </h1>
          <p className="mt-4 text-[16px] leading-relaxed text-neutral-600">
            Answer a few quick questions and we&apos;ll send you a personal {COUPON_RATE}% coupon, valid {COUPON_VALID_LABEL},
            in store or online. Takes about 2 minutes.
          </p>
          <div className="mt-10 border-t border-neutral-200 pt-8 sm:mt-12 sm:pt-10">
            <OpeningForm />
          </div>
        </div>
      </div>
    </div>
  );
}
