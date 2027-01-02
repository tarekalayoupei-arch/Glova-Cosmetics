"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { Product } from "@/lib/products";
import type { SiteSettings } from "@/lib/settings";
import type { Lang } from "@/lib/i18n";
import { categoryLabel, howToUse, keyIngredients, productRef, skinTypes } from "@/lib/product-details";
import { useLang } from "@/app/LanguageProvider";
import Modal from "@/app/Modal";
import EnquiryForm from "./EnquiryForm";
import { WhatsAppIcon } from "@/app/SocialIcons";
import { BAG_EVENT } from "./ProductHeader";
import RelatedProducts from "./RelatedProducts";
import ReviewsSection from "./ReviewsSection";
import type { ProductReview, ReviewSummary } from "@/lib/operations";
import { bestSellerText, salesProofText, stockScarcity, type SalesProof } from "@/lib/merchandising";
import { productBadge, productDescription, productName, productSize } from "@/lib/product-translations";

type BiText = Record<Lang, string>;

const STUDIO_LABEL: BiText = { en: "Studio image", ar: "صورة المنتج" };
const LIFESTYLE_LABEL: BiText = { en: "Lifestyle image", ar: "صورة الاستخدام" };

function youtubeEmbed(url: string) {
  const match = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{6,})/i);
  return match ? `https://www.youtube.com/embed/${match[1]}?autoplay=1&mute=1&rel=0` : "";
}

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
  const entries = product.gallery ?? [product.image];
  const videoEntry = entries.find((src) => src.startsWith("video:"));
  const videoUrl = videoEntry?.slice(6) || "";
  const images = [
    ...entries.filter((src) => !src.startsWith("video:")).map((src) => ({ src, fit: "contain" as const, label: STUDIO_LABEL[lang] })),
    ...(product.lifestyleImage ? [{ src: product.lifestyleImage, fit: "cover" as const, label: LIFESTYLE_LABEL[lang] }] : []),
  ];
  const [active, setActive] = useState(0);
  const [playVideo, setPlayVideo] = useState(false);
  const current = images[active] ?? images[0];
  const hasMultipleMedia = images.length > 1 || Boolean(videoUrl);
  const embedUrl = videoUrl ? youtubeEmbed(videoUrl) : "";

  useEffect(() => { setActive(0); setPlayVideo(false); }, [product.id]);

  return (
    <div className="self-start lg:col-span-5 lg:sticky lg:top-24">
      <div className={hasMultipleMedia ? "flex gap-3" : ""}>
        <div className="group relative flex aspect-square flex-1 items-center justify-center overflow-hidden rounded-2xl border border-[#e8d8d2] bg-white shadow-xs">
          {product.badge && <span className="absolute start-4 top-4 z-10 rounded-full bg-[var(--primary)] px-3 py-1 text-[10px] uppercase tracking-wider text-white rtl:tracking-normal">{productBadge(product, lang)}</span>}
          <button type="button" onClick={onToggleWishlist} aria-pressed={saved} aria-label={wishlistLabel} title={wishlistLabel} className={`absolute end-4 top-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border bg-white/90 shadow-sm transition hover:scale-105 ${saved ? "border-[var(--primary)] text-[var(--primary)]" : "border-[#dfc1b5]/60 text-[var(--primary)]"}`}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true"><path d="M12 20.3l-1.2-1.1C6.1 15 3 12.2 3 8.8 3 6.6 4.7 5 6.9 5c1.2 0 2.4.6 3.1 1.5L12 8.6l2-2.1C14.7 5.6 15.9 5 17.1 5 19.3 5 21 6.6 21 8.8c0 3.4-3.1 6.2-7.8 10.4L12 20.3z" /></svg>
          </button>
          {playVideo && videoUrl ? (
            embedUrl ? <iframe key={embedUrl} src={embedUrl} title={`${productName(product, lang)} video`} className="h-full w-full" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen /> : <video key={videoUrl} src={videoUrl} controls autoPlay muted loop playsInline className="h-full w-full bg-black object-contain" />
          ) : current ? (
            <img key={current.src} src={current.src} alt={`${product.brand} ${productName(product, lang)}`} fetchPriority="high" className={`${current.fit === "contain" ? "h-full w-full object-contain p-6" : "h-full w-full object-cover"} transition duration-700 ease-out group-hover:scale-105`} />
          ) : null}
        </div>
        {hasMultipleMedia && (
          <div className="flex gap-2 overflow-x-auto lg:w-20 lg:flex-col" aria-label="Product media thumbnails">
            {images.map((image, index) => (
              <button key={image.src} type="button" onClick={() => { setActive(index); setPlayVideo(false); }} aria-label={`${image.label} ${index + 1}`} aria-current={!playVideo && index === active ? "true" : undefined} className={`h-20 w-20 shrink-0 overflow-hidden rounded-xl border bg-white transition ${!playVideo && index === active ? "border-[var(--primary)] ring-1 ring-[var(--primary)]" : "border-[var(--line)] opacity-75 hover:opacity-100"}`}>
                <img src={image.src} alt="" className={image.fit === "contain" ? "h-full w-full object-contain p-2" : "h-full w-full object-cover"} />
              </button>
            ))}
            {videoUrl && <button type="button" onClick={() => setPlayVideo(true)} aria-pressed={playVideo} className={`flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-xl border text-xs font-semibold transition ${playVideo ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[var(--line)] bg-[#2e1520] text-white hover:bg-[#9a5d52]"}`}><span aria-hidden="true" className="text-xl">▶</span><span>Video</span></button>}
          </div>
        )}
      </div>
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

const QTY_LABEL: BiText = { en: "Quantity", ar: "الكمية" };
const QTY_DOWN: BiText = { en: "Decrease quantity", ar: "تقليل الكمية" };
const QTY_UP: BiText = { en: "Increase quantity", ar: "زيادة الكمية" };
const STOCK_LIMIT: BiText = {
  en: "You already have all the available stock of this product in your bag.",
  ar: "لديك بالفعل كل الكمية المتوفرة من هذا المنتج في السلة.",
};
const FREE_DELIVERY: BiText = {
  en: "Free UAE delivery on orders over AED 200",
  ar: "توصيل مجاني داخل الإمارات للطلبات فوق 200 درهم",
};
const PROCEED: BiText = { en: "Proceed to Order", ar: "اطلب الآن" };
const STEP_BUTTON = "flex h-7 w-7 items-center justify-center rounded-lg text-base leading-none text-[#2e1520] transition hover:bg-[#f4e2db] hover:text-[#9a5d52] disabled:opacity-40 disabled:hover:bg-transparent";

/** Buy box: delivery nudge, then stacked full-width Quantity bar, Add to Bag and Proceed to Order. */
function BuyBox({
  product,
  canOrder,
  qty,
  maxQty,
  onQtyChange,
  whatsappHref,
  onWholesale,
}: {
  product: Product;
  canOrder: boolean;
  qty: number;
  maxQty: number;
  onQtyChange: Dispatch<SetStateAction<number>>;
  /** WhatsApp link with the product details ready to send. */
  whatsappHref: string;
  onWholesale: () => void;
}) {
  const { t, lang } = useLang();
  const tx = (text: BiText) => text[lang];
  const [notice, setNotice] = useState("");
  const [added, setAdded] = useState(false);
  const addedTimer = useRef<number | undefined>(undefined);
  const outOfStock = product.stock === 0;

  useEffect(() => () => window.clearTimeout(addedTimer.current), []);

  function showAdded() {
    window.clearTimeout(addedTimer.current);
    setAdded(true);
    addedTimer.current = window.setTimeout(() => setAdded(false), 1600);
  }

  /** Adds the chosen quantity to the bag shared with the homepage ("glova_cart"). */
  function addQuantity() {
    if (outOfStock) return;
    const cart = readCart();
    const inBag = cart[product.id] || 0;
    const limit = product.stock === null ? 99 : Math.min(99, product.stock);
    const next = Math.min(limit, inBag + qty);
    if (next === inBag) {
      setNotice(tx(STOCK_LIMIT));
      return;
    }
    cart[product.id] = next;
    try {
      localStorage.setItem("glova_cart", JSON.stringify(cart));
    } catch {
      setNotice(t("product.saveUnavailable"));
      return;
    }
    window.dispatchEvent(new Event(BAG_EVENT));
    showAdded();
    setNotice(t("product.added"));
  }

  /** Buy Now: put the chosen quantity in the bag and open the homepage bag on the payment step. */
  function proceedToOrder() {
    addQuantity();
    window.location.assign("/?checkout=1");
  }

  return (
    <div id="enquiry" className="scroll-mt-28 space-y-3">
      {canOrder ? (
        <>
          <p className="flex items-center gap-2 text-xs text-[#9a5d52]">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
              <rect x="3" y="7" width="10" height="9" rx="1" />
              <path d="M13 10h3.6l2.9 3v3H13z" />
              <circle cx="7" cy="17.5" r="1.5" />
              <circle cx="16.5" cy="17.5" r="1.5" />
            </svg>
            {tx(FREE_DELIVERY)}
          </p>
          <div className="space-y-2.5">
            <div className="h-10 w-full flex items-center justify-between px-4 rounded-xl border border-[#e8d8d2] bg-white" role="group" aria-label={tx(QTY_LABEL)}>
              <span className="text-sm text-[#2e1520]/80">{tx(QTY_LABEL)}</span>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => onQtyChange((value) => Math.max(1, value - 1))} disabled={outOfStock || qty <= 1} aria-label={tx(QTY_DOWN)} className={STEP_BUTTON}>
                  −
                </button>
                <span className="w-6 text-center text-sm font-semibold tabular-nums" aria-live="polite">
                  {qty}
                </span>
                <button type="button" onClick={() => onQtyChange((value) => Math.min(maxQty, value + 1))} disabled={outOfStock || qty >= maxQty} aria-label={tx(QTY_UP)} className={STEP_BUTTON}>
                  +
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={addQuantity}
              disabled={outOfStock}
              className={`w-full h-11 rounded-xl text-white font-semibold flex items-center justify-center gap-2 whitespace-nowrap text-sm transition disabled:opacity-50 ${added ? "bg-[#7d4a41]" : "bg-[#9a5d52] hover:bg-[#85503f]"}`}
            >
              {added ? t("card.added") : t("card.add")}
            </button>
            <button
              type="button"
              onClick={proceedToOrder}
              disabled={outOfStock}
              className="w-full h-11 rounded-xl bg-[#2e1520] text-white font-semibold flex items-center justify-center gap-2 whitespace-nowrap text-sm transition hover:opacity-90 disabled:opacity-50"
            >
              {tx(PROCEED)}
              <span aria-hidden="true" className="rtl:-scale-x-100">→</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2.5 rounded-xl bg-[var(--primary)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--dark)]"
              >
                <WhatsAppIcon className="h-5 w-5" />
                {t("product.whatsapp")}
              </a>
            )}
            <button
              type="button"
              onClick={onWholesale}
              aria-haspopup="dialog"
              className={`flex items-center justify-center rounded-xl border border-[var(--dark)] px-6 py-3 text-sm font-semibold text-[var(--dark)] transition hover:bg-[var(--dark)] hover:text-white ${whatsappHref ? "" : "sm:col-span-2"}`}
            >
              {t("product.wholesale")}
            </button>
          </div>
          {whatsappHref && <p className="text-[11px] text-[var(--dark)]/60">{t("product.waHint")}</p>}
        </>
      )}
      {notice && (
        <p role="status" className="rounded-xl bg-[var(--card)] px-4 py-3 text-xs">
          {notice}
        </p>
      )}
    </div>
  );
}

/** Secondary actions under the trust grid: Wholesale / Bulk Enquiry and Copy link, on one row. */
function BuyLinks({ canOrder, onWholesale, pageUrl }: { canOrder: boolean; onWholesale: () => void; pageUrl: string }) {
  const { t } = useLang();
  const [notice, setNotice] = useState("");
  const link = "text-xs text-[var(--dark)]/70 underline underline-offset-4 transition hover:text-[var(--primary)]";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        {canOrder && (
          <button type="button" onClick={onWholesale} aria-haspopup="dialog" className={link}>
            {t("product.wholesale")}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(pageUrl || window.location.href);
            setNotice(t("product.copied"));
          }}
          className={link}
        >
          {t("product.copy")}
        </button>
      </div>
      {notice && (
        <p role="status" className="text-xs text-[var(--primary)]">
          {notice}
        </p>
      )}
    </div>
  );
}

export default function ProductView({
  product,
  related,
  settings,
  canOrder,
  reviews = [],
  reviewSummary = { count: 0, average: 0, distribution: [0, 0, 0, 0, 0] },
  reviewSummaries = {},
  salesProof = { units30: 0, tier: null, categoryRank: null, overallRank: null },
}: {
  product: Product;
  related: Product[];
  settings: SiteSettings;
  canOrder: boolean;
  /** Verified-buyer reviews for this product, newest first. */
  reviews?: ProductReview[];
  reviewSummary?: ReviewSummary;
  /** Per-product summaries so the "you may also like" cards show live stars too. */
  reviewSummaries?: Record<number, ReviewSummary>;
  /** 30-day unit sales social proof and the Top-3 category best-seller rank. */
  salesProof?: SalesProof;
}) {
  const { t, lang } = useLang();
  /** Same rule as the homepage: the env flag or the dashboard switch turns ordering on. */
  const orderingActive = settings.featureCheckout !== "false" && (canOrder || settings.enableOrdering === "true");
  /**
   * Ultra-short two-tier scarcity badge (never a long sentence, never a fake number):
   *   · 3–5 left → "Only 4 left"
   *   · 1–2 left → "Only 2 left — order now before it's gone"
   * The bag never reserves stock — the counter reflects live units and the checkout endpoint is the
   * final arbiter (first to complete checkout wins).
   */
  const scarcity = settings.featureLowStockCounter !== "false" ? stockScarcity(product.stock) : null;
  const availabilityLabel =
    product.stock === 0
      ? t("avail.out")
      : product.stock === null
        ? t("avail.request")
        : scarcity
          ? lang === "ar"
            ? scarcity.ar
            : scarcity.en
          : lang === "ar"
            ? "متوفر"
            : "In Stock";
  const ingredients = keyIngredients(product);
  const inStock = product.stock !== 0;
  /** Best-seller badge: only #1–#3 in its category, or the single overall #1. */
  const bestSellerRank = salesProof.categoryRank ?? salesProof.overallRank ?? null;
  const bestSellerLabel = bestSellerRank ? bestSellerText(bestSellerRank, categoryLabel(product.category)[lang], lang) : "";
  const monthlySalesLabel = salesProof.tier ? salesProofText(salesProof.tier, lang) : "";

  const [saved, setSaved] = useState(false);
  const [modal, setModal] = useState<"product" | "wholesale" | null>(null);
  const [pageUrl, setPageUrl] = useState("");
  const [deliveryHours, setDeliveryHours] = useState(2);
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

  useEffect(() => {
    setDeliveryHours(new Date().getHours() < 16 ? 2 : 24);
  }, []);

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

      <section className="grid items-start gap-6 md:grid-cols-2 lg:grid-cols-12 lg:gap-7">
        <Gallery product={product} lang={lang} saved={saved} onToggleWishlist={toggleWishlist} wishlistLabel={wishlistLabel} />

        <div className="lg:col-span-4">
          <p className="inline-flex rounded-full border border-[var(--line)] px-3 py-1 text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)]">{product.brand}</p>
          <h1 className="mt-2.5 font-serif text-xl italic leading-snug sm:text-2xl lg:text-[26px]" dir="auto">{productName(product, lang)}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {settings.featureRatings !== "false" && (
              <a href="#reviews" className="text-[var(--primary)] hover:underline" aria-label={t("product.rated").replace("{n}", (reviewSummary.count > 0 ? reviewSummary.average : product.rating).toFixed(1))}>
                {"★".repeat(Math.round(reviewSummary.count > 0 ? reviewSummary.average : product.rating))}
                <span className="ms-2 text-[var(--dark)]">{(reviewSummary.count > 0 ? reviewSummary.average : product.rating).toFixed(1)}</span>
                <span className="ms-1.5 text-xs text-[var(--dark)]/60">({reviewSummary.count})</span>
              </a>
            )}
            <span className="text-xs text-[var(--dark)]/60">{t("product.ref")}: <span dir="ltr">{productRef(product.id)}</span></span>
          </div>
          {/* Amazon-style social proof: 30-day sales tier + Top-3 category best-seller rank. */}
          {(monthlySalesLabel || bestSellerLabel) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {bestSellerLabel && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#9a5d52] px-2.5 py-1 text-[10.5px] font-semibold text-white">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.9l2.85 5.8 6.4.93-4.63 4.52 1.09 6.37L12 17.52l-5.71 3 1.09-6.37L2.75 9.63l6.4-.93z" /></svg>
                  {bestSellerLabel}
                </span>
              )}
              {monthlySalesLabel && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#dfc1b5] bg-[#fdfaf8] px-2.5 py-1 text-[10.5px] font-medium text-[var(--primary)]">
                  {monthlySalesLabel}
                </span>
              )}
            </div>
          )}
          <ul className="mt-4 flex flex-wrap gap-2 text-[11px] text-[var(--dark)]/80">
            {product.size && <li className="rounded-full border border-[var(--line)] bg-white px-3 py-1"><span dir="auto">{productSize(product, lang)}</span></li>}
            <li className="rounded-full border border-[var(--line)] bg-white px-3 py-1">{categoryLabel(product.category)[lang]}</li>
          </ul>
          <p className="mt-5 text-sm font-light leading-7" dir="auto">{productDescription(product, lang)}</p>

          {ingredients.length > 0 && <div className="mt-5 grid gap-2 sm:grid-cols-2"><h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--primary)] sm:col-span-2">{lang === "ar" ? "أبرز الفوائد" : "Key benefits"}</h2>{ingredients.slice(0, 4).map((item) => <div key={item.name.en} className="rounded-xl border border-[var(--line)]/60 bg-white/60 p-3 text-xs leading-5"><b className="text-[var(--dark)]">{item.name[lang]}</b><span className="mt-1 block text-[var(--dark)]/70">{item.benefit[lang]}</span></div>)}</div>}

          <div className="mt-6 border-t border-[var(--line)]">
            <AccordionItem title={t("acc.howTo")} defaultOpen><p>{howToUse(product)[lang]}</p></AccordionItem>
            <AccordionItem title={t("acc.ingredients")}>
              {ingredients.length > 0 && <ul className="mb-3 space-y-2.5">{ingredients.map((item) => <li key={item.name.en}><span className="font-medium">{item.name[lang]}</span><span className="text-[var(--dark)]/75"> — {item.benefit[lang]}</span></li>)}</ul>}
              <p className="text-xs text-[var(--dark)]/60">{t("acc.note")}</p>
            </AccordionItem>
            <AccordionItem title={lang === "ar" ? "الأصالة والتوصيل في الإمارات" : "Authenticity & UAE Delivery"}><p>{lang === "ar" ? "منتجات كورية أصلية من وكلاء رسميين، مخزنة في مستودعنا في دبي مع توصيل سريع داخل الإمارات وإرجاع سهل خلال 14 يوماً وفق السياسة." : "Authentic Korean beauty sourced through official agents and stocked in our Dubai warehouse, with fast UAE delivery and a 14-day easy return window under our policy."}</p></AccordionItem>
            <AccordionItem title={t("acc.skin")}><p>{skinTypes(product)[lang]}</p></AccordionItem>
          </div>
        </div>

        <aside className="rounded-2xl border border-[#e8d8d2] bg-[#fdfaf8] p-5 shadow-sm md:col-span-2 lg:col-span-3 lg:sticky lg:top-24">
          {orderingActive && <div className="flex items-end justify-between gap-3"><p className="text-3xl font-semibold tabular-nums text-[#2e1520]" dir="ltr">{settings.currency}{(product.price / 100).toFixed(2)}</p><span className="pb-1 text-[10px] text-[var(--dark)]/60">{lang === "ar" ? "شامل الضريبة" : "Incl. VAT"}</span></div>}
          <span
            className={`mt-3 inline-flex rounded-full px-3 py-1 text-[11px] font-semibold ${
              !inStock
                ? "bg-rose-50 text-rose-700"
                : scarcity?.tier === "critical"
                  ? "bg-rose-50 text-rose-700"
                  : scarcity
                    ? "bg-amber-50 text-amber-800"
                    : "bg-emerald-50 font-medium text-emerald-800"
            }`}
          >
            {availabilityLabel}
          </span>
          <div className="mt-4 rounded-xl border border-[#dfc1b5]/60 bg-white/70 p-3 text-xs leading-5 text-[var(--dark)]/75"><b className="mb-1 block text-[var(--primary)]">{lang === "ar" ? "توصيل إماراتي سريع" : "UAE Express Delivery"}</b>{lang === "ar" ? `اطلب خلال ${deliveryHours} ساعة لتوصيل سريع في دبي والإمارات` : `Order within ${deliveryHours} hrs for fast Dubai & UAE delivery`}</div>
          <div className="mt-5"><BuyBox product={product} canOrder={orderingActive} qty={qty} maxQty={maxQty} onQtyChange={setQty} whatsappHref={whatsappHref} onWholesale={() => setModal("wholesale")} /></div>
          <div className="mt-5 grid grid-cols-2 gap-2 border-t border-[var(--line)] pt-4">{([
            { en: "100% Authentic K-Beauty", ar: "منتجات كورية أصلية 100%" },
            { en: "Fast UAE Delivery", ar: "توصيل سريع داخل الإمارات" },
            { en: "Cash on Delivery & Card", ar: "الدفع عند الاستلام أو بالبطاقة" },
            { en: "14-Day Easy Returns", ar: "إرجاع سهل خلال 14 يوماً" },
          ]).map((item) => <div key={item.en} className="rounded-lg bg-white/70 p-2.5 text-[10px] leading-4 text-[var(--dark)]/75"><span className="mb-1 block font-bold text-[#9a5d52]">✓</span>{lang === "ar" ? item.ar : item.en}</div>)}</div>
          <div className="mt-4"><BuyLinks canOrder={orderingActive} onWholesale={() => setModal("wholesale")} pageUrl={pageUrl} /></div>
        </aside>
      </section>

      {/* Customer Reviews & Feedback — ALWAYS rendered on every product page, directly below the
          product details/description. There is no feature flag or conditional here: an empty catalogue
          still shows the "No reviews yet" state together with the review submission box. */}
      <ReviewsSection productId={product.id} initialReviews={reviews} initialSummary={reviewSummary} />

      <RelatedProducts items={related} currency={settings.currency} canOrder={orderingActive} showRatings={settings.featureRatings !== "false"} reviewSummaries={reviewSummaries} />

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
