export type Lang = "en" | "ar";

export const translations = {
  en: {
    "nav.shop": "Shop",
    "nav.brands": "Brands",
    "nav.about": "About Us",
    "nav.contact": "Contact",
    "action.search": "Search",
    "action.saved": "Saved",
    "action.bag": "Bag",
    "action.menu": "Open menu",
    "action.close": "Close",
    "action.home": "Home",
    "lang.switch": "العربية",
    "lang.aria": "Switch to Arabic",
    "drawer.title": "Menu",
    "saved.count": "Saved items",
    "skip.link": "Skip to content",
  },
  ar: {
    "nav.shop": "المتجر",
    "nav.brands": "العلامات",
    "nav.about": "من نحن",
    "nav.contact": "تواصل معنا",
    "action.search": "بحث",
    "action.saved": "المفضلة",
    "action.bag": "السلة",
    "action.menu": "فتح القائمة",
    "action.close": "إغلاق",
    "action.home": "الرئيسية",
    "lang.switch": "EN",
    "lang.aria": "التبديل إلى الإنجليزية",
    "drawer.title": "القائمة",
    "saved.count": "المنتجات المحفوظة",
    "skip.link": "تخطي إلى المحتوى",
  },
} satisfies Record<Lang, Record<string, string>>;

export type TKey = keyof typeof translations.en;

export const NAV_KEYS: TKey[] = ["nav.shop", "nav.brands", "nav.about", "nav.contact"];

/** Section anchors on the storefront, in navigation order. */
export const NAV_TARGETS: Record<TKey, string> = {
  "nav.shop": "/#shop",
  "nav.brands": "/#brands",
  "nav.about": "/#about",
  "nav.contact": "/#contact",
  "action.search": "/#shop",
  "action.saved": "/#shop",
  "action.bag": "/#shop",
  "action.menu": "/#shop",
  "action.close": "/#shop",
  "action.home": "/",
  "lang.switch": "/",
  "lang.aria": "/",
  "drawer.title": "/#shop",
  "saved.count": "/#shop",
  "skip.link": "#main-content",
};
