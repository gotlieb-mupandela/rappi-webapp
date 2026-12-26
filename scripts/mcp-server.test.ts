import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";
import test, { afterEach } from "node:test";
import { MCP_APP_MIME_TYPE, MCP_APP_URIS } from "../lib/mcp/apps";
import {
  resetPolicyOverridesForTests,
  updatePolicyState,
  verifyAdminToken,
} from "../lib/mcp/config";
import {
  authorizationServerMetadata,
  exchangeAuthorizationCode,
  issueAuthorizationCode,
  protectedResourceMetadata,
  registerOAuthClient,
  resolveOAuthClient,
  verifyAccessToken,
  verifyRefreshToken,
} from "../lib/mcp/oauth";
import { resolveAiClientBrand } from "../lib/mcp/oauth-clients";
import {
  handleMcpDelete,
  handleMcpGet,
  handleMcpOptions,
  handleMcpPost,
} from "../lib/mcp/server";
import { clearMcpLogs, getMcpLogs, summarizeArgs } from "../lib/mcp/telemetry";
import { MCP_LATEST_VERSION } from "../lib/mcp/types";

const BASE = "http://127.0.0.1:43123/mcp";
const TEST_ADMIN_TOKEN = "rappi_mcp_test_token_0123456789abcdef";

function postMcp(body: unknown, headers: Record<string, string> = {}) {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  return handleMcpPost(
    new Request(BASE, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...headers,
      },
      body: payload,
    }),
  );
}

afterEach(() => {
  resetPolicyOverridesForTests();
  clearMcpLogs();
  delete process.env.MCP_ADMIN_TOKEN;
});

test("Streamable HTTP lifecycle: initialize, notifications/initialized (202), ping, GET (405), DELETE (204), OPTIONS (204)", async () => {
  const initRes = await postMcp({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "Claude Desktop", version: "1.0" },
    },
  });
  assert.equal(initRes.status, 200);
  assert.equal(initRes.headers.get("mcp-protocol-version"), "2025-06-18");
  const sessionId = initRes.headers.get("mcp-session-id");
  assert.ok(sessionId && sessionId.length >= 16, "initialize must emit Mcp-Session-Id");

  const initJson = (await initRes.json()) as {
    jsonrpc: string;
    id: number;
    result: {
      protocolVersion: string;
      serverInfo: { name: string };
      capabilities: {
        tools: unknown;
        resources: unknown;
        prompts: unknown;
        extensions: Record<string, { mimeTypes: string[] }>;
      };
    };
  };
  assert.equal(initJson.jsonrpc, "2.0");
  assert.equal(initJson.id, 1);
  assert.equal(initJson.result.protocolVersion, "2025-06-18");
  assert.equal(initJson.result.serverInfo.name, "rappi-sports-hub");
  assert.deepEqual(
    initJson.result.capabilities.extensions["io.modelcontextprotocol/ui"].mimeTypes,
    [MCP_APP_MIME_TYPE],
  );

  // Unknown future protocol version falls back to latest supported version.
  const futureRes = await postMcp({
    jsonrpc: "2.0",
    id: 2,
    method: "initialize",
    params: { protocolVersion: "2099-01-01", capabilities: {} },
  });
  const futureJson = (await futureRes.json()) as { result: { protocolVersion: string } };
  assert.equal(futureJson.result.protocolVersion, MCP_LATEST_VERSION);

  // Notification returns 202 Accepted with empty body.
  const notifRes = await postMcp(
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { "mcp-session-id": sessionId },
  );
  assert.equal(notifRes.status, 202);
  assert.equal(await notifRes.text(), "");

  // Ping works.
  const pingRes = await postMcp({ jsonrpc: "2.0", id: "p1", method: "ping" }, { "mcp-session-id": sessionId });
  assert.equal(pingRes.status, 200);
  assert.deepEqual(await pingRes.json(), { jsonrpc: "2.0", id: "p1", result: {} });

  // GET returns 405 Method Not Allowed (stateless Streamable HTTP spec).
  const getRes = await handleMcpGet(new Request(BASE, { method: "GET" }));
  assert.equal(getRes.status, 405);
  assert.match(getRes.headers.get("allow") ?? "", /POST/);

  // OPTIONS returns 204 CORS preflight.
  const optRes = await handleMcpOptions(
    new Request(BASE, { method: "OPTIONS", headers: { origin: "http://localhost:6274" } }),
  );
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get("access-control-allow-origin"), "http://localhost:6274");

  // DELETE closes session cleanly.
  const delRes = await handleMcpDelete(
    new Request(BASE, { method: "DELETE", headers: { "mcp-session-id": sessionId } }),
  );
  assert.equal(delRes.status, 204);
});

test("SSE-only Accept header returns text/event-stream framing; JSON-RPC batch works; malformed JSON returns -32700", async () => {
  const sseRes = await postMcp(
    { jsonrpc: "2.0", id: 10, method: "ping" },
    { accept: "text/event-stream" },
  );
  assert.equal(sseRes.status, 200);
  assert.match(sseRes.headers.get("content-type") ?? "", /text\/event-stream/);
  const sseBody = await sseRes.text();
  assert.match(sseBody, /^event: message\ndata: \{"jsonrpc":"2\.0","id":10,"result":\{\}\}\n\n$/);

  const batchRes = await postMcp([
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: "b1", method: "ping" },
    { jsonrpc: "2.0", id: "b2", method: "prompts/list" },
  ]);
  assert.equal(batchRes.status, 200);
  const batchJson = (await batchRes.json()) as Array<{ id: string }>;
  assert.equal(batchJson.length, 2);
  assert.deepEqual(
    batchJson.map((r) => r.id),
    ["b1", "b2"],
  );

  const badRes = await postMcp("{not json");
  assert.equal(badRes.status, 400);
  const badJson = (await badRes.json()) as { error: { code: number } };
  assert.equal(badJson.error.code, -32700);
});

test("Localhost DNS rebinding guard blocks untrusted browser Origin headers", async () => {
  const blocked = await postMcp(
    { jsonrpc: "2.0", id: 1, method: "ping" },
    { origin: "https://evil.example" },
  );
  assert.equal(blocked.status, 403);
});

test("Public storefront tools list & execute against real catalogue with zero supplier field leaks", async () => {
  const listRes = await postMcp({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  const listJson = (await listRes.json()) as {
    result: { tools: Array<{ name: string; _meta?: { ui?: { resourceUri: string } } }> };
  };
  const names = listJson.result.tools.map((t) => t.name);
  assert.ok(names.includes("search_products"));
  assert.ok(names.includes("get_product"));
  assert.ok(names.includes("check_stock"));
  assert.ok(names.includes("list_categories"));
  assert.ok(names.includes("get_checkout_quote"));
  assert.ok(names.includes("track_order"));
  assert.ok(names.includes("get_store_info"));
  assert.ok(names.includes("request_teamwear_quote"));
  assert.equal(
    names.some((n) => n.startsWith("admin_")),
    false,
    "Unauthenticated clients must never see admin tools",
  );
  assert.equal(
    names.includes("get_my_cart") || names.includes("clear_my_cart"),
    false,
    "Unauthenticated clients must never see user account tools",
  );

  const searchDescriptor = listJson.result.tools.find((t) => t.name === "search_products");
  assert.equal(searchDescriptor?._meta?.ui?.resourceUri, MCP_APP_URIS.productResults);

  // Run search_products against the real catalogue.
  const searchRes = await postMcp({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "search_products", arguments: { query: "shirt", limit: 5 } },
  });
  const searchJson = (await searchRes.json()) as {
    result: {
      isError?: boolean;
      content: Array<{ type: string; text: string }>;
      structuredContent: {
        total: number;
        products: Array<{
          code: string;
          name: string;
          priceNad: number;
          availableSizes: string[];
          line: string;
        }>;
      };
    };
  };
  assert.notEqual(searchJson.result.isError, true);
  assert.ok(searchJson.result.structuredContent.total > 0, "Expected matching products for 'shirt'");
  assert.ok(searchJson.result.structuredContent.products.length > 0);

  // Strict supplier-field leak check across serialized tool output.
  const serialized = JSON.stringify(searchJson.result);
  assert.equal(serialized.includes('"sheetCategory"'), false);
  assert.equal(serialized.includes('"item":'), false);
  for (const p of searchJson.result.structuredContent.products) {
    assert.equal(/joma/i.test(p.line), false, `Supplier token leaked in line: ${p.line}`);
  }

  // Follow up with get_product using a real code returned by search_products.
  const sample = searchJson.result.structuredContent.products[0];
  const prodRes = await postMcp({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "get_product", arguments: { code: sample.code } },
  });
  const prodJson = (await prodRes.json()) as {
    result: {
      isError?: boolean;
      structuredContent: {
        found: boolean;
        product: { code: string; priceNad: number; sizes: Array<{ size: string; stock: number }> };
      };
    };
  };
  assert.notEqual(prodJson.result.isError, true);
  assert.equal(prodJson.result.structuredContent.found, true);
  assert.equal(prodJson.result.structuredContent.product.code, sample.code);
  assert.ok(prodJson.result.structuredContent.product.priceNad > 0);

  // Test list_categories & get_store_info.
  const catRes = await postMcp({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "list_categories", arguments: {} },
  });
  const catJson = (await catRes.json()) as {
    result: { structuredContent: { categories: unknown[]; totalActiveProducts: number } };
  };
  assert.ok(catJson.result.structuredContent.categories.length > 0);
  assert.ok(catJson.result.structuredContent.totalActiveProducts > 100);

  const infoRes = await postMcp({
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: { name: "get_store_info", arguments: {} },
  });
  const infoJson = (await infoRes.json()) as {
    result: { structuredContent: { store: { currency: string }; shippingMethods: unknown[] } };
  };
  assert.equal(infoJson.result.structuredContent.store.currency, "NAD");
  assert.equal(infoJson.result.structuredContent.shippingMethods.length, 3);

  // Test checkout quote for an in-stock size.
  const inStockSize = prodJson.result.structuredContent.product.sizes.find((s) => s.stock > 0);
  if (inStockSize) {
    const quoteRes = await postMcp({
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: {
        name: "get_checkout_quote",
        arguments: {
          items: [{ code: sample.code, size: inStockSize.size, qty: 1 }],
          shipping_method: "standard",
          country: "Namibia",
        },
      },
    });
    const quoteJson = (await quoteRes.json()) as {
      result: {
        isError?: boolean;
        structuredContent: { subtotal: number; shipping: number; total: number; currency: string };
      };
    };
    assert.notEqual(quoteJson.result.isError, true);
    assert.equal(quoteJson.result.structuredContent.shipping, 100);
    assert.ok(quoteJson.result.structuredContent.total >= quoteJson.result.structuredContent.subtotal);
    assert.equal(quoteJson.result.structuredContent.currency, "NAD");
  }

  // Test validation error on request_teamwear_quote (invalid email/phone rejected without touching DB).
  const badQuoteRes = await postMcp({
    jsonrpc: "2.0",
    id: 7,
    method: "tools/call",
    params: {
      name: "request_teamwear_quote",
      arguments: { name: "Coach", email: "not-an-email", phone: "123", organisation: "Club" },
    },
  });
  const badQuoteJson = (await badQuoteRes.json()) as { result: { isError: boolean } };
  assert.equal(badQuoteJson.result.isError, true);
});

test("Resources, Resource Templates, MCP App ui:// widgets (SEP-1865), and Prompts", async () => {
  const resList = await postMcp({ jsonrpc: "2.0", id: 1, method: "resources/list" });
  const resJson = (await resList.json()) as {
    result: { resources: Array<{ uri: string; mimeType: string }> };
  };
  assert.ok(resJson.result.resources.some((r) => r.uri === "rappi://store/info"));
  assert.ok(
    resJson.result.resources.some(
      (r) => r.uri === MCP_APP_URIS.productResults && r.mimeType === MCP_APP_MIME_TYPE,
    ),
  );

  const tmplRes = await postMcp({ jsonrpc: "2.0", id: 2, method: "resources/templates/list" });
  const tmplJson = (await tmplRes.json()) as {
    result: { resourceTemplates: Array<{ uriTemplate: string }> };
  };
  assert.ok(tmplJson.result.resourceTemplates.some((t) => t.uriTemplate === "rappi://product/{code}"));

  // Read MCP App HTML resource and verify SEP-1865 bridge hooks + CSP metadata.
  const appRes = await postMcp({
    jsonrpc: "2.0",
    id: 3,
    method: "resources/read",
    params: { uri: MCP_APP_URIS.productResults },
  });
  const appJson = (await appRes.json()) as {
    result: {
      contents: Array<{ uri: string; mimeType: string; text: string; _meta?: { ui?: { csp?: unknown } } }>;
    };
  };
  const widget = appJson.result.contents[0];
  assert.equal(widget.mimeType, MCP_APP_MIME_TYPE);
  assert.match(widget.text, /ui\/notifications\/tool-result/);
  assert.match(widget.text, /ui\/initialize/);
  assert.ok(widget._meta?.ui?.csp);

  // Read dynamic category resource.
  const catRead = await postMcp({
    jsonrpc: "2.0",
    id: 4,
    method: "resources/read",
    params: { uri: "rappi://category/football" },
  });
  const catReadJson = (await catRead.json()) as { result: { contents: Array<{ text: string }> } };
  const parsedCat = JSON.parse(catReadJson.result.contents[0].text) as { category: string; products: unknown[] };
  assert.equal(parsedCat.category, "football");
  assert.ok(parsedCat.products.length > 0);

  // Read prompt.
  const promptRes = await postMcp({
    jsonrpc: "2.0",
    id: 5,
    method: "prompts/get",
    params: { name: "find-kit", arguments: { sport: "football", budget_nad: "500" } },
  });
  const promptJson = (await promptRes.json()) as {
    result: { messages: Array<{ role: string; content: { text: string } }> };
  };
  assert.equal(promptJson.result.messages[0].role, "user");
  assert.match(promptJson.result.messages[0].content.text, /N\$500/);
});

test("Admin auth, scope isolation, write & destructive guards, per-tool toggle, and log redaction", async () => {
  process.env.MCP_ADMIN_TOKEN = TEST_ADMIN_TOKEN;

  assert.equal(verifyAdminToken(TEST_ADMIN_TOKEN), true);
  assert.equal(verifyAdminToken("wrong-token"), false);
  assert.equal(verifyAdminToken(""), false);

  // Invalid bearer token returns HTTP 401.
  const badAuth = await postMcp(
    { jsonrpc: "2.0", id: 1, method: "tools/list" },
    { authorization: "Bearer wrong_token_value_1234" },
  );
  assert.equal(badAuth.status, 401);

  // Public client calling an admin tool directly is blocked.
  const unauthAdminCall = await postMcp({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "admin_sales_summary", arguments: {} },
  });
  const unauthJson = (await unauthAdminCall.json()) as {
    result: { isError: boolean; content: Array<{ text: string }> };
  };
  assert.equal(unauthJson.result.isError, true);
  assert.match(unauthJson.result.content[0].text, /requires admin token authentication/i);

  // Valid admin token unlocks admin tools (except admin_website_delete which defaults OFF).
  const adminList = await postMcp(
    { jsonrpc: "2.0", id: 3, method: "tools/list" },
    { authorization: `Bearer ${TEST_ADMIN_TOKEN}` },
  );
  assert.equal(adminList.status, 200);
  const adminNames = (
    (await adminList.json()) as { result: { tools: Array<{ name: string }> } }
  ).result.tools.map((t) => t.name);
  assert.ok(adminNames.includes("admin_sales_summary"));
  assert.ok(adminNames.includes("admin_odoo_person_agenda"));
  assert.equal(
    adminNames.includes("admin_website_delete"),
    false,
    "admin_website_delete must stay hidden by default",
  );

  // Admin write tool is blocked while allowAdminWrites is false.
  const blockedWrite = await postMcp(
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "admin_website_update", arguments: { table: "products", filters: [], values: {} } },
    },
    { authorization: `Bearer ${TEST_ADMIN_TOKEN}` },
  );
  const blockedWriteJson = (await blockedWrite.json()) as {
    result: { isError: boolean; content: Array<{ text: string }> };
  };
  assert.equal(blockedWriteJson.result.isError, true);
  assert.match(blockedWriteJson.result.content[0].text, /admin writes are turned off/i);

  // Dynamic guard inside admin_odoo_call blocks write & destructive methods.
  const blockedOdooWrite = await postMcp(
    {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "admin_odoo_call", arguments: { model: "res.partner", method: "write", args: {} } },
    },
    { authorization: `Bearer ${TEST_ADMIN_TOKEN}` },
  );
  const blockedOdooWriteJson = (await blockedOdooWrite.json()) as {
    result: { isError: boolean; content: Array<{ text: string }> };
  };
  assert.equal(blockedOdooWriteJson.result.isError, true);
  assert.match(blockedOdooWriteJson.result.content[0].text, /admin writes are disabled/i);

  const blockedOdooUnlink = await postMcp(
    {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: { name: "admin_odoo_call", arguments: { model: "res.partner", method: "unlink", args: { ids: [1] } } },
    },
    { authorization: `Bearer ${TEST_ADMIN_TOKEN}` },
  );
  const blockedOdooUnlinkJson = (await blockedOdooUnlink.json()) as {
    result: { isError: boolean; content: Array<{ text: string }> };
  };
  assert.equal(blockedOdooUnlinkJson.result.isError, true);
  assert.match(blockedOdooUnlinkJson.result.content[0].text, /destructive method/i);

  // Disabling a tool removes it from tools/list and blocks direct invocation.
  updatePolicyState({ toolToggle: { name: "get_store_info", enabled: false } });
  const toggledOffCall = await postMcp({
    jsonrpc: "2.0",
    id: 7,
    method: "tools/call",
    params: { name: "get_store_info", arguments: {} },
  });
  const toggledOffJson = (await toggledOffCall.json()) as { result: { isError: boolean } };
  assert.equal(toggledOffJson.result.isError, true);

  // Sensitive arguments are redacted in telemetry logs.
  const redacted = summarizeArgs({ email: "secret@example.com", phone: "0811234567", query: "cap" });
  assert.equal(redacted.includes("secret@example.com"), false);
  assert.equal(redacted.includes("0811234567"), false);
  assert.match(redacted, /"query":"cap"/);
  assert.ok(getMcpLogs(20).length > 0);
});

test("Local stdio transport (scripts/mcp-stdio.ts) speaks clean newline-delimited JSON-RPC over stdin/stdout", async () => {
  const root = join(import.meta.dirname, "..");
  const child = spawn(
    process.platform === "win32" ? "cmd.exe" : "npx",
    process.platform === "win32"
      ? ["/c", "npx", "tsx", "--require", "./scripts/server-only-register.cjs", "scripts/mcp-stdio.ts"]
      : ["tsx", "--require", "./scripts/server-only-register.cjs", "scripts/mcp-stdio.ts"],
    { cwd: root, stdio: ["pipe", "pipe", "pipe"] },
  );

  const lines: string[] = [];
  let stderr = "";
  let buffer = "";

  const done = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`stdio MCP timed out. stderr=${stderr} stdout=${lines.join("\n")}`));
    }, 25_000);

    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      let idx: number;
      while ((idx = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (line) lines.push(line);
        if (lines.length >= 2) {
          clearTimeout(timer);
          child.stdin.end();
          resolve();
        }
      }
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  child.stdin.write(
    `${JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "stdio-test", version: "1" } },
    })}\n`,
  );
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  child.stdin.write(
    `${JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "get_store_info", arguments: {} },
    })}\n`,
  );

  await done;
  child.kill();

  assert.equal(lines.length, 2, "Notification must produce no frame; initialize + tools/call produce 2 frames");
  const first = JSON.parse(lines[0]) as { id: number; result: { serverInfo: { name: string } } };
  const second = JSON.parse(lines[1]) as {
    id: number;
    result: { structuredContent: { store: { name: string } } };
  };
  assert.equal(first.id, 1);
  assert.equal(first.result.serverInfo.name, "rappi-sports-hub");
  assert.equal(second.id, 2);
  assert.equal(second.result.structuredContent.store.name, "RAPPI Sports Hub");
});

test("OAuth 2.1 discovery, DCR, PKCE S256 token exchange, replay protection, /mcp/oauth enforcement, and AI client brand detection", async () => {
  // 1. Brand detection for Claude, ChatGPT, Gemini, Grok.
  assert.equal(resolveAiClientBrand({ redirectUri: "https://claude.ai/api/mcp/auth_callback" }).id, "claude");
  assert.equal(resolveAiClientBrand({ redirectUri: "https://chatgpt.com/connector_platform_oauth_redirect" }).id, "chatgpt");
  assert.equal(resolveAiClientBrand({ redirectUri: "https://gemini.google.com/oauth/callback" }).id, "gemini");
  assert.equal(resolveAiClientBrand({ redirectUri: "https://grok.com/oauth/callback" }).id, "grok");
  assert.equal(resolveAiClientBrand({ clientName: "ChatGPT Connector", redirectUri: "http://localhost:6274/cb" }).id, "chatgpt");

  // 2. RFC 9728 & RFC 8414 metadata.
  const prm = protectedResourceMetadata("/mcp/oauth", "https://www.rappisportshub.com");
  assert.equal(prm.resource, "https://www.rappisportshub.com/mcp/oauth");
  assert.deepEqual(prm.authorization_servers, ["https://www.rappisportshub.com"]);
  const asm = authorizationServerMetadata("https://www.rappisportshub.com");
  assert.equal(asm.authorization_endpoint, "https://www.rappisportshub.com/oauth/authorize");
  assert.equal(asm.token_endpoint, "https://www.rappisportshub.com/oauth/token");
  assert.equal(asm.registration_endpoint, "https://www.rappisportshub.com/oauth/register");
  assert.deepEqual(asm.code_challenge_methods_supported, ["S256"]);

  // 3. Dynamic Client Registration (RFC 7591).
  const badDcr = registerOAuthClient({ client_name: "Evil", redirect_uris: ["javascript:alert(1)"] });
  assert.equal(badDcr.ok, false);

  const dcr = registerOAuthClient({
    client_name: "Claude",
    redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
  });
  assert.equal(dcr.ok, true);
  if (!dcr.ok) return;

  assert.equal(resolveOAuthClient(dcr.client_id, "https://claude.ai/api/mcp/auth_callback").ok, true);
  assert.equal(resolveOAuthClient(dcr.client_id, "https://evil.example/cb").ok, false);

  // 4. PKCE S256 code issue + exchange + replay protection.
  const verifier = "rappi_pkce_verifier_0123456789abcdefghijklmnopqrstuvwxyz_ABCDEF";
  const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
  const code = issueAuthorizationCode({
    uid: "user-admin-1",
    email: "gotliebinvestment@gmail.com",
    role: "admin",
    client_id: dcr.client_id,
    client_name: "Claude",
    redirect_uri: "https://claude.ai/api/mcp/auth_callback",
    code_challenge: challenge,
    scopes: ["openid", "email", "profile", "rappi:shop", "rappi:admin", "offline_access"],
    resource: "https://www.rappisportshub.com/mcp/oauth",
  });

  // Wrong PKCE verifier fails.
  const wrongPkce = exchangeAuthorizationCode({
    code,
    clientId: dcr.client_id,
    redirectUri: "https://claude.ai/api/mcp/auth_callback",
    codeVerifier: "wrong_verifier_0123456789abcdefghijklmnopqrstuvwxyz_WRONG",
  });
  assert.equal(wrongPkce.ok, false);

  // Correct verifier succeeds.
  const tokens = exchangeAuthorizationCode({
    code,
    clientId: dcr.client_id,
    redirectUri: "https://claude.ai/api/mcp/auth_callback",
    codeVerifier: verifier,
  });
  assert.equal(tokens.ok, true);
  if (!tokens.ok) return;
  assert.ok(verifyAccessToken(tokens.access_token));
  assert.ok(verifyRefreshToken(tokens.refresh_token));

  // Replaying the same authorization code fails.
  const replay = exchangeAuthorizationCode({
    code,
    clientId: dcr.client_id,
    redirectUri: "https://claude.ai/api/mcp/auth_callback",
    codeVerifier: verifier,
  });
  assert.equal(replay.ok, false);

  // 5. /mcp/oauth enforces 401 + RFC 9728 WWW-Authenticate header when unauthenticated,
  //    grants storefront + personal account tools when signed in via OAuth,
  //    and NEVER grants admin_* tools to ANY OAuth account (even if role='admin' was passed!).
  const unauthOAuth = await handleMcpPost(
    new Request("http://127.0.0.1:43123/mcp/oauth", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    }),
    { requireAuth: true, resourcePath: "/mcp/oauth" },
  );
  assert.equal(unauthOAuth.status, 401);
  assert.match(
    unauthOAuth.headers.get("www-authenticate") ?? "",
    /resource_metadata="https?:\/\/[^"]+\/\.well-known\/oauth-protected-resource\/mcp\/oauth"/,
  );

  // Verify minted OAuth access token strips rappi:admin and forces customer role.
  const decodedAt = verifyAccessToken(tokens.access_token);
  assert.equal(decodedAt?.role, "customer");
  assert.equal(decodedAt?.scopes.includes("rappi:admin"), false);

  const authedOAuth = await handleMcpPost(
    new Request("http://127.0.0.1:43123/mcp/oauth", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${tokens.access_token}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    }),
    { requireAuth: true, resourcePath: "/mcp/oauth" },
  );
  assert.equal(authedOAuth.status, 200);
  const authedTools = (
    (await authedOAuth.json()) as { result: { tools: Array<{ name: string }> } }
  ).result.tools.map((t) => t.name);
  assert.ok(authedTools.includes("search_products"));
  assert.ok(authedTools.includes("get_my_cart"));
  assert.ok(authedTools.includes("add_to_cart"));
  assert.ok(authedTools.includes("update_cart_item"));
  assert.ok(authedTools.includes("remove_from_cart"));
  assert.ok(authedTools.includes("clear_my_cart"));
  assert.ok(authedTools.includes("get_my_orders"));
  assert.ok(authedTools.includes("get_my_wishlist"));
  assert.ok(authedTools.includes("toggle_wishlist"));
  assert.equal(
    authedTools.some((n) => n.startsWith("admin_")),
    false,
    "OAuth accounts MUST NEVER see any admin_* tools",
  );

  // Direct call to an admin tool with a valid OAuth token MUST be blocked.
  const blockedAdmin = await handleMcpPost(
    new Request("http://127.0.0.1:43123/mcp/oauth", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${tokens.access_token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "admin_website_select", arguments: { table: "cart_items" } },
      }),
    }),
    { requireAuth: true, resourcePath: "/mcp/oauth" },
  );
  const blockedAdminJson = (await blockedAdmin.json()) as {
    result: { isError: boolean; content: Array<{ text: string }> };
  };
  assert.equal(blockedAdminJson.result.isError, true);
  assert.match(blockedAdminJson.result.content[0].text, /requires admin token authentication/i);

  // Admin prompt MUST stay hidden from OAuth accounts.
  const oauthPrompts = await handleMcpPost(
    new Request("http://127.0.0.1:43123/mcp/oauth", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${tokens.access_token}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 4, method: "prompts/list" }),
    }),
    { requireAuth: true, resourcePath: "/mcp/oauth" },
  );
  const promptNames = (
    (await oauthPrompts.json()) as { result: { prompts: Array<{ name: string }> } }
  ).result.prompts.map((p) => p.name);
  assert.equal(promptNames.includes("daily-ops-briefing"), false);
});
