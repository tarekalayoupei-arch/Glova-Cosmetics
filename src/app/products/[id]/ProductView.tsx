"use client";

import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";
import type { Product } from "@/lib/products";
import type { SiteSettings } from "@/lib/settings";
import type { Lang } from "@/lib/i18n";
import { availabilityText, categoryLabel, howToUse, keyIngredients, productRef, skinTypes } from "@/lib/product-details";
import { useLang } from "@/app/LanguageProvider";
import ProductActions from "./ProductActions";
import RelatedProducts from "./RelatedProducts";

type BiText = Record<Lang, string>;

const STUDIO_LABEL: BiText = { en: "Studio image", ar: "صورة المنتج" };
const LIFESTYLE_LABEL: BiText = { en: "Lifestyle image", ar: "صورة الاستخدام" };

function Gallery({ product, lang }: { product: Product; lang: Lang }) {
  const images = [
    { src: product.image, fit: "contain" as const, label: STUDIO_LABEL[lang] },
    ...(product.lifestyleImage ? [{ src: product.lifestyleImage, fit: "cover" as const, label: LIFESTYLE_LABEL[lang] }] : []),
  ];
  const [active, setActive] = useState(0);
  const current = images[active] ?? images[0];

  return (
    // self-start + sticky: the frame keeps its own height instead of stretching to the text column.
    <div className="self-start md:sticky md:top-28">
      {/* Square studio frame; the picture zooms slowly while the visitor hovers. */}
      <div className="group relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-3xl border border-[var(--line)]/70 bg-[#fbf6f4]">
        {product.badge && (
          <span className="absolute start-4 top-4 z-10 rounded-full bg-[var(--primary)] px-3 py-1 text-[10px] uppercase tracking-wider text-white">{product.badge}</span>
        )}
        <img
          key={current.src}
          src={current.src}
          alt={`${product.brand} ${product.name}`}
          fetchPriority="high"
          className={`${current.fit === "contain" ? "h-full w-full object-contain p-8 sm:p-10" : "h-full w-full object-cover"} transition duration-700 ease-out group-hover:scale-105`}
        />
      </div>
      {images.length > 1 && (
        <div className="mt-3 flex gap-3">
          {images.map((image, i) => (
            <button
              key={image.src}
              type="button"
              onClick={() => setActive(i)}
              aria-label={image.label}
              aria-current={i === active ? "true" : undefined}
              className={`h-20 w-20 overflow-hidden rounded-xl border bg-white transition ${i === active ? "border-[var(--primary)] ring-1 ring-[var(--primary)]" : "border-[var(--line)] opacity-75 hover:opacity-100"}`}
            >
              <img src={image.src} alt="" className={image.fit === "contain" ? "h-full w-full object-contain p-2" : "h-full w-full object-cover"} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Three thin-line promises, shown once below the buy buttons. */
const TRUST: { title: BiText; icon: ReactNode }[] = [
  {
    title: { en: "100% Authentic K-Beauty", ar: "منتجات كورية أصلية 100%" },
    icon: (
      <>
        <circle cx="12" cy="10" r="6.5" />
        <path d="m9.4 10 1.8 1.8 3.6-3.7M8.6 15.4 7.5 21l4.5-2.4L16.5 21l-1.1-5.6" />
      </>
    ),
  },
  {
    title: { en: "Fast UAE Delivery", ar: "توصيل سريع داخل الإمارات" },
    icon: (
      <>
        <rect x="3" y="7" width="10" height="9" rx="1" />
        <path d="M13 10h3.6l2.9 3v3H13z" />
        <circle cx="7" cy="17.5" r="1.5" />
        <circle cx="16.5" cy="17.5" r="1.5" />
      </>
    ),
  },
  {
    title: { en: "Cash on Delivery & Card", ar: "الدفع عند الاستلام أو بالبطاقة" },
    icon: (
      <>
        <rect x="3" y="6" width="18" height="12" rx="2" />
        <path d="M3 10h18M7 15h4" />
      </>
    ),
  },
];

function TrustStrip({ lang }: { lang: Lang }) {
  return (
    <ul className="mt-6 grid grid-cols-3 gap-2 border-y border-[var(--line)] py-4">
      {TRUST.map((item) => (
        <li key={item.title.en} className="flex flex-col items-center gap-2 px-1 text-center">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" className="text-[#9a5d52]" aria-hidden="true">
            {item.icon}
          </svg>
          <span className="text-[11px] leading-4 text-[var(--dark)]/80">{item.title[lang]}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ProductView({
  product,
  related,
  settings,
  canOrder,
}: {
  product: Product;
  related: Product[];
  settings: SiteSettings;
  canOrder: boolean;
}) {
  const { t, lang } = useLang();
  /** Same rule as the homepage: the env flag or the dashboard switch turns ordering on. */
  const orderingActive = canOrder || settings.enableOrdering === "true";
  const availability = availabilityText(product);
  const availabilityLabel = t(availability.key).replace("{n}", String(availability.count ?? ""));
  const ingredients = keyIngredients(product);
  const inStock = product.stock !== 0;

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-6 md:py-12">
      <nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap gap-2 text-[11px] text-[var(--primary)]">
        <Link href="/" className="hover:underline">{t("product.home")}</Link>
        <span aria-hidden="true">/</span>
        <Link href="/#catalog" className="hover:underline">{t("product.products")}</Link>
        <span aria-hidden="true">/</span>
        <span>{product.brand}</span>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-[var(--dark)]">{product.name}</span>
      </nav>

      <section className="grid items-start gap-8 md:grid-cols-2 lg:gap-14">
        <Gallery product={product} lang={lang} />

        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.25em] text-[var(--primary)]">{product.brand}</p>
          {/* Product names stay in their original Latin form, as on the packaging. */}
          <h1 className="mt-2 font-serif text-4xl italic leading-tight sm:text-5xl" dir="auto">{product.name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="text-[var(--primary)]" aria-label={t("product.rated").replace("{n}", product.rating.toFixed(1))}>
              {"★".repeat(Math.round(product.rating))}
              <span className="ms-2 text-[var(--dark)]">{product.rating.toFixed(1)}</span>
            </span>
            <span className="text-xs text-[var(--dark)]/60">
              {t("product.ref")}: <span dir="ltr">{productRef(product.id)}</span>
            </span>
          </div>

          {/* Price sits right under the title and rating as soon as ordering is on. */}
          {orderingActive && (
            <p className="mt-4 text-2xl font-semibold tabular-nums text-[#2e1520] sm:text-3xl">
              <span className="sr-only">{t("product.price")}: </span>
              <span dir="ltr">
                {settings.currency}
                {(product.price / 100).toFixed(2)}
              </span>
            </p>
          )}

          {/* One compact strip replaces the four-row table: size, category, availability. */}
          <ul className="mt-4 flex flex-wrap gap-2 text-[11px] text-[var(--dark)]/80">
            {product.size && (
              <li className="rounded-full border border-[var(--line)] bg-white px-3 py-1">
                <span dir="auto">{product.size}</span>
              </li>
            )}
            <li className="rounded-full border border-[var(--line)] bg-white px-3 py-1">{categoryLabel(product.category)[lang]}</li>
            <li className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${inStock ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${inStock ? "bg-emerald-600" : "bg-rose-500"}`} aria-hidden="true" />
              {availabilityLabel}
            </li>
          </ul>

          <p className="mt-5 text-sm font-light leading-7" dir="auto">{product.description}</p>

          <div className="mt-6">
            <ProductActions
              product={product}
              canOrder={orderingActive}
              currency={settings.currency}
              whatsapp={settings.whatsapp || settings.contactPhone}
              amazonUrl={settings.amazonUrl}
              carrefourUrl={settings.carrefourUrl}
            />
          </div>

          <TrustStrip lang={lang} />

          <div>
            <AccordionItem title={t("acc.howTo")} defaultOpen>
              <p>{howToUse(product)[lang]}</p>
            </AccordionItem>
            <AccordionItem title={t("acc.skin")}>
              <p>{skinTypes(product)[lang]}</p>
            </AccordionItem>
            <AccordionItem title={t("acc.ingredients")}>
              {ingredients.length > 0 && (
                <ul className="mb-3 space-y-2.5">
                  {ingredients.map((item) => (
                    <li key={item.name.en}>
                      <span className="font-medium">{item.name[lang]}</span>
                      <span className="text-[var(--dark)]/75"> — {item.benefit[lang]}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-[var(--dark)]/60">{t("acc.note")}</p>
            </AccordionItem>
          </div>
        </div>
      </section>

      <RelatedProducts items={related} currency={settings.currency} canOrder={orderingActive} />
    </main>
  );
}

function AccordionItem({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="group border-b border-[var(--line)]" open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-medium [&::-webkit-details-marker]:hidden">
        {title}
        <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-base leading-none text-[var(--primary)] transition group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="pb-5 text-sm font-light leading-7">{children}</div>
    </details>
  );
}
