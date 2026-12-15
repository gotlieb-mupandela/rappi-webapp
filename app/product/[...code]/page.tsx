import type { Metadata } from "next";
import { productHeading } from "@/lib/copy";
import { withVat } from "@/lib/vat";
import { formatPrice } from "@/lib/format";
import { isDeliberatelyHidden, isZeroStockVisible } from "@/lib/visibility";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ProductCard } from "@/components/product-card";
import { ProductDetail } from "@/components/product-detail";
import { ProductMoreHeading } from "@/components/product-more-heading";
import { getProduct, productsByCategory } from "@/lib/products";
import { offlineCatalog } from "@/lib/offline-catalog";
import { getCatalogLive, withCheckoutPrice } from "@/lib/supabase/catalog";
import { withFullResProductImages } from "@/lib/media";
import { buildListing, toClientProduct } from "@/lib/listing-core";
import { withCatalogSizes } from "@/lib/sizes";
import { decodeProductCode } from "@/lib/utils";
import { CATEGORIES } from "@/lib/catalog";

// Rebuilt weekly at most; catalogue changes refresh pages straight away via the "catalog" tag.
export const dynamic = "force-static";
export const revalidate = 604800;

export function generateStaticParams() {
  // Bound build time to one page per category. Long-tail products use ISR.
  const codes = new Set<string>();
  for (const { slug } of CATEGORIES) {
    const { products } = buildListing(offlineCatalog, {}, { categorySlug: slug });
    for (const product of products) {
      if (!isDeliberatelyHidden(product)) codes.add(product.code);
    }
  }
  return Array.from(codes, (code) => ({ code: code.split("/") }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string[] }>;
}): Promise<Metadata> {
  const { code } = await params;
  const product = getProduct(decodeProductCode(code), offlineCatalog);
  if (!product) return { title: "Product" };
  const name = productHeading(product);
  const price = formatPrice(withVat(product.price, 15));
  return {
    title: name,
    description: `${name}, ${price} including VAT. Delivery anywhere in Namibia or free pickup at RAPPI Sports Hub.`,
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ code: string[] }>;
}) {
  const { code } = await params;
  const sku = decodeProductCode(code);
  // Products added straight to the database are not in the bundled file yet;
  // fall back to the live catalog (cached ~1 hour) so their pages resolve.
  const baked = getProduct(sku, offlineCatalog);
  const found = baked ?? getProduct(sku, await getCatalogLive());
  if (!found || (found.available === false && !isZeroStockVisible(found))) notFound();
  const priced = await withCheckoutPrice(found);
  const product = toClientProduct(withFullResProductImages(withCatalogSizes(priced, { live: !baked })));
  const related = productsByCategory(product.category, offlineCatalog)
    .filter((p) => p.code !== product.code)
    .slice(0, 4)
    .map((p) => toClientProduct(p));

  return (
    <div className="page-shell py-8">
      <Breadcrumbs
        items={[
          { href: "/", key: "common.home" },
          { href: `/category/${product.category}`, hub: product.category },
          { href: `/shop/${product.category}`, key: "common.products" },
          { label: productHeading(product) },
        ]}
      />
      <div className="mt-8">
        <ProductDetail product={product} />
      </div>
      {related.length ? (
        <section className="mt-16 border-t border-[var(--border)] pt-12">
          <ProductMoreHeading hubSlug={product.category} />
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.code} product={p} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
