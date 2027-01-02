/**
 * Client-safe review vocabulary.
 *
 * This module must stay free of database / server imports: it is imported by the storefront
 * components that run in the browser (the product page reviews block and the admin review panel).
 */
export const REVIEW_SKIN_TYPES = ["all_skin", "oily", "dry", "combination", "sensitive"] as const;
export type ReviewSkinType = (typeof REVIEW_SKIN_TYPES)[number];

/** English / Arabic labels for the optional skin-type pill on a review. */
export const REVIEW_SKIN_LABELS: Record<string, { en: string; ar: string }> = {
  all_skin: { en: "All Skin Types", ar: "لجميع أنواع البشرة" },
  oily: { en: "Oily", ar: "دهنية" },
  dry: { en: "Dry", ar: "جافة" },
  combination: { en: "Combination", ar: "مختلطة" },
  sensitive: { en: "Sensitive", ar: "حساسة" },
};
