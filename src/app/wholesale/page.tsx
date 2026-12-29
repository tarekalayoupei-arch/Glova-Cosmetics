import type { Metadata } from "next";
import { getSettings } from "@/lib/settings";
import { siteUrl } from "@/lib/site-url";
import StorefrontShell from "@/app/StorefrontShell";
import WholesaleContent from "./WholesaleContent";

export const dynamic = "force-dynamic";

/* ------------------------------------------------------------------ *
 * PART A · Expansive B2B buyer SEO metadata for /wholesale
 * ------------------------------------------------------------------ */

/**
 * High-intent B2B search terms covering UAE & GCC wholesale locations, core
 * commercial queries and the exact Korean brands Glova distributes.
 * Kept in one array so `metadata.keywords` and the JSON-LD `knowsAbout`
 * list stay perfectly in sync.
 */
export const WHOLESALE_SEO_KEYWORDS: string[] = [
  // Core B2B queries
  "Korean skincare wholesale supplier Dubai",
  "K-beauty wholesale distributor UAE",
  "Cosmetics wholesale UAE ready stock",
  "Montaji registered cosmetics Dubai",
  "Dubai Municipality approved skincare supplier",
  "Pharmacy skincare distributor UAE",
  "Salon & spa beauty wholesale Dubai",
  "Low MOQ cosmetics wholesale UAE",
  "B2B beauty supplier Business Bay Dubai",
  "Tax invoice wholesale cosmetics UAE",
  "Bulk skincare & haircare distributor GCC",
  "Korean cosmetics wholesale supplier UAE",
  "Korean beauty products distributor Dubai",
  "Wholesale skincare supplier Abu Dhabi",
  "Korean skincare wholesale Abu Dhabi",
  "K-beauty distributor Sharjah",
  "Korean cosmetics wholesale Ajman",
  "Korean beauty wholesale UAE ready stock",
  "Cosmetics wholesale supplier Dubai Business Bay",
  "B2B cosmetics distributor Middle East",
  // Locations
  "Korean skincare wholesale Saudi Arabia",
  "K-beauty wholesale distributor KSA",
  "Korean cosmetics wholesale Riyadh",
  "Korean skincare wholesale Qatar",
  "K-beauty wholesale distributor Doha",
  "Korean skincare wholesale Kuwait",
  "Korean cosmetics wholesale Oman",
  "K-beauty wholesale Muscat",
  "Korean skincare wholesale Bahrain",
  "GCC beauty products distributor",
  "Middle East skincare wholesale supplier",
  "Africa cosmetics export Dubai",
  "K-beauty export from UAE",
  "Korean cosmetics re-export GCC",
  "Dubai wholesale beauty warehouse",
  "UAE cosmetics trading company wholesale",
  // Product categories
  "Korean serum wholesale UAE",
  "Korean ampoule wholesale Dubai",
  "Korean sunscreen wholesale UAE",
  "Korean sheet masks wholesale Dubai",
  "Korean cleanser wholesale UAE",
  "Korean toner wholesale Dubai",
  "Korean moisturizer wholesale UAE",
  "Korean haircare wholesale Dubai",
  "Korean makeup wholesale UAE",
  "K-beauty starter kit wholesale",
  "Private label Korean skincare UAE",
  "Wholesale face masks distributor Dubai",
  // Brands Glova carries
  "NUMBUZIN wholesale UAE",
  "NUMBUZIN wholesale Dubai",
  "VT Cosmetics wholesale Dubai",
  "VT Cosmetics Cica wholesale UAE",
  "DR.ALTHEA wholesale UAE",
  "DR.ALTHEA wholesale Dubai",
  "MISSHA wholesale Dubai",
  "MISSHA wholesale UAE",
  "TOCOBO wholesale UAE",
  "CELIMAX wholesale Dubai",
  "ABIB wholesale UAE",
  "Korean sunscreen brand wholesale Dubai",
  "MEDICUBE wholesale UAE",
  "ANUA wholesale Dubai",
  // Commercial / compliance intent
  "Low MOQ Korean skincare carton order",
  "Carton level wholesale cosmetics Dubai",
  "UAE VAT compliant wholesale invoice cosmetics",
  "TRN tax invoice beauty wholesale UAE",
  "Montaji approved Korean skincare products",
  "Dubai Municipality registered cosmetics supplier",
  "Wholesale beauty supplier for pharmacies UAE",
  "Clinic skincare supplier Dubai",
  "Salon supply wholesale Dubai",
  "Spa beauty products wholesale UAE",
  "Online reseller Korean beauty UAE",
  "Regional distributor Korean cosmetics GCC",
  "Beauty wholesale for boutiques UAE",
  "Korean skincare importer UAE",
  "K-beauty wholesale price list Dubai",
];

const SITE_NAME = "Glova Cosmetics";
const BASE = siteUrl();

const TITLE =
  "Korean Skincare Wholesale Supplier Dubai | K-Beauty Wholesale Distributor UAE & GCC — Ready Stock, Low MOQ";
const DESCRIPTION =
  "Glova Cosmetics is the Dubai-based wholesale distributor of authentic Korean skincare & K-beauty for UAE, KSA, Qatar, Kuwait, Oman, Bahrain & Africa export. Ready stock in Business Bay Dubai, Montaji / Dubai Municipality registered formulations, low MOQ from 1 carton and TRN tax invoices for pharmacies, clinics, salons, spas, retail boutiques & online resellers. Request the wholesale rate card on WhatsApp.";

/** Long-form OG copy: search engines reuse this for social previews of the B2B page. */
const OG_DESCRIPTION =
  "Wholesale Korean skincare & K-beauty from Dubai. Montaji registered, ready stock in Business Bay, low MOQ from 1 carton and UAE VAT / TRN compliant invoicing for UAE & GCC buyers.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: WHOLESALE_SEO_KEYWORDS,
  alternates: { canonical: `${BASE}/wholesale` },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    url: `${BASE}/wholesale`,
    title: TITLE,
    description: OG_DESCRIPTION,
    locale: "en_AE",
    alternateLocale: ["ar_AE"],
    images: [
      { url: `${BASE}/images/hero-beauty.jpg`, width: 2600, height: 1212, alt: "Glova Cosmetics Korean skincare wholesale Dubai" },
      { url: `${BASE}/images/glova-logo.png`, width: 2600, height: 1212, alt: "Glova Cosmetics — B2B beauty wholesale supplier Dubai" },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: OG_DESCRIPTION,
    images: [`${BASE}/images/hero-beauty.jpg`, `${BASE}/images/glova-logo.png`],
  },
  robots: { index: true, follow: true },
  category: "B2B Wholesale Cosmetics Distribution",
};

/* ------------------------------------------------------------------ *
 * PART A · Structured data — WholesaleStore / B2B schema
 * ------------------------------------------------------------------ */

const AREA_SERVED = [
  { "@type": "Place", name: "Dubai" },
  { "@type": "Place", name: "Abu Dhabi" },
  { "@type": "Place", name: "Sharjah" },
  { "@type": "Place", name: "Ajman" },
  { "@type": "Place", name: "United Arab Emirates" },
  { "@type": "Place", name: "Saudi Arabia" },
  { "@type": "Place", name: "Qatar" },
  { "@type": "Place", name: "Kuwait" },
  { "@type": "Place", name: "Oman" },
  { "@type": "Place", name: "Bahrain" },
  { "@type": "Place", name: "GCC" },
  { "@type": "Place", name: "Middle East" },
  { "@type": "Place", name: "Africa Export Markets" },
];

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": ["WholesaleStore", "Store", "Organization"],
      "@id": `${BASE}/#organization`,
      name: "Glova Cosmetics",
      legalName: "Glova Swiss General Trading L.L.C",
      description:
        "B2B wholesale distributor of authentic Korean skincare, K-beauty, cosmetics, haircare and personal-care products. Ready stock warehouse in Business Bay, Dubai, serving pharmacies, clinics, salons, spas, retail boutiques, online resellers and regional distributors across the UAE and the wider GCC with Montaji (Dubai Municipality) registered formulations, low MOQ from one carton and UAE VAT / TRN compliant tax invoicing.",
      url: `${BASE}/wholesale`,
      mainUrl: BASE,
      telephone: "+971 56 903 2939",
      email: "info@glova.ae",
      image: `${BASE}/images/hero-beauty.jpg`,
      logo: `${BASE}/images/glova-logo.png`,
      priceRange: "AED",
      currenciesAccepted: "AED",
      paymentAccepted: "Bank Transfer, Credit Card, Cash On Delivery",
      foundingLocation: { "@type": "Place", name: "Dubai, United Arab Emirates" },
      address: {
        "@type": "PostalAddress",
        streetAddress: "Business Bay",
        addressLocality: "Dubai",
        addressRegion: "Dubai",
        addressCountry: "AE",
      },
      areaServed: AREA_SERVED,
      knowsAbout: WHOLESALE_SEO_KEYWORDS,
      additionalProperty: [
        { "@type": "PropertyValue", name: "Warehouse", value: "Ready stock in Business Bay, Dubai — 24–48h UAE delivery" },
        { "@type": "PropertyValue", name: "Regulatory status", value: "Dubai Municipality / Montaji registered formulations" },
        { "@type": "PropertyValue", name: "Minimum order", value: "Low MOQ — from 1 carton" },
        { "@type": "PropertyValue", name: "Invoicing", value: "Official UAE tax invoices with TRN (100% VAT compliant)" },
        { "@type": "PropertyValue", name: "Buyer segments served", value: "Pharmacy / Clinic, Retail Store / Boutique, Salon / Spa, Online Reseller, Regional Distributor / Export" },
      ],
      hasOfferCatalog: {
        "@type": "OfferCatalog",
        name: "Glova B2B Wholesale Rate Card — Korean Skincare & K-Beauty Ready Stock",
        itemListElement: [
          { "@type": "Offer", itemOffered: { "@type": "Product", name: "Korean Serums & Ampoules — Wholesale" } },
          { "@type": "Offer", itemOffered: { "@type": "Product", name: "Korean Sunscreens (SPF) — Wholesale" } },
          { "@type": "Offer", itemOffered: { "@type": "Product", name: "Korean Sheet Masks — Wholesale" } },
          { "@type": "Offer", itemOffered: { "@type": "Product", name: "Korean Cleansers & Toners — Wholesale" } },
          { "@type": "Offer", itemOffered: { "@type": "Product", name: "Korean Moisturisers & Creams — Wholesale" } },
          { "@type": "Offer", itemOffered: { "@type": "Product", name: "Korean Haircare & Scalp Care — Wholesale" } },
          { "@type": "Offer", itemOffered: { "@type": "Product", name: "NUMBUZIN, VT Cosmetics, DR.ALTHEA, MISSHA, TOCOBO, CELIMAX, ABIB — Brand Wholesale" } },
        ],
      },
      makesOffer: {
        "@type": "Offer",
        name: "B2B Wholesale Supply of Korean Skincare & Cosmetics",
        businessFunction: "http://purl.org/goodrelations/v1#Sell",
        priceCurrency: "AED",
        availableAtOrFrom: {
          "@type": "Place",
          name: "Glova Cosmetics Wholesale Warehouse — Business Bay, Dubai, UAE",
          address: { "@type": "PostalAddress", streetAddress: "Business Bay", addressLocality: "Dubai", addressCountry: "AE" },
        },
        areaServed: AREA_SERVED,
        seller: { "@id": `${BASE}/#organization` },
      },
    },
    {
      "@type": "WebPage",
      "@id": `${BASE}/wholesale#webpage`,
      url: `${BASE}/wholesale`,
      name: "Korean Skincare Wholesale Supplier Dubai — B2B Wholesale Distributor UAE & GCC",
      description: DESCRIPTION,
      isPartOf: { "@id": `${BASE}/#website` },
      about: { "@id": `${BASE}/#organization` },
      inLanguage: ["en", "ar"],
      primaryImageOfPage: `${BASE}/images/hero-beauty.jpg`,
    },
  ],
};

export default async function WholesalePage() {
  const settings = await getSettings();
  return (
    <StorefrontShell s={settings}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <WholesaleContent s={settings} />
    </StorefrontShell>
  );
}
