"use client";

import { useCallback, useEffect, useState } from "react";
import type { ProductReview } from "@/lib/review-types";
import { deleteReview } from "./actions";

type ProductLite = { id: number; name: string; brand?: string };

/**
 * Admin review moderation: read the published reviews, spot spam and remove it.
 * Deleting is a server action that short-circuits for the Guest preview role, so the button is
 * disabled here as well — the guard never depends on the UI.
 */
export default function ReviewsPanel({ products, isGuest = false }: { products: ProductLite[]; isGuest?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/reviews");
      const data = (await response.json()) as { reviews?: ProductReview[] };
      setReviews(Array.isArray(data.reviews) ? data.reviews : []);
    } catch {
      setMessage("Could not load reviews. Try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && reviews.length === 0 && !loading) void load();
  }, [open, reviews.length, loading, load]);

  async function remove(review: ProductReview) {
    if (isGuest || deletingId) return;
    setDeletingId(review.id);
    setMessage("");
    try {
      const result = await deleteReview(review.id);
      if (result && result.ok) {
        setReviews((current) => current.filter((item) => item.id !== review.id));
        setMessage("Review deleted.");
      } else {
        setMessage("That review could not be deleted.");
      }
    } catch {
      setMessage("Something went wrong. Please try again.");
    } finally {
      setDeletingId(null);
    }
  }

  const nameOf = (productId: number) => products.find((product) => product.id === productId);
  const average = reviews.length > 0 ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;

  return (
    <section className="rounded-2xl border border-[#dfc1b5]/60 bg-white shadow-xs">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
      >
        <span>
          <span className="block font-serif text-xl italic text-[#9a5d52]">Customer Reviews &amp; Feedback</span>
          <span className="mt-0.5 block text-xs text-[#6b5a56]">
            {loading ? "Loading…" : `${reviews.length} published review${reviews.length === 1 ? "" : "s"}${reviews.length > 0 ? ` · ${average.toFixed(1)}★ average` : ""}`}
          </span>
        </span>
        <span className="rounded-full border border-[#dfc1b5] px-3 py-1 text-xs text-[#4a2535]">{open ? "Hide" : "View"}</span>
      </button>

      {open && (
        <div className="border-t border-[#f1e4df] px-5 py-4">
          {isGuest && (
            <p className="mb-3 rounded-lg bg-[#fdf0eb] px-3 py-2 text-[11.5px] text-[#9a5d52]">
              Guest Preview · reviews are read-only here. Deletion is blocked for the Guest role.
            </p>
          )}
          {message && <p role="status" className="mb-3 text-xs text-[#1d5634]">{message}</p>}

          {loading ? (
            <p className="py-6 text-center text-sm text-[#6b5a56]">Loading reviews…</p>
          ) : reviews.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#6b5a56]">No reviews have been published yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {reviews.map((review) => {
                const product = nameOf(review.productId);
                return (
                  <li key={review.id} className="rounded-xl border border-[#f1e4df] bg-[#fdfaf8] p-3.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                      <span className="text-[#c98a2b]" dir="ltr">{"★".repeat(Math.round(review.rating))}{"☆".repeat(5 - Math.round(review.rating))}</span>
                      <span className="font-semibold text-[#2e1520]">{review.name}</span>
                      {review.verified !== false && (
                        <span className="rounded-full bg-[#e9f6ee] px-2 py-0.5 text-[10.5px] font-semibold text-[#1d5634]">✓ Verified Buyer</span>
                      )}
                      <span className="text-[#6b5a56]">Order #{review.orderId}</span>
                      <time className="text-[#6b5a56]" dateTime={review.createdAt}>
                        {new Date(review.createdAt).toLocaleDateString("en-AE", { year: "numeric", month: "short", day: "numeric" })}
                      </time>
                      <span className="ms-auto flex items-center gap-2">
                        <span className="rounded-full bg-[#f7f1ee] px-2 py-0.5 text-[10.5px] text-[#4a2535]">
                          {product ? `${product.brand ? `${product.brand} · ` : ""}${product.name}` : `Product #${review.productId}`}
                        </span>
                        <button
                          type="button"
                          disabled={isGuest || deletingId === review.id}
                          onClick={() => void remove(review)}
                          title={isGuest ? "Blocked for the Guest role" : "Delete this review"}
                          className="rounded-full border border-rose-300 px-2.5 py-0.5 text-[10.5px] font-semibold text-rose-700 transition hover:bg-rose-600 hover:text-white disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-rose-700"
                        >
                          {deletingId === review.id ? "Deleting…" : "Delete"}
                        </button>
                      </span>
                    </div>
                    <p className="mt-2 break-words text-[13px] leading-6 text-[#4a2535]" dir={/[\u0600-\u06FF]/.test(review.comment) ? "rtl" : "ltr"}>
                      {review.comment}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
