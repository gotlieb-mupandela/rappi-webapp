import { NextResponse } from "next/server";
import {
  exchangeAuthorizationCode,
  mintTokenPair,
  verifyRefreshToken,
} from "@/lib/mcp/oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store",
  Pragma: "no-cache",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: HEADERS });
}

async function parseTokenBody(req: Request): Promise<Record<string, string> | null> {
  const ct = (req.headers.get("content-type") ?? "").toLowerCase();
  const raw = await req.text();
  if (raw.length > 32_768) return null;

  if (ct.includes("application/json")) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      return Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, String(v ?? "")]));
    } catch {
      return null;
    }
  }

  const params = new URLSearchParams(raw);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) out[k] = v;
  return out;
}

export async function POST(req: Request) {
  const body = await parseTokenBody(req);
  if (!body) {
    return NextResponse.json(
      { error: "invalid_request", error_description: "Malformed token request." },
      { status: 400, headers: HEADERS },
    );
  }

  const grantType = body.grant_type?.trim();

  if (grantType === "authorization_code") {
    const exchanged = exchangeAuthorizationCode({
      code: body.code ?? "",
      clientId: body.client_id ?? "",
      redirectUri: body.redirect_uri ?? "",
      codeVerifier: body.code_verifier ?? "",
      resource: body.resource,
    });
    if (!exchanged.ok) {
      return NextResponse.json(
        { error: exchanged.error, error_description: exchanged.error_description },
        { status: 400, headers: HEADERS },
      );
    }
    return NextResponse.json(
      {
        access_token: exchanged.access_token,
        refresh_token: exchanged.refresh_token,
        token_type: exchanged.token_type,
        expires_in: exchanged.expires_in,
        scope: exchanged.scope,
      },
      { status: 200, headers: HEADERS },
    );
  }

  if (grantType === "refresh_token") {
    const rt = verifyRefreshToken(body.refresh_token);
    if (!rt) {
      return NextResponse.json(
        { error: "invalid_grant", error_description: "Refresh token is invalid or expired." },
        { status: 400, headers: HEADERS },
      );
    }
    if (body.client_id && body.client_id !== rt.client_id) {
      return NextResponse.json(
        { error: "invalid_grant", error_description: "client_id does not match refresh token." },
        { status: 400, headers: HEADERS },
      );
    }

    // Re-check current role in Supabase so demoted admins lose admin scope on refresh.
    let role: "customer" | "admin" = rt.role;
    if (isSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        const { data: profile } = await createAdminClient()
          .from("profiles")
          .select("role")
          .eq("id", rt.uid)
          .maybeSingle();
        if (!profile) {
          return NextResponse.json(
            { error: "invalid_grant", error_description: "User account no longer exists." },
            { status: 400, headers: HEADERS },
          );
        }
        role = profile.role === "admin" ? "admin" : "customer";
      } catch {
        // Keep token role if profile lookup momentarily fails.
      }
    }

    const minted = mintTokenPair({
      uid: rt.uid,
      email: rt.email,
      role,
      client_id: rt.client_id,
      client_name: rt.client_name,
      scopes: rt.scopes,
      aud: body.resource?.trim() || rt.aud,
    });

    return NextResponse.json(
      {
        access_token: minted.access_token,
        refresh_token: minted.refresh_token,
        token_type: minted.token_type,
        expires_in: minted.expires_in,
        scope: minted.scope,
      },
      { status: 200, headers: HEADERS },
    );
  }

  return NextResponse.json(
    { error: "unsupported_grant_type", error_description: "Use authorization_code or refresh_token." },
    { status: 400, headers: HEADERS },
  );
}
