"use client";

import type { CSSProperties, ReactNode } from "react";
import type { SiteSettings } from "@/lib/settings";
import { useLang } from "./LanguageProvider";
import SiteHeader from "./SiteHeader";
import SiteFooter from "./SiteFooter";

/** Shared public-page frame using the editable storefront colors and branding. */
export default function StorefrontShell({ s, children }: { s: SiteSettings; children: ReactNode }) {
  const { t } = useLang();
  const colors = {
    "--primary": s.primaryColor,
    "--dark": s.darkColor,
    "--bg": s.bgColor,
    "--card": s.cardColor,
    "--line": s.borderColor,
  } as CSSProperties;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--dark)]" style={colors}>
      <a href="#main-content" className="skip-link">{t("skip.link")}</a>
      <SiteHeader brandName={s.brandName} logoUrl={s.logoUrl} announcement={s.announcement} showWholesaleNav={s.featureWholesaleNav !== "false"} />
      {children}
      <SiteFooter s={s} />
    </div>
  );
}
