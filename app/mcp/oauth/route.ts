import {
  handleMcpDelete,
  handleMcpGet,
  handleMcpOptions,
  handleMcpPost,
} from "@/lib/mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * OAuth-enforced MCP Streamable HTTP endpoint.
 * Always requires a valid OAuth 2.1 access token (or MCP_ADMIN_TOKEN), causing
 * Claude, ChatGPT, and MCP Inspector to open the branded RAPPI Connect AI login screen.
 */
export async function POST(req: Request) {
  return handleMcpPost(req, { requireAuth: true, resourcePath: "/mcp/oauth" });
}

export async function GET(req: Request) {
  return handleMcpGet(req);
}

export async function DELETE(req: Request) {
  return handleMcpDelete(req);
}

export async function OPTIONS(req: Request) {
  return handleMcpOptions(req);
}
