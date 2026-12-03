"use client";

import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { Product } from "@/lib/products";
import { useLang } from "@/app/LanguageProvider";
import { WhatsAppIcon } from "@/app/SocialIcons";
import { BAG_EVENT } from "./ProductHeader";

type Cart = Record<number, number>;
type BiText = Record<"en" | "ar", string>;

function readCart(): Cart {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem("glova_cart") || "{}");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
      const cart: Cart = {};
      for (const [key, qty] of Object.entries(saved)) {
        const id = Number(key);
        if (Number.isInteger(id) && typeof qty === "number" && qty > 0) cart[id] = Math.min(99, qty);
      }
      return cart;
    }
  } catch {
    /* Storage may be unavailable. */
  }
  return {};
}

const QTY_LABEL: BiText = { en: "Quantity", ar: "الكمية" };
const QTY_DOWN: BiText = { en: "Decrease quantity", ar: "تقليل الكمية" };
const QTY_UP: BiText = { en: "Increase quantity", ar: "زيادة الكمية" };
const STOCK_LIMIT: BiText = {
  en: "You already have all the available stock of this product in your bag.",
  ar: "لديك بالفعل كل الكمية المتوفرة من هذا المنتج في السلة.",
};
const FREE_DELIVERY: BiText = {
  en: "Free UAE delivery on orders over AED 200",
  ar: "توصيل مجاني داخل الإمارات للطلبات فوق 200 درهم",
};
const PROCEED: BiText = { en: "Proceed to Order", ar: "اطلب الآن" };
const STEP_BUTTON = "h-12 w-11 rounded-full text-lg leading-none text-[var(--dark)] transition hover:text-[var(--primary)] disabled:opacity-40";

/** Buy box: delivery nudge, quantity stepper, Add to Bag and Proceed to Order. */
export default function ProductActions({
  product,
  canOrder,
  qty,
  maxQty,
  onQtyChange,
  whatsappHref,
  onWholesale,
}: {
  product: Product;
  canOrder: boolean;
  qty: number;
  maxQty: number;
  onQtyChange: Dispatch<SetStateAction<number>>;
  /** WhatsApp link with the product details ready to send. */
  whatsappHref: string;
  onWholesale: () => void;
}) {
  const { t, lang } = useLang();
  /** Text for the newer parts of the page, which live outside the dictionary. */
  const tx = (text: BiText) => text[lang];
  const [notice, setNotice] = useState("");
  const [added, setAdded] = useState(false);
  const addedTimer = useRef<number | undefined>(undefined);
  const outOfStock = product.stock === 0;

  useEffect(() => () => window.clearTimeout(addedTimer.current), []);

  function showAdded() {
    window.clearTimeout(addedTimer.current);
    setAdded(true);
    addedTimer.current = window.setTimeout(() => setAdded(false), 1600);
  }

  /** Adds the chosen quantity to the bag shared with the homepage ("glova_cart"). */
  function addQuantity() {
    if (outOfStock) return;
    const cart = readCart();
    const inBag = cart[product.id] || 0;
    const limit = product.stock === null ? 99 : Math.min(99, product.stock);
    const next = Math.min(limit, inBag + qty);
    if (next === inBag) {
      setNotice(tx(STOCK_LIMIT));
      return;
    }
    cart[product.id] = next;
    try {
      localStorage.setItem("glova_cart", JSON.stringify(cart));
    } catch {
      setNotice(t("product.saveUnavailable"));
      return;
    }
    window.dispatchEvent(new Event(BAG_EVENT));
    showAdded();
    setNotice(t("product.added"));
  }

  /** Buy Now: put the chosen quantity in the bag and open the homepage bag on the payment step. */
  function proceedToOrder() {
    addQuantity();
    window.location.assign("/?checkout=1");
  }

  return (
    <div id="enquiry" className="scroll-mt-28 space-y-3">
      {canOrder ? (
        <>
          <p className="flex items-center gap-2 text-xs text-[#9a5d52]">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
              <rect x="3" y="7" width="10" height="9" rx="1" />
              <path d="M13 10h3.6l2.9 3v3H13z" />
              <circle cx="7" cy="17.5" r="1.5" />
              <circle cx="16.5" cy="17.5" r="1.5" />
            </svg>
            {tx(FREE_DELIVERY)}
          </p>
          <div className="flex items-stretch gap-3">
            <div className="flex shrink-0 items-center rounded-full border border-[var(--line)] bg-white" role="group" aria-label={tx(QTY_LABEL)}>
              <button type="button" onClick={() => onQtyChange((value) => Math.max(1, value - 1))} disabled={outOfStock || qty <= 1} aria-label={tx(QTY_DOWN)} className={STEP_BUTTON}>
                −
              </button>
              <span className="w-7 text-center text-sm font-medium tabular-nums" aria-live="polite">
                {qty}
              </span>
              <button type="button" onClick={() => onQtyChange((value) => Math.min(maxQty, value + 1))} disabled={outOfStock || qty >= maxQty} aria-label={tx(QTY_UP)} className={STEP_BUTTON}>
                +
              </button>
            </div>
            <button
              type="button"
              onClick={addQuantity}
              disabled={outOfStock}
              className={`flex flex-1 items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-medium text-white shadow-sm transition disabled:opacity-50 ${added ? "bg-[var(--2e1520)]" : "bg-[#9a5d52] hover:bg-[#2e1520]"}`}
            >
              {added ? t("card.added") : t("card.add")}
            </button>
          </div>
          <button
            type="button"
            onClick={proceedToOrder}
            disabled={outOfStock}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#2e1520] px-6 py-3.5 text-sm font-medium text-white shadow-sm transition hover:opacity-90 disabled:opacity-50"
          >
            {tx(PROCEED)}
            <span aria-hidden="true" className="rtl:-scale-x-100">→</span>
          </button>
        </>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2.5 rounded-full bg-[var(--primary)] px-6 py-3.5 text-sm font-medium text-white shadow-sm transition hover:bg-[var(--dark)]"
              >
                <WhatsAppIcon className="h-5 w-5" />
                {t("product.whatsapp")}
              </a>
            )}
            <button
              type="button"
              onClick={onWholesale}
              aria-haspopup="dialog"
              className={`flex items-center justify-center rounded-full border border-[var(--dark)] px-6 py-3.5 text-sm font-medium text-[var(--dark)] transition hover:bg-[var(--dark)] hover:text-white ${whatsappHref ? "" : "sm:col-span-2"}`}
            >
              {t("product.wholesale")}
            </button>
          </div>
          {whatsappHref && <p className="text-[11px] text-[var(--dark)]/60">{t("product.waHint")}</p>}
        </>
      )}
      {notice && (
        <p role="status" className="rounded-xl bg-[var(--card)] px-4 py-3 text-xs">
          {notice}
        </p>
      )}
    </div>
  );
}

/** Secondary actions under the trust strip: WhatsApp, wholesale, copy link and marketplaces. */
export function ProductLinks({
  canOrder,
  whatsappHref,
  onWholesale,
  pageUrl,
  amazonUrl,
  carrefourUrl,
}: {
  canOrder: boolean;
  whatsappHref: string;
  onWholesale: () => void;
  pageUrl: string;
  amazonUrl: string;
  carrefourUrl: string;
}) {
  const { t } = useLang();
  const [notice, setNotice] = useState("");
  const marketplaces = [
    { name: "Amazon.ae", url: amazonUrl },
    { name: "Carrefour", url: carrefourUrl },
  ].filter(({ url }) => url.trim());
  // With ordering off, WhatsApp and wholesale are the main buttons of the buy box.
  const showWhatsApp = canOrder && !!whatsappHref;
  const link = "text-xs text-[var(--dark)]/70 underline underline-offset-4 transition hover:text-[var(--primary)]";

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        {showWhatsApp && (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--primary)] px-5 py-2.5 text-xs font-medium text-[var(--primary)] transition hover:bg-[var(--primary)] hover:text-white"
          >
            <WhatsAppIcon className="h-4 w-4" />
            {t("product.whatsapp")}
          </a>
        )}
        {canOrder && (
          <button type="button" onClick={onWholesale} aria-haspopup="dialog" className={link}>
            {t("product.wholesale")}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(pageUrl || window.location.href);
            setNotice(t("product.copied"));
          }}
          className={link}
        >
          {t("product.copy")}
        </button>
      </div>
      {marketplaces.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--dark)]/70">
          <span>{t("product.alsoAvailable")}</span>
          {marketplaces.map(({ name: marketplace, url }) => (
            <a key={marketplace} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-white px-3 py-1.5 text-[var(--dark)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]">
              <bdi dir="ltr">{marketplace}</bdi>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
            </a>
          ))}
        </div>
      )}
      {notice && (
        <p role="status" className="text-xs text-[var(--primary)]">
          {notice}
        </p>
      )}
    </div>
  );
}
