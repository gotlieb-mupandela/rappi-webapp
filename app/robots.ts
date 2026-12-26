import type { MetadataRoute } from "next";
import { metaSiteUrl } from "@/lib/meta/site";

/**
 * Filter, sort and search links are rendered on demand for every combination,
 * which costs server time each time a crawler follows one. Product, category and
 * shop pages (including pagination and type tabs) stay crawlable.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/mcp",
        "/oauth/",
        "/admin/",
        "/checkout/",
        "/account/",
        "/search",
        "/verify/",
        "/c/",
        "/*?*size=",
        "/*?*max=",
        "/*?*q=",
        "/*?*view=",
        "/*?*age=",
        "/*?*gender=",
        // Keep canonical folders and tabs discoverable without crawling every
        // audience, sort and page-size variation of the same product list.
        "/shop/*?*audience=",
        "/shop/*?*sort=",
        "/shop/*?*pageSize=",
        "/shop/*?*group=*&sub=",
        "/shop/*?*sub=*&group=",
      ],
    },
    sitemap: `${metaSiteUrl()}/sitemap.xml`,
  };
}
