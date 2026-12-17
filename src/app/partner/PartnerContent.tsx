"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import type { SiteSettings } from "@/lib/settings";
import { useLang } from "@/app/LanguageProvider";
import PrivacyConsent from "@/app/PrivacyConsent";

type Kind = "contact" | "buyer" | "supplier";

/** Business types of wholesale buyers: identifier, English label, Arabic label. */
const BUSINESS_TYPES: [string, string, string][] = [
  ["pharmacy", "Pharmacy", "صيدلية"],
  ["salon", "Salon", "صالون"],
  ["clinic", "Clinic", "عيادة"],
  ["retailer", "Retailer", "متجر تجزئة"],
  ["online", "Online store", "متجر إلكتروني"],
  ["distributor", "Distributor", "موزّع"],
  ["other", "Other", "أخرى"],
];

const field = "mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm bg-white";

/** One enquiry form with its own privacy consent. Each form is saved with its own tag. */
function Track({ kind }: { kind: Kind }) {
  const { t, lang } = useLang();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const buyer = kind === "buyer";
  const supplier = kind === "supplier";

  useEffect(() => {
    setStatus("");
    setAgree(false);
  }, [kind]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The privacy box is also required by the browser; this guard keeps the rule in one place.
    if (busy || !agree) return;
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const name = String(form.get("name") ?? "").trim();
    const company = String(form.get("company") ?? "").trim();
    const brand = String(form.get("brand") ?? "").trim();
    const website = String(form.get("website") ?? "").trim();
    const businessType = String(form.get("businessType") ?? "");
    const message = String(form.get("message") ?? "").trim();
    // The subject starts with the track, so the team tells buyers from brands at a glance.
    const tag = buyer ? "Wholesale Buyer" : supplier ? "Brand Supply" : "Contact";
    const subject = `[${tag}] ${buyer ? company : supplier ? brand : name}`;
    const details = buyer
      ? [`Company: ${company}`, `Business type: ${BUSINESS_TYPES.find(([id]) => id === businessType)?.[1] ?? businessType}`]
      : supplier
        ? [`Brand / company: ${brand}`, `Catalog / website: ${website}`]
        : [];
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
          type: buyer ? "wholesale" : supplier ? "brand_supply" : "general",
          subject,
          message: [...details, "", message].join("\n"),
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

  const heading = buyer ? "partner.buyers" : "partner.suppliers";
  const card = buyer ? "border border-[#dfc1b5]/60 bg-white shadow-xs" : "border border-[#dfc1b5]/40 bg-[#f4e2db]";
  const placeholder = buyer ? "partner.buyers.placeholder" : supplier ? "partner.suppliers.placeholder" : "enquiry.placeholderGeneral";

  return (
    <section aria-labelledby={`${kind}-title`} className={`mx-auto w-full max-w-3xl rounded-2xl ${card} p-6 sm:p-8`}>
      <p className="text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)] rtl:tracking-normal">{t(`${heading}.eyebrow` as const)}</p>
      <h2 id={`${kind}-title`} className="mt-2 font-serif text-3xl italic leading-tight text-[var(--primary)]">{t(`${heading}.title` as const)}</h2>
      <p className="mt-2 max-w-2xl text-sm font-light leading-7">{t(`${heading}.text` as const)}</p>
      <form onSubmit={submit} className="mt-6 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs">{t("enquiry.name")}<input name="name" required maxLength={120} autoComplete="name" className={field} /></label>
          <label className="block text-xs">{t("enquiry.email")}<input name="email" type="email" required maxLength={254} autoComplete="email" dir="ltr" className={field} /></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {buyer && (
            <label className="block text-xs">{t("form.company")}<input name="company" required maxLength={120} autoComplete="organization" className={field} /></label>
          )}
          {supplier && (
            <label className="block text-xs">{t("partner.brandCompany")}<input name="brand" required maxLength={120} autoComplete="organization" className={field} /></label>
          )}
          <label className="block text-xs">{t("form.phone")}<input name="phone" type="tel" required maxLength={60} autoComplete="tel" dir="ltr" className={field} /></label>
          {buyer && (
            <label className="block text-xs">{t("partner.businessType")}
              <select name="businessType" required defaultValue="" className={field}>
                <option value="" disabled></option>
                {BUSINESS_TYPES.map(([id, english, arabic]) => <option key={id} value={id}>{lang === "ar" ? arabic : english}</option>)}
              </select>
            </label>
          )}
        </div>
        {supplier && (
          <label className="block text-xs">{t("partner.catalogLink")}<input name="website" required type="url" maxLength={500} placeholder="https://" dir="ltr" className={field} /></label>
        )}
        <label className="block text-xs">{t("enquiry.message")}<textarea name="message" required maxLength={4000} rows={5} placeholder={t(placeholder)} className={field} /></label>
        <PrivacyConsent checked={agree} onChange={setAgree} />
        <button type="submit" disabled={busy} className="rounded-full bg-[var(--dark)] px-6 py-3 text-xs text-white disabled:opacity-60">{busy ? t("enquiry.sending") : t("enquiry.sendRequest")}</button>
        {status && <p role="status" className="text-xs text-[var(--primary)]">{status}</p>}
      </form>
    </section>
  );
}

export default function PartnerContent({ s, initialType }: { s: SiteSettings; initialType: "general" | "wholesale" }) {
  const { lang, t } = useLang();
  const searchParams = useSearchParams();
  const mode = searchParams ? (searchParams.get("type") === "general" ? "general" : "wholesale") : initialType;
  const pick = (en: string, ar: string) => (lang === "ar" && ar.trim() ? ar : en);
  if (s.featurePartnerPage === "false") return <main id="main-content" className="mx-auto max-w-3xl px-5 py-20 text-center"><h1 className="font-serif text-4xl italic text-[var(--primary)]">{lang === "ar" ? "هذه الصفحة غير متاحة حالياً" : "This page is currently unavailable"}</h1><p className="mt-4 text-sm text-[#6b5a56]">{lang === "ar" ? "تم إيقاف صفحة الشراكة مؤقتاً من لوحة التحكم." : "The partner page has been temporarily disabled in Master Control Panel."}</p></main>;

  return (
    <main id="main-content" className="mx-auto max-w-6xl px-5 py-14 sm:px-6 md:py-20">
      <div className="mx-auto max-w-2xl text-center">
        <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)] rtl:tracking-normal">{t("contact.eyebrow")}</p>
        <h1 className="font-serif text-4xl italic leading-tight text-[var(--primary)] sm:text-5xl">{mode === "general" ? pick(s.contactPageTitle, s.contactPageTitleAr) : pick(s.partnerPageTitle, s.partnerPageTitleAr)}</h1>
        <p className="mt-4 text-sm font-light leading-7">{mode === "general" ? pick(s.contactPageSubtitle, s.contactPageSubtitleAr) : pick(s.partnerText, s.partnerTextAr)}</p>
      </div>
      {/* Wholesale buyers come first; Korean brands and manufacturers have their own form below. */}
      <div className="mt-10 space-y-10">
        {mode === "general" && <Track kind="contact" />}
        <Track kind="buyer" />
        <Track kind="supplier" />
      </div>
    </main>
  );
}
