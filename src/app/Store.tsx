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

type Cart = Record<number, number>;
type Notice = {
  text: string;
  kind: "info" | "success" | "error";
  /** Sticky notices (payment results) stay until the customer closes them. */
  sticky?: boolean;
  /** Set when the customer returns from Stripe: the text follows the site language. */
  code?: "paid" | "canceled";
};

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

/** Thin bronze line icons for the four "About Glova" highlight cards, in order. */
const FEATURE_ICONS: ReactNode[] = [
  <>
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
  </>,
  <>
    <path d="M20 12.5 12.5 20a2 2 0 0 1-2.8 0L4 14.3V4h10.3L20 9.7a2 2 0 0 1 0 2.8Z" />
    <circle cx="8" cy="8" r="1.2" />
  </>,
  <>
    <rect x="3" y="4" width="18" height="13" rx="2" />
    <path d="M8 21h8M12 17v4M8.5 10.5l2.2 2.2 4.8-4.8" />
  </>,
  <path d="m12 3 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3Z" />,
];

/** What retailers and distributors get, shown beside the enquiry form. */
const PARTNER_POINTS: { en: string; ar: string }[] = [
  { en: "Skincare, hair care and sun care from one supplier.", ar: "العناية بالبشرة والشعر وواقي الشمس من مورد واحد." },
  { en: "Stocked in our own Dubai warehouse, so orders ship fast.", ar: "مخزون في مستودعنا بدبي، فتُشحن الطلبات بسرعة." },
  { en: "Strong value for retailers and distributors.", ar: "قيمة ممتازة لتجار التجزئة والموزعين." },
];

/** Visa, Mastercard and Apple Pay marks shown next to the card payment option. */
function CardBadges() {
  const badge = "flex h-6 min-w-[34px] items-center justify-center rounded border border-[var(--line)] bg-white px-1 text-[8px] font-bold leading-none";
  return (
    <>
      <span className={badge} style={{ color: "#1a1f71", fontStyle: "italic" }}>VISA</span>
      <span className={badge}>
        <svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true"><circle cx="8" cy="7" r="6" fill="#eb001b" /><circle cx="14" cy="7" r="6" fill="#f79e1b" fillOpacity="0.9" /></svg>
      </span>
      <span className={badge} style={{ color: "#111111", letterSpacing: "-0.02em" }}>Apple Pay</span>
    </>
  );
}

function SectionHeading({
  title,
  eyebrow,
  children,
  titleClass,
  stackUntilXl = false,
}: {
  title: string;
  eyebrow?: string;
  children?: ReactNode;
  /** Replaces the default title size, e.g. to keep one title on a single line. */
  titleClass?: string;
  /** Keeps the controls under the title until there is room for both side by side. */
  stackUntilXl?: boolean;
}) {
  return (
    <div className={`mb-8 flex flex-col justify-between gap-5 border-b border-[var(--line)] pb-6 ${stackUntilXl ? "xl:flex-row xl:items-end xl:gap-4" : "md:flex-row md:items-end"}`}>
      <div>
        {eyebrow && <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)]">{eyebrow}</p>}
        <h2 className={`font-serif italic leading-tight text-[var(--primary)] ${titleClass ?? "text-4xl sm:text-5xl"}`}>{title}</h2>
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
  const [showSaved, setShowSaved] = useState(false);
  const [concern, setConcern] = useState<ConcernId | null>(null);
  const [cart, setCart] = useState<Cart>({});
  const [cartReady, setCartReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  /** Cash on Delivery is the safe default: it works before the Stripe key is added. */
  const [payment, setPayment] = useState<"card" | "cod">("cod");
  const [cardNotice, setCardNotice] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [enquiryStatus, setEnquiryStatus] = useState("");
  const [enquiryBusy, setEnquiryBusy] = useState(false);
  /** Prices, Add to Bag and the shopping bag are on when the env flag or the dashboard setting is on. */
  const orderingActive = canOrder || s.enableOrdering === "true";
  /** Product just added to the bag: its card button shows "✓ Added" for a moment. */
  const [addedId, setAddedId] = useState<number | null>(null);
  const addedTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(addedTimer.current), []);
  const panelRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const fmt = (amount: number) => `${s.currency}${(amount / 100).toFixed(2)}`;
  /** The card option is shown unless it was switched off in the dashboard. */
  const cardVisible = s.enableCardPayment !== "false";
  const payByCard = cardVisible && payment === "card";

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
  }, [products]);

  useEffect(() => {
    try { localStorage.setItem("glova_wishlist", JSON.stringify(wishlist)); } catch { /* Storage may be unavailable. */ }
  }, [wishlist]);

  useEffect(() => { setVisibleCount(12); }, [cat, brandFilter, query, sort, showSaved, concern]);

  useEffect(() => {
    if (!notice || notice.kind === "error" || notice.sticky) return;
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

  // Customers come back from Stripe to /?paid=1 or /?canceled=1; product pages link to the bag with /#bag.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paid = params.get("paid") === "1";
    const canceled = params.get("canceled") === "1";
    // "Proceed to Order" on a product page sends the customer straight to the payment step.
    const checkoutNow = params.get("checkout") === "1";
    if (checkoutNow) {
      setOpen(true);
      setCheckout(true);
    }
    if (paid) {
      try { localStorage.removeItem("glova_cart"); } catch { /* Storage may be unavailable. */ }
      setCart({});
      setNotice({ kind: "success", sticky: true, code: "paid", text: "" });
    } else if (canceled) {
      setNotice({ kind: "info", sticky: true, code: "canceled", text: "" });
    }
    if (paid || canceled || checkoutNow) window.history.replaceState(null, "", window.location.pathname);
    if (window.location.hash === "#bag") {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      setOpen(true);
    }
  }, []);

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
      setNotice({ kind: "error", text: `${product.name} is out of stock. Please send an enquiry for availability.` });
      return;
    }
    if ((cart[product.id] || 0) >= 99) {
      setNotice({ kind: "error", text: "For quantities above 99, please contact Glova for a wholesale enquiry." });
      return;
    }
    setQty(product.id, (cart[product.id] || 0) + 1);
    window.clearTimeout(addedTimer.current);
    setAddedId(product.id);
    addedTimer.current = window.setTimeout(() => setAddedId(null), 1600);
    setNotice({ kind: "info", text: `${product.name} added to your bag.` });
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
      setNotice({ kind: "info", text: current.includes(product.id) ? `${product.name} removed from saved products.` : `${product.name} saved for later.` });
      return next;
    });
    window.dispatchEvent(new Event(WISHLIST_EVENT));
  }

  /** Header search icon: open the catalogue and focus its field. */
  function focusSearch() {
    setShowSaved(false);
    document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" });
    window.setTimeout(() => searchRef.current?.focus(), 450);
  }

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!orderingActive || placingOrder || !lines.length) return;
    const form = new FormData(event.currentTarget);
    const payload = { name: form.get("name"), email: form.get("email"), address: form.get("address"), items: lines.map(({ p, qty }) => ({ id: p.id, qty })) };
    setPlacingOrder(true);
    setOrderError("");
    setCardNotice(false);
    try {
      // Card payments go to Stripe Checkout; Cash on Delivery goes straight to the orders table.
      const response = await fetch(payByCard ? "/api/checkout/stripe" : "/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        // The Stripe key is not set yet: invite the customer to finish with Cash on Delivery instead.
        if (payByCard && data.code === "STRIPE_NOT_CONFIGURED") setCardNotice(true);
        else setOrderError(data.error || "We couldn't save your order. Please try again.");
        return;
      }
      if (payByCard) {
        // The bag is cleared once the customer returns from Stripe with ?paid=1.
        if (typeof data.url === "string" && /^https:\/\//.test(data.url)) {
          window.location.href = data.url;
          return;
        }
        setOrderError("We couldn't open the secure card payment. Please choose Cash on Delivery or try again.");
        return;
      }
      setCart({});
      setCheckout(false);
      setOpen(false);
      setNotice({ kind: "success", text: `Thank you! Order #${data.id} received. Total: ${fmt(data.total)}. ${pick("Payment: Cash on Delivery.", "الدفع: عند الاستلام.")}` });
    } catch {
      setOrderError("Connection interrupted. Please try again before leaving this page.");
    } finally { setPlacingOrder(false); }
  }

  async function submitEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enquiryBusy) return;
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    setEnquiryBusy(true);
    setEnquiryStatus("");
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          phone: form.get("phone") || "",
          type: form.get("type") || "general",
          subject: form.get("subject"),
          message: form.get("message"),
        }),
      });
      const data = await response.json();
      if (response.ok) {
        formEl.reset();
        setEnquiryStatus("Thank you. Your enquiry has been sent to Glova.");
      } else {
        setEnquiryStatus(data.error || "Your enquiry could not be sent. Please try again.");
      }
    } catch {
      setEnquiryStatus("We couldn't connect. Please try again shortly.");
    } finally {
      setEnquiryBusy(false);
    }
  }

  const vars = { "--primary": s.primaryColor, "--dark": s.darkColor, "--bg": s.bgColor, "--card": s.cardColor, "--line": s.borderColor } as CSSProperties;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--dark)]" style={vars}>
      <a href="#main-content" className="skip-link">{t("skip.link")}</a>

      <SiteHeader
        brandName={s.brandName}
        logoUrl={s.logoUrl}
        announcement={s.announcement}
        canOrder={orderingActive}
        bagCount={count}
        onOpenBag={() => setOpen(true)}
        savedActive={showSaved}
        onSaved={() => { setShowSaved(true); document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" }); }}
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
                {pick(s.heroEyebrow, s.heroEyebrowAr) && (
                  <p className="mb-2.5 text-[10px] font-medium uppercase tracking-[0.25em] text-[#dfc1b5] sm:mb-3 sm:text-[11px]">{pick(s.heroEyebrow, s.heroEyebrowAr)}</p>
                )}
                <h1 className="line-clamp-2 font-serif text-2xl italic leading-tight drop-shadow-sm sm:text-3xl md:text-4xl lg:text-[2.75rem]">{pick(s.heroTitle, s.heroTitleAr)}</h1>
                {pick(s.heroSubtitle, s.heroSubtitleAr) && (
                  <p className="mt-3 hidden max-w-lg text-sm leading-6 text-[#fdf0eb]/85 sm:line-clamp-2 md:mx-0">{pick(s.heroSubtitle, s.heroSubtitleAr)}</p>
                )}
                <div className="mt-4 flex flex-nowrap items-center justify-center gap-2.5 sm:mt-5 sm:gap-3 md:justify-start">
                  <a href="#shop" className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[var(--primary)] px-4 py-2.5 text-[11px] font-medium text-white shadow-lg shadow-black/20 transition hover:bg-[#fdf0eb] hover:text-[var(--dark)] sm:px-6 sm:py-3 sm:text-xs">
                    {pick(s.heroButton, s.heroButtonAr)}<span aria-hidden="true" className="hidden sm:inline-block rtl:-scale-x-100">→</span>
                  </a>
                  {pick(s.heroSecondaryButton, s.heroSecondaryButtonAr) && (
                    <a href="#contact" className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-[#fdf0eb]/70 px-4 py-2.5 text-[11px] font-medium text-[#fdf0eb] backdrop-blur-sm transition hover:bg-[#fdf0eb] hover:text-[var(--dark)] sm:px-6 sm:py-3 sm:text-xs">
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

        <section id="shop" className="mx-auto max-w-6xl px-5 py-14 sm:px-6 md:py-20">
          <SectionHeading title={s.shopTitle} eyebrow="Your everyday beauty rituals" titleClass="text-3xl sm:text-4xl md:whitespace-nowrap lg:text-[2.6rem]" stackUntilXl>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <label className="relative"><span className="sr-only">Search products or brands</span><input ref={searchRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the collection..." className="w-full rounded-full border border-[var(--line)] bg-white px-5 py-2.5 text-xs outline-none focus:border-[var(--primary)] sm:w-52 xl:w-44" /></label>
              <label><span className="sr-only">Filter by brand</span><select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} className="w-full max-w-full rounded-full border border-[var(--line)] bg-white px-4 py-2.5 text-xs outline-none focus:border-[var(--primary)] sm:w-40 xl:w-32"><option value="All">All brands</option>{brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}</select></label>
              <label><span className="sr-only">Sort products</span><select value={sort} onChange={(e) => setSort(e.target.value)} className="w-full max-w-full rounded-full border border-[var(--line)] bg-white px-4 py-2.5 text-xs outline-none focus:border-[var(--primary)] sm:w-44 xl:w-36"><option value="featured">Featured</option><option value="name">Name A–Z</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="rating">Top rated</option></select></label>
            </div>
          </SectionHeading>
          <div className="mb-6 flex flex-wrap gap-2" aria-label="Product categories">
            {cats.map((c) => <button type="button" key={c} onClick={() => { setCat(c); setShowSaved(false); }} aria-pressed={cat === c && !showSaved} className={`rounded-full px-4 py-2 text-[11px] transition ${cat === c && !showSaved ? "bg-[var(--dark)] text-white" : "bg-[var(--card)] hover:bg-[var(--line)]/60"}`}>{c === "All" ? "All products" : c}</button>)}
            <button type="button" onClick={() => setShowSaved(true)} aria-pressed={showSaved} className={`rounded-full px-4 py-2 text-[11px] transition ${showSaved ? "bg-[var(--dark)] text-white" : "bg-[var(--card)] hover:bg-[var(--line)]/60"}`}>Saved ({wishlist.length})</button>
          </div>
          <div className="mb-6 flex items-center justify-between text-[11px] text-[var(--primary)]"><p aria-live="polite">Showing {visibleProducts.length} of {shown.length} {shown.length === 1 ? "product" : "products"}{brandFilter !== "All" ? ` · ${brandFilter}` : ""}{showSaved ? " · Saved" : ""}</p><div className="flex flex-wrap items-center gap-3">{activeConcern && <button type="button" onClick={() => setConcern(null)} aria-label={t("concern.clear")} className="inline-flex items-center gap-2 rounded-full bg-[var(--primary)] px-3 py-1.5 text-[11px] text-white">{t("concern.filter")}: {activeConcern.label[lang]} <span aria-hidden="true">×</span></button>}{hasFilters && <button type="button" onClick={resetFilters} className="underline underline-offset-4">Clear filters</button>}</div></div>
          {shown.length === 0 ? (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--card)] px-6 py-12 text-center">
              <h3 className="font-serif text-3xl italic">A little more beauty is on its way.</h3>
              <p className="mx-auto mb-5 mt-3 max-w-md text-sm font-light leading-6">{showSaved ? "You have not saved any products yet. Tap the heart on a product to save it here." : "No products match this selection. Browse the full collection or contact us for availability and wholesale enquiries."}</p>
              <div className="flex flex-wrap justify-center gap-4 text-xs"><button type="button" onClick={resetFilters} className="rounded-full bg-[var(--dark)] px-6 py-3 text-white">View all products</button><a href="#contact" className="rounded-full border border-[var(--primary)] px-6 py-3 text-[var(--primary)]">Contact Glova</a></div>
            </div>
          ) : (<>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
              {visibleProducts.map((p) => (
                <article key={p.id} className="group relative flex h-full min-w-0 flex-col rounded-2xl border border-[#dfc1b5]/60 bg-white p-3.5 shadow-xs transition hover:shadow-md">
                  <button type="button" onClick={() => toggleWishlist(p)} aria-pressed={wishlist.includes(p.id)} aria-label={`${wishlist.includes(p.id) ? "Remove" : "Save"} ${p.name}`} className={`absolute right-5 top-5 z-10 flex h-9 w-9 items-center justify-center rounded-full border text-base shadow-sm transition ${wishlist.includes(p.id) ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[var(--line)] bg-white/90 text-[var(--primary)] hover:border-[var(--primary)]"}`}>♥</button>
                  <a href={`/products/${p.id}`} className="relative mb-3 flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-[#fbf6f4] p-3 sm:p-4" aria-label={`View ${p.brand} ${p.name}`}>
                    {p.badge && <span className="absolute left-3 top-3 z-10 rounded-full bg-[var(--primary)] px-2.5 py-1 text-[9px] uppercase tracking-wider text-white">{p.badge}</span>}
                    {p.lifestyleImage ? <>
                      <img src={p.lifestyleImage} alt={`Woman using ${p.brand} ${p.name}`} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105 group-hover:opacity-0" />
                      <img src={p.image} alt="" aria-hidden="true" loading="lazy" decoding="async" className="relative h-full w-full scale-95 object-contain opacity-0 transition duration-700 group-hover:scale-100 group-hover:opacity-100" />
                    </> : <img src={p.image} alt={`${p.brand} ${p.name}`} loading="lazy" decoding="async" className="h-full w-full object-contain transition duration-500 group-hover:scale-105" />}
                  </a>
                  <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-[var(--primary)]">{p.brand || p.category}</p>
                  <h3 className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-5"><a href={`/products/${p.id}`} className="hover:text-[var(--primary)]">{p.name}</a></h3>
                  <p className="mt-1.5 line-clamp-2 min-h-[2rem] text-xs font-light leading-4 text-[#2e1520]/70">{p.description}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[var(--primary)]" aria-label={`Rated ${p.rating} out of 5`}>
                    {p.size && <span dir="auto">{p.size}</span>}
                    {p.size && <span aria-hidden="true">·</span>}
                    <span aria-hidden="true">★</span>
                    <span className="text-[var(--dark)]">{p.rating.toFixed(1)}</span>
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--dark)]/70">{p.stock === 0 ? "Out of stock" : p.stock !== null ? `${p.stock} available` : "Available on request"}</p>
                  <div className="mt-auto pt-3">
                    {orderingActive ? <>
                      <span className="block text-sm font-semibold tabular-nums sm:text-base" dir="ltr">{fmt(p.price)}</span>
                      <button type="button" onClick={() => addToBag(p)} disabled={!cartReady || p.stock === 0} aria-label={`Add ${p.name} to bag`} className={`mt-2 w-full rounded-full px-4 py-2.5 text-xs font-medium text-white transition disabled:opacity-50 ${addedId === p.id ? "bg-[#2e1520]" : "bg-[#9a5d52] hover:bg-[#2e1520]"}`}>
                        {addedId === p.id ? pick("✓ Added", "✓ تمت الإضافة") : pick("Add to Bag", "أضف إلى السلة")}
                      </button>
                    </> : <span className="flex items-center gap-2">
                      <a href={`/products/${p.id}`} className="rounded-full border border-[var(--line)] px-3 py-2 text-[10px] text-[var(--primary)] transition hover:border-[var(--primary)] sm:px-4 sm:text-[11px]">View details</a>
                      <a href={`/products/${p.id}#enquiry`} className="rounded-full px-2 py-2 text-[10px] text-[var(--primary)] underline underline-offset-4 sm:text-[11px]">Enquire</a>
                    </span>}
                  </div>
                </article>
              ))}
            </div>
            {visibleCount < shown.length && (
              <div className="mt-10 text-center">
                <button type="button" onClick={() => setVisibleCount((count) => count + 12)} className="rounded-full border border-[var(--primary)] px-7 py-3 text-xs text-[var(--primary)] transition hover:bg-[var(--primary)] hover:text-white">Load more products</button>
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

        <section id="about" className="mx-auto max-w-6xl px-5 py-14 sm:px-6 md:py-20">
          <SectionHeading title={s.aboutTitle} eyebrow="Local roots. Korean beauty." />
          <div className="grid items-start gap-10 lg:grid-cols-2 lg:gap-14">
            <div>
              <p className="mb-9 text-sm font-light leading-7">{s.aboutText}</p>
              <div className="grid grid-cols-2 gap-y-6 border-y border-[var(--line)] py-6 sm:grid-cols-4">
                {[[s.stat1Num, s.stat1Label], [s.stat2Num, s.stat2Label], [s.stat3Num, s.stat3Label], [s.stat4Num, s.stat4Label]].map(([num, label], i) => <div key={i} className={`text-center ${i > 0 ? "sm:border-l sm:border-[var(--line)]" : ""}`}><p className="font-serif text-4xl italic text-[var(--primary)]">{num}</p><p className="mt-1 text-[10px]">{label}</p></div>)}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                [pick(s.feature1Title, s.feature1TitleAr), pick(s.feature1Text, s.feature1TextAr)],
                [pick(s.feature2Title, s.feature2TitleAr), pick(s.feature2Text, s.feature2TextAr)],
                [pick(s.feature3Title, s.feature3TitleAr), pick(s.feature3Text, s.feature3TextAr)],
                [pick(s.feature4Title, s.feature4TitleAr), pick(s.feature4Text, s.feature4TextAr)],
              ].map(([title, text], i) => (
                <div key={i} className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-6 shadow-xs">
                  <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#f4e2db] text-[#9a5d52]" aria-hidden="true">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      {FEATURE_ICONS[i]}
                    </svg>
                  </span>
                  <h3 className="text-sm font-medium text-[#2e1520]">{title}</h3>
                  <p className="mt-2 text-xs font-light leading-6 text-[#2e1520]/75">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="contact" className="border-t border-[var(--line)]/60 bg-white/30 py-14 md:py-20">
          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <SectionHeading title={s.findUsTitle} eyebrow="A little closer to your next ritual" />
            <div className="grid gap-4 sm:grid-cols-2">
              {[[s.amazonUrl, "Amazon.ae", "Visit our store"], [s.carrefourUrl, "Carrefour", "View on Carrefour"]].filter(([url]) => !!url).map(([url, name, label]) => <a key={name} href={url} target="_blank" rel="noreferrer" className="block rounded-2xl border border-transparent bg-[var(--card)] p-7 transition hover:border-[var(--primary)]"><p className="mb-4 text-[9px] uppercase tracking-[0.25em] text-[var(--primary)]">Available on / Marketplace</p><p className="mb-2 font-serif text-4xl italic text-[var(--primary)]">{name}</p><span className="flex items-center justify-between text-xs">{label}<span aria-hidden="true">↗</span></span></a>)}
            </div>
            <div className="mt-8 grid gap-6 lg:grid-cols-3 lg:gap-8">
              <div className="flex h-full flex-col rounded-2xl border border-[#dfc1b5]/60 bg-[#f4e2db] p-6 shadow-xs sm:p-8 lg:order-2">
                <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)] rtl:tracking-normal">{pick("For retailers & distributors", "للتجار والموزعين")}</p>
                <h3 className="font-serif text-3xl italic leading-tight text-[var(--primary)]">{pick(s.partnerTitle, s.partnerTitleAr)}</h3>
                <p className="mt-3 text-sm font-light leading-7 text-[var(--dark)]">{pick(s.partnerText, s.partnerTextAr)}</p>
                <ul className="mt-6 space-y-3 border-t border-[#dfc1b5]/60 pt-5 text-xs leading-5">
                  {PARTNER_POINTS.map((point) => (
                    <li key={point.en} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-white" aria-hidden="true">
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                      </span>
                      <span>{point[lang]}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-6 shadow-xs sm:p-8 lg:order-1 lg:col-span-2">
                <h3 className="mb-2 font-serif text-3xl italic text-[var(--primary)]">Send an enquiry</h3>
                <p className="mb-5 text-xs font-light leading-6">Ask about availability, wholesale pricing, or a product you cannot find.</p>
                <form onSubmit={submitEnquiry} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs">Full name<input name="name" required maxLength={120} autoComplete="name" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
                    <label className="block text-xs">Email<input name="email" type="email" required maxLength={254} autoComplete="email" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs">Phone (optional)<input name="phone" maxLength={60} autoComplete="tel" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
                    <label className="block text-xs">Enquiry type<select name="type" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm"><option value="general">General</option><option value="wholesale">Wholesale / retail</option></select></label>
                  </div>
                  <label className="block text-xs">Subject<input name="subject" required maxLength={180} className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
                  <label className="block text-xs">Message<textarea name="message" required maxLength={4000} rows={4} className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
                  <button type="submit" disabled={enquiryBusy} className="rounded-full bg-[var(--dark)] px-6 py-3 text-xs text-white disabled:opacity-60">{enquiryBusy ? "Sending…" : "Send enquiry"}</button>
                  {enquiryStatus && <p role="status" className="text-xs text-[var(--primary)]">{enquiryStatus}</p>}
                </form>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter s={s} />

      {notice && <div role={notice.kind === "error" ? "alert" : "status"} className="fixed bottom-5 inset-x-4 z-50 mx-auto flex max-w-lg items-start gap-3 rounded-2xl border border-[var(--line)] bg-white p-4 text-xs leading-5 shadow-xl"><div className="flex-1"><p>{notice.code === "paid" ? pick("Thank you! Your card payment was successful and your order is confirmed. We will contact you shortly to arrange delivery.", "شكراً لك! تمت عملية الدفع بالبطاقة بنجاح وتأكيد طلبك. سنتواصل معك قريباً لترتيب التوصيل.") : notice.code === "canceled" ? pick("No payment was taken. Your bag is saved, so you can choose Cash on Delivery or try your card again.", "لم يُخصم أي مبلغ. سلتك محفوظة، يمكنك اختيار الدفع عند الاستلام أو المحاولة بالبطاقة مجدداً.") : notice.text}</p>{notice.kind === "info" && <button type="button" onClick={() => { setOpen(true); setNotice(null); }} className="mt-1 text-[var(--primary)] underline underline-offset-4">View bag →</button>}</div><button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notification" className="px-2 text-lg">×</button></div>}

      {orderingActive && open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setOpen(false)}>
          <aside ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="bag-title" className="flex h-dvh w-full max-w-md flex-col bg-[var(--bg)] p-5 shadow-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between border-b border-[var(--line)] pb-4"><h2 id="bag-title" className="font-serif text-3xl italic text-[var(--primary)]">{checkout && lines.length ? "Your order" : "Your bag"} <span className="font-sans text-xs not-italic">({count})</span></h2><button type="button" onClick={() => setOpen(false)} aria-label="Close bag" className="h-10 w-10 rounded-full border border-[var(--line)] text-xl">×</button></div>
            <div className="min-h-0 flex-1 overflow-y-auto pb-3">
              {!lines.length ? <div className="py-12 text-center"><p className="font-serif text-3xl italic">Your next ritual awaits.</p><p className="mb-6 mt-3 text-xs text-[var(--primary)]">Your shopping bag is currently empty.</p><button type="button" onClick={() => { setOpen(false); document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" }); }} className="rounded-full bg-[var(--primary)] px-6 py-3 text-xs text-white">Explore the collection</button></div> : <div className="space-y-3">{lines.map(({ p, qty }) => <div key={p.id} className="flex gap-3 rounded-xl bg-[var(--card)]/60 p-3"><img src={p.image} alt={p.name} className="h-20 w-16 rounded-lg bg-white p-1 object-contain" /><div className="min-w-0 flex-1"><p className="text-[9px] uppercase tracking-widest text-[var(--primary)]">{p.brand}</p><p className="mt-0.5 text-xs font-medium leading-5">{p.name}</p><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-xs">{fmt(p.price * qty)}</span><div className="flex items-center gap-2 text-xs"><button type="button" disabled={placingOrder} onClick={() => setQty(p.id, qty - 1)} aria-label={`Decrease quantity of ${p.name}`} className="h-7 w-7 rounded-full border border-[var(--line)] bg-white">−</button><span aria-label={`Quantity ${qty}`}>{qty}</span><button type="button" disabled={placingOrder || qty >= 99} onClick={() => setQty(p.id, qty + 1)} aria-label={`Increase quantity of ${p.name}`} className="h-7 w-7 rounded-full border border-[var(--line)] bg-white disabled:opacity-40">+</button></div></div><button type="button" disabled={placingOrder} onClick={() => setQty(p.id, 0)} aria-label={`Remove ${p.name} from bag`} className="mt-2 text-[10px] text-[var(--primary)] underline">Remove</button></div></div>)}</div>}
              {checkout && !!lines.length && (
                <form id="order-form" onSubmit={placeOrder} className="mt-5 space-y-3 border-t border-[var(--line)] pt-5">
                  <button type="button" onClick={() => setCheckout(false)} className="mb-2 text-xs text-[var(--primary)]">{pick("← Back to bag", "→ العودة إلى السلة")}</button>
                  {cardVisible && (
                    <fieldset className="space-y-2">
                      <legend className="mb-2 text-xs font-medium">{pick("Payment method", "طريقة الدفع")}</legend>
                      <label className={`flex cursor-pointer items-center gap-3 rounded-xl border bg-white p-3 text-xs transition ${payment === "card" ? "border-[var(--primary)] ring-1 ring-[var(--primary)]" : "border-[var(--line)]"}`}>
                        <input type="radio" name="payment" value="card" checked={payment === "card"} onChange={() => { setPayment("card"); setCardNotice(false); }} className="h-4 w-4 accent-[#9a5d52]" />
                        <span className="flex-1 font-medium">{pick("Pay by Card / Apple Pay", "الدفع بالبطاقة / Apple Pay")}</span>
                        <CardBadges />
                      </label>
                      <label className={`flex cursor-pointer items-center gap-3 rounded-xl border bg-white p-3 text-xs transition ${payment === "cod" ? "border-[var(--primary)] ring-1 ring-[var(--primary)]" : "border-[var(--line)]"}`}>
                        <input type="radio" name="payment" value="cod" checked={payment === "cod"} onChange={() => { setPayment("cod"); setCardNotice(false); }} className="h-4 w-4 accent-[#9a5d52]" />
                        <span className="flex-1 font-medium">{pick("Cash on Delivery", "الدفع عند الاستلام")}</span>
                      </label>
                    </fieldset>
                  )}
                  {cardNotice && (
                    <div role="alert" className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--card)]/60 p-3 text-xs leading-5">
                      <p className="font-medium text-[var(--dark)]">{pick("Online card payment is being activated shortly. Please choose Cash on Delivery to complete your order right now.", "الدفع بالبطاقة قيد التفعيل قريباً. يرجى اختيار «الدفع عند الاستلام» لإتمام طلبك الآن.")}</p>
                      <p className="text-[var(--dark)]/70" dir={lang === "ar" ? "ltr" : "rtl"}>{lang === "ar" ? "Online card payment is being activated shortly. Please choose Cash on Delivery to complete your order right now." : "الدفع بالبطاقة قيد التفعيل قريباً. يرجى اختيار «الدفع عند الاستلام» لإتمام طلبك الآن."}</p>
                      <button type="button" onClick={() => { setPayment("cod"); setCardNotice(false); }} className="rounded-full bg-[var(--dark)] px-4 py-2 text-xs font-medium text-white transition hover:opacity-90">{pick("Switch to Cash on Delivery", "التبديل إلى الدفع عند الاستلام")}</button>
                    </div>
                  )}
                  <label className="block text-xs">{pick("Full name", "الاسم الكامل")}<input name="name" required maxLength={120} autoComplete="name" className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm" /></label>
                  <label className="block text-xs">{pick("Email address", "البريد الإلكتروني")}<input name="email" type="email" required maxLength={254} autoComplete="email" dir="ltr" className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm" /></label>
                  <label className="block text-xs">{pick("Delivery address", "عنوان التوصيل")}<textarea name="address" required maxLength={1500} rows={3} autoComplete="street-address" placeholder={pick("Building, street, city / emirate", "المبنى، الشارع، المدينة / الإمارة")} className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm" /></label>
                  <p className="text-[11px] leading-5 text-[var(--dark)]/70">{payByCard ? pick("You will be redirected to Stripe's secure checkout to pay by card or Apple Pay.", "سيتم تحويلك إلى صفحة Stripe الآمنة للدفع بالبطاقة أو Apple Pay.") : pick("Pay in cash when your order is delivered. No online payment is taken.", "ادفع نقداً عند استلام طلبك. لا يُحصَّل أي مبلغ إلكترونياً.")}</p>
                  {orderError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{orderError}</p>}
                </form>
              )}
            </div>
            {!!lines.length && <div className="border-t border-[var(--line)] pt-4"><div className="mb-4 flex justify-between text-sm font-medium"><span>Items total</span><span>{fmt(total)}</span></div>{checkout ? <button type="submit" form="order-form" disabled={placingOrder} className="w-full rounded-full bg-[var(--dark)] py-3.5 text-sm text-white disabled:opacity-60">{placingOrder ? pick("Please wait…", "يرجى الانتظار…") : payByCard ? `${pick("Pay", "ادفع")} ${fmt(total)} ${pick("by Card", "بالبطاقة")}` : pick("Place Order · Cash on Delivery", "تأكيد الطلب · الدفع عند الاستلام")}</button> : <button type="button" onClick={() => setCheckout(true)} className="w-full rounded-full bg-[var(--primary)] py-3.5 text-sm text-white">Continue to order →</button>}</div>}
          </aside>
        </div>
      )}
    </div>
  );
}
