/**
 * Minimal client for the Joma B2B portal (www.joma-sport.net).
 *
 * The portal talks to /ka/ws/ws_v3.php with multipart bodies whose fields are
 * JSON values (functionName, screenCode, params, ...), like its own ws_v3.js.
 * Needs JOMA_USER and JOMA_PASSWORD. JOMA_FINGERPRINT pins the device id the
 * portal remembers, so two-factor is not asked again on every run.
 */
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";

export const BASE = "https://www.joma-sport.net";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const REQUEST_TIMEOUT_MS = Number(process.env.JOMA_REQUEST_TIMEOUT_MS || 30000);

function curlRequest(url, options = {}) {
  const args = [
    "--silent",
    "--show-error",
    "--max-time",
    String(Math.ceil(REQUEST_TIMEOUT_MS / 1000)),
    "--dump-header",
    "-",
    "--request",
    options.method || "GET",
    "--http1.1",
    "--header",
    "Expect:",
    url,
  ];
  for (const [name, value] of Object.entries(options.headers || {})) {
    if (value) args.push("--header", `${name}: ${value}`);
  }
  if (options.body != null) args.push("--data-raw", options.body);
  const result = spawnSync("curl.exe", args, {
    encoding: "utf8",
    maxBuffer: 50 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`curl failed (${result.status}): ${result.stderr.trim()}`);
  const raw = result.stdout;
  const separator = raw.match(/\r?\n\r?\n/);
  const split = separator?.index ?? -1;
  if (split < 0) {
    throw new Error(
      `curl returned no HTTP headers (status ${result.status}, stdout ${raw.length}, stderr ${result.stderr.trim()}, prefix ${JSON.stringify(raw.slice(0, 80))})`,
    );
  }
  const headerText = raw.slice(0, split);
  const body = raw.slice(split + separator[0].length);
  const blocks = headerText.split(/\r?\n\r?\n/);
  const headerBlock = blocks.findLast((block) => /HTTP\/\d(?:\.\d)?\s+\d{3}/.test(block)) || headerText;
  const lines = headerBlock.split(/\r?\n/);
  const status = Number(headerBlock.match(/HTTP\/\d(?:\.\d)?\s+(\d{3})/)?.[1] || 0);
  const values = new Map();
  const cookies = [];
  for (const line of lines.slice(1)) {
    const i = line.indexOf(":");
    if (i < 0) continue;
    const name = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (name === "set-cookie") cookies.push(value);
    values.set(name, value);
  }
  return {
    status,
    headers: {
      get: (name) => values.get(String(name).toLowerCase()) || null,
      getSetCookie: () => cookies,
    },
    text: async () => body,
  };
}

async function fetchBounded(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export class JomaPortal {
  constructor() {
    this.cookies = new Map();
    this.screenCode = "";
    this.fingerprint =
      process.env.JOMA_FINGERPRINT ||
      crypto.createHash("md5").update(`rappi-sync:${process.env.JOMA_USER || ""}`).digest("hex");
  }

  cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  keepCookies(res) {
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(";");
      const i = pair.indexOf("=");
      if (i > 0) this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }

  async get(path) {
    let url = new URL(path, BASE).href;
    for (let hop = 0; hop < 5; hop++) {
      const res = curlRequest(url, {
        headers: { "User-Agent": UA, Cookie: this.cookieHeader() },
        redirect: "manual",
      });
      this.keepCookies(res);
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) {
        url = new URL(loc, url).href;
        continue;
      }
      const html = await res.text();
      const m = html.match(/ajaxScreenCode_v3\s*=\s*"([^"]*)"/);
      if (m) this.screenCode = m[1];
      return { url, status: res.status, html };
    }
    throw new Error(`Too many redirects for ${path}`);
  }

  /** Call a portal web-service function, like ajax_v3.Async(fn, ...params). */
  async call(functionName, ...params) {
    const fields = {
      functionName,
      filesToInclude: "",
      screenCode: this.screenCode,
      params: Object.fromEntries(params.map((p, i) => [String(i), p ?? null])),
      options: [],
      configPath: "../config",
    };
    const boundary = `---------------------------${crypto.randomBytes(12).toString("hex")}`;
    let body = "";
    for (const [k, v] of Object.entries(fields)) {
      body += `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${JSON.stringify(v)}\r\n`;
    }
    body += `--${boundary}--`;
    const res = await fetchBounded(`${BASE}/ka/ws/ws_v3.php`, {
      method: "POST",
      headers: {
        "User-Agent": UA,
        Cookie: this.cookieHeader(),
        "Content-Type": `multipart/form-data; charset=utf-8; boundary=${boundary}`,
        "X-MyFocus-Type": "ajax",
      },
      body,
    });
    this.keepCookies(res);
    const text = await res.text();
    return { status: res.status, headers: res.headers, text };
  }

  async login() {
    const user = process.env.JOMA_USER;
    const pass = process.env.JOMA_PASSWORD;
    if (!user || !pass) throw new Error("JOMA_USER and JOMA_PASSWORD are required");
    await this.get("/");
    const form = new URLSearchParams({
      AccessLogin: user,
      AccessPassword: pass,
      language_id: "en",
      access_mode_id: "0",
      fingerprint: this.fingerprint,
    }).toString();
    return this.call("wsLogin", form);
  }
}

export const decode = (s) =>
  String(s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const usd = (s) => {
  const n = Number(String(s ?? "").replace(/[^0-9.,]/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

const stockNum = (s) => {
  const t = decode(s);
  if (!t || t === "-") return 0;
  const n = Number(t.replace(/[^0-9]/g, ""));
  return Number.isFinite(n) ? Math.min(n, 500) : 0;
};

function cells(rowHtml) {
  return [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
}

/** Parse <li class="product"> blocks out of a wsCatalogCollection html chunk. */
export function parseProducts(html) {
  const parts = html.split(/<li class="product/).slice(1);
  const rows = [];
  for (const part of parts) {
    const ref = part.match(/data-ref="([^"]+)"/)?.[1];
    if (!ref) continue;
    const title = decode(part.match(/<span class="title">([\s\S]*?)<\/span>/)?.[1]);
    const image = part.match(/<img[^>]*src="([^"]+)"/)?.[1] || null;
    const listUsd = usd(part.match(/class="price-compare"[^>]*>([^<]*)/)?.[1]);
    const offerUsd = usd(part.match(/class="price-final"[^>]*>([^<]*)/)?.[1]);
    const sizeRow = part.match(/<tr class="row-size[^"]*">([\s\S]*?)<\/tr>/)?.[1] || "";
    const stockRow =
      part.match(/<tr class="row-stock\s+available[^"]*">([\s\S]*?)<\/tr>/)?.[1] || "";
    const sizeNames = cells(sizeRow).map(decode);
    const stocks = cells(stockRow).map(stockNum);
    const sizes = sizeNames.map((size, i) => ({ size, stock: stocks[i] ?? 0 }));
    rows.push({
      code: ref.trim(),
      title,
      image: image && !/no-image/i.test(image) ? image : null,
      listUsd,
      offerUsd: offerUsd ?? listUsd,
      sizes,
      qty: sizes.reduce((a, s) => a + s.stock, 0),
    });
  }
  return rows;
}
