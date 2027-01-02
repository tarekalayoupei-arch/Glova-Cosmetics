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
  /** checking → the browser/magic-link lookup is running; unlocked → the form is open and pre-verified. */
  const [mode, setMode] = useState<"checking" | "locked" | "unlocked" | "lookup">("checking");
  const [orderId, setOrderId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [lookup, setLookup] = useState("");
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
   * Recognition, in order of least friction:
   *   1. `?review=ORDER_ID` magic link (and `?product=ID` to route to the right product),
   *   2. the most recent order saved in browser storage when the bag was checked out,
   *   3. the single-field lookup for shoppers arriving from another device.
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

  /** "Write a Review" scrolls to the form and, when the browser is not recognised yet, reveals the single-field lookup. */
  const openForm = () => {
    setMode((current) => (current === "checking" || current === "locked" ? "lookup" : current));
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
    const usesLookup = !orderId;
    if (usesLookup && lookup.trim().length < 3) {
      setError(label("Enter your phone number, e-mail or order number — just the one field.", "أدخل رقم هاتفك أو بريدك أو رقم الطلب — حقل واحد فقط."));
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
          lookup: usesLookup ? lookup.trim() : "",
          name: name.trim(),
          rating,
          comment: comment.trim(),
          skinType,
          lang: ar ? "ar" : "en",
        }),
      });
      const data = (await response.json()) as { error?: string; review?: ProductReview; summary?: ReviewSummary };
      if (!response.ok || !data.review) {
        setError(data.error || label("We could not publish your review. Please try again.", "تعذر نشر مراجعتك. حاول مرة أخرى."));
        if (response.status === 403 && data.error) setMode("lookup");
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
      setLookup("");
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
    <section id="reviews" aria-labelledby="reviews-heading" className="mt-12 scroll-mt-28 rounded-2xl border border-[var(--line)] bg-[var(--card)]/70 p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.25em] text-[var(--primary)] rtl:tracking-normal">
            {label("Verified buyers only", "مشترون موثقون فقط")}
          </p>
          <h2 id="reviews-heading" className="mt-1.5 font-serif text-3xl italic text-[var(--primary)]">
            {label("Customer Reviews & Feedback", "آراء العملاء والتقييمات")}
          </h2>
        </div>
        <button
          type="button"
          onClick={openForm}
          className="rounded-full bg-[var(--dark)] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[var(--primary)]"
        >
          {label("Write a Review", "اكتب مراجعة")}
        </button>
      </div>

      {/* ---------- Summary + 5★→1★ breakdown ---------- */}
      <div className="mt-5 grid gap-6 md:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
        <div className="rounded-xl border border-[var(--line)] bg-white p-4 text-center">
          <p className="text-5xl font-semibold tabular-nums leading-none text-[var(--primary)]" dir="ltr">
            {total > 0 ? summary.average.toFixed(1) : "—"}
          </p>
          <div className="mt-2 flex justify-center">
            <StarRow value={summary.average} className="text-base" />
          </div>
          <p className="mt-2 text-xs text-[var(--dark)]/65">
            {total === 0
              ? label("No reviews yet — be the first verified buyer to review", "لا توجد مراجعات بعد — كن أول مشترٍ موثق يكتب مراجعة")
              : label(`${total} verified review${total === 1 ? "" : "s"}`, `${total} مراجعة موثقة`)}
          </p>
        </div>

        <ul className="space-y-1.5">
          {[5, 4, 3, 2, 1].map((stars) => {
            const bucket = summary.distribution[5 - stars];
            return (
              <li key={stars} className="flex items-center gap-3 text-xs">
                <span className="w-10 shrink-0 tabular-nums text-[var(--dark)]/70" dir="ltr">{stars} ★</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--line)]/70" role="presentation">
                  <span className="block h-full rounded-full bg-[#c98a2b] transition-all" style={{ width: `${percent(bucket)}%` }} />
                </span>
                <span className="w-12 shrink-0 text-end tabular-nums text-[var(--dark)]/60">{bucket}</span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ---------- Write a review ---------- */}
      <div ref={formRef} className="mt-6 scroll-mt-32 rounded-xl border border-[var(--line)] bg-white p-4 sm:p-5">
        {mode === "checking" && <p className="text-xs text-[var(--dark)]/60">{label("Checking your order…", "جارٍ التحقق من طلبك…")}</p>}

        {mode !== "checking" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{label("Your review", "مراجعتك")}</h3>
              {orderId ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800">
                  <span aria-hidden="true">✓</span>
                  {label(`Verified Buyer · Order #${orderId}`, `مشترٍ موثق · طلب #${orderId}`)}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-[var(--primary)]/10 px-3 py-1 text-[11px] font-semibold text-[var(--primary)]">
                  {label("New device — one detail to verify", "جهاز جديد — تحقق ببيانات واحدة")}
                </span>
              )}
            </div>

            {status && <p role="status" className="mt-2 text-xs text-emerald-700">{status}</p>}
            {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}

            <form onSubmit={submit} className="mt-4 space-y-3">
              {!orderId && (
                <label className="block text-xs">
                  {label("Phone, e-mail or order number", "الهاتف أو البريد أو رقم الطلب")}
                  <input
                    value={lookup}
                    onChange={(event) => setLookup(event.target.value)}
                    placeholder={label("One field is enough — e.g. +971 50 123 4567", "حقل واحد يكفي — مثال: ‎+971 50 123 4567")}
                    autoComplete="off"
                    dir="auto"
                    className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm outline-none focus:border-[var(--primary)]"
                  />
                  <span className="mt-1 block text-[11px] text-[var(--dark)]/55">
                    {label("We only match it against your delivered orders. Nothing is stored.", "نطابقه فقط مع طلبك المسلّم. لا يتم تخزينه.")}
                  </span>
                </label>
              )}

              <div>
                <span className="block text-xs">{label("Your rating", "تقييمك")}</span>
                <div className="mt-1 flex items-center gap-1" onMouseLeave={() => setHoverRating(0)}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`${star} star${star === 1 ? "" : "s"}`}
                      onMouseEnter={() => setHoverRating(star)}
                      onFocus={() => setHoverRating(star)}
                      onBlur={() => setHoverRating(0)}
                      onClick={() => setRating(star)}
                      className={`text-3xl leading-none transition ${star <= shown ? "text-[#c98a2b]" : "text-[#e2d3cc]"} hover:scale-110`}
                    >
                      ★
                    </button>
                  ))}
                  <span className="ms-2 text-xs text-[var(--dark)]/60">{shown > 0 ? `${shown}/5` : label("Tap to rate", "اضغ للتقييم")}</span>
                </div>
              </div>

              <label className="block text-xs">
                {label("Your name", "الاسم")}
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={80}
                  autoComplete="name"
                  className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm outline-none focus:border-[var(--primary)]"
                />
              </label>

              <div>
                <span className="block text-xs">{label("Skin type (optional)", "نوع البشرة (اختياري)")}</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {Object.entries(REVIEW_SKIN_LABELS).map(([key, entry]) => {
                    const active = skinType === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSkinType(active ? "" : key)}
                        aria-pressed={active}
                        className={`rounded-full border px-3 py-1.5 text-[11px] transition ${active ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[var(--line)] bg-white text-[var(--dark)]/75 hover:border-[var(--primary)]"}`}
                      >
                        {ar ? entry.ar : entry.en}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block text-xs">
                {label("Your comment", "مراجعتك")}
                <textarea
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  rows={4}
                  maxLength={1500}
                  placeholder={label("How did the product work for you?", "كيف كان أثر المنتج عليك؟")}
                  className="mt-1 w-full rounded-lg border border-[var(--line)] bg-white px-4 py-2.5 text-sm leading-6 outline-none focus:border-[var(--primary)]"
                />
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-full bg-[var(--dark)] px-6 py-3 text-xs font-semibold text-white transition hover:bg-[var(--primary)] disabled:opacity-60"
                >
                  {busy ? label("Publishing…", "جارٍ النشر…") : label("Publish review", "نشر المراجعة")}
                </button>
                <span className="text-[11px] text-[var(--dark)]/55">
                  {label("Published instantly with a Verified Buyer badge.", "تُنشر فوراً مع شارة مشترٍ موثق.")}
                </span>
              </div>
            </form>
          </>
        )}
      </div>

      {/* ---------- Review list ---------- */}
      <div className="mt-6 space-y-3">
        {reviews.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--line)] bg-white px-4 py-8 text-center text-sm text-[var(--dark)]/60">
            {label("No reviews yet — be the first verified buyer to review", "لا توجد مراجعات بعد — كن أول مشترٍ موثق يكتب مراجعة")}
          </p>
        ) : (
          reviews.map((review) => {
            const arabicComment = isArabic(review.comment);
            const tag = review.skinType ? skinLabel(review.skinType) : null;
            return (
              <article key={review.id} className="rounded-xl border border-[var(--line)] bg-white p-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <StarRow value={review.rating} className="text-sm" />
                  <span className="text-sm font-semibold text-[var(--dark)]" dir="auto">{review.name}</span>
                  {review.verified !== false && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-800">
                      <span aria-hidden="true">✓</span>
                      {label("Verified Buyer", "مشترٍ موثق")}
                    </span>
                  )}
                  {tag && (
                    <span className="rounded-full border border-[var(--line)] bg-[var(--card)] px-2.5 py-0.5 text-[10.5px] text-[var(--dark)]/75">
                      {ar ? tag.ar : tag.en}
                    </span>
                  )}
                  <time className="ms-auto text-[11px] text-[var(--dark)]/55" dateTime={review.createdAt}>
                    {dateLabel(review.createdAt)}
                  </time>
                </div>
                <p
                  className={`mt-2.5 text-sm leading-7 text-[var(--dark)]/85 ${arabicComment ? "text-end" : "text-start"}`}
                  dir={arabicComment ? "rtl" : "ltr"}
                  lang={review.lang === "ar" ? "ar" : "en"}
                >
                  {review.comment}
                </p>
              </article>
            );
          })
        )}
      </div>

      <p className="mt-4 text-[11px] text-[var(--dark)]/50">
        {label(
          "Reviews are written only by customers whose Glova order was delivered and contains this product.",
          "تُكتب المراجعات فقط من عملاء تم تسليم طلبهم من غلوفا ويتضمن هذا المنتج.",
        )}
      </p>
    </section>
  );
}
