import {
  handleMcpDelete,
  handleMcpGet,
  handleMcpOptions,
  handleMcpPost,
} from "@/lib/mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  return handleMcpPost(req);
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
