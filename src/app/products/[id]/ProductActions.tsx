"use client";

import { useEffect, useRef, useState } from "react";
import type { Product } from "@/lib/products";
import { productRef } from "@/lib/product-details";
import { useLang } from "@/app/LanguageProvider";
import Modal from "@/app/Modal";
import { WhatsAppIcon } from "@/app/SocialIcons";
import EnquiryForm from "./EnquiryForm";
import { BAG_EVENT } from "./ProductHeader";

type Cart = Record<number, number>;
type EnquiryType = "product" | "wholesale";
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
const STEP_BUTTON = "h-12 w-11 rounded-full text-lg leading-none text-[var(--dark)] transition hover:text-[var(--primary)] disabled:opacity-40";

export default function ProductActions({
  product,
  canOrder,
  currency,
  whatsapp,
  amazonUrl,
  carrefourUrl,
}: {
  product: Product;
  canOrder: boolean;
  currency: string;
  /** WhatsApp number in international format; non-digits are ignored. */
  whatsapp: string;
  amazonUrl: string;
  carrefourUrl: string;
}) {
  const { t, lang } = useLang();
  /** Text for the newer parts of the page, which live outside the dictionary. */
  const tx = (text: BiText) => text[lang];
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<EnquiryType | null>(null);
  const [pageUrl, setPageUrl] = useState("");
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const addedTimer = useRef<number | undefined>(undefined);
  const outOfStock = product.stock === 0;
  /** The bag never holds more than 99 of a product, or more than the recorded stock. */
  const maxQty = Math.max(1, Math.min(99, product.stock ?? 99));

  useEffect(() => () => window.clearTimeout(addedTimer.current), []);

  useEffect(() => {
    setPageUrl(`${window.location.origin}/products/${product.id}`);
    // Catalogue "Enquire" links point to #enquiry: open the product enquiry directly.
    if (window.location.hash === "#enquiry") setModal("product");
    try {
      const savedIds: unknown = JSON.parse(localStorage.getItem("glova_wishlist") || "[]");
      setSaved(Array.isArray(savedIds) && savedIds.includes(product.id));
    } catch {
      /* Storage may be unavailable. */
    }
  }, [product.id]);

  // Keep the stepper inside the allowed range when the product changes.
  useEffect(() => {
    setQty((current) => Math.min(Math.max(1, current), maxQty));
  }, [maxQty]);

  const digits = whatsapp.replace(/\D/g, "");
  const name = `${product.brand} ${product.name}${product.size ? ` (${product.size})` : ""}`;
  const ref = productRef(product.id);
  const total = `${currency}${((product.price * qty) / 100).toFixed(2)}`;
  const message = (
    lang === "ar"
      ? canOrder
        ? ["مرحباً Glova،", "أرغب في طلب هذا المنتج:", name, `الكمية: ${qty}`, `الإجمالي: ${total}`, `رمز المنتج: ${ref}`, pageUrl, "يرجى تأكيد التوفر وتفاصيل التوصيل. شكراً لكم."]
        : ["مرحباً Glova،", "أرغب في الاستفسار عن هذا المنتج:", name, `رمز المنتج: ${ref}`, pageUrl, "هل يمكنكم تزويدي بالسعر ومدى التوفر؟ شكراً لكم."]
      : canOrder
        ? ["Hello Glova,", "I'd like to order this product:", name, `Quantity: ${qty}`, `Total: ${total}`, `Product ref: ${ref}`, pageUrl, "Please confirm availability and delivery details. Thank you."]
        : ["Hello Glova,", "I'd like to ask about this product:", name, `Product ref: ${ref}`, pageUrl, "Could you please share the price and availability? Thank you."]
  )
    .filter(Boolean)
    .join("\n");
  const whatsappHref = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : "";
  const marketplaces = [
    { name: "Amazon.ae", url: amazonUrl },
    { name: "Carrefour", url: carrefourUrl },
  ].filter(({ url }) => url.trim());

  function toggleWishlist() {
    try {
      const savedIds: unknown = JSON.parse(localStorage.getItem("glova_wishlist") || "[]");
      const ids = Array.isArray(savedIds) ? savedIds.filter((id): id is number => typeof id === "number") : [];
      const next = saved ? ids.filter((id) => id !== product.id) : [...new Set([...ids, product.id])];
      localStorage.setItem("glova_wishlist", JSON.stringify(next));
      window.dispatchEvent(new Event("glova:wishlist"));
      setSaved(!saved);
      setNotice(saved ? t("product.removedNotice") : t("product.savedNotice"));
    } catch {
      setNotice(t("product.saveUnavailable"));
    }
  }

  /** Adds the chosen quantity to the bag shared with the homepage ("glova_cart"). */
  function addToBag() {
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
    window.clearTimeout(addedTimer.current);
    setAdded(true);
    addedTimer.current = window.setTimeout(() => setAdded(false), 1600);
    setNotice(t("product.added"));
  }

  const smallButton = "rounded-full border border-[var(--line)] px-4 py-2 text-xs transition hover:border-[var(--primary)] hover:text-[var(--primary)]";
  const whatsappOutline = "flex items-center justify-center gap-2.5 rounded-full border border-[var(--primary)] px-6 py-3.5 text-sm font-medium text-[var(--primary)] transition hover:bg-[var(--primary)] hover:text-white";

  return (
    <div id="enquiry" className="scroll-mt-28 space-y-4">
      {canOrder ? (
        <>
          <div className="flex items-stretch gap-3">
            <div className="flex shrink-0 items-center rounded-full border border-[var(--line)] bg-white" role="group" aria-label={tx(QTY_LABEL)}>
              <button type="button" onClick={() => setQty((value) => Math.max(1, value - 1))} disabled={outOfStock || qty <= 1} aria-label={tx(QTY_DOWN)} className={STEP_BUTTON}>
                −
              </button>
              <span className="w-7 text-center text-sm font-medium tabular-nums" aria-live="polite">
                {qty}
              </span>
              <button type="button" onClick={() => setQty((value) => Math.min(maxQty, value + 1))} disabled={outOfStock || qty >= maxQty} aria-label={tx(QTY_UP)} className={STEP_BUTTON}>
                +
              </button>
            </div>
            <button
              type="button"
              onClick={addToBag}
              disabled={outOfStock}
              className={`flex flex-1 items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-medium text-white shadow-sm transition disabled:opacity-50 ${added ? "bg-[#2e1520]" : "bg-[#9a5d52] hover:bg-[#2e1520]"}`}
            >
              {added ? t("card.added") : t("card.add")}
            </button>
          </div>
          {whatsappHref && (
            <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={whatsappOutline}>
              <WhatsAppIcon className="h-5 w-5" />
              {t("product.whatsapp")}
            </a>
          )}
          <button
            type="button"
            onClick={() => setModal("wholesale")}
            aria-haspopup="dialog"
            className="block w-full text-center text-xs text-[var(--dark)]/70 underline underline-offset-4 transition hover:text-[var(--primary)]"
          >
            {t("product.wholesale")}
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
              onClick={() => setModal("wholesale")}
              aria-haspopup="dialog"
              className={`flex items-center justify-center rounded-full border border-[var(--dark)] px-6 py-3.5 text-sm font-medium text-[var(--dark)] transition hover:bg-[var(--dark)] hover:text-white ${whatsappHref ? "" : "sm:col-span-2"}`}
            >
              {t("product.wholesale")}
            </button>
          </div>
          {whatsappHref && <p className="text-[11px] text-[var(--dark)]/60">{t("product.waHint")}</p>}
        </>
      )}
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

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={toggleWishlist} aria-pressed={saved} className={`${smallButton} ${saved ? "border-[var(--primary)] text-[var(--primary)]" : ""}`}>
          {saved ? t("product.saved") : t("product.save")}
        </button>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(pageUrl || window.location.href);
            setNotice(t("product.copied"));
          }}
          className={smallButton}
        >
          {t("product.copy")}
        </button>
      </div>
      {notice && (
        <p role="status" className="rounded-xl bg-[var(--card)] px-4 py-3 text-xs">
          {notice}
        </p>
      )}

      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={modal === "wholesale" ? t("enquiry.titleWholesale") : t("enquiry.titleProduct")}
        closeLabel={t("action.close")}
      >
        {modal && <EnquiryForm product={product} type={modal} />}
      </Modal>
    </div>
  );
}
