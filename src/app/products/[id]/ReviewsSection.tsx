"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { ProductReview, ReviewSummary } from "@/lib/operations";
import { REVIEW_SKIN_LABELS } from "@/lib/review-labels";
import { useLang } from "@/app/LanguageProvider";

type Eligibility = {
  eligible: boolean;
  reason: "ok" | "no_order" | "not_delivered" | "not_in_order" | "already_reviewed";
  orderId?: number;
  name?: string;
};

type StoredOrder = { id: number; name: string; email: string; phone: string; at: string };

const STORAGE_KEY = "glova_orders";

/** True when the text is predominantly Arabic — decides the reading direction of the comment. */
function isArabic(value: string): boolean {
  return /[\u0600-\u06FF]/.test(value);
}

function readStoredOrders(): StoredOrder[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is StoredOrder => !!item && typeof item === "object" && Number.isSafeInteger((item as StoredOrder).id))
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  } catch {
    /* Storage may be unavailable (private mode). */
    return [];
  }
}

/** The buyer's name is remembered alongside the order so the form needs no typing on return visits. */
function readBuyerName(): string {
  try {
    return String(localStorage.getItem("glova_buyer_name") || "").slice(0, 80);
  } catch {
    return "";
  }
}

function StarRow({ value, className = "" }: { value: number; className?: string }) {
  const rounded = Math.round(value);
  return (
    <span className={`inline-flex gap-0.5 ${className}`} aria-label={`${value.toFixed(1)} out of 5 stars`} dir="ltr">
      {[1, 2, 3, 4, 5].map((star) => (
        <span key={star} aria-hidden="true" className={star <= rounded ? "text-[#c98a2b]" : "text-[#e2d3cc]"}>
          ★
        </span>
      ))}
    </span>
  );
}

export default function ReviewsSection({ productId, initialReviews, initialSummary }: { productId: number; initialReviews: ProductReview[]; initialSummary: ReviewSummary }) {
  const { lang } = useLang();
  const [reviews, setReviews] = useState<ProductReview[]>(initialReviews);
  const [summary, setSummary] = useState<ReviewSummary>(initialSummary);
  /** The "Write a Review" form is collapsed by default — it only opens on click or on a `?review=` link. */
  const [formOpen, setFormOpen] = useState(false);
  /** checking → the browser/magic-link lookup is running; unlocked → pre-verified; lookup → ask for the phone. */
  const [mode, setMode] = useState<"checking" | "unlocked" | "lookup">("checking");
  const [orderId, setOrderId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState("");
  const [skinType, setSkinType] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const formRef = useRef<HTMLDivElement>(null);

  const ar = lang === "ar";
  const label = useCallback((en: string, value: string) => (ar ? value : en), [ar]);

  const askEligibility = useCallback(
    async (candidate: { orderId?: number; lookup?: string }): Promise<Eligibility | null> => {
      try {
        const params = new URLSearchParams({ productId: String(productId) });
        if (candidate.orderId) params.set("orderId", String(candidate.orderId));
        if (candidate.lookup) params.set("lookup", candidate.lookup);
        const response = await fetch(`/api/reviews?${params.toString()}`);
        if (!response.ok) return null;
        const data = (await response.json()) as { eligibility?: Eligibility | null };
        return data.eligibility ?? null;
      } catch {
        return null;
      }
    },
    [productId],
  );

  /**
   * Silent recognition — the shopper never types anything when we already know them:
   *   1. `?review=ORDER_ID` magic link (opens the form automatically),
   *   2. the orders this browser placed, saved at checkout.
   * Everything else falls back to the single phone-number field.
   */
  useEffect(() => {
    let cancelled = false;

    async function recognize() {
      try {
        const params = new URLSearchParams(window.location.search);
        const linkedProduct = Number(params.get("product") || 0);
        const linkedOrder = Number(params.get("review") || 0);
        if (linkedProduct > 0 && linkedProduct !== productId) {
          // The magic link points at another product: follow it and carry the order reference along.
          const target = new URLSearchParams();
          if (linkedOrder > 0) target.set("review", String(linkedOrder));
          const query = target.toString();
          window.location.replace(`/products/${linkedProduct}${query ? `?${query}` : ""}`);
          return;
        }
        if (linkedOrder > 0) {
          const found = await askEligibility({ orderId: linkedOrder });
          if (cancelled) return;
          if (found?.eligible) {
            setOrderId(linkedOrder);
            setName((current) => current || found.name || readBuyerName());
            setMode("unlocked");
            // The ONLY case where the form auto-opens.
            setFormOpen(true);
            setStatus(label("Verified — your delivered order is ready. Just tap the stars.", "تم التحقق — طلبك المسلّم جاهز. اضغط على النجوم فقط."));
            return;
          }
        }

        for (const stored of readStoredOrders().slice(0, 5)) {
          const found = await askEligibility({ orderId: stored.id });
          if (cancelled) return;
          if (found?.eligible) {
            setOrderId(stored.id);
            setName((current) => current || stored.name || found.name || readBuyerName());
            setMode("unlocked");
            setStatus(label("Welcome back — we recognised your delivered order.", "مرحباً بعودتك — تم التعرف على طلبك المسلّم."));
            return;
          }
        }
        if (!cancelled) {
          setMode("lookup");
          setName((current) => current || readBuyerName());
        }
      } catch {
        if (!cancelled) setMode("lookup");
      }
    }

    void recognize();
    return () => {
      cancelled = true;
    };
  }, [askEligibility, productId, label]);

  const openForm = () => {
    setFormOpen(true);
    window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (rating < 1) {
      setError(label("Please tap a star rating first.", "يرجى اختيار عدد النجوم أولاً."));
      return;
    }
    if (comment.trim().length < 3) {
      setError(label("Please write a few words about the product.", "يرجى كتابة كلمات قليلة عن المنتج."));
      return;
    }
    const usesPhone = !orderId;
    const phoneDigits = phone.replace(/\D/g, "");
    if (usesPhone && phoneDigits.length < 6) {
      setError(label("Enter the phone number used in your order — e.g., +971 50 123 4567", "أدخل رقم الهاتف المستخدم في طلبك — مثال: ‎+971 50 123 4567"));
      return;
    }
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          orderId: orderId ?? 0,
          lookup: usesPhone ? phone.trim() : "",
          // Left blank on purpose when unknown: the server fills it in from the matched order.
          name: name.trim(),
          rating,
          comment: comment.trim(),
          skinType,
          lang: ar ? "ar" : "en",
        }),
      });
      const data = (await response.json()) as { error?: string; review?: ProductReview };
      if (!response.ok || !data.review) {
        setError(data.error || label("We could not publish your review. Please try again.", "تعذر نشر مراجعتك. حاول مرة أخرى."));
        return;
      }
      const next = [data.review, ...reviews];
      setReviews(next);
      const distribution = [...summary.distribution];
      distribution[5 - Math.min(5, Math.max(1, data.review.rating))] += 1;
      setSummary({
        count: next.length,
        average: Math.round((next.reduce((sum, item) => sum + item.rating, 0) / next.length) * 10) / 10,
        distribution,
      });
      // The browser is now recognised for this product: keep the verified order reference on screen.
      setOrderId(data.review.orderId);
      setMode("unlocked");
      setComment("");
      setSkinType("");
      setRating(0);
      setPhone("");
      setStatus(label("Thank you — your verified review is now live.", "شكراً لك — مراجعتك الموثقة منشورة الآن."));
      window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
    } catch {
      setError(label("Connection error. Please try again.", "خطأ في الاتصال. حاول مرة أخرى."));
    } finally {
      setBusy(false);
    }
  }

  const shown = hoverRating || rating;
  const total = summary.count;
  const percent = (bucket: number) => (total > 0 ? Math.round((bucket / total) * 100) : 0);

  const dateLabel = (value: string) => {
    try {
      return new Date(value).toLocaleDateString(ar ? "ar-AE" : "en-AE", { year: "numeric", month: "short", day: "numeric" });
    } catch {
      return "";
    }
  };

  const skinLabel = useMemo(() => (key: string) => REVIEW_SKIN_LABELS[key] ?? null, []);

  return (
    <section
      id="reviews"
      aria-labelledby="reviews-heading"
      className="mx-auto mt-8 max-w-4xl scroll-mt-28 rounded-2xl border border-[var(--line)] bg-[var(--card)]/70 p-4 sm:p-5"
    >
      {/* ---------- Compact header ---------- */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[9.5px] font-medium uppercase tracking-[0.22em] text-[var(--primary)] rtl:tracking-normal">
            {label("Verified buyers only", "مشترون موثقون فقط")}
          </p>
          <h2 id="reviews-heading" className="mt-1 font-serif text-2xl italic leading-tight text-[var(--primary)]">
            {label("Customer Reviews & Feedback", "آراء العملاء والتقييمات")}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => (formOpen ? setFormOpen(false) : openForm())}
          aria-expanded={formOpen}
          className="rounded-full bg-[var(--dark)] px-4 py-2 text-[11px] font-semibold text-white transition hover:bg-[var(--primary)]"
        >
          {formOpen ? label("Hide form", "إخفاء النموذج") : label("Write a Review", "اكتب مراجعة")}
        </button>
      </div>

      {/* ---------- Low-height horizontal summary bar: rating + stars + count + 5★→1★ ---------- */}
      {total > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-[var(--line)] bg-white px-3.5 py-2.5">
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-semibold tabular-nums leading-none text-[var(--primary)]" dir="ltr">
              {summary.average.toFixed(1)}
            </span>
            <StarRow value={summary.average} className="text-xs" />
            <span className="text-[11px] text-[var(--dark)]/60">
              {label(`(${total})`, `(${total})`)}
            </span>
          </div>
          <ul className="flex min-w-[240px] flex-1 flex-col gap-1" aria-label={label("Rating breakdown", "توزيع التقييمات")}>
            {[5, 4, 3, 2, 1].map((stars) => {
              const bucket = summary.distribution[5 - stars];
              return (
                <li key={stars} className="flex items-center gap-2 text-[10px] leading-none">
                  <span className="w-6 shrink-0 tabular-nums text-[var(--dark)]/60" dir="ltr">{stars}★</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--line)]/70" role="presentation">
                    <span className="block h-full rounded-full bg-[#c98a2b] transition-all" style={{ width: `${percent(bucket)}%` }} />
                  </span>
                  <span className="w-6 shrink-0 text-end tabular-nums text-[var(--dark)]/50">{bucket}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* ---------- Single compact empty-state line (never duplicated) ---------- */}
      {total === 0 && (
        <p className="mt-3 rounded-xl border border-dashed border-[var(--line)] bg-white px-3.5 py-2.5 text-[11.5px] text-[var(--dark)]/65">
          {label("No reviews yet — be the first verified buyer to review", "لا توجد مراجعات بعد — كن أول مشترٍ موثق يكتب مراجعة")}
        </p>
      )}

      {/* ---------- Review form — collapsed until "Write a Review" is clicked (auto-open only on ?review=) ---------- */}
      {formOpen && (
        <div ref={formRef} className="mt-3 scroll-mt-32 rounded-xl border border-[var(--line)] bg-white p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold">{label("Your review", "مراجعتك")}</h3>
            {orderId ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-800">
                <span aria-hidden="true">✓</span>
                {label(`Verified Buyer · Order #${orderId}`, `مشترٍ موثق · طلب #${orderId}`)}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-[var(--primary)]/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-[var(--primary)]">
                {label("Verify with your phone number", "تحقق برقم هاتفك")}
              </span>
            )}
          </div>

          {mode === "checking" && (
            <p className="mt-2 text-[11px] text-[var(--dark)]/55">{label("Checking your order…", "جارٍ التحقق من طلبك…")}</p>
          )}
          {status && <p role="status" className="mt-2 text-[11px] text-emerald-700">{status}</p>}
          {error && <p role="alert" className="mt-2 text-[11px] text-rose-700">{error}</p>}

          <form onSubmit={submit} className="mt-3 space-y-3">
            {/* 2-column compact grid: phone/name on the left, rating/skin type on the right */}
            <div className="grid gap-3 sm:grid-cols-2">
              {!orderId && (
                <label className="block text-[11px] sm:col-span-1">
                  {label("Phone number used in your order", "رقم الهاتف المستخدم في طلبك")}
                  <input
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    dir="ltr"
                    placeholder={label("Phone number used in your order — e.g., +971 50 123 4567", "رقم الهاتف المستخدم في طلبك — مثال: ‎+971 50 123 4567")}
                    className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
                  />
                </label>
              )}

              <div className={orderId ? "sm:col-span-2" : ""}>
                <span className="block text-[11px]">{label("Your rating", "تقييمك")}</span>
                <div className="mt-1 flex items-center gap-0.5" onMouseLeave={() => setHoverRating(0)}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`${star} star${star === 1 ? "" : "s"}`}
                      onMouseEnter={() => setHoverRating(star)}
                      onFocus={() => setHoverRating(star)}
                      onBlur={() => setHoverRating(0)}
                      onClick={() => setRating(star)}
                      className={`text-2xl leading-none transition ${star <= shown ? "text-[#c98a2b]" : "text-[#e2d3cc]"} hover:scale-110`}
                    >
                      ★
                    </button>
                  ))}
                  <span className="ms-1.5 text-[11px] text-[var(--dark)]/55">{shown > 0 ? `${shown}/5` : label("Tap to rate", "اضغط للتقييم")}</span>
                </div>
              </div>

              <label className="block text-[11px]">
                {label("Your name", "الاسم")}
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={80}
                  autoComplete="name"
                  placeholder={label("Optional — filled from your order", "اختياري — يُملأ من طلبك")}
                  className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
                />
              </label>

              <div className="min-w-0">
                <span className="block text-[11px]">{label("Skin type (optional)", "نوع البشرة (اختياري)")}</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {Object.entries(REVIEW_SKIN_LABELS).map(([key, entry]) => {
                    const active = skinType === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSkinType(active ? "" : key)}
                        aria-pressed={active}
                        className={`rounded-full border px-2.5 py-1 text-[10.5px] transition ${active ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[var(--line)] bg-white text-[var(--dark)]/75 hover:border-[var(--primary)]"}`}
                      >
                        {ar ? entry.ar : entry.en}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <label className="block text-[11px]">
              {label("Your comment", "مراجعتك")}
              <textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                rows={3}
                maxLength={1500}
                placeholder={label("How did the product work for you?", "كيف كان أثر المنتج عليك؟")}
                className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 text-xs leading-6 outline-none focus:border-[var(--primary)]"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={busy}
                className="rounded-full bg-[var(--dark)] px-5 py-2 text-[11px] font-semibold text-white transition hover:bg-[var(--primary)] disabled:opacity-60"
              >
                {busy ? label("Publishing…", "جارٍ النشر…") : label("Publish review", "نشر المراجعة")}
              </button>
              <span className="text-[10.5px] text-[var(--dark)]/55">
                {label("Published instantly with a Verified Buyer badge.", "تُنشر فوراً مع شارة مشترٍ موثق.")}
              </span>
            </div>
          </form>
        </div>
      )}

      {/* ---------- Review list ---------- */}
      {total > 0 && (
        <div className="mt-3 space-y-2">
          {reviews.map((review) => {
            const arabicComment = isArabic(review.comment);
            const tag = review.skinType ? skinLabel(review.skinType) : null;
            return (
              <article key={review.id} className="rounded-xl border border-[var(--line)] bg-white px-3.5 py-3">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <StarRow value={review.rating} className="text-[11px]" />
                  <span className="text-[12px] font-semibold text-[var(--dark)]" dir="auto">{review.name}</span>
                  {review.verified !== false && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      <span aria-hidden="true">✓</span>
                      {label("Verified Buyer", "مشترٍ موثق")}
                    </span>
                  )}
                  {tag && (
                    <span className="rounded-full border border-[var(--line)] bg-[var(--card)] px-2 py-0.5 text-[10px] text-[var(--dark)]/70">
                      {ar ? tag.ar : tag.en}
                    </span>
                  )}
                  <time className="ms-auto text-[10px] text-[var(--dark)]/50" dateTime={review.createdAt}>
                    {dateLabel(review.createdAt)}
                  </time>
                </div>
                <p
                  className={`mt-1.5 text-[12.5px] leading-6 text-[var(--dark)]/85 ${arabicComment ? "text-end" : "text-start"}`}
                  dir={arabicComment ? "rtl" : "ltr"}
                  lang={review.lang === "ar" ? "ar" : "en"}
                >
                  {review.comment}
                </p>
              </article>
            );
          })}
        </div>
      )}

      <p className="mt-3 text-[10px] text-[var(--dark)]/45">
        {label(
          "Reviews are written only by customers whose Glova order was delivered and contains this product.",
          "تُكتب المراجعات فقط من عملاء تم تسليم طلبهم من غلوفا ويتضمن هذا المنتج.",
        )}
      </p>
    </section>
  );
}
