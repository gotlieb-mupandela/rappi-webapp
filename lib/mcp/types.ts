export const MCP_SUPPORTED_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
] as const;

export const MCP_LATEST_VERSION = MCP_SUPPORTED_VERSIONS[0];

export const MCP_SERVER_INFO = {
  name: "rappi-sports-hub",
  title: "RAPPI Sports Hub MCP",
  version: "1.0.0",
} as const;

export type McpScope = "public" | "user" | "admin";
export type McpRisk = "read" | "write" | "destructive";

export type McpAuthenticatedUser = {
  id: string;
  email: string;
};

export type JsonRpcId = string | number | null;

export type JsonRpcRequest = {
  jsonrpc: "2.0";
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
};

export type JsonRpcSuccess = {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result: unknown;
};

export type JsonRpcErrorObject = {
  code: number;
  message: string;
  data?: unknown;
};

export type JsonRpcFailure = {
  jsonrpc: "2.0";
  id: JsonRpcId;
  error: JsonRpcErrorObject;
};

export type JsonRpcResponse = JsonRpcSuccess | JsonRpcFailure;

export type McpToolAnnotations = {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
};

export type McpToolMeta = {
  ui?: {
    resourceUri: string;
    visibility?: Array<"model" | "app">;
  };
};

export type McpToolDescriptor = {
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: McpToolAnnotations;
  _meta?: McpToolMeta;
};

export type McpToolContent =
  | { type: "text"; text: string }
  | { type: "resource"; resource: { uri: string; mimeType?: string; text: string } };

export type McpToolResult = {
  content: McpToolContent[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  _meta?: Record<string, unknown>;
};

export type McpToolContext = {
  scope: McpScope;
  user?: McpAuthenticatedUser;
  clientName: string;
  origin: string;
  requestIp: string;
  allowAdminWrites: boolean;
  allowDestructive: boolean;
};

export type McpToolDefinition = McpToolDescriptor & {
  scope: McpScope;
  risk: McpRisk;
  category: "storefront" | "account" | "orders" | "admin" | "odoo";
  defaultEnabled?: boolean;
  sampleArgs?: Record<string, unknown>;
  handler: (args: Record<string, unknown>, ctx: McpToolContext) => Promise<McpToolResult>;
};

export type McpResourceDescriptor = {
  uri: string;
  name: string;
  title?: string;
  description: string;
  mimeType: string;
  _meta?: Record<string, unknown>;
};

export type McpResourceTemplateDescriptor = {
  uriTemplate: string;
  name: string;
  title?: string;
  description: string;
  mimeType: string;
};

export type McpResourceReadResult = {
  contents: Array<{
    uri: string;
    mimeType: string;
    text: string;
    _meta?: Record<string, unknown>;
  }>;
};

export type McpPromptArgument = {
  name: string;
  description: string;
  required?: boolean;
};

export type McpPromptDescriptor = {
  name: string;
  title?: string;
  description: string;
  arguments?: McpPromptArgument[];
};

export type McpPromptDefinition = McpPromptDescriptor & {
  scope: McpScope;
  render: (args: Record<string, string>) => {
    description: string;
    messages: Array<{
      role: "user" | "assistant";
      content: { type: "text"; text: string };
    }>;
  };
};
