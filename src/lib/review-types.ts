/**
 * Pure review types — no database or server imports, so browser components can import them freely.
 */
export type ProductReview = {
  /** Client-generated id used as the React key and as the delete handle. */
  id: string;
  productId: number;
  /** The delivered order this review was verified against — also the duplicate key. */
  orderId: number;
  name: string;
  rating: number; // 1..5
  comment: string;
  /** One of REVIEW_SKIN_TYPES, or "" when the buyer did not tag a skin type. */
  skinType: string;
  lang: "en" | "ar";
  createdAt: string; // ISO timestamp
  verified: boolean;
};

/** Aggregate shown on product cards and in the detail summary. `distribution[0]` is the 5★ bucket. */
export type ReviewSummary = { count: number; average: number; distribution: number[] };

export const EMPTY_REVIEW_SUMMARY: ReviewSummary = { count: 0, average: 0, distribution: [0, 0, 0, 0, 0] };
