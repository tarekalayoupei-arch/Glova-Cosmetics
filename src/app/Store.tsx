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

/** Card meta line shows only the size part of "Serum · 30 ml" → "30 ml". */
function cardSize(size: string) {
  return size.split("·").pop()?.trim() ?? "";
}

/** Optional strikethrough price. Renders only when a product carries a higher compare-at price. */
function compareAtPrice(product: Product) {
  const value = (product as Product & { compareAtPrice?: number | null }).compareAtPrice;
  return typeof value === "number" && value > product.price ? value : null;
}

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
  const pick = (en: string, ar: string) => (lang === "ar" && ar.trim() ? ar : en);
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
  const [open, setOpen] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  // Product card whose "Add to Bag" button is briefly showing the "✓ Added" state.
  const [addedId, setAddedId] = useState<number | null>(null);
  const addedTimer = useRef<number | undefined>(undefined);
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
    if (!canOrder) return;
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
  }, [canOrder, products]);

  useEffect(() => {
    if (!canOrder || !cartReady) return;
    try { localStorage.setItem("glova_cart", JSON.stringify(cart)); } catch { /* Storage can be unavailable in private browsing. */ }
  }, [canOrder, cart, cartReady]);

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

  // Never leave the "✓ Added" timer running after the store unmounts.
  useEffect(() => () => window.clearTimeout(addedTimer.current), []);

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
    const filtered = products.filter((p) => {
      if (showSaved && !wishlist.includes(p.id)) return false;
      if (concern && !matchesConcern(p, concern)) return false;
      if (cat !== "All" && p.category !== cat) return false;
      if (brandFilter !== "All" && normalizeBrand(p.brand) !== normalizeBrand(brandFilter)) return false;
      const q = query.trim().toLowerCase();
      return !q || `${p.name} ${p.brand} ${p.category} ${p.description}`.toLowerCase().includes(q);
    });
    const sorted = [...filtered];
    switch (sort) {
      case "name": sorted.sort((a, b) => a.name.localeCompare(b.name)); break;
      case "price-low": sorted.sort((a, b) => a.price - b.price); break;
      case "price-high": sorted.sort((a, b) => b.price - a.price); break;
      case "rating": sorted.sort((a, b) => b.rating - a.rating); break;
      default: sorted.sort((a, b) => Number(b.featured) - Number(a.featured) || a.sortOrder - b.sortOrder || b.rating - a.rating || a.id - b.id);
    }
    return sorted;
  }, [products, cat, brandFilter, query, sort, showSaved, wishlist, concern]);
  const visibleProducts = shown.slice(0, visibleCount);
  const lines = useMemo(() => products.filter((p) => cart[p.id] > 0).map((p) => ({ p, qty: cart[p.id] })), [cart, products]);
  const count = lines.reduce((sum, line) => sum + line.qty, 0);
  const total = lines.reduce((sum, line) => sum + line.qty * line.p.price, 0);
  const hasFilters = cat !== "All" || brandFilter !== "All" || !!query || showSaved || !!concern;
  const heroImages = [s.heroImage, s.heroImage2, s.heroImage3, s.heroImage4, s.heroImage5, s.heroImage6, s.heroImage7, s.heroImage8].filter((src) => src && !src.includes("/glova-logo"));

  function resetFilters() { setCat("All"); setBrandFilter("All"); setQuery(""); setShowSaved(false); setConcern(null); }

  /** Concern card: toggle the filter and bring the catalogue into view. */
  function selectConcern(id: ConcernId) {
    setConcern((current) => (current === id ? null : id));
    setCat("All");
    setShowSaved(false);
    document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" });
  }

  const concernCounts = useMemo(
    () => Object.fromEntries(CONCERNS.map((c) => [c.id, products.filter((p) => matchesConcern(p, c.id)).length])) as Record<ConcernId, number>,
    [products]
  );
  const activeConcern = CONCERNS.find((c) => c.id === concern);

  function setQty(id: number, value: number) {
    setCart((current) => {
      const next = { ...current };
      if (value <= 0) delete next[id];
      else next[id] = Math.min(99, value);
      return next;
    });
    setOrderError("");
  }

  function addToBag(product: Product) {
    if (product.stock === 0) {
      setNotice({ kind: "error", text: `${product.name} · ${t("avail.out")}` });
      return;
    }
    if ((cart[product.id] || 0) >= 99) {
      setNotice({ kind: "error", text: t("product.maxQty") });
      return;
    }
    setQty(product.id, (cart[product.id] || 0) + 1);
    setNotice({ kind: "info", text: `${product.name} · ${t("product.added")}`, showBag: true });
    // Briefly flip this card's button to "✓ Added".
    window.clearTimeout(addedTimer.current);
    setAddedId(product.id);
    addedTimer.current = window.setTimeout(() => setAddedId(null), 1800);
  }

  function selectBrand(brand: string) {
    setBrandFilter(brandOptions.find((b) => normalizeBrand(b) === normalizeBrand(brand)) || brand);
    setCat("All");
    setQuery("");
    setShowSaved(false);
    setConcern(null);
    document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" });
  }

  function toggleWishlist(product: Product) {
    setWishlist((current) => {
      const next = current.includes(product.id) ? current.filter((id) => id !== product.id) : [...current, product.id];
      setNotice({ kind: "info", text: `${product.name} · ${t(current.includes(product.id) ? "product.removedNotice" : "product.savedNotice")}` });
      return next;
    });
  }

  /** Header search icon: open the catalogue and focus its field. */
  function focusSearch() {
    setShowSaved(false);
    document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" });
    window.setTimeout(() => searchRef.current?.focus(), 450);
  }

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canOrder || placingOrder || !lines.length) return;
    const form = new FormData(event.currentTarget);
    setPlacingOrder(true);
    setOrderError("");
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.get("name"), email: form.get("email"), address: form.get("address"), items: lines.map(({ p, qty }) => ({ id: p.id, qty })) }),
      });
      const data = await response.json();
      if (!response.ok) { setOrderError(data.error || "We couldn't save your order. Please try again."); return; }
      setCart({});
      setCheckout(false);
      setOpen(false);
      setNotice({ kind: "success", text: `Thank you! Order #${data.id} received. Total: ${fmt(data.total)}. No online payment has been taken.` });
    } catch {
      setOrderError("Connection interrupted. Please try again before leaving this page.");
    } finally { setPlacingOrder(false); }
  }

  const vars = { "--primary": s.primaryColor, "--dark": s.darkColor, "--bg": s.bgColor, "--card": s.cardColor, "--line": s.borderColor } as CSSProperties;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--dark)]" style={vars}>
      <a href="#main-content" className="skip-link">{t("skip.link")}</a>
      <SiteHeader
        brandName={s.brandName}
        logoUrl={s.logoUrl}
        announcement={s.announcement}
        canOrder={canOrder}
        bagCount={count}
        onOpenBag={() => setOpen(true)}
        savedActive={showSaved}
        onSaved={() => { setCat("All"); setBrandFilter("All"); setQuery(""); setConcern(null); setShowSaved(true); document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" }); }}
        onSearch={focusSearch}
      />
      <main id="main-content">
        {/* Full-width hero: copy overlaid on the slider, start-aligned on desktop, bottom-centred on mobile. */}
        <section className="relative">
          <HeroSlider
            images={heroImages}
            alt={`${s.brandName} beauty`}
            labels={{ carousel: t("hero.carousel"), prev: t("hero.prev"), next: t("hero.next"), show: t("hero.show") }}
          >
            <div className="mx-auto flex h-full max-w-7xl items-end justify-center px-5 pb-14 text-center sm:px-6 md:items-center md:justify-start md:pb-12 md:text-start">
              <div className="hero-tagline max-w-xl text-[#fdf0eb] md:max-w-2xl">
                <h1 className="line-clamp-2 font-serif text-2xl italic leading-tight drop-shadow-sm sm:text-3xl md:text-4xl lg:text-[2.75rem]">{pick(s.heroTitle, s.heroTitleAr)}</h1>
                <div className="mt-4 flex flex-nowrap items-center justify-center gap-2.5 sm:mt-5 sm:gap-3 md:justify-start">
                  <a href="/#catalog" className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[var(--primary)] px-4 py-2.5 text-[11px] font-medium text-white shadow-lg shadow-black/20 transition hover:bg-[#fdf0eb] hover:text-[var(--dark)] sm:px-6 sm:py-3 sm:text-xs">
                    {pick(s.heroButton, s.heroButtonAr)}<span aria-hidden="true" className="hidden sm:inline-block rtl:-scale-x-100">→</span>
                  </a>
                  {pick(s.heroSecondaryButton, s.heroSecondaryButtonAr) && (
                    <a href="/partner" className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-[#fdf0eb]/70 px-4 py-2.5 text-[11px] font-medium text-[#fdf0eb] backdrop-blur-sm transition hover:bg-[#fdf0eb] hover:text-[var(--dark)] sm:px-6 sm:py-3 sm:text-xs">
                      {pick(s.heroSecondaryButton, s.heroSecondaryButtonAr)}<span aria-hidden="true" className="hidden sm:inline rtl:-scale-x-100">→</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          </HeroSlider>
        </section>

        {/* Shop by skin concern */}
        <section aria-labelledby="concerns-title" className="border-b border-[var(--line)]/60 py-10 md:py-12">
          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <div className="mb-6">
              <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)]">{t("concern.eyebrow")}</p>
              <h2 id="concerns-title" className="font-serif text-3xl italic leading-tight text-[var(--primary)] sm:text-4xl">{t("concern.title")}</h2>
            </div>
            <ul className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 sm:mx-0 sm:px-0 md:grid md:grid-cols-5 md:gap-4 md:overflow-visible">
              {CONCERNS.map((c) => {
                const active = concern === c.id;
                return (
                  <li key={c.id} className="w-[46%] shrink-0 snap-start sm:w-[31%] md:w-auto">
                    <button
                      type="button"
                      onClick={() => selectConcern(c.id)}
                      aria-pressed={active}
                      className={`group relative block aspect-[3/4] w-full overflow-hidden rounded-2xl text-start ring-offset-2 ring-offset-[var(--bg)] transition ${active ? "ring-2 ring-[var(--primary)]" : ""}`}
                    >
                      <img src={c.image} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                      <span aria-hidden="true" className="absolute inset-0 bg-linear-to-t from-[#2e1520]/85 via-[#2e1520]/25 to-transparent" />
                      <span className="absolute inset-x-0 bottom-0 p-4">
                        <span className="block font-serif text-lg leading-snug text-[#fdf0eb] sm:text-xl">{c.label[lang]}</span>
                        <span className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#fdf0eb]/80">
                          {productCountLabel(concernCounts[c.id], lang)}
                          <span aria-hidden="true" className="transition group-hover:translate-x-0.5 rtl:-scale-x-100">→</span>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section id="shop" className="mx-auto max-w-[1400px] px-5 py-14 sm:px-6 md:py-20">
          <span id="catalog" className="block scroll-mt-28" aria-hidden="true" />
          <SectionHeading
            title={pick(s.shopTitle, s.shopTitleAr)}
            eyebrow={t("catalog.eyebrow")}
            layoutClassName="xl:flex-row xl:items-end"
            titleClassName="text-3xl sm:text-4xl xl:text-5xl md:whitespace-nowrap"
          >
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <label className="relative"><span className="sr-only">{t("catalog.searchLabel")}</span><input ref={searchRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("catalog.searchPlaceholder")} className="w-full rounded-full border border-[var(--line)] bg-white px-5 py-2.5 text-xs outline-none focus:border-[var(--primary)] sm:w-52" /></label>
              <label><span className="sr-only">{t("catalog.filterBrand")}</span><select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} className="w-full max-w-full rounded-full border border-[var(--line)] bg-white px-4 py-2.5 text-xs outline-none focus:border-[var(--primary)] sm:w-40"><option value="All">{t("catalog.allBrands")}</option>{brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}</select></label>
              <label><span className="sr-only">{t("catalog.sort")}</span><select value={sort} onChange={(e) => setSort(e.target.value)} className="w-full max-w-full rounded-full border border-[var(--line)] bg-white px-4 py-2.5 text-xs outline-none focus:border-[var(--primary)] sm:w-44"><option value="featured">{t("catalog.featured")}</option><option value="name">{t("catalog.name")}</option><option value="price-low">{t("catalog.priceLow")}</option><option value="price-high">{t("catalog.priceHigh")}</option><option value="rating">{t("catalog.rating")}</option></select></label>
            </div>
          </SectionHeading>
          <div className="mb-6 flex flex-wrap gap-2" aria-label={t("catalog.categories")}>
            {cats.map((c) => <button type="button" key={c} onClick={() => { setCat(c); setShowSaved(false); }} aria-pressed={cat === c && !showSaved} className={`rounded-full px-4 py-2 text-[11px] transition ${cat === c && !showSaved ? "bg-[var(--dark)] text-white" : "bg-[var(--card)] hover:bg-[var(--line)]/60"}`}>{c === "All" ? t("catalog.allProducts") : categoryLabel(c)[lang]}</button>)}
            <button type="button" onClick={() => setShowSaved(true)} aria-pressed={showSaved} className={`rounded-full px-4 py-2 text-[11px] transition ${showSaved ? "bg-[var(--dark)] text-white" : "bg-[var(--card)] hover:bg-[var(--line)]/60"}`}>{t("action.saved")} ({wishlist.length})</button>
          </div>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--primary)]">
            <p aria-live="polite">{shown.length === 0 ? productCountLabel(0, lang) : t("catalog.showing").replace("{visible}", String(visibleProducts.length)).replace("{total}", productCountLabel(shown.length, lang))}{brandFilter !== "All" ? ` · ${brandFilter}` : ""}{showSaved ? ` · ${t("action.saved")}` : ""}</p>
            <div className="flex flex-wrap items-center gap-3">{activeConcern && <button type="button" onClick={() => setConcern(null)} aria-label={t("concern.clear")} className="inline-flex items-center gap-2 rounded-full bg-[var(--primary)] px-3 py-1.5 text-[11px] text-white">{t("concern.filter")}: {activeConcern.label[lang]} <span aria-hidden="true">×</span></button>}{hasFilters && <button type="button" onClick={resetFilters} className="underline underline-offset-4">{t("catalog.clear")}</button>}</div>
          </div>
          {shown.length === 0 ? (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--card)] px-6 py-12 text-center">
              <h3 className="font-serif text-3xl italic">{t("catalog.emptyTitle")}</h3>
              <p className="mx-auto mb-5 mt-3 max-w-md text-sm font-light leading-6">{showSaved ? t("catalog.emptySaved") : t("catalog.emptyFilter")}</p>
              <div className="flex flex-wrap justify-center gap-4 text-xs"><button type="button" onClick={resetFilters} className="rounded-full bg-[var(--dark)] px-6 py-3 text-white">{t("catalog.viewAll")}</button><a href="/partner" className="rounded-full border border-[var(--primary)] px-6 py-3 text-[var(--primary)]">{t("catalog.contact")}</a></div>
            </div>
          ) : (<>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
              {visibleProducts.map((p) => {
                const wasAdded = addedId === p.id;
                const outOfStock = p.stock === 0;
                const compareAt = compareAtPrice(p);
                const sizeLabel = cardSize(p.size);
                return (
                  <article
                    key={p.id}
                    className="group relative flex h-full min-w-0 flex-col rounded-2xl border border-[var(--line)]/60 bg-white p-2.5 transition duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-[var(--dark)]/10 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-3"
                  >
                    {/* Image frame: square, soft zoom on hover, badge top-start, wishlist top-end */}
                    <div className="relative aspect-square overflow-hidden rounded-xl bg-[#fbf6f4]">
                      <a href={`/products/${p.id}`} className="block h-full w-full" aria-label={t("catalog.viewProduct").replace("{name}", `${p.brand} ${p.name}`)}>
                        <span className="relative block h-full w-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                          {p.lifestyleImage ? <>
                            <img src={p.lifestyleImage} alt={`Woman using ${p.brand} ${p.name}`} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition-opacity duration-300 group-hover:opacity-0" />
                            <img src={p.image} alt="" aria-hidden="true" loading="lazy" decoding="async" className="relative h-full w-full object-contain p-3 opacity-0 transition-opacity duration-300 group-hover:opacity-100 sm:p-4" />
                          </> : <img src={p.image} alt={`${p.brand} ${p.name}`} loading="lazy" decoding="async" className="h-full w-full object-contain p-3 sm:p-4" />}
                        </span>
                      </a>
                      {p.badge && <span className="pointer-events-none absolute start-2 top-2 z-10 max-w-[70%] truncate rounded-full bg-[var(--primary)] px-2.5 py-1 text-[9px] font-semibold uppercase tracking-wider text-white">{p.badge}</span>}
                      <button
                        type="button"
                        onClick={() => toggleWishlist(p)}
                        aria-pressed={wishlist.includes(p.id)}
                        aria-label={t(wishlist.includes(p.id) ? "catalog.removeSavedProduct" : "catalog.saveProduct").replace("{name}", p.name)}
                        className={`absolute end-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full border text-sm shadow-sm transition ${wishlist.includes(p.id) ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[var(--line)] bg-white/90 text-[var(--primary)] hover:border-[var(--primary)]"}`}
                      >♥</button>
                    </div>

                    {/* Text block: fixed rhythm so every card in a row lines up */}
                    <div className="flex flex-1 flex-col pt-3">
                      <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]" dir="auto">{p.brand || categoryLabel(p.category)[lang]}</p>
                      <h3 className="mt-1 line-clamp-2 min-h-[2.5rem] break-words text-sm font-medium leading-5 text-[var(--dark)]" dir="auto">
                        <a href={`/products/${p.id}`} className="hover:text-[var(--primary)]">{p.name}</a>
                      </h3>
                      <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[var(--dark)]/65" aria-label={t("product.rated").replace("{n}", p.rating.toFixed(1))}>
                        {sizeLabel && <><span dir="auto" className="truncate">{sizeLabel}</span><span aria-hidden="true">·</span></>}
                        <span dir="ltr" className="shrink-0 whitespace-nowrap"><span aria-hidden="true" className="text-[var(--primary)]">★</span> {p.rating.toFixed(1)}</span>
                      </p>

                      {/* Price + action pinned to the bottom */}
                      <div className="mt-auto pt-3">
                        {canOrder ? <>
                          <p className="flex flex-wrap items-baseline gap-x-2 text-base font-bold text-[var(--dark)]">
                            <span dir="ltr">{fmt(p.price)}</span>
                            {compareAt !== null && <s dir="ltr" className="text-xs font-normal text-[var(--dark)]/45">{fmt(compareAt)}</s>}
                          </p>
                          <button
                            type="button"
                            onClick={() => addToBag(p)}
                            disabled={!cartReady || outOfStock}
                            aria-label={t("catalog.addToBag").replace("{name}", p.name)}
                            className={`mt-2.5 w-full rounded-full px-4 py-2.5 text-xs font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${wasAdded ? "bg-[var(--dark)]" : "bg-[var(--primary)] hover:bg-[var(--dark)]"}`}
                          >
                            {outOfStock ? t("avail.out") : wasAdded ? t("card.added") : t("card.add")}
                          </button>
                        </> : <div className="flex flex-col gap-2">
                          <a href={`/products/${p.id}`} className="block rounded-full bg-[var(--primary)] px-4 py-2.5 text-center text-xs font-medium text-white transition hover:bg-[var(--dark)]">{t("catalog.viewDetails")}</a>
                          <a href={`/products/${p.id}#enquiry`} className="text-center text-[11px] text-[var(--primary)] underline underline-offset-4">{t("catalog.enquire")}</a>
                        </div>}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            {visibleCount < shown.length && (
              <div className="mt-10 text-center">
                <button type="button" onClick={() => setVisibleCount((count) => count + 12)} className="rounded-full border border-[var(--primary)] px-7 py-3 text-xs text-[var(--primary)] transition hover:bg-[var(--primary)] hover:text-white">{t("catalog.loadMore")}</button>
              </div>
            )}
          </>)}
        </section>

        <section id="brands" className="border-y border-[var(--line)]/60 bg-white/35 py-14 md:py-16">
          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <SectionHeading title={s.brandsTitle} eyebrow="The names you know. The quality you trust."><p className="max-w-xs text-xs font-light leading-6 text-[var(--dark)]/70">Discover the Korean beauty names in our collection. Select a brand to explore.</p></SectionHeading>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
              {carryBrands.map((brand) => (
                <button
                  type="button"
                  key={brand}
                  onClick={() => selectBrand(brand)}
                  aria-label={lang === "ar" ? `عرض منتجات ${brand}` : `View ${brand} products`}
                  className="flex h-24 w-full items-center justify-center rounded-xl border border-transparent bg-white p-3 text-center text-[var(--dark)] transition hover:border-[var(--primary)] hover:text-[var(--primary)] sm:h-28"
                >
                  <BrandLogo brand={brand} />
                </button>
              ))}
              <div className="flex min-h-20 items-center justify-center rounded-xl bg-[var(--card)] px-3 py-4 font-serif text-2xl italic text-[var(--primary)]">and more</div>
            </div>
            <p className="mt-6 text-center text-[10px] font-light leading-5 text-[var(--primary)]">All brand names are trademarks of their respective owners and identify products we sell.</p>
          </div>
        </section>
      </main>
      <SiteFooter s={s} />
      {notice && <div role={notice.kind === "error" ? "alert" : "status"} className="fixed bottom-5 inset-x-4 z-50 mx-auto flex max-w-lg items-start gap-3 rounded-2xl border border-[var(--line)] bg-white p-4 text-xs leading-5 shadow-xl"><div className="flex-1"><p>{notice.text}</p>{notice.showBag && canOrder && <button type="button" onClick={() => { setOpen(true); setNotice(null); }} className="mt-1 text-[var(--primary)] underline underline-offset-4">{t("action.bag")} →</button>}</div><button type="button" onClick={() => setNotice(null)} aria-label={t("action.close")} className="px-2 text-lg">×</button></div>}
      {canOrder && open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setOpen(false)}>
          <aside ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="bag-title" className="flex h-dvh w-full max-w-md flex-col bg-[var(--bg)] p-5 shadow-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between border-b border-[var(--line)] pb-4"><h2 id="bag-title" className="font-serif text-3xl italic text-[var(--primary)]">{checkout && lines.length ? "Your order" : "Your bag"} <span className="font-sans text-xs not-italic">({count})</span></h2><button type="button" onClick={() => setOpen(false)} aria-label="Close bag" className="h-10 w-10 rounded-full border border-[var(--line)] text-xl">×</button></div>
            <div className="min-h-0 flex-1 overflow-y-auto pb-3">
              {!lines.length ? <div className="py-12 text-center"><p className="font-serif text-3xl italic">Your next ritual awaits.</p><p className="mb-6 mt-3 text-xs text-[var(--primary)]">Your shopping bag is currently empty.</p><button type="button" onClick={() => { setOpen(false); document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" }); }} className="rounded-full bg-[var(--primary)] px-6 py-3 text-xs text-white">Explore the collection</button></div> : <div className="space-y-3">{lines.map(({ p, qty }) => <div key={p.id} className="flex gap-3 rounded-xl bg-[var(--card)]/60 p-3"><img src={p.image} alt={p.name} className="h-20 w-16 rounded-lg bg-white p-1 object-contain" /><div className="min-w-0 flex-1"><p className="text-[9px] uppercase tracking-widest text-[var(--primary)]">{p.brand}</p><p className="mt-0.5 text-xs font-medium leading-5">{p.name}</p><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-xs">{fmt(p.price * qty)}</span><div className="flex items-center gap-2 text-xs"><button type="button" disabled={placingOrder} onClick={() => setQty(p.id, qty - 1)} aria-label={`Decrease quantity of ${p.name}`} className="h-7 w-7 rounded-full border border-[var(--line)] bg-white">−</button><span aria-label={`Quantity ${qty}`}>{qty}</span><button type="button" disabled={placingOrder || qty >= 99} onClick={() => setQty(p.id, qty + 1)} aria-label={`Increase quantity of ${p.name}`} className="h-7 w-7 rounded-full border border-[var(--line)] bg-white disabled:opacity-40">+</button></div></div><button type="button" disabled={placingOrder} onClick={() => setQty(p.id, 0)} aria-label={`Remove ${p.name} from bag`} className="mt-2 text-[10px] text-[var(--primary)] underline">Remove</button></div></div>)}</div>}
              {checkout && !!lines.length && <form id="order-form" onSubmit={placeOrder} className="mt-5 space-y-3 border-t border-[var(--line)] pt-5"><button type="button" onClick={() => setCheckout(false)} className="mb-2 text-xs text-[var(--primary)]">← Back to bag</button><label className="block text-xs">Full name<input name="name" required maxLength={120} autoComplete="name" className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm" /></label><label className="block text-xs">Email address<input name="email" type="email" required maxLength={254} autoComplete="email" className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm" /></label><label className="block text-xs">Delivery address<textarea name="address" required maxLength={1500} rows={3} autoComplete="street-address" placeholder="Building, street, city / emirate" className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm" /></label><p className="text-[11px] leading-5 text-[var(--dark)]/70">This sends an order request to Glova. No online payment is taken.</p>{orderError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{orderError}</p>}</form>}
            </div>
            {!!lines.length && <div className="border-t border-[var(--line)] pt-4"><div className="mb-4 flex justify-between text-sm font-medium"><span>Items total</span><span>{fmt(total)}</span></div>{checkout ? <button type="submit" form="order-form" disabled={placingOrder} className="w-full rounded-full bg-[var(--dark)] py-3.5 text-sm text-white disabled:opacity-60">{placingOrder ? "Submitting order…" : "Submit order request"}</button> : <button type="button" onClick={() => setCheckout(true)} className="w-full rounded-full bg-[var(--primary)] py-3.5 text-sm text-white">Continue to order →</button>}</div>}
          </aside>
        </div>
      )}
    </div>
  );
}
