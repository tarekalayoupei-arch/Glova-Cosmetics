"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { Product } from "@/lib/products";
import type { SiteSettings } from "@/lib/settings";
import type { Lang } from "@/lib/i18n";
import { categoryLabel, howToUse, keyIngredients, productRef, skinTypes } from "@/lib/product-details";
import { useLang } from "@/app/LanguageProvider";
import Modal from "@/app/Modal";
import EnquiryForm from "./EnquiryForm";
import ProductActions, { ProductLinks } from "./ProductActions";
import RelatedProducts from "./RelatedProducts";
import { productBadge, productDescription, productName, productSize } from "@/lib/product-translations";

type BiText = Record<Lang, string>;

const STUDIO_LABEL: BiText = { en: "Studio image", ar: "صورة المنتج" };
const LIFESTYLE_LABEL: BiText = { en: "Lifestyle image", ar: "صورة الاستخدام" };

function Gallery({
  product,
  lang,
  saved,
  onToggleWishlist,
  wishlistLabel,
}: {
  product: Product;
  lang: Lang;
  saved: boolean;
  onToggleWishlist: () => void;
  wishlistLabel: string;
}) {
  const images = [
    // Every photo saved for the product, starting with the main photo.
    ...(product.gallery ?? [product.image]).map((src) => ({ src, fit: "contain" as const, label: STUDIO_LABEL[lang] })),
    ...(product.lifestyleImage ? [{ src: product.lifestyleImage, fit: "cover" as const, label: LIFESTYLE_LABEL[lang] }] : []),
  ];
  const [active, setActive] = useState(0);
  const current = images[active] ?? images[0];

  return (
    // self-start + sticky: the frame keeps its own height instead of stretching to the text column.
    <div className="self-start md:sticky md:top-28">
      {/* White studio frame: the photo fills it and the wishlist button sits in the top-end corner. */}
      <div className="group relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border border-[#dfc1b5]/60 bg-white p-6 shadow-xs">
        {product.badge && (
          <span className="absolute start-4 top-4 z-10 rounded-full bg-[var(--primary)] px-3 py-1 text-[10px] uppercase tracking-wider text-white rtl:tracking-normal">{productBadge(product, lang)}</span>
        )}
        <button
          type="button"
          onClick={onToggleWishlist}
          aria-pressed={saved}
          aria-label={wishlistLabel}
          title={wishlistLabel}
          className={`absolute end-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border shadow-sm transition hover:scale-105 ${saved ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[#dfc1b5]/60 bg-white/90 text-[var(--primary)]"}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 20.3l-1.2-1.1C6.1 15 3 12.2 3 8.8 3 6.6 4.7 5 6.9 5c1.2 0 2.4.6 3.1 1.5L12 8.6l2-2.1C14.7 5.6 15.9 5 17.1 5 19.3 5 21 6.6 21 8.8c0 3.4-3.1 6.2-7.8 10.4L12 20.3z" />
          </svg>
        </button>
        <img
          key={current.src}
          src={current.src}
          alt={`${product.brand} ${productName(product, lang)}`}
          fetchPriority="high"
          className={`${current.fit === "contain" ? "h-full w-full object-contain" : "h-full w-full object-cover"} transition duration-700 ease-out group-hover:scale-105`}
        />
      </div>
      {images.length > 1 && (
        <div className="mt-3 flex gap-3">
          {images.map((image, i) => (
            <button
              key={image.src}
              type="button"
              onClick={() => setActive(i)}
              aria-label={`${image.label} ${i + 1}`}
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
  /** Same rule as the homepage: the env flag or the dashboard switch turns ordering on. */
  const orderingActive = settings.featureCheckout !== "false" && (canOrder || settings.enableOrdering === "true");
  const availabilityLabel = product.stock === 0 ? t("avail.out") : product.stock === null ? t("avail.request") : product.stock <= 10 && settings.featureLowStockCounter !== "false" ? (lang === "ar" ? `متبقي ${product.stock} قطع فقط` : `Only ${product.stock} left in stock`) : (lang === "ar" ? "متوفر" : "In Stock");
  const ingredients = keyIngredients(product);
  const inStock = product.stock !== 0;

  const [saved, setSaved] = useState(false);
  const [modal, setModal] = useState<"product" | "wholesale" | null>(null);
  const [pageUrl, setPageUrl] = useState("");
  /** The bag never holds more than 99 of a product, or more than the recorded stock. */
  const maxQty = Math.max(1, Math.min(99, product.stock ?? 99));
  const [qty, setQty] = useState(1);
  const wishlistLabel = saved ? t("product.saved") : t("product.save");

  useEffect(() => {
    setPageUrl(`${window.location.origin}/products/${product.id}`);
    // Catalogue "Enquire" links point to #enquiry: open the product enquiry directly.
    if (window.location.hash === "#enquiry") setModal("product");
    try {
      const savedIds: unknown = JSON.parse(localStorage.getItem("glova_wishlist") || "[]");
      setSaved(Array.isArray(savedIds) && savedIds.includes(product.id));
    } catch {
      /* Storage may be unavailable. */
    }
  }, [product.id]);

  // Keep the stepper inside the allowed range when the product changes.
  useEffect(() => {
    setQty((current) => Math.min(Math.max(1, current), maxQty));
  }, [maxQty]);

  /** The wishlist lives in the browser storage and is shared with the header. */
  function toggleWishlist() {
    try {
      const savedIds: unknown = JSON.parse(localStorage.getItem("glova_wishlist") || "[]");
      const ids = Array.isArray(savedIds) ? savedIds.filter((id): id is number => typeof id === "number") : [];
      const next = saved ? ids.filter((id) => id !== product.id) : [...new Set([...ids, product.id])];
      localStorage.setItem("glova_wishlist", JSON.stringify(next));
      window.dispatchEvent(new Event("glova:wishlist"));
      setSaved(!saved);
    } catch {
      /* Storage may be unavailable: the button then simply does nothing. */
    }
  }

  const name = `${product.brand} ${productName(product, lang)}${product.size ? ` (${productSize(product, lang)})` : ""}`;
  const ref = productRef(product.id);
  const total = `${settings.currency}${((product.price * qty) / 100).toFixed(2)}`;
  const message = (
    lang === "ar"
      ? orderingActive
        ? ["مرحباً Glova،", "أرغب في طلب هذا المنتج:", name, `الكمية: ${qty}`, `الإجمالي: ${total}`, `رمز المنتج: ${ref}`, pageUrl, "يرجى تأكيد التوفر وتفاصيل التوصيل. شكراً لكم."]
        : ["مرحباً Glova،", "أرغب في الاستفسار عن هذا المنتج:", name, `رمز المنتج: ${ref}`, pageUrl, "هل يمكنكم تزويدي بالسعر ومدى التوفر؟ شكراً لكم."]
      : orderingActive
        ? ["Hello Glova,", "I'd like to order this product:", name, `Quantity: ${qty}`, `Total: ${total}`, `Product ref: ${ref}`, pageUrl, "Please confirm availability and delivery details. Thank you."]
        : ["Hello Glova,", "I'd like to ask about this product:", name, `Product ref: ${ref}`, pageUrl, "Could you please share the price and availability? Thank you."]
  )
    .filter(Boolean)
    .join("\n");
  const digits = settings.whatsapp.replace(/\D/g, "");
  const whatsappHref = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : "";

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-6 md:py-12">
      <nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap gap-2 text-[11px] text-[var(--primary)]">
        <Link href="/" className="hover:underline">{t("product.home")}</Link>
        <span aria-hidden="true">/</span>
        <Link href="/#catalog" className="hover:underline">{t("product.products")}</Link>
        <span aria-hidden="true">/</span>
        <span>{product.brand}</span>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-[var(--dark)]">{productName(product, lang)}</span>
      </nav>

      <section className="grid items-start gap-8 md:grid-cols-2 lg:gap-14">
        <Gallery product={product} lang={lang} saved={saved} onToggleWishlist={toggleWishlist} wishlistLabel={wishlistLabel} />

        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.25em] text-[var(--primary)]">{product.brand}</p>
          {/* Product names stay in their original Latin form, as on the packaging. */}
          <h1 className="mt-2 font-serif text-4xl italic leading-tight sm:text-5xl" dir="auto">{productName(product, lang)}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {settings.featureRatings !== "false" && <span className="text-[var(--primary)]" aria-label={t("product.rated").replace("{n}", product.rating.toFixed(1))}>
              {"★".repeat(Math.round(product.rating))}
              <span className="ms-2 text-[var(--dark)]">{product.rating.toFixed(1)}</span>
            </span>}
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
                <span dir="auto">{productSize(product, lang)}</span>
              </li>
            )}
            <li className="rounded-full border border-[var(--line)] bg-white px-3 py-1">{categoryLabel(product.category)[lang]}</li>
            <li className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${inStock ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${inStock ? "bg-emerald-600" : "bg-rose-500"}`} aria-hidden="true" />
              {availabilityLabel}
            </li>
          </ul>

          <p className="mt-5 text-sm font-light leading-7" dir="auto">{productDescription(product, lang)}</p>

          {/* Above the fold: delivery nudge, quantity, Add to Bag and Proceed to Order. */}
          <div className="mt-6">
            <ProductActions
              product={product}
              canOrder={orderingActive}
              qty={qty}
              maxQty={maxQty}
              onQtyChange={setQty}
              whatsappHref={whatsappHref}
              onWholesale={() => setModal("wholesale")}
            />
          </div>

          {orderingActive && <TrustStrip lang={lang} />}

          {/* Secondary actions stay below the trust strip so the buy box stays uncluttered. */}
          <ProductLinks
            canOrder={orderingActive}
            whatsappHref={whatsappHref}
            onWholesale={() => setModal("wholesale")}
            pageUrl={pageUrl}
            amazonUrl={settings.amazonUrl}
            carrefourUrl={settings.carrefourUrl}
          />

          <div className="mt-6 border-t border-[var(--line)]">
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

      <RelatedProducts items={related} currency={settings.currency} canOrder={orderingActive} showRatings={settings.featureRatings !== "false"} />

      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={modal === "wholesale" ? t("enquiry.titleWholesale") : t("enquiry.titleProduct")}
        closeLabel={t("action.close")}
      >
        {modal && <EnquiryForm product={product} type={modal} />}
      </Modal>
    </main>
  );
}
