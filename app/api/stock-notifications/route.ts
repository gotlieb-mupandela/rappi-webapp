import { NextResponse } from "next/server";
import { consumeRateLimit } from "@/lib/rate-limit";
import { sendStockNotifyConfirmationEmail } from "@/lib/stock-notify";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clientIp(request: Request) {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = (searchParams.get("code") || "").trim();
  const size = (searchParams.get("size") || "").trim();
  if (!code) {
    return NextResponse.json({ error: "Missing code." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) {
    return NextResponse.json({ subscribed: false, authenticated: false });
  }

  const admin = createAdminClient();
  const query = admin
    .from("stock_notifications")
    .select("id")
    .ilike("email", user.email.trim())
    .eq("product_code", code)
    .is("notified_at", null);
  if (size) query.eq("size", size);

  const { data, error } = await query.limit(1).maybeSingle();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ subscribed: Boolean(data), authenticated: true });
}

export async function POST(request: Request) {
  let body: { email?: unknown; productCode?: unknown; productName?: unknown; size?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const productCode = String(body.productCode || "").trim().slice(0, 80);
  const productName = String(body.productName || productCode).trim().slice(0, 200);
  const size = String(body.size || "").trim().slice(0, 40);
  if (!productCode) {
    return NextResponse.json({ error: "Product code is required." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let email = "";
  let userId: string | null = null;
  let customerName: string | null = null;

  const admin = createAdminClient();

  if (user?.email) {
    email = user.email.trim().toLowerCase();
    userId = user.id;
    const { data: profile } = await admin
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();
    customerName = profile?.full_name?.trim() || null;
  } else {
    email = String(body.email || "").trim().toLowerCase().slice(0, 160);
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    try {
      const allowed = await consumeRateLimit(`stock-notify:${clientIp(request)}`, 20, 3600);
      if (!allowed) {
        return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
      }
    } catch {
      // Allow if rate limiter RPC is unavailable.
    }
  }

  const { data: existing } = await admin
    .from("stock_notifications")
    .select("id")
    .ilike("email", email)
    .eq("product_code", productCode)
    .eq("size", size)
    .is("notified_at", null)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ ok: true, email, alreadySubscribed: true });
  }

  const { error } = await admin.from("stock_notifications").insert({
    user_id: userId,
    email,
    customer_name: customerName,
    product_code: productCode,
    product_name: productName,
    size,
  });

  if (error && error.code !== "23505") {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const alreadySubscribed = error?.code === "23505";
  let confirmationSent = false;
  if (!alreadySubscribed) {
    try {
      await sendStockNotifyConfirmationEmail({
        email,
        customerName,
        productCode,
        productName,
        size,
      });
      confirmationSent = true;
    } catch (err) {
      console.error("[stock-notifications] confirmation email failed:", err);
    }
  }

  return NextResponse.json({
    ok: true,
    email,
    alreadySubscribed,
    confirmationSent,
  });
}
