"use client";

import { useT } from "@/components/locale-provider";
import { laybyState } from "@/lib/layby";

const CLASS: Record<string, string> = {
  active: "bg-[#e8f6df] text-[#1f5a0b]",
  overdue: "bg-[#fff1d6] text-[#8a5a00]",
  expired: "bg-[#fdebed] text-[#b3202f]",
  paid: "bg-[#eceeea] text-[#3a3e3a]",
  cancelled: "bg-[#eceeea] text-[#727772]",
};
const LABEL: Record<string, string> = {
  active: "layby.statusActive",
  overdue: "layby.statusOverdue",
  expired: "layby.statusExpired",
  paid: "layby.statusPaid",
  cancelled: "layby.statusCancelled",
};

export function LaybyStatusPill({
  layby,
}: {
  layby: { status: string; total: number; paid: number; opened_at: string; final_due_at: string; last_payment_at: string | null };
}) {
  const t = useT();
  const s = laybyState(layby);
  return (
    <span
      className={`inline-flex h-[26px] items-center gap-1.5 whitespace-nowrap rounded-full pl-2.5 pr-3 text-[12.5px] font-semibold ${CLASS[s]}`}
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {t(LABEL[s] ?? s)}
    </span>
  );
}
