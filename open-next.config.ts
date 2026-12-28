import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

/**
 * Cloudflare Workers build (OpenNext). Vercel ignores this file.
 *
 * Temporary-site setup: prebuilt pages ship as static assets, so a deploy makes
 * no Workers KV writes (each one used ~400 of the free plan's daily allowance,
 * which made deploys fail). Pages refresh only on the next deploy.
 *
 * Before this serves the real store, go back to the KV incremental cache, D1 tag
 * cache and Durable Object queue (see git history; the bindings are still in
 * wrangler.jsonc) so prices and stock refresh by themselves.
 */
const cloudflareConfig = defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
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
