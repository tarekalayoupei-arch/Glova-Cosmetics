import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { enquiries, orders, subscribers } from "@/db/schema";
import { getAllProducts } from "@/lib/products";
import { getSettings, type SiteSettings } from "@/lib/settings";
import { isAdmin, isAdminConfigured } from "@/lib/admin-auth";
import { login, logout, updateSettings, updatePolicies, saveProduct, deleteProduct, duplicateProduct, updateEnquiryStatus, deleteEnquiry } from "./actions";
import ImageInput from "./ImageInput";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Glova Admin", robots: { index: false, follow: false } };

const inp = "w-full border border-[#dfc1b5] rounded-lg px-3 py-2 text-sm bg-white";

/** The four footer policies, each with an English and an Arabic version. */
const POLICY_SECTIONS: { title: string; en: keyof SiteSettings; ar: keyof SiteSettings; hint: string }[] = [
  { title: "UAE Delivery & Shipping", en: "shippingPolicy", ar: "shippingPolicyAr", hint: "Shown when a visitor clicks “UAE Delivery & Shipping” in the footer." },
  { title: "Return Policy", en: "returnPolicy", ar: "returnPolicyAr", hint: "Shown when a visitor clicks “Return Policy” in the footer." },
  { title: "Privacy Policy", en: "privacyPolicy", ar: "privacyPolicyAr", hint: "Shown when a visitor clicks “Privacy Policy” in the footer." },
  { title: "Terms & Conditions", en: "termsPolicy", ar: "termsPolicyAr", hint: "Shown when a visitor clicks “Terms & Conditions” in the footer." },
];

type FieldType = "color" | "area" | "areaAr" | "image";
const groups: { title: string; fields: [keyof SiteSettings, string, FieldType?][] }[] = [
  {
    title: "Brand & Colors",
    fields: [
      ["brandName", "Company name"],
      ["logoUrl", "Logo image", "image"],
      ["currency", "Currency prefix (e.g. AED )"],
      ["primaryColor", "Primary rose-bronze color", "color"],
      ["darkColor", "Dark plum/espresso color", "color"],
      ["bgColor", "Page background color", "color"],
      ["cardColor", "Card surface tint", "color"],
      ["borderColor", "Divider / border color", "color"],
      ["announcement", "Top metallic ribbon text"],
    ],
  },
  {
    title: "Hero Section",
    fields: [
      ["heroImage", "Hero image 1", "image"],
      ["heroImage2", "Hero image 2 (optional)", "image"],
      ["heroImage3", "Hero image 3 (optional)", "image"],
      ["heroImage4", "Hero image 4 (optional)", "image"],
      ["heroImage5", "Hero image 5 (optional)", "image"],
      ["heroImage6", "Hero image 6 (optional)", "image"],
      ["heroImage7", "Hero image 7 (optional)", "image"],
      ["heroImage8", "Hero image 8 (optional)", "image"],
      ["heroEyebrow", "Small text above the headline (hidden over the hero — kept for the About section)"],
      ["heroEyebrowAr", "Small text above the headline (Arabic — also hidden over the hero)"],
      ["heroTitle", "Headline on the image (English)"],
      ["heroTitleAr", "Headline on the image (Arabic)"],
      ["heroSubtitle", "Company description (English) — now shown in the About section, not over the hero", "area"],
      ["heroSubtitleAr", "Company description (Arabic) — shown in About, not over the hero", "area"],
      ["heroButton", "Primary button text (English)"],
      ["heroButtonAr", "Primary button text (Arabic)"],
      ["heroSecondaryButton", "Secondary button text (English)"],
      ["heroSecondaryButtonAr", "Secondary button text (Arabic)"],
      ["shopTitle", "Catalog section title"],
    ],
  },
  {
    title: "About Glova & Stats",
    fields: [
      ["aboutTitle", "About section title"],
      ["stat1Num", "Stat 1 number"],
      ["stat1Label", "Stat 1 label"],
      ["stat2Num", "Stat 2 number"],
      ["stat2Label", "Stat 2 label"],
      ["stat3Num", "Stat 3 number"],
      ["stat3Label", "Stat 3 label"],
      ["stat4Num", "Stat 4 number"],
      ["stat4Label", "Stat 4 label"],
      ["aboutText", "About description", "area"],
    ],
  },
  {
    title: "4 Key Highlights",
    fields: [
      ["feature1Icon", "Card 1 icon (no longer shown — site uses fixed bronze line icons)"],
      ["feature1Title", "Card 1 title"],
      ["feature1Text", "Card 1 text"],
      ["feature2Icon", "Card 2 icon (no longer shown — site uses fixed bronze line icons)"],
      ["feature2Title", "Card 2 title"],
      ["feature2Text", "Card 2 text"],
      ["feature3Icon", "Card 3 icon (no longer shown — site uses fixed bronze line icons)"],
      ["feature3Title", "Card 3 title"],
      ["feature3Text", "Card 3 text"],
      ["feature4Icon", "Card 4 icon (no longer shown — site uses fixed bronze line icons)"],
      ["feature4Title", "Card 4 title"],
      ["feature4Text", "Card 4 text"],
    ],
  },
  {
    title: "Brands We Carry",
    fields: [
      ["brandsTitle", "Brands section title"],
      ["brandsList", "Comma-separated brand names", "area"],
    ],
  },
  {
    title: "Marketplaces, Partner & Contact",
    fields: [
      ["findUsTitle", "Where to Find Us title"],
      ["amazonUrl", "Amazon.ae store URL"],
      ["carrefourUrl", "Carrefour UAE URL"],
      ["partnerTitle", "Partner section title"],
      ["partnerText", "Partner text", "area"],
      ["contactName", "Contact person"],
      ["contactEmail", "Contact email"],
      ["contactPhone", "Phone (as displayed)"],
      ["contactAddress", "Dubai office address (English)"],
      ["contactAddressAr", "Dubai office address (Arabic)"],
      ["whatsapp", "WhatsApp number — digits only, with country code (e.g. 971569032939)"],
      ["instagram", "Instagram URL (icon shows in footer when set)"],
      ["tiktok", "TikTok URL (icon shows in footer when set)"],
      ["newsletterTitle", "Newsletter title (English)"],
      ["newsletterTitleAr", "Newsletter title (Arabic)"],
      ["newsletterText", "Newsletter subtitle (English)", "area"],
      ["newsletterTextAr", "Newsletter subtitle (Arabic)", "area"],
    ],
  },
  {
    title: "Footer",
    fields: [
      ["footerTagline", "Brand tagline (English)"],
      ["footerTaglineAr", "Brand tagline (Arabic)"],
      ["footerText", "Copyright line"],
    ],
  },
];

export default async function Admin({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; saved?: string; edit?: string; login?: string }>;
}) {
  const params = await searchParams;
  const configured = isAdminConfigured();
  if (!(await isAdmin())) {
    return (
      <main className="min-h-screen grid place-items-center bg-[#fdf0eb] px-5">
        <section className="w-full max-w-sm space-y-4 rounded-2xl border border-[#dfc1b5] bg-white p-8 shadow-sm">
          <img src="/images/glova-logo.png" alt="Glova Cosmetics" className="h-14 mx-auto object-contain" />
          <h1 className="text-3xl font-serif italic text-[#2e1520] text-center">Admin Login</h1>
          {configured ? (
            <form action={login} className="space-y-4">
              <label className="block space-y-2 text-sm">
                <span>Password</span>
                <input name="password" type="password" autoComplete="current-password" className={inp} required maxLength={1024} />
              </label>
              {params.login === "invalid" && <p role="alert" className="text-sm text-rose-800">Incorrect password.</p>}
              <button className="w-full bg-[#2e1520] text-white rounded-lg py-2.5 text-sm">Sign in</button>
            </form>
          ) : <p className="text-center text-sm">Admin sign-in is not configured on this deployment.</p>}
          <p className="text-center text-xs"><a href="/" className="text-[#9a5d52] underline underline-offset-4">Back to the website</a></p>
        </section>
      </main>
    );
  }
  const { tab = "settings", saved, edit } = params;
  const s = await getSettings();
  const tabs = ["settings", "policies", "products", "enquiries", "orders", "subscribers"];

  return (
    <div className="min-h-screen bg-[#fdf0eb] text-[#2e1520]">
      <header className="bg-[#2e1520] text-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <span className="font-medium tracking-wide">{s.brandName} · Admin</span>
          <div className="flex gap-4 items-center text-sm">
            <a href="/" target="_blank" rel="noreferrer" className="underline text-[#dfc1b5]">View site ↗</a>
            <form action={logout}><button className="hover:text-[#dfc1b5]">Logout</button></form>
          </div>
        </div>
        <nav className="max-w-6xl mx-auto px-6 flex gap-1">
          {tabs.map((t) => (
            <a
              key={t}
              href={`/admin?tab=${t}`}
              className={`px-4 py-2 capitalize text-sm rounded-t-lg ${
                tab === t ? "bg-[#fdf0eb] text-[#2e1520] font-medium" : "text-[#dfc1b5]"
              }`}
            >
              {t}
            </a>
          ))}
        </nav>
      </header>
      <main className="max-w-6xl mx-auto p-6">
        {saved && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3 mb-4 text-sm">
            Saved successfully ✓
          </div>
        )}
        <Summary />

        {tab === "settings" && (
          <form action={updateSettings} className="space-y-6">
            {groups.map((g) => (
              <section key={g.title} className="bg-white rounded-2xl p-6 border border-[#dfc1b5]/60 shadow-sm">
                <h2 className="font-serif italic text-2xl text-[#9a5d52] mb-4">{g.title}</h2>
                <div className="grid md:grid-cols-3 gap-4">
                  {g.fields.map(([k, label, type]) => (
                    <label key={k} className={`text-sm space-y-1 ${type === "area" || type === "areaAr" ? "md:col-span-3" : ""}`}>
                      <span className="text-[#4a2535] text-xs uppercase tracking-wider">{label}</span>
                      {type === "area" ? (
