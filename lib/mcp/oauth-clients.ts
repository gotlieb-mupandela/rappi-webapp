export type AiClientBrandId = "claude" | "chatgpt" | "gemini" | "grok" | "cursor" | "vscode" | "inspector" | "generic";

export type AiClientBrand = {
  id: AiClientBrandId;
  name: string;
  returnHost: string;
  accent: string;
};

function safeHostname(rawUri?: string | null): string {
  if (!rawUri) return "";
  try {
    const parsed = new URL(rawUri);
    if (parsed.hostname) return parsed.hostname.replace(/^www\./i, "");
    return parsed.protocol.replace(/:$/, "");
  } catch {
    return "";
  }
}

/**
 * Resolves the connecting AI platform brand (icon, display name, return host)
 * from the verified OAuth redirect_uri and client_name.
 */
export function resolveAiClientBrand(opts: {
  clientName?: string | null;
  redirectUri?: string | null;
  hint?: string | null;
}): AiClientBrand {
  const host = safeHostname(opts.redirectUri).toLowerCase();
  const text = `${opts.hint ?? ""} ${opts.clientName ?? ""} ${host}`.toLowerCase();

  if (/\bclaude\b|anthropic/.test(text)) {
    return {
      id: "claude",
      name: "Claude",
      returnHost: host || "claude.ai",
      accent: "#D97757",
    };
  }
  if (/\bchatgpt\b|\bopenai\b|\bchat\b/.test(text)) {
    return {
      id: "chatgpt",
      name: "ChatGPT",
      returnHost: host || "chatgpt.com",
      accent: "#10A37F",
    };
  }
  if (/\bgemini\b|aistudio\.google|google\.com/.test(text)) {
    return {
      id: "gemini",
      name: "Gemini",
      returnHost: host || "gemini.google.com",
      accent: "#4285F4",
    };
  }
  if (/\bgrok\b|\bxai\b|x\.ai/.test(text)) {
    return {
      id: "grok",
      name: "Grok",
      returnHost: host || "grok.com",
      accent: "#111411",
    };
  }
  if (/\bcursor\b/.test(text)) {
    return {
      id: "cursor",
      name: "Cursor",
      returnHost: host || "cursor.sh",
      accent: "#111411",
    };
  }
  if (/\bvscode\b|visual studio code/.test(text)) {
    return {
      id: "vscode",
      name: "VS Code",
      returnHost: host || "vscode.dev",
      accent: "#007ACC",
    };
  }
  if (/inspector/.test(text)) {
    return {
      id: "inspector",
      name: "MCP Inspector",
      returnHost: host || "localhost",
      accent: "#1B7A3D",
    };
  }

  const cleanName = (opts.clientName ?? "").trim().slice(0, 40) || "AI Assistant";
  return {
    id: "generic",
    name: cleanName,
    returnHost: host || "your AI app",
    accent: "#1B7A3D",
  };
}
