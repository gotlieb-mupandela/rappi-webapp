import "server-only";

import { timingSafeEqual } from "node:crypto";
import { verifyAccessToken, type AccessTokenPayload } from "./oauth";
import type { McpAuthenticatedUser, McpRisk, McpScope } from "./types";

export type McpPolicyState = {
  publicEnabled: boolean;
  allowAdminWrites: boolean;
  allowDestructive: boolean;
  disabledTools: string[];
  adminTokenConfigured: boolean;
};

export type McpPolicyPatch = {
  publicEnabled?: boolean;
  allowAdminWrites?: boolean;
  allowDestructive?: boolean;
  toolToggle?: { name: string; enabled: boolean };
  reset?: boolean;
};

type RuntimeOverrides = {
  publicEnabled: boolean | null;
  allowAdminWrites: boolean | null;
  allowDestructive: boolean | null;
  toolEnabled: Map<string, boolean>;
};

const globalStore = globalThis as unknown as { __rappiMcpOverrides?: RuntimeOverrides };

function overrides(): RuntimeOverrides {
  if (!globalStore.__rappiMcpOverrides) {
    globalStore.__rappiMcpOverrides = {
      publicEnabled: null,
      allowAdminWrites: null,
      allowDestructive: null,
      toolEnabled: new Map(),
    };
  }
  return globalStore.__rappiMcpOverrides;
}

function envFlag(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  if (raw === "true" || raw === "1" || raw === "on" || raw === "yes") return true;
  if (raw === "false" || raw === "0" || raw === "off" || raw === "no") return false;
  return fallback;
}

function envDisabledTools(): Set<string> {
  const raw = process.env.MCP_DISABLED_TOOLS?.trim();
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

/**
 * Returns the configured MCP admin bearer token, or null when unset.
 * Never logged and never returned to clients.
 */
export function configuredAdminToken(env: Record<string, string | undefined> = process.env): string | null {
  const token = env.MCP_ADMIN_TOKEN?.trim();
  return token && token.length >= 16 ? token : null;
}

/** Timing-safe comparison for bearer / API key tokens. */
export function verifyAdminToken(candidate: string | null | undefined, env?: Record<string, string | undefined>): boolean {
  const expected = configuredAdminToken(env);
  if (!expected || !candidate) return false;
  const a = Buffer.from(candidate.trim(), "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Extracts bearer token or X-API-Key from HTTP headers without relying on cookies. */
export function extractRequestToken(headers: Headers): string | null {
  const auth = headers.get("authorization")?.trim();
  if (auth && /^bearer\s+/i.test(auth)) {
    const token = auth.replace(/^bearer\s+/i, "").trim();
    return token || null;
  }
  const apiKey = headers.get("x-api-key")?.trim();
  return apiKey || null;
}

export type ResolvedAuth =
  | { ok: true; scope: McpScope; user?: McpAuthenticatedUser; oauth?: AccessTokenPayload }
  | { ok: false; status: 401 | 403; error: string };

export function resolveRequestAuth(
  headers: Headers,
  opts?: { requireAuth?: boolean; env?: Record<string, string | undefined> },
): ResolvedAuth {
  const env = opts?.env;
  const supplied = extractRequestToken(headers);
  if (supplied) {
    if (verifyAdminToken(supplied, env)) {
      return { ok: true, scope: "admin" };
    }
    const oauth = verifyAccessToken(supplied, env);
    if (oauth) {
      // Hard isolation: OAuth accounts NEVER receive admin MCP scope, even for staff accounts.
      return {
        ok: true,
        scope: "user",
        user: { id: oauth.uid, email: oauth.email },
        oauth,
      };
    }
    return {
      ok: false,
      status: 401,
      error: "Invalid or expired MCP bearer token.",
    };
  }
  if (opts?.requireAuth || !isPublicMcpEnabled()) {
    return {
      ok: false,
      status: 401,
      error: "Sign in with RAPPI OAuth 2.1 or pass an Authorization: Bearer token.",
    };
  }
  return { ok: true, scope: "public" };
}

export function isPublicMcpEnabled(): boolean {
  const o = overrides();
  return o.publicEnabled ?? envFlag("MCP_PUBLIC_ENABLED", true);
}

export function isAdminWritesAllowed(): boolean {
  const o = overrides();
  return o.allowAdminWrites ?? envFlag("MCP_ALLOW_ADMIN_WRITES", false);
}

export function isDestructiveAllowed(): boolean {
  const o = overrides();
  return o.allowDestructive ?? envFlag("MCP_ALLOW_DESTRUCTIVE", false);
}

export function isToolEnabled(name: string, defaultEnabled = true): boolean {
  const o = overrides();
  if (o.toolEnabled.has(name)) {
    return o.toolEnabled.get(name) === true;
  }
  if (envDisabledTools().has(name)) {
    return false;
  }
  return defaultEnabled;
}

export function canRunTool(
  tool: { name: string; scope: McpScope; risk: McpRisk; defaultEnabled?: boolean },
  scope: McpScope,
  opts?: { hasUser?: boolean; allowAdminWrites?: boolean; allowDestructive?: boolean },
): { allowed: true } | { allowed: false; reason: string } {
  if (tool.scope === "admin" && scope !== "admin") {
    return { allowed: false, reason: `Tool "${tool.name}" requires admin token authentication.` };
  }
  if (tool.scope === "user" && !opts?.hasUser) {
    return {
      allowed: false,
      reason: `Tool "${tool.name}" requires a signed-in RAPPI user account (connect via /mcp/oauth).`,
    };
  }
  if (!isToolEnabled(tool.name, tool.defaultEnabled ?? true)) {
    return { allowed: false, reason: `Tool "${tool.name}" is disabled by server policy.` };
  }
  const writesOk = opts?.allowAdminWrites ?? isAdminWritesAllowed();
  const destructiveOk = opts?.allowDestructive ?? isDestructiveAllowed();
  if (tool.scope === "admin" && tool.risk === "write" && !writesOk) {
    return {
      allowed: false,
      reason: `Admin writes are turned off. Enable "Allow admin writes" in /admin/mcp or set MCP_ALLOW_ADMIN_WRITES=true.`,
    };
  }
  if (tool.scope === "admin" && tool.risk === "destructive" && !destructiveOk) {
    return {
      allowed: false,
      reason: `Destructive tools are turned off by default. Enable "Allow destructive tools" in /admin/mcp or set MCP_ALLOW_DESTRUCTIVE=true.`,
    };
  }
  return { allowed: true };
}

export function getPolicyState(allToolDefaults: Array<{ name: string; defaultEnabled?: boolean }>): McpPolicyState {
  const disabledTools = allToolDefaults
    .filter((t) => !isToolEnabled(t.name, t.defaultEnabled ?? true))
    .map((t) => t.name);
  return {
    publicEnabled: isPublicMcpEnabled(),
    allowAdminWrites: isAdminWritesAllowed(),
    allowDestructive: isDestructiveAllowed(),
    disabledTools,
    adminTokenConfigured: configuredAdminToken() !== null,
  };
}

export function updatePolicyState(patch: McpPolicyPatch): void {
  const o = overrides();
  if (patch.reset) {
    o.publicEnabled = null;
    o.allowAdminWrites = null;
    o.allowDestructive = null;
    o.toolEnabled.clear();
    return;
  }
  if (typeof patch.publicEnabled === "boolean") o.publicEnabled = patch.publicEnabled;
  if (typeof patch.allowAdminWrites === "boolean") o.allowAdminWrites = patch.allowAdminWrites;
  if (typeof patch.allowDestructive === "boolean") o.allowDestructive = patch.allowDestructive;
  if (patch.toolToggle && typeof patch.toolToggle.name === "string") {
    o.toolEnabled.set(patch.toolToggle.name, patch.toolToggle.enabled === true);
  }
}

export function resetPolicyOverridesForTests(): void {
  updatePolicyState({ reset: true });
}
