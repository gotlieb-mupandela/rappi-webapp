import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createOdooClient, odooConfigFromEnv, type OdooClient } from "@/lib/odoo";
import {
  AGENT_TOOLS,
  isDestructive,
  needsApproval,
  runTool,
  type ToolDeps,
} from "@/lib/rappi-agent/tools";
import { createAdminClient } from "@/lib/supabase/admin";
import type { McpRisk, McpToolContext, McpToolDefinition, McpToolResult } from "./types";

type AgentToolMeta = {
  agentName: string;
  mcpName: string;
  title: string;
  category: "admin" | "odoo";
  risk: McpRisk;
  defaultEnabled: boolean;
  sampleArgs: Record<string, unknown>;
};

const ADMIN_TOOL_MAP: AgentToolMeta[] = [
  {
    agentName: "search_everywhere",
    mcpName: "admin_search_everywhere",
    title: "Search website + Odoo",
    category: "admin",
    risk: "read",
    defaultEnabled: true,
    sampleArgs: { query: "RSH" },
  },
  {
    agentName: "website_sales_summary",
    mcpName: "admin_sales_summary",
    title: "Website sales summary",
    category: "admin",
    risk: "read",
    defaultEnabled: true,
    sampleArgs: {},
  },
  {
    agentName: "website_low_stock",
    mcpName: "admin_low_stock",
    title: "Website low stock",
    category: "admin",
    risk: "read",
    defaultEnabled: true,
    sampleArgs: { max_stock: 5, limit: 15 },
  },
  {
    agentName: "website_select",
    mcpName: "admin_website_select",
    title: "Query Supabase table",
    category: "admin",
    risk: "read",
    defaultEnabled: true,
    sampleArgs: { table: "orders", count_only: true },
  },
  {
    agentName: "odoo_person_agenda",
    mcpName: "admin_odoo_person_agenda",
    title: "Odoo staff agenda",
    category: "odoo",
    risk: "read",
    defaultEnabled: true,
    sampleArgs: { name: "Gotlieb" },
  },
  {
    agentName: "odoo_find_models",
    mcpName: "admin_odoo_find_models",
    title: "Find Odoo models",
    category: "odoo",
    risk: "read",
    defaultEnabled: true,
    sampleArgs: { query: "sale" },
  },
  {
    agentName: "odoo_call",
    mcpName: "admin_odoo_call",
    title: "Call Odoo JSON-2 method",
    category: "odoo",
    risk: "read", // Dynamic per-method write/destructive guard enforced in handler!
    defaultEnabled: true,
    sampleArgs: { model: "sale.order", method: "search_count", args: { domain: [] } },
  },
  {
    agentName: "sync_orders_to_odoo",
    mcpName: "admin_sync_orders_to_odoo",
    title: "Sync paid orders to Odoo",
    category: "odoo",
    risk: "write",
    defaultEnabled: true,
    sampleArgs: {},
  },
  {
    agentName: "website_insert",
    mcpName: "admin_website_insert",
    title: "Insert website table rows",
    category: "admin",
    risk: "write",
    defaultEnabled: true,
    sampleArgs: { table: "discount_codes", rows: [] },
  },
  {
    agentName: "website_update",
    mcpName: "admin_website_update",
    title: "Update website table rows",
    category: "admin",
    risk: "write",
    defaultEnabled: true,
    sampleArgs: { table: "products", filters: [{ column: "code", op: "eq", value: "EXAMPLE" }], values: {} },
  },
  {
    agentName: "website_delete",
    mcpName: "admin_website_delete",
    title: "Delete website table rows",
    category: "admin",
    risk: "destructive",
    defaultEnabled: false,
    sampleArgs: { table: "discount_codes", filters: [{ column: "code", op: "eq", value: "EXAMPLE" }] },
  },
];

function createDeps(): ToolDeps {
  const supabase = createAdminClient() as unknown as SupabaseClient;
  let odoo: OdooClient | null = null;
  return {
    supabase,
    adminDb: supabase,
    odoo: () => (odoo ??= createOdooClient(odooConfigFromEnv(), { timeoutMs: 30_000, retries: 1 })),
  };
}

function parseJsonObject(text: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return { data: parsed };
  } catch {
    return undefined;
  }
}

function buildAdminTool(meta: AgentToolMeta): McpToolDefinition {
  const source = AGENT_TOOLS.find((t) => t.function.name === meta.agentName);
  if (!source) {
    throw new Error(`Missing rappi-agent tool definition: ${meta.agentName}`);
  }

  return {
    name: meta.mcpName,
    title: meta.title,
    description: source.function.description,
    scope: "admin",
    risk: meta.risk,
    category: meta.category,
    defaultEnabled: meta.defaultEnabled,
    sampleArgs: meta.sampleArgs,
    annotations: {
      title: meta.title,
      readOnlyHint: meta.risk === "read" && meta.agentName !== "odoo_call",
      destructiveHint: meta.risk === "destructive",
      idempotentHint: meta.risk === "read" && meta.agentName !== "odoo_call",
      openWorldHint: meta.category === "odoo",
    },
    inputSchema: source.function.parameters,
    async handler(args: Record<string, unknown>, ctx: McpToolContext): Promise<McpToolResult> {
      const call = { name: meta.agentName, args };

      // Enforce per-method safety for odoo_call, which can execute both reads and mutations.
      if (meta.agentName === "odoo_call") {
        if (isDestructive(call) && !ctx.allowDestructive) {
          return {
            content: [
              {
                type: "text",
                text: `Odoo destructive method "${String(args.method ?? "")}" is blocked. Enable "Allow destructive tools" in /admin/mcp or set MCP_ALLOW_DESTRUCTIVE=true.`,
              },
            ],
            isError: true,
          };
        }
        if (needsApproval(call) && !ctx.allowAdminWrites) {
          return {
            content: [
              {
                type: "text",
                text: `Odoo write method "${String(args.method ?? "")}" is blocked while admin writes are disabled. Enable "Allow admin writes" in /admin/mcp or set MCP_ALLOW_ADMIN_WRITES=true.`,
              },
            ],
            isError: true,
          };
        }
      }

      try {
        const text = await runTool(call, createDeps());
        const structuredContent = parseJsonObject(text);
        return {
          content: [{ type: "text", text }],
          ...(structuredContent ? { structuredContent } : {}),
        };
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        const message =
          meta.category === "odoo" && /Unexpected token '<'|<!DOCTYPE/i.test(raw)
            ? "Odoo returned an HTML page instead of JSON (Odoo Online may be upgrading or temporarily unavailable). Retry shortly."
            : raw;
        return {
          content: [{ type: "text", text: `Error: ${message}` }],
          isError: true,
        };
      }
    },
  };
}

export const ADMIN_TOOLS: McpToolDefinition[] = ADMIN_TOOL_MAP.map(buildAdminTool);
