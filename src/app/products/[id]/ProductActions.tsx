"use client";

import { useEffect, useState } from "react";
import type { Product } from "@/lib/products";
import { productRef } from "@/lib/product-details";
import { useLang } from "@/app/LanguageProvider";
import Modal from "@/app/Modal";
import { WhatsAppIcon } from "@/app/SocialIcons";
import EnquiryForm from "./EnquiryForm";

type Cart = Record<number, number>;
type EnquiryType = "product" | "wholesale";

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
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<EnquiryType | null>(null);
  const [pageUrl, setPageUrl] = useState("");
  const outOfStock = product.stock === 0;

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

  const digits = whatsapp.replace(/\D/g, "");
  const name = `${product.brand} ${product.name}${product.size ? ` (${product.size})` : ""}`;
  const ref = productRef(product.id);
  const message = (
    lang === "ar"
      ? ["مرحباً Glova،", "أرغب في الاستفسار عن هذا المنتج:", name, `رمز المنتج: ${ref}`, pageUrl, "هل يمكنكم تزويدي بالسعر ومدى التوفر؟ شكراً لكم."]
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

  function addToBag() {
    if (outOfStock) return;
    const cart = readCart();
    const qty = cart[product.id] || 0;
    if (qty >= 99) {
      setNotice(t("product.maxQty"));
      return;
    }
    cart[product.id] = qty + 1;
    try {
      localStorage.setItem("glova_cart", JSON.stringify(cart));
    } catch {
      /* Storage may be unavailable. */
    }
    setNotice(t("product.added"));
  }

  const smallButton = "rounded-full border border-[var(--line)] px-4 py-2 text-xs transition hover:border-[var(--primary)] hover:text-[var(--primary)]";

  return (
    <div id="enquiry" className="scroll-mt-28 space-y-4">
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
        {canOrder && (
          <button type="button" onClick={addToBag} disabled={outOfStock} className={`${smallButton} disabled:opacity-50`}>
            {t("product.addBag")}
          </button>
        )}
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
      {canOrder && (
        <p className="text-xs text-[var(--dark)]/70">
          {t("product.price")}: {currency}
          {(product.price / 100).toFixed(2)}
        </p>
      )}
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
