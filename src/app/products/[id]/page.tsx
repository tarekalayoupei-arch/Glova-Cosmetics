import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { orderRequestsEnabled } from "@/lib/order-requests";
import { getProductById, getRelatedProducts } from "@/lib/products";
import { productRef } from "@/lib/product-details";
import { getSettings } from "@/lib/settings";
import ProductHeader from "./ProductHeader";
import SiteFooter from "@/app/SiteFooter";
import ProductView from "./ProductView";

export const dynamic = "force-dynamic";

async function loadProduct(id: string) {
  const numericId = Number(id);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) return undefined;
  return getProductById(numericId);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const product = await loadProduct(id);
  if (!product) return { title: "Product not found" };
  const title = `${product.brand} ${product.name}`;
  return {
    title,
    description: product.description,
    openGraph: { title: `${title} — Glova Cosmetics`, description: product.description, images: [product.image], type: "website" },
    twitter: { card: "summary_large_image", title: `${title} — Glova Cosmetics`, description: product.description, images: [product.image] },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await loadProduct(id);
  if (!product) notFound();
  const [settings, related] = await Promise.all([getSettings(), getRelatedProducts(product)]);
  const vars = {
    "--primary": settings.primaryColor,
    "--dark": settings.darkColor,
    "--bg": settings.bgColor,
    "--card": settings.cardColor,
    "--line": settings.borderColor,
  } as CSSProperties;
  /** Same rule as the homepage: the env flag or the dashboard switch turns ordering on. */
  const orderingActive = orderRequestsEnabled() || settings.enableOrdering === "true";
  // The delivery rate given to Google follows the fee set in the admin; AED 20 when it is not set.
  const configuredFee = Number(String(settings.shippingFee ?? "").replace(/,/g, ""));
  const shippingFee = Number.isFinite(configuredFee) && configuredFee >= 0 ? String(configuredFee) : "20";
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${product.brand} ${product.name}`,
    sku: productRef(product.id),
    description: product.description,
    image: product.image,
    brand: { "@type": "Brand", name: product.brand },
    category: product.category,
    // Google requires an offer for Product rich results. It mirrors the price and availability shown on the page.
    // Prices are stored in fils, so the value is converted to AED; no reviews are invented.
    offers: {
      "@type": "Offer",
      priceCurrency: "AED",
      price: (product.price / 100).toFixed(2),
      availability: product.stock === 0 ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
      url: "https://glova.ae/products/" + product.id,
      // Delivery and return terms for Google Shopping. Keep these in line with the store policy text.
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingRate: { "@type": "MonetaryAmount", value: shippingFee, currency: "AED" },
        shippingDestination: { "@type": "DefinedRegion", addressCountry: "AE" },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          handlingTime: { "@type": "QuantitativeValue", minValue: 0, maxValue: 1, unitCode: "DAY" },
          transitTime: { "@type": "QuantitativeValue", minValue: 1, maxValue: 2, unitCode: "DAY" },
        },
      },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "AE",
        returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: 14,
        returnMethod: "https://schema.org/ReturnByMail",
        returnFees: "https://schema.org/FreeReturn",
      },
    },
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--dark)]" style={vars}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <ProductHeader brandName={settings.brandName} logoUrl={settings.logoUrl} announcement={settings.announcement} orderingActive={orderingActive} arabicEnabled={settings.featureArabic !== "false"} />
      <ProductView product={product} related={related} settings={settings} canOrder={orderingActive} />
      <SiteFooter s={settings} />
    </div>
  );
}
