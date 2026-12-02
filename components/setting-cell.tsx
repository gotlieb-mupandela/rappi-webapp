import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One cell of the dashboard settings card: icon chip and control on top, title and hint below. */
export function SettingCell({
  icon,
  control,
  title,
  hint,
  danger = false,
}: {
  icon: ReactNode;
  control: ReactNode;
  title: string;
  hint: string;
  danger?: boolean;
}) {
  return (
    <div className="min-w-0 px-6 py-5 sm:px-7">
      <div className="mb-4 flex h-9 items-center justify-between gap-3">
        <span
          aria-hidden
          className={cn(
            "grid h-[34px] w-[34px] place-items-center rounded-[11px] [&>svg]:h-4 [&>svg]:w-4",
            danger ? "bg-[#fdebed] text-[#c8283a]" : "bg-[#f1f2ef] text-[#3a3e3a]",
          )}
        >
          {icon}
        </span>
        {control}
      </div>
      <p className={cn("text-[15.5px] font-semibold tracking-[-0.018em]", danger ? "text-[#c8283a]" : "text-black")}>
        {title}
      </p>
      <p className="mt-0.5 text-[13px] leading-5 text-[#727772]">{hint}</p>
    </div>
  );
}
