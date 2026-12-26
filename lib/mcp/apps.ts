import { PRODUCT_IMAGE_REMOTE_HOSTS } from "@/lib/content-security-policy";
import { CANONICAL_SITE_ORIGIN } from "@/lib/meta/site";
import type { McpResourceDescriptor } from "./types";

export const MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";

export const MCP_APP_URIS = {
  productResults: "ui://rappi/product-results",
  productDetail: "ui://rappi/product-detail",
  quoteSummary: "ui://rappi/quote-summary",
} as const;

const APP_RESOURCE_DOMAINS = [
  CANONICAL_SITE_ORIGIN,
  ...PRODUCT_IMAGE_REMOTE_HOSTS.map((host) => `https://${host}`),
];

export const MCP_APP_META = {
  ui: {
    prefersBorder: true,
    csp: {
      connectDomains: [] as string[],
      resourceDomains: APP_RESOURCE_DOMAINS,
    },
  },
};

export const MCP_APP_RESOURCES: McpResourceDescriptor[] = [
  {
    uri: MCP_APP_URIS.productResults,
    name: "product-results-widget",
    title: "RAPPI Product Results Card",
    description:
      "Interactive MCP App (SEP-1865) product carousel and grid rendered inside Claude and ChatGPT for search_products results.",
    mimeType: MCP_APP_MIME_TYPE,
    _meta: MCP_APP_META,
  },
  {
    uri: MCP_APP_URIS.productDetail,
    name: "product-detail-widget",
    title: "RAPPI Product Detail Card",
    description:
      "Interactive MCP App (SEP-1865) SKU sheet with per-size availability, pricing, and quick quote button.",
    mimeType: MCP_APP_MIME_TYPE,
    _meta: MCP_APP_META,
  },
  {
    uri: MCP_APP_URIS.quoteSummary,
    name: "quote-summary-widget",
    title: "RAPPI Checkout & Layby Quote Card",
    description:
      "Interactive MCP App (SEP-1865) quote breakdown showing line items, VAT, shipping, discounts, and 20% layby plan.",
    mimeType: MCP_APP_MIME_TYPE,
    _meta: MCP_APP_META,
  },
];

const SHARED_STYLES = `
  :root {
    --bg: #f6f7f4;
    --card: #ffffff;
    --ink: #0f140e;
    --muted: #666c65;
    --border: rgba(15, 20, 14, 0.09);
    --lime: #7ae03a;
    --lime-ink: #0c1609;
    --ok-bg: #e8f6df;
    --ok-ink: #1f5a0b;
    --warn-bg: #fff1d6;
    --warn-ink: #8a5a00;
    --bad-bg: #fdebed;
    --bad-ink: #b3202f;
    --radius: 16px;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #111411;
      --card: #191d19;
      --ink: #f3f5f2;
      --muted: #9da49c;
      --border: rgba(255, 255, 255, 0.11);
      --ok-bg: rgba(122, 224, 58, 0.16);
      --ok-ink: #9bf066;
      --warn-bg: rgba(232, 163, 23, 0.18);
      --warn-ink: #f5c35b;
      --bad-bg: rgba(226, 59, 74, 0.2);
      --bad-ink: #ff8c96;
    }
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--bg);
    color: var(--ink);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 13.5px;
    line-height: 1.45;
  }
  .wrap { padding: 12px; }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 10px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-weight: 700;
    font-size: 13px;
    letter-spacing: -0.01em;
  }
  .dot {
    width: 9px;
    height: 9px;
    border-radius: 999px;
    background: var(--lime);
    box-shadow: 0 0 0 3px rgba(122, 224, 58, 0.24);
  }
  .meta { color: var(--muted); font-size: 12px; }
  .empty {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 20px;
    text-align: center;
    color: var(--muted);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    gap: 10px;
  }
  .card {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .thumb {
    width: 100%;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    background: rgba(127, 127, 127, 0.08);
    display: block;
  }
  .thumb-fallback {
    width: 100%;
    aspect-ratio: 4 / 3;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(127, 127, 127, 0.08);
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
  }
  .body { padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 6px; flex: 1; }
  .code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: var(--muted); }
  .name { font-weight: 600; font-size: 13.5px; line-height: 1.3; }
  .price-row { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; margin-top: auto; padding-top: 4px; }
  .price { font-weight: 700; font-size: 15px; font-variant-numeric: tabular-nums; }
  .pill {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
  }
  .pill.ok { background: var(--ok-bg); color: var(--ok-ink); }
  .pill.warn { background: var(--warn-bg); color: var(--warn-ink); }
  .pill.bad { background: var(--bad-bg); color: var(--bad-ink); }
  .sizes { display: flex; flex-wrap: wrap; gap: 4px; }
  .size {
    font-size: 11px;
    padding: 2px 7px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--bg);
    font-variant-numeric: tabular-nums;
  }
  .actions { display: flex; gap: 6px; margin-top: 6px; }
  button.btn {
    appearance: none;
    border: 1px solid var(--border);
    border-radius: 9px;
    padding: 6px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    background: var(--bg);
    color: var(--ink);
    flex: 1;
  }
  button.btn.primary {
    background: var(--lime);
    color: var(--lime-ink);
    border-color: transparent;
  }
  button.btn:hover { filter: brightness(0.96); }
  .detail {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 14px;
    display: grid;
    grid-template-columns: 140px minmax(0, 1fr);
    gap: 14px;
  }
  @media (max-width: 480px) {
    .detail { grid-template-columns: minmax(0, 1fr); }
  }
  .detail img {
    width: 100%;
    aspect-ratio: 1 / 1;
    object-fit: cover;
    border-radius: 12px;
    background: rgba(127, 127, 127, 0.08);
  }
  .receipt {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 14px;
  }
  .line {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 6px 0;
    border-bottom: 1px dashed var(--border);
  }
  .line:last-child { border-bottom: 0; }
  .total-line {
    font-size: 16px;
    font-weight: 700;
    padding-top: 10px;
    margin-top: 4px;
    border-top: 1px solid var(--border);
    border-bottom: 0;
  }
  .layby {
    margin-top: 10px;
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--ok-bg);
    color: var(--ok-ink);
    font-size: 12.5px;
  }
`;

const BRIDGE_SCRIPT = `
  let rpcId = 1;
  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  function fmtNad(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return "N$0";
    return "N$" + num.toLocaleString("en-NA", { minimumFractionDigits: num % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }
  function postRpc(method, params, expectReply) {
    if (!window.parent || window.parent === window) return;
    const msg = expectReply
      ? { jsonrpc: "2.0", id: rpcId++, method, params: params || {} }
      : { jsonrpc: "2.0", method, params: params || {} };
    window.parent.postMessage(msg, "*");
  }
  function notifyHeight() {
    const h = Math.ceil(document.documentElement.scrollHeight);
    postRpc("ui/notifications/size-changed", { height: Math.max(120, Math.min(h, 960)) }, false);
  }
  function openExternal(url) {
    if (!url) return;
    postRpc("ui/open-link", { url }, true);
  }
  function askModel(text) {
    if (!text) return;
    postRpc("ui/message", { role: "user", content: { type: "text", text } }, true);
  }
  function extractPayload(params) {
    if (!params || typeof params !== "object") return null;
    if (params.structuredContent && typeof params.structuredContent === "object") {
      return params.structuredContent;
    }
    if (Array.isArray(params.content)) {
      const textItem = params.content.find((c) => c && c.type === "text" && typeof c.text === "string");
      if (textItem) {
        try { return JSON.parse(textItem.text); } catch {}
      }
    }
    return params;
  }
  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return;
    if (msg.method === "ui/notifications/tool-result" || msg.method === "ui/notifications/tool-input") {
      const payload = extractPayload(msg.params);
      if (payload && typeof window.__render === "function") {
        window.__render(payload);
        requestAnimationFrame(notifyHeight);
      }
    }
  });
  window.addEventListener("load", () => {
    postRpc("ui/initialize", {
      appInfo: { name: "rappi-sports-hub-mcp-app", version: "1.0.0" },
      appCapabilities: {},
      protocolVersion: "2026-01-26"
    }, true);
    postRpc("ui/notifications/initialized", {}, false);
    requestAnimationFrame(notifyHeight);
  });
`;

function wrapHtml(title: string, body: string, script: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${title}</title>
<style>${SHARED_STYLES}</style>
</head>
<body>
<div class="wrap">${body}</div>
<script>
${BRIDGE_SCRIPT}
${script}
</script>
</body>
</html>`;
}

function productResultsHtml(): string {
  return wrapHtml(
    "RAPPI Product Results",
    `<div class="head">
      <span class="brand"><span class="dot"></span>RAPPI Sports Hub</span>
      <span class="meta" id="summary">Waiting for search results…</span>
    </div>
    <div id="root"><div class="empty">Run <code>search_products</code> to preview products here.</div></div>`,
    `window.__render = function(data) {
      const root = document.getElementById("root");
      const summary = document.getElementById("summary");
      const items = Array.isArray(data.products) ? data.products : [];
      const total = typeof data.total === "number" ? data.total : items.length;
      const q = data.query ? ' for "' + data.query + '"' : "";
      summary.textContent = total + " item" + (total === 1 ? "" : "s") + q;
      if (!items.length) {
        root.innerHTML = '<div class="empty">No matching products found.</div>';
        return;
      }
      root.innerHTML = '<div class="grid">' + items.slice(0, 12).map((p) => {
        const sizes = Array.isArray(p.availableSizes) ? p.availableSizes.slice(0, 6) : [];
        const img = p.image
          ? '<img class="thumb" src="' + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy" />'
          : '<div class="thumb-fallback">' + esc(p.code) + '</div>';
        const stockPill = p.inStock
          ? '<span class="pill ok">In stock</span>'
          : '<span class="pill bad">Sold out</span>';
        return '<article class="card">' +
          img +
          '<div class="body">' +
            '<div class="code">' + esc(p.code) + (p.category ? ' · ' + esc(p.category) : '') + '</div>' +
            '<div class="name">' + esc(p.name) + '</div>' +
            (sizes.length ? '<div class="sizes">' + sizes.map((s) => '<span class="size">' + esc(s) + '</span>').join('') + '</div>' : '') +
            '<div class="price-row"><span class="price">' + fmtNad(p.priceNad) + '</span>' + stockPill + '</div>' +
            '<div class="actions">' +
              '<button type="button" class="btn primary" data-ask="' + esc('Show full details and stock for ' + p.code) + '">Details</button>' +
              (p.url ? '<button type="button" class="btn" data-url="' + esc(p.url) + '">Open</button>' : '') +
            '</div>' +
          '</div>' +
        '</article>';
      }).join("") + '</div>';
      root.querySelectorAll("[data-url]").forEach((btn) => {
        btn.addEventListener("click", () => openExternal(btn.getAttribute("data-url")));
      });
      root.querySelectorAll("[data-ask]").forEach((btn) => {
        btn.addEventListener("click", () => askModel(btn.getAttribute("data-ask")));
      });
    };`,
  );
}

function productDetailHtml(): string {
  return wrapHtml(
    "RAPPI Product Detail",
    `<div class="head">
      <span class="brand"><span class="dot"></span>RAPPI Sports Hub</span>
      <span class="meta" id="summary">Product details</span>
    </div>
    <div id="root"><div class="empty">Run <code>get_product</code> to inspect a SKU.</div></div>`,
    `window.__render = function(data) {
      const root = document.getElementById("root");
      const summary = document.getElementById("summary");
      const p = data.product || data;
      if (!p || !p.code) {
        root.innerHTML = '<div class="empty">Product not found.</div>';
        return;
      }
      summary.textContent = p.code + (p.category ? " · " + p.category : "");
      const sizes = Array.isArray(p.sizes) ? p.sizes : [];
      const sizeHtml = sizes.length
        ? '<div class="sizes">' + sizes.map((s) => {
            const cls = s.stock > 0 ? "size" : "size";
            const label = s.stock > 0 ? esc(s.size) + " (" + Number(s.stock) + ")" : esc(s.size) + " (0)";
            return '<span class="' + cls + '" style="' + (s.stock > 0 ? '' : 'opacity:0.45;text-decoration:line-through') + '">' + label + '</span>';
          }).join("") + '</div>'
        : '<div class="meta">One size</div>';
      const firstInStock = sizes.find((s) => s.stock > 0);
      root.innerHTML = '<div class="detail">' +
        (p.image ? '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '" />' : '<div class="thumb-fallback">' + esc(p.code) + '</div>') +
        '<div style="display:flex;flex-direction:column;gap:8px">' +
          '<div class="code">' + esc(p.code) + (p.gender ? ' · ' + esc(p.gender) : '') + '</div>' +
          '<div style="font-size:17px;font-weight:700;line-height:1.25">' + esc(p.name) + '</div>' +
          '<div style="display:flex;align-items:center;gap:8px">' +
            '<span style="font-size:20px;font-weight:700">' + fmtNad(p.priceNad) + '</span>' +
            '<span class="pill ' + (p.inStock ? 'ok' : 'bad') + '">' + (p.inStock ? p.totalStock + ' in stock' : 'Sold out') + '</span>' +
          '</div>' +
          (p.description ? '<div class="meta">' + esc(p.description) + '</div>' : '') +
          '<div><div class="meta" style="margin-bottom:4px">Sizes</div>' + sizeHtml + '</div>' +
          '<div class="actions">' +
            (firstInStock ? '<button type="button" class="btn primary" id="quoteBtn">Quote size ' + esc(firstInStock.size) + '</button>' : '') +
            (p.url ? '<button type="button" class="btn" id="openBtn">Open in shop</button>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
      const quoteBtn = document.getElementById("quoteBtn");
      if (quoteBtn && firstInStock) {
        quoteBtn.addEventListener("click", () => askModel("Get a checkout quote for 1x " + p.code + " size " + firstInStock.size + " with standard shipping in Namibia"));
      }
      const openBtn = document.getElementById("openBtn");
      if (openBtn && p.url) {
        openBtn.addEventListener("click", () => openExternal(p.url));
      }
    };`,
  );
}

function quoteSummaryHtml(): string {
  return wrapHtml(
    "RAPPI Checkout Quote",
    `<div class="head">
      <span class="brand"><span class="dot"></span>RAPPI Checkout Quote</span>
      <span class="meta" id="summary">Quote summary</span>
    </div>
    <div id="root"><div class="empty">Run <code>get_checkout_quote</code> to calculate totals.</div></div>`,
    `window.__render = function(data) {
      const root = document.getElementById("root");
      const summary = document.getElementById("summary");
      const items = Array.isArray(data.items) ? data.items : [];
      if (!items.length) {
        root.innerHTML = '<div class="empty">No items in quote.</div>';
        return;
      }
      summary.textContent = (data.shippingMethod || "shipping") + " · " + (data.country || "Namibia");
      const rows = items.map((it) =>
        '<div class="line"><span><strong>' + esc(it.code) + '</strong> · Size ' + esc(it.size) + ' × ' + Number(it.qty) + '</span><span>' + fmtNad(it.lineTotal) + '</span></div>'
      ).join("");
      const discountRow = data.discount && data.discount.amount > 0
        ? '<div class="line"><span>Discount (' + esc(data.discount.code) + ' ' + Number(data.discount.rate) + '%)</span><span>-' + fmtNad(data.discount.amount) + '</span></div>'
        : '';
      const laybyHtml = data.layby && data.layby.eligible
        ? '<div class="layby"><strong>Layby eligible:</strong> ' + fmtNad(data.layby.deposit) + ' today (20%), then ' + fmtNad(data.layby.monthly) + '/month for 3 months (total ' + fmtNad(data.layby.total) + ').</div>'
        : '';
      root.innerHTML = '<div class="receipt">' +
        rows +
        '<div class="line"><span class="meta">Subtotal</span><span>' + fmtNad(data.subtotal) + '</span></div>' +
        discountRow +
        '<div class="line"><span class="meta">Shipping</span><span>' + fmtNad(data.shipping) + '</span></div>' +
        '<div class="line"><span class="meta">VAT (' + Math.round(Number(data.vat?.rate || 0) * 100) + '%)</span><span>' + fmtNad(data.vat?.amount || 0) + '</span></div>' +
        '<div class="line total-line"><span>Total (' + esc(data.currency || "NAD") + ')</span><span>' + fmtNad(data.total) + '</span></div>' +
        laybyHtml +
      '</div>';
    };`,
  );
}

export function readMcpAppResource(uri: string): { uri: string; mimeType: string; text: string; _meta: typeof MCP_APP_META } | null {
  switch (uri) {
    case MCP_APP_URIS.productResults:
      return { uri, mimeType: MCP_APP_MIME_TYPE, text: productResultsHtml(), _meta: MCP_APP_META };
    case MCP_APP_URIS.productDetail:
      return { uri, mimeType: MCP_APP_MIME_TYPE, text: productDetailHtml(), _meta: MCP_APP_META };
    case MCP_APP_URIS.quoteSummary:
      return { uri, mimeType: MCP_APP_MIME_TYPE, text: quoteSummaryHtml(), _meta: MCP_APP_META };
    default:
      return null;
  }
}
