import "server-only";

import { randomUUID } from "node:crypto";
import { requestIp } from "@/lib/rate-limit";
import { ACCOUNT_TOOLS } from "./account-tools";
import { ADMIN_TOOLS } from "./admin-tools";
import { CHECKOUT_TOOLS } from "./checkout-tools";
import { DISCOVERY_TOOLS } from "./discovery-tools";
import { SERVICE_TOOLS } from "./service-tools";
import { MCP_APP_MIME_TYPE } from "./apps";
import {
  canRunTool,
  getPolicyState,
  isAdminWritesAllowed,
  isDestructiveAllowed,
  isToolEnabled,
  resolveRequestAuth,
} from "./config";
import { oauthIssuer } from "./oauth";
import { findPrompt, listPromptsForScope } from "./prompts";
import { listResources, listResourceTemplates, readResource } from "./resources";
import { STOREFRONT_TOOLS } from "./storefront-tools";
import {
  detectClientName,
  forgetSession,
  recordMcpCall,
  rememberSession,
  summarizeArgs,
} from "./telemetry";
import {
  MCP_LATEST_VERSION,
  MCP_SERVER_INFO,
  MCP_SUPPORTED_VERSIONS,
  type JsonRpcFailure,
  type JsonRpcId,
  type JsonRpcRequest,
  type JsonRpcResponse,
  type JsonRpcSuccess,
  type McpAuthenticatedUser,
  type McpScope,
  type McpToolContext,
  type McpToolDescriptor,
  type McpToolDefinition,
} from "./types";

export const ALL_MCP_TOOLS: McpToolDefinition[] = [
  ...STOREFRONT_TOOLS,
  ...DISCOVERY_TOOLS,
  ...ACCOUNT_TOOLS,
  ...CHECKOUT_TOOLS,
  ...SERVICE_TOOLS,
  ...ADMIN_TOOLS,
];

const TOOL_BY_NAME = new Map<string, McpToolDefinition>(ALL_MCP_TOOLS.map((t) => [t.name, t]));

const MAX_BODY_BYTES = 256 * 1024;

export const JSON_RPC_ERRORS = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
} as const;

function okResponse(id: JsonRpcId, result: unknown): JsonRpcSuccess {
  return { jsonrpc: "2.0", id, result };
}

function errResponse(id: JsonRpcId, code: number, message: string, data?: unknown): JsonRpcFailure {
  return {
    jsonrpc: "2.0",
    id,
    error: { code, message, ...(data !== undefined ? { data } : {}) },
  };
}

export function negotiateProtocolVersion(requested: unknown): string {
  if (typeof requested === "string" && (MCP_SUPPORTED_VERSIONS as readonly string[]).includes(requested)) {
    return requested;
  }
  return MCP_LATEST_VERSION;
}

function toDescriptor(tool: McpToolDefinition): McpToolDescriptor {
  return {
    name: tool.name,
    ...(tool.title ? { title: tool.title } : {}),
    description: tool.description,
    inputSchema: tool.inputSchema,
    ...(tool.annotations ? { annotations: tool.annotations } : {}),
    ...(tool._meta ? { _meta: tool._meta } : {}),
  };
}

export function listVisibleTools(scope: McpScope, hasUser = false): McpToolDescriptor[] {
  return ALL_MCP_TOOLS.filter((tool) => {
    if (tool.scope === "admin" && scope !== "admin") return false;
    if (tool.scope === "user" && !hasUser) return false;
    return isToolEnabled(tool.name, tool.defaultEnabled ?? true);
  }).map(toDescriptor);
}

export function getAdminCatalogSnapshot() {
  const policy = getPolicyState(ALL_MCP_TOOLS);
  const tools = ALL_MCP_TOOLS.map((t) => ({
    name: t.name,
    title: t.title ?? t.name,
    description: t.description,
    scope: t.scope,
    risk: t.risk,
    category: t.category,
    enabled: isToolEnabled(t.name, t.defaultEnabled ?? true),
    defaultEnabled: t.defaultEnabled ?? true,
    hasUi: Boolean(t._meta?.ui?.resourceUri),
    uiResourceUri: t._meta?.ui?.resourceUri ?? null,
    sampleArgs: t.sampleArgs ?? {},
    inputSchema: t.inputSchema,
  }));
  return {
    server: MCP_SERVER_INFO,
    protocolVersions: MCP_SUPPORTED_VERSIONS,
    policy,
    tools,
    resources: listResources(),
    resourceTemplates: listResourceTemplates(),
    prompts: listPromptsForScope("admin"),
  };
}

export type DispatchMeta = {
  scope: McpScope;
  user?: McpAuthenticatedUser;
  clientName: string;
  origin: string;
  requestIp: string;
  sessionId?: string | null;
  allowAdminWrites?: boolean;
  allowDestructive?: boolean;
};

export type DispatchOutcome = {
  response: JsonRpcResponse | null; // null for notifications
  newSessionId?: string;
  protocolVersion?: string;
};

export async function dispatchMcpMessage(
  raw: unknown,
  meta: DispatchMeta,
): Promise<DispatchOutcome> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { response: errResponse(null, JSON_RPC_ERRORS.INVALID_REQUEST, "Invalid JSON-RPC request object.") };
  }

  const msg = raw as Partial<JsonRpcRequest>;
  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
  const id: JsonRpcId = hasId ? (msg.id as JsonRpcId) : null;

  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string" || !msg.method.trim()) {
    return {
      response: hasId ? errResponse(id, JSON_RPC_ERRORS.INVALID_REQUEST, "Malformed JSON-RPC 2.0 message.") : null,
    };
  }

  const method = msg.method.trim();
  const params =
    msg.params && typeof msg.params === "object" && !Array.isArray(msg.params)
      ? (msg.params as Record<string, unknown>)
      : {};

  // JSON-RPC Notifications (no id): accept without response body.
  if (!hasId) {
    if (method === "notifications/initialized" || method === "notifications/cancelled") {
      recordMcpCall({
        client: meta.clientName,
        scope: meta.scope,
        method,
        target: null,
        summary: "",
        durationMs: 0,
        ok: true,
        statusCode: 202,
      });
    }
    return { response: null };
  }

  const started = Date.now();
  let target: string | null = null;
  let summary = "";

  const finish = (
    res: JsonRpcResponse,
    ok: boolean,
    statusCode = 200,
    errorText?: string,
    extra?: { newSessionId?: string; protocolVersion?: string; clientOverride?: string },
  ): DispatchOutcome => {
    recordMcpCall({
      client: extra?.clientOverride ?? meta.clientName,
      scope: meta.scope,
      method,
      target,
      summary,
      durationMs: Date.now() - started,
      ok,
      statusCode,
      ...(errorText ? { error: errorText } : {}),
    });
    return {
      response: res,
      newSessionId: extra?.newSessionId,
      protocolVersion: extra?.protocolVersion,
    };
  };

  try {
    switch (method) {
      case "initialize": {
        const protocolVersion = negotiateProtocolVersion(params.protocolVersion);
        const clientInfo = params.clientInfo as { name?: unknown; version?: unknown } | undefined;
        const initClient =
          clientInfo && typeof clientInfo.name === "string" && clientInfo.name.trim()
            ? clientInfo.name.trim().slice(0, 48)
            : meta.clientName;
        const sessionId = randomUUID();
        rememberSession(sessionId, initClient, protocolVersion);
        summary = `v${protocolVersion}`;

        const instructions =
          meta.scope === "admin"
            ? "RAPPI Sports Hub MCP Server (Admin + Storefront). Prices are in NAD (N$). Use storefront tools for customer lookups and admin_* tools for Supabase back-office and Odoo operations."
            : meta.scope === "user"
              ? "RAPPI Sports Hub MCP Server (Signed-in Shopper Account). Prices are in NAD (N$). Browse with search_products, get_product, get_recommendations, browse_collections and get_size_guide. Manage the user's own cart, wishlist, addresses and profile. To buy: quote_my_cart, show the total and delivery details, get a clear yes, then checkout_my_cart with confirm=true (card returns a DPO Pay link; EFT returns FNB banking details and a reference). After the sale: get_my_orders, track_order, get_invoice, get_my_laybys, pay_layby, submit_payment_proof, cancel_order (before shipping), request_return. Never act on another person's account. Use contact_human whenever the user wants a person or a tool can't help."
              : "RAPPI Sports Hub MCP Server (Storefront). Prices are in NAD (N$). Use search_products, get_product, check_stock, get_recommendations, browse_collections, get_size_guide, list_categories, get_checkout_quote, track_order, get_store_info, notify_back_in_stock, request_teamwear_quote and contact_human. To check out, manage a cart, or see orders, the user signs in with their RAPPI account.";

        return finish(
          okResponse(id, {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
              extensions: {
                "io.modelcontextprotocol/ui": {
                  mimeTypes: [MCP_APP_MIME_TYPE],
                },
              },
            },
            serverInfo: MCP_SERVER_INFO,
            instructions,
          }),
          true,
          200,
          undefined,
          { newSessionId: sessionId, protocolVersion, clientOverride: initClient },
        );
      }

      case "ping": {
        return finish(okResponse(id, {}), true);
      }

      case "tools/list": {
        const tools = listVisibleTools(meta.scope, Boolean(meta.user?.id));
        summary = `${tools.length} tools`;
        return finish(okResponse(id, { tools }), true);
      }

      case "tools/call": {
        const name = typeof params.name === "string" ? params.name.trim() : "";
        target = name || null;
        if (!name) {
          return finish(errResponse(id, JSON_RPC_ERRORS.INVALID_PARAMS, "Missing tool name."), false, 400, "Missing tool name");
        }
        const tool = TOOL_BY_NAME.get(name);
        if (!tool) {
          return finish(errResponse(id, JSON_RPC_ERRORS.INVALID_PARAMS, `Unknown tool: ${name}`), false, 404, `Unknown tool: ${name}`);
        }

        const args =
          params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
            ? (params.arguments as Record<string, unknown>)
            : {};
        summary = summarizeArgs(args);

        const allowAdminWrites = meta.allowAdminWrites ?? isAdminWritesAllowed();
        const allowDestructive = meta.allowDestructive ?? isDestructiveAllowed();
        const gate = canRunTool(tool, meta.scope, {
          hasUser: Boolean(meta.user?.id),
          allowAdminWrites,
          allowDestructive,
        });
        if (!gate.allowed) {
          return finish(
            okResponse(id, {
              content: [{ type: "text", text: gate.reason }],
              isError: true,
            }),
            false,
            403,
            gate.reason,
          );
        }

        const ctx: McpToolContext = {
          scope: meta.scope,
          user: meta.user,
          clientName: meta.clientName,
          origin: meta.origin,
          requestIp: meta.requestIp,
          allowAdminWrites,
          allowDestructive,
        };
        const result = await tool.handler(args, ctx);
        const errorPreview = result.isError
          ? result.content.find((c) => c.type === "text")?.text?.slice(0, 140)
          : undefined;
        return finish(okResponse(id, result), !result.isError, result.isError ? 400 : 200, errorPreview);
      }

      case "resources/list": {
        const resources = listResources();
        summary = `${resources.length} resources`;
        return finish(okResponse(id, { resources }), true);
      }

      case "resources/templates/list": {
        const resourceTemplates = listResourceTemplates();
        summary = `${resourceTemplates.length} templates`;
        return finish(okResponse(id, { resourceTemplates }), true);
      }

      case "resources/read": {
        const uri = typeof params.uri === "string" ? params.uri.trim() : "";
        target = uri || null;
        if (!uri) {
          return finish(errResponse(id, JSON_RPC_ERRORS.INVALID_PARAMS, "Missing resource uri."), false, 400, "Missing uri");
        }
        const read = await readResource(uri, meta.origin);
        if (!read) {
          return finish(errResponse(id, -32002, `Resource not found: ${uri}`, { uri }), false, 404, `Not found: ${uri}`);
        }
        return finish(okResponse(id, read), true);
      }

      case "prompts/list": {
        const prompts = listPromptsForScope(meta.scope);
        summary = `${prompts.length} prompts`;
        return finish(okResponse(id, { prompts }), true);
      }

      case "prompts/get": {
        const name = typeof params.name === "string" ? params.name.trim() : "";
        target = name || null;
        if (!name) {
          return finish(errResponse(id, JSON_RPC_ERRORS.INVALID_PARAMS, "Missing prompt name."), false, 400, "Missing prompt name");
        }
        const prompt = findPrompt(name, meta.scope);
        if (!prompt) {
          return finish(errResponse(id, JSON_RPC_ERRORS.INVALID_PARAMS, `Unknown prompt: ${name}`), false, 404, `Unknown prompt: ${name}`);
        }
        const rawArgs =
          params.arguments && typeof params.arguments === "object" && !Array.isArray(params.arguments)
            ? (params.arguments as Record<string, unknown>)
            : {};
        const stringArgs = Object.fromEntries(Object.entries(rawArgs).map(([k, v]) => [k, String(v ?? "")]));
        summary = summarizeArgs(stringArgs);
        return finish(okResponse(id, prompt.render(stringArgs)), true);
      }

      default:
        return finish(
          errResponse(id, JSON_RPC_ERRORS.METHOD_NOT_FOUND, `Method not found: ${method}`),
          false,
          404,
          `Unknown method: ${method}`,
        );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal MCP error";
    return finish(errResponse(id, JSON_RPC_ERRORS.INTERNAL_ERROR, message.slice(0, 300)), false, 500, message.slice(0, 140));
  }
}

/** Allowed browser Origin check to block DNS rebinding on localhost servers. */
export function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const reqHost = new URL(req.url).hostname;
  const isLocalServer = reqHost === "localhost" || reqHost === "127.0.0.1" || reqHost === "::1";
  if (isLocalServer) {
    return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "::1";
  }
  return parsed.protocol === "https:" || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
}

export function corsHeaders(req: Request, extra: Record<string, string> = {}): Record<string, string> {
  const origin = req.headers.get("origin");
  const allowOrigin = origin && isAllowedOrigin(req) ? origin : "*";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Accept, Authorization, X-API-Key, Mcp-Session-Id, MCP-Protocol-Version, X-MCP-Client",
    "Access-Control-Expose-Headers": "Mcp-Session-Id, MCP-Protocol-Version",
    "Cache-Control": "no-store",
    ...(allowOrigin !== "*" ? { Vary: "Origin" } : {}),
    ...extra,
  };
}

function wantsSseOnly(accept: string | null): boolean {
  if (!accept) return false;
  const lower = accept.toLowerCase();
  return lower.includes("text/event-stream") && !lower.includes("application/json") && !lower.includes("*/*");
}

function formatSsePayload(payload: unknown): string {
  return `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
}

export async function handleMcpOptions(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req)) {
    return new Response("Forbidden origin", { status: 403 });
  }
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export async function handleMcpGet(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req)) {
    return new Response("Forbidden origin", { status: 403 });
  }
  // Per Streamable HTTP spec, stateless servers without unsolicited SSE push return 405.
  return new Response(
    JSON.stringify({
      name: MCP_SERVER_INFO.name,
      title: MCP_SERVER_INFO.title,
      version: MCP_SERVER_INFO.version,
      transport: "streamable-http",
      message: "Send JSON-RPC 2.0 requests via HTTP POST with Content-Type: application/json.",
    }),
    {
      status: 405,
      headers: corsHeaders(req, {
        Allow: "POST, DELETE, OPTIONS",
        "Content-Type": "application/json; charset=utf-8",
      }),
    },
  );
}

export async function handleMcpDelete(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req)) {
    return new Response("Forbidden origin", { status: 403 });
  }
  const sessionId = req.headers.get("mcp-session-id");
  forgetSession(sessionId);
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export async function handleMcpPost(
  req: Request,
  opts?: { requireAuth?: boolean; resourcePath?: string },
): Promise<Response> {
  if (!isAllowedOrigin(req)) {
    return new Response(
      JSON.stringify(errResponse(null, JSON_RPC_ERRORS.INVALID_REQUEST, "Origin not allowed.")),
      { status: 403, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } },
    );
  }

  const sessionId = req.headers.get("mcp-session-id");
  const baseClientName = detectClientName(req.headers, sessionId);
  const auth = resolveRequestAuth(req.headers, { requireAuth: opts?.requireAuth });
  if (!auth.ok) {
    recordMcpCall({
      client: baseClientName,
      scope: "public",
      method: "auth",
      target: null,
      summary: auth.error,
      durationMs: 0,
      ok: false,
      statusCode: auth.status,
      error: auth.error,
    });
    const reqUrl = new URL(req.url);
    const issuer = oauthIssuer(reqUrl.origin);
    const resPath = opts?.resourcePath ?? reqUrl.pathname;
    const metaUrl = `${issuer}/.well-known/oauth-protected-resource${resPath === "/" ? "" : resPath}`;
    return new Response(
      JSON.stringify(errResponse(null, JSON_RPC_ERRORS.INVALID_REQUEST, auth.error)),
      {
        status: auth.status,
        headers: corsHeaders(req, {
          "Content-Type": "application/json; charset=utf-8",
          "WWW-Authenticate": `Bearer realm="rappi-mcp", resource_metadata="${metaUrl}"`,
        }),
      },
    );
  }
  const clientName = auth.oauth?.client_name || baseClientName;

  const rawText = await req.text();
  if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
    return new Response(
      JSON.stringify(errResponse(null, JSON_RPC_ERRORS.INVALID_REQUEST, "Payload too large (max 256 KB).")),
      { status: 413, headers: corsHeaders(req, { "Content-Type": "application/json; charset=utf-8" }) },
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return new Response(
      JSON.stringify(errResponse(null, JSON_RPC_ERRORS.PARSE_ERROR, "Parse error: invalid JSON.")),
      { status: 400, headers: corsHeaders(req, { "Content-Type": "application/json; charset=utf-8" }) },
    );
  }

  const origin = new URL(req.url).origin;
  const ip = requestIp(req);
  const dispatchMeta: DispatchMeta = {
    scope: auth.scope,
    user: auth.user,
    clientName,
    origin,
    requestIp: ip,
    sessionId,
  };

  let responsePayload: JsonRpcResponse | JsonRpcResponse[] | null = null;
  let newSessionId: string | undefined;
  let protocolVersion = req.headers.get("mcp-protocol-version") || MCP_LATEST_VERSION;

  if (Array.isArray(parsed)) {
    if (parsed.length === 0 || parsed.length > 20) {
      return new Response(
        JSON.stringify(errResponse(null, JSON_RPC_ERRORS.INVALID_REQUEST, "Batch must contain 1 to 20 messages.")),
        { status: 400, headers: corsHeaders(req, { "Content-Type": "application/json; charset=utf-8" }) },
      );
    }
    const outcomes = await Promise.all(parsed.map((item) => dispatchMcpMessage(item, dispatchMeta)));
    const replies = outcomes.map((o) => o.response).filter((r): r is JsonRpcResponse => r !== null);
    for (const o of outcomes) {
      if (o.newSessionId) newSessionId = o.newSessionId;
      if (o.protocolVersion) protocolVersion = o.protocolVersion;
    }
    responsePayload = replies.length ? replies : null;
  } else {
    const outcome = await dispatchMcpMessage(parsed, dispatchMeta);
    responsePayload = outcome.response;
    newSessionId = outcome.newSessionId;
    if (outcome.protocolVersion) protocolVersion = outcome.protocolVersion;
  }

  const extraHeaders: Record<string, string> = {
    "MCP-Protocol-Version": negotiateProtocolVersion(protocolVersion),
  };
  if (newSessionId) extraHeaders["Mcp-Session-Id"] = newSessionId;
  else if (sessionId) extraHeaders["Mcp-Session-Id"] = sessionId;

  // Notifications only → HTTP 202 Accepted with empty body per Streamable HTTP spec.
  if (responsePayload === null) {
    return new Response(null, { status: 202, headers: corsHeaders(req, extraHeaders) });
  }

  if (wantsSseOnly(req.headers.get("accept"))) {
    return new Response(formatSsePayload(responsePayload), {
      status: 200,
      headers: corsHeaders(req, {
        ...extraHeaders,
        "Content-Type": "text/event-stream; charset=utf-8",
      }),
    });
  }

  return new Response(JSON.stringify(responsePayload), {
    status: 200,
    headers: corsHeaders(req, {
      ...extraHeaders,
      "Content-Type": "application/json; charset=utf-8",
    }),
  });
}
