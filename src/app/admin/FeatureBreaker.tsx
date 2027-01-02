"use client";

import type { SiteSettings } from "@/lib/settings";

const GROUPS: { title: string; fields: [keyof SiteSettings, string][] }[] = [
  { title: "Storefront Functions", fields: [
    ["featureCheckout", "Online Checkout & Cart"], ["enableCardPayment", "Card Payment (Stripe)"], ["featureCod", "Cash on Delivery (COD)"],
    ["featurePromoCodes", "Promo Codes Input"], ["featureLowStockCounter", "Low-Stock Scarcity Counter (≤10)"], ["featureBrands", "Brands Carousel"],
    ["featurePartnerPage", "Wholesale / Partner Page (/partner)"], ["featureWholesaleNav", "Show Wholesale Page in Navigation"], ["featureNewsletter", "Newsletter Signup"], ["featureWhatsApp", "Floating WhatsApp Button"],
    ["featureRatings", "Customer Reviews / Ratings Display"], ["featureArabic", "Arabic Language Switcher"],
  ] },
  { title: "Admin Operations", fields: [
    ["adminStrictPrintLock", "Strict Pick-and-Pack Print Lock"], ["adminCustomerEmails", "Automatic Customer Status Emails"],
    ["adminFefoAlerts", "FEFO Expiry Color Alerts"], ["adminLowStockBanner", "Low-Stock Admin Banner"],
    ["adminProfitDisplay", "Net Profit & Margin Display"], ["adminBarcodeScan", "Barcode Quick-Scan"],
  ] },
];

/** Switch fields only. They live inside the System Settings form and are saved by its single “Save all changes” button. */
export default function FeatureBreaker({ s, isGuest = false }: { s: SiteSettings; /** Guest preview: the switches stay visible but cannot be changed (writes are blocked server-side too). */ isGuest?: boolean }) {
  return <details className="rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs">
    <summary className="cursor-pointer px-5 py-4"><span className="font-serif text-2xl italic text-[#9a5d52]">Enable &amp; Disable Functions (Master Control Panel)</span>{isGuest && <span className="ms-3 rounded-full bg-[#fdf0eb] px-2.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-[#9a5d52]">Guest · read-only</span>}{s.maintenanceMode === true && <span className="ms-3 rounded-full bg-[#2e1520] px-2.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-white">Maintenance ON</span>}<span className="mt-1 block text-xs text-[#6b5a56]">Instant feature breakers. All functions default to ON for backward compatibility.</span></summary>
    <div className="space-y-5 px-5 pb-5">
      {GROUPS.map((group) => <section key={group.title}><h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#9a5d52]">{group.title}</h3><div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{group.fields.map(([key, label]) => <label key={key} className="flex items-center justify-between gap-3 rounded-xl border border-[#f1e4df] bg-[#fdfaf8] px-3 py-2.5 text-xs"><span>{label}</span><input type="hidden" name={`${key}Present`} value="1" /><input type="checkbox" name={key} defaultChecked={s[key] !== "false"} disabled={isGuest} className="h-4 w-4 accent-[#9a5d52] disabled:opacity-50" /></label>)}</div></section>)}
      <section>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-[#9a5d52]">System Settings</h3>
        <div className="space-y-3 rounded-xl border border-[#f1e4df] bg-[#fdfaf8] p-4">
          <label className="flex cursor-pointer items-center justify-between gap-4 text-xs">
            <span>
              <span className="block font-semibold text-[#2e1520]">Maintenance Mode (Pause Public Storefront)</span>
              <span className="mt-0.5 block text-[11px] text-[#6b5a56]">Shows the Glova maintenance screen on the homepage, product pages and partner page. /admin stays available.</span>
            </span>
            <input type="hidden" name="maintenanceModePresent" value="1" />
            <span className="relative inline-flex shrink-0 items-center gap-2">
              <input type="checkbox" name="maintenanceMode" defaultChecked={s.maintenanceMode === true} className="peer sr-only" />
              <span aria-hidden="true" className="h-6 w-11 rounded-full bg-[#d9c9c3] transition peer-checked:bg-[#9a5d52] peer-focus-visible:ring-2 peer-focus-visible:ring-[#9a5d52]/40 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
              <span className="w-7 text-[11px] font-semibold text-[#2e1520]">{s.maintenanceMode === true ? "ON" : "OFF"}</span>
            </span>
          </label>
          <label className="block text-xs">
            <span className="mb-1 block font-semibold text-[#2e1520]">Maintenance Message</span>
            <textarea name="maintenanceMessage" rows={3} defaultValue={s.maintenanceMessage ?? ""} className="w-full rounded-lg border border-[#dfc1b5] bg-white px-3 py-2 text-xs outline-none focus:border-[#9a5d52]" />
            <span className="mt-1 block text-[11px] text-[#6b5a56]">Separate the English and Arabic text with a “|”. Leave empty to restore the default message.</span>
          </label>
        </div>
      </section>
      <p className="text-[11px] text-[#6b5a56]">These switches are saved together with every other setting when you click “Save all changes”.</p>
    </div>
  </details>;
}
