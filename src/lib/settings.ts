import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { defaultPolicyText } from "@/lib/policy-defaults";

/** Shown on the public maintenance screen until the owner writes their own message in System Settings. */
export const DEFAULT_MAINTENANCE_MESSAGE =
  "We are currently updating our store to serve you better. We will be back shortly. | نقوم حالياً بتحديث المتجر لخدمتكم بشكل أفضل. سنعود للعمل قريباً.";

export const defaultSettings = {
  brandName: "Glova Cosmetics",
  logoUrl: "/images/glova-logo.png",
  announcement: "PROUDLY EMIRATI · LOCAL COMPANY · AUTHENTIC KOREAN BEAUTY",
  enableOrdering: "true",
  // Shows "Pay by Card / Apple Pay" in the bag. Older saved settings fall back to this value.
  enableCardPayment: "true",
  featureCheckout: "true",
  featureStripe: "true",
  featureCod: "true",
  featurePromoCodes: "true",
  featureLowStockCounter: "true",
  featureBrands: "true",
  featurePartnerPage: "true",
  /** Show the Wholesale page link in the storefront navigation (the page itself always stays reachable). */
  featureWholesaleNav: "true",
  featureNewsletter: "true",
  featureWhatsApp: "true",
  featureRatings: "true",
  featureArabic: "true",
  adminStrictPrintLock: "true",
  adminCustomerEmails: "true",
  adminFefoAlerts: "true",
  adminLowStockBanner: "true",
  adminProfitDisplay: "true",
  adminBarcodeScan: "true",
  // Delivery rules in AED, saved as text like the other admin settings.
  freeShippingThreshold: "200",
  shippingFee: "20",
  // Brands arranged in the admin: JSON list of { name, logo, active }. Empty until the Brands Manager is saved.
  brandsConfig: "",
  // E-mail alerts. An empty recipient means "use the contact e-mail".
  emailAlertsEnabled: "true",
  alertRecipientEmail: "",
  alertOnNewOrder: "true",
  alertOnWholesale: "true",
  alertOnBrandSupply: "true",
  alertOnContact: "true",
  // Hero overlay. Each *Ar field is the Arabic version; leave it empty to fall back to English.
  heroEyebrow: "Proudly Emirati · Authentic Korean Beauty",
  heroEyebrowAr: "إماراتية بفخر · جمال كوري أصلي",
  heroTitle: "Serums, creams, masks — every ritual of beauty.",
  heroTitleAr: "أمصال وكريمات وأقنعة — لكل طقوس الجمال.",
  heroSubtitle: "Authentic Korean skincare from official brand agents, stocked in our Dubai warehouse for fast UAE delivery.",
  heroSubtitleAr: "منتجات عناية كورية أصلية من الوكلاء الرسميين، متوفرة في مستودعنا في دبي لتوصيل سريع داخل الإمارات.",
  heroButton: "Explore Collection",
  heroButtonAr: "تسوّق المجموعة",
  heroSecondaryButton: "Partner With Us",
  heroSecondaryButtonAr: "كن شريكاً لنا",
  heroImage: "/images/hero-beauty.jpg",
  heroImage2: "/images/hero-glow-skin.jpg",
  heroImage3: "/images/hero-beauty-2.jpg",
  heroImage4: "/images/hero-texture.jpg",
  heroImage5: "/images/hero-beauty-3.jpg",
  heroImage6: "/images/hero-sunscreen.jpg",
  heroImage7: "/images/hero-hair.jpg",
  heroImage8: "/images/hero-gift-boxes.jpg",
  shopTitle: "Korean Skincare Collection",
  shopTitleAr: "مجموعة العناية الكورية بالبشرة",
  primaryColor: "#9a5d52",
  darkColor: "#2e1520",
  bgColor: "#fdf0eb",
  cardColor: "#f4e2db",
  borderColor: "#dfc1b5",
  currency: "AED ",

  aboutTitle: "About Glova",
  aboutTitleAr: "عن غلوفا",
  aboutText:
    "Glova Cosmetics L.L.C is a 100% Emirati-owned company based in Business Bay, Dubai, specializing in authentic Korean skincare. We source our products through official brand agents and keep them in stock at our own warehouse, so orders ship fast and buyers always know exactly what they are getting.",
  aboutTextAr:
    "غلوفا كوزمتكس شركة إماراتية 100% مقرها الخليج التجاري في دبي، ومتخصصة في منتجات العناية الكورية الأصلية. نوفر منتجاتنا من خلال الوكلاء الرسميين ونحتفظ بها في مستودعنا الخاص لتصل الطلبات بسرعة وبثقة.",
  stat1Num: "300+",
  stat1Label: "Products",
  stat1LabelAr: "منتج",
  stat2Num: "35+",
  stat2Label: "Korean brands",
  stat2LabelAr: "علامة كورية",
  stat3Num: "2",
  stat3Label: "Marketplaces",
  stat3LabelAr: "منصات تسوق",
  stat4Num: "1",
  stat4Label: "Dubai warehouse",
  stat4LabelAr: "مستودع في دبي",

  feature1Icon: "•",
  feature1Title: "Wide range",
  feature1TitleAr: "تشكيلة واسعة",
  feature1Text: "Skincare, hair care, sun care and more, all from one supplier.",
  feature1TextAr: "منتجات العناية بالبشرة والشعر والحماية من الشمس والمزيد، من مورد واحد.",
  feature2Icon: "•",
  feature2Title: "Competitive pricing",
  feature2TitleAr: "أسعار تنافسية",
  feature2Text: "Strong value for shoppers, retailers and distributors.",
  feature2TextAr: "قيمة مميزة للمتسوقين وتجار التجزئة والموزعين.",
  feature3Icon: "•",
  feature3Title: "Proven online",
  feature3TitleAr: "حضور موثوق عبر الإنترنت",
  feature3Text: "Already selling on Amazon.ae and Carrefour.",
  feature3TextAr: "منتجاتنا متوفرة بالفعل على أمازون الإمارات وكارفور.",
  feature4Icon: "•",
  feature4Title: "Popular brands",
  feature4TitleAr: "علامات محبوبة",
  feature4Text: "Korean names shoppers know, including Medicube, Anua and Celimax.",
  feature4TextAr: "علامات كورية معروفة، منها ميديكيوب وأنوا وسيليماكس.",

  brandsTitle: "Brands We Carry",
  brandsList:
    "9wishes, Abib, Anua, APLB, APRILSKIN, Arencia, AROMATICA, AXIS-Y, BE THE SKIN, Beauty of Joseon, Biodance, BOH Bio Heal, BRINGGREEN, By Wishtrend, celimax, COMMONLABS, COSNORI, COSRX, Dr.Althea, Dr.Ceuracle, Dr.Melaxin, Dr.Reju-All, Elizavecca, epii, EQQUALBERRY, heimish, JUMISO, K-SECRET, MARY&MAY, medicube, MISSHA, secretKey, SKIN1004, SOME BY MI, TIRTIR, TOCOBO, VT COSMETICS",

  findUsTitle: "Where to Find Us",
  findUsTitleAr: "أين تجدنا",
  amazonUrl: "https://amazon.ae",
  carrefourUrl: "https://carrefouruae.com",
  partnerTitle: "Partner With Us",
  partnerTitleAr: "كن شريكاً لنا",
  partnerPageTitle: "Partner With Us",
  partnerPageTitleAr: "كن شريكاً",
  partnerText:
    "As a 100% Emirati-owned company with our own Dubai warehouse, we welcome retailers and distributors who want authentic Korean beauty with local stock.",
  partnerTextAr:
    "بصفتنا شركة إماراتية 100% ولدينا مستودعنا الخاص في دبي، نرحب بتجار التجزئة والموزعين الباحثين عن منتجات جمال كورية أصلية متوفرة محلياً.",
  contactPageTitle: "Contact Us",
  contactPageTitleAr: "تواصل معنا",
  contactPageSubtitle: "We're here to help with product questions, availability, and any other enquiries. Send us a message and our team will get back to you.",
  contactPageSubtitleAr: "نحن هنا لمساعدتك في استفسارات المنتجات والتوفر وأي أسئلة أخرى. أرسل لنا رسالة وسيتواصل معك فريقنا.",

  newsletterTitle: "Join the Glova Club",
  newsletterTitleAr: "انضمّ إلى نادي Glova",
  newsletterText: "Get updates on new Korean skincare arrivals, wholesale offers, and Dubai warehouse restocks.",
  newsletterTextAr: "تابع أحدث منتجات العناية الكورية وعروض الجملة وتوفّر المخزون في مستودع دبي.",
  contactName: "Glova Cosmetics",
  contactEmail: "glova.cos.p2@gmail.com",
  contactPhone: "+971 56 903 2939",
  contactAddress: "The Exchange Tower, Business Bay, Dubai",
  contactAddressAr: "برج ذا إكستشينج، الخليج التجاري، دبي",
  /** International format, digits only (used for wa.me links). */
  whatsapp: "971569032939",
  instagram: "",
  tiktok: "",
  footerTagline: "100% Emirati-owned K-Beauty distributor in Dubai.",
  footerTaglineAr: "موزّع إماراتي 100% لمنتجات الجمال الكوري في دبي.",
  footerText: "© 2026 Glova Cosmetics L.L.C · Local Company · Korean Beauty",

  // Editable policy text. Blank saved fields fall back to these bilingual drafts.
  // Review the templates for Glova's actual practices and applicable law before publication.
  shippingPolicy: defaultPolicyText("shipping", "en"),
  shippingPolicyAr: defaultPolicyText("shipping", "ar"),
  returnPolicy: defaultPolicyText("returns", "en"),
  returnPolicyAr: defaultPolicyText("returns", "ar"),
  privacyPolicy: defaultPolicyText("privacy", "en"),
  privacyPolicyAr: defaultPolicyText("privacy", "ar"),
  termsPolicy: defaultPolicyText("terms", "en"),
  termsPolicyAr: defaultPolicyText("terms", "ar"),
};

/** Text-valued settings: every key here holds a string (switches are saved as "true" / "false"). */
export type TextSettingKey = keyof typeof defaultSettings;

export type SiteSettings = typeof defaultSettings & {
  /** Pauses the public storefront and shows the maintenance screen. Defaults to false. */
  maintenanceMode?: boolean;
  /** Message on the maintenance screen. Defaults to DEFAULT_MAINTENANCE_MESSAGE. */
  maintenanceMessage?: string;
};

/** Fills in the maintenance fields so older saved settings keep working. */
function withMaintenanceDefaults(data: Partial<SiteSettings> & Record<string, unknown>): SiteSettings {
  const message = typeof data.maintenanceMessage === "string" ? data.maintenanceMessage.trim() : "";
  return {
    ...defaultSettings,
    ...data,
    maintenanceMode: data.maintenanceMode === true || String(data.maintenanceMode) === "true",
    maintenanceMessage: message || DEFAULT_MAINTENANCE_MESSAGE,
  } as SiteSettings;
}

export async function getSettings(): Promise<SiteSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  if (!row) return withMaintenanceDefaults({});
  return withMaintenanceDefaults(JSON.parse(row.data));
}

export async function saveSettings(s: SiteSettings) {
  const data = JSON.stringify(s);
  await db.insert(settings).values({ id: 1, data }).onConflictDoUpdate({ target: settings.id, set: { data } });
}
