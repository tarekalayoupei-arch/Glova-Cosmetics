import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { orderRequestsEnabled } from "@/lib/order-requests";
import { getProductById, getRelatedProducts, type Product } from "@/lib/products";
import { getSettings } from "@/lib/settings";
import ProductActions from "./ProductActions";
import EnquiryForm from "./EnquiryForm";

export const dynamic = "force-dynamic";

async function loadProduct(id: string) {
  const numericId = Number(id);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) return undefined;
  return getProductById(numericId);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const product = await loadProduct(id);
  if (!product) return { title: "Product not found | Glova Cosmetics" };
  const title = `${product.brand} ${product.name} | Glova Cosmetics`;
  return {
    title,
    description: product.description,
    openGraph: { title, description: product.description, images: [product.image], type: "website" },
    twitter: { card: "summary_large_image", title, description: product.description, images: [product.image] },
  };
}

function availability(product: Product) {
  if (product.stock === 0) return "Out of stock";
  if (product.stock !== null) return `In stock · ${product.stock} available`;
  return "Available on request";
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await loadProduct(id);
  if (!product) notFound();
  const [settings, related] = await Promise.all([getSettings(), getRelatedProducts(product)]);
  const canOrder = orderRequestsEnabled();
  const vars = { "--primary": settings.primaryColor, "--dark": settings.darkColor, "--bg": settings.bgColor, "--card": settings.cardColor, "--line": settings.borderColor } as CSSProperties;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: `${product.brand} ${product.name}`,
    description: product.description,
    image: product.image,
    brand: { "@type": "Brand", name: product.brand },
    category: product.category,
    aggregateRating: { "@type": "AggregateRating", ratingValue: product.rating, reviewCount: 1 },
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--dark)]" style={vars}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="border-b border-[var(--line)]/70 bg-[var(--bg)]/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3 sm:px-6">
          <Link href="/" aria-label={`${settings.brandName} home`}>
            {settings.logoUrl ? <img src={settings.logoUrl} alt={settings.brandName} width={146} height={68} className="h-14 w-auto object-contain" /> : <span className="font-serif text-2xl italic text-[var(--primary)]">{settings.brandName}</span>}
          </Link>
          <nav className="flex gap-5 text-xs"><Link href="/#shop" className="hover:text-[var(--primary)]">Products</Link><Link href="/#brands" className="hover:text-[var(--primary)]">Brands</Link><Link href="/#contact" className="hover:text-[var(--primary)]">Contact</Link></nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-6 md:py-12">
        <nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap gap-2 text-[11px] text-[var(--primary)]">
          <Link href="/" className="hover:underline">Home</Link><span aria-hidden="true">/</span>
          <Link href="/#shop" className="hover:underline">Products</Link><span aria-hidden="true">/</span>
          <span>{product.brand}</span><span aria-hidden="true">/</span>
          <span aria-current="page" className="text-[var(--dark)]">{product.name}</span>
        </nav>

        <section className="grid gap-8 md:grid-cols-2 lg:gap-12">
          <div className="relative rounded-3xl border border-[var(--line)]/70 bg-white p-6 sm:p-10">
            {product.badge && <span className="absolute left-5 top-5 z-10 rounded-full bg-[var(--primary)] px-3 py-1 text-[10px] uppercase tracking-wider text-white">{product.badge}</span>}
            {product.lifestyleImage && (
              <div className="mb-5 overflow-hidden rounded-2xl">
                <img src={product.lifestyleImage} alt={`Woman using ${product.brand} ${product.name}`} className="aspect-[4/5] w-full object-cover" fetchPriority="high" />
              </div>
            )}
            <div className="flex aspect-[4/5] items-center justify-center"><img src={product.image} alt={`${product.brand} ${product.name}`} className="max-h-full max-w-full object-contain" loading={product.lifestyleImage ? "lazy" : "eager"} /></div>
          </div>
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.25em] text-[var(--primary)]">{product.brand}</p>
            <h1 className="mt-2 font-serif text-4xl italic leading-tight sm:text-5xl">{product.name}</h1>
            <p className="mt-3 text-sm text-[var(--primary)]" aria-label={`Rated ${product.rating} out of 5`}>{"★".repeat(Math.round(product.rating))}<span className="ml-2 text-[var(--dark)]">{product.rating.toFixed(1)}</span></p>
            <dl className="mt-6 space-y-3 border-y border-[var(--line)] py-5 text-sm">
              {product.size && <div className="flex justify-between gap-4"><dt className="text-[var(--primary)]">Size</dt><dd>{product.size}</dd></div>}
              <div className="flex justify-between gap-4"><dt className="text-[var(--primary)]">Category</dt><dd>{product.category}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-[var(--primary)]">Availability</dt><dd>{availability(product)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-[var(--primary)]">Source</dt><dd>Authentic Korean beauty · Dubai stock</dd></div>
            </dl>
            <p className="mt-6 text-sm font-light leading-7">{product.description}</p>
            <div className="mt-7"><ProductActions product={product} canOrder={canOrder} currency={settings.currency} /></div>
            <div id="enquiry" className="mt-8 scroll-mt-28"><EnquiryForm product={product} /></div>
          </div>
        </section>

        {related.length > 0 && (
          <section className="mt-16">
            <h2 className="mb-6 border-b border-[var(--line)] pb-4 font-serif text-4xl italic text-[var(--primary)]">You may also like</h2>
            <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">
              {related.map((item) => (
                <Link key={item.id} href={`/products/${item.id}`} className="group">
                  <div className="mb-3 flex aspect-[4/5] items-center justify-center overflow-hidden rounded-2xl border border-[var(--line)]/50 bg-white p-5"><img src={item.image} alt={`${item.brand} ${item.name}`} loading="lazy" className="max-h-full max-w-full object-contain transition group-hover:scale-105" /></div>
                  <p className="text-[10px] uppercase tracking-widest text-[var(--primary)]">{item.brand}</p>
                  <h3 className="mt-1 text-xs font-medium leading-5 group-hover:text-[var(--primary)]">{item.name}</h3>
                  {item.size && <p className="mt-1 text-[11px] text-[var(--primary)]">{item.size}</p>}
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="bg-[var(--dark)] px-5 py-10 text-center text-white">
        <p className="font-serif text-2xl italic">{settings.brandName}</p>
        <p className="mt-3 text-[11px] text-white/70">{[settings.contactEmail, settings.contactPhone, settings.contactAddress].filter(Boolean).join(" · ")}</p>
        <p className="mt-4 text-[10px] text-white/60">{settings.footerText}</p>
      </footer>
    </div>
  );
}
