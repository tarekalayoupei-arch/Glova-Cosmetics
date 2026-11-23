"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import type { Product } from "@/lib/products";
import type { SiteSettings } from "@/lib/settings";
import { useLang, whatsappLink } from "@/lib/i18n";

type Cart = Record<number, number>;
type Notice = { text: string; kind: "info" | "success" | "error" };
const normalizeBrand = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

function SectionHeading({ title, eyebrow, children }: { title: string; eyebrow?: string; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col justify-between gap-5 border-b border-[var(--line)] pb-6 md:flex-row md:items-end">
      <div>
        {eyebrow && <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)]">{eyebrow}</p>}
        <h2 className="font-serif text-4xl italic leading-tight text-[var(--primary)] sm:text-5xl">{title}</h2>
      </div>
      {children}
    </div>
  );
}

export default function Store({ products, s, canOrder }: { products: Product[]; s: SiteSettings; canOrder: boolean }) {
  const { lang, dir, t, setLang } = useLang(s.arabicEnabled !== "false");
  const ar = lang === "ar";
  const [cat, setCat] = useState("All");
  const [brandFilter, setBrandFilter] = useState("All");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("featured");
  const [visibleCount, setVisibleCount] = useState(12);
  const [wishlist, setWishlist] = useState<number[]>([]);
  const [showSaved, setShowSaved] = useState(false);
  const [cart, setCart] = useState<Cart>({});
  const [cartReady, setCartReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [email, setEmail] = useState("");
  const [sub, setSub] = useState("");
  const [submittingEmail, setSubmittingEmail] = useState(false);
  const [enquiryStatus, setEnquiryStatus] = useState("");
  const [enquiryBusy, setEnquiryBusy] = useState(false);
  const panelRef = useRef<HTMLElement>(null);

  const productName = (p: Product) => (ar && p.nameAr ? p.nameAr : p.name);
  const productBadge = (p: Product) => (ar && p.badgeAr ? p.badgeAr : p.badge);
  const productDescription = (p: Product) => (ar && p.descriptionAr ? p.descriptionAr : p.description);
  const fmt = (amount: number) => `${s.currency}${(amount / 100).toFixed(2)}`;

  useEffect(() => {
    if (!canOrder) return;
    try {
      const saved: unknown = JSON.parse(localStorage.getItem("glova_cart") || "{}");
      const restored: Cart = {};
      if (saved && typeof saved === "object" && !Array.isArray(saved)) {
        for (const [key, qty] of Object.entries(saved)) {
          const id = Number(key);
          if (Number.isInteger(id) && products.some((p) => p.id === id) && typeof qty === "number" && Number.isInteger(qty) && qty > 0) restored[id] = Math.min(qty, 99);
        }
      }
      setCart(restored);
    } catch { /* Blocked storage must not break the store. */ }
    setCartReady(true);
  }, [canOrder, products]);

  useEffect(() => {
    if (!canOrder || !cartReady) return;
    try { localStorage.setItem("glova_cart", JSON.stringify(cart)); } catch { /* Storage may be unavailable. */ }
  }, [canOrder, cart, cartReady]);

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem("glova_wishlist") || "[]");
      if (Array.isArray(saved)) setWishlist(saved.filter((id): id is number => typeof id === "number" && products.some((p) => p.id === id)));
    } catch { /* Storage may be unavailable. */ }
  }, [products]);

  useEffect(() => {
    try { localStorage.setItem("glova_wishlist", JSON.stringify(wishlist)); } catch { /* Storage may be unavailable. */ }
  }, [wishlist]);

  useEffect(() => { setVisibleCount(12); }, [cat, brandFilter, query, sort, showSaved]);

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
      const focusable = panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]');
      if (!focusable?.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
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
    for (const brand of [...carryBrands, ...products.map((p) => p.brand)]) if (brand) all.set(normalizeBrand(brand), brand);
    return Array.from(all.values()).sort((a, b) => a.localeCompare(b));
  }, [carryBrands, products]);

  const shown = useMemo(() => {
    const filtered = products.filter((p) => {
      if (showSaved && !wishlist.includes(p.id)) return false;
      if (cat !== "All" && p.category !== cat) return false;
      if (brandFilter !== "All" && normalizeBrand(p.brand) !== normalizeBrand(brandFilter)) return false;
      const q = query.trim().toLowerCase();
      return !q || `${p.name} ${p.nameAr} ${p.brand} ${p.category} ${p.description} ${p.descriptionAr}`.toLowerCase().includes(q);
    });
    const sorted = [...filtered];
    switch (sort) {
      case "name": sorted.sort((a, b) => productName(a).localeCompare(productName(b), ar ? "ar" : "en")); break;
      case "price-low": sorted.sort((a, b) => a.price - b.price); break;
      case "price-high": sorted.sort((a, b) => b.price - a.price); break;
      case "rating": sorted.sort((a, b) => b.rating - a.rating); break;
      default: sorted.sort((a, b) => Number(b.featured) - Number(a.featured) || a.sortOrder - b.sortOrder || b.rating - a.rating || a.id - b.id);
    }
    return sorted;
  }, [products, cat, brandFilter, query, sort, showSaved, wishlist, ar]);

  const visibleProducts = shown.slice(0, visibleCount);
  const lines = useMemo(() => products.filter((p) => cart[p.id] > 0).map((p) => ({ p, qty: cart[p.id] })), [cart, products]);
  const count = lines.reduce((sum, line) => sum + line.qty, 0);
  const total = lines.reduce((sum, line) => sum + line.qty * line.p.price, 0);
  const hasFilters = cat !== "All" || brandFilter !== "All" || !!query || showSaved;
  const featured = products.find((p) => p.featured) || products[0];
  const customHero = s.heroImage && s.heroImage !== s.logoUrl && !s.heroImage.includes("/glova-logo");
  const heroImage = customHero ? s.heroImage : featured?.image;
  const bagMessage = lines.map((line) => `• ${line.p.brand} ${productName(line.p)} (${line.p.size || "1"}) × ${line.qty}`).join("\n");
  const bagWhatsApp = s.whatsappNumber ? whatsappLink(s.whatsappNumber, `${ar ? "مرحباً جلوفا، أود طلب:" : "Hello Glova, I would like to order:"}\n${bagMessage}`) : "";

  function resetFilters() { setCat("All"); setBrandFilter("All"); setQuery(""); setShowSaved(false); }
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
    if (product.stock === 0) { setNotice({ kind: "error", text: `${productName(product)} — ${t.outOfStock}` }); return; }
    if ((cart[product.id] || 0) >= 99) { setNotice({ kind: "error", text: ar ? "للكميات فوق 99 يرجى التواصل لطلب الجملة." : "For quantities above 99, please contact Glova for a wholesale enquiry." }); return; }
    setQty(product.id, (cart[product.id] || 0) + 1);
    setNotice({ kind: "info", text: `${productName(product)} ${t.added}` });
  }
  function selectBrand(brand: string) {
    setBrandFilter(brandOptions.find((b) => normalizeBrand(b) === normalizeBrand(brand)) || brand);
    setCat("All");
    setQuery("");
    setShowSaved(false);
    document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" });
  }
  function toggleWishlist(product: Product) {
    setWishlist((current) => {
      const next = current.includes(product.id) ? current.filter((id) => id !== product.id) : [...current, product.id];
      setNotice({ kind: "info", text: `${productName(product)} ${current.includes(product.id) ? "—" : "+"} ${t.saveForLater}` });
      return next;
    });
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
      if (!response.ok) { setOrderError(data.error || "Please try again."); return; }
      setCart({}); setCheckout(false); setOpen(false);
      setNotice({ kind: "success", text: `${t.orderThanks} #${data.id} · ${fmt(data.total)}` });
    } catch {
      setOrderError(ar ? "انقطع الاتصال. يرجى المحاولة مرة أخرى." : "Connection interrupted. Please try again before leaving this page.");
    } finally { setPlacingOrder(false); }
  }

  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingEmail) return;
    setSubmittingEmail(true);
    setSub("");
    try {
      const response = await fetch("/api/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const data = await response.json();
      setSub(response.ok ? (ar ? "أهلاً بك في جلوفا! تم تسجيل بريدك." : "Welcome to Glova! You're on the list.") : data.error || "Please try again.");
      if (response.ok) setEmail("");
    } catch { setSub(ar ? "تعذر الاتصال. حاولي مرة أخرى." : "We couldn't connect. Please try subscribing again."); }
    finally { setSubmittingEmail(false); }
  }

  async function submitEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enquiryBusy) return;
    const form = new FormData(event.currentTarget);
    setEnquiryBusy(true);
    setEnquiryStatus("");
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.get("name"), email: form.get("email"), phone: form.get("phone") || "", type: form.get("type") || "general", subject: form.get("subject"), message: form.get("message") }),
      });
      const data = await response.json();
      if (response.ok) {
        event.currentTarget.reset();
        setEnquiryStatus(ar ? "شكراً لك. تم إرسال استفسارك إلى جلوفا." : "Thank you. Your enquiry has been sent to Glova.");
      } else setEnquiryStatus(data.error || "Please try again.");
    } catch { setEnquiryStatus(ar ? "تعذر الاتصال. حاولي مرة أخرى." : "We couldn't connect. Please try again shortly."); }
    finally { setEnquiryBusy(false); }
  }

  const vars = { "--primary": s.primaryColor, "--dark": s.darkColor, "--bg": s.bgColor, "--card": s.cardColor, "--line": s.borderColor } as CSSProperties;
  const announcement = ar && s.announcementAr ? s.announcementAr : s.announcement;
  const heroTitle = ar && s.heroTitleAr ? s.heroTitleAr : s.heroTitle;
  const heroSubtitle = ar && s.heroSubtitleAr ? s.heroSubtitleAr : s.heroSubtitle;
  const heroButton = ar && s.heroButtonAr ? s.heroButtonAr : s.heroButton;
  const shopTitle = ar && s.shopTitleAr ? s.shopTitleAr : s.shopTitle;
  const aboutText = ar && s.aboutTextAr ? s.aboutTextAr : s.aboutText;
  const newsletterText = ar && s.newsletterTextAr ? s.newsletterTextAr : s.newsletterText;
  const footerText = ar && s.footerTextAr ? s.footerTextAr : s.footerText;
  const links: [string, string][] = [["#shop", t.nav.products], ["#brands", t.nav.brands], ["#about", t.nav.about], ["#contact", t.nav.contact]];
  const langButton = s.arabicEnabled !== "false" ? (
    <button type="button" onClick={() => setLang(ar ? "en" : "ar")} className="rounded-full border border-[var(--line)] px-3 py-2 text-xs transition hover:border-[var(--primary)]" aria-label={ar ? "Switch to English" : "التبديل إلى العربية"}>{t.switchLabel}</button>
  ) : null;

  return (
    <div dir={dir} lang={lang} className="min-h-screen bg-[var(--bg)] text-[var(--dark)]" style={vars}>
      <a href="#main-content" className="skip-link">{ar ? "تجاوز إلى المحتوى" : "Skip to content"}</a>
      {announcement && (
        <div className="px-5 py-2.5 text-center text-[9px] font-medium uppercase leading-relaxed tracking-[0.22em] sm:text-[10px]" style={{ background: `linear-gradient(90deg, ${s.primaryColor}28, ${s.borderColor}, ${s.primaryColor}28)` }}>{announcement}</div>
      )}

      <header className="sticky top-0 z-30 border-b border-[var(--line)]/70 bg-[var(--bg)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3 sm:px-6">
          <a href="#" aria-label={`${s.brandName} home`}>
            {s.logoUrl ? <img src={s.logoUrl} alt={s.brandName} width={146} height={68} className="h-14 w-auto max-w-36 object-contain sm:h-16" /> : <span className="font-serif text-2xl italic text-[var(--primary)]">{s.brandName}</span>}
          </a>
          <nav aria-label={ar ? "التنقل الرئيسي" : "Main navigation"} className="hidden items-center gap-6 text-xs lg:flex">
            {links.map(([href, label]) => <a key={href} href={href} className="transition hover:text-[var(--primary)]">{label}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            {langButton}
            <button type="button" onClick={() => { setShowSaved(true); document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" }); }} aria-pressed={showSaved} className="hidden rounded-full border border-[var(--line)] px-3 py-2 text-xs transition hover:border-[var(--primary)] sm:inline-flex">{t.saved} ({wishlist.length})</button>
            <button type="button" aria-expanded={mobileNav} aria-controls="mobile-navigation" onClick={() => setMobileNav(!mobileNav)} className="rounded-full border border-[var(--line)] px-3 py-2 text-xs lg:hidden">{mobileNav ? t.close : t.menu}</button>
            {canOrder && <button type="button" onClick={() => { setOpen(true); setMobileNav(false); }} aria-haspopup="dialog" className="flex items-center gap-2 rounded-full bg-[var(--dark)] px-4 py-2.5 text-xs text-white transition hover:opacity-90">
              <svg width="15" height="17" viewBox="0 0 20 22" fill="none" aria-hidden="true"><path d="M3 7h14l1 13H2L3 7ZM7 8V5a3 3 0 1 1 6 0v3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
              {t.bag} ({count})
            </button>}
          </div>
        </div>
        {mobileNav && <nav id="mobile-navigation" aria-label={ar ? "قائمة الجوال" : "Mobile navigation"} className="grid grid-cols-2 gap-1 border-t border-[var(--line)]/60 px-5 py-3 text-sm lg:hidden">{links.map(([href, label]) => <a key={href} href={href} onClick={() => setMobileNav(false)} className="rounded-lg p-3 hover:bg-[var(--card)]">{label}</a>)}</nav>}
      </header>

      <main id="main-content">
        <section className="relative overflow-hidden border-b border-[var(--line)]/60">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-12 sm:px-6 md:grid-cols-2 md:gap-12 md:py-16">
            <div>
              <p className="mb-5 flex items-center gap-3 text-[10px] font-medium uppercase tracking-[0.22em] text-[var(--primary)]"><span className="h-px w-8 bg-[var(--primary)]" />{ar ? s.announcementAr ? "فخورون بالإمارات · مستودع دبي" : s.heroEyebrow : s.heroEyebrow}</p>
              <h1 className="max-w-xl font-serif text-5xl italic leading-[1.07] text-[var(--dark)] sm:text-6xl lg:text-7xl">{heroTitle}</h1>
              <p className="mb-7 mt-6 max-w-lg text-sm font-light leading-7 text-[var(--dark)]/80">{heroSubtitle}</p>
              <div className="flex flex-wrap items-center gap-4">
                <a href="#shop" className="inline-flex items-center gap-6 rounded-full bg-[var(--primary)] px-7 py-3.5 text-xs font-medium text-white transition hover:opacity-90">{heroButton}<span aria-hidden="true">↗</span></a>
                {s.heroSecondaryButton && <a href="#contact" className="border-b border-[var(--line)] py-2 text-xs transition hover:border-[var(--primary)]">{ar ? "كوني شريكة معنا" : s.heroSecondaryButton}<span aria-hidden="true" className="mx-3">→</span></a>}
              </div>
              <div className="mt-9 flex flex-wrap gap-x-5 gap-y-2 border-t border-[var(--line)]/70 pt-5 text-[10px] uppercase tracking-wider text-[var(--primary)]">
                {t.heroPoints.map((point) => <span key={point}>{point}</span>)}
              </div>
            </div>
            <div className="relative rounded-t-[8rem] rounded-b-3xl border border-[var(--line)]/70 bg-[var(--card)] p-7 pt-10 sm:p-9 sm:pt-12">
              <div className="mb-5 flex items-center justify-between gap-4 text-[9px] uppercase tracking-[0.22em] text-[var(--primary)]"><span>{t.heroEdit}</span><span aria-hidden="true">✦</span></div>
              <div className="flex aspect-[5/4] items-center justify-center overflow-hidden rounded-2xl bg-white p-6">
                {heroImage ? <img src={heroImage} alt={customHero ? `${s.brandName} collection` : `${featured?.brand} ${featured ? productName(featured) : ""}`} className="h-full w-full object-contain" fetchPriority="high" /> : <span className="font-serif text-4xl italic text-[var(--primary)]">Glova</span>}
              </div>
              <div className="mt-5 flex items-center justify-between gap-4">
                <div><p className="mb-1 text-[9px] uppercase tracking-[0.23em] text-[var(--primary)]">{customHero ? s.brandName : featured?.brand || s.brandName}</p><p className="text-xs leading-relaxed">{customHero ? shopTitle : featured ? productName(featured) : shopTitle}</p></div>
                <a href="#shop" aria-label={t.explore} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--primary)] text-[var(--primary)] transition hover:bg-[var(--bg)]">↗</a>
              </div>
            </div>
          </div>
        </section>

        <section id="shop" className="mx-auto max-w-6xl px-5 py-14 sm:px-6 md:py-20">
          <SectionHeading title={shopTitle} eyebrow={ar ? "طقوس جمالك اليومية" : "Your everyday beauty rituals"}>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
              <label><span className="sr-only">{t.search}</span><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} className="w-full rounded-full border border-[var(--line)] bg-white px-5 py-2.5 text-xs outline-none focus:border-[var(--primary)] sm:w-48" /></label>
              <label><span className="sr-only">{t.allBrands}</span><select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2.5 text-xs outline-none focus:border-[var(--primary)] sm:w-36"><option value="All">{t.allBrands}</option>{brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}</select></label>
              <label><span className="sr-only">{t.sort}</span><select value={sort} onChange={(e) => setSort(e.target.value)} className="w-full rounded-full border border-[var(--line)] bg-white px-4 py-2.5 text-xs outline-none focus:border-[var(--primary)] sm:w-40"><option value="featured">{t.sortOptions.featured}</option><option value="name">{t.sortOptions.name}</option><option value="price-low">{t.sortOptions.priceLow}</option><option value="price-high">{t.sortOptions.priceHigh}</option><option value="rating">{t.sortOptions.rating}</option></select></label>
            </div>
          </SectionHeading>
          <div className="mb-6 flex flex-wrap gap-2" aria-label={ar ? "فئات المنتجات" : "Product categories"}>
            {cats.map((c) => <button type="button" key={c} onClick={() => { setCat(c); setShowSaved(false); }} aria-pressed={cat === c && !showSaved} className={`rounded-full px-4 py-2 text-[11px] transition ${cat === c && !showSaved ? "bg-[var(--dark)] text-white" : "bg-[var(--card)] hover:bg-[var(--line)]/60"}`}>{c === "All" ? t.allProducts : c}</button>)}
            <button type="button" onClick={() => setShowSaved(true)} aria-pressed={showSaved} className={`rounded-full px-4 py-2 text-[11px] transition ${showSaved ? "bg-[var(--dark)] text-white" : "bg-[var(--card)] hover:bg-[var(--line)]/60"}`}>{t.saved} ({wishlist.length})</button>
          </div>
          <div className="mb-6 flex items-center justify-between text-[11px] text-[var(--primary)]"><p aria-live="polite">{t.showing} {visibleProducts.length} {t.of} {shown.length} {shown.length === 1 ? t.product : t.products}{brandFilter !== "All" ? ` · ${brandFilter}` : ""}{showSaved ? ` · ${t.savedTag}` : ""}</p>{hasFilters && <button type="button" onClick={resetFilters} className="underline underline-offset-4">{t.clearFilters}</button>}</div>

          {shown.length === 0 ? (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--card)] px-6 py-12 text-center">
              <h3 className="font-serif text-3xl italic">{t.emptyTitle}</h3>
              <p className="mx-auto mb-5 mt-3 max-w-md text-sm font-light leading-6">{showSaved ? t.emptySaved : t.emptyText}</p>
              <div className="flex flex-wrap justify-center gap-4 text-xs"><button type="button" onClick={resetFilters} className="rounded-full bg-[var(--dark)] px-6 py-3 text-white">{t.viewAll}</button><a href="#contact" className="rounded-full border border-[var(--primary)] px-6 py-3 text-[var(--primary)]">{t.contactUs}</a></div>
            </div>
          ) : (<>
            <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-6 lg:grid-cols-4">
              {visibleProducts.map((p) => (
                <article key={p.id} className="group relative flex min-w-0 flex-col">
                  <button type="button" onClick={() => toggleWishlist(p)} aria-pressed={wishlist.includes(p.id)} aria-label={`${t.saveForLater}: ${productName(p)}`} className={`absolute end-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full border text-base shadow-sm transition ${wishlist.includes(p.id) ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[var(--line)] bg-white/90 text-[var(--primary)] hover:border-[var(--primary)]"}`}>♥</button>
                  <a href={`/products/${p.id}`} className="relative mb-4 flex aspect-[4/5] items-center justify-center overflow-hidden rounded-2xl border border-[var(--line)]/45 bg-white p-4 sm:p-6" aria-label={`${t.viewDetails}: ${p.brand} ${productName(p)}`}>
                    {productBadge(p) && <span className="absolute start-3 top-3 rounded-full bg-[var(--primary)] px-2.5 py-1 text-[9px] uppercase tracking-wider text-white">{productBadge(p)}</span>}
                    <img src={p.image} alt={`${p.brand} ${productName(p)}`} loading="lazy" decoding="async" className="h-full w-full object-contain transition duration-500 group-hover:scale-105" />
                  </a>
                  <p className="text-[9px] font-medium uppercase tracking-[0.2em] text-[var(--primary)]">{p.brand || p.category}</p>
                  <h3 className="mt-1 text-xs font-medium leading-5 sm:text-sm"><a href={`/products/${p.id}`} className="hover:text-[var(--primary)]">{productName(p)}</a></h3>
                  {p.size && <p className="mt-1 text-[10px] text-[var(--primary)] sm:text-xs">{p.size}</p>}
                  <p className="mt-2 text-[11px] text-[var(--primary)]" aria-label={`${p.rating} ${t.rating}`}>{"★".repeat(Math.round(p.rating))}<span className="ms-1 text-[var(--dark)]">{p.rating.toFixed(1)}</span></p>
                  <p className="mt-1 text-[11px] text-[var(--dark)]/70">{p.stock === 0 ? t.outOfStock : p.stock !== null ? `${p.stock} ${t.availableCount}` : t.onRequest}</p>
                  <p className="mt-2 hidden text-xs font-light leading-5 text-[var(--dark)]/75 sm:line-clamp-2">{productDescription(p)}</p>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)]/70 pb-4 pt-4">
                    {canOrder ? <>
                      <span className="text-xs font-medium sm:text-sm">{fmt(p.price)}</span>
                      <span className="flex items-center gap-1">
                        <a href={`/products/${p.id}`} className="px-2 py-2 text-[10px] text-[var(--primary)] underline underline-offset-4 sm:text-[11px]">{t.details}</a>
                        <button type="button" onClick={() => addToBag(p)} disabled={!cartReady || p.stock === 0} aria-label={`${t.addToBag}: ${productName(p)}`} className="rounded-full border border-[var(--primary)] px-3 py-2 text-[10px] text-[var(--primary)] transition hover:bg-[var(--primary)] hover:text-white disabled:opacity-50 sm:text-[11px]">{t.addToBag}</button>
                      </span>
                    </> : <span className="flex items-center gap-1">
                      <a href={`/products/${p.id}`} className="rounded-full border border-[var(--line)] px-3 py-2 text-[10px] text-[var(--primary)] transition hover:border-[var(--primary)] sm:text-[11px]">{t.viewDetails}</a>
                      <a href={`/products/${p.id}#enquiry`} className="px-2 py-2 text-[10px] text-[var(--primary)] underline underline-offset-4 sm:text-[11px]">{t.enquire}</a>
                    </span>}
                  </div>
                </article>
              ))}
            </div>
            {visibleCount < shown.length && <div className="mt-10 text-center"><button type="button" onClick={() => setVisibleCount((c) => c + 12)} className="rounded-full border border-[var(--primary)] px-7 py-3 text-xs text-[var(--primary)] transition hover:bg-[var(--primary)] hover:text-white">{t.loadMore}</button></div>}
          </>)}
        </section>

        <section id="brands" className="border-y border-[var(--line)]/60 bg-white/35 py-14 md:py-16">
          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <SectionHeading title={s.brandsTitle} eyebrow={ar ? "أسماء تعرفينها. جودة تثقين بها." : "The names you know. The quality you trust."}><p className="max-w-xs text-xs font-light leading-6 text-[var(--dark)]/70">{t.brandFilterHint}</p></SectionHeading>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
              {carryBrands.map((b) => <button type="button" key={b} onClick={() => selectBrand(b)} className="flex min-h-20 items-center justify-center rounded-xl border border-transparent bg-white px-3 py-5 text-center text-sm font-medium tracking-wide transition hover:border-[var(--primary)] hover:text-[var(--primary)]">{b}</button>)}
              <div className="flex min-h-20 items-center justify-center rounded-xl bg-[var(--card)] px-3 py-4 font-serif text-2xl italic text-[var(--primary)]">{t.andMore}</div>
            </div>
            <p className="mt-6 text-center text-[10px] font-light leading-5 text-[var(--primary)]">{t.brandsNote}</p>
          </div>
        </section>

        <section id="about" className="mx-auto max-w-6xl px-5 py-14 sm:px-6 md:py-20">
          <SectionHeading title={s.aboutTitle} eyebrow={ar ? "جذور محلية. جمال كوري." : "Local roots. Korean beauty."} />
          <div className="grid items-start gap-10 lg:grid-cols-2 lg:gap-14">
            <div>
              <p className="mb-9 text-sm font-light leading-7">{aboutText}</p>
              <div className="grid grid-cols-2 gap-y-6 border-y border-[var(--line)] py-6 sm:grid-cols-4">
                {[[s.stat1Num, s.stat1Label], [s.stat2Num, s.stat2Label], [s.stat3Num, s.stat3Label], [s.stat4Num, s.stat4Label]].map(([num, label], i) => <div key={i} className={`text-center ${i > 0 ? "sm:border-s sm:border-[var(--line)]" : ""}`}><p className="font-serif text-4xl italic text-[var(--primary)]">{num}</p><p className="mt-1 text-[10px]">{label}</p></div>)}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {[[s.feature1Icon, s.feature1Title, s.feature1Text], [s.feature2Icon, s.feature2Title, s.feature2Text], [s.feature3Icon, s.feature3Title, s.feature3Text], [s.feature4Icon, s.feature4Title, s.feature4Text]].map(([icon, title, text], i) => <div key={i} className="rounded-2xl bg-[var(--card)] p-6"><div className="mb-3 flex items-center gap-2.5"><span aria-hidden="true" className="text-xl leading-none text-[var(--primary)]">{icon}</span><h3 className="text-sm font-medium">{title}</h3></div><p className="text-xs font-light leading-6">{text}</p></div>)}
            </div>
          </div>
        </section>

        <section id="contact" className="border-t border-[var(--line)]/60 bg-white/30 py-14 md:py-20">
          <div className="mx-auto max-w-6xl px-5 sm:px-6">
            <SectionHeading title={s.findUsTitle} eyebrow={ar ? "أقرب إلى طقسك القادم" : "A little closer to your next ritual"} />
            <div className="grid items-start gap-8 lg:grid-cols-3">
              <div className="space-y-5 lg:col-span-2">
                <div className="grid gap-4 sm:grid-cols-2">
                  {[[s.amazonUrl, "Amazon.ae", t.visitStore], [s.carrefourUrl, "Carrefour", t.viewCarrefour]].filter(([url]) => !!url).map(([url, name, label]) => <a key={name} href={url} target="_blank" rel="noreferrer" className="block rounded-2xl border border-transparent bg-[var(--card)] p-7 transition hover:border-[var(--primary)]"><p className="mb-4 text-[9px] uppercase tracking-[0.25em] text-[var(--primary)]">{t.available} / {t.marketplace}</p><p className="mb-2 font-serif text-4xl italic text-[var(--primary)]">{name}</p><span className="flex items-center justify-between text-xs">{label}<span aria-hidden="true">↗</span></span></a>)}
                </div>
                <div className="rounded-2xl border border-[var(--line)]/70 bg-white p-6 sm:p-7">
                  <h3 className="mb-2 font-serif text-3xl italic text-[var(--primary)]">{ar ? "انضمي إلى نادي جلوفا" : s.newsletterTitle}</h3>
                  <p className="mb-5 text-xs font-light leading-6">{newsletterText}</p>
                  <form onSubmit={subscribe} className="flex flex-col gap-2 sm:flex-row">
                    <label className="flex-1"><span className="sr-only">{t.email}</span><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required maxLength={254} autoComplete="email" placeholder={t.emailPlaceholder} className="w-full rounded-full border border-[var(--line)] px-5 py-3 text-xs outline-none focus:border-[var(--primary)]" /></label>
                    <button type="submit" disabled={submittingEmail} className="rounded-full bg-[var(--dark)] px-6 py-3 text-xs text-white disabled:opacity-60">{submittingEmail ? t.subscribing : t.newsletter}</button>
                  </form>
                  <p role="status" className="mt-3 text-xs text-[var(--primary)]">{sub}</p>
                </div>
                <div className="rounded-2xl border border-[var(--line)]/70 bg-white p-6 sm:p-7">
                  <h3 className="mb-2 font-serif text-3xl italic text-[var(--primary)]">{t.enquiryTitle}</h3>
                  <p className="mb-5 text-xs font-light leading-6">{t.enquiryText}</p>
                  <form onSubmit={submitEnquiry} className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs">{t.fullName}<input name="name" required maxLength={120} autoComplete="name" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
                      <label className="block text-xs">{t.email}<input name="email" type="email" required maxLength={254} autoComplete="email" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs">{t.phone}<input name="phone" maxLength={60} autoComplete="tel" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
                      <label className="block text-xs">{t.enquiryType}<select name="type" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm"><option value="general">{t.general}</option><option value="wholesale">{t.wholesale}</option></select></label>
                    </div>
                    <label className="block text-xs">{t.subject}<input name="subject" required maxLength={180} className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
                    <label className="block text-xs">{t.message}<textarea name="message" required maxLength={4000} rows={4} className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
                    <button type="submit" disabled={enquiryBusy} className="rounded-full bg-[var(--dark)] px-6 py-3 text-xs text-white disabled:opacity-60">{enquiryBusy ? t.sending : t.send}</button>
                    {enquiryStatus && <p role="status" className="text-xs text-[var(--primary)]">{enquiryStatus}</p>}
                  </form>
                </div>
              </div>
              <div className="space-y-5">
                <div><h3 className="mb-2 font-serif text-3xl italic text-[var(--primary)]">{s.partnerTitle}</h3><p className="text-xs font-light leading-6">{s.partnerText}</p></div>
                <div className="space-y-5 rounded-2xl bg-[var(--card)] p-6 text-xs">
                  {s.contactEmail && <div><p className="mb-1 text-[9px] uppercase tracking-[0.22em] text-[var(--primary)]">{t.email}</p><a href={`mailto:${s.contactEmail}`} className="break-words hover:underline">{s.contactEmail}</a></div>}
                  {(s.contactName || s.contactPhone) && <div><p className="mb-1 text-[9px] uppercase tracking-[0.22em] text-[var(--primary)]">{t.contactNumber}</p>{s.contactName && <p className="mb-1 font-medium">{s.contactName}</p>}{s.contactPhone && <a href={`tel:${s.contactPhone.replace(/\s+/g, "")}`} className="hover:underline">{s.contactPhone}</a>}</div>}
                  {s.contactAddress && <div><p className="mb-1 text-[9px] uppercase tracking-[0.22em] text-[var(--primary)]">{t.address}</p><p className="leading-6">{s.contactAddress}</p></div>}
                  {s.whatsappNumber && <a href={whatsappLink(s.whatsappNumber, ar ? "مرحباً جلوفا، لدي استفسار." : "Hello Glova, I have an enquiry.")} target="_blank" rel="noreferrer" className="block rounded-full bg-[#128C7E] px-4 py-3 text-center text-white">{t.whatsapp}</a>}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[var(--dark)] px-5 py-10 text-center text-white">
        <p className="font-serif text-2xl italic">{s.brandName}</p>
        <div className="my-5 flex flex-wrap justify-center gap-x-6 gap-y-3 text-[11px] text-white/75">{links.map(([href, label]) => <a key={href} href={href} className="hover:text-white">{label}</a>)}{s.instagram && <a href={s.instagram} target="_blank" rel="noreferrer" className="hover:text-white">Instagram ↗</a>}</div>
        <p className="text-[10px] leading-6 text-white/65">{footerText}</p>
      </footer>

      {notice && <div role={notice.kind === "error" ? "alert" : "status"} className="fixed bottom-5 start-4 end-4 z-50 mx-auto flex max-w-lg items-start gap-3 rounded-2xl border border-[var(--line)] bg-white p-4 text-xs leading-5 shadow-xl"><div className="flex-1"><p>{notice.text}</p>{notice.kind === "info" && canOrder && <button type="button" onClick={() => { setOpen(true); setNotice(null); }} className="mt-1 text-[var(--primary)] underline underline-offset-4">{t.viewBag}</button>}</div><button type="button" onClick={() => setNotice(null)} aria-label={t.dismiss} className="px-2 text-lg">×</button></div>}

      {canOrder && open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setOpen(false)}>
          <aside ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="bag-title" className="flex h-dvh w-full max-w-md flex-col bg-[var(--bg)] p-5 shadow-2xl sm:p-6" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between border-b border-[var(--line)] pb-4"><h2 id="bag-title" className="font-serif text-3xl italic text-[var(--primary)]">{checkout && lines.length ? t.orderTitle : t.bagTitle} <span className="font-sans text-xs not-italic">({count})</span></h2><button type="button" onClick={() => setOpen(false)} aria-label={t.close} className="h-10 w-10 rounded-full border border-[var(--line)] text-xl">×</button></div>
            <div className="min-h-0 flex-1 overflow-y-auto pb-3">
              {!lines.length ? <div className="py-12 text-center"><p className="font-serif text-3xl italic">{t.bagEmpty}</p><p className="mb-6 mt-3 text-xs text-[var(--primary)]">{t.bagEmptyText}</p><button type="button" onClick={() => { setOpen(false); document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" }); }} className="rounded-full bg-[var(--primary)] px-6 py-3 text-xs text-white">{t.explore}</button></div> : <div className="space-y-3">{lines.map(({ p, qty }) => <div key={p.id} className="flex gap-3 rounded-xl bg-[var(--card)]/60 p-3"><img src={p.image} alt={productName(p)} className="h-20 w-16 rounded-lg bg-white p-1 object-contain" /><div className="min-w-0 flex-1"><p className="text-[9px] uppercase tracking-widest text-[var(--primary)]">{p.brand}</p><p className="mt-0.5 text-xs font-medium leading-5">{productName(p)}</p><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-xs">{fmt(p.price * qty)}</span><div className="flex items-center gap-2 text-xs"><button type="button" disabled={placingOrder} onClick={() => setQty(p.id, qty - 1)} aria-label={`${t.decrease} ${productName(p)}`} className="h-7 w-7 rounded-full border border-[var(--line)] bg-white">−</button><span aria-label={`${qty}`}>{qty}</span><button type="button" disabled={placingOrder || qty >= 99} onClick={() => setQty(p.id, qty + 1)} aria-label={`${t.increase} ${productName(p)}`} className="h-7 w-7 rounded-full border border-[var(--line)] bg-white disabled:opacity-40">+</button></div></div><button type="button" disabled={placingOrder} onClick={() => setQty(p.id, 0)} className="mt-2 text-[10px] text-[var(--primary)] underline">{t.remove}</button></div></div>)}</div>}
              {checkout && !!lines.length && <form id="order-form" onSubmit={placeOrder} className="mt-5 space-y-3 border-t border-[var(--line)] pt-5"><button type="button" onClick={() => setCheckout(false)} className="mb-2 text-xs text-[var(--primary)]">{t.backToBag}</button><label className="block text-xs">{t.fullName}<input name="name" required maxLength={120} autoComplete="name" className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm" /></label><label className="block text-xs">{t.email}<input name="email" type="email" required maxLength={254} autoComplete="email" className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm" /></label><label className="block text-xs">{t.deliveryAddress}<textarea name="address" required maxLength={1500} rows={3} autoComplete="street-address" placeholder={t.addressPlaceholder} className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm" /></label><p className="text-[11px] leading-5 text-[var(--dark)]/70">{t.noPayment}</p>{orderError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{orderError}</p>}</form>}
            </div>
            {!!lines.length && <div className="border-t border-[var(--line)] pt-4"><div className="mb-3 flex justify-between text-sm font-medium"><span>{t.itemsTotal}</span><span>{fmt(total)}</span></div>{bagWhatsApp && <a href={bagWhatsApp} target="_blank" rel="noreferrer" className="mb-2 block rounded-full bg-[#128C7E] py-3 text-center text-sm text-white">{t.whatsapp}</a>}{checkout ? <button type="submit" form="order-form" disabled={placingOrder} className="w-full rounded-full bg-[var(--dark)] py-3.5 text-sm text-white disabled:opacity-60">{placingOrder ? t.submittingOrder : t.submitOrder}</button> : <button type="button" onClick={() => setCheckout(true)} className="w-full rounded-full bg-[var(--primary)] py-3.5 text-sm text-white">{t.continueOrder}</button>}</div>}
          </aside>
        </div>
      )}
    </div>
  );
}
