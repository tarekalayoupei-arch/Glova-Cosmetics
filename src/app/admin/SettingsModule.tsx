"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type { StaffView } from "@/lib/team";
import type { AuditEntry } from "@/lib/operations";
import TeamManager from "./TeamManager";
import FeatureBreaker from "./FeatureBreaker";
import type { SiteSettings, TextSettingKey } from "@/lib/settings";
import ImageInput from "./ImageInput";
import { updatePolicies, updateSettings } from "./actions";
import BrandsManager from "./BrandsManager";
import TestEmailButton from "./TestEmailButton";

type FieldType = "color" | "area" | "areaAr" | "image" | "email";
const GROUPS: { id: string; title: string; text: string; fields: [TextSettingKey, string, FieldType?][] }[] = [
  { id: "brand", title: "Brand identity", text: "Company name, logo, colours and the announcement bar.", fields: [
    ["brandName", "Company name"], ["logoUrl", "Logo image", "image"], ["currency", "Currency prefix (e.g. AED )"], ["primaryColor", "Primary rose-bronze color", "color"], ["darkColor", "Dark plum/espresso color", "color"], ["bgColor", "Page background color", "color"], ["cardColor", "Card surface tint", "color"], ["borderColor", "Divider / border color", "color"], ["announcement", "Top metallic ribbon text"],
  ] },
  { id: "delivery", title: "Dynamic delivery controls & payment", text: "The bag charges the delivery fee below the free-delivery amount. Amounts are in AED.", fields: [
    ["freeShippingThreshold", "Free delivery from (AED)"], ["shippingFee", "Delivery fee (AED)"],
  ] },
  {
    id: "alerts",
    title: "Email Notifications & Alerts",
    text: "Choose what the team is told about and where the alerts go.",
    fields: [["alertRecipientEmail", "Notification recipient e-mail", "email"]],
  },
  { id: "hero", title: "Hero section", text: "The slider at the top of the home page.", fields: [
    ["heroImage", "Hero image 1", "image"], ["heroImage2", "Hero image 2 (optional)", "image"], ["heroImage3", "Hero image 3 (optional)", "image"], ["heroImage4", "Hero image 4 (optional)", "image"], ["heroImage5", "Hero image 5 (optional)", "image"], ["heroImage6", "Hero image 6 (optional)", "image"], ["heroImage7", "Hero image 7 (optional)", "image"], ["heroImage8", "Hero image 8 (optional)", "image"],
    ["heroEyebrow", "Small text above the headline"], ["heroEyebrowAr", "Small text above the headline (Arabic)"], ["heroTitle", "Headline on the image (English)"], ["heroTitleAr", "Headline on the image (Arabic)"], ["heroSubtitle", "Company description (English)", "area"], ["heroSubtitleAr", "Company description (Arabic)", "area"], ["heroButton", "Primary button text (English)"], ["heroButtonAr", "Primary button text (Arabic)"], ["heroSecondaryButton", "Secondary button text (English)"], ["heroSecondaryButtonAr", "Secondary button text (Arabic)"], ["shopTitle", "Catalog section title"],
  ] },
  { id: "about", title: "About Glova & stats", text: "About section title, description and the four figures.", fields: [
    ["aboutTitle", "About section title"], ["stat1Num", "Stat 1 number"], ["stat1Label", "Stat 1 label"], ["stat2Num", "Stat 2 number"], ["stat2Label", "Stat 2 label"], ["stat3Num", "Stat 3 number"], ["stat3Label", "Stat 3 label"], ["stat4Num", "Stat 4 number"], ["stat4Label", "Stat 4 label"], ["aboutText", "About description", "area"],
  ] },
  { id: "highlights", title: "4 key highlights", text: "The four cards next to the About text.", fields: [
    ["feature1Icon", "Card 1 icon (custom icon, optional)"], ["feature1Title", "Card 1 title"], ["feature1Text", "Card 1 text"], ["feature2Icon", "Card 2 icon (custom icon, optional)"], ["feature2Title", "Card 2 title"], ["feature2Text", "Card 2 text"], ["feature3Icon", "Card 3 icon (custom icon, optional)"], ["feature3Title", "Card 3 title"], ["feature3Text", "Card 3 text"], ["feature4Icon", "Card 4 icon (custom icon, optional)"], ["feature4Title", "Card 4 title"], ["feature4Text", "Card 4 text"],
  ] },
  { id: "brands", title: "Brands we carry", text: "The brand strip on the home page. Arrange the brands with the manager below.", fields: [["brandsTitle", "Brands section title"]] },
  { id: "contact", title: "Marketplaces, partner & contact", text: "Office details, social links and the newsletter box.", fields: [
    ["findUsTitle", "Where to Find Us title"], ["amazonUrl", "Amazon.ae store URL"], ["carrefourUrl", "Carrefour UAE URL"], ["partnerTitle", "Partner section title"], ["partnerText", "Partner text", "area"], ["contactName", "Contact person / office name"], ["contactEmail", "Contact email"], ["contactPhone", "Phone (as displayed)"], ["contactAddress", "Dubai office address (English)"], ["contactAddressAr", "Dubai office address (Arabic)", "areaAr"], ["whatsapp", "WhatsApp number — digits only, with country code (e.g. 971569032939)"], ["instagram", "Instagram URL (icon shows in footer when set)"], ["tiktok", "TikTok URL (icon shows in footer when set)"], ["newsletterTitle", "Newsletter title (English)"], ["newsletterTitleAr", "Newsletter title (Arabic)"], ["newsletterText", "Newsletter subtitle (English)", "area"], ["newsletterTextAr", "Newsletter subtitle (Arabic)", "area"],
  ] },
  { id: "footer", title: "Footer", text: "Tagline and copyright line.", fields: [["footerTagline", "Brand tagline (English)"], ["footerTaglineAr", "Brand tagline (Arabic)"], ["footerText", "Copyright line"]] },
];

const ANNOUNCEMENTS = [
  "PROUDLY EMIRATI · LOCAL COMPANY · AUTHENTIC KOREAN BEAUTY",
  "FREE UAE DELIVERY ON ORDERS OVER AED 200",
  "NEW K-BEAUTY ARRIVALS · SHOP THE COLLECTION",
  "100% AUTHENTIC KOREAN SKINCARE · SHIPPED FROM DUBAI",
];

const POLICIES: { title: string; en: TextSettingKey; ar: TextSettingKey }[] = [
  { title: "UAE Delivery & Shipping", en: "shippingPolicy", ar: "shippingPolicyAr" },
  { title: "Return Policy", en: "returnPolicy", ar: "returnPolicyAr" },
  { title: "Privacy Policy", en: "privacyPolicy", ar: "privacyPolicyAr" },
  { title: "Terms & Conditions", en: "termsPolicy", ar: "termsPolicyAr" },
];

const inp = "w-full border border-[#dfc1b5] rounded-lg px-3 py-2 text-sm bg-white";
const section = "rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs";

/** The alert switches and the test button of the "Email Notifications & Alerts" card. */
const ALERT_SWITCHES: [keyof SiteSettings, string][] = [
  ["alertOnNewOrder", "Notify on new customer orders"],
  ["alertOnWholesale", "Notify on Wholesale Buyer requests"],
  ["alertOnBrandSupply", "Notify on Korean Brand Supplier applications"],
  ["alertOnContact", "Notify on general contact / product enquiries"],
];

function AlertsPanel({ s }: { s: SiteSettings }) {
  const toggle = "flex items-center gap-3 text-sm";
  const savedRecipient = s.alertRecipientEmail.trim() || s.contactEmail.trim();
  return (
    <div className="space-y-3 rounded-xl border border-[#dfc1b5]/60 bg-[#fdf8f6] p-4 md:col-span-3">
      <input type="hidden" name="emailAlertsEnabledPresent" value="1" />
      {ALERT_SWITCHES.map(([key]) => (
        <input key={key} type="hidden" name={`${key}Present`} value="1" />
      ))}
      <label className={toggle}>
        <input type="checkbox" name="emailAlertsEnabled" defaultChecked={s.emailAlertsEnabled !== "false"} className="h-4 w-4 accent-[#9a5d52]" />
        <span className="font-medium">Enable email notifications</span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {ALERT_SWITCHES.map(([key, label]) => (
          <label key={key} className={toggle}>
            <input type="checkbox" name={key} defaultChecked={s[key] !== "false"} className="h-4 w-4 accent-[#9a5d52]" />
            {label}
          </label>
        ))}
      </div>
      <TestEmailButton savedRecipient={savedRecipient} />
      <p className="text-xs leading-5 text-[#6b5a56]">Alerts are sent with the Resend API. Add RESEND_API_KEY in your hosting dashboard to start sending. Click “Save all changes” to apply changes made on this card.</p>
    </div>
  );
}

type SaveStatus = "idle" | "saving" | "saved" | "error";

function Spinner() {
  return <span aria-hidden="true" className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />;
}

export default function SettingsModule({ s, staff = [], audit = [], isGuest = false }: { s: SiteSettings; staff?: StaffView[]; audit?: AuditEntry[]; /** Guest preview: switches render read-only. */ isGuest?: boolean }) {
  const [preset, setPreset] = useState("");
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [errorText, setErrorText] = useState("");
  const [, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  /** One save for everything: the master switches, maintenance mode and every System Settings field. */
  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "saving") return;
    const data = new FormData(event.currentTarget);
    if (timer.current) clearTimeout(timer.current);
    setErrorText("");
    setStatus("saving");
    startTransition(async () => {
      let next: SaveStatus = "saved";
      try {
        await updateSettings(data);
      } catch (error) {
        // A successful save ends with a redirect; only other failures count as errors.
        const digest = typeof error === "object" && error && "digest" in error ? String((error as { digest?: unknown }).digest) : "";
        if (!digest.startsWith("NEXT_REDIRECT")) {
          next = "error";
          setErrorText(error instanceof Error && error.message && !/server components render/i.test(error.message) ? error.message : "Your changes could not be saved. Please try again.");
        }
      }
      setStatus(next);
      timer.current = setTimeout(() => setStatus("idle"), next === "saved" ? 3000 : 6000);
    });
  }
  useEffect(() => {
    document.querySelector("#master-feature-breaker > details")?.setAttribute("open", "");
  }, []);
  function applyAnnouncement(text: string) {
    const field = document.getElementById("setting-announcement") as HTMLInputElement | null;
    if (field) {
      field.value = text;
      setPreset(text);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-4xl italic text-[#9a5d52]">System Settings</h1>
        <p className="mt-1 text-sm text-[#6b5a56]">Open a section, change the fields, then save. Every section is saved together.</p>
      </div>
      <form onSubmit={handleSave} className="space-y-4">
        <div id="master-feature-breaker" className="rounded-2xl border border-[#9a5d52]/30 bg-[#fdf8f6] p-1 shadow-sm">
          <FeatureBreaker s={s} isGuest={isGuest} />
        </div>
        <input type="hidden" name="enableOrderingPresent" value="1" />
        <input type="hidden" name="enableCardPaymentPresent" value="1" />
        {GROUPS.map((group) => (
          <details key={group.id} open={group.id === "delivery"} className={section}>
            <summary className="cursor-pointer px-5 py-4">
              <span className="font-serif text-2xl italic text-[#9a5d52]">{group.title}</span>
              <span className="mt-1 block text-xs text-[#6b5a56]">{group.text}</span>
            </summary>
            <div className="grid gap-4 px-5 pb-5 md:grid-cols-3">
              {group.id === "alerts" && <AlertsPanel s={s} />}
              {group.id === "delivery" && (
                <>
                  <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="enableOrdering" defaultChecked={s.enableOrdering === "true"} className="h-4 w-4 accent-[#9a5d52]" /><span>Enable ordering, prices & shopping bag</span></label>
                  <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="enableCardPayment" defaultChecked={s.enableCardPayment !== "false"} className="h-4 w-4 accent-[#9a5d52]" /><span>Show card payment option (Stripe / Apple Pay)</span></label>
                </>
              )}
              {group.fields.map(([key, label, type]) => (
                <label key={key} className={`text-sm space-y-1 ${type === "area" || type === "areaAr" ? "md:col-span-3" : ""}`}>
                  <span className="text-xs uppercase tracking-wider text-[#4a2535]">{label}</span>
                  {type === "area" ? (
                    <textarea name={key} defaultValue={s[key]} rows={4} className={inp} />
                  ) : type === "areaAr" ? (
                    <textarea name={key} defaultValue={s[key]} rows={2} dir="rtl" lang="ar" className={`${inp} text-end`} />
                  ) : type === "color" ? (
                    <div className="flex items-center gap-2">
                      <input type="color" name={key} defaultValue={s[key]} className="h-10 w-12 rounded border border-[#dfc1b5]" />
                      <span className="font-mono text-xs text-[#9a5d52]">{s[key]}</span>
                    </div>
                  ) : type === "email" ? (
                    <input name={key} type="email" defaultValue={s[key]} placeholder={s.contactEmail} className={inp} />
                  ) : type === "image" ? (
                    <ImageInput name={key} defaultValue={s[key]} />
                  ) : (
                    <input id={`setting-${key}`} name={key} defaultValue={s[key]} inputMode={key === "freeShippingThreshold" || key === "shippingFee" ? "decimal" : undefined} className={inp} />
                  )}
                </label>
              ))}
              {group.id === "brands" && <BrandsManager value={s.brandsConfig} fallbackList={s.brandsList} />}
              {group.id === "brand" && (
                <div className="md:col-span-3">
                  <p className="text-xs uppercase tracking-wider text-[#4a2535]">Announcement bar presets</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ANNOUNCEMENTS.map((text) => (
                      <button type="button" key={text} onClick={() => applyAnnouncement(text)} aria-pressed={preset === text} className={`rounded-full border px-3 py-1.5 text-[11px] tracking-wide transition ${preset === text ? "border-[#9a5d52] bg-[#9a5d52] text-white" : "border-[#dfc1b5] bg-white text-[#2e1520] hover:border-[#9a5d52]"}`}>
                        {text}
                      </button>
                    ))}
                  </div>
                  {preset && <p role="status" className="mt-2 text-xs text-[#9a5d52]">Preset placed in the announcement field. Click “Save all changes” to publish it.</p>}
                </div>
              )}
            </div>
          </details>
        ))}
        <div className="sticky bottom-4 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={status === "saving"} aria-busy={status === "saving"} className="inline-flex items-center gap-2 rounded-full bg-[#2e1520] px-8 py-3 text-sm font-medium text-white shadow-lg transition hover:opacity-90 disabled:cursor-wait disabled:opacity-80">
            {status === "saving" ? <><Spinner />Saving...</> : "Save all changes"}
          </button>
          <div aria-live="polite" role="status">
            {status === "saved" && <span className="inline-flex items-center rounded-full border border-[#bfe0c8] bg-[#e9f6ee] px-4 py-2 text-sm font-semibold text-[#1d5634] shadow-lg">✓ Saved Successfully!</span>}
          </div>
          {status === "error" && <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 shadow-lg">✕ Save failed. {errorText}</div>}
        </div>
      </form>
      <details className={section}>
        <summary className="cursor-pointer px-5 py-4">
          <span className="font-serif text-2xl italic text-[#9a5d52]">Legal policies</span>
          <span className="mt-1 block text-xs text-[#6b5a56]">The four policies shown in the footer. Leave an Arabic box empty to show the English text to Arabic visitors.</span>
        </summary>
        <form action={updatePolicies} className="space-y-5 px-5 pb-5">
          {POLICIES.map((policy) => (
            <div key={policy.title}>
              <h3 className="text-sm font-semibold">{policy.title}</h3>
              <div className="mt-2 grid gap-3 lg:grid-cols-2">
                <textarea name={policy.en} defaultValue={s[policy.en]} rows={4} aria-label={`${policy.title} — English`} className={inp} />
                <textarea name={policy.ar} defaultValue={s[policy.ar]} rows={4} dir="rtl" lang="ar" aria-label={`${policy.title} — العربية`} className={`${inp} text-end`} />
              </div>
            </div>
          ))}
          <button className="rounded-full bg-[#2e1520] px-6 py-2.5 text-xs font-medium text-white">Save policies</button>
        </form>
      </details>
    </div>
  );
}
