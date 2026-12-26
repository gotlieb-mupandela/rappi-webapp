/**
 * Local stdio transport for the RAPPI Sports Hub MCP server.
 *
 * Usage:
 *   npm run mcp:stdio
 *   npm run mcp:stdio -- --admin
 *   npm run mcp:stdio -- --admin --allow-writes
 *
 * Never writes anything except newline-delimited JSON-RPC 2.0 frames to stdout.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

// Keep stdout clean for JSON-RPC frames; any accidental console.log goes to stderr.
console.log = (...args: unknown[]) => console.error(...args);
console.info = (...args: unknown[]) => console.error(...args);
console.warn = (...args: unknown[]) => console.error(...args);

function loadDotEnv(filename: string) {
  const full = join(process.cwd(), filename);
  if (!existsSync(full)) return;
  const content = readFileSync(full, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!key || process.env[key] !== undefined) continue;
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadDotEnv(".env.local");
loadDotEnv(".env");

async function main() {
  const { dispatchMcpMessage, JSON_RPC_ERRORS } = await import("../lib/mcp/server");

  const args = new Set(process.argv.slice(2));
  const scope = args.has("--admin") || process.env.MCP_STDIO_SCOPE === "admin" ? "admin" : "public";
  const allowAdminWrites = args.has("--allow-writes") ? true : undefined;
  const allowDestructive = args.has("--allow-destructive") ? true : undefined;
  const origin = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.rappisportshub.com").replace(/\/$/, "");

  const writeFrame = (payload: unknown) => {
    process.stdout.write(`${JSON.stringify(payload)}\n`);
  };

  let clientName = "stdio-client";
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

  for await (const rawLine of rl) {
    const line = rawLine.trim();
    if (!line) continue;

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      writeFrame({
        jsonrpc: "2.0",
        id: null,
        error: { code: JSON_RPC_ERRORS.PARSE_ERROR, message: "Parse error: invalid JSON." },
      });
      continue;
    }

    if (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      (parsed as { method?: unknown }).method === "initialize"
    ) {
      const initName = (parsed as { params?: { clientInfo?: { name?: unknown } } }).params?.clientInfo?.name;
      if (typeof initName === "string" && initName.trim()) {
        clientName = initName.trim().slice(0, 48);
      }
    }

    const meta = {
      scope,
      clientName,
      origin,
      requestIp: "127.0.0.1",
      allowAdminWrites,
      allowDestructive,
    } as const;

    if (Array.isArray(parsed)) {
      const outcomes = await Promise.all(parsed.map((item) => dispatchMcpMessage(item, meta)));
      const replies = outcomes.map((o) => o.response).filter((r) => r !== null);
      if (replies.length) writeFrame(replies);
    } else {
      const outcome = await dispatchMcpMessage(parsed, meta);
      if (outcome.response !== null) writeFrame(outcome.response);
    }
  }
}

main().catch((err) => {
  console.error("rappi-mcp stdio fatal:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
