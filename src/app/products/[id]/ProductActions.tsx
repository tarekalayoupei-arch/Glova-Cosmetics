"use client";

import { useEffect, useState } from "react";
import type { Product } from "@/lib/products";

type Cart = Record<number, number>;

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
  } catch { /* Storage may be unavailable. */ }
  return {};
}

export default function ProductActions({ product, canOrder, currency }: { product: Product; canOrder: boolean; currency: string }) {
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");
  const outOfStock = product.stock === 0;

  useEffect(() => {
    try {
      const savedIds: unknown = JSON.parse(localStorage.getItem("glova_wishlist") || "[]");
      setSaved(Array.isArray(savedIds) && savedIds.includes(product.id));
    } catch { /* Storage may be unavailable. */ }
  }, [product.id]);

  function toggleWishlist() {
    try {
      const savedIds: unknown = JSON.parse(localStorage.getItem("glova_wishlist") || "[]");
      const ids = Array.isArray(savedIds) ? savedIds.filter((id): id is number => typeof id === "number") : [];
      const next = saved ? ids.filter((id) => id !== product.id) : [...new Set([...ids, product.id])];
      localStorage.setItem("glova_wishlist", JSON.stringify(next));
      window.dispatchEvent(new Event("glova:wishlist"));
      setSaved(!saved);
      setNotice(saved ? "Removed from saved products." : "Saved for later.");
    } catch {
      setNotice("Saving is unavailable in this browser.");
    }
  }

  function addToBag() {
    if (outOfStock) return;
    const cart = readCart();
    const qty = cart[product.id] || 0;
    if (qty >= 99) { setNotice("For quantities above 99, please contact Glova for a wholesale enquiry."); return; }
    cart[product.id] = qty + 1;
    try { localStorage.setItem("glova_cart", JSON.stringify(cart)); } catch { /* Storage may be unavailable. */ }
    setNotice(`${product.name} added to your bag.`);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        {canOrder && <button type="button" onClick={addToBag} disabled={outOfStock} className="rounded-full bg-[var(--primary)] px-6 py-3 text-xs text-white disabled:opacity-50">Add to bag</button>}
        <button type="button" onClick={toggleWishlist} aria-pressed={saved} className="rounded-full border border-[var(--primary)] px-6 py-3 text-xs text-[var(--primary)]">{saved ? "Saved ♥" : "Save for later"}</button>
        <button type="button" onClick={() => { navigator.clipboard?.writeText(window.location.href); setNotice("Product link copied."); }} className="rounded-full border border-[var(--line)] px-6 py-3 text-xs">Copy link</button>
      </div>
      {canOrder && <p className="text-xs text-[var(--dark)]/70">Price: {currency}{(product.price / 100).toFixed(2)}</p>}
      {notice && <p role="status" className="rounded-xl bg-[var(--card)] px-4 py-3 text-xs">{notice}</p>}
    </div>
  );
}
