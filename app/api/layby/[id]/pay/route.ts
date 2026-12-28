import { NextResponse } from "next/server";
import { startLaybyCardPayment } from "@/lib/layby-card-payment";
import { consumeRateLimit } from "@/lib/rate-limit";
import { createRequestClient } from "@/lib/supabase/request";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Customer pays part of a layby balance by card (DPO). Body: { amount }. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id.toUpperCase();
  let body: { amount?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const supabase = await createRequestClient(req);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to pay your layby." }, { status: 401 });

  const allowed = await consumeRateLimit(`layby-pay:${user.id}`, 10).catch(() => false);
  if (!allowed) return NextResponse.json({ error: "Too many payment attempts. Try again later." }, { status: 429 });

  const result = await startLaybyCardPayment(id, user.id, body.amount);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  return NextResponse.json({
    paymentUrl: result.paymentUrl,
    companyRef: result.companyRef,
    transToken: result.transToken,
    amount: result.amount,
    balanceAfter: result.balanceAfter,
  });
}
