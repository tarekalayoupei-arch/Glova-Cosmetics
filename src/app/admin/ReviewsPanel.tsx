"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ProductReview } from "@/lib/review-types";
import { deleteReview } from "./actions";

type ProductLite = { id: number; name: string; brand?: string };

const RATING_FILTERS = [5, 4, 3, 2, 1] as const;

/**
 * Admin review moderation workspace: read the published reviews, filter them down, spot spam and
 * remove it.
 *
 * Used in two places — inline (collapsed) at the top of Products, and as the dedicated `Reviews`
 * sidebar tab. On that tab the panel opens itself: it reads the active tab from the admin URL
 * (`/admin?tab=reviews`) on mount and on every history change, so it is always expanded and loaded
 * without the parent having to pass anything. `defaultOpen` is still honoured when supplied.
 *
 * Deleting is a server action that short-circuits for the Guest preview role, so the button is
 * disabled here as well: the guard never depends on the UI.
 */
export default function ReviewsPanel({
  products,
  isGuest = false,
  defaultOpen = false,
}: {
  products: ProductLite[];
  /** Guest preview role: viewing is allowed, deletion is blocked. */
  isGuest?: boolean;
  /** Open (and load) immediately — used by the standalone Reviews sidebar tab. */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(false);
  /** One fetch per open: without this an empty catalogue would re-trigger the load effect forever. */
  const [loaded, setLoaded] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [ratingFilter, setRatingFilter] = useState<number | "all">("all");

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
      setLoaded(true);
    }
  }, []);

  /**
   * The dedicated Reviews tab renders this panel expanded: pick the active tab up from the admin URL
   * instead of relying on a prop, so the panel works the same way whichever tab mounts it.
   */
  useEffect(() => {
    if (defaultOpen) return;
    const syncFromUrl = () => {
      try {
        if (new URLSearchParams(window.location.search).get("tab") === "reviews") setOpen(true);
      } catch {
        /* URL unavailable — the collapsed default stands. */
      }
    };
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, [defaultOpen]);

  // Load exactly once the first time the panel is open (prop-driven or URL-driven).
  useEffect(() => {
    if (open && !loaded && !loading) void load();
  }, [open, loaded, loading, load]);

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

  const productOf = useCallback((productId: number) => products.find((product) => product.id === productId), [products]);
  const average = reviews.length > 0 ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;

  /** Text + star-rating filter over reviewer, comment, order number and product name/brand. */
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return reviews.filter((review) => {
      if (ratingFilter !== "all" && review.rating !== ratingFilter) return false;
      if (!needle) return true;
      const product = products.find((item) => item.id === review.productId);
      const haystack = [
        review.name,
        review.comment,
        `#${review.orderId}`,
        String(review.orderId),
        product?.name ?? "",
        product?.brand ?? "",
        `product ${review.productId}`,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [reviews, query, ratingFilter, products]);

  const filtersActive = query.trim() !== "" || ratingFilter !== "all";
  const clearFilters = () => {
    setQuery("");
    setRatingFilter("all");
  };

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
            {loading
              ? "Loading…"
              : `${reviews.length} published review${reviews.length === 1 ? "" : "s"}${reviews.length > 0 ? ` · ${average.toFixed(1)}★ average` : ""}`}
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
          {message && (
            <p role="status" className="mb-3 text-xs text-[#1d5634]">
              {message}
            </p>
          )}

          {loading ? (
            <p className="py-6 text-center text-sm text-[#6b5a56]">Loading reviews…</p>
          ) : reviews.length === 0 ? (
            <p className="py-6 text-center text-sm text-[#6b5a56]">No reviews have been published yet.</p>
          ) : (
            <>
              {/* ---------- Filter bar ---------- */}
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Filter by product, reviewer, order # or text…"
                  aria-label="Filter reviews"
                  className="min-w-0 flex-1 rounded-lg border border-[#dfc1b5] bg-white px-3 py-2 text-xs outline-none focus:border-[#9a5d52] sm:max-w-xs"
                />
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filter by star rating">
                  <button
                    type="button"
                    onClick={() => setRatingFilter("all")}
                    aria-pressed={ratingFilter === "all"}
                    className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                      ratingFilter === "all"
                        ? "border-[#9a5d52] bg-[#9a5d52] text-white"
                        : "border-[#dfc1b5] bg-white text-[#6b5a56] hover:border-[#9a5d52]"
                    }`}
                  >
                    All
                  </button>
                  {RATING_FILTERS.map((stars) => (
                    <button
                      key={stars}
                      type="button"
                      onClick={() => setRatingFilter((current) => (current === stars ? "all" : stars))}
                      aria-pressed={ratingFilter === stars}
                      className={`rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        ratingFilter === stars
                          ? "border-[#9a5d52] bg-[#9a5d52] text-white"
                          : "border-[#dfc1b5] bg-white text-[#6b5a56] hover:border-[#9a5d52]"
                      }`}
                    >
                      {stars}★
                    </button>
                  ))}
                </div>
                <span className="text-[11px] tabular-nums text-[#6b5a56]">
                  {filtered.length === reviews.length ? `${reviews.length} reviews` : `${filtered.length} of ${reviews.length} reviews`}
                </span>
                {filtersActive && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="text-[11px] font-semibold text-[#9a5d52] underline underline-offset-4"
                  >
                    Clear
                  </button>
                )}
              </div>

              {filtered.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#6b5a56]">No reviews match this filter.</p>
              ) : (
                <ul className="space-y-2.5">
                  {filtered.map((review) => {
                    const product = productOf(review.productId);
                    return (
                      <li key={review.id} className="rounded-xl border border-[#f1e4df] bg-[#fdfaf8] p-3.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                          <span className="text-[#c98a2b]" dir="ltr">
                            {"★".repeat(Math.round(review.rating))}
                            {"☆".repeat(5 - Math.round(review.rating))}
                          </span>
                          <span className="font-semibold text-[#2e1520]">{review.name}</span>
                          {review.verified !== false && (
                            <span className="rounded-full bg-[#e9f6ee] px-2 py-0.5 text-[10.5px] font-semibold text-[#1d5634]">
                              ✓ Verified Buyer
                            </span>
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
                        <p
                          className="mt-2 break-words text-[13px] leading-6 text-[#4a2535]"
                          dir={/[\u0600-\u06FF]/.test(review.comment) ? "rtl" : "ltr"}
                        >
                          {review.comment}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
