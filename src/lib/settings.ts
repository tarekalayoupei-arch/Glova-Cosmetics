import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";

export const defaultSettings = {
  brandName: "Glova Cosmetics L.L.C",
  logoUrl: "/images/glova-logo.png",
  announcement: "PROUDLY EMIRATI · LOCAL COMPANY · AUTHENTIC KOREAN BEAUTY",
  heroEyebrow: "PROUDLY EMIRATI · DUBAI WAREHOUSE",
  heroTitle: "Serums, creams, masks — every ritual of beauty.",
  heroSubtitle:
    "Glova Cosmetics L.L.C is a 100% Emirati-owned company based in Business Bay, Dubai, specializing in authentic Korean skincare sourced through official brand agents.",
  heroButton: "Explore Collection",
  heroSecondaryButton: "Partner With Us",
  heroImage: "/images/glova-logo.png",
  shopTitle: "Korean Skincare Collection",
  primaryColor: "#9a5d52",
  darkColor: "#2e1520",
  bgColor: "#fdf0eb",
  cardColor: "#f4e2db",
  borderColor: "#dfc1b5",
  currency: "AED ",

  aboutTitle: "About Glova",
  aboutText:
    "Glova Cosmetics L.L.C is a 100% Emirati-owned company based in Business Bay, Dubai, specializing in authentic Korean skincare. We source our products through official brand agents and keep them in stock at our own warehouse, so orders ship fast and buyers always know exactly what they are getting.",
  stat1Num: "300+",
  stat1Label: "Products",
  stat2Num: "35+",
  stat2Label: "Korean brands",
  stat3Num: "2",
  stat3Label: "Marketplaces",
  stat4Num: "1",
  stat4Label: "Dubai warehouse",

  feature1Icon: "•",
  feature1Title: "Wide range",
  feature1Text: "Skincare, hair care, sun care and more, all from one supplier.",
  feature2Icon: "•",
  feature2Title: "Competitive pricing",
  feature2Text: "Strong value for shoppers, retailers and distributors.",
  feature3Icon: "•",
  feature3Title: "Proven online",
  feature3Text: "Already selling on Amazon.ae and Carrefour.",
  feature4Icon: "•",
  feature4Title: "Popular brands",
  feature4Text: "Korean names shoppers know, including Medicube, Anua and Celimax.",

  brandsTitle: "Brands We Carry",
  brandsList:
    "9wishes, Abib, Anua, APLB, APRILSKIN, Arencia, AROMATICA, AXIS-Y, BE THE SKIN, Beauty of Joseon, Biodance, BOH Bio Heal, BRINGGREEN, By Wishtrend, celimax, COMMONLABS, COSNORI, COSRX, Dr.Althea, Dr.Ceuracle, Dr.Melaxin, Dr.Reju-All, Elizavecca, epii, EQQUALBERRY, heimish, JUMISO, K-SECRET, MARY&MAY, medicube, MISSHA, secretKey, SKIN1004, SOME BY MI, TIRTIR, TOCOBO, VT COSMETICS",

  findUsTitle: "Where to Find Us",
  amazonUrl: "https://www.amazon.ae/s?me=A1RV1PZPX1Y9SG&marketplaceID=A2VIGQ35RCS4UG",
  carrefourUrl: "https://www.carrefouruae.com/mafuae/en/p/8800256119134",
  partnerTitle: "Partner With Us",
  partnerText:
    "As a 100% Emirati-owned company with our own Dubai warehouse, we welcome retailers and distributors who want authentic Korean beauty with local stock.",

  newsletterTitle: "Join the Glova Club",
  newsletterText: "Get updates on new Korean skincare arrivals, wholesale offers, and Dubai warehouse restocks.",
  contactName: "Tarek Alayoupei",
  contactEmail: "glova.cos.p2@gmail.com",
  contactPhone: "+971 56 903 2939",
  contactAddress: "The Exchange Tower, Business Bay, Dubai",
  instagram: "",
  whatsappNumber: "971569032939",
  arabicEnabled: "true",
  announcementAr: "فخورون بالإمارات · شركة محلية · جمال كوري أصلي",
  heroTitleAr: "سيرومات وكريمات وأقنعة — كل طقوس الجمال",
  heroSubtitleAr: "جلوفا كوزمتكس شركة إماراتية 100% في الخليج التجاري بدبي، متخصصة في جمال البشرة الكوري الأصلي المُستورد عبر وكلاء العلامات الرسميين.",
  heroButtonAr: "استكشفي المجموعة",
  shopTitleAr: "مجموعة العناية الكورية",
  aboutTextAr: "جلوفا كوزمتكس شركة إماراتية 100% في الخليج التجاري بدبي، متخصصة في العناية الكورية الأصلية بالبشرة. نستورد منتجاتنا عبر الوكلاء الرسميين ونخزنها في مستودعنا الخاص، لتصل الطلبات بسرعة ويعرف المتسوق تماماً ما يحصل عليه.",
  newsletterTextAr: "تابعي أحدث منتجات العناية الكورية وعروض الجملة وتحديثات مستودع دبي.",
  footerTextAr: "© 2026 جلوفا كوزمتكس · شركة محلية · جمال كوري",
  footerText: "© 2026 Glova Cosmetics L.L.C · Local Company · Korean Beauty",
};

export type SiteSettings = typeof defaultSettings;

export async function getSettings(): Promise<SiteSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  if (!row) return defaultSettings;
  return { ...defaultSettings, ...JSON.parse(row.data) };
}

export async function saveSettings(s: SiteSettings) {
  const data = JSON.stringify(s);
  await db.insert(settings).values({ id: 1, data }).onConflictDoUpdate({ target: settings.id, set: { data } });
}
