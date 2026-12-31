import path from "node:path";
import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security-headers";

// Static browser protections, including CSP, are defined in lib/security-headers.ts.

/** CDN-only cache for query-driven listing pages: fresh 30 min, then served stale while refreshing (up to 24 h). */
const PAGE_CDN_CACHE = "max-age=1800, stale-while-revalidate=86400";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep build-only supplier dumps and static asset directories out of serverless function traces.
  outputFileTracingExcludes: {
    "/*": [
      "data/supplier/**/*",
      "data/catalog-bases/**/*",
      "public/listing-index.json",
      "public/joma-tiles/**/*",
      "public/products/**/*",
    ],
  },
  // Dev binds to 0.0.0.0; browsers hit 127.0.0.1 / localhost — allow HMR + assets.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // Cloudflare build only; Vercel is unchanged. Two server layers import the
  // catalogue and webpack would inline a full copy in each. Loading it with
  // require() keeps one copy, so the Worker stays under the 64 MiB limit.
  webpack(config, { isServer, nextRuntime }) {
    if (process.env.CF_WORKER_BUILD === "1" && isServer && nextRuntime === "nodejs") {
      const catalog = path.join(process.cwd(), "data", "products.json");
      config.externals = [
        ...(Array.isArray(config.externals) ? config.externals : [config.externals]),
        ({ request }: { request?: string }, callback: (err?: null, result?: string) => void) =>
          request === "@/data/products.json" ? callback(null, `commonjs ${catalog}`) : callback(),
      ];
    }
    return config;
  },
  images: {
    // All images are resized by wsrv (lib/site-image-loader.ts), not Vercel Image
    // Optimization, which counts every transformation against the plan quota.
    loader: "custom",
    loaderFile: "./lib/site-image-loader.ts",
    // Display optimized photos inline (Next 15+ default is attachment).
    contentDispositionType: "inline",
    // Cache optimized product thumbs for a day (remote Joma files are multi‑MB originals).
    minimumCacheTTL: 60 * 60 * 24,
    qualities: [70, 75, 80],
    localPatterns: [{ pathname: "/brand/**" }, { pathname: "/**" }],
    // wsrv.nl is the productImageLoader <img> src, not a next/image src.
    // Do not add it here: /_next/image would then fetch arbitrary URLs through that proxy.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "wzmzwerzbyudcvoiiege.supabase.co",
        pathname: "/storage/v1/object/public/product-images/**",
      },
      {
        protocol: "https",
        hostname: "www.joma-sport.com",
        pathname: "/on/demandware.static/**",
      },
      {
        protocol: "https",
        hostname: "v1.joma-sport.net",
        pathname: "/files/**",
      },
    ],
  },
  async redirects() {
    return [
      { source: "/account/profile", destination: "/account", permanent: true },
      { source: "/shop/teampro", destination: "/shop/teampro-2026", permanent: true },
      { source: "/category/teampro", destination: "/category/teampro-2026", permanent: true },
      { source: "/dpo-test", destination: "/product/DPO-TEST", permanent: false },
      { source: "/dpo-test/return", destination: "/checkout/return", permanent: false },
      { source: "/dpo-test/cancel", destination: "/checkout/cancel", permanent: false },
      { source: "/signup", destination: "/login?mode=signup", permanent: false },
      { source: "/register", destination: "/login?mode=signup", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders(),
      },
      // Keep URLs containing payment references, sign-in codes or coupons private.
      ...["/checkout/:path*", "/auth/:path*", "/c/:path*", "/opening/unsubscribe"].map((source) => ({
        source,
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      })),
      // OAuth authorize embeds Google Identity Services, which checks the origin Referer.
      // strict-origin-when-cross-origin sends only the origin (never path or query params).
      {
        source: "/oauth/:path*",
        headers: [
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      // These pages read ?group= / ?audience= / ?page= on the server, so Next renders
      // them on every visit (no ISR). Their HTML doesn't depend on the visitor
      // (no cookies), so let Vercel's CDN keep each URL for 10 minutes. The CDN
      // keys on the full URL, and Next's own Vary + _rsc param keep page HTML and
      // client-navigation (RSC) responses apart. Catalogue edits can take up to
      // ~10 minutes to show here; prices are always re-checked at checkout.
      ...["/shop/:path*", "/teamwear", "/promotions"].map((source) => ({
        source,
        headers: [{ key: "Vercel-CDN-Cache-Control", value: PAGE_CDN_CACHE }],
      })),
      {
        source: "/.well-known/apple-app-site-association",
        headers: [
          { key: "Content-Type", value: "application/json" },
          { key: "Cache-Control", value: "public, max-age=3600" },
        ],
      },
      {
        source: "/.well-known/assetlinks.json",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600" }],
      },
      {
        source: "/listing-index.json",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, stale-while-revalidate=86400",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
