import "server-only";

import type { McpScope } from "./types";

export type McpLogEntry = {
  id: string;
  at: string;
  client: string;
  scope: McpScope;
  method: string;
  target: string | null;
  summary: string;
  durationMs: number;
  ok: boolean;
  statusCode: number;
  error?: string;
};

type TelemetryStore = {
  entries: McpLogEntry[];
  sessions: Map<string, { client: string; protocolVersion: string; lastSeen: number }>;
  seq: number;
};

const MAX_ENTRIES = 120;
const MAX_SESSIONS = 200;

const globalTelemetry = globalThis as unknown as { __rappiMcpTelemetry?: TelemetryStore };

function store(): TelemetryStore {
  if (!globalTelemetry.__rappiMcpTelemetry) {
    globalTelemetry.__rappiMcpTelemetry = {
      entries: [],
      sessions: new Map(),
      seq: 0,
    };
  }
  return globalTelemetry.__rappiMcpTelemetry;
}

const SENSITIVE_KEY = /(token|secret|password|key|auth|cookie|email|phone|whatsapp)/i;

/** Compact, redacted summary of tool arguments for the live log. */
export function summarizeArgs(args: unknown): string {
  if (!args || typeof args !== "object" || Array.isArray(args)) return "";
  const sanitized: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args as Record<string, unknown>)) {
    if (SENSITIVE_KEY.test(k)) {
      sanitized[k] = "[redacted]";
    } else if (typeof v === "string" && v.length > 60) {
      sanitized[k] = `${v.slice(0, 60)}…`;
    } else if (Array.isArray(v) && v.length > 5) {
      sanitized[k] = `[${v.length} items]`;
    } else {
      sanitized[k] = v;
    }
  }
  const text = JSON.stringify(sanitized);
  return text.length > 180 ? `${text.slice(0, 180)}…` : text;
}

export function rememberSession(sessionId: string, client: string, protocolVersion: string) {
  const s = store();
  s.sessions.set(sessionId, { client, protocolVersion, lastSeen: Date.now() });
  if (s.sessions.size > MAX_SESSIONS) {
    const oldest = [...s.sessions.entries()].sort((a, b) => a[1].lastSeen - b[1].lastSeen)[0];
    if (oldest) s.sessions.delete(oldest[0]);
  }
}

export function lookupSessionClient(sessionId: string | null): string | null {
  if (!sessionId) return null;
  const hit = store().sessions.get(sessionId);
  if (!hit) return null;
  hit.lastSeen = Date.now();
  return hit.client;
}

export function forgetSession(sessionId: string | null) {
  if (!sessionId) return;
  store().sessions.delete(sessionId);
}

/** Friendly client badge from initialize clientInfo or HTTP User-Agent. */
export function detectClientName(headers: Headers, sessionId: string | null, initClientName?: string): string {
  if (initClientName?.trim()) return initClientName.trim().slice(0, 48);
  const fromSession = lookupSessionClient(sessionId);
  if (fromSession) return fromSession;
  const explicit = headers.get("x-mcp-client")?.trim();
  if (explicit) return explicit.slice(0, 48);
  const ua = headers.get("user-agent") ?? "";
  if (/claude/i.test(ua)) return "Claude";
  if (/gemini/i.test(ua)) return "Gemini";
  if (/grok|xai/i.test(ua)) return "Grok";
  if (/chatgpt|openai/i.test(ua)) return "ChatGPT";
  if (/cursor/i.test(ua)) return "Cursor";
  if (/inspector/i.test(ua)) return "MCP Inspector";
  if (/curl/i.test(ua)) return "curl";
  if (/node|undici/i.test(ua)) return "Node client";
  return ua ? ua.split(/[\/\s]/)[0].slice(0, 32) || "MCP client" : "MCP client";
}

export function recordMcpCall(entry: Omit<McpLogEntry, "id" | "at">) {
  const s = store();
  s.seq += 1;
  s.entries.unshift({
    ...entry,
    id: `mcp_${Date.now()}_${s.seq}`,
    at: new Date().toISOString(),
  });
  if (s.entries.length > MAX_ENTRIES) {
    s.entries.length = MAX_ENTRIES;
  }
}

export function getMcpLogs(limit = 50): McpLogEntry[] {
  return store().entries.slice(0, Math.min(Math.max(limit, 1), MAX_ENTRIES));
}

export function getMcpStats() {
  const entries = store().entries;
  const total = entries.length;
  const errors = entries.filter((e) => !e.ok).length;
  const avgMs = total ? Math.round(entries.reduce((sum, e) => sum + e.durationMs, 0) / total) : 0;
  const clients = [...new Set(entries.map((e) => e.client))].slice(0, 8);
  return {
    total,
    errors,
    successRate: total ? Math.round(((total - errors) / total) * 100) : 100,
    avgMs,
    activeSessions: store().sessions.size,
    recentClients: clients,
  };
}

export function clearMcpLogs() {
  store().entries.length = 0;
}
