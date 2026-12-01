"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import type { Product } from "@/lib/products";
import type { SiteSettings } from "@/lib/settings";
import HeroSlider from "./HeroSlider";
import SiteHeader, { WISHLIST_EVENT } from "./SiteHeader";
import { useLang } from "./LanguageProvider";
import SiteFooter from "./SiteFooter";
import { CONCERNS, matchesConcern, productCountLabel } from "@/lib/concerns";
import type { ConcernId } from "@/lib/concerns";
import { categoryLabel } from "@/lib/product-details";

type Cart = Record<number, number>;
type Notice = { text: string; kind: "info" | "success" | "error"; showBag?: boolean };

// Match spelling and punctuation variants in the editable brand list and products.
const normalizeBrand = (value: string) => {
  const key = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  return key === "bohbioheal" ? "biohealboh" : key;
};

// Filenames are intentionally explicit: not every brand name maps to its filename by slugging.
const BRAND_LOGOS: Record<string, string> = {
  "9wishes": "9wishes.png",
  abib: "abib.png",
  anua: "anua.png",
  aplb: "aplb.png",
  aprilskin: "aprilskin.png",
  arencia: "arencia.png",
  aromatica: "aromatica.png",
  axisy: "axisy.png",
  beautyofjoseon: "beautyofjoseon.png",
  betheskin: "betheskin.png",
  biodance: "biodance.png",
  biohealboh: "biohealboh.png",
  bringgreen: "bringgreen.png",
  bywishtrend: "bywishtrend.png",
  celimax: "celimax.png",
  commonlabs: "commonlabs.png",
  cosnori: "cosnori.png",
  cosrx: "cosrx.png",
  dralthea: "dralthea.png",
  drceuracle: "drceuracle.png",
  drmelaxin: "drmelaxin.png",
  drrejuall: "drrejuall.png",
  elizavecca: "elizavecca.png",
  epii: "epii.png",
  eqqualberry: "eqqualberry.png",
  heimish: "heimish.png",
  jumiso: "jumiso.png",
  ksecret: "ksecret.png",
  marymay: "marymay.png",
  medicube: "medicube.png",
  missha: "missha.png",
  secretkey: "secretkey.png",
  skin1004: "skin1004.png",
  somebymi: "somebymi.png",
  tirtir: "tirtir.png",
  tocobo: "tocobo.png",
  vtcosmetics: "vtcosmetics.png",
};

function BrandLogo({ brand }: { brand: string }) {
  const key = normalizeBrand(brand);
  const filename = Object.prototype.hasOwnProperty.call(BRAND_LOGOS, key) ? BRAND_LOGOS[key] : undefined;
  const src = filename ? `/images/brands/${filename}` : "";
  const imageRef = useRef<HTMLImageElement>(null);
  const [loadedSrc, setLoadedSrc] = useState("");
  const [failedSrc, setFailedSrc] = useState("");
  const showLogo = !!src && loadedSrc === src && failedSrc !== src;

  // Handle images that completed (including failures) before React hydrated.
  useEffect(() => {
    const image = imageRef.current;
    if (src && image?.complete && image.currentSrc) {
      if (image.naturalWidth > 0) setLoadedSrc(src);
      else setFailedSrc(src);
    }
  }, [src]);

  return (
    <span className="relative flex h-16 w-full max-w-[170px] items-center justify-center sm:h-20">
      {!showLogo && <span className="text-sm font-medium tracking-wide" dir="auto">{brand}</span>}
      {src && failedSrc !== src && (
        <img
          ref={imageRef}
          src={src}
          alt={`${brand} logo`}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
          className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-200 motion-reduce:transition-none ${showLogo ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </span>
  );
}

function SectionHeading({
  title,
  eyebrow,
  children,
  layoutClassName = "md:flex-row md:items-end",
  titleClassName = "text-4xl sm:text-5xl",
}: {
  title: string;
  eyebrow?: string;
  children?: ReactNode;
  layoutClassName?: string;
  titleClassName?: string;
}) {
  return (
    <div className={`mb-8 flex flex-col justify-between gap-5 border-b border-[var(--line)] pb-6 ${layoutClassName}`}>
      <div className="min-w-0">
        {eyebrow && <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)]">{eyebrow}</p>}
        <h2 className={`font-serif italic leading-tight text-[var(--primary)] ${titleClassName}`}>{title}</h2>
      </div>
      {children}
    </div>
  );
}

export default function Store({ products, s, canOrder }: { products: Product[]; s: SiteSettings; canOrder: boolean }) {
  const { t, lang } = useLang();
  /** Picks the Arabic setting when Arabic is active and the field is filled in. */
  const pick = (en: string, ar?: string) => (lang === "ar" && ar && ar.trim() ? ar : en);
  const orderingActive = canOrder || s.enableOrdering === "true";

  const [cat, setCat] = useState("All");
  const [brandFilter, setBrandFilter] = useState("All");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("featured");
  const [visibleCount, setVisibleCount] = useState(12);
  const [wishlist, setWishlist] = useState<number[]>([]);
  const [wishlistReady, setWishlistReady] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  const [concern, setConcern] = useState<ConcernId | null>(null);
  const [cart, setCart] = useState<Cart>({});
  const [cartReady, setCartReady] = useState(false);
  const [justAddedId, setJustAddedId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const fmt = (amount: number) => `${s.currency}${(amount / 100).toFixed(2)}`;

  // Restore the requested header action when arriving from another page.
  useEffect(() => {
    const view = new URLSearchParams(window.location.search).get("view");
    if (view === "saved") setShowSaved(true);
    if (view === "search") {
      const timer = window.setTimeout(() => searchRef.current?.focus({ preventScroll: true }), 300);
      return () => window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (!orderingActive) return;
    try {
      const saved: unknown = JSON.parse(localStorage.getItem("glova_cart") || "{}");
      const restored: Cart = {};
      if (saved && typeof saved === "object" && !Array.isArray(saved)) {
        for (const [key, qty] of Object.entries(saved)) {
          const id = Number(key);
          if (Number.isInteger(id) && products.some((p) => p.id === id) && typeof qty === "number" && Number.isInteger(qty) && qty > 0) {
            restored[id] = Math.min(qty, 99);
          }
        }
      }
      setCart(restored);
    } catch {
      // A blocked or outdated browser storage entry must not break the store.
    }
    setCartReady(true);
  }, [orderingActive, products]);

  useEffect(() => {
    if (!orderingActive || !cartReady) return;
    try { localStorage.setItem("glova_cart", JSON.stringify(cart)); } catch { /* Storage can be unavailable in private browsing. */ }
  }, [orderingActive, cart, cartReady]);

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem("glova_wishlist") || "[]");
      if (Array.isArray(saved)) setWishlist(saved.filter((id): id is number => typeof id === "number" && products.some((p) => p.id === id)));
    } catch { /* Storage may be unavailable. */ }
    setWishlistReady(true);
  }, [products]);

  useEffect(() => {
    if (!wishlistReady) return;
    try {
      localStorage.setItem("glova_wishlist", JSON.stringify(wishlist));
      window.dispatchEvent(new Event(WISHLIST_EVENT));
    } catch { /* Storage may be unavailable. */ }
  }, [wishlist, wishlistReady]);

  useEffect(() => { setVisibleCount(12); }, [cat, brandFilter, query, sort, showSaved, concern]);

  useEffect(() => {
    if (!notice || notice.kind === "error") return;
    const timer = window.setTimeout(() => setNotice(null), 6500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>("button")?.focus());
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
      if (event.key !== "Tab") return;
      const focusable = panelRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]'
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [open]);

  const cats = ["All", ...new Set(products.map((p) => p.category))];
  const carryBrands = useMemo(() => s.brandsList.split(",").map((b) => b.trim()).filter(Boolean), [s.brandsList]);
  const brandOptions = useMemo(() => {
    const all = new Map<string, string>();
    for (const brand of [...carryBrands, ...products.map((p) => p.brand)]) {
      if (brand) all.set(normalizeBrand(brand), brand);
    }
    return Array.from(all.values()).sort((a, b) => a.localeCompare(b));
  }, [carryBrands, products]);

  const shown = useMemo(() => {
