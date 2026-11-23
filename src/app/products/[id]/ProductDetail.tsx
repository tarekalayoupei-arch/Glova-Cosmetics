"use client";

import { useEffect, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import type { Product } from "@/lib/products";
import type { SiteSettings } from "@/lib/settings";
import { useLang, whatsappLink } from "@/lib/i18n";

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
  } catch { /* Storage may be unavailable. */ }
  return {};
}

export default function ProductDetail({ product, settings, related, canOrder }: { product: Product; settings: SiteSettings; related: Product[]; canOrder: boolean }) {
  const { lang, dir, t, setLang } = useLang(settings.arabicEnabled !== "false");
  const ar = lang === "ar";
  const name = ar && product.nameAr ? product.nameAr : product.name;
  const description = ar && product.descriptionAr ? product.descriptionAr : product.description;
  const badge = ar && product.badgeAr ? product.badgeAr : product.badge;
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const outOfStock = product.stock === 0;

  useEffect(() => {
    try {
      const ids: unknown = JSON.parse(localStorage.getItem("glova_wishlist") || "[]");
      setSaved(Array.isArray(ids) && ids.includes(product.id));
    } catch { /* Storage may be unavailable. */ }
  }, [product.id]);

  const availability = outOfStock ? t.outOfStock : product.stock !== null ? `${product.stock} ${t.availableCount}` : t.onRequest;
  const whatsapp = settings.whatsappNumber
    ? whatsappLink(settings.whatsappNumber, `${ar ? "مرحباً جلوفا، أود طلب" : "Hello Glova, I would like to order"} ${product.brand} ${name}${product.size ? ` (${product.size})` : ""}.`)
    : "";

  function toggleWishlist() {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem("glova_wishlist") || "[]");
      const ids = Array.isArray(stored) ? stored.filter((id): id is number => typeof id === "number") : [];
      const next = saved ? ids.filter((id) => id !== product.id) : [...new Set([...ids, product.id])];
      localStorage.setItem("glova_wishlist", JSON.stringify(next));
      setSaved(!saved);
      setNotice(saved ? t.remove : t.savedLabel);
    } catch { setNotice(t.saveForLater); }
  }

  function addToBag() {
    if (outOfStock) return;
    const cart = readCart();
    const qty = cart[product.id] || 0;
    if (qty >= 99) { setNotice(ar ? "للكميات فوق 99 يرجى التواصل لطلب الجملة." : "For quantities above 99, please contact Glova for a wholesale enquiry."); return; }
    cart[product.id] = qty + 1;
    try { localStorage.setItem("glova_cart", JSON.stringify(cart)); } catch { /* Storage may be unavailable. */ }
    setNotice(`${name} ${t.added}`);
  }

  async function submitEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          phone: form.get("phone") || "",
          type: "product",
          productId: product.id,
          subject: `${product.brand} ${name} — ${t.enquire}`,
          message: form.get("message"),
        }),
      });
      const data = await response.json();
      if (response.ok) {
        event.currentTarget.reset();
        setStatus(ar ? "شكراً لك. تم إرسال استفسارك إلى جلوفا." : "Thank you. Your enquiry has been sent to Glova.");
      } else setStatus(data.error || "Please try again.");
    } catch { setStatus(ar ? "تعذر الاتصال. حاولي مرة أخرى." : "We couldn't connect. Please try again shortly."); }
    finally { setBusy(false); }
  }

  const vars = { "--primary": settings.primaryColor, "--dark": settings.darkColor, "--bg": settings.bgColor, "--card": settings.cardColor, "--line": settings.borderColor } as CSSProperties;

  return (
    <div dir={dir} lang={lang} className="min-h-screen bg-[var(--bg)] text-[var(--dark)]" style={vars}>
      <header className="border-b border-[var(--line)]/70 bg-[var(--bg)]/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3 sm:px-6">
          <a href="/" aria-label={`${settings.brandName} home`}>
            {settings.logoUrl ? <img src={settings.logoUrl} alt={settings.brandName} width={146} height={68} className="h-14 w-auto max-w-36 object-contain" /> : <span className="font-serif text-2xl italic text-[var(--primary)]">{settings.brandName}</span>}
          </a>
          <nav className="flex items-center gap-4 text-xs">
            <a href="/#shop" className="hidden hover:text-[var(--primary)] sm:inline">{t.nav.products}</a>
            <a href="/#brands" className="hidden hover:text-[var(--primary)] sm:inline">{t.nav.brands}</a>
            <a href="/#contact" className="hover:text-[var(--primary)]">{t.nav.contact}</a>
            {settings.arabicEnabled !== "false" && <button type="button" onClick={() => setLang(ar ? "en" : "ar")} className="rounded-full border border-[var(--line)] px-3 py-2 transition hover:border-[var(--primary)]">{t.switchLabel}</button>}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8 sm:px-6 md:py-12">
        <nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap gap-2 text-[11px] text-[var(--primary)]">
          <a href="/" className="hover:underline">{t.home}</a><span aria-hidden="true">/</span>
          <a href="/#shop" className="hover:underline">{t.nav.products}</a><span aria-hidden="true">/</span>
          <span>{product.brand}</span><span aria-hidden="true">/</span>
          <span aria-current="page" className="text-[var(--dark)]">{name}</span>
        </nav>

        <section className="grid gap-8 md:grid-cols-2 lg:gap-12">
          <div className="relative rounded-3xl border border-[var(--line)]/70 bg-white p-6 sm:p-10">
            {badge && <span className="absolute start-5 top-5 z-10 rounded-full bg-[var(--primary)] px-3 py-1 text-[10px] uppercase tracking-wider text-white">{badge}</span>}
            <div className="flex aspect-[4/5] items-center justify-center"><img src={product.image} alt={`${product.brand} ${name}`} className="max-h-full max-w-full object-contain" fetchPriority="high" /></div>
          </div>
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.25em] text-[var(--primary)]">{product.brand}</p>
            <h1 className="mt-2 font-serif text-4xl italic leading-tight sm:text-5xl">{name}</h1>
            <p className="mt-3 text-sm text-[var(--primary)]" aria-label={`${product.rating} ${t.rating}`}>{"★".repeat(Math.round(product.rating))}<span className="ms-2 text-[var(--dark)]">{product.rating.toFixed(1)}</span></p>
            <dl className="mt-6 space-y-3 border-y border-[var(--line)] py-5 text-sm">
              {product.size && <div className="flex justify-between gap-4"><dt className="text-[var(--primary)]">{t.size}</dt><dd>{product.size}</dd></div>}
              <div className="flex justify-between gap-4"><dt className="text-[var(--primary)]">{t.category}</dt><dd>{product.category}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-[var(--primary)]">{t.availability}</dt><dd>{availability}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-[var(--primary)]">{t.source}</dt><dd className="text-end">{t.sourceValue}</dd></div>
            </dl>
            <p className="mt-6 text-sm font-light leading-7">{description}</p>
            <p className="mt-3 text-xs text-[var(--primary)]">{t.whatsappHint}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              {canOrder && <button type="button" onClick={addToBag} disabled={outOfStock} className="rounded-full bg-[var(--primary)] px-6 py-3 text-xs text-white disabled:opacity-50">{t.addToBag}</button>}
              {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" className="rounded-full bg-[#128C7E] px-6 py-3 text-xs text-white">{t.whatsapp}</a>}
              <button type="button" onClick={toggleWishlist} aria-pressed={saved} className="rounded-full border border-[var(--primary)] px-6 py-3 text-xs text-[var(--primary)]">{saved ? t.savedLabel : t.saveForLater}</button>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(window.location.href); setNotice(t.linkCopied); }} className="rounded-full border border-[var(--line)] px-6 py-3 text-xs">{t.copyLink}</button>
            </div>
            {notice && <p role="status" className="mt-4 rounded-xl bg-[var(--card)] px-4 py-3 text-xs">{notice}</p>}

            <form onSubmit={submitEnquiry} className="mt-8 space-y-3 rounded-2xl border border-[var(--line)] bg-white p-5" id="enquiry">
              <h2 className="font-serif text-2xl italic text-[var(--primary)]">{t.askAbout}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs">{t.fullName}<input name="name" required maxLength={120} autoComplete="name" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
                <label className="block text-xs">{t.email}<input name="email" type="email" required maxLength={254} autoComplete="email" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
              </div>
              <label className="block text-xs">{t.phone}<input name="phone" maxLength={60} autoComplete="tel" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
              <label className="block text-xs">{t.message}<textarea name="message" required maxLength={4000} rows={4} placeholder={t.askPlaceholder} className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
              <button type="submit" disabled={busy} className="rounded-full bg-[var(--dark)] px-6 py-3 text-xs text-white disabled:opacity-60">{busy ? t.sending : t.send}</button>
              {status && <p role="status" className="text-xs text-[var(--primary)]">{status}</p>}
            </form>
          </div>
        </section>

        {related.length > 0 && (
          <section className="mt-16">
            <h2 className="mb-6 border-b border-[var(--line)] pb-4 font-serif text-4xl italic text-[var(--primary)]">{t.related}</h2>
            <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">
              {related.map((item) => (
                <a key={item.id} href={`/products/${item.id}`} className="group">
                  <div className="mb-3 flex aspect-[4/5] items-center justify-center overflow-hidden rounded-2xl border border-[var(--line)]/50 bg-white p-5"><img src={item.image} alt={`${item.brand} ${item.name}`} loading="lazy" className="max-h-full max-w-full object-contain transition group-hover:scale-105" /></div>
                  <p className="text-[10px] uppercase tracking-widest text-[var(--primary)]">{item.brand}</p>
                  <h3 className="mt-1 text-xs font-medium leading-5 group-hover:text-[var(--primary)]">{ar && item.nameAr ? item.nameAr : item.name}</h3>
                  {item.size && <p className="mt-1 text-[11px] text-[var(--primary)]">{item.size}</p>}
                </a>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="bg-[var(--dark)] px-5 py-10 text-center text-white">
        <p className="font-serif text-2xl italic">{settings.brandName}</p>
        <p className="mt-3 text-[11px] text-white/70">{[settings.contactEmail, settings.contactPhone, settings.contactAddress].filter(Boolean).join(" · ")}</p>
        <p className="mt-4 text-[10px] text-white/60">{ar && settings.footerTextAr ? settings.footerTextAr : settings.footerText}</p>
      </footer>
    </div>
  );
}
