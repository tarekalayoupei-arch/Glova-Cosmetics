"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import type { SiteSettings } from "@/lib/settings";
import { useLang } from "@/app/LanguageProvider";
import PrivacyConsent from "@/app/PrivacyConsent";

export default function PartnerContent({ s, initialType }: { s: SiteSettings; initialType: "general" | "wholesale" }) {
  const { lang, t } = useLang();
  const searchParams = useSearchParams();
  const mode = searchParams ? (searchParams.get("type") === "general" ? "general" : "wholesale") : initialType;
  const pick = (en: string, ar: string) => (lang === "ar" && ar.trim() ? ar : en);
  const wholesale = mode === "wholesale";
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);
  const field = "mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm";

  useEffect(() => {
    setStatus("");
    setAgree(false);
  }, [mode]);

  async function submitEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The privacy box is required by the browser as well; this guard keeps the rule in one place.
    if (busy || !agree) return;
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const name = String(form.get("name") ?? "").trim();
    const company = String(form.get("company") ?? "").trim();
    const message = String(form.get("message") ?? "").trim();
    // The subject is generated here, so the form stays short and the dashboard entry stays recognisable.
    const subject = wholesale ? `Wholesale Enquiry - ${company || name}` : `Contact Request - ${name}`;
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
          type: mode,
          subject,
          message: company ? `Company: ${company}\n\n${message}` : message,
        }),
      });
      if (response.ok) {
        formEl.reset();
        setAgree(false);
        setStatus(t("enquiry.thanks"));
      } else {
        setStatus(lang === "ar" ? t("enquiry.error") : (await response.json().catch(() => ({}))).error || t("enquiry.error"));
      }
    } catch {
      setStatus(t("enquiry.offline"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main-content" className="mx-auto max-w-6xl px-5 py-14 sm:px-6 md:py-20">
      <div className="mx-auto max-w-2xl text-center">
        <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)] rtl:tracking-normal">{t("contact.eyebrow")}</p>
        <h1 className="font-serif text-4xl italic leading-tight text-[var(--primary)] sm:text-5xl">{mode === "general" ? pick(s.contactPageTitle, s.contactPageTitleAr) : pick(s.partnerPageTitle, s.partnerPageTitleAr)}</h1>
        <p className="mt-4 text-sm font-light leading-7">{mode === "general" ? pick(s.contactPageSubtitle, s.contactPageSubtitleAr) : pick(s.partnerText, s.partnerTextAr)}</p>
      </div>
      <section aria-labelledby="partner-enquiry-title" className="mx-auto mt-8 w-full max-w-4xl rounded-2xl border border-[#dfc1b5]/60 bg-white p-6 shadow-xs sm:p-7">
        <h2 id="partner-enquiry-title" className="mb-2 font-serif text-3xl italic text-[var(--primary)]">{t("contact.enquiryTitle")}</h2>
        <p className="mb-5 text-xs font-light leading-6">{mode === "general" ? t("contact.generalIntro") : t("contact.enquiryIntro")}</p>
        <form onSubmit={submitEnquiry} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              {t("enquiry.name")}
              <input name="name" required maxLength={120} autoComplete="name" className={field} />
            </label>
            <label className="block text-xs">
              {t("enquiry.email")}
              <input name="email" type="email" required maxLength={254} autoComplete="email" dir="ltr" className={field} />
            </label>
          </div>
          <div className={wholesale ? "grid gap-3 sm:grid-cols-2" : ""}>
            <label className="block text-xs">
              {t("form.phone")}
              <input name="phone" type="tel" required maxLength={60} autoComplete="tel" dir="ltr" className={field} />
            </label>
            {wholesale && (
              <label className="block text-xs">
                {t("form.company")}
                <input name="company" required maxLength={120} autoComplete="organization" className={field} />
              </label>
            )}
          </div>
          {wholesale && (
            <div className="block text-xs">
              <p>{t("contact.type")}</p>
              <p aria-live="polite" className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-4 py-2.5 text-sm text-[var(--dark)]">
                {t("contact.wholesale")}
              </p>
            </div>
          )}
          <input type="hidden" name="type" value={mode} />
          <label className="block text-xs">
            {t("enquiry.message")}
            <textarea
              name="message"
              required
              maxLength={wholesale ? 3900 : 4000}
              rows={5}
              placeholder={wholesale ? t("enquiry.placeholderWholesale") : t("enquiry.placeholderGeneral")}
              className={field}
            />
          </label>
          <PrivacyConsent checked={agree} onChange={setAgree} />
          <button type="submit" disabled={busy} className="rounded-full bg-[var(--dark)] px-6 py-3 text-xs text-white disabled:opacity-60">
            {busy ? t("enquiry.sending") : t("enquiry.sendRequest")}
          </button>
          {status && (
            <p role="status" className="text-xs text-[var(--primary)]">
              {status}
            </p>
          )}
        </form>
      </section>
    </main>
  );
}
