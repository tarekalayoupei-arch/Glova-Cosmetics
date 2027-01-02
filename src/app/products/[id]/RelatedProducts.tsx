"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Product } from "@/lib/products";
import { useLang } from "@/app/LanguageProvider";
import { BAG_EVENT } from "./ProductHeader";
import { productDescription, productName, productSize } from "@/lib/product-translations";

type Cart = Record<number, number>;

function readCart(): Cart {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem("glova_cart") || "{}");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      const cart: Cart = {};
      for (const [key, qty] of Object.entries(saved)) {
        const id = Number(key);
        if (Number.isInteger(id) && typeof qty === "number" && qty > 0) cart[id] = Math.min(99, qty);
      }
      return cart;
    }
  } catch {
    /* Storage may be unavailable. */
  }
  return {};
}

/** "You may also like" cards in the upgraded catalogue style, with a working Add to Bag. */
/** Live verified-buyer rating for a card, falling back to the catalogue rating when nobody has reviewed it. */
function liveRating(p: Product, summaries: Record<number, { count: number; average: number; distribution: number[] }>) {
  const stat = summaries[p.id];
  return stat && stat.count > 0 ? { value: stat.average, count: stat.count } : { value: p.rating, count: 0 };
}

export default function RelatedProducts({ items, currency, canOrder, showRatings = true, reviewSummaries = {} }: { items: Product[]; currency: string; canOrder: boolean; showRatings?: boolean; /** Live verified-buyer ratings keyed by product id. */ reviewSummaries?: Record<number, { count: number; average: number; distribution: number[] }> }) {
  const { t, lang } = useLang();
  const [addedId, setAddedId] = useState<number | null>(null);
  const addedTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(addedTimer.current), []);

  if (items.length === 0) return null;

  /** The bag is shared with the homepage through "glova_cart" in the browser storage. */
  function addToBag(product: Product) {
    if (product.stock === 0) return;
    try {
      const cart = readCart();
      const limit = product.stock === null ? 99 : Math.min(99, product.stock);
      cart[product.id] = Math.min(limit, (cart[product.id] || 0) + 1);
      localStorage.setItem("glova_cart", JSON.stringify(cart));
    } catch {
      return; // Storage is unavailable: keep the button in its normal state.
    }
    window.dispatchEvent(new Event(BAG_EVENT));
    window.clearTimeout(addedTimer.current);
    setAddedId(product.id);
    addedTimer.current = window.setTimeout(() => setAddedId(null), 1600);
  }

  return (
    <section className="mt-16" aria-labelledby="related-title">
      <h2 id="related-title" className="mb-6 border-b border-[var(--line)] pb-4 font-serif text-4xl italic text-[var(--primary)]">
        {t("product.related")}
      </h2>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {items.map((p) => (
          <article key={p.id} className="group relative flex h-full min-w-0 flex-col rounded-2xl border border-[#dfc1b5]/60 bg-white p-3.5 shadow-xs transition hover:shadow-md">
            <Link
              href={`/products/${p.id}`}
              aria-label={t("catalog.viewProduct").replace("{name}", `${p.brand} ${productName(p, lang)}`)}
              className="relative mb-3 flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-[#fbf6f4] p-3 sm:p-4"
            >
              <img src={p.image} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain transition duration-500 group-hover:scale-105" />
            </Link>
            <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-[var(--primary)]">{p.brand || p.category}</p>
            <h3 className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-5">
              <Link href={`/products/${p.id}`} className="hover:text-[var(--primary)]">{productName(p, lang)}</Link>
            </h3>
            <p className="mt-1.5 line-clamp-2 min-h-[2rem] text-xs font-light leading-4 text-[#2e1520]/70">{productDescription(p, lang)}</p>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[var(--primary)]" aria-label={t("product.rated").replace("{n}", liveRating(p, reviewSummaries).value.toFixed(1))}>
              {p.size && <span dir="auto">{productSize(p, lang)}</span>}
              {p.size && showRatings && <span aria-hidden="true">·</span>}
              {showRatings && <><span aria-hidden="true">★</span><span className="text-[var(--dark)]">{liveRating(p, reviewSummaries).value.toFixed(1)}{liveRating(p, reviewSummaries).count > 0 ? ` (${liveRating(p, reviewSummaries).count})` : ""}</span></>}
            </p>
            <div className="mt-auto pt-3">
              {canOrder ? (
                <>
                  <span className="block text-sm font-semibold tabular-nums" dir="ltr">
                    {currency}{(p.price / 100).toFixed(2)}
                  </span>
                  <button
                    type="button"
                    onClick={() => addToBag(p)}
                    disabled={p.stock === 0}
                    aria-label={t("catalog.addToBag").replace("{name}", productName(p, lang))}
                    className={`mt-2 w-full rounded-full px-4 py-2.5 text-xs font-medium text-white transition disabled:opacity-50 ${addedId === p.id ? "bg-[#2e1520]" : "bg-[#9a5d52] hover:bg-[#2e1520]"}`}
                  >
                    {addedId === p.id ? t("card.added") : t("card.add")}
                  </button>
                </>
              ) : (
                <Link href={`/products/${p.id}`} className="block rounded-full border border-[var(--line)] px-4 py-2.5 text-center text-[11px] text-[var(--primary)] transition hover:border-[var(--primary)]">
                  {t("catalog.viewDetails")}
                </Link>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
