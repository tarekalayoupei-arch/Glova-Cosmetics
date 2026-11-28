"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import type { SiteSettings } from "@/lib/settings";
import { useLang } from "@/app/LanguageProvider";

export default function PartnerContent({ s, initialType }: { s: SiteSettings; initialType: "general" | "wholesale" }) {
  const { lang, t } = useLang();
  const searchParams = useSearchParams();
  const mode = searchParams ? (searchParams.get("type") === "general" ? "general" : "wholesale") : initialType;
  const pick = (en: string, ar: string) => (lang === "ar" && ar.trim() ? ar : en);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStatus("");
  }, [mode]);

  async function submitEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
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
          type: mode,
          subject: form.get("subject"),
          message: form.get("message"),
        }),
      });
      const data = await response.json();
      if (response.ok) {
        formEl.reset();
        setStatus(t("enquiry.thanks"));
      } else {
        setStatus(lang === "ar" ? t("enquiry.error") : data.error || t("enquiry.error"));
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
      <section aria-labelledby="partner-enquiry-title" className="mx-auto mt-8 w-full max-w-4xl rounded-2xl border border-[var(--line)]/70 bg-white p-6 sm:p-7">
        <h2 id="partner-enquiry-title" className="mb-2 font-serif text-3xl italic text-[var(--primary)]">{t("contact.enquiryTitle")}</h2>
        <p className="mb-5 text-xs font-light leading-6">{mode === "general" ? t("contact.generalIntro") : t("contact.enquiryIntro")}</p>
        <form onSubmit={submitEnquiry} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">{t("enquiry.name")}<input name="name" required maxLength={120} autoComplete="name" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
            <label className="block text-xs">{t("enquiry.email")}<input name="email" type="email" required maxLength={254} autoComplete="email" dir="ltr" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">{t("enquiry.phone")}<input name="phone" maxLength={60} autoComplete="tel" dir="ltr" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
            <div className="block text-xs">
              <p>{t("contact.type")}</p>
              <p aria-live="polite" className="mt-1 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-4 py-2.5 text-sm text-[var(--dark)]">
                {mode === "general" ? t("contact.general") : t("contact.wholesale")}
              </p>
              <input type="hidden" name="type" value={mode} />
            </div>
          </div>
          <label className="block text-xs">{t("contact.subject")}<input name="subject" required maxLength={180} className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
          <label className="block text-xs">{t("enquiry.message")}<textarea name="message" required maxLength={4000} rows={4} className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
          <button type="submit" disabled={busy} className="rounded-full bg-[var(--dark)] px-6 py-3 text-xs text-white disabled:opacity-60">{busy ? t("enquiry.sending") : t("enquiry.send")}</button>
          {status && <p role="status" className="text-xs text-[var(--primary)]">{status}</p>}
        </form>
      </section>
    </main>
  );
}
