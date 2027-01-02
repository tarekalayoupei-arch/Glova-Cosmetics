"use client";

import Link from "next/link";
import type { SiteSettings } from "@/lib/settings";
import { useLang } from "@/app/LanguageProvider";

function AboutFeatureIcon({ index, customIcon }: { index: number; customIcon: string }) {
  const custom = customIcon.trim();
  return (
    <span aria-hidden="true" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fdf0eb] text-[#9a5d52]">
      {custom && custom !== "•" ? (
        <span className="text-xl leading-none">{custom}</span>
      ) : (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          {index === 0 && <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>}
          {index === 1 && <><path d="M20 12.5 12.5 20a2 2 0 0 1-2.8 0L4 14.3V4h10.3L20 9.7a2 2 0 0 1 0 2.8Z" /><circle cx="8" cy="8" r="1.2" /></>}
          {index === 2 && <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4M8.5 10.5l2.2 2.2 4.8-4.8" /></>}
          {index === 3 && <path d="m12 3 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3Z" />}
        </svg>
      )}
    </span>
  );
}

export default function AboutContent({ s }: { s: SiteSettings }) {
  const { lang, t } = useLang();
  const pick = (en: string, ar: string) => (lang === "ar" && ar.trim() ? ar : en);
  const metrics = [
    [s.stat1Num, pick(s.stat1Label, s.stat1LabelAr)],
    [s.stat2Num, pick(s.stat2Label, s.stat2LabelAr)],
    [s.stat3Num, pick(s.stat3Label, s.stat3LabelAr)],
    [s.stat4Num, pick(s.stat4Label, s.stat4LabelAr)],
  ];
  const features = [
    [s.feature1Icon, pick(s.feature1Title, s.feature1TitleAr), pick(s.feature1Text, s.feature1TextAr)],
    [s.feature2Icon, pick(s.feature2Title, s.feature2TitleAr), pick(s.feature2Text, s.feature2TextAr)],
    [s.feature3Icon, pick(s.feature3Title, s.feature3TitleAr), pick(s.feature3Text, s.feature3TextAr)],
    [s.feature4Icon, pick(s.feature4Title, s.feature4TitleAr), pick(s.feature4Text, s.feature4TextAr)],
  ];
  const marketplaces = [
    { url: s.amazonUrl, name: "Amazon.ae", label: t("contact.amazon") },
    { url: s.carrefourUrl, name: "Carrefour", label: t("contact.carrefour") },
  ].filter((marketplace) => marketplace.url);

  return (
    <main id="main-content">
      <section className="mx-auto max-w-6xl px-5 py-14 sm:px-6 md:py-20">
        <div className="mb-8 border-b border-[var(--line)] pb-6">
          <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)] rtl:tracking-normal">{t("about.eyebrow")}</p>
          <h1 className="font-serif text-4xl italic leading-tight text-[var(--primary)] sm:text-5xl">{pick(s.aboutTitle, s.aboutTitleAr)}</h1>
        </div>
        <div className="grid items-start gap-10 lg:grid-cols-2 lg:gap-14">
          <div>
            <p className="mb-9 text-sm font-light leading-7">{pick(s.aboutText, s.aboutTextAr)}</p>
            <div className="grid grid-cols-2 gap-y-6 border-y border-[var(--line)] py-6 sm:grid-cols-4">
              {metrics.map(([number, label], index) => (
                <div key={index} className={`text-center ${index > 0 ? "sm:border-s sm:border-[var(--line)]" : ""}`}>
                  <p dir="ltr" className="font-serif text-4xl italic text-[var(--primary)]">{number}</p>
                  <p className="mt-1 text-[10px]">{label}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {features.map(([icon, title, text], index) => (
              <article key={index} className="rounded-2xl border border-[#dfc1b5]/60 bg-white p-6 shadow-sm transition-shadow hover:shadow-md">
                <div className="mb-4 flex items-center gap-3">
                  <AboutFeatureIcon index={index} customIcon={icon} />
                  <h2 className="text-sm font-medium">{title}</h2>
                </div>
                <p className="text-xs font-light leading-6">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-[var(--line)]/60 bg-white/30 py-14 md:py-20">
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="mb-8 border-b border-[var(--line)] pb-6">
            <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)] rtl:tracking-normal">{t("contact.eyebrow")}</p>
            <h2 className="font-serif text-4xl italic leading-tight text-[var(--primary)] sm:text-5xl">{pick(s.findUsTitle, s.findUsTitleAr)}</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {marketplaces.map(({ url, name, label }) => (
              <a key={name} href={url} target="_blank" rel="noopener noreferrer" className="block rounded-2xl border border-transparent bg-[var(--card)] p-7 transition hover:border-[var(--primary)]">
                <p className="mb-4 text-[9px] uppercase tracking-[0.25em] text-[var(--primary)] rtl:tracking-normal">{t("contact.marketplace")}</p>
                <p className="mb-2 font-serif text-4xl italic text-[var(--primary)]" dir="auto">{name}</p>
                <span className="flex items-center justify-between text-xs">{label}<span aria-hidden="true">↗</span></span>
              </a>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/partner" className="inline-flex items-center gap-3 rounded-full bg-[var(--primary)] px-7 py-3 text-sm font-medium text-white transition hover:opacity-90">
              {pick(s.partnerTitle, s.partnerTitleAr)}<span aria-hidden="true" className="inline-block rtl:-scale-x-100">→</span>
            </Link>
            <Link href="/#catalog" className="inline-flex items-center gap-3 rounded-full border border-[var(--primary)] px-7 py-3 text-sm font-medium text-[var(--primary)] transition hover:bg-[var(--card)]">
              {t("about.exploreProducts")}<span aria-hidden="true" className="inline-block rtl:-scale-x-100">→</span>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}

