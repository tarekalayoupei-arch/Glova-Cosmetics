import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { orderRequestsEnabled } from "@/lib/order-requests";
import { getProductById, getRelatedProducts } from "@/lib/products";
import { getSettings } from "@/lib/settings";
import ProductDetail from "./ProductDetail";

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
    description: product.descriptionAr || product.description,
    openGraph: { title, description: product.description, images: [product.image], type: "website" },
    twitter: { card: "summary_large_image", title, description: product.description, images: [product.image] },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await loadProduct(id);
  if (!product) notFound();
  const [settings, related] = await Promise.all([getSettings(), getRelatedProducts(product)]);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${product.brand} ${product.name}`,
    description: product.descriptionAr || product.description,
    image: product.image,
    brand: { "@type": "Brand", name: product.brand },
    category: product.category,
    aggregateRating: { "@type": "AggregateRating", ratingValue: product.rating, reviewCount: 1 },
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <ProductDetail product={product} settings={settings} related={related} canOrder={orderRequestsEnabled()} />
    </>
  );
}
