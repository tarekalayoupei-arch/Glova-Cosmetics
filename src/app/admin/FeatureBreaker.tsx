"use client";

import type { SiteSettings } from "@/lib/settings";
import { updateSettings } from "./actions";

const GROUPS: { title: string; fields: [keyof SiteSettings, string][] }[] = [
  { title: "Storefront Functions", fields: [
    ["featureCheckout", "Online Checkout & Cart"], ["enableCardPayment", "Card Payment (Stripe)"], ["featureCod", "Cash on Delivery (COD)"],
    ["featurePromoCodes", "Promo Codes Input"], ["featureLowStockCounter", "Low-Stock Scarcity Counter (≤10)"], ["featureBrands", "Brands Carousel"],
    ["featurePartnerPage", "Wholesale / Partner Page (/partner)"], ["featureNewsletter", "Newsletter Signup"], ["featureWhatsApp", "Floating WhatsApp Button"],
    ["featureRatings", "Customer Reviews / Ratings Display"], ["featureArabic", "Arabic Language Switcher"],
  ] },
  { title: "Admin Operations", fields: [
    ["adminStrictPrintLock", "Strict Pick-and-Pack Print Lock"], ["adminCustomerEmails", "Automatic Customer Status Emails"],
    ["adminFefoAlerts", "FEFO Expiry Color Alerts"], ["adminLowStockBanner", "Low-Stock Admin Banner"],
    ["adminProfitDisplay", "Net Profit & Margin Display"], ["adminBarcodeScan", "Barcode Quick-Scan"],
  ] },
];

export default function FeatureBreaker({ s }: { s: SiteSettings }) {
  return <details className="rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs">
    <summary className="cursor-pointer px-5 py-4"><span className="font-serif text-2xl italic text-[#9a5d52]">Enable &amp; Disable Functions (Master Control Panel)</span><span className="mt-1 block text-xs text-[#6b5a56]">Instant feature breakers. All functions default to ON for backward compatibility.</span></summary>
    <form action={updateSettings} className="space-y-5 px-5 pb-5">
      {GROUPS.map((group) => <section key={group.title}><h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#9a5d52]">{group.title}</h3><div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{group.fields.map(([key, label]) => <label key={key} className="flex items-center justify-between gap-3 rounded-xl border border-[#f1e4df] bg-[#fdfaf8] px-3 py-2.5 text-xs"><span>{label}</span><input type="hidden" name={`${key}Present`} value="1" /><input type="checkbox" name={key} defaultChecked={s[key] !== "false"} className="h-4 w-4 accent-[#9a5d52]" /></label>)}</div></section>)}
      <button className="rounded-full bg-[#2e1520] px-6 py-2.5 text-xs font-medium text-white">Save Master Functions</button>
    </form>
  </details>;
}
