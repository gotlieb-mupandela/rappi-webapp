import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";
import queueCache from "@opennextjs/cloudflare/overrides/queue/queue-cache";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";

/**
 * Cloudflare Workers build (OpenNext). Vercel ignores this file.
 * The account is on Workers Paid, which has no daily caps (usage past the
 * monthly allowance is billed, never blocked).
 * - Saved pages and unstable_cache data live in Workers KV, fronted by the
 *   per-location Cache API so most page views make no KV read at all.
 * - revalidateTag("catalog") is tracked in D1.
 * - Background page refreshes go through a Durable Object queue; queueCache
 *   drops duplicate refreshes of the same page.
 */
const cloudflareConfig = defineCloudflareConfig({
  incrementalCache: withRegionalCache(kvIncrementalCache, { mode: "long-lived" }),
  tagCache: d1NextTagCache,
  queue: queueCache(doQueue),
});

const config = {
  ...cloudflareConfig,
  // `npm run build` uses webpack (see package.json): Turbopack inlines the
  // data/*.json catalogue into every route chunk, which takes the Worker far
  // past Cloudflare's script size limit.
  // Images come from the Worker itself until rappisportshub.com points here.
  buildCommand:
    "CF_WORKER_BUILD=1 NEXT_PUBLIC_IMAGE_ORIGIN=https://rappi-store.gotliebinvestment-077.workers.dev npm run build",
};

export default config;
