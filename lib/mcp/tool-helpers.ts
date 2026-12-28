import "server-only";

import { metaSiteUrl } from "@/lib/meta/site";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { McpToolContext, McpToolResult } from "./types";

export function siteBase(origin?: string): string {
  return (metaSiteUrl() || origin || "https://www.rappisportshub.com").replace(/\/$/, "");
}

export function formatNad(n: number): string {
  return `N$${n.toLocaleString("en-NA", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function textStr(v: unknown, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}

export function toolJson(text: string, structuredContent: Record<string, unknown>, isError = false): McpToolResult {
  return {
    content: [{ type: "text", text }],
    structuredContent,
    ...(isError ? { isError: true } : {}),
  };
}

export function toolError(text: string, extra: Record<string, unknown> = {}): McpToolResult {
  return toolJson(text, { error: text, ...extra }, true);
}

/** The signed-in shopper, or a ready-to-return error result. */
export function requireUser(ctx: McpToolContext): { id: string; email: string } | McpToolResult {
  if (!ctx.user?.id) {
    return toolJson(
      "Sign in with your RAPPI account via OAuth (/mcp/oauth) to use personal account tools.",
      { error: "Authentication required" },
      true,
    );
  }
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return toolJson("Account services are temporarily unavailable.", { error: "Database unavailable" }, true);
  }
  return ctx.user;
}

export function isToolResult(v: unknown): v is McpToolResult {
  return Boolean(v && typeof v === "object" && "content" in v);
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_RE = /^\+?[\d\s().-]{7,20}$/;

export function newCompanyRef(): string {
  return `RSH-${crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;
}

/** Must be literally true: write tools that spend money or change orders need an explicit confirmation. */
export function confirmed(args: Record<string, unknown>): boolean {
  return args.confirm === true;
}
