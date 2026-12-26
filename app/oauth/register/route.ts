import { NextResponse } from "next/server";
import { registerOAuthClient } from "@/lib/mcp/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Cache-Control": "no-store",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** RFC 7591 Dynamic Client Registration for Claude, ChatGPT, and MCP Inspector. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 16_384) {
    return NextResponse.json(
      { error: "invalid_client_metadata", error_description: "Registration body too large." },
      { status: 400, headers: CORS },
    );
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "invalid_client_metadata", error_description: "Invalid JSON payload." },
      { status: 400, headers: CORS },
    );
  }

  const registered = registerOAuthClient(body);
  if (!registered.ok) {
    return NextResponse.json(
      { error: "invalid_redirect_uri", error_description: registered.error },
      { status: 400, headers: CORS },
    );
  }

  return NextResponse.json(
    {
      client_id: registered.client_id,
      client_name: registered.client_name,
      redirect_uris: registered.redirect_uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      client_id_issued_at: Math.floor(Date.now() / 1000),
    },
    { status: 201, headers: CORS },
  );
}
