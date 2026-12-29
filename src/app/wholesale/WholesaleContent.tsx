"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { SiteSettings } from "@/lib/settings";
import { useLang } from "@/app/LanguageProvider";
import PrivacyConsent from "@/app/PrivacyConsent";

/* ------------------------------------------------------------------ *
 * PART A · 1 — UAE & GCC B2B Wholesale Buyer Trust Bar
 * Four high-converting pillars, styled to Glova's luxury palette.
 * ------------------------------------------------------------------ */

const TRUST_PILLARS: { icon: string; title: string; body: string }[] = [
  {
    icon: "M3 21h18M5 21V8l7-4 7 4v13M9 21v-6h6v6",
    title: "Ready Stock in Dubai",
    body: "Immediate dispatch from our Business Bay, Dubai warehouse — 24–48h UAE delivery & GCC / Export shipping.",
  },
  {
    icon: "M12 3l7 3.5V11c0 4.4-2.9 7.6-7 9-4.1-1.4-7-4.6-7-9V6.5L12 3zM9 12l2.2 2.2L15.5 9.8",
    title: "Dubai Municipality Registered",
    body: "100% compliant & Montaji-approved formulations for UAE pharmacies, clinics & retail.",
  },
  {
    icon: "M4 7h16M4 12h10M4 17h6M17 14l3 3-3 3M17 20l3-3",
    title: "Low MOQ · From 1 Carton",
    body: "Flexible carton-level ordering designed for growing retailers, salons & online stores.",
  },
  {
    icon: "M4 5h16v14H4zM7 9h10M7 13h6M15 16h2",
    title: "Official Tax Invoices (TRN)",
    body: "100% authentic products with full UAE VAT-compliant invoicing.",
  },
];

/* ------------------------------------------------------------------ *
 * PART A · 2 — UAE / GCC buyer segments highlighted in the inquiry form
 * ------------------------------------------------------------------ */

const BUYER_SEGMENTS: { id: string; en: string; ar: string }[] = [
  { id: "pharmacy_clinic", en: "Pharmacy / Clinic", ar: "صيدلية / عيادة" },
  { id: "retail_boutique", en: "Retail Store / Boutique", ar: "متجر تجزئة / بوتيك" },
  { id: "salon_spa", en: "Salon / Spa", ar: "صالون / سبا" },
  { id: "online_reseller", en: "Online Reseller", ar: "بائع إلكتروني" },
  { id: "distributor_export", en: "Regional Distributor / Export", ar: "موزّع إقليمي / تصدير" },
];

const MARKETS = [
  "Dubai",
  "Abu Dhabi",
  "Sharjah",
  "Ajman",
  "Other UAE Emirate",
  "Saudi Arabia (KSA)",
  "Qatar",
  "Kuwait",
  "Oman",
  "Bahrain",
  "Other GCC",
  "Africa / Export",
];

const field = "mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm bg-white";

const RATE_CARD_MESSAGE =
  "Hello Glova Team, I'm a B2B buyer interested in receiving your Dubai Wholesale Rate Card & Ready Stock catalog.";

export default function WholesaleContent({ s }: { s: SiteSettings }) {
  const { lang, t } = useLang();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);

  // WhatsApp number comes from the live admin settings, digits only, ready for wa.me.
  const [whatsappHref, setWhatsappHref] = useState("");
  useEffect(() => {
    const digits = (s.whatsapp || "").replace(/\D/g, "");
    setWhatsappHref(
      digits
        ? `https://wa.me/${digits}?text=${encodeURIComponent(RATE_CARD_MESSAGE)}`
        : `mailto:info@glova.ae?subject=${encodeURIComponent("Wholesale Rate Card Request")}&body=${encodeURIComponent(RATE_CARD_MESSAGE)}`,
    );
  }, [s.whatsapp]);

  const pick = (en: string, ar: string) => (lang === "ar" && ar.trim() ? ar : en);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !agree) return;
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const name = String(form.get("name") ?? "").trim();
    const company = String(form.get("company") ?? "").trim();
    const segment = String(form.get("segment") ?? "");
    const market = String(form.get("market") ?? "");
    const volume = String(form.get("volume") ?? "").trim();
    const segmentLabel = BUYER_SEGMENTS.find((item) => item.id === segment)?.en ?? segment;
    const details = [
      `Company: ${company}`,
      `Buyer segment: ${segmentLabel}`,
      market ? `Market: ${market}` : "",
      volume ? `Approx. monthly volume: ${volume}` : "",
    ].filter(Boolean);
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email: form.get("email"),
          phone: form.get("phone") || "",
          type: "wholesale",
          subject: `[Wholesale Buyer] ${company}`,
          message: [...details, "", String(form.get("message") ?? "").trim()].join("\n"),
        }),
      });
      if (response.ok) {
        formEl.reset();
        setAgree(false);
        setStatus(t("enquiry.thanks"));
      } else {
        setStatus(t("enquiry.error"));
      }
    } catch {
      setStatus(t("enquiry.offline"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main-content" className="pb-20">
      {/* ---------- Hero + dual B2B CTA ---------- */}
      <section className="bg-[var(--card)] px-5 pb-12 pt-14 sm:px-6 md:pb-16 md:pt-20">
        <div className="mx-auto max-w-5xl text-center">
          <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)] rtl:tracking-normal">
            {pick("B2B Wholesale · UAE & GCC", "جملة B2B · الإمارات ودول الخليج")}
          </p>
          <h1 className="font-serif text-4xl italic leading-tight text-[var(--primary)] sm:text-5xl md:text-6xl">
            {pick(
              "Korean Skincare Wholesale — Ready Stock in Dubai",
              "منتجات العناية الكورية بالجملة — متوفرة في دبي",
            )}
          </h1>
          <p className="mx-auto mt-5 max-w-3xl text-sm font-light leading-7 text-[var(--dark)]/80">
            {pick(
              "Glova Cosmetics supplies authentic Korean skincare and K-beauty to pharmacies, clinics, salons, spas, boutiques, online resellers and regional distributors across Dubai, Abu Dhabi, Sharjah, Ajman, KSA, Qatar, Kuwait, Oman, Bahrain and Africa export markets. Every order ships from our Business Bay, Dubai warehouse with Montaji-approved formulations and UAE VAT-compliant tax invoicing.",
              "تورّد Glova Cosmetics منتجات العناية الكورية الأصلية للصيدليات والعيادات والصالونات والسبا والمتاجر والبائعين الإلكترونيين والموزعين في دبي وأبوظبي والشارقة وعجمان والسعودية وقطر والكويت وعُمان والبحرين وأسواق التصدير للأفريقيا، من مستودعنا في الخليج التجاري بدبي.",
            )}
          </p>

          {/* PART A · 2 — Request Rate Card on WhatsApp + Wholesale Application */}
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex w-full items-center justify-center gap-2.5 rounded-full bg-[#25D366] px-7 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 sm:w-auto"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12.04 2c-5.46 0-9.9 4.44-9.9 9.9 0 1.75.46 3.45 1.32 4.94L2 22l5.3-1.39a9.86 9.86 0 0 0 4.74 1.21h.01c5.45 0 9.9-4.44 9.9-9.9 0-2.64-1.03-5.13-2.9-7A9.82 9.82 0 0 0 12.04 2zm0 1.8a8 8 0 0 1 5.7 2.36 8 8 0 0 1 2.36 5.7c0 4.46-3.63 8.08-8.1 8.08a8.2 8.2 0 0 1-4.15-1.14l-.3-.18-3.11.82.83-3.04-.19-.31a8.06 8.06 0 0 1-1.24-4.3c0-4.45 3.63-8.08 8.2-8.08zm-3.4 4.16c-.17 0-.44.06-.67.31-.23.25-.88.86-.88 2.1 0 1.24.9 2.44 1.03 2.6.13.17 1.76 2.8 4.3 3.82 2.13.84 2.56.67 3.03.63.46-.05 1.5-.61 1.71-1.2.21-.6.21-1.11.15-1.22-.06-.1-.23-.17-.48-.29-.25-.13-1.5-.74-1.73-.82-.23-.09-.4-.13-.56.12-.17.25-.65.82-.8.99-.14.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.15-.25-.02-.38.11-.51.11-.11.25-.29.37-.44.13-.15.17-.25.25-.42.09-.17.04-.31-.02-.44-.06-.12-.55-1.36-.76-1.86-.2-.48-.4-.42-.55-.43l-.14-.01z" />
              </svg>
              {pick("Request Rate Card on WhatsApp", "اطلب بطاقة الأسعار عبر واتساب")}
            </a>
            <a
              href="#wholesale-inquiry"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[var(--dark)] px-7 py-3.5 text-sm font-semibold text-[var(--dark)] transition hover:bg-[var(--dark)] hover:text-white sm:w-auto"
            >
              {pick("Submit Wholesale Application", "أرسل طلب الجملة")}
            </a>
          </div>
          <p className="mt-3 text-[11px] text-[var(--dark)]/55">
            {pick(
              "Rate card & ready-stock catalog sent within one business day · AED pricing · Excludes 5% UAE VAT",
              "تُرسل بطاقة الأسعار خلال يوم عمل واحد · الأسعار بالدرهم · لا تشمل ضريبة القيمة المضافة ٥٪",
            )}
          </p>
        </div>
      </section>

      {/* ---------- PART A · 1 — UAE Wholesale Buyer Trust Bar (4 pillars) ---------- */}
      <section
        aria-label="UAE and GCC wholesale buyer guarantees"
        className="mx-auto -mt-8 max-w-6xl px-5 sm:px-6"
      >
        <ul className="grid gap-3 rounded-2xl border border-[var(--line)] bg-white p-4 shadow-[0_18px_45px_rgba(46,21,32,0.07)] sm:grid-cols-2 sm:p-5 lg:grid-cols-4">
          {TRUST_PILLARS.map((pillar) => (
            <li key={pillar.title} className="flex gap-3 rounded-xl bg-[#fdfaf8] p-4">
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)]"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d={pillar.icon} />
                </svg>
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold leading-5 text-[var(--primary)]">{pillar.title}</span>
                <span className="mt-1 block text-[11.5px] font-light leading-5 text-[var(--dark)]/70">{pillar.body}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* ---------- Buyer segments ---------- */}
      <section className="mx-auto max-w-6xl px-5 pt-14 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)] rtl:tracking-normal">
            {pick("Who we supply", "من نُورّد")}
          </p>
          <h2 className="mt-2 font-serif text-3xl italic text-[var(--primary)]">
            {pick("Built for UAE & GCC B2B buyers", "مصمم للمشترين في الإمارات ودول الخليج")}
          </h2>
        </div>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {BUYER_SEGMENTS.map((segment) => (
            <li key={segment.id} className="rounded-xl border border-[var(--line)] bg-white px-4 py-5 text-center shadow-xs">
              <span className="mx-auto flex h-8 w-8 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)]">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm-7 8a7 7 0 0 1 14 0" />
                </svg>
              </span>
              <p className="mt-3 text-[13px] font-semibold text-[var(--primary)]">{pick(segment.en, segment.ar)}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* ---------- PART A · 2 — Buyer-focused B2B inquiry (keeps the existing enquiry API) ---------- */}
      <section id="wholesale-inquiry" className="mx-auto max-w-3xl px-5 pt-16 sm:px-6">
        <section aria-labelledby="wholesale-form-title" className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-6 shadow-xs sm:p-8">
          <p className="text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)] rtl:tracking-normal">
            {pick("Wholesale application", "طلب الجملة")}
          </p>
          <h2 id="wholesale-form-title" className="mt-2 font-serif text-3xl italic leading-tight text-[var(--primary)]">
            {pick("Request your Dubai Wholesale Rate Card", "اطلب بطاقة أسعار الجملة من دبي")}
          </h2>
          <p className="mt-2 max-w-2xl text-sm font-light leading-7">
            {pick(
              "Tell us your buyer segment and target market and our B2B team replies with the ready-stock rate card, carton MOQ and export lead times.",
              "أخبرنا بنشاطك وسوقك المستهدف وسيقوم فريق الجملة لدينا بإرسال بطاقة الأسعار والكمية الدنيا للكرتون ومواعيد التصدير.",
            )}
          </p>
          <form onSubmit={submit} className="mt-6 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                {t("enquiry.name")}
                <input name="name" required maxLength={120} autoComplete="name" className={field} />
              </label>
              <label className="block text-xs">
                {t("form.company")}
                <input name="company" required maxLength={120} autoComplete="organization" className={field} />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                {t("enquiry.email")}
                <input name="email" type="email" required maxLength={254} autoComplete="email" dir="ltr" className={field} />
              </label>
              <label className="block text-xs">
                {t("form.phone")}
                <input name="phone" type="tel" required maxLength={60} autoComplete="tel" dir="ltr" className={field} />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                {pick("Buyer segment", "نوع النشاط")}
                <select name="segment" required defaultValue="" className={field}>
                  <option value="" disabled></option>
                  {BUYER_SEGMENTS.map((segment) => (
                    <option key={segment.id} value={segment.id}>
                      {pick(segment.en, segment.ar)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs">
                {pick("Delivery market", "سوق التسليم")}
                <select name="market" defaultValue="Dubai" className={field}>
                  {MARKETS.map((market) => (
                    <option key={market} value={market}>{market}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-xs">
              {pick("Approx. monthly volume (cartons)", "الكمية الشهرية التقريبية (كراتين)")}
              <input name="volume" maxLength={60} placeholder={pick("e.g. 5–10 cartons", "مثال: ٥–١٠ كراتين")} className={field} />
            </label>
            <label className="block text-xs">
              {t("enquiry.message")}
              <textarea
                name="message"
                required
                maxLength={4000}
                rows={5}
                placeholder={pick(
                  "Brands, categories and carton quantities you need — e.g. NUMBUZIN, VT Cosmetics, DR.ALTHEA, MISSHA, TOCOBO, CELIMAX, ABIB serums, sunscreens, sheet masks, cleansers.",
                  "العلامات والفئات وكميات الكراتين المطلوبة — مثال: NUMBUZIN وVT Cosmetics وDR.ALTHEA وMISSHA وTOCOBO وCELIMAX وABIB.",
                )}
                className={field}
              />
            </label>
            <PrivacyConsent checked={agree} onChange={setAgree} />
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={busy} className="rounded-full bg-[var(--dark)] px-6 py-3 text-xs text-white disabled:opacity-60">
                {busy ? t("enquiry.sending") : t("enquiry.sendRequest")}
              </button>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-[#25D366] px-5 py-3 text-xs font-semibold text-[#128C4A] transition hover:bg-[#25D366] hover:text-white"
              >
                {pick("Prefer WhatsApp? Get the rate card instantly", "الأسرع عبر واتساب — احصل على بطاقة الأسعار")}
              </a>
            </div>
            {status && <p role="status" className="text-xs text-[var(--primary)]">{status}</p>}
          </form>
        </section>

        {/* Location / contact strip for local SEO + buyer convenience */}
        <div className="mt-8 grid gap-3 rounded-2xl border border-[var(--line)] bg-white p-5 shadow-xs sm:grid-cols-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--primary)]">Warehouse</p>
            <p className="mt-1.5 text-[13px] leading-6 text-[var(--dark)]/75">Business Bay, Dubai, UAE</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--primary)]">{pick("Company", "الشركة")}</p>
            <p className="mt-1.5 text-[13px] leading-6 text-[var(--dark)]/75">Glova Swiss General Trading L.L.C</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--primary)]">{pick("Contact", "التواصل")}</p>
            <p className="mt-1.5 text-[13px] leading-6 text-[var(--dark)]/75" dir="ltr">{s.contactPhone || "+971 56 903 2939"} · info@glova.ae</p>
          </div>
        </div>
      </section>
    </main>
  );
}
