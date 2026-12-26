import { NextResponse } from "next/server";
import { readMcpAppResource } from "@/lib/mcp/apps";
import { updatePolicyState, type McpPolicyPatch } from "@/lib/mcp/config";
import { dispatchMcpMessage, getAdminCatalogSnapshot } from "@/lib/mcp/server";
import { clearMcpLogs, getMcpLogs, getMcpStats } from "@/lib/mcp/telemetry";
import { metaSiteUrl } from "@/lib/meta/site";
import { requestIp } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await createClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { data: isAdmin } = await session.rpc("is_admin");
  if (!isAdmin) return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  return null;
}

function snapshotPayload(req: Request) {
  const origin = new URL(req.url).origin;
  return {
    ...getAdminCatalogSnapshot(),
    stats: getMcpStats(),
    logs: getMcpLogs(80),
    siteUrl: metaSiteUrl() || origin,
    localOrigin: origin,
  };
}

export async function GET(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  return NextResponse.json(snapshotPayload(req), { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  let body: (McpPolicyPatch & { clearLogs?: boolean }) | null = null;
  try {
    body = (await req.json()) as McpPolicyPatch & { clearLogs?: boolean };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (body.clearLogs) {
    clearMcpLogs();
  }
  updatePolicyState({
    publicEnabled: body.publicEnabled,
    allowAdminWrites: body.allowAdminWrites,
    allowDestructive: body.allowDestructive,
    toolToggle: body.toolToggle,
    reset: body.reset,
  });

  return NextResponse.json(snapshotPayload(req), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  let body: {
    scope?: unknown;
    method?: unknown;
    params?: unknown;
    uiResourceUri?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const scope = body.scope === "admin" ? "admin" : "public";
  const method = typeof body.method === "string" && body.method.trim() ? body.method.trim() : "tools/list";
  const params =
    body.params && typeof body.params === "object" && !Array.isArray(body.params)
      ? (body.params as Record<string, unknown>)
      : {};

  const rpcRequest = {
    jsonrpc: "2.0" as const,
    id: `playground_${Date.now()}`,
    method,
    params,
  };

  const started = Date.now();
  const outcome = await dispatchMcpMessage(rpcRequest, {
    scope,
    clientName: "Admin Playground",
    origin: new URL(req.url).origin,
    requestIp: requestIp(req),
  });
  const durationMs = Date.now() - started;

  let appHtml: string | null = null;
  if (typeof body.uiResourceUri === "string" && body.uiResourceUri.startsWith("ui://")) {
    appHtml = readMcpAppResource(body.uiResourceUri)?.text ?? null;
  }

  return NextResponse.json(
    {
      request: rpcRequest,
      response: outcome.response,
      durationMs,
      appHtml,
      stats: getMcpStats(),
      logs: getMcpLogs(80),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
