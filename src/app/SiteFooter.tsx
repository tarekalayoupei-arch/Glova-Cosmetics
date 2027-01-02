"use client";

import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { SiteSettings } from "@/lib/settings";
import { NAV_TARGETS } from "@/lib/i18n";
import type { TKey } from "@/lib/i18n";
import { resolvePolicyText } from "@/lib/policy-defaults";
import type { PolicyId } from "@/lib/policy-defaults";
import { useLang } from "./LanguageProvider";
import Modal from "./Modal";
import { InstagramIcon, TikTokIcon, WhatsAppIcon } from "./SocialIcons";

const BASE_QUICK_LINKS: { key: TKey; href: string }[] = [
  { key: "footer.catalog", href: NAV_TARGETS["nav.shop"] },
  { key: "nav.brands", href: NAV_TARGETS["nav.brands"] },
  { key: "nav.about", href: NAV_TARGETS["nav.about"] },
  { key: "nav.contact", href: NAV_TARGETS["nav.contact"] },
];

/** Quick links, with the Wholesale page inserted only while the admin switch is on. */
function quickLinks(showWholesale: boolean): { key: TKey; href: string }[] {
  if (!showWholesale) return BASE_QUICK_LINKS;
  const wholesale = { key: "nav.wholesale" as TKey, href: NAV_TARGETS["nav.wholesale"] };
  const index = BASE_QUICK_LINKS.findIndex((link) => link.key === "nav.contact");
  return [...BASE_QUICK_LINKS.slice(0, index < 0 ? BASE_QUICK_LINKS.length : index), wholesale, ...BASE_QUICK_LINKS.slice(index < 0 ? BASE_QUICK_LINKS.length : index)];
}

function ColumnTitle({ children }: { children: ReactNode }) {
  return <h3 className="mb-5 text-[11px] font-medium uppercase tracking-[0.22em] text-[#dfc1b5]">{children}</h3>;
}

export default function SiteFooter({ s }: { s: SiteSettings }) {
  const { t, lang } = useLang();
  const pick = (en: string, ar: string) => (lang === "ar" && ar.trim() ? ar : en);

  const [policy, setPolicy] = useState<PolicyId | null>(null);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const whatsappDigits = (s.whatsapp || s.contactPhone).replace(/\D/g, "");
  // Icons appear only for accounts that are configured in /admin, so there are no dead links.
  type Social = { href: string; label: string; icon: ReactNode };
  const socials: Social[] = [];
  if (s.instagram) socials.push({ href: s.instagram, label: "Instagram", icon: <InstagramIcon /> });
  if (whatsappDigits && s.featureWhatsApp !== "false") socials.push({ href: `https://wa.me/${whatsappDigits}`, label: "WhatsApp", icon: <WhatsAppIcon /> });
  if (s.tiktok) socials.push({ href: s.tiktok, label: "TikTok", icon: <TikTokIcon /> });

  const policies: Record<PolicyId, { key: TKey; en: string; ar: string }> = {
    shipping: { key: "footer.shipping", en: s.shippingPolicy, ar: s.shippingPolicyAr },
    returns: { key: "footer.returns", en: s.returnPolicy, ar: s.returnPolicyAr },
    privacy: { key: "footer.privacy", en: s.privacyPolicy, ar: s.privacyPolicyAr },
    terms: { key: "footer.terms", en: s.termsPolicy, ar: s.termsPolicyAr },
  };
  const policyContent = policy ? resolvePolicyText(policies[policy][lang], policy, lang) : null;

  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (response.ok) {
        setEmail("");
        setStatus({ ok: true, text: t("footer.subscribed") });
      } else {
        setStatus({ ok: false, text: t("footer.subError") });
      }
    } catch {
      setStatus({ ok: false, text: t("footer.offline") });
    } finally {
      setBusy(false);
    }
  }

  const linkClass = "text-sm text-[#fdf0eb]/75 transition hover:text-white";

  return (
    <footer className="bg-[var(--dark,#2e1520)] text-[#fdf0eb]">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-14 sm:px-6 md:grid-cols-2 md:py-16 lg:grid-cols-[1.3fr_0.9fr_1.1fr_1.4fr] lg:gap-10">
        {/* 1 · Brand */}
        <div>
          <a href="/" aria-label={s.brandName} className="inline-flex">
            {s.logoUrl ? (
              // The bronze logo is rendered in cream so it stays legible on dark plum.
              // The plate keeps the cream logo on dark plum if a browser darkens the page.
              <span className="brand-logo-plate-dark -m-2 inline-block rounded-2xl p-2">
                <img src={s.logoUrl} alt={s.brandName} width={150} height={70} className="h-14 w-auto object-contain opacity-95 [filter:brightness(0)_invert(1)]" />
              </span>
            ) : (
              <span className="font-serif text-2xl italic">{s.brandName}</span>
            )}
          </a>
          <p className="mt-5 max-w-xs text-sm leading-7 text-[#fdf0eb]/75">{pick(s.footerTagline, s.footerTaglineAr)}</p>
          {socials.length > 0 && (
            <div className="mt-6">
              <p className="sr-only">{t("footer.follow")}</p>
              <ul className="flex gap-3">
                {socials.map((social) => (
                  <li key={social.label}>
                    <a
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${t("footer.follow")} ${social.label}`}
                      title={social.label}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-[#fdf0eb]/25 text-[#fdf0eb]/85 transition hover:border-[#dfc1b5] hover:bg-[#dfc1b5] hover:text-[#2e1520]"
                    >
                      {social.icon}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* 2 · Quick links */}
        <nav aria-label={t("footer.quick")}>
          <ColumnTitle>{t("footer.quick")}</ColumnTitle>
          <ul className="space-y-3">
            {quickLinks(s.featureWholesaleNav !== "false").map((link) => (
              <li key={link.key}>
                <a href={link.href} className={linkClass}>
                  {t(link.key)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {/* 3 · Customer care & policies */}
        <div>
          <ColumnTitle>{t("footer.care")}</ColumnTitle>
          <ul className="space-y-3">
            {(Object.keys(policies) as PolicyId[]).map((id) => (
              <li key={id}>
                <button type="button" onClick={() => setPolicy(id)} className={`${linkClass} text-start`}>
                  {t(policies[id].key)}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* 4 · Office + newsletter */}
        <div>
          <ColumnTitle>{t("footer.office")}</ColumnTitle>
          <address className="space-y-2.5 text-sm not-italic leading-6 text-[#fdf0eb]/75">
            {s.contactName && <p className="font-medium text-[#fdf0eb]">{s.contactName.trim() === "Tarek Alayoupei" ? "Glova Cosmetics" : s.contactName}</p>}
            {s.contactAddress && <p>{pick(s.contactAddress, s.contactAddressAr)}</p>}
            {s.contactEmail && (
              <p>
                <span className="sr-only">{t("footer.email")}: </span>
                <a href={`mailto:${s.contactEmail}`} className="break-all transition hover:text-white">
                  {s.contactEmail}
                </a>
              </p>
            )}
          </address>

          {s.featureNewsletter !== "false" && <div className="mt-8 border-t border-[#fdf0eb]/15 pt-6">
            <h3 className="font-serif text-xl italic text-[#fdf0eb]">{pick(s.newsletterTitle, s.newsletterTitleAr)}</h3>
            <p className="mt-1.5 text-xs leading-6 text-[#fdf0eb]/65">{pick(s.newsletterText, s.newsletterTextAr)}</p>
            <form onSubmit={subscribe} className="mt-4 flex overflow-hidden rounded-full border border-[#fdf0eb]/25 bg-white/5 focus-within:border-[#dfc1b5]">
              <label className="min-w-0 flex-1">
                <span className="sr-only">{t("footer.emailPlaceholder")}</span>
                <input
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("footer.emailPlaceholder")}
                  className="w-full bg-transparent px-5 py-3 text-sm text-[#fdf0eb] outline-none placeholder:text-[#fdf0eb]/45"
                />
              </label>
              <button type="submit" disabled={busy} className="shrink-0 bg-[#dfc1b5] px-5 text-xs font-medium text-[#2e1520] transition hover:bg-white disabled:opacity-60">
                {busy ? t("footer.subscribing") : t("footer.subscribe")}
              </button>
            </form>
            <p role="status" className={`mt-2 min-h-5 text-xs ${status?.ok ? "text-[#dfc1b5]" : "text-rose-200"}`}>
              {status?.text}
            </p>
          </div>}
        </div>
      </div>

      <div className="border-t border-[#fdf0eb]/10">
        <div className="mx-auto max-w-7xl px-5 py-5 text-center text-[11px] text-[#fdf0eb]/55 sm:px-6">
          <div className="flex flex-col items-center justify-between gap-2 md:flex-row md:text-start">
            <p>{pick(s.footerText, t("footer.rights"))}</p>
            <p lang="en" dir="ltr" className="text-[#dfc1b5]/80 text-xs tracking-wide">
              Designed &amp; Developed by Tarek Alayoupei
            </p>
          </div>
          <p className="mt-2">{t("footer.trademark")}</p>
        </div>
      </div>

      <Modal open={policy !== null} onClose={() => setPolicy(null)} title={policy ? t(policies[policy].key) : ""} closeLabel={t("action.close")}>
        {policyContent && (
          <div className="space-y-5 text-sm leading-7">
            {policyContent.kind === "default"
              ? policyContent.sections.map(({ heading, body }, index) => (
                  <section key={index}>
                    <h3 className="mb-1 text-sm font-medium text-[var(--dark,#2e1520)]">{heading}</h3>
                    <p className="whitespace-pre-line text-[var(--dark,#2e1520)]/80">{body}</p>
                  </section>
                ))
              : policyContent.paragraphs.map((paragraph, index) => (
                  <p key={index} className="whitespace-pre-line">{paragraph}</p>
                ))}
          </div>
        )}
      </Modal>
    </footer>
  );
}
