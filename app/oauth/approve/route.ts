import { NextResponse } from "next/server";
import {
  issueAuthorizationCode,
  normalizeScopes,
  oauthIssuer,
  resolveOAuthClient,
} from "@/lib/mcp/oauth";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  // Same-origin check against CSRF on the consent endpoint.
  const origin = req.headers.get("origin");
  const reqOrigin = new URL(req.url).origin;
  if (origin && origin !== reqOrigin) {
    return NextResponse.json({ error: "Cross-origin approval is not allowed." }, { status: 403 });
  }

  let body: {
    decision?: unknown;
    client_id?: unknown;
    redirect_uri?: unknown;
    state?: unknown;
    code_challenge?: unknown;
    code_challenge_method?: unknown;
    scope?: unknown;
    resource?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const clientId = String(body.client_id ?? "").trim();
  const redirectUri = String(body.redirect_uri ?? "").trim();
  const state = String(body.state ?? "").trim();
  const codeChallenge = String(body.code_challenge ?? "").trim();
  const challengeMethod = String(body.code_challenge_method ?? "S256").trim();

  const resolved = resolveOAuthClient(clientId, redirectUri);
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: 400 });
  }

  const callback = new URL(redirectUri);
  if (body.decision !== "allow") {
    callback.searchParams.set("error", "access_denied");
    callback.searchParams.set("error_description", "The user declined the request.");
    if (state) callback.searchParams.set("state", state);
    return NextResponse.json({ redirectTo: callback.toString() }, { headers: { "Cache-Control": "no-store" } });
  }

  if (challengeMethod !== "S256" || codeChallenge.length < 43 || codeChallenge.length > 128) {
    return NextResponse.json(
      { error: "PKCE S256 code_challenge is required." },
      { status: 400 },
    );
  }

  const session = await createClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to RAPPI first." }, { status: 401 });
  }

  const { data: isAdmin } = await session.rpc("is_admin");
  const role: "customer" | "admin" = isAdmin === true ? "admin" : "customer";
  const scopes = normalizeScopes(String(body.scope ?? ""), role);
  const resource = String(body.resource ?? "").trim() || `${oauthIssuer(reqOrigin)}/mcp`;

  const code = issueAuthorizationCode({
    uid: user.id,
    email: (user.email ?? "").trim(),
    role,
    client_id: clientId,
    client_name: resolved.clientName,
    redirect_uri: redirectUri,
    code_challenge: codeChallenge,
    scopes,
    resource,
  });

  callback.searchParams.set("code", code);
  if (state) callback.searchParams.set("state", state);

  return NextResponse.json(
    { redirectTo: callback.toString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
