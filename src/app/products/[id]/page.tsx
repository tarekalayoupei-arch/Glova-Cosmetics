import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { orderRequestsEnabled } from "@/lib/order-requests";
import { getProductById, getRelatedProducts } from "@/lib/products";
import { getProductSalesProof, getReviews, reviewSummaries as reviewSummariesOf, summarizeReviews } from "@/lib/operations";
import { productRef } from "@/lib/product-details";
import { getSettings } from "@/lib/settings";
import ProductHeader from "./ProductHeader";
import SiteFooter from "@/app/SiteFooter";
import ProductView from "./ProductView";

export const dynamic = "force-dynamic";

/** Public maintenance screen: branded, with the e-mail address only (no phone or WhatsApp). */
function MaintenanceScreen({ message }: { message: string }) {
  const parts = message.split("|").map((part) => part.trim()).filter(Boolean);
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf6f4] px-6 py-16 text-[#2e1520]">
      <section className="w-full max-w-xl rounded-3xl border border-[#e8d8d2] bg-white px-8 py-12 text-center shadow-[0_24px_60px_rgba(46,21,32,0.08)] sm:px-12">
        <h1 className="font-serif text-6xl italic leading-none text-[#2e1520] sm:text-7xl">Glova</h1>
        <p className="mt-3 text-[11px] font-medium uppercase tracking-[0.2em] text-[#9a5d52]">Glova Swiss General Trading L.L.C · Dubai, UAE</p>
        <div aria-hidden="true" className="mx-auto my-8 h-px w-16 bg-[#9a5d52]" />
        <div className="space-y-4">
          {parts.map((part) => {
            const arabic = /[\u0600-\u06FF]/.test(part);
            return <p key={part} dir={arabic ? "rtl" : "ltr"} lang={arabic ? "ar" : "en"} className="text-base leading-8 text-[#2e1520]/85">{part}</p>;
          })}
        </div>
        <a href="mailto:info@glova.ae" className="mt-10 inline-block rounded-full bg-[#2e1520] px-7 py-3 text-sm font-medium text-white transition hover:bg-[#9a5d52]">info@glova.ae</a>
      </section>
    </main>
  );
}

async function loadProduct(id: string) {
  const numericId = Number(id);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) return undefined;
  return getProductById(numericId);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if ((await getSettings()).maintenanceMode === true) return { title: "Glova — Back soon" };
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
  const settings = await getSettings();
  if (settings.maintenanceMode === true) return <MaintenanceScreen message={settings.maintenanceMessage ?? ""} />;
  const product = await loadProduct(id);
  if (!product) notFound();
  const related = await getRelatedProducts(product);
  // Verified-buyer reviews drive the stars on this page and the rich-result aggregate rating.
  const allReviews = await getReviews();
  const reviewSummaries = reviewSummariesOf(allReviews);
  const reviews = allReviews.filter((review) => review.productId === product.id);
  reviews.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  const reviewSummary = summarizeReviews(reviews);
  // 30-day unit sales across all products → "50+ bought in past month" and the Top-3 category rank.
  const salesProof = await getProductSalesProof(product.id, product.category);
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
    // Prices are stored in fils, so the value is converted to AED. The aggregate rating below is only
    // emitted when at least one verified buyer has actually reviewed this product.
    ...(reviewSummary.count > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: reviewSummary.average,
            reviewCount: reviewSummary.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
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
      <ProductHeader brandName={settings.brandName} logoUrl={settings.logoUrl} announcement={settings.announcement} orderingActive={orderingActive} arabicEnabled={settings.featureArabic !== "false"} showWholesaleNav={settings.featureWholesaleNav !== "false"} />
      <ProductView product={product} related={related} settings={settings} canOrder={orderingActive} reviews={reviews} reviewSummary={reviewSummary} reviewSummaries={reviewSummaries} salesProof={salesProof} />
      <SiteFooter s={settings} />
    </div>
  );
}
