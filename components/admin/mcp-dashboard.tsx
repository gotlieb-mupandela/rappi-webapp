"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Check,
  Copy,
  KeyRound,
  Play,
  Plug,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
} from "lucide-react";
import type { McpLogEntry } from "@/lib/mcp/telemetry";
import type {
  McpPromptDescriptor,
  McpResourceDescriptor,
  McpResourceTemplateDescriptor,
  McpRisk,
  McpScope,
} from "@/lib/mcp/types";

export type AdminMcpToolItem = {
  name: string;
  title: string;
  description: string;
  scope: McpScope;
  risk: McpRisk;
  category: "storefront" | "account" | "orders" | "admin" | "odoo";
  enabled: boolean;
  defaultEnabled: boolean;
  hasUi: boolean;
  uiResourceUri: string | null;
  sampleArgs: Record<string, unknown>;
  inputSchema: Record<string, unknown>;
};

export type AdminMcpSnapshot = {
  server: { name: string; title: string; version: string };
  protocolVersions: readonly string[];
  policy: {
    publicEnabled: boolean;
    allowAdminWrites: boolean;
    allowDestructive: boolean;
    disabledTools: string[];
    adminTokenConfigured: boolean;
  };
  tools: AdminMcpToolItem[];
  resources: McpResourceDescriptor[];
  resourceTemplates: McpResourceTemplateDescriptor[];
  prompts: McpPromptDescriptor[];
  stats: {
    total: number;
    errors: number;
    successRate: number;
    avgMs: number;
    activeSessions: number;
    recentClients: string[];
  };
  logs: McpLogEntry[];
  siteUrl: string;
  localOrigin: string;
};

type TabId = "tools" | "connect" | "playground" | "auth" | "logs";

const CARD =
  "rounded-[28px] bg-white shadow-[0_0_0_1px_rgba(14,20,14,0.04),0_1px_2px_rgba(14,20,14,0.04),0_12px_32px_-12px_rgba(14,20,14,0.1)]";

function Toggle({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:opacity-50 ${
        checked ? "bg-[#3a8c18]" : "bg-[#d5d8d3]"
      }`}
    >
      <span
        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[22px]" : "translate-x-[3px]"
        }`}
      />
    </button>
  );
}

function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(value);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      }}
      className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-[#f7f8f5] px-3 py-1 text-xs font-semibold text-black transition-colors hover:bg-[#eceeea]"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-[#3a8c18]" /> : <Copy className="h-3.5 w-3.5 text-[#5c615b]" />}
      {copied ? "Copied" : label}
    </button>
  );
}

function formatTime(iso: string) {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: "Africa/Windhoek",
    }).format(new Date(iso));
  } catch {
    return iso.slice(11, 19);
  }
}

function generateLocalSecret() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `rappi_mcp_${hex}`;
}

export function McpDashboard({ initial }: { initial: AdminMcpSnapshot }) {
  const [data, setData] = useState<AdminMcpSnapshot>(initial);
  const [tab, setTab] = useState<TabId>("tools");
  const [tierFilter, setTierFilter] = useState<"all" | "public" | "user" | "admin">("all");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Connect tab state
  const [connectMode, setConnectMode] = useState<"public" | "admin">("public");
  const [useLocalUrl, setUseLocalUrl] = useState(false);

  // Auth tab state
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);

  // Logs tab state
  const [autoRefreshLogs, setAutoRefreshLogs] = useState(false);

  // Playground state
  const [playScope, setPlayScope] = useState<McpScope>("public");
  const [playMode, setPlayMode] = useState<"tool" | "resource" | "prompt" | "protocol">("tool");
  const [selectedTool, setSelectedTool] = useState<string>(initial.tools[0]?.name ?? "search_products");
  const [selectedResource, setSelectedResource] = useState<string>(initial.resources[0]?.uri ?? "rappi://store/info");
  const [selectedPrompt, setSelectedPrompt] = useState<string>(initial.prompts[0]?.name ?? "find-kit");
  const [protocolMethod, setProtocolMethod] = useState<string>("tools/list");
  const [argsJson, setArgsJson] = useState<string>(
    JSON.stringify(initial.tools[0]?.sampleArgs ?? { query: "cap", max_price: 400, limit: 6 }, null, 2),
  );
  const [playRunning, setPlayRunning] = useState(false);
  const [playOutput, setPlayOutput] = useState<{
    request: unknown;
    response: unknown;
    durationMs: number;
    appHtml: string | null;
  } | null>(null);
  const [widgetEvents, setWidgetEvents] = useState<string[]>([]);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const endpointBase = useLocalUrl ? data.localOrigin : data.siteUrl;
  const endpointUrl = `${endpointBase.replace(/\/$/, "")}/mcp`;

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/mcp", { cache: "no-store" });
      if (!res.ok) return;
      const next = (await res.json()) as AdminMcpSnapshot;
      setData(next);
    } catch {
      // Ignore transient network errors during background refresh.
    }
  }, []);

  useEffect(() => {
    if (!autoRefreshLogs || tab !== "logs") return;
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(timer);
  }, [autoRefreshLogs, tab, refresh]);

  // Listen for SEP-1865 postMessage actions coming out of the previewed MCP App iframe.
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const msg = event.data as { jsonrpc?: string; method?: string; params?: Record<string, unknown> } | null;
      if (!msg || msg.jsonrpc !== "2.0" || !msg.method) return;
      if (msg.method === "ui/notifications/size-changed") {
        const h = Number(msg.params?.height);
        if (Number.isFinite(h) && h > 100 && iframeRef.current) {
          iframeRef.current.style.height = `${Math.min(Math.max(h, 200), 680)}px`;
        }
        return;
      }
      if (msg.method === "ui/open-link" && typeof msg.params?.url === "string") {
        setWidgetEvents((prev) => [`ui/open-link → ${msg.params?.url}`, ...prev].slice(0, 6));
        return;
      }
      if (msg.method === "ui/message") {
        const content = msg.params?.content as { text?: string } | undefined;
        setWidgetEvents((prev) => [`ui/message → "${content?.text ?? ""}"`, ...prev].slice(0, 6));
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Push tool-result into the sandboxed MCP App iframe whenever playground output updates.
  const pushResultToIframe = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    const resp = playOutput?.response as { result?: unknown } | undefined;
    if (!win || !resp?.result) return;
    win.postMessage(
      {
        jsonrpc: "2.0",
        method: "ui/notifications/tool-result",
        params: resp.result,
      },
      "*",
    );
  }, [playOutput]);

  async function patchPolicy(key: string, body: Record<string, unknown>, message?: string) {
    setBusyKey(key);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/mcp", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as AdminMcpSnapshot & { error?: string };
      if (!res.ok) {
        setNotice(json.error ?? "Failed to update MCP policy.");
      } else {
        setData(json);
        if (message) setNotice(message);
      }
    } catch {
      setNotice("Could not reach /api/admin/mcp.");
    } finally {
      setBusyKey(null);
    }
  }

  function handleSelectTool(name: string) {
    setSelectedTool(name);
    const found = data.tools.find((t) => t.name === name);
    if (found) {
      setPlayScope(found.scope);
      setArgsJson(JSON.stringify(found.sampleArgs ?? {}, null, 2));
    }
  }

  async function runPlayground() {
    setPlayRunning(true);
    setWidgetEvents([]);
    setNotice(null);
    let parsedArgs: Record<string, unknown> = {};
    if (playMode === "tool" || playMode === "prompt") {
      try {
        const v = JSON.parse(argsJson || "{}");
        if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Arguments must be a JSON object.");
        parsedArgs = v as Record<string, unknown>;
      } catch (err) {
        setNotice(err instanceof Error ? err.message : "Invalid JSON arguments.");
        setPlayRunning(false);
        return;
      }
    }

    let method = protocolMethod;
    let params: Record<string, unknown> = {};
    let uiResourceUri: string | undefined;

    if (playMode === "tool") {
      method = "tools/call";
      params = { name: selectedTool, arguments: parsedArgs };
      uiResourceUri = data.tools.find((t) => t.name === selectedTool)?.uiResourceUri ?? undefined;
    } else if (playMode === "resource") {
      method = "resources/read";
      params = { uri: selectedResource };
    } else if (playMode === "prompt") {
      method = "prompts/get";
      params = { name: selectedPrompt, arguments: parsedArgs };
    } else if (protocolMethod === "initialize") {
      params = {
        protocolVersion: data.protocolVersions[0],
        capabilities: {},
        clientInfo: { name: "Admin Playground", version: "1.0.0" },
      };
    }

    try {
      const res = await fetch("/api/admin/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: playScope, method, params, uiResourceUri }),
      });
      const out = (await res.json()) as {
        error?: string;
        request: unknown;
        response: unknown;
        durationMs: number;
        appHtml: string | null;
        stats?: AdminMcpSnapshot["stats"];
        logs?: McpLogEntry[];
      };
      if (!res.ok) {
        setNotice(out.error ?? "Playground call failed.");
      } else {
        setPlayOutput({
          request: out.request,
          response: out.response,
          durationMs: out.durationMs,
          appHtml: out.appHtml,
        });
        if (out.stats && out.logs) {
          setData((prev) => ({ ...prev, stats: out.stats!, logs: out.logs! }));
        }
      }
    } catch {
      setNotice("Could not reach /api/admin/mcp.");
    } finally {
      setPlayRunning(false);
    }
  }

  const visibleTools = useMemo(
    () => data.tools.filter((t) => tierFilter === "all" || t.scope === tierFilter),
    [data.tools, tierFilter],
  );

  const enabledCount = data.tools.filter((t) => t.enabled).length;
  const publicEnabledCount = data.tools.filter((t) => t.scope === "public" && t.enabled).length;
  const userEnabledCount = data.tools.filter((t) => t.scope === "user" && t.enabled).length;
  const adminEnabledCount = data.tools.filter((t) => t.scope === "admin" && t.enabled).length;

  const tokenPlaceholder = generatedToken ?? "<YOUR_MCP_ADMIN_TOKEN>";
  const authHeaderLine =
    connectMode === "admin" ? `\n  --header "Authorization: Bearer ${tokenPlaceholder}"` : "";
  const authHeadersJson =
    connectMode === "admin"
      ? `,\n      "headers": {\n        "Authorization": "Bearer ${tokenPlaceholder}"\n      }`
      : "";

  const connectSnippets = {
    claudeCli: `claude mcp add --transport http rappi-sports-hub ${endpointUrl}${authHeaderLine}`,
    claudeJson: JSON.stringify(
      {
        mcpServers: {
          "rappi-sports-hub": {
            type: "http",
            url: endpointUrl,
            ...(connectMode === "admin"
              ? { headers: { Authorization: `Bearer ${tokenPlaceholder}` } }
              : {}),
          },
        },
      },
      null,
      2,
    ),
    geminiCli: `gemini mcp add --transport http rappi-sports-hub ${endpointUrl}`,
    geminiJson: `{
  "mcpServers": {
    "rappi-sports-hub": {
      "httpUrl": "${endpointUrl}"${authHeadersJson}
    }
  }
}`,
    grokApi: JSON.stringify(
      {
        model: "grok-4",
        input: [{ role: "user", content: "Show me RAPPI caps under N$400 and check stock." }],
        tools: [
          {
            type: "mcp",
            server_url: endpointUrl,
            server_label: "rappi-sports-hub",
            ...(connectMode === "admin"
              ? { headers: { Authorization: `Bearer ${tokenPlaceholder}` } }
              : {}),
          },
        ],
      },
      null,
      2,
    ),
    chatgpt: `URL: ${endpointUrl}\nAuth: ${connectMode === "admin" ? `Bearer ${tokenPlaceholder}` : "None (public storefront)"}`,
    stdioJson: JSON.stringify(
      {
        mcpServers: {
          "rappi-sports-hub-local": {
            command: "npx",
            args: [
              "tsx",
              "--require",
              "./scripts/server-only-register.cjs",
              "scripts/mcp-stdio.ts",
              ...(connectMode === "admin" ? ["--admin"] : []),
            ],
            cwd: "/path/to/rappi-webapp",
          },
        },
      },
      null,
      2,
    ),
    inspector: `npx @modelcontextprotocol/inspector ${endpointUrl}`,
  };

  const tabs: Array<{ id: TabId; label: string; icon: typeof Wrench; badge?: string }> = [
    { id: "tools", label: "Tools", icon: Wrench, badge: `${enabledCount}/${data.tools.length}` },
    { id: "connect", label: "Connect", icon: Plug },
    { id: "playground", label: "Playground & Apps", icon: Sparkles },
    { id: "auth", label: "Auth", icon: KeyRound },
    { id: "logs", label: "Live logs", icon: Activity, badge: String(data.logs.length) },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-[#e8f6df] px-3 py-1 text-xs font-semibold text-[#1f5a0b]">
            <span className="h-2 w-2 rounded-full bg-[#3a8c18]" />
            Streamable HTTP + stdio · MCP {data.protocolVersions[0]}
          </div>
          <h1 className="mt-2.5 text-[31px] font-semibold leading-[1.1] tracking-[-0.035em] text-black lg:text-[42px]">
            MCP Server
          </h1>
          <p className="mt-1.5 max-w-2xl text-[15px] text-[#727772]">
            Plug RAPPI Sports Hub into Claude, Gemini CLI, Grok (xAI), ChatGPT, and Cursor from one endpoint.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-full bg-white px-3.5 py-2 shadow-[0_0_0_1px_rgba(14,20,14,0.06)]">
            <span className="font-mono text-xs text-[#3a3e3a]">{endpointUrl}</span>
            <CopyButton value={endpointUrl} label="Copy URL" />
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-black px-4 text-xs font-semibold text-white transition-colors hover:bg-black/85"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </header>

      {notice ? (
        <div className="rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm text-[#242824]">
          {notice}
        </div>
      ) : null}

      {/* Top stats */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className={`${CARD} p-5`}>
          <p className="text-xs font-medium text-[#727772]">Active tools</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-black">{enabledCount}</p>
          <p className="mt-1 text-xs text-[#727772]">
            {publicEnabledCount} shop · {userEnabledCount} account · {adminEnabledCount} admin
          </p>
        </div>
        <div className={`${CARD} p-5`}>
          <p className="text-xs font-medium text-[#727772]">Resources & Apps</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-black">
            {data.resources.length + data.resourceTemplates.length}
          </p>
          <p className="mt-1 text-xs text-[#727772]">
            3 interactive ui:// widgets · {data.prompts.length} prompts
          </p>
        </div>
        <div className={`${CARD} p-5`}>
          <p className="text-xs font-medium text-[#727772]">Admin auth</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-semibold text-black">
            {data.policy.adminTokenConfigured ? (
              <>
                <ShieldCheck className="h-6 w-6 text-[#3a8c18]" /> Configured
              </>
            ) : (
              <>
                <ShieldAlert className="h-6 w-6 text-[#c97c00]" /> Token unset
              </>
            )}
          </p>
          <p className="mt-1 text-xs text-[#727772]">
            {data.policy.allowAdminWrites ? "Admin writes ON" : "Admin writes guarded"}
          </p>
        </div>
        <div className={`${CARD} p-5`}>
          <p className="text-xs font-medium text-[#727772]">Recent calls</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-black">{data.stats.total}</p>
          <p className="mt-1 text-xs text-[#727772]">
            {data.stats.successRate}% ok · {data.stats.avgMs} ms avg
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
                active
                  ? "bg-black text-white shadow-sm"
                  : "bg-white text-[#3a3e3a] shadow-[0_0_0_1px_rgba(14,20,14,0.06)] hover:bg-[#f7f8f5]"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
              {t.badge ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-[#f1f2ef] text-[#5c615b]"
                  }`}
                >
                  {t.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* TAB 1: TOOLS */}
      {tab === "tools" ? (
        <div className="flex flex-col gap-5">
          <section className={`${CARD} p-5 sm:p-6`}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-black">Server guardrails</h2>
                <p className="text-sm text-[#727772]">
                  Runtime toggles apply immediately to this server instance. For permanent deploys set the matching env vars.
                </p>
              </div>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void patchPolicy("reset", { reset: true }, "Reset policy overrides to environment defaults.")}
                className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-[#f7f8f5] px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-[#eceeea] disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset defaults
              </button>
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#f7f8f5] p-4">
                <div>
                  <p className="text-sm font-semibold text-black">Public storefront tier</p>
                  <p className="text-xs text-[#727772]">Allow unauthenticated catalogue & quote tools</p>
                </div>
                <Toggle
                  checked={data.policy.publicEnabled}
                  disabled={busyKey !== null}
                  label="Toggle public storefront MCP access"
                  onChange={(next) => void patchPolicy("public", { publicEnabled: next })}
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#f7f8f5] p-4">
                <div>
                  <p className="text-sm font-semibold text-black">Allow admin writes</p>
                  <p className="text-xs text-[#727772]">Insert, update, Odoo sync & Odoo write calls</p>
                </div>
                <Toggle
                  checked={data.policy.allowAdminWrites}
                  disabled={busyKey !== null}
                  label="Toggle admin write operations"
                  onChange={(next) => void patchPolicy("writes", { allowAdminWrites: next })}
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#f7f8f5] p-4">
                <div>
                  <p className="text-sm font-semibold text-black">Allow destructive deletes</p>
                  <p className="text-xs text-[#727772]">Permanent DB deletes & Odoo unlink/cancel</p>
                </div>
                <Toggle
                  checked={data.policy.allowDestructive}
                  disabled={busyKey !== null}
                  label="Toggle destructive operations"
                  onChange={(next) => void patchPolicy("destructive", { allowDestructive: next })}
                />
              </div>
            </div>
          </section>

          <section className={`${CARD} p-5 sm:p-6`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-black">Exposed tools ({visibleTools.length})</h2>
              <div className="flex gap-1.5 rounded-full bg-[#f1f2ef] p-1">
                {(["all", "public", "user", "admin"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setTierFilter(f)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition-colors ${
                      tierFilter === f ? "bg-white text-black shadow-xs" : "text-[#5c615b] hover:text-black"
                    }`}
                  >
                    {f === "all" ? "All" : f === "public" ? "Storefront" : f === "user" ? "Account (OAuth)" : "Admin (Token)"}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2.5">
              {visibleTools.map((tool) => (
                <div
                  key={tool.name}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.06] bg-[#fafbf9] px-4 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="font-mono text-sm font-semibold text-black">{tool.name}</code>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          tool.scope === "public"
                            ? "bg-[#e8f6df] text-[#1f5a0b]"
                            : tool.scope === "user"
                              ? "bg-[#e7f4ff] text-[#0c568c]"
                              : "bg-[#e6efff] text-[#1d4fb4]"
                        }`}
                      >
                        {tool.scope === "public" ? "Storefront" : tool.scope === "user" ? "Account (OAuth)" : "Admin (Token)"}
                      </span>
                      {tool.risk === "write" ? (
                        <span className="rounded-full bg-[#fff1d6] px-2 py-0.5 text-[11px] font-semibold text-[#8a5a00]">
                          needs approval
                        </span>
                      ) : null}
                      {tool.risk === "destructive" ? (
                        <span className="rounded-full bg-[#fdebed] px-2 py-0.5 text-[11px] font-semibold text-[#b3202f]">
                          destructive
                        </span>
                      ) : null}
                      {tool.hasUi ? (
                        <span className="rounded-full bg-[#efe8ff] px-2 py-0.5 text-[11px] font-semibold text-[#5b21b6]">
                          MCP App UI
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#5c615b]">{tool.description}</p>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setPlayMode("tool");
                        handleSelectTool(tool.name);
                        setTab("playground");
                      }}
                      className="rounded-full border border-black/10 bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-[#f1f2ef]"
                    >
                      Test
                    </button>
                    <Toggle
                      checked={tool.enabled}
                      disabled={busyKey !== null}
                      label={`Toggle ${tool.name}`}
                      onChange={(next) =>
                        void patchPolicy(`tool:${tool.name}`, { toolToggle: { name: tool.name, enabled: next } })
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 2: CONNECT */}
      {tab === "connect" ? (
        <div className="flex flex-col gap-5">
          <div className={`${CARD} flex flex-wrap items-center justify-between gap-4 p-5`}>
            <div>
              <h2 className="text-lg font-semibold text-black">Connection mode</h2>
              <p className="text-xs text-[#727772]">
                Switch between public storefront snippets and authenticated admin + Odoo snippets.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex gap-1 rounded-full bg-[#f1f2ef] p-1">
                <button
                  type="button"
                  onClick={() => setConnectMode("public")}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    connectMode === "public" ? "bg-white text-black shadow-xs" : "text-[#5c615b]"
                  }`}
                >
                  Public storefront
                </button>
                <button
                  type="button"
                  onClick={() => setConnectMode("admin")}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    connectMode === "admin" ? "bg-white text-black shadow-xs" : "text-[#5c615b]"
                  }`}
                >
                  Admin + Odoo (Bearer)
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-[#5c615b]">
                <input
                  type="checkbox"
                  checked={useLocalUrl}
                  onChange={(e) => setUseLocalUrl(e.target.checked)}
                />
                Use local URL ({data.localOrigin})
              </label>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Claude */}
            <article className={`${CARD} p-5`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-black">Claude (Web, Desktop & Code)</h3>
                  <p className="text-xs text-[#727772]">
                    Supports interactive MCP App cards (`ui://`). In Claude web: Settings → Connectors → Add custom connector.
                  </p>
                </div>
                <CopyButton value={connectSnippets.claudeCli} label="Copy CLI" />
              </div>
              <pre className="mt-3 overflow-x-auto rounded-2xl bg-[#141714] p-3.5 font-mono text-xs text-[#e8f6df]">
                {connectSnippets.claudeCli}
              </pre>
              <div className="mt-3 flex items-center justify-between">
                <span className="text-xs font-medium text-[#727772]">JSON config (Claude Desktop / Cursor)</span>
                <CopyButton value={connectSnippets.claudeJson} label="Copy JSON" />
              </div>
              <pre className="mt-1.5 overflow-x-auto rounded-2xl bg-[#f7f8f5] p-3 font-mono text-xs text-[#1f241f]">
                {connectSnippets.claudeJson}
              </pre>
            </article>

            {/* Gemini CLI */}
            <article className={`${CARD} p-5`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-black">Gemini CLI</h3>
                  <p className="text-xs text-[#727772]">
                    Important: Gemini CLI uses <code className="font-mono">httpUrl</code> for Streamable HTTP (not <code className="font-mono">url</code>, which is legacy SSE).
                  </p>
                </div>
                <CopyButton value={connectSnippets.geminiJson} label="Copy JSON" />
              </div>
              <pre className="mt-3 overflow-x-auto rounded-2xl bg-[#141714] p-3.5 font-mono text-xs text-[#e8f6df]">
                {connectSnippets.geminiCli}
              </pre>
              <p className="mt-3 text-xs font-medium text-[#727772]">~/.gemini/settings.json</p>
              <pre className="mt-1.5 overflow-x-auto rounded-2xl bg-[#f7f8f5] p-3 font-mono text-xs text-[#1f241f]">
                {connectSnippets.geminiJson}
              </pre>
            </article>

            {/* Grok xAI */}
            <article className={`${CARD} p-5`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-black">Grok (xAI Responses API)</h3>
                  <p className="text-xs text-[#727772]">
                    Pass RAPPI as a remote MCP tool via <code className="font-mono">server_url</code>. Text & structured tool output.
                  </p>
                </div>
                <CopyButton value={connectSnippets.grokApi} label="Copy JSON" />
              </div>
              <pre className="mt-3 overflow-x-auto rounded-2xl bg-[#f7f8f5] p-3.5 font-mono text-xs text-[#1f241f]">
                {connectSnippets.grokApi}
              </pre>
            </article>

            {/* ChatGPT + Inspector */}
            <article className={`${CARD} flex flex-col justify-between gap-4 p-5`}>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-black">ChatGPT (Connectors / Apps)</h3>
                    <p className="text-xs text-[#727772]">
                      Settings → Apps / Connectors → Create connector (Developer mode). Supports <code className="font-mono">ui://</code> widgets.
                    </p>
                  </div>
                  <CopyButton value={endpointUrl} label="Copy URL" />
                </div>
                <pre className="mt-3 overflow-x-auto rounded-2xl bg-[#f7f8f5] p-3 font-mono text-xs text-[#1f241f]">
                  {connectSnippets.chatgpt}
                </pre>
              </div>

              <div className="border-t border-black/[0.06] pt-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Terminal className="h-4 w-4 text-[#3a8c18]" />
                    <h4 className="text-sm font-semibold text-black">Test in MCP Inspector</h4>
                  </div>
                  <CopyButton value={connectSnippets.inspector} label="Copy" />
                </div>
                <pre className="mt-2 overflow-x-auto rounded-2xl bg-[#141714] p-3 font-mono text-xs text-[#e8f6df]">
                  {connectSnippets.inspector}
                </pre>
              </div>
            </article>

            {/* Local stdio */}
            <article className={`${CARD} p-5 lg:col-span-2`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-black">Local stdio transport (zero-network desktop setup)</h3>
                  <p className="text-xs text-[#727772]">
                    Runs the exact same MCP server locally over stdin/stdout with <code className="font-mono">npm run mcp:stdio</code>.
                  </p>
                </div>
                <CopyButton value={connectSnippets.stdioJson} label="Copy JSON" />
              </div>
              <pre className="mt-3 overflow-x-auto rounded-2xl bg-[#f7f8f5] p-3.5 font-mono text-xs text-[#1f241f]">
                {connectSnippets.stdioJson}
              </pre>
            </article>
          </div>
        </div>
      ) : null}

      {/* TAB 3: PLAYGROUND & MCP APPS */}
      {tab === "playground" ? (
        <div className="grid gap-5 xl:grid-cols-12">
          <section className={`${CARD} flex flex-col gap-4 p-5 xl:col-span-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-black">Live JSON-RPC runner</h2>
              <div className="flex gap-1 rounded-full bg-[#f1f2ef] p-1">
                {(["public", "user", "admin"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setPlayScope(s)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${
                      playScope === s ? "bg-white text-black shadow-xs" : "text-[#5c615b]"
                    }`}
                  >
                    {s === "user" ? "account" : s}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1 rounded-2xl bg-[#f1f2ef] p-1">
              {(
                [
                  ["tool", "Tool"],
                  ["resource", "Resource"],
                  ["prompt", "Prompt"],
                  ["protocol", "RPC"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPlayMode(id)}
                  className={`rounded-xl py-1.5 text-xs font-semibold ${
                    playMode === id ? "bg-white text-black shadow-xs" : "text-[#5c615b]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {playMode === "tool" ? (
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#3a3e3a]">
                Tool
                <select
                  value={selectedTool}
                  onChange={(e) => handleSelectTool(e.target.value)}
                  className="h-10 rounded-xl border border-black/10 bg-[#fafbf9] px-3 text-sm font-medium text-black"
                >
                  {data.tools.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name} ({t.scope}{t.hasUi ? " · UI" : ""})
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {playMode === "resource" ? (
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#3a3e3a]">
                Resource URI
                <select
                  value={selectedResource}
                  onChange={(e) => setSelectedResource(e.target.value)}
                  className="h-10 rounded-xl border border-black/10 bg-[#fafbf9] px-3 font-mono text-xs text-black"
                >
                  {data.resources.map((r) => (
                    <option key={r.uri} value={r.uri}>
                      {r.uri} ({r.mimeType})
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {playMode === "prompt" ? (
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#3a3e3a]">
                Prompt template
                <select
                  value={selectedPrompt}
                  onChange={(e) => {
                    setSelectedPrompt(e.target.value);
                    const p = data.prompts.find((item) => item.name === e.target.value);
                    const sample = Object.fromEntries((p?.arguments ?? []).map((a) => [a.name, ""]));
                    setArgsJson(JSON.stringify(sample, null, 2));
                  }}
                  className="h-10 rounded-xl border border-black/10 bg-[#fafbf9] px-3 text-sm font-medium text-black"
                >
                  {data.prompts.map((p) => (
                    <option key={p.name} value={p.name}>
                      /{p.name} — {p.title ?? p.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {playMode === "protocol" ? (
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#3a3e3a]">
                Protocol method
                <select
                  value={protocolMethod}
                  onChange={(e) => setProtocolMethod(e.target.value)}
                  className="h-10 rounded-xl border border-black/10 bg-[#fafbf9] px-3 font-mono text-xs text-black"
                >
                  <option value="initialize">initialize</option>
                  <option value="ping">ping</option>
                  <option value="tools/list">tools/list</option>
                  <option value="resources/list">resources/list</option>
                  <option value="resources/templates/list">resources/templates/list</option>
                  <option value="prompts/list">prompts/list</option>
                </select>
              </label>
            ) : null}

            {playMode === "tool" || playMode === "prompt" ? (
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#3a3e3a]">
                Arguments (JSON)
                <textarea
                  value={argsJson}
                  onChange={(e) => setArgsJson(e.target.value)}
                  rows={8}
                  spellCheck={false}
                  className="rounded-2xl border border-black/10 bg-[#141714] p-3.5 font-mono text-xs text-[#e8f6df]"
                />
              </label>
            ) : null}

            <button
              type="button"
              disabled={playRunning}
              onClick={() => void runPlayground()}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#7ae03a] px-5 text-sm font-semibold text-[#0c1609] transition-colors hover:brightness-95 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {playRunning ? "Running…" : "Run JSON-RPC call"}
            </button>
          </section>

          <section className="flex flex-col gap-5 xl:col-span-7">
            {/* Live MCP App iframe */}
            {playOutput?.appHtml ? (
              <div className={`${CARD} overflow-hidden p-5`}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-black">MCP App chat widget preview (`ui://`)</h3>
                    <p className="text-xs text-[#727772]">
                      Rendered in a sandboxed iframe via real SEP-1865 <code className="font-mono">postMessage</code> (same as Claude & ChatGPT).
                    </p>
                  </div>
                  <span className="rounded-full bg-[#efe8ff] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#5b21b6]">
                    text/html;profile=mcp-app
                  </span>
                </div>
                <iframe
                  ref={iframeRef}
                  title="MCP App Preview"
                  sandbox="allow-scripts"
                  srcDoc={playOutput.appHtml}
                  onLoad={pushResultToIframe}
                  className="h-[360px] w-full rounded-2xl border border-black/10 bg-[#f6f7f4]"
                />
                {widgetEvents.length > 0 ? (
                  <div className="mt-3 rounded-xl bg-[#f7f8f5] p-3 font-mono text-xs text-[#3a3e3a]">
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#727772]">
                      Widget → Host bridge events
                    </p>
                    {widgetEvents.map((ev, i) => (
                      <div key={i}>{ev}</div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Raw JSON-RPC output */}
            <div className={`${CARD} p-5`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-black">
                  JSON-RPC response {playOutput ? <span className="ml-1 font-mono text-xs text-[#3a8c18]">{playOutput.durationMs}ms</span> : null}
                </h3>
                {playOutput ? <CopyButton value={JSON.stringify(playOutput.response, null, 2)} label="Copy JSON" /> : null}
              </div>
              {playOutput ? (
                <pre className="mt-3 max-h-[440px] overflow-auto rounded-2xl bg-[#141714] p-4 font-mono text-xs text-[#e8f6df]">
                  {JSON.stringify(playOutput.response, null, 2)}
                </pre>
              ) : (
                <p className="mt-3 rounded-2xl bg-[#f7f8f5] p-8 text-center text-sm text-[#727772]">
                  Pick a tool (try <code className="font-mono font-semibold text-black">search_products</code>) and click{" "}
                  <strong>Run JSON-RPC call</strong> to inspect the live response and MCP App widget.
                </p>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {/* TAB 4: AUTH */}
      {tab === "auth" ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className={`${CARD} p-6`}>
            <h2 className="text-lg font-semibold text-black">Bearer token for Admin + Odoo tier</h2>
            <p className="mt-1 text-sm text-[#727772]">
              Public storefront tools work with zero setup. To expose Supabase back-office and Odoo tools to your own Claude, Gemini, or Grok sessions, set{" "}
              <code className="font-mono text-black">MCP_ADMIN_TOKEN</code> on the server.
            </p>

            <div className="mt-4 rounded-2xl border border-[#1b8a42]/20 bg-[#f4fbf0] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-semibold text-[#145c2c]">OAuth 2.1 + PKCE (Shopper &amp; Account tier only)</span>
                  <p className="mt-0.5 text-xs text-[#3f5e44]">
                    Use <code className="font-mono text-black">{endpointBase.replace(/\/$/, "")}/mcp/oauth</code> in Claude or ChatGPT. Signed-in accounts can browse the shop and manage only their own cart, wishlist, and orders — admin tools are never granted over OAuth.
                  </p>
                </div>
                <CopyButton value={`${endpointBase.replace(/\/$/, "")}/mcp/oauth`} label="Copy OAuth URL" />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {(["claude", "chatgpt", "gemini", "grok"] as const).map((client) => (
                  <a
                    key={client}
                    href={`/oauth/authorize?preview=${client}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-full border border-[#1b8a42]/25 bg-white px-3 py-1 text-xs font-semibold capitalize text-[#145c2c] hover:bg-[#e8f6df]"
                  >
                    Preview {client === "chatgpt" ? "ChatGPT" : client} screen
                  </a>
                ))}
              </div>
            </div>

            <div className="mt-4 rounded-2xl bg-[#f7f8f5] p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-black">Server status</span>
                {data.policy.adminTokenConfigured ? (
                  <span className="rounded-full bg-[#e8f6df] px-2.5 py-0.5 text-xs font-semibold text-[#1f5a0b]">
                    MCP_ADMIN_TOKEN set
                  </span>
                ) : (
                  <span className="rounded-full bg-[#fff1d6] px-2.5 py-0.5 text-xs font-semibold text-[#8a5a00]">
                    Not configured (admin tools locked)
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs text-[#5c615b]">
                Token values are never exposed by the server and never written to logs. Minimum length is 16 characters; verified with constant-time{" "}
                <code className="font-mono">timingSafeEqual</code>.
              </p>
            </div>

            <div className="mt-4 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setGeneratedToken(generateLocalSecret())}
                className="inline-flex h-10 w-fit items-center gap-2 rounded-full bg-black px-4 text-xs font-semibold text-white hover:bg-black/85"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Generate fresh 48-hex token locally
              </button>

              {generatedToken ? (
                <div className="rounded-2xl border border-[#3a8c18]/30 bg-[#f4fbf0] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1f5a0b]">
                      Copy into .env.local, Vercel, and Cloudflare secrets:
                    </span>
                    <CopyButton value={`MCP_ADMIN_TOKEN=${generatedToken}`} label="Copy env line" />
                  </div>
                  <pre className="mt-2 overflow-x-auto font-mono text-xs text-black">
                    MCP_ADMIN_TOKEN={generatedToken}
                  </pre>
                  <p className="mt-2 text-[11px] text-[#5c615b]">
                    This token was generated in your browser only. It becomes active once saved in your server environment and restarted/redeployed.
                  </p>
                </div>
              ) : null}
            </div>
          </section>

          <section className={`${CARD} p-6`}>
            <h2 className="text-lg font-semibold text-black">Security architecture</h2>
            <ul className="mt-3 flex flex-col gap-2.5 text-sm text-[#3a3e3a]">
              <li className="rounded-2xl bg-[#f7f8f5] p-3.5">
                <strong>No cookie auth on /mcp:</strong> Prevents cross-site CSRF and DNS rebinding from hijacking an admin browser session.
              </li>
              <li className="rounded-2xl bg-[#f7f8f5] p-3.5">
                <strong>Two-tier capability isolation:</strong> Unauthenticated clients cannot even see admin tools in <code className="font-mono">tools/list</code>.
              </li>
              <li className="rounded-2xl bg-[#f7f8f5] p-3.5">
                <strong>Write & delete firewalls:</strong> Admin mutations (<code className="font-mono">insert</code>, <code className="font-mono">update</code>, Odoo writes) are blocked unless explicitly enabled; permanent deletes stay off by default.
              </li>
              <li className="rounded-2xl bg-[#f7f8f5] p-3.5">
                <strong>Supplier-field stripping & rate limits:</strong> Every product payload passes through <code className="font-mono">toClientProduct</code>; tracking & teamwear quote tools enforce Supabase rate limits.
              </li>
            </ul>
          </section>
        </div>
      ) : null}

      {/* TAB 5: LOGS */}
      {tab === "logs" ? (
        <section className={`${CARD} p-5 sm:p-6`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-black">Live call log</h2>
              <p className="text-xs text-[#727772]">
                Last {data.logs.length} requests on this server instance. Tokens, emails, and phone numbers are redacted automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 rounded-full bg-[#f7f8f5] px-3 py-1.5 text-xs font-medium text-[#3a3e3a]">
                <input
                  type="checkbox"
                  checked={autoRefreshLogs}
                  onChange={(e) => setAutoRefreshLogs(e.target.checked)}
                />
                Auto-refresh (4s)
              </label>
              <button
                type="button"
                disabled={busyKey !== null || data.logs.length === 0}
                onClick={() => void patchPolicy("clearLogs", { clearLogs: true }, "Cleared call log.")}
                className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-[#f7f8f5] px-3 py-1.5 text-xs font-semibold text-black hover:bg-[#eceeea] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>
          </div>

          {data.logs.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-[#f7f8f5] py-10 text-center text-sm text-[#727772]">
              No MCP requests recorded yet. Try running a call in the Playground tab or connect Claude / Gemini CLI.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="text-[11px] uppercase tracking-wider text-[#727772]">
                  <tr>
                    <th className="px-3 pb-2.5">Time</th>
                    <th className="px-3 pb-2.5">Client</th>
                    <th className="px-3 pb-2.5">Tier</th>
                    <th className="px-3 pb-2.5">Method / Target</th>
                    <th className="px-3 pb-2.5">Summary</th>
                    <th className="px-3 pb-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.logs.map((entry) => (
                    <tr key={entry.id} className="border-t border-black/[0.06] font-mono">
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#727772]">{formatTime(entry.at)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-sans font-medium text-black">{entry.client}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 font-sans text-[10px] font-semibold ${
                            entry.scope === "admin"
                              ? "bg-[#e6efff] text-[#1d4fb4]"
                              : entry.scope === "user"
                                ? "bg-[#e7f4ff] text-[#0c568c]"
                                : "bg-[#e8f6df] text-[#1f5a0b]"
                          }`}
                        >
                          {entry.scope}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-black">
                        {entry.target ? `${entry.method} → ${entry.target}` : entry.method}
                      </td>
                      <td className="max-w-[280px] truncate px-3 py-2.5 text-[#5c615b]">
                        {entry.error ? entry.error : entry.summary || "—"}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                        <span className={entry.ok ? "font-semibold text-[#1f5a0b]" : "font-semibold text-[#b3202f]"}>
                          {entry.ok ? `${entry.durationMs}ms` : `${entry.statusCode} err`}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
