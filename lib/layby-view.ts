import { laybyBalance, laybyPlan, money } from "@/lib/layby";

type LaybyLike = { total: number; paid: number; opened_at: string; final_due_at: string };

export type LaybyStep = {
  kind: "deposit" | "instalment" | "final";
  date: Date;
  /** Amount that must be paid in total for this step to count as done. */
  need: number;
  done: boolean;
};

/** Everything the account screens show about one layby: progress, plan steps and the next date. */
export function laybyOverview(l: LaybyLike) {
  const total = Number(l.total);
  const paid = Number(l.paid);
  const pct = total > 0 ? Math.max(0, Math.min(100, Math.round((paid / total) * 100))) : 0;
  const plan = laybyPlan(total, new Date(l.opened_at));
  const last = plan.dates.length - 1;
  const steps: LaybyStep[] = [
    { kind: "deposit" as const, date: new Date(l.opened_at), need: plan.deposit },
    ...plan.dates.map((date, i) => ({
      kind: (i === last ? "final" : "instalment") as LaybyStep["kind"],
      date,
      need: i === last ? total : money(Math.min(total, plan.deposit + plan.monthly * (i + 1))),
    })),
  ].map((s) => ({ ...s, done: paid + 0.01 >= s.need }));
  const open = steps.find((s) => !s.done);
  return {
    total,
    paid,
    pct,
    steps,
    balance: laybyBalance(l),
    nextDate: open ? open.date : new Date(l.final_due_at),
  };
}
