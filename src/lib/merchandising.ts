/**
 * Client-safe merchandising signals: stock scarcity copy and 30-day sales social proof.
 *
 * This module must stay free of database / server imports — it is imported by the storefront
 * components that run in the browser (product page, product cards and the order bag).
 */

/* ------------------------------------------------------------------ *
 * 1. Ultra-short two-tier low-stock scarcity badge
 * ------------------------------------------------------------------ */

export type ScarcityTier = "low" | "critical";
export type StockScarcity = { units: number; tier: ScarcityTier; en: string; ar: string };

/**
 * Two-tier scarcity copy, kept ultra-short so it fits a single line on a phone card:
 *   · 3 to 5 units  → "Only 4 left"                                  / "متبقي 4 قطع فقط"
 *   · 1 or 2 units  → "Only 2 left — order now before it's gone"     / "متبقي 2 قطعة فقط — اطلب الآن قبل نفادها"
 * Returns null for sold-out, untracked (null) and comfortable stock (6+), so callers can
 * render the badge conditionally without duplicating the thresholds.
 */
export function stockScarcity(units: number | null | undefined): StockScarcity | null {
  if (units === null || units === undefined) return null;
  const count = Math.floor(Number(units));
  if (!Number.isFinite(count) || count <= 0 || count > 5) return null;
  if (count <= 2) {
    return {
      units: count,
      tier: "critical",
      en: `Only ${count} left — order now before it's gone`,
      ar: `متبقي ${count} قطعة فقط — اطلب الآن قبل نفادها`,
    };
  }
  return {
    units: count,
    tier: "low",
    en: `Only ${count} left`,
    ar: `متبقي ${count} قطع فقط`,
  };
}

/** Convenience wrapper: the scarcity sentence for one language, or "" when there is none. */
export function scarcityText(units: number | null | undefined, lang: "en" | "ar"): string {
  const scarcity = stockScarcity(units);
  if (!scarcity) return "";
  return lang === "ar" ? scarcity.ar : scarcity.en;
}

/* ------------------------------------------------------------------ *
 * 2. Amazon-style monthly sales badge & category best-seller rank
 * ------------------------------------------------------------------ */

/** Minimum units sold in the past 30 days before any social proof is shown at all. */
export const MIN_UNITS_FOR_SALES_PROOF = 5;
/** Minimum units sold in the past 30 days before a product enters the best-seller ranking. */
export const MIN_UNITS_FOR_BEST_SELLER = 3;
/** Only the top three of a category are ever allowed to show a rank badge. */
export const MAX_BEST_SELLER_RANK = 3;

/** Clean, rounded tiers — never the exact number. Highest first. */
export const SALES_TIERS = [500, 200, 100, 50, 20, 10, 5] as const;

export type SalesProof = {
  /** Real units sold in the past 30 days across non-cancelled orders. */
  units30: number;
  /** Rounded tier (5, 10, 20, 50, 100, 200, 500) or null when below the threshold. */
  tier: number | null;
  /** 1..3 inside its own category, or null (never worse than #3). */
  categoryRank: number | null;
  /** 1 only when the product is the overall best seller, otherwise null. */
  overallRank: number | null;
};

export const EMPTY_SALES_PROOF: SalesProof = { units30: 0, tier: null, categoryRank: null, overallRank: null };

/** Rounds a unit count down to the nearest marketing tier; null below the 5-unit threshold. */
export function salesTier(units: number): number | null {
  const count = Math.floor(Number(units) || 0);
  if (count < MIN_UNITS_FOR_SALES_PROOF) return null;
  for (const tier of SALES_TIERS) {
    if (count >= tier) return tier;
  }
  return null;
}

/** "50+ bought in past month" / "اشترى +50 عميل هذا المنتج في الشهر الماضي" */
export function salesProofText(tier: number, lang: "en" | "ar"): string {
  return lang === "ar" ? `اشترى +${tier} عميل هذا المنتج في الشهر الماضي` : `${tier}+ bought in past month`;
}

/** "#1 Best Seller in Serums & Ampoules" / "الأكثر مبيعاً #1 في Serums & Ampoules" */
export function bestSellerText(rank: number, category: string, lang: "en" | "ar"): string {
  const label = category.trim() || (lang === "ar" ? "هذا التصنيف" : "this category");
  return lang === "ar" ? `الأكثر مبيعاً #${rank} في ${label}` : `#${rank} Best Seller in ${label}`;
}
