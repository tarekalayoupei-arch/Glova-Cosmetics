import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminActor } from "@/lib/admin-auth";
import {
  getReviews,
  normalizePhoneDigits,
  resolveReviewOrder,
  REVIEW_SKIN_TYPES,
  saveReviews,
  summarizeReviews,
  type ProductReview,
} from "@/lib/operations";

export const dynamic = "force-dynamic";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

const SKIN_TYPES = new Set<string>(REVIEW_SKIN_TYPES);
const MAX_COMMENT = 1500;

/**
 * GET /api/reviews?productId=12[&orderId=34|&lookup=+9715…]
 *
 * Public read: the published reviews for a product plus their aggregate summary, so product cards and
 * the detail page render the same numbers. When an order id or a single lookup identifier is supplied
 * the server also answers the eligibility question (Delivered · contains this product · not yet reviewed).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const productId = Number(url.searchParams.get("productId"));
  const orderId = Number(url.searchParams.get("orderId") || 0);
  const lookup = url.searchParams.get("lookup") || "";
  const reviews = await getReviews();
  const scoped = Number.isSafeInteger(productId) && productId > 0 ? reviews.filter((review) => review.productId === productId) : reviews;
  scoped.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));

  let eligibility: Awaited<ReturnType<typeof resolveReviewOrder>> | null = null;
  if (Number.isSafeInteger(productId) && productId > 0 && (orderId > 0 || lookup.trim())) {
    eligibility = await resolveReviewOrder({ productId, orderId: orderId > 0 ? orderId : undefined, lookup });
  }
  return NextResponse.json({ reviews: scoped, summary: summarizeReviews(scoped), eligibility });
}

/**
 * POST /api/reviews — publishes a verified-buyer review immediately (no approval queue).
 *
 * The reviewer is always re-verified on the server: a Delivered order that contains this product and
 * has not reviewed it yet. Nothing is trusted from the browser beyond that single identifier.
 */
export async function POST(req: Request) {
  // The Guest preview role is read-only everywhere, including the public storefront endpoints.
  try {
    const actor = await getAdminActor();
    if (actor?.role === "guest") return NextResponse.json({ error: "Preview mode is read-only." }, { status: 403 });
  } catch {
    /* No session cookie present — the normal public path. */
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Please send a valid review." }, { status: 400 });
  }
  if (!isRecord(body)) return NextResponse.json({ error: "Please send a valid review." }, { status: 400 });

  const productId = Number(body.productId);
  const rating = Number(body.rating);
  const comment = typeof body.comment === "string" ? body.comment.trim().replace(/\s+/g, " ") : "";
  const skinType = typeof body.skinType === "string" ? body.skinType : "";
  const lang = body.lang === "ar" ? "ar" : "en";
  const orderId = Number(body.orderId || 0);
  const lookup = typeof body.lookup === "string" ? body.lookup : "";

  if (!Number.isSafeInteger(productId) || productId <= 0) return NextResponse.json({ error: "Product not found." }, { status: 400 });
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return NextResponse.json({ error: "Please choose a star rating." }, { status: 400 });
  if (comment.length < 3 || comment.length > MAX_COMMENT) {
    return NextResponse.json({ error: `Please write between 3 and ${MAX_COMMENT} characters.` }, { status: 400 });
  }
  if (skinType && !SKIN_TYPES.has(skinType)) return NextResponse.json({ error: "Unknown skin type." }, { status: 400 });
  // Manual verification is PHONE NUMBER ONLY: the number the customer used on their order.
  const phoneDigits = normalizePhoneDigits(lookup);
  if (!orderId && !lookup.trim()) {
    return NextResponse.json({ error: "Please enter the phone number you used on your order." }, { status: 400 });
  }
  if (!orderId && (phoneDigits.length < 7 || phoneDigits.length > 15)) {
    return NextResponse.json({ error: "Please enter a valid phone number, e.g. +971 50 123 4567." }, { status: 400 });
  }

  const eligibility = await resolveReviewOrder({ productId, orderId: orderId > 0 ? orderId : undefined, lookup });
  if (!eligibility.eligible || !eligibility.orderId) {
    const message =
      eligibility.reason === "not_delivered"
        ? "We can only publish reviews once the order has been delivered."
        : eligibility.reason === "not_in_order"
          ? "That order does not contain this product."
          : eligibility.reason === "already_reviewed"
            ? "Thank you — this order has already reviewed this product."
            : "We could not find a delivered order with that phone number for this product.";
    return NextResponse.json({ error: message, reason: eligibility.reason }, { status: 403 });
  }

  const storedName = String(eligibility.name ?? "").trim();
  const suppliedName = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  const name = (suppliedName || storedName || "Verified Buyer").slice(0, 80);

  const review: ProductReview = {
    id: randomUUID(),
    productId,
    orderId: eligibility.orderId,
    name,
    rating,
    comment,
    skinType,
    lang: lang === "ar" ? "ar" : "en",
    createdAt: new Date().toISOString(),
    verified: true,
  };

  const reviews = await getReviews();
  // Duplicate guard: one review per product per order, enforced on the server as well as in the UI.
  if (reviews.some((item) => item.productId === productId && item.orderId === review.orderId)) {
    return NextResponse.json({ error: "Thank you — this order has already reviewed this product.", reason: "already_reviewed" }, { status: 409 });
  }
  await saveReviews([review, ...reviews]);

  return NextResponse.json({ ok: true, review }, { status: 201 });
}
