"use client";

import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";
import type { Product } from "@/lib/products";
import type { SiteSettings } from "@/lib/settings";
import { availabilityText, categoryLabel, howToUse, keyIngredients, productRef, skinTypes } from "@/lib/product-details";
import { useLang } from "@/app/LanguageProvider";
import ProductActions from "./ProductActions";

function Gallery({ product, viewLabel }: { product: Product; viewLabel: string }) {
  const images = [
    { src: product.image, fit: "contain" as const },
    ...(product.lifestyleImage ? [{ src: product.lifestyleImage, fit: "cover" as const }] : []),
  ];
  const [active, setActive] = useState(0);
  const current = images[active] ?? images[0];

  return (
    // self-start + sticky: the frame keeps its own height instead of stretching to the text column.
    <div className="self-start md:sticky md:top-28">
      <div className="relative flex h-[340px] w-full items-center justify-center overflow-hidden rounded-3xl border border-[var(--line)]/70 bg-white sm:h-[420px] lg:h-[480px]">
        {product.badge && (
          <span className="absolute start-4 top-4 z-10 rounded-full bg-[var(--primary)] px-3 py-1 text-[10px] uppercase tracking-wider text-white">{product.badge}</span>
        )}
        <img
          key={current.src}
          src={current.src}
          alt={`${product.brand} ${product.name}`}
          fetchPriority="high"
          className={current.fit === "contain" ? "h-full w-full object-contain p-8 sm:p-10" : "h-full w-full object-cover"}
        />
      </div>
      {images.length > 1 && (
        <div className="mt-3 flex gap-3">
          {images.map((image, i) => (
            <button
              key={image.src}
              type="button"
              onClick={() => setActive(i)}
              aria-label={`${viewLabel} ${i + 1}`}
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
  const availability = availabilityText(product);
  const availabilityLabel = t(availability.key).replace("{n}", String(availability.count ?? ""));
  const ingredients = keyIngredients(product);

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
        <Gallery product={product} viewLabel={t("product.view")} />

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

          <dl className="mt-6 space-y-3 border-y border-[var(--line)] py-5 text-sm">
            {product.size && (
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--primary)]">{t("product.size")}</dt>
                <dd dir="auto">{product.size}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--primary)]">{t("product.category")}</dt>
              <dd>{categoryLabel(product.category)[lang]}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--primary)]">{t("product.availability")}</dt>
              <dd>{availabilityLabel}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-[var(--primary)]">{t("product.source")}</dt>
              <dd className="text-end">{t("product.sourceValue")}</dd>
            </div>
          </dl>

          <p className="mt-6 text-sm font-light leading-7" dir="auto">{product.description}</p>

          <div className="mt-7">
            <ProductActions
              product={product}
              canOrder={canOrder}
              currency={settings.currency}
              whatsapp={settings.whatsapp || settings.contactPhone}
              amazonUrl={settings.amazonUrl}
              carrefourUrl={settings.carrefourUrl}
            />
          </div>

          <div className="mt-8 border-t border-[var(--line)]">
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

      {related.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-6 border-b border-[var(--line)] pb-4 font-serif text-4xl italic text-[var(--primary)]">{t("product.related")}</h2>
          <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">
            {related.map((item) => (
              <Link key={item.id} href={`/products/${item.id}`} className="group">
                <div className="mb-3 flex aspect-[4/5] items-center justify-center overflow-hidden rounded-2xl border border-[var(--line)]/50 bg-white p-5">
                  <img src={item.image} alt={`${item.brand} ${item.name}`} loading="lazy" className="max-h-full max-w-full object-contain transition group-hover:scale-105" />
                </div>
                <p className="text-[10px] uppercase tracking-widest text-[var(--primary)]">{item.brand}</p>
                <h3 className="mt-1 text-xs font-medium leading-5 group-hover:text-[var(--primary)]">{item.name}</h3>
                {item.size && <p className="mt-1 text-[11px] text-[var(--primary)]">{item.size}</p>}
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
