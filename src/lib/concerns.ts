import type { Product } from "@/lib/products";
import type { BiText, Lang } from "@/lib/i18n";

export type ConcernId = "hydration" | "brightening" | "sun" | "anti-aging" | "hair-body";

export type Concern = {
  id: ConcernId;
  label: BiText;
  image: string;
  /** Matched against the product name, description and size. */
  keywords: string[];
  /** Whole categories that always belong to this concern. */
  categories?: string[];
  /** Categories that never belong to this concern (e.g. hair products in skin concerns). */
  excludeCategories?: string[];
};

// Concerns are derived from existing product text, so no extra database fields
// are needed. A product can appear under more than one concern.
export const CONCERNS: Concern[] = [
  {
    id: "hydration",
    excludeCategories: ["Hair Care"],
    label: { en: "Hydration", ar: "الترطيب" },
    image: "/images/lifestyle/creams.jpg",
    keywords: ["hyaluron", "hydrat", "moistur", "essence", "bifida", "ceramide", "dewy", "plump", "sooth", "calm"],
  },
  {
    id: "brightening",
    excludeCategories: ["Hair Care"],
    label: { en: "Brightening & Glow", ar: "التفتيح والإشراقة" },
    image: "/images/hero-glow-skin.jpg",
    keywords: ["vita c", "vitamin c", "niacin", "txa", "tranexamic", "brighten", "kojic", "turmeric", "tone-up", "tone up", "dark spot", "peach", "luminous"],
  },
  {
    id: "sun",
    label: { en: "Sun Care", ar: "الحماية من الشمس" },
    image: "/images/hero-sunscreen.jpg",
    keywords: ["spf", "sunscreen", "sun stick", "sun serum", "sun cream", "uv protection"],
  },
  {
    id: "anti-aging",
    excludeCategories: ["Hair Care"],
    label: { en: "Anti-Aging & Barrier", ar: "مكافحة الشيخوخة وحاجز البشرة" },
    image: "/images/lifestyle/serums.jpg",
    keywords: ["retinol", "vita a", "exosome", "pdrn", "collagen", "firm", "age-r", "rejuven", "fine lines", "elasticity", "barrier", "repair"],
  },
  {
    id: "hair-body",
    label: { en: "Hair & Body", ar: "الشعر والجسم" },
    image: "/images/hero-hair.jpg",
    keywords: ["hair", "scalp", "shampoo", "lip balm", "body"],
    categories: ["Hair Care", "Lip Care"],
  },
];

export function matchesConcern(product: Product, id: ConcernId): boolean {
  const concern = CONCERNS.find((item) => item.id === id);
  if (!concern) return false;
  if (concern.excludeCategories?.includes(product.category)) return false;
  if (concern.categories?.includes(product.category)) return true;
  const text = `${product.name} ${product.description} ${product.size}`.toLowerCase();
  return concern.keywords.some((keyword) => text.includes(keyword));
}

/** "12 products" / "١٢ منتجاً" with correct Arabic plural forms. */
export function productCountLabel(count: number, lang: Lang): string {
  if (lang === "ar") {
    if (count === 0) return "لا توجد منتجات";
    if (count === 1) return "منتج واحد";
    if (count === 2) return "منتجان";
    if (count <= 10) return `${count} منتجات`;
    return `${count} منتجاً`;
  }
  return count === 1 ? "1 product" : `${count} products`;
}
