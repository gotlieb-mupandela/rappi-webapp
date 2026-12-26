import { headers } from "next/headers";
import { McpDashboard } from "@/components/admin/mcp-dashboard";
import { getAdminCatalogSnapshot } from "@/lib/mcp/server";
import { getMcpLogs, getMcpStats } from "@/lib/mcp/telemetry";
import { metaSiteUrl } from "@/lib/meta/site";

export const metadata = { title: "MCP Server · RAPPI Admin" };
export const dynamic = "force-dynamic";

export default async function AdminMcpPage() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "127.0.0.1:43123";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("127.0.0.1") || host.startsWith("localhost") ? "http" : "https");
  const localOrigin = `${proto}://${host}`;

  const initial = {
    ...getAdminCatalogSnapshot(),
    stats: getMcpStats(),
    logs: getMcpLogs(80),
    siteUrl: metaSiteUrl() || localOrigin,
    localOrigin,
  };

  return <McpDashboard initial={initial} />;
}
