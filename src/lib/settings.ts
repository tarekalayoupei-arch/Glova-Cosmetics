import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";

export const defaultSettings = {
  brandName: "Glova Cosmetics L.L.C",
  logoUrl: "/images/glova-logo.png",
  announcement: "PROUDLY EMIRATI · LOCAL COMPANY · AUTHENTIC KOREAN BEAUTY",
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
  amazonUrl: "https://www.amazon.ae/s?me=A1RV1PZPX1Y9SG&marketplaceID=A2VIGQ35RCS4UG",
  carrefourUrl: "https://www.carrefouruae.com/mafuae/en/p/8800256119134",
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
  contactName: "Tarek Alayoupei",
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

  // Footer policy pop-ups. Separate paragraphs with a blank line.
  // DRAFT wording — review with your business/legal adviser before launch.
  shippingPolicy:
    "We deliver to all seven emirates from our own warehouse in Dubai.\n\nDelivery fees and timings depend on your location and order size. We confirm both with you by WhatsApp or email before your order is dispatched, so there are no surprises.\n\nFor wholesale and bulk orders, delivery is arranged individually with our team.",
  shippingPolicyAr:
    "نوصل الطلبات إلى جميع الإمارات السبع من مستودعنا الخاص في دبي.\n\nتعتمد رسوم التوصيل ومدته على موقعك وحجم الطلب، ونؤكدها معك عبر واتساب أو البريد الإلكتروني قبل شحن الطلب حتى لا تكون هناك أي مفاجآت.\n\nبالنسبة لطلبات الجملة والكميات الكبيرة، يتم ترتيب التوصيل بشكل منفصل مع فريقنا.",
  returnPolicy:
    "Because skincare is a personal-care product, we can only accept returns of items that are unopened, unused and in their original sealed packaging.\n\nIf an item arrives damaged or you receive the wrong product, please contact us within 7 days of delivery with your order details and a photo, and we will arrange a replacement or refund.\n\nTo start a return, contact us by WhatsApp or email.",
  returnPolicyAr:
    "نظراً لأن منتجات العناية بالبشرة منتجات شخصية، لا نقبل إرجاع المنتجات إلا إذا كانت غير مفتوحة وغير مستخدمة وفي عبوتها الأصلية المغلقة.\n\nإذا وصلك منتج تالف أو منتج غير الذي طلبته، يُرجى التواصل معنا خلال 7 أيام من الاستلام مع تفاصيل الطلب وصورة للمنتج، وسنرتب الاستبدال أو استرداد المبلغ.\n\nلبدء عملية الإرجاع، تواصل معنا عبر واتساب أو البريد الإلكتروني.",
  privacyPolicy:
    "We collect only the details you choose to send us: your name, email, phone number and delivery address when you place an order request or enquiry, and your email when you join the Glova Club.\n\nWe use these details only to reply to you, process your order and send updates you signed up for. We never sell your personal information.\n\nTo update or delete your details, or to unsubscribe, contact us by email.",
  privacyPolicyAr:
    "نجمع فقط البيانات التي تختار إرسالها إلينا: اسمك وبريدك الإلكتروني ورقم هاتفك وعنوان التوصيل عند إرسال طلب أو استفسار، وبريدك الإلكتروني عند الانضمام إلى نادي Glova.\n\nنستخدم هذه البيانات فقط للرد عليك ومعالجة طلبك وإرسال التحديثات التي اشتركت فيها، ولا نبيع بياناتك الشخصية أبداً.\n\nلتحديث بياناتك أو حذفها أو إلغاء الاشتراك، تواصل معنا عبر البريد الإلكتروني.",
  termsPolicy:
    "Glova Cosmetics L.L.C sells authentic Korean beauty products sourced through official brand agents.\n\nProduct availability and prices are confirmed with you before any order is finalised. Product information on this website is for general guidance; always read the packaging before use and patch-test new products.\n\nAll brand names and logos belong to their respective owners. These terms are governed by the laws of the United Arab Emirates.",
  termsPolicyAr:
    "تبيع Glova Cosmetics L.L.C منتجات جمال كورية أصلية يتم توريدها عبر الوكلاء الرسميين للعلامات التجارية.\n\nيتم تأكيد توفر المنتجات وأسعارها معك قبل إتمام أي طلب. المعلومات المعروضة على الموقع إرشادية عامة؛ يُرجى دائماً قراءة العبوة قبل الاستخدام وتجربة المنتج الجديد على جزء صغير من البشرة أولاً.\n\nجميع أسماء العلامات التجارية وشعاراتها مملوكة لأصحابها. تخضع هذه الشروط لقوانين دولة الإمارات العربية المتحدة.",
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
