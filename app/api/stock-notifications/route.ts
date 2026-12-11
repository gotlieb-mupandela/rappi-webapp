import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  if (!user) {
    return NextResponse.json({ subscribed: false, authenticated: false });
  }

  const admin = createAdminClient();
  const query = admin
    .from("stock_notifications")
    .select("id")
    .eq("user_id", user.id)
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
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }

  let body: { productCode?: unknown; productName?: unknown; size?: unknown };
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

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();

  const { data: existing } = await admin
    .from("stock_notifications")
    .select("id")
    .eq("user_id", user.id)
    .eq("product_code", productCode)
    .eq("size", size)
    .is("notified_at", null)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ ok: true, alreadySubscribed: true });
  }

  const { error } = await admin.from("stock_notifications").insert({
    user_id: user.id,
    email: user.email.trim(),
    customer_name: profile?.full_name?.trim() || null,
    product_code: productCode,
    product_name: productName,
    size,
  });

  if (error && error.code !== "23505") {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, alreadySubscribed: error?.code === "23505" });
}
