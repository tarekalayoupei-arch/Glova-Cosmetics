"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import type { Product } from "@/lib/products";

export default function EnquiryForm({ product }: { product: Product }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          phone: form.get("phone") || "",
          type: "product",
          productId: product.id,
          subject: `${product.brand} ${product.name} enquiry`,
          message: form.get("message"),
        }),
      });
      const data = await response.json();
      if (response.ok) {
        event.currentTarget.reset();
        setStatus("Thank you. Your enquiry has been sent to Glova.");
      } else {
        setStatus(data.error || "Your enquiry could not be sent. Please try again.");
      }
    } catch {
      setStatus("We couldn't connect. Please try again shortly.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl border border-[var(--line)] bg-white p-5">
      <h2 className="font-serif text-2xl italic text-[var(--primary)]">Ask about this product</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs">Full name<input name="name" required maxLength={120} autoComplete="name" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
        <label className="block text-xs">Email<input name="email" type="email" required maxLength={254} autoComplete="email" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
      </div>
      <label className="block text-xs">Phone (optional)<input name="phone" maxLength={60} autoComplete="tel" className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
      <label className="block text-xs">Message<textarea name="message" required maxLength={4000} rows={4} placeholder="Ask about availability, wholesale pricing, or how to use this product." className="mt-1 w-full rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm" /></label>
      <button type="submit" disabled={busy} className="rounded-full bg-[var(--dark)] px-6 py-3 text-xs text-white disabled:opacity-60">{busy ? "Sending…" : "Send enquiry"}</button>
      {status && <p role="status" className="text-xs text-[var(--primary)]">{status}</p>}
    </form>
  );
}
