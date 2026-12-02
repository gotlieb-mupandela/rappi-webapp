"use client";

import { useT } from "@/components/locale-provider";
import type { Order } from "@/lib/types";
import { cn } from "@/lib/utils";

export const ORDER_STATUS_LABEL: Record<Order["status"], string> = {
  layby: "account.statusLayby",
  reserved: "account.statusReserved",
  preparing: "account.statusPreparing",
  shipped: "account.statusShipped",
  delivered: "account.statusDelivered",
  cancelled: "account.statusCancelled",
};

const PILL_CLASS: Record<Order["status"], string> = {
  layby: "bg-[#e8f6df] text-[#1f5a0b]",
  reserved: "bg-[#fff1d6] text-[#8a5a00]",
  preparing: "bg-[#e6efff] text-[#1d4fb4]",
  shipped: "bg-[#e8f6df] text-[#1f5a0b]",
  delivered: "bg-[#eceeea] text-[#3a3e3a]",
  cancelled: "bg-[#fdebed] text-[#b3202f]",
};

export function OrderStatusPill({
  status,
  className,
}: {
  status: Order["status"];
  className?: string;
}) {
  const t = useT();
  const key = ORDER_STATUS_LABEL[status];
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full pl-2 pr-2.5 text-xs font-semibold",
        PILL_CLASS[status] ?? "bg-[#eceeea] text-[#3a3e3a]",
        className,
      )}
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {key ? t(key) : status}
    </span>
  );
}
