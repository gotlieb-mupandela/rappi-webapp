import "server-only";

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { metaSiteUrl } from "@/lib/meta/site";

export const OAUTH_SCOPES = [
  "openid",
  "email",
  "profile",
  "rappi:shop",
  "offline_access",
] as const;

export type OAuthScope = (typeof OAUTH_SCOPES)[number];

const ACCESS_TOKEN_TTL_SEC = 60 * 60; // 1 hour
const REFRESH_TOKEN_TTL_SEC = 30 * 24 * 60 * 60; // 30 days
const AUTH_CODE_TTL_SEC = 5 * 60; // 5 minutes

export type RegisteredClientPayload = {
  v: 1;
  name: string;
  redirect_uris: string[];
  iat: number;
};

export type AuthCodePayload = {
  v: 1;
  jti: string;
  uid: string;
  email: string;
  role: "customer" | "admin";
  client_id: string;
  client_name: string;
  redirect_uri: string;
  code_challenge: string;
  scopes: string[];
  resource: string;
  exp: number;
};

export type AccessTokenPayload = {
  v: 1;
  typ: "at";
  uid: string;
  email: string;
  role: "customer" | "admin";
  client_id: string;
  client_name: string;
  scopes: string[];
  aud: string;
  iat: number;
  exp: number;
};

export type RefreshTokenPayload = {
  v: 1;
  typ: "rt";
  jti: string;
  uid: string;
  email: string;
  role: "customer" | "admin";
  client_id: string;
  client_name: string;
  scopes: string[];
  aud: string;
  iat: number;
  exp: number;
};

const USED_CODES_MAX = 500;
const globalOAuth = globalThis as unknown as { __rappiOAuthUsedCodes?: Map<string, number> };

function usedCodes(): Map<string, number> {
  if (!globalOAuth.__rappiOAuthUsedCodes) {
    globalOAuth.__rappiOAuthUsedCodes = new Map();
  }
  return globalOAuth.__rappiOAuthUsedCodes;
}

function consumeCodeOnce(jti: string, expSec: number): boolean {
  const map = usedCodes();
  const now = Math.floor(Date.now() / 1000);
  if (map.has(jti)) return false;
  map.set(jti, expSec);
  if (map.size > USED_CODES_MAX) {
    for (const [k, v] of map.entries()) {
      if (v < now) map.delete(k);
    }
  }
  return true;
}

function b64urlEncode(buf: Buffer | string): string {
  return Buffer.from(buf).toString("base64url");
}

function b64urlDecode(str: string): Buffer {
  return Buffer.from(str, "base64url");
}

/**
 * Derives the HMAC-SHA256 signing key for OAuth 2.1 tokens.
 * Uses MCP_OAUTH_SECRET when set, otherwise derives a dedicated key from
 * SUPABASE_SERVICE_ROLE_KEY or MCP_ADMIN_TOKEN so zero extra setup is needed.
 */
function signingKey(env: Record<string, string | undefined> = process.env): Buffer {
  const explicit = env.MCP_OAUTH_SECRET?.trim();
  if (explicit && explicit.length >= 16) {
    return createHash("sha256").update(`rappi-mcp-oauth-explicit:${explicit}`).digest();
  }
  const fallback = env.SUPABASE_SERVICE_ROLE_KEY?.trim() || env.MCP_ADMIN_TOKEN?.trim();
  if (fallback) {
    return createHmac("sha256", fallback).update("rappi-mcp-oauth-signing-v1").digest();
  }
  if (env.NODE_ENV === "test") {
    return createHash("sha256").update("rappi-mcp-oauth-test-only-key").digest();
  }
  throw new Error("OAuth signing secret is not configured.");
}

function signToken(prefix: string, payload: object, env?: Record<string, string | undefined>): string {
  const body = b64urlEncode(JSON.stringify(payload));
  const sig = createHmac("sha256", signingKey(env)).update(`${prefix}.${body}`).digest("base64url");
  return `${prefix}_${body}.${sig}`;
}

function verifyToken<T>(
  raw: string | null | undefined,
  prefix: string,
  env?: Record<string, string | undefined>,
): T | null {
  if (!raw || !raw.startsWith(`${prefix}_`)) return null;
  const rest = raw.slice(prefix.length + 1);
  const dot = rest.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = rest.slice(0, dot);
  const sig = rest.slice(dot + 1);
  if (!body || !sig) return null;

  let expected: Buffer;
  try {
    expected = createHmac("sha256", signingKey(env)).update(`${prefix}.${body}`).digest();
  } catch {
    return null;
  }
  const actual = b64urlDecode(sig);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }
  try {
    return JSON.parse(b64urlDecode(body).toString("utf8")) as T;
  } catch {
    return null;
  }
}

/** Short-lived signed links (e.g. invoice PDFs) that an AI app can hand to the shopper. */
export type SignedDocPayload = { k: "invoice" | "layby"; id: string; u: string; exp: number };

export function signDocumentLink(payload: SignedDocPayload): string {
  return signToken("rdoc", payload);
}

export function verifyDocumentLink(raw: string | null | undefined): SignedDocPayload | null {
  const p = verifyToken<SignedDocPayload>(raw, "rdoc");
  if (!p || (p.k !== "invoice" && p.k !== "layby") || !p.id || !p.u) return null;
  if (!Number.isFinite(p.exp) || p.exp * 1000 < Date.now()) return null;
  return p;
}

const TRUSTED_REDIRECT_HOSTS = new Set([
  "claude.ai",
  "www.claude.ai",
  "chatgpt.com",
  "chat.openai.com",
  "platform.openai.com",
  "gemini.google.com",
  "aistudio.google.com",
  "grok.com",
  "x.ai",
  "localhost",
  "127.0.0.1",
]);

const ALLOWED_NATIVE_SCHEMES = new Set(["claude:", "cursor:", "vscode:", "vscode-insiders:", "windsurf:"]);

/** Strict redirect URI validation per OAuth 2.1. */
export function isValidRedirectUri(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.hash) return false;
  if (u.protocol === "https:") return Boolean(u.hostname);
  if (u.protocol === "http:") {
    return u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "::1";
  }
  return ALLOWED_NATIVE_SCHEMES.has(u.protocol);
}

/** Whether an unregistered redirect_uri belongs to a well-known AI host (for static/CIMD clients). */
export function isTrustedRedirectUri(raw: string): boolean {
  if (!isValidRedirectUri(raw)) return false;
  const u = new URL(raw);
  if (ALLOWED_NATIVE_SCHEMES.has(u.protocol)) return true;
  return TRUSTED_REDIRECT_HOSTS.has(u.hostname.toLowerCase());
}

export function oauthIssuer(origin?: string): string {
  return (metaSiteUrl() || origin || "https://www.rappisportshub.com").replace(/\/$/, "");
}

export function protectedResourceMetadata(resourcePath = "/mcp", origin?: string) {
  const issuer = oauthIssuer(origin);
  const cleanPath = resourcePath.startsWith("/") ? resourcePath : `/${resourcePath}`;
  return {
    resource: `${issuer}${cleanPath}`,
    authorization_servers: [issuer],
    bearer_methods_supported: ["header"],
    scopes_supported: [...OAUTH_SCOPES],
    resource_name: "RAPPI Sports Hub MCP",
    resource_documentation: `${issuer}/admin/mcp`,
  };
}

export function authorizationServerMetadata(origin?: string) {
  const issuer = oauthIssuer(origin);
  return {
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    registration_endpoint: `${issuer}/oauth/register`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: [...OAUTH_SCOPES],
    service_documentation: `${issuer}/admin/mcp`,
  };
}

export function registerOAuthClient(
  input: { client_name?: unknown; redirect_uris?: unknown },
  env?: Record<string, string | undefined>,
): { ok: true; client_id: string; client_name: string; redirect_uris: string[] } | { ok: false; error: string } {
  const rawUris = Array.isArray(input.redirect_uris) ? input.redirect_uris : [];
  const redirectUris = rawUris
    .map((u) => (typeof u === "string" ? u.trim() : ""))
    .filter(Boolean)
    .slice(0, 10);

  if (!redirectUris.length || !redirectUris.every(isValidRedirectUri)) {
    return {
      ok: false,
      error: "redirect_uris must be a non-empty list of valid https://, localhost, or desktop app callback URLs.",
    };
  }

  const clientName =
    typeof input.client_name === "string" && input.client_name.trim()
      ? input.client_name.trim().slice(0, 80)
      : "MCP Client";

  const payload: RegisteredClientPayload = {
    v: 1,
    name: clientName,
    redirect_uris: redirectUris,
    iat: Math.floor(Date.now() / 1000),
  };

  return {
    ok: true,
    client_id: signToken("rappi_cli", payload, env),
    client_name: clientName,
    redirect_uris: redirectUris,
  };
}

/**
 * Validates client_id + redirect_uri pair.
 * Accepts signed DCR clients (rappi_cli_...) OR URL/well-known client IDs with trusted redirect_uris.
 */
export function resolveOAuthClient(
  clientId: string,
  redirectUri: string,
  env?: Record<string, string | undefined>,
): { ok: true; clientName: string } | { ok: false; error: string } {
  if (!clientId || !redirectUri) {
    return { ok: false, error: "Missing client_id or redirect_uri." };
  }
  const dcr = verifyToken<RegisteredClientPayload>(clientId, "rappi_cli", env);
  if (dcr) {
    if (!dcr.redirect_uris.includes(redirectUri)) {
      return { ok: false, error: "redirect_uri does not match this registered client." };
    }
    return { ok: true, clientName: dcr.name };
  }

  // Support static / Client ID Metadata URL clients when redirect_uri is a trusted AI/localhost callback.
  if (isTrustedRedirectUri(redirectUri)) {
    let derivedName = clientId;
    try {
      const parsed = new URL(clientId);
      derivedName = parsed.hostname.replace(/^www\./i, "");
    } catch {
      derivedName = clientId.slice(0, 48);
    }
    return { ok: true, clientName: derivedName };
  }

  return { ok: false, error: "Unknown client_id or untrusted redirect_uri. Register via /oauth/register first." };
}

/**
 * OAuth accounts NEVER receive admin scopes regardless of website role.
 * Admin MCP tools require the server-side MCP_ADMIN_TOKEN secret instead.
 */
export function normalizeScopes(rawScope: string | null | undefined): string[] {
  const requested = (rawScope ?? "")
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const allowed = new Set<string>(OAUTH_SCOPES);
  const filtered = requested.filter((s) => allowed.has(s));
  if (filtered.length) return [...new Set(filtered)];
  return [...OAUTH_SCOPES];
}

export function issueAuthorizationCode(
  input: Omit<AuthCodePayload, "v" | "jti" | "exp">,
  env?: Record<string, string | undefined>,
): string {
  const payload: AuthCodePayload = {
    v: 1,
    jti: randomBytes(12).toString("base64url"),
    ...input,
    exp: Math.floor(Date.now() / 1000) + AUTH_CODE_TTL_SEC,
  };
  return signToken("rappi_code", payload, env);
}

export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (!codeVerifier || !codeChallenge || codeVerifier.length < 43 || codeVerifier.length > 128) {
    return false;
  }
  const derived = createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
  const a = Buffer.from(derived, "utf8");
  const b = Buffer.from(codeChallenge, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function exchangeAuthorizationCode(
  input: {
    code: string;
    clientId: string;
    redirectUri: string;
    codeVerifier: string;
    resource?: string;
  },
  env?: Record<string, string | undefined>,
):
  | {
      ok: true;
      access_token: string;
      refresh_token: string;
      token_type: "Bearer";
      expires_in: number;
      scope: string;
    }
  | { ok: false; error: string; error_description: string } {
  const parsed = verifyToken<AuthCodePayload>(input.code, "rappi_code", env);
  const now = Math.floor(Date.now() / 1000);
  if (!parsed || parsed.exp < now) {
    return { ok: false, error: "invalid_grant", error_description: "Authorization code is invalid or expired." };
  }
  if (parsed.client_id !== input.clientId || parsed.redirect_uri !== input.redirectUri) {
    return { ok: false, error: "invalid_grant", error_description: "Client or redirect_uri mismatch." };
  }
  if (!verifyPkceS256(input.codeVerifier, parsed.code_challenge)) {
    return { ok: false, error: "invalid_grant", error_description: "PKCE code_verifier failed verification." };
  }
  if (!consumeCodeOnce(parsed.jti, parsed.exp)) {
    return { ok: false, error: "invalid_grant", error_description: "Authorization code was already used." };
  }

  const aud = input.resource?.trim() || parsed.resource;
  return mintTokenPair(
    {
      uid: parsed.uid,
      email: parsed.email,
      role: parsed.role,
      client_id: parsed.client_id,
      client_name: parsed.client_name,
      scopes: parsed.scopes,
      aud,
    },
    env,
  );
}

export function mintTokenPair(
  input: {
    uid: string;
    email: string;
    role?: "customer" | "admin";
    client_id: string;
    client_name: string;
    scopes: string[];
    aud: string;
  },
  env?: Record<string, string | undefined>,
) {
  const now = Math.floor(Date.now() / 1000);
  // Hard invariant: OAuth tokens NEVER carry admin role or rappi:admin scope.
  const allowed = new Set<string>(OAUTH_SCOPES);
  const effectiveScopes = input.scopes.filter((s) => allowed.has(s));
  const finalScopes = effectiveScopes.length ? [...new Set(effectiveScopes)] : [...OAUTH_SCOPES];

  const accessPayload: AccessTokenPayload = {
    v: 1,
    typ: "at",
    uid: input.uid,
    email: input.email,
    role: "customer",
    client_id: input.client_id,
    client_name: input.client_name,
    scopes: finalScopes,
    aud: input.aud,
    iat: now,
    exp: now + ACCESS_TOKEN_TTL_SEC,
  };

  const refreshPayload: RefreshTokenPayload = {
    v: 1,
    typ: "rt",
    jti: randomBytes(12).toString("base64url"),
    uid: input.uid,
    email: input.email,
    role: "customer",
    client_id: input.client_id,
    client_name: input.client_name,
    scopes: finalScopes,
    aud: input.aud,
    iat: now,
    exp: now + REFRESH_TOKEN_TTL_SEC,
  };

  return {
    ok: true as const,
    access_token: signToken("rappi_at", accessPayload, env),
    refresh_token: signToken("rappi_rt", refreshPayload, env),
    token_type: "Bearer" as const,
    expires_in: ACCESS_TOKEN_TTL_SEC,
    scope: finalScopes.join(" "),
  };
}

export function verifyAccessToken(
  token: string | null | undefined,
  env?: Record<string, string | undefined>,
): AccessTokenPayload | null {
  const payload = verifyToken<AccessTokenPayload>(token, "rappi_at", env);
  if (!payload || payload.typ !== "at") return null;
  if (payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

export function verifyRefreshToken(
  token: string | null | undefined,
  env?: Record<string, string | undefined>,
): RefreshTokenPayload | null {
  const payload = verifyToken<RefreshTokenPayload>(token, "rappi_rt", env);
  if (!payload || payload.typ !== "rt") return null;
  if (payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}
